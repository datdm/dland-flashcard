"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.authenticate = void 0;
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const db_1 = __importDefault(require("../db"));
const authenticate = async (req, res, next) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ error: 'No token provided' });
    }
    const token = authHeader.substring(7);
    try {
        const decoded = jsonwebtoken_1.default.verify(token, process.env.JWT_SECRET);
        const lockCheck = await db_1.default.query('SELECT is_locked FROM users WHERE id = $1', [decoded.userId]);
        if (lockCheck.rows.length === 0) {
            return res.status(401).json({ error: 'User not found' });
        }
        if (lockCheck.rows[0].is_locked) {
            return res.status(403).json({
                error: 'Tài khoản của bạn đã bị khóa bởi quản trị viên.',
                code: 'ACCOUNT_LOCKED',
            });
        }
        req.userId = decoded.userId;
        next();
    }
    catch (error) {
        return res.status(401).json({ error: 'Invalid or expired token' });
    }
};
exports.authenticate = authenticate;
