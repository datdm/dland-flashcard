import express, { Response } from 'express';
import pool from '../db';
import { authenticate, AuthRequest } from '../middleware/auth';
import { requireAdmin } from '../middleware/adminAuth';
import { getUserActiveSessions, MAX_CONCURRENT_DEVICES } from '../utils/deviceSession';

const router = express.Router();

// GET /api/admin/users - Get all users with stats
router.get('/users', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const result = await pool.query(
      `SELECT 
        u.id, 
        u.username, 
        u.created_at, 
        u.last_sync_at, 
        u.is_admin,
        u.is_locked,
        (SELECT COUNT(*)::int FROM user_sessions s WHERE s.user_id = u.id AND s.expires_at > NOW()) as active_device_count,
        (SELECT data_value FROM user_data WHERE user_id = u.id AND data_key = 'flashcash-settings') as settings,
        (SELECT data_value FROM user_data WHERE user_id = u.id AND data_key = 'flashcash-progress') as progress,
        (SELECT data_value FROM user_data WHERE user_id = u.id AND data_key = 'flashcash-grammar-progress') as grammar_progress,
        (SELECT data_value FROM user_data WHERE user_id = u.id AND data_key = 'flashcash-kanji-progress') as kanji_progress,
        (SELECT data_value FROM user_data WHERE user_id = u.id AND data_key = 'flashcash-notebooks') as notebooks
      FROM users u
      WHERE u.is_admin = FALSE OR u.is_admin IS NULL
      ORDER BY u.created_at DESC`
    );

    const users = result.rows.map((row) => {
      const settings = row.settings || {};
      const progress = row.progress || {};
      const grammarProgress = row.grammar_progress || {};
      const kanjiProgress = row.kanji_progress || {};
      const notebooksData = row.notebooks || {};
      const notebooksList = Array.isArray(notebooksData.notebooks) ? notebooksData.notebooks : [];

      // Calculate counts
      const vocabLearnedCount = Object.values(progress).filter((p: any) => p && p.learned).length;
      const grammarLearnedCount = Object.values(grammarProgress).filter((p: any) => p && p.learned).length;
      const kanjiLearnedCount = Object.values(kanjiProgress).filter((p: any) => p && p.learned).length;

      return {
        id: row.id,
        username: row.username,
        createdAt: row.created_at,
        lastSyncAt: row.last_sync_at,
        isAdmin: !!row.is_admin,
        isLocked: !!row.is_locked,
        activeDeviceCount: Number(row.active_device_count) || 0,
        activeLanguage: settings.activeLangCode || 'ja',
        vocabLearnedCount,
        grammarLearnedCount,
        kanjiLearnedCount,
        notebookCount: notebooksList.length,
      };
    });

    res.json({
      success: true,
      users,
    });
  } catch (error) {
    console.error('Admin get users error:', error);
    res.status(500).json({ error: 'Failed to retrieve users' });
  }
});

// GET /api/admin/users/:userId - Get detailed user study progress
router.get('/users/:userId', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  const { userId } = req.params;

  try {
    // Verify user exists
    const userCheck = await pool.query(
      'SELECT id, username, created_at, last_sync_at, is_admin, is_locked FROM users WHERE id = $1',
      [userId]
    );

    if (userCheck.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    const user = userCheck.rows[0];

    // Fetch all user data keys and active device sessions in parallel
    const [result, sessions] = await Promise.all([
      pool.query('SELECT data_key, data_value FROM user_data WHERE user_id = $1', [userId]),
      getUserActiveSessions(userId),
    ]);

    const data: Record<string, any> = {};
    result.rows.forEach((row) => {
      data[row.data_key] = row.data_value;
    });

    res.json({
      success: true,
      maxDevices: MAX_CONCURRENT_DEVICES,
      sessions,
      user: {
        id: user.id,
        username: user.username,
        createdAt: user.created_at,
        lastSyncAt: user.last_sync_at,
        isAdmin: !!user.is_admin,
        isLocked: !!user.is_locked,
      },
      data: {
        curriculums: data['flashcash-curriculums']?.curriculums || [],
        notebooks: data['flashcash-notebooks']?.notebooks || [],
        progress: data['flashcash-progress'] || {},
        grammarProgress: data['flashcash-grammar-progress'] || {},
        kanjiProgress: data['flashcash-kanji-progress'] || {},
        curriculumHistory: data['flashcash-curriculum-history'] || [],
        settings: data['flashcash-settings'] || {},
      },
    });
  } catch (error) {
    console.error('Admin get user detail error:', error);
    res.status(500).json({ error: 'Failed to retrieve user details' });
  }
});

// PATCH /api/admin/users/:userId/lock - Admin only: Lock or unlock a user account
router.patch('/users/:userId/lock', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  const { userId } = req.params;
  const { isLocked } = req.body;

  if (typeof isLocked !== 'boolean') {
    return res.status(400).json({ error: 'isLocked must be a boolean' });
  }

  if (req.userId === userId) {
    return res.status(400).json({ error: 'Không thể tự khóa tài khoản quản trị viên của chính mình.' });
  }

  try {
    const existing = await pool.query(
      'SELECT id, username, is_admin FROM users WHERE id = $1',
      [userId]
    );

    if (existing.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    if (existing.rows[0].is_admin) {
      return res.status(403).json({ error: 'Không thể khóa tài khoản Quản trị viên.' });
    }

    const updated = await pool.query(
      'UPDATE users SET is_locked = $1 WHERE id = $2 RETURNING id, username, is_locked',
      [isLocked, userId]
    );

    // Immediately terminate all active device sessions when locking an account
    if (isLocked) {
      await pool.query('DELETE FROM user_sessions WHERE user_id = $1', [userId]);
    }

    const row = updated.rows[0];
    res.json({
      success: true,
      user: {
        id: row.id,
        username: row.username,
        isLocked: !!row.is_locked,
      },
    });
  } catch (error) {
    console.error('Admin lock/unlock user error:', error);
    res.status(500).json({ error: 'Không thể cập nhật trạng thái khóa người dùng' });
  }
});

// DELETE /api/admin/users/:userId/sessions/:sessionId - Admin only: Revoke a specific device session
router.delete(
  '/users/:userId/sessions/:sessionId',
  authenticate,
  requireAdmin,
  async (req: AuthRequest, res: Response) => {
    const { userId } = req.params;
    const sessionId = typeof req.params.sessionId === 'string' ? req.params.sessionId.trim() : '';

    if (!sessionId || sessionId.length > 128) {
      return res.status(400).json({ error: 'Mã phiên thiết bị không hợp lệ.' });
    }

    try {
      const deleted = await pool.query(
        'DELETE FROM user_sessions WHERE user_id = $1 AND session_id = $2 RETURNING session_id',
        [userId, sessionId]
      );

      if (deleted.rows.length === 0) {
        return res.status(404).json({ error: 'Không tìm thấy phiên đăng nhập của thiết bị này.' });
      }

      res.json({ success: true, revokedSessionId: sessionId });
    } catch (error) {
      console.error('Admin revoke user session error:', error);
      res.status(500).json({ error: 'Không thể đăng xuất thiết bị này.' });
    }
  }
);

// DELETE /api/admin/users/:userId - Admin only: Permanently delete a non-admin user account
router.delete('/users/:userId', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  const { userId } = req.params;

  if (req.userId === userId) {
    return res.status(400).json({ error: 'Không thể tự xóa tài khoản quản trị viên của chính mình.' });
  }

  try {
    const existing = await pool.query(
      'SELECT id, username, is_admin FROM users WHERE id = $1',
      [userId]
    );

    if (existing.rows.length === 0) {
      return res.status(404).json({ error: 'Không tìm thấy tài khoản người dùng.' });
    }

    if (existing.rows[0].is_admin) {
      return res.status(403).json({ error: 'Không thể xóa tài khoản Quản trị viên.' });
    }

    const deleted = await pool.query(
      'DELETE FROM users WHERE id = $1 RETURNING id, username',
      [userId]
    );

    res.json({
      success: true,
      deletedUser: deleted.rows[0],
    });
  } catch (error) {
    console.error('Admin delete user error:', error);
    res.status(500).json({ error: 'Không thể xóa tài khoản người dùng.' });
  }
});

// GET /api/admin/nav-dev-overrides - Public endpoint: fetch admin's nav dev item overrides
// All users (including unauthenticated) can read this to know which items are dev-only
router.get('/nav-dev-overrides', async (req: AuthRequest, res: Response) => {
  try {
    const result = await pool.query(
      `SELECT value FROM app_settings WHERE key = 'nav_dev_item_overrides'`
    );
    const overrides = result.rows[0]?.value ?? {};
    res.json({ success: true, overrides });
  } catch (error) {
    console.error('Get nav dev overrides error:', error);
    res.status(500).json({ error: 'Failed to load nav dev overrides' });
  }
});

// PUT /api/admin/nav-dev-overrides - Admin only: save nav dev item overrides to DB
router.put('/nav-dev-overrides', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  const { overrides } = req.body;
  if (!overrides || typeof overrides !== 'object') {
    return res.status(400).json({ error: 'Invalid overrides payload' });
  }
  try {
    await pool.query(
      `INSERT INTO app_settings (key, value, updated_at)
       VALUES ('nav_dev_item_overrides', $1, NOW())
       ON CONFLICT (key) DO UPDATE SET value = $1, updated_at = NOW()`,
      [JSON.stringify(overrides)]
    );
    res.json({ success: true });
  } catch (error) {
    console.error('Save nav dev overrides error:', error);
    res.status(500).json({ error: 'Failed to save nav dev overrides' });
  }
});

// GET /api/admin/language-status-overrides - Public endpoint: fetch admin's language active/coming_soon overrides
// All users (including unauthenticated) can read this to know which languages are active or coming soon
router.get('/language-status-overrides', async (req: AuthRequest, res: Response) => {
  try {
    const result = await pool.query(
      `SELECT value FROM app_settings WHERE key = 'language_status_overrides'`
    );
    const overrides = result.rows[0]?.value ?? {};
    res.json({ success: true, overrides });
  } catch (error) {
    console.error('Get language status overrides error:', error);
    res.status(500).json({ error: 'Failed to load language status overrides' });
  }
});

// PUT /api/admin/language-status-overrides - Admin only: save language active/coming_soon overrides to DB
router.put('/language-status-overrides', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  const { overrides } = req.body;
  if (!overrides || typeof overrides !== 'object' || Array.isArray(overrides)) {
    return res.status(400).json({ error: 'Invalid overrides payload' });
  }

  const sanitized: Record<string, 'active' | 'coming_soon'> = {};
  for (const [langCode, status] of Object.entries(overrides)) {
    if (status === 'active' || status === 'coming_soon') {
      sanitized[langCode] = status;
    }
  }

  try {
    await pool.query(
      `INSERT INTO app_settings (key, value, updated_at)
       VALUES ('language_status_overrides', $1, NOW())
       ON CONFLICT (key) DO UPDATE SET value = $1, updated_at = NOW()`,
      [JSON.stringify(sanitized)]
    );
    res.json({ success: true, overrides: sanitized });
  } catch (error) {
    console.error('Save language status overrides error:', error);
    res.status(500).json({ error: 'Failed to save language status overrides' });
  }
});

// GET /api/admin/curriculum-final-exam-overrides - Public endpoint: fetch per-curriculum final exam open/close overrides
// All users can read this to know which curriculum final exams have been opened early by Admin
router.get('/curriculum-final-exam-overrides', async (_req: AuthRequest, res: Response) => {
  try {
    const result = await pool.query(
      `SELECT value FROM app_settings WHERE key = 'curriculum_final_exam_overrides'`
    );
    const raw = result.rows[0]?.value;
    const overrides: Record<string, 'open' | 'close'> = {};
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      for (const [bookId, status] of Object.entries(raw)) {
        if (
          typeof bookId === 'string' &&
          bookId.length > 0 &&
          bookId.length <= 160 &&
          bookId !== '__proto__' &&
          bookId !== 'constructor' &&
          bookId !== 'prototype' &&
          (status === 'open' || status === 'close')
        ) {
          overrides[bookId] = status;
        }
      }
    }
    res.json({ success: true, overrides });
  } catch (error) {
    console.error('Get curriculum final exam overrides error:', error);
    res.status(500).json({ error: 'Failed to load curriculum final exam overrides' });
  }
});

// PUT /api/admin/curriculum-final-exam-overrides - Admin only: set per-curriculum final exam open/close overrides
router.put('/curriculum-final-exam-overrides', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  const { overrides } = req.body;
  if (!overrides || typeof overrides !== 'object' || Array.isArray(overrides)) {
    return res.status(400).json({ error: 'Invalid overrides payload' });
  }

  const entries = Object.entries(overrides);
  if (entries.length > 500) {
    return res.status(400).json({ error: 'Too many override entries' });
  }

  const sanitized: Record<string, 'open' | 'close'> = Object.create(null);
  for (const [bookId, status] of entries) {
    if (
      typeof bookId === 'string' &&
      bookId.trim().length > 0 &&
      bookId.length <= 160 &&
      bookId !== '__proto__' &&
      bookId !== 'constructor' &&
      bookId !== 'prototype' &&
      (status === 'open' || status === 'close')
    ) {
      sanitized[bookId.trim()] = status;
    }
  }

  try {
    await pool.query(
      `INSERT INTO app_settings (key, value, updated_at)
       VALUES ('curriculum_final_exam_overrides', $1, NOW())
       ON CONFLICT (key) DO UPDATE SET value = $1, updated_at = NOW()`,
      [JSON.stringify(sanitized)]
    );
    res.json({ success: true, overrides: sanitized });
  } catch (error) {
    console.error('Save curriculum final exam overrides error:', error);
    res.status(500).json({ error: 'Failed to save curriculum final exam overrides' });
  }
});

// GET /api/admin/hidden-curriculums - Public endpoint: fetch admin-hidden curriculum book IDs
router.get('/hidden-curriculums', async (_req: AuthRequest, res: Response) => {
  try {
    const result = await pool.query(
      `SELECT value FROM app_settings WHERE key = 'hidden_curriculum_ids'`
    );
    const hasServerConfig = result.rows.length > 0;
    const raw = result.rows[0]?.value;
    const hiddenIds: string[] = [];
    const seen = new Set<string>();
    if (Array.isArray(raw)) {
      for (const item of raw) {
        if (typeof item === 'string') {
          const trimmed = item.trim();
          if (trimmed.length > 0 && trimmed.length <= 160 && !seen.has(trimmed)) {
            seen.add(trimmed);
            hiddenIds.push(trimmed);
          }
        }
      }
    }
    res.json({ success: true, hiddenIds, hasServerConfig });
  } catch (error) {
    console.error('Get hidden curriculums error:', error);
    res.status(500).json({ error: 'Failed to load hidden curriculums' });
  }
});

// PUT /api/admin/hidden-curriculums - Admin only: set globally hidden curriculum book IDs
router.put('/hidden-curriculums', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  const { hiddenIds } = req.body;
  if (!Array.isArray(hiddenIds)) {
    return res.status(400).json({ error: 'Invalid hiddenIds payload' });
  }

  if (hiddenIds.length > 500) {
    return res.status(400).json({ error: 'Too many hidden curriculum entries' });
  }

  const sanitized: string[] = [];
  const seen = new Set<string>();
  for (const item of hiddenIds) {
    if (typeof item === 'string') {
      const trimmed = item.trim();
      if (trimmed.length > 0 && trimmed.length <= 160 && !seen.has(trimmed)) {
        seen.add(trimmed);
        sanitized.push(trimmed);
      }
    }
  }

  try {
    await pool.query(
      `INSERT INTO app_settings (key, value, updated_at)
       VALUES ('hidden_curriculum_ids', $1, NOW())
       ON CONFLICT (key) DO UPDATE SET value = $1, updated_at = NOW()`,
      [JSON.stringify(sanitized)]
    );
    res.json({ success: true, hiddenIds: sanitized, hasServerConfig: true });
  } catch (error) {
    console.error('Save hidden curriculums error:', error);
    res.status(500).json({ error: 'Failed to save hidden curriculums' });
  }
});

// GET /api/admin/export-full-db - Admin only: Export full system database (All users, user data, backup history, settings)
router.get('/export-full-db', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const usersResult = await pool.query(
      `SELECT id, username, password_hash, created_at, last_sync_at, is_admin, COALESCE(is_locked, FALSE) AS is_locked
       FROM users
       ORDER BY created_at DESC`
    );
    const userDataResult = await pool.query(
      `SELECT id, user_id, data_key, data_value, updated_at FROM user_data`
    );
    const backupHistoryResult = await pool.query(
      `SELECT id, user_id, backup_data, created_at, backup_type, data_keys, note FROM backup_history ORDER BY created_at DESC`
    );
    const appSettingsResult = await pool.query(
      `SELECT key, value, updated_at FROM app_settings`
    );

    res.json({
      success: true,
      version: '2.1.0',
      type: 'FULL_SYSTEM_DATABASE_DUMP',
      exportedAt: new Date().toISOString(),
      metadata: {
        exportedBy: req.userId || 'Admin',
        totalUsers: usersResult.rows.length,
        totalUserDataRecords: userDataResult.rows.length,
        totalBackups: backupHistoryResult.rows.length,
        totalAppSettings: appSettingsResult.rows.length,
      },
      users: usersResult.rows,
      userData: userDataResult.rows,
      backupHistory: backupHistoryResult.rows,
      appSettings: appSettingsResult.rows,
    });
  } catch (error: any) {
    console.error('Export full system DB error:', error);
    res.status(500).json({ error: error.message || 'Lỗi khi xuất toàn bộ database hệ thống' });
  }
});

function toPgJsonbParam(value: unknown): string {
  if (value === undefined) return 'null';
  return JSON.stringify(value);
}

function toPgJsonbObjectParam(value: unknown): string {
  if (value === undefined || value === null) return '{}';
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        JSON.parse(trimmed);
        return trimmed;
      } catch {
        // Fall through to JSON.stringify
      }
    }
  }
  return JSON.stringify(value);
}

// POST /api/admin/import-full-db - Admin only: Import/Restore full system database (All users, user data, backup history, settings)
router.post('/import-full-db', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  const { dump, mode = 'merge' } = req.body;
  if (!dump || typeof dump !== 'object') {
    return res.status(400).json({ error: 'Dữ liệu dump không hợp lệ' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    if (mode === 'replace') {
      await client.query('DELETE FROM backup_history');
      await client.query('DELETE FROM user_data');
      await client.query('DELETE FROM users WHERE is_admin IS NOT TRUE');
    }

    let usersImported = 0;
    let usersMappedByUsername = 0;
    let userDataImported = 0;
    let backupsImported = 0;
    let settingsImported = 0;
    let skippedOrphans = 0;

    // Map old user IDs from dump -> actual user IDs in target DB (handles fresh DB where default admins have new UUIDs)
    const userIdMap = new Map<string, string>();

    // Restore users
    if (Array.isArray(dump.users)) {
      for (const u of dump.users) {
        if (!u.id || !u.username) continue;

        const existingByUsername = await client.query(
          'SELECT id, is_admin FROM users WHERE username = $1',
          [u.username]
        );

        if (existingByUsername.rows.length > 0) {
          const existing = existingByUsername.rows[0];
          userIdMap.set(u.id, existing.id);
          if (existing.id !== u.id) {
            usersMappedByUsername++;
          }

          // Preserve current admin password on target DB if already admin; otherwise restore password_hash too
          if (existing.is_admin) {
            await client.query(
              `UPDATE users
               SET last_sync_at = COALESCE($2, last_sync_at),
                   is_admin = TRUE,
                   is_locked = FALSE
               WHERE id = $1`,
              [existing.id, u.last_sync_at || null]
            );
          } else {
            await client.query(
              `UPDATE users
               SET password_hash = COALESCE(NULLIF($2, ''), password_hash),
                   last_sync_at = COALESCE($3, last_sync_at),
                   is_admin = $4,
                   is_locked = $5
               WHERE id = $1`,
              [
                existing.id,
                u.password_hash || '',
                u.last_sync_at || null,
                !!u.is_admin,
                !!u.is_locked,
              ]
            );
          }
          usersImported++;
        } else {
          const inserted = await client.query(
            `INSERT INTO users (id, username, password_hash, created_at, last_sync_at, is_admin, is_locked)
             VALUES ($1, $2, $3, $4, $5, $6, $7)
             ON CONFLICT (id) DO UPDATE SET
               username = EXCLUDED.username,
               password_hash = COALESCE(NULLIF(EXCLUDED.password_hash, ''), users.password_hash),
               last_sync_at = EXCLUDED.last_sync_at,
               is_admin = EXCLUDED.is_admin,
               is_locked = EXCLUDED.is_locked
             RETURNING id`,
            [
              u.id,
              u.username,
              u.password_hash || '$2b$10$dummyhashforrestoreduser',
              u.created_at || new Date(),
              u.last_sync_at || null,
              !!u.is_admin,
              !!u.is_locked,
            ]
          );
          userIdMap.set(u.id, inserted.rows[0].id);
          usersImported++;
        }
      }
    }

    // Collect all valid user IDs currently in target DB to prevent FK violations on orphan records
    const allUsersNow = await client.query('SELECT id FROM users');
    const validUserIds = new Set<string>(allUsersNow.rows.map((r) => r.id));

    // Restore user_data
    if (Array.isArray(dump.userData)) {
      for (const ud of dump.userData) {
        if (!ud.user_id || !ud.data_key) continue;
        const targetUserId = userIdMap.get(ud.user_id) || ud.user_id;
        if (!validUserIds.has(targetUserId)) {
          skippedOrphans++;
          continue;
        }
        await client.query(
          `INSERT INTO user_data (user_id, data_key, data_value, updated_at)
           VALUES ($1, $2, $3::jsonb, $4)
           ON CONFLICT (user_id, data_key) DO UPDATE SET
             data_value = EXCLUDED.data_value,
             updated_at = EXCLUDED.updated_at`,
          [
            targetUserId,
            ud.data_key,
            toPgJsonbParam(ud.data_value),
            ud.updated_at || new Date(),
          ]
        );
        userDataImported++;
      }
    }

    // Restore backup_history
    if (Array.isArray(dump.backupHistory)) {
      for (const bh of dump.backupHistory) {
        if (!bh.user_id || !bh.backup_data) continue;
        const targetUserId = userIdMap.get(bh.user_id) || bh.user_id;
        if (!validUserIds.has(targetUserId)) {
          skippedOrphans++;
          continue;
        }
        await client.query(
          `INSERT INTO backup_history (id, user_id, backup_data, created_at, backup_type, data_keys, note)
           VALUES (COALESCE($1, gen_random_uuid()), $2, $3::jsonb, $4, $5, $6, $7)
           ON CONFLICT (id) DO UPDATE SET
             user_id = EXCLUDED.user_id,
             backup_data = EXCLUDED.backup_data,
             note = EXCLUDED.note`,
          [
            bh.id || null,
            targetUserId,
            toPgJsonbObjectParam(bh.backup_data),
            bh.created_at || new Date(),
            bh.backup_type || 'auto',
            Array.isArray(bh.data_keys) ? bh.data_keys : [],
            bh.note || null,
          ]
        );
        backupsImported++;
      }
    }

    // Restore app_settings
    if (Array.isArray(dump.appSettings)) {
      for (const s of dump.appSettings) {
        if (!s.key) continue;
        await client.query(
          `INSERT INTO app_settings (key, value, updated_at)
           VALUES ($1, $2::jsonb, $3)
           ON CONFLICT (key) DO UPDATE SET
             value = EXCLUDED.value,
             updated_at = EXCLUDED.updated_at`,
          [
            s.key,
            toPgJsonbParam(s.value),
            s.updated_at || new Date(),
          ]
        );
        settingsImported++;
      }
    }

    await client.query('COMMIT');

    res.json({
      success: true,
      message: `Đã nhập thành công toàn bộ System Database (${usersImported} người dùng, ${userDataImported} bản ghi dữ liệu, ${backupsImported} bản backup, ${settingsImported} cấu hình${skippedOrphans > 0 ? `, bỏ qua ${skippedOrphans} bản ghi mồ côi` : ''})!`,
      stats: {
        usersImported,
        usersMappedByUsername,
        userDataImported,
        backupsImported,
        settingsImported,
        skippedOrphans,
      },
    });
  } catch (error: any) {
    await client.query('ROLLBACK');
    console.error('Import full system DB error:', error);
    res.status(500).json({ error: error.message || 'Lỗi khi nhập toàn bộ database hệ thống' });
  } finally {
    client.release();
  }
});

export default router;
