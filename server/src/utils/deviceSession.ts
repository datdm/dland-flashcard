import crypto from 'crypto';
import { Request } from 'express';
import pool from '../db';

export const MAX_CONCURRENT_DEVICES = 3;
export const SESSION_TTL_DAYS = 7;

export interface DeviceSessionInfo {
  id: string;
  sessionId: string;
  deviceId: string | null;
  deviceName: string;
  deviceType: string;
  browser: string;
  os: string;
  userAgent: string | null;
  ipAddress: string | null;
  createdAt: string;
  lastActiveAt: string;
  expiresAt: string;
  isCurrent?: boolean;
}

interface ParsedDeviceMetadata {
  deviceId: string | null;
  deviceName: string;
  deviceType: string;
  browser: string;
  os: string;
  userAgent: string | null;
  ipAddress: string | null;
}

const ALLOWED_DEVICE_TYPES = new Set(['desktop', 'mobile', 'tablet', 'extension']);

function sanitizeString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

function parseBrowserFromUA(ua: string): string {
  if (!ua) return 'Unknown';
  if (/Edg\//i.test(ua)) return 'Edge';
  if (/OPR\/|Opera/i.test(ua)) return 'Opera';
  if (/coc_coc_browser/i.test(ua)) return 'Cốc Cốc';
  if (/Firefox\/|FxiOS/i.test(ua)) return 'Firefox';
  if (/SamsungBrowser/i.test(ua)) return 'Samsung Internet';
  if (/Chrome\/|CriOS/i.test(ua)) return 'Chrome';
  if (/Safari\//i.test(ua) && !/Chrome\/|CriOS/i.test(ua)) return 'Safari';
  return 'Unknown';
}

function parseOsFromUA(ua: string): string {
  if (!ua) return 'Unknown';
  if (/Windows NT 10\.0/i.test(ua)) return 'Windows';
  if (/Windows/i.test(ua)) return 'Windows';
  if (/iPhone/i.test(ua)) return 'iOS (iPhone)';
  if (/iPad/i.test(ua)) return 'iPadOS';
  if (/Android/i.test(ua)) return 'Android';
  if (/Mac OS X|Macintosh/i.test(ua)) return 'macOS';
  if (/CrOS/i.test(ua)) return 'ChromeOS';
  if (/Linux/i.test(ua)) return 'Linux';
  return 'Unknown';
}

function parseDeviceTypeFromUA(ua: string, origin?: string): string {
  if (origin && origin.startsWith('chrome-extension://')) return 'extension';
  if (!ua) return 'desktop';
  if (/iPad|Tablet|PlayBook|Silk|(Android(?!.*Mobile))/i.test(ua)) return 'tablet';
  if (/Mobile|iPhone|iPod|Android.*Mobile|Windows Phone/i.test(ua)) return 'mobile';
  return 'desktop';
}

function extractIpAddress(req: Request): string | null {
  const forwarded = req.headers['x-forwarded-for'];
  let rawIp = '';
  if (typeof forwarded === 'string' && forwarded.trim()) {
    rawIp = forwarded.split(',')[0].trim();
  } else if (Array.isArray(forwarded) && forwarded.length > 0) {
    rawIp = forwarded[0].split(',')[0].trim();
  } else {
    rawIp = req.ip || req.socket?.remoteAddress || '';
  }

  // Normalize IPv4-mapped IPv6 addresses (e.g. ::ffff:127.0.0.1 -> 127.0.0.1)
  if (rawIp.startsWith('::ffff:')) {
    rawIp = rawIp.slice(7);
  }
  const cleanIp = sanitizeString(rawIp, 64);
  return cleanIp || null;
}

export function extractDeviceMetadata(req: Request): ParsedDeviceMetadata {
  const rawUA = sanitizeString(req.headers['user-agent'], 512);
  const origin = sanitizeString(req.headers.origin, 256);
  const clientInfo =
    req.body && typeof req.body.deviceInfo === 'object' && req.body.deviceInfo !== null
      ? (req.body.deviceInfo as Record<string, unknown>)
      : {};

  const parsedBrowser = parseBrowserFromUA(rawUA);
  const parsedOs = parseOsFromUA(rawUA);
  const parsedType = parseDeviceTypeFromUA(rawUA, origin);

  const clientDeviceId = sanitizeString(clientInfo.deviceId, 128);
  const clientBrowser = sanitizeString(clientInfo.browser, 64);
  const clientOs = sanitizeString(clientInfo.os, 64);
  const clientTypeRaw = sanitizeString(clientInfo.deviceType, 32).toLowerCase();
  const clientName = sanitizeString(clientInfo.deviceName, 160);

  const browser = parsedBrowser !== 'Unknown' ? parsedBrowser : clientBrowser || 'Unknown';
  const os = parsedOs !== 'Unknown' ? parsedOs : clientOs || 'Unknown';
  const deviceType = ALLOWED_DEVICE_TYPES.has(clientTypeRaw) ? clientTypeRaw : parsedType;

  let deviceName = clientName;
  if (!deviceName) {
    if (deviceType === 'extension') {
      deviceName = `Chrome Extension (${os})`;
    } else if (browser !== 'Unknown' && os !== 'Unknown') {
      deviceName = `${browser} trên ${os}`;
    } else if (browser !== 'Unknown') {
      deviceName = browser;
    } else if (os !== 'Unknown') {
      deviceName = os;
    } else {
      deviceName = 'Thiết bị không xác định';
    }
  }

  return {
    deviceId: clientDeviceId || null,
    deviceName: deviceName.slice(0, 160),
    deviceType,
    browser,
    os,
    userAgent: rawUA || null,
    ipAddress: extractIpAddress(req),
  };
}

export function mapSessionRow(row: any, currentSessionId?: string): DeviceSessionInfo {
  return {
    id: row.id,
    sessionId: row.session_id,
    deviceId: row.device_id || null,
    deviceName: row.device_name || 'Thiết bị không xác định',
    deviceType: row.device_type || 'desktop',
    browser: row.browser || 'Unknown',
    os: row.os || 'Unknown',
    userAgent: row.user_agent || null,
    ipAddress: row.ip_address || null,
    createdAt: row.created_at,
    lastActiveAt: row.last_active_at,
    expiresAt: row.expires_at,
    ...(currentSessionId !== undefined ? { isCurrent: row.session_id === currentSessionId } : {}),
  };
}

/**
 * Create a new device session for a user while strictly enforcing MAX_CONCURRENT_DEVICES (3).
 * - Cleans expired sessions first.
 * - Replaces any existing session with the same device_id so re-login on the same device
 *   does not evict the user's other devices.
 * - Evicts the oldest session(s) when total active sessions exceed MAX_CONCURRENT_DEVICES.
 */
export async function createUserSession(
  userId: string,
  req: Request,
  options?: { evictSessionIds?: string[] }
): Promise<{ sessionId: string; session: DeviceSessionInfo; evictedCount: number }> {
  const sessionId = crypto.randomUUID();
  const meta = extractDeviceMetadata(req);
  const rawEvictIds = Array.isArray(options?.evictSessionIds) ? options.evictSessionIds : [];
  const evictSessionIds = Array.from(
    new Set(
      rawEvictIds
        .filter((id): id is string => typeof id === 'string')
        .map((id) => id.trim())
        .filter((id) => id.length > 0 && id.length <= 128)
    )
  ).slice(0, 10);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Serialize concurrent logins for the same user to strictly enforce the 3-device limit
    await client.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [userId]);

    // Remove expired sessions for this user
    await client.query(
      'DELETE FROM user_sessions WHERE user_id = $1 AND expires_at <= NOW()',
      [userId]
    );

    // If the same device logs in again, replace its prior session instead of consuming a second slot
    if (meta.deviceId) {
      await client.query(
        'DELETE FROM user_sessions WHERE user_id = $1 AND device_id = $2',
        [userId, meta.deviceId]
      );
    }

    // Revoke explicitly selected device session(s) chosen by the user during login
    let chosenEvictedCount = 0;
    if (evictSessionIds.length > 0) {
      const chosenResult = await client.query(
        'DELETE FROM user_sessions WHERE user_id = $1 AND session_id = ANY($2::text[])',
        [userId, evictSessionIds]
      );
      chosenEvictedCount = chosenResult.rowCount || 0;
    }

    // Insert new active session with device metadata
    const insertResult = await client.query(
      `INSERT INTO user_sessions (
        user_id,
        session_id,
        device_id,
        device_name,
        device_type,
        browser,
        os,
        user_agent,
        ip_address,
        created_at,
        last_active_at,
        expires_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW(), NOW(), NOW() + ($10::int * INTERVAL '1 day'))
      RETURNING *`,
      [
        userId,
        sessionId,
        meta.deviceId,
        meta.deviceName,
        meta.deviceType,
        meta.browser,
        meta.os,
        meta.userAgent,
        meta.ipAddress,
        SESSION_TTL_DAYS,
      ]
    );

    // Enforce maximum concurrent devices: keep only the newest MAX_CONCURRENT_DEVICES sessions
    const evictResult = await client.query(
      `DELETE FROM user_sessions
       WHERE user_id = $1
         AND id NOT IN (
           SELECT id
           FROM user_sessions
           WHERE user_id = $1
           ORDER BY last_active_at DESC, created_at DESC
           LIMIT $2
         )`,
      [userId, MAX_CONCURRENT_DEVICES]
    );

    await client.query('COMMIT');

    return {
      sessionId,
      session: mapSessionRow(insertResult.rows[0], sessionId),
      evictedCount: chosenEvictedCount + (evictResult.rowCount || 0),
    };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export interface LoginDeviceWarningInfo {
  sessionId: string;
  deviceName: string;
  deviceType: string;
  browser: string;
  os: string;
  lastActiveAt: string;
}

/**
 * Check whether logging in from this request would exceed MAX_CONCURRENT_DEVICES
 * (excluding expired sessions and any existing session on the exact same device_id).
 * Returns sessionId + display metadata so the user can choose which device(s) to log out.
 */
export async function checkDeviceLimitBeforeLogin(
  userId: string,
  req: Request
): Promise<{
  atLimit: boolean;
  activeCount: number;
  maxDevices: number;
  oldestDevice: LoginDeviceWarningInfo | null;
  activeDevices: LoginDeviceWarningInfo[];
}> {
  const meta = extractDeviceMetadata(req);
  const result = await pool.query(
    `SELECT session_id, device_id, device_name, device_type, browser, os, last_active_at
     FROM user_sessions
     WHERE user_id = $1 AND expires_at > NOW()
     ORDER BY last_active_at DESC, created_at DESC`,
    [userId]
  );

  // Re-logging in on the same device replaces its own session and does not evict other devices
  const otherSessions = result.rows.filter(
    (row: any) => !meta.deviceId || !row.device_id || row.device_id !== meta.deviceId
  );

  const activeDevices: LoginDeviceWarningInfo[] = otherSessions.map((row: any) => ({
    sessionId: row.session_id,
    deviceName: row.device_name || 'Thiết bị không xác định',
    deviceType: row.device_type || 'desktop',
    browser: row.browser || 'Unknown',
    os: row.os || 'Unknown',
    lastActiveAt: row.last_active_at,
  }));

  const atLimit = activeDevices.length >= MAX_CONCURRENT_DEVICES;
  const oldestDevice = activeDevices.length > 0 ? activeDevices[activeDevices.length - 1] : null;

  return {
    atLimit,
    activeCount: activeDevices.length,
    maxDevices: MAX_CONCURRENT_DEVICES,
    oldestDevice,
    activeDevices,
  };
}

export async function getUserActiveSessions(
  userId: string,
  currentSessionId?: string
): Promise<DeviceSessionInfo[]> {
  const result = await pool.query(
    `SELECT id, session_id, device_id, device_name, device_type, browser, os, user_agent, ip_address, created_at, last_active_at, expires_at
     FROM user_sessions
     WHERE user_id = $1 AND expires_at > NOW()
     ORDER BY last_active_at DESC, created_at DESC`,
    [userId]
  );

  return result.rows.map((row: any) => mapSessionRow(row, currentSessionId));
}
