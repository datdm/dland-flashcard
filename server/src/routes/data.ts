import express, { Response } from 'express';
import pool from '../db';
import { authenticate, AuthRequest } from '../middleware/auth';

const router = express.Router();

// Get notebooks data
router.get('/notebooks', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const result = await pool.query(
      `SELECT data_value FROM user_data 
       WHERE user_id = $1 AND data_key = $2`,
      [req.userId, 'flashcash-notebooks']
    );

    const notebooks = result.rows[0]?.data_value || [];

    res.json({
      success: true,
      data: notebooks,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Get notebooks error:', error);
    res.status(500).json({ error: 'Failed to load notebooks' });
  }
});

// Get curriculums data
router.get('/curriculums', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const result = await pool.query(
      `SELECT data_value FROM user_data 
       WHERE user_id = $1 AND data_key = $2`,
      [req.userId, 'flashcash-curriculums']
    );

    const curriculums = result.rows[0]?.data_value || [];

    res.json({
      success: true,
      data: curriculums,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Get curriculums error:', error);
    res.status(500).json({ error: 'Failed to load curriculums' });
  }
});

// Get grammar collections data
router.get('/grammar-collections', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const result = await pool.query(
      `SELECT data_value FROM user_data 
       WHERE user_id = $1 AND data_key = $2`,
      [req.userId, 'flashcash-grammar-collections']
    );

    const collections = result.rows[0]?.data_value || [];

    res.json({
      success: true,
      data: collections,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Get grammar collections error:', error);
    res.status(500).json({ error: 'Failed to load grammar collections' });
  }
});

// Get progress data (vocabulary + grammar + kanji)
router.get('/progress', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const vocabResult = await pool.query(
      `SELECT data_value FROM user_data 
       WHERE user_id = $1 AND data_key = $2`,
      [req.userId, 'flashcash-progress']
    );

    const grammarResult = await pool.query(
      `SELECT data_value FROM user_data 
       WHERE user_id = $1 AND data_key = $2`,
      [req.userId, 'flashcash-grammar-progress']
    );

    const kanjiResult = await pool.query(
      `SELECT data_value FROM user_data 
       WHERE user_id = $1 AND data_key = $2`,
      [req.userId, 'flashcash-kanji-progress']
    );

    const exerciseResult = await pool.query(
      `SELECT data_value FROM user_data 
       WHERE user_id = $1 AND data_key = $2`,
      [req.userId, 'flashcash-exercise-progress']
    );

    res.json({
      success: true,
      data: {
        vocabulary: vocabResult.rows[0]?.data_value || {},
        grammar: grammarResult.rows[0]?.data_value || {},
        kanji: kanjiResult.rows[0]?.data_value || {},
        exercise: exerciseResult.rows[0]?.data_value || {},
      },
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Get progress error:', error);
    res.status(500).json({ error: 'Failed to load progress' });
  }
});

// Get settings data
router.get('/settings', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const result = await pool.query(
      `SELECT data_value FROM user_data 
       WHERE user_id = $1 AND data_key = $2`,
      [req.userId, 'flashcash-settings']
    );

    const settings = result.rows[0]?.data_value || {};

    res.json({
      success: true,
      data: settings,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Get settings error:', error);
    res.status(500).json({ error: 'Failed to load settings' });
  }
});

// Get practice history data
router.get('/practice-history', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const result = await pool.query(
      `SELECT data_value FROM user_data 
       WHERE user_id = $1 AND data_key = $2`,
      [req.userId, 'flashcash-practice-history']
    );

    const history = result.rows[0]?.data_value || [];

    res.json({
      success: true,
      data: history,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Get practice history error:', error);
    res.status(500).json({ error: 'Failed to load practice history' });
  }
});

// Get curriculum completed lessons history data
router.get('/curriculum-history', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const result = await pool.query(
      `SELECT data_value FROM user_data 
       WHERE user_id = $1 AND data_key = $2`,
      [req.userId, 'flashcash-curriculum-history']
    );

    const history = result.rows[0]?.data_value || [];

    res.json({
      success: true,
      data: history,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Get curriculum history error:', error);
    res.status(500).json({ error: 'Failed to load curriculum history' });
  }
});

// Get Mazii quick lookup history data
router.get('/mazii-history', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const result = await pool.query(
      `SELECT data_value FROM user_data 
       WHERE user_id = $1 AND data_key = $2`,
      [req.userId, 'dland_mazii_history']
    );

    const history = Array.isArray(result.rows[0]?.data_value) ? result.rows[0].data_value : [];

    res.json({
      success: true,
      data: history,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Get Mazii history error:', error);
    res.status(500).json({ error: 'Failed to load Mazii history' });
  }
});

// Get Monster Shooter game history
router.get('/monster-shooter-history', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const result = await pool.query(
      `SELECT data_value FROM user_data 
       WHERE user_id = $1 AND data_key = $2`,
      [req.userId, 'dland_monster_shooter_history']
    );

    const history = Array.isArray(result.rows[0]?.data_value) ? result.rows[0].data_value : [];

    res.json({
      success: true,
      data: history,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Get monster shooter history error:', error);
    res.status(500).json({ error: 'Failed to load monster shooter history' });
  }
});

// Save a finished Monster Shooter run directly to PostgreSQL
router.post('/monster-shooter-history', authenticate, async (req: AuthRequest, res: Response) => {
  const { record } = req.body;
  if (!record || typeof record !== 'object' || Array.isArray(record) || typeof record.id !== 'string') {
    return res.status(400).json({ error: 'Dữ liệu lượt chơi không hợp lệ' });
  }

  const sanitizedRecord = {
    id: String(record.id).slice(0, 80),
    roomName: String(record.roomName || 'Bắn Quái Vật').slice(0, 100),
    sourceMode: ['ai', 'curriculum', 'notebook'].includes(record.sourceMode) ? record.sourceMode : 'ai',
    level: String(record.level || 'N5').slice(0, 16),
    topicName: String(record.topicName || '').slice(0, 120),
    answerMode: record.answerMode === 'input' ? 'input' : 'quiz',
    maxStageReached: Math.max(1, Math.min(10, Math.round(Number(record.maxStageReached) || 1))),
    clearedAll: Boolean(record.clearedAll),
    score: Math.max(0, Math.round(Number(record.score) || 0)),
    kills: Math.max(0, Math.round(Number(record.kills) || 0)),
    wrongCount: Math.max(0, Math.round(Number(record.wrongCount) || 0)),
    maxCombo: Math.max(0, Math.round(Number(record.maxCombo) || 0)),
    durationSec: Math.max(1, Math.round(Number(record.durationSec) || 1)),
    finishedAt:
      typeof record.finishedAt === 'string' && record.finishedAt.length <= 64
        ? record.finishedAt
        : new Date().toISOString(),
  };

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const existingResult = await client.query(
      `SELECT data_value FROM user_data WHERE user_id = $1 AND data_key = $2 FOR UPDATE`,
      [req.userId, 'dland_monster_shooter_history']
    );

    const existingList: any[] = Array.isArray(existingResult.rows[0]?.data_value)
      ? existingResult.rows[0].data_value
      : [];

    const nextList = [
      sanitizedRecord,
      ...existingList.filter((item) => item && item.id !== sanitizedRecord.id),
    ].slice(0, 50);

    await client.query(
      `INSERT INTO user_data (user_id, data_key, data_value, updated_at)
       VALUES ($1, $2, $3::jsonb, NOW())
       ON CONFLICT (user_id, data_key)
       DO UPDATE SET data_value = $3::jsonb, updated_at = NOW()`,
      [req.userId, 'dland_monster_shooter_history', JSON.stringify(nextList)]
    );

    await client.query('UPDATE users SET last_sync_at = NOW() WHERE id = $1', [req.userId]);
    await client.query('COMMIT');

    res.json({
      success: true,
      data: nextList,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Save monster shooter history error:', error);
    res.status(500).json({ error: 'Failed to save monster shooter history' });
  } finally {
    client.release();
  }
});

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

type ProgressCategory = 'vocab' | 'grammar' | 'kanji';

const PROGRESS_KEY_MAP: Record<ProgressCategory, string> = {
  vocab: 'flashcash-progress',
  grammar: 'flashcash-grammar-progress',
  kanji: 'flashcash-kanji-progress',
};

function buildSafeProgressPatch(
  category: ProgressCategory,
  patch: Record<string, unknown>
): Record<string, unknown> {
  const safePatch: Record<string, unknown> = {};

  if (typeof patch.learned === 'boolean') {
    safePatch.learned = patch.learned;
  }
  if (typeof patch.favorite === 'boolean') {
    safePatch.favorite = patch.favorite;
  }
  if (patch.learnedAt === null) {
    safePatch.learnedAt = null;
  } else if (typeof patch.learnedAt === 'string' && patch.learnedAt.trim().length <= 64) {
    safePatch.learnedAt = patch.learnedAt.trim();
  }

  if (category === 'grammar') {
    if (typeof patch.masteryLevel === 'number' && Number.isFinite(patch.masteryLevel)) {
      safePatch.masteryLevel = Math.max(0, Math.min(5, Math.round(patch.masteryLevel)));
    }
    if (patch.lastPracticedAt === null) {
      safePatch.lastPracticedAt = null;
    } else if (typeof patch.lastPracticedAt === 'string' && patch.lastPracticedAt.trim().length <= 64) {
      safePatch.lastPracticedAt = patch.lastPracticedAt.trim();
    }
  }

  return safePatch;
}

async function handleProgressPatch(
  req: AuthRequest,
  res: Response,
  category: ProgressCategory,
  rawItemId: string
) {
  const userId = req.userId;
  const itemId = typeof rawItemId === 'string' ? rawItemId.trim() : '';

  if (!itemId || itemId.length > 200 || FORBIDDEN_KEYS.has(itemId)) {
    return res.status(400).json({ error: 'ID mục tiến độ không hợp lệ' });
  }

  const patch = req.body;
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    return res.status(400).json({ error: 'Thiếu dữ liệu patch' });
  }

  const safePatch = buildSafeProgressPatch(category, patch as Record<string, unknown>);
  if (Object.keys(safePatch).length === 0) {
    return res.status(400).json({ error: 'Không có trường hợp lệ để cập nhật' });
  }

  const dataKey = PROGRESS_KEY_MAP[category];
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // Lock the user's progress row so rapid clicks or 2 concurrent devices never overwrite each other
    const result = await client.query(
      `SELECT data_value FROM user_data WHERE user_id = $1 AND data_key = $2 FOR UPDATE`,
      [userId, dataKey]
    );

    const existingProgress: Record<string, any> =
      result.rows[0]?.data_value && typeof result.rows[0].data_value === 'object'
        ? { ...result.rows[0].data_value }
        : {};

    const defaultEntry: Record<string, any> =
      category === 'grammar'
        ? { learned: false, favorite: false, masteryLevel: 0 }
        : { learned: false, favorite: false };

    const mergedEntry: Record<string, any> = {
      ...defaultEntry,
      ...(existingProgress[itemId] || {}),
      ...safePatch,
    };

    // Clean up explicit null timestamps (e.g. when unmarking learned)
    if (mergedEntry.learnedAt === null || mergedEntry.learned === false) {
      delete mergedEntry.learnedAt;
    }
    if (mergedEntry.lastPracticedAt === null) {
      delete mergedEntry.lastPracticedAt;
    }

    existingProgress[itemId] = mergedEntry;

    await client.query(
      `INSERT INTO user_data (user_id, data_key, data_value, updated_at)
       VALUES ($1, $2, $3::jsonb, NOW())
       ON CONFLICT (user_id, data_key)
       DO UPDATE SET data_value = $3::jsonb, updated_at = NOW()`,
      [userId, dataKey, JSON.stringify(existingProgress)]
    );

    await client.query('UPDATE users SET last_sync_at = NOW() WHERE id = $1', [userId]);
    await client.query('COMMIT');

    res.json({ success: true, entry: mergedEntry });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error(`Patch ${category} progress error:`, error);
    res.status(500).json({ error: 'Internal server error' });
  } finally {
    client.release();
  }
}

// PATCH /progress/:vocabId – delta update a single vocab's progress (learned/favorite)
router.patch('/progress/:vocabId', authenticate, async (req: AuthRequest, res: Response) => {
  return handleProgressPatch(req, res, 'vocab', req.params.vocabId);
});

// PATCH /grammar-progress/:grammarId – delta update a single grammar point's progress
router.patch('/grammar-progress/:grammarId', authenticate, async (req: AuthRequest, res: Response) => {
  return handleProgressPatch(req, res, 'grammar', req.params.grammarId);
});

// PATCH /kanji-progress/:kanjiId – delta update a single kanji's progress
router.patch('/kanji-progress/:kanjiId', authenticate, async (req: AuthRequest, res: Response) => {
  return handleProgressPatch(req, res, 'kanji', req.params.kanjiId);
});

export default router;
