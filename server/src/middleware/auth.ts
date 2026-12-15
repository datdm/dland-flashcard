import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import pool from '../db';
import { MAX_CONCURRENT_DEVICES } from '../utils/deviceSession';

export interface AuthRequest extends Request {
  userId?: string;
  sessionId?: string;
}

export const authenticate = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'No token provided' });
  }

  const token = authHeader.substring(7);

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET!) as {
      userId: string;
      sessionId?: string;
    };
    const sessionCheck = await pool.query(
      `SELECT u.is_locked, s.id AS session_row_id, s.last_active_at
       FROM users u
       LEFT JOIN user_sessions s
         ON s.user_id = u.id
        AND s.session_id = $2
        AND s.expires_at > NOW()
       WHERE u.id = $1`,
      [decoded.userId, decoded.sessionId || '']
    );
    if (sessionCheck.rows.length === 0) {
      return res.status(401).json({ error: 'User not found' });
    }
    const row = sessionCheck.rows[0];
    if (row.is_locked) {
      return res.status(403).json({
        error: 'Tài khoản của bạn đã bị khóa bởi quản trị viên.',
        code: 'ACCOUNT_LOCKED',
      });
    }
    if (!decoded.sessionId || !row.session_row_id) {
      return res.status(401).json({
        error: `Phiên đăng nhập này đã bị đăng xuất (tài khoản hỗ trợ tối đa ${MAX_CONCURRENT_DEVICES} thiết bị đăng nhập cùng lúc).`,
        code: 'SESSION_REVOKED',
      });
    }

    // Throttle last_active_at updates (at most once per minute per session)
    const lastActiveMs = row.last_active_at ? new Date(row.last_active_at).getTime() : 0;
    if (Date.now() - lastActiveMs > 60_000) {
      pool
        .query('UPDATE user_sessions SET last_active_at = NOW() WHERE id = $1', [row.session_row_id])
        .catch(() => {});
    }

    req.userId = decoded.userId;
    req.sessionId = decoded.sessionId;
    next();
  } catch (error) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
};
