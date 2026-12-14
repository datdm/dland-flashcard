import express from 'express';
import cors from 'cors';
import * as dotenv from 'dotenv';
import bcrypt from 'bcrypt';
import http from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import pool, { runMigrations } from './db';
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

// Middleware
app.use(cors({
  origin: (origin, callback) => {
    // Allow requests with no origin (like mobile apps, curl, extension background scripts)
    if (!origin) return callback(null, true);

    // Allow Chrome Extension origins
    if (origin.startsWith('chrome-extension://')) return callback(null, true);

    // Allow Vercel web apps and local environments
    if (
      origin.includes('localhost') ||
      origin.includes('127.0.0.1') ||
      origin.endsWith('.vercel.app') ||
      origin === 'https://flashcard-japanese-eight.vercel.app' ||
      origin === 'https://dland-flashcard.vercel.app' ||
      (process.env.CLIENT_URL && origin.startsWith(process.env.CLIENT_URL))
    ) {
      return callback(null, true);
    }

    // Default allow all origins to prevent extension or client blocks
    return callback(null, true);
  },
  credentials: true,
}));
app.use(express.json({ limit: '100mb' }));
app.use(express.text({ type: 'text/plain', limit: '2mb' }));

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
  const adminUsers = [
    { username: 'admin@dland.com', password: 'admin123' },
    { username: 'admin', password: 'admin123' },
  ];

  for (const item of adminUsers) {
    try {
      const passwordHash = await bcrypt.hash(item.password, 10);
      const checkUser = await pool.query('SELECT id FROM users WHERE username = $1', [item.username]);

      if (checkUser.rows.length > 0) {
        await pool.query(
          'UPDATE users SET is_admin = TRUE, password_hash = $2 WHERE username = $1',
          [item.username, passwordHash]
        );
        console.log(`👤 Verified and updated admin status for "${item.username}"`);
      } else {
        await pool.query(
          'INSERT INTO users (username, password_hash, is_admin) VALUES ($1, $2, TRUE)',
          [item.username, passwordHash]
        );
        console.log(`👤 Created default Admin user "${item.username}" successfully.`);
      }
    } catch (error) {
      console.error(`❌ Failed to ensure admin user "${item.username}":`, error);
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

    // Hook server upgrade event to capture /api/live WebSocket requests
    server.on('upgrade', (request, socket, head) => {
      const url = new URL(request.url || '', `http://${request.headers.host}`);
      if (url.pathname === '/api/live') {
        wss.handleUpgrade(request, socket, head, (ws) => {
          wss.emit('connection', ws, request);
        });
      } else {
        socket.destroy();
      }
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

start();
