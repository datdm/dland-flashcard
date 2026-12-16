import express from 'express';
import cors from 'cors';
import * as dotenv from 'dotenv';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import http from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import pool, { runMigrations } from './db';
import { createRateLimiter } from './middleware/rateLimit';
import authRoutes from './routes/auth';
import syncRoutes from './routes/sync';
import backupRoutes from './routes/backup';
import vocabRoutes from './routes/vocab';
import dataRoutes from './routes/data';
import adminRoutes from './routes/admin';
import battleRoutes from './routes/battle';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3001;

// Trust first reverse proxy (Render / Vercel / Nginx) for accurate req.ip & rate limiting
app.set('trust proxy', 1);
app.disable('x-powered-by');

// Security headers middleware
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), geolocation=()');
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});

const EXTRA_ALLOWED_ORIGINS = new Set(
  (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean)
);
const ALLOWED_EXTENSION_IDS = new Set(
  (process.env.ALLOWED_EXTENSION_IDS || '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean)
);

function isOriginAllowed(origin: string): boolean {
  if (
    origin === 'https://flashcard-japanese-eight.vercel.app' ||
    origin === 'https://dland-flashcard.vercel.app' ||
    EXTRA_ALLOWED_ORIGINS.has(origin) ||
    (process.env.CLIENT_URL && origin === process.env.CLIENT_URL.replace(/\/+$/, ''))
  ) {
    return true;
  }

  // Allow localhost / 127.0.0.1 for local development
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) {
    return true;
  }

  // Allow Chrome Extension origins (optionally restricted via ALLOWED_EXTENSION_IDS)
  if (origin.startsWith('chrome-extension://')) {
    if (ALLOWED_EXTENSION_IDS.size === 0) return true;
    const extId = origin.replace('chrome-extension://', '').split('/')[0];
    return ALLOWED_EXTENSION_IDS.has(extId);
  }

  // Allow Vercel preview deployments of this project
  if (/^https:\/\/(flashcard-japanese|dland-flashcard)[a-z0-9-]*\.vercel\.app$/i.test(origin)) {
    return true;
  }

  return false;
}

// Strict CORS allowlist
app.use(cors({
  origin: (origin, callback) => {
    // Allow requests with no origin (health checks, server-to-server, mobile apps)
    if (!origin) return callback(null, true);
    if (isOriginAllowed(origin)) return callback(null, true);
    return callback(null, false);
  },
  credentials: true,
}));

// Larger JSON body limit ONLY for full-database import endpoints
const largeJsonParser = express.json({ limit: '100mb' });
app.use('/api/admin/import-full-db', largeJsonParser);
app.use('/api/sync/import-full', largeJsonParser);

// Safe default body limits for all other endpoints
app.use(express.json({ limit: '5mb' }));
app.use(express.text({ type: 'text/plain', limit: '2mb' }));

// Global API rate limiter (generous for normal usage & sync, blocks flood attacks)
const globalApiLimiter = createRateLimiter({
  keyPrefix: 'global-api',
  windowMs: 60 * 1000,
  max: 300,
  message: 'Hệ thống đang nhận quá nhiều yêu cầu từ địa chỉ của bạn. Vui lòng thử lại sau 1 phút.',
});
app.use('/api', globalApiLimiter);

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/sync', syncRoutes);
app.use('/api/backup', backupRoutes);
app.use('/api/vocab', vocabRoutes);
app.use('/api/data', dataRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/battle', battleRoutes);

// Error handler
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error('Error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

async function ensureDefaultAdmin() {
  const initPassword = process.env.ADMIN_INIT_PASSWORD?.trim();
  const adminUsernames = ['admin@dland.com', 'admin'];

  for (const username of adminUsernames) {
    try {
      const checkUser = await pool.query('SELECT id, is_admin FROM users WHERE username = $1', [username]);

      if (checkUser.rows.length > 0) {
        // Never overwrite an existing admin's password_hash on restart; only ensure is_admin flag
        if (!checkUser.rows[0].is_admin) {
          await pool.query('UPDATE users SET is_admin = TRUE WHERE username = $1', [username]);
        }
        console.log(`👤 Verified existing admin account "${username}" (password preserved)`);
      } else if (initPassword && initPassword.length >= 8) {
        const passwordHash = await bcrypt.hash(initPassword, 12);
        await pool.query(
          'INSERT INTO users (username, password_hash, is_admin) VALUES ($1, $2, TRUE)',
          [username, passwordHash]
        );
        console.log(`👤 Bootstrapped initial admin user "${username}" from ADMIN_INIT_PASSWORD.`);
      } else {
        console.warn(
          `⚠️ Admin account "${username}" does not exist. Set ADMIN_INIT_PASSWORD (>=8 chars) to bootstrap it.`
        );
      }
    } catch (error) {
      console.error(`❌ Failed to ensure admin user "${username}":`, error);
    }
  }
}

// Start server
async function start() {
  try {
    // Run database migrations
    console.log('🔄 Running database migrations...');
    await runMigrations();

    // Ensure default admin user exists
    console.log('👤 Ensuring default admin user...');
    await ensureDefaultAdmin();

    const server = app.listen(PORT, () => {
      console.log(`🚀 Server is running on port ${PORT}`);
      console.log(`📊 Health check: http://localhost:${PORT}/health`);
    });

    // Initialize WebSocket server for Gemini Multimodal Live API proxy
    const wss = new WebSocketServer({ noServer: true });

    wss.on('connection', (ws: any, request: http.IncomingMessage) => {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        console.error('❌ GEMINI_API_KEY is not defined in environment variables');
        ws.close(1011, 'GEMINI_API_KEY is not configured on the server');
        return;
      }

      console.log('🔌 Client WebSocket connected. Establishing connection to Gemini Live...');

      // Connect to Gemini Multimodal Live API (v1beta version)
      const geminiUrl = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${apiKey}`;
      const geminiWs = new WebSocket(geminiUrl);
      
      const messageQueue: { message: any; isBinary: boolean }[] = [];

      geminiWs.on('open', () => {
        console.log('✅ Connected to Gemini Live API (v1beta)');
        // Flush buffered messages (including initial setup message)
        while (messageQueue.length > 0) {
          const item = messageQueue.shift();
          if (item && geminiWs.readyState === WebSocket.OPEN) {
            geminiWs.send(item.message, { binary: item.isBinary });
          }
        }
      });

      // Forward client message to Gemini (or buffer if connection is not open yet)
      ws.on('message', (message: any, isBinary: boolean) => {
        if (geminiWs.readyState === WebSocket.OPEN) {
          geminiWs.send(message, { binary: isBinary });
        } else {
          messageQueue.push({ message, isBinary });
        }
      });

      // Forward Gemini message back to client
      geminiWs.on('message', (message: any, isBinary: boolean) => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(message, { binary: isBinary });
        }
      });

      ws.on('close', () => {
        console.log('🔌 Client WebSocket disconnected');
        geminiWs.close();
      });

      geminiWs.on('close', (code, reason) => {
        const reasonStr = reason ? reason.toString('utf-8') : '';
        console.log(`🔌 Gemini Live API disconnected. Code: ${code}, Reason: ${reasonStr}`);
        if (ws.readyState === WebSocket.OPEN) {
          ws.close(code || 1000, reasonStr || 'Gemini connection closed');
        }
      });

      ws.on('error', (error: any) => {
        console.error('❌ Client WS error:', error);
        geminiWs.close();
      });

      geminiWs.on('error', (error: any) => {
        console.error('❌ Gemini WS error:', error);
        ws.close();
      });
    });

    // Hook server upgrade event to capture /api/live WebSocket requests (JWT authenticated)
    server.on('upgrade', async (request, socket, head) => {
      const url = new URL(request.url || '', `http://${request.headers.host || 'localhost'}`);
      if (url.pathname !== '/api/live') {
        socket.destroy();
        return;
      }

      const authHeader = request.headers.authorization;
      const bearerToken =
        typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
          ? authHeader.slice(7).trim()
          : '';
      const queryToken = url.searchParams.get('token')?.trim() || '';
      const token = bearerToken || queryToken;

      if (!token || !process.env.JWT_SECRET) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }

      try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET) as {
          userId: string;
          sessionId?: string;
        };
        const sessionCheck = await pool.query(
          `SELECT u.is_locked, s.id AS session_row_id
           FROM users u
           LEFT JOIN user_sessions s
             ON s.user_id = u.id
            AND s.session_id = $2
            AND s.expires_at > NOW()
           WHERE u.id = $1`,
          [decoded.userId, decoded.sessionId || '']
        );
        const row = sessionCheck.rows[0];
        if (!row || row.is_locked || !decoded.sessionId || !row.session_row_id) {
          socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
          socket.destroy();
          return;
        }
      } catch {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }

      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

start();
