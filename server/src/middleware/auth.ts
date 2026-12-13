import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import pool from '../db';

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
    const lockCheck = await pool.query(
      'SELECT is_locked, active_session_id FROM users WHERE id = $1',
      [decoded.userId]
    );
    if (lockCheck.rows.length === 0) {
      return res.status(401).json({ error: 'User not found' });
    }
    const row = lockCheck.rows[0];
    if (row.is_locked) {
      return res.status(403).json({
        error: 'Tài khoản của bạn đã bị khóa bởi quản trị viên.',
        code: 'ACCOUNT_LOCKED',
      });
    }
    if (!row.active_session_id || !decoded.sessionId || decoded.sessionId !== row.active_session_id) {
      return res.status(401).json({
        error: 'Tài khoản đã được đăng nhập trên thiết bị khác. Phiên hiện tại đã bị đăng xuất.',
        code: 'SESSION_REVOKED',
      });
    }
    req.userId = decoded.userId;
    req.sessionId = decoded.sessionId;
    next();
  } catch (error) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
};
