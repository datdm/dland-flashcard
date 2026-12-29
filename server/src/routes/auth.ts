import express, { Request, Response } from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import pool from '../db';
import { authenticate, AuthRequest } from '../middleware/auth';
import { createRateLimiter } from '../middleware/rateLimit';
import {
  checkDeviceLimitBeforeLogin,
  createUserSession,
  getUserActiveSessions,
  MAX_CONCURRENT_DEVICES,
} from '../utils/deviceSession';

const router = express.Router();

const loginRateLimiter = createRateLimiter({
  keyPrefix: 'auth-login',
  windowMs: 15 * 60 * 1000,
  max: 15,
  message: 'Bạn đã thử đăng nhập quá nhiều lần. Vui lòng thử lại sau 15 phút.',
});

const registerRateLimiter = createRateLimiter({
  keyPrefix: 'auth-register',
  windowMs: 60 * 60 * 1000,
  max: 10,
  message: 'Quá nhiều yêu cầu đăng ký từ địa chỉ này. Vui lòng thử lại sau.',
});

const passwordRateLimiter = createRateLimiter({
  keyPrefix: 'auth-password',
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: 'Bạn đã thử đổi mật khẩu quá nhiều lần. Vui lòng thử lại sau 15 phút.',
});

const profileRateLimiter = createRateLimiter({
  keyPrefix: 'auth-profile',
  windowMs: 15 * 60 * 1000,
  max: 40,
  message: 'Bạn đã cập nhật hồ sơ quá nhiều lần. Vui lòng thử lại sau ít phút.',
});

function formatUserResponse(user: any) {
  return {
    id: user.id,
    username: user.username,
    displayName: user.display_name || null,
    email: user.email || null,
    avatarUrl: user.avatar_url || null,
    bio: user.bio || null,
    createdAt: user.created_at,
    isAdmin: !!user.is_admin,
  };
}

// Register a new user
router.post('/register', registerRateLimiter, async (req: Request, res: Response) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password are required' });
  }

  if (username.length < 3 || username.length > 50) {
    return res.status(400).json({ error: 'Username must be between 3 and 50 characters' });
  }

  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters' });
  }

  try {
    // Check if username already exists
    const existingUser = await pool.query(
      'SELECT id FROM users WHERE username = $1',
      [username]
    );

    if (existingUser.rows.length > 0) {
      return res.status(409).json({ error: 'Username already exists' });
    }

    // Hash password
    const passwordHash = await bcrypt.hash(password, 10);

    // Create user
    const result = await pool.query(
      'INSERT INTO users (username, password_hash) VALUES ($1, $2) RETURNING id, username, display_name, email, avatar_url, bio, created_at, is_admin',
      [username, passwordHash]
    );

    const user = result.rows[0];

    // Create device session (max 3 concurrent devices)
    const { sessionId, session } = await createUserSession(user.id, req);

    // Generate JWT bound to this device session
    const token = jwt.sign(
      { userId: user.id, sessionId },
      process.env.JWT_SECRET!,
      { expiresIn: '7d' }
    );

    res.status(201).json({
      success: true,
      token,
      session,
      user: formatUserResponse(user),
    });
  } catch (error) {
    console.error('Registration error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Login
router.post('/login', loginRateLimiter, async (req: Request, res: Response) => {
  const { username, password, checkDeviceLimit, forceLogin, evictSessionIds, evictSessionId } = req.body;

  if (typeof username !== 'string' || typeof password !== 'string' || !username.trim() || !password) {
    return res.status(400).json({ error: 'Username and password are required' });
  }

  try {
    // Find user
    const result = await pool.query(
      'SELECT id, username, display_name, email, avatar_url, bio, password_hash, created_at, is_admin, is_locked FROM users WHERE username = $1',
      [username]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'Invalid username or password' });
    }

    const user = result.rows[0];

    // Verify password
    const isValidPassword = await bcrypt.compare(password, user.password_hash);

    if (!isValidPassword) {
      return res.status(401).json({ error: 'Invalid username or password' });
    }

    if (user.is_locked) {
      return res.status(403).json({
        error: 'Tài khoản của bạn đã bị khóa bởi quản trị viên.',
        code: 'ACCOUNT_LOCKED',
      });
    }

    // If client supports pre-login warning and user hasn't confirmed eviction yet, warn when already at device limit
    if (checkDeviceLimit === true && forceLogin !== true) {
      const limitStatus = await checkDeviceLimitBeforeLogin(user.id, req);
      if (limitStatus.atLimit) {
        return res.status(409).json({
          success: false,
          requiresDeviceConfirm: true,
          code: 'MAX_DEVICES_REACHED',
          maxDevices: limitStatus.maxDevices,
          activeCount: limitStatus.activeCount,
          oldestDevice: limitStatus.oldestDevice,
          activeDevices: limitStatus.activeDevices,
          message: `Tài khoản đã đăng nhập đủ ${limitStatus.maxDevices} thiết bị. Vui lòng chọn thiết bị muốn đăng xuất để tiếp tục đăng nhập.`,
        });
      }
    }

    const requestedEvictIds: string[] = Array.isArray(evictSessionIds)
      ? evictSessionIds
      : typeof evictSessionId === 'string' && evictSessionId.trim()
      ? [evictSessionId.trim()]
      : [];

    // Create new device session and enforce max concurrent devices (evicting chosen session(s) first, then oldest if still exceeded)
    const { sessionId, session, evictedCount } = await createUserSession(user.id, req, {
      evictSessionIds: requestedEvictIds,
    });

    // Generate JWT bound to this device session
    const token = jwt.sign(
      { userId: user.id, sessionId },
      process.env.JWT_SECRET!,
      { expiresIn: '7d' }
    );

    res.json({
      success: true,
      token,
      session,
      evictedPreviousDevice: evictedCount > 0,
      maxDevices: MAX_CONCURRENT_DEVICES,
      user: formatUserResponse(user),
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Logout (revoke only the current device session so the other device stays logged in)
router.post('/logout', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    await pool.query(
      'DELETE FROM user_sessions WHERE user_id = $1 AND session_id = $2',
      [req.userId, req.sessionId]
    );
    res.json({ success: true });
  } catch (error) {
    console.error('Logout error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// List active device sessions for the authenticated user
router.get('/sessions', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const sessions = await getUserActiveSessions(req.userId!, req.sessionId);
    res.json({
      success: true,
      maxDevices: MAX_CONCURRENT_DEVICES,
      sessions,
    });
  } catch (error) {
    console.error('Get sessions error:', error);
    res.status(500).json({ error: 'Failed to retrieve active devices' });
  }
});

// Revoke a specific device session owned by the authenticated user
router.delete('/sessions/:sessionId', authenticate, async (req: AuthRequest, res: Response) => {
  const targetSessionId = typeof req.params.sessionId === 'string' ? req.params.sessionId.trim() : '';
  if (!targetSessionId || targetSessionId.length > 128) {
    return res.status(400).json({ error: 'Invalid session ID' });
  }

  try {
    const result = await pool.query(
      'DELETE FROM user_sessions WHERE user_id = $1 AND session_id = $2 RETURNING session_id',
      [req.userId, targetSessionId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Không tìm thấy phiên đăng nhập của thiết bị này.' });
    }

    res.json({
      success: true,
      revokedSessionId: targetSessionId,
      revokedCurrent: targetSessionId === req.sessionId,
    });
  } catch (error) {
    console.error('Revoke session error:', error);
    res.status(500).json({ error: 'Failed to revoke device session' });
  }
});

// Verify token
router.get('/verify', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const result = await pool.query(
      'SELECT id, username, display_name, email, avatar_url, bio, created_at, is_admin, is_locked FROM users WHERE id = $1',
      [req.userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    const user = result.rows[0];

    if (user.is_locked) {
      return res.status(403).json({
        error: 'Tài khoản của bạn đã bị khóa bởi quản trị viên.',
        code: 'ACCOUNT_LOCKED',
      });
    }

    res.json({
      success: true,
      user: formatUserResponse(user),
    });
  } catch (error) {
    console.error('Verify error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get current user profile
router.get('/profile', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const result = await pool.query(
      'SELECT id, username, display_name, email, avatar_url, bio, created_at, is_admin FROM users WHERE id = $1',
      [req.userId]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }
    res.json({
      success: true,
      user: formatUserResponse(result.rows[0]),
    });
  } catch (error) {
    console.error('Get profile error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Update current user profile (displayName, email, avatarUrl, bio)
router.put('/profile', profileRateLimiter, authenticate, async (req: AuthRequest, res: Response) => {
  const { displayName, email, avatarUrl, bio } = req.body ?? {};

  const normalizedDisplayName =
    typeof displayName === 'string' ? displayName.trim() : undefined;
  const normalizedEmail =
    typeof email === 'string' ? email.trim().toLowerCase() : undefined;
  const normalizedAvatarUrl =
    typeof avatarUrl === 'string' ? avatarUrl.trim() : avatarUrl === null ? '' : undefined;
  const normalizedBio =
    typeof bio === 'string' ? bio.trim() : undefined;

  if (normalizedDisplayName !== undefined && normalizedDisplayName.length > 100) {
    return res.status(400).json({ error: 'Tên hiển thị tối đa 100 ký tự.' });
  }

  if (normalizedBio !== undefined && normalizedBio.length > 500) {
    return res.status(400).json({ error: 'Giới thiệu bản thân tối đa 500 ký tự.' });
  }

  if (normalizedEmail !== undefined && normalizedEmail.length > 0) {
    if (normalizedEmail.length > 255 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      return res.status(400).json({ error: 'Địa chỉ email không hợp lệ.' });
    }
  }

  if (normalizedAvatarUrl !== undefined && normalizedAvatarUrl.length > 0) {
    if (normalizedAvatarUrl.length > 350_000) {
      return res.status(400).json({ error: 'Ảnh đại diện quá lớn. Vui lòng chọn ảnh nhỏ hơn.' });
    }
    const isAllowedAvatar =
      /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(normalizedAvatarUrl) ||
      /^https?:\/\/.+/i.test(normalizedAvatarUrl) ||
      normalizedAvatarUrl.startsWith('/');
    if (!isAllowedAvatar) {
      return res.status(400).json({ error: 'Định dạng ảnh đại diện không hợp lệ.' });
    }
  }

  try {
    if (normalizedEmail !== undefined && normalizedEmail.length > 0) {
      const conflict = await pool.query(
        'SELECT id FROM users WHERE LOWER(email) = LOWER($1) AND id <> $2',
        [normalizedEmail, req.userId]
      );
      if (conflict.rows.length > 0) {
        return res.status(409).json({ error: 'Email này đã được sử dụng bởi tài khoản khác.' });
      }
    }

    const currentRes = await pool.query(
      'SELECT display_name, email, avatar_url, bio FROM users WHERE id = $1',
      [req.userId]
    );
    if (currentRes.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    const current = currentRes.rows[0];
    const nextDisplayName =
      normalizedDisplayName !== undefined ? (normalizedDisplayName || null) : current.display_name;
    const nextEmail =
      normalizedEmail !== undefined ? (normalizedEmail || null) : current.email;
    const nextAvatarUrl =
      normalizedAvatarUrl !== undefined ? (normalizedAvatarUrl || null) : current.avatar_url;
    const nextBio =
      normalizedBio !== undefined ? (normalizedBio || null) : current.bio;

    const updated = await pool.query(
      `UPDATE users
       SET display_name = $1, email = $2, avatar_url = $3, bio = $4, updated_at = NOW()
       WHERE id = $5
       RETURNING id, username, display_name, email, avatar_url, bio, created_at, is_admin`,
      [nextDisplayName, nextEmail, nextAvatarUrl, nextBio, req.userId]
    );

    res.json({
      success: true,
      message: 'Cập nhật hồ sơ thành công!',
      user: formatUserResponse(updated.rows[0]),
    });
  } catch (error: any) {
    if (error?.code === '23505') {
      return res.status(409).json({ error: 'Email này đã được sử dụng bởi tài khoản khác.' });
    }
    console.error('Update profile error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Change password
router.post('/change-password', passwordRateLimiter, authenticate, async (req: AuthRequest, res: Response) => {
  const { currentPassword, newPassword } = req.body;

  if (!currentPassword || !newPassword) {
    return res.status(400).json({ error: 'Current password and new password are required' });
  }

  if (newPassword.length < 6) {
    return res.status(400).json({ error: 'New password must be at least 6 characters' });
  }

  try {
    // Get current user
    const result = await pool.query(
      'SELECT id, password_hash FROM users WHERE id = $1',
      [req.userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    const user = result.rows[0];

    // Verify current password
    const isValidPassword = await bcrypt.compare(currentPassword, user.password_hash);

    if (!isValidPassword) {
      return res.status(401).json({ error: 'Current password is incorrect' });
    }

    // Hash new password
    const newPasswordHash = await bcrypt.hash(newPassword, 10);

    // Update password
    await pool.query(
      'UPDATE users SET password_hash = $1 WHERE id = $2',
      [newPasswordHash, req.userId]
    );

    // Revoke other device sessions after password change while keeping the current device signed in
    if (req.sessionId) {
      await pool.query(
        'DELETE FROM user_sessions WHERE user_id = $1 AND session_id <> $2',
        [req.userId, req.sessionId]
      );
    }

    res.json({
      success: true,
      message: 'Password changed successfully',
    });
  } catch (error) {
    console.error('Change password error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
