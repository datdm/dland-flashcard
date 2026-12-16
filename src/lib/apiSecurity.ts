import { NextRequest, NextResponse } from "next/server";

interface Bucket {
  count: number;
  resetAt: number;
}

declare global {
  // eslint-disable-next-line no-var
  var __learndNextApiRateLimitStore: Map<string, Bucket> | undefined;
}

function getStore(): Map<string, Bucket> {
  if (!globalThis.__learndNextApiRateLimitStore) {
    globalThis.__learndNextApiRateLimitStore = new Map<string, Bucket>();
  }
  return globalThis.__learndNextApiRateLimitStore;
}

export function getClientIpFromNextReq(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded && forwarded.trim()) {
    return forwarded.split(",")[0].trim();
  }
  const realIp = req.headers.get("x-real-ip");
  if (realIp && realIp.trim()) return realIp.trim();
  return "unknown";
}

/**
 * Lightweight per-IP sliding window rate limiter for Next.js App Router endpoints.
 * Returns a 429 NextResponse when exceeded, or null when allowed.
 */
export function enforceNextApiRateLimit(
  req: NextRequest,
  options: { key: string; limit: number; windowMs: number; message?: string }
): NextResponse | null {
  const store = getStore();
  const now = Date.now();

  // Opportunistic cleanup when map grows
  if (store.size > 1500) {
    for (const [k, b] of store.entries()) {
      if (b.resetAt <= now) store.delete(k);
    }
  }

  const ip = getClientIpFromNextReq(req);
  const bucketKey = `${options.key}:${ip}`;
  const existing = store.get(bucketKey);

  if (!existing || existing.resetAt <= now) {
    store.set(bucketKey, { count: 1, resetAt: now + options.windowMs });
    return null;
  }

  existing.count += 1;
  if (existing.count > options.limit) {
    const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
    return NextResponse.json(
      {
        error:
          options.message ||
          "Bạn đã gửi quá nhiều yêu cầu liên tiếp. Vui lòng thử lại sau giây lát.",
        code: "RATE_LIMITED",
        retryAfterSec,
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(retryAfterSec),
        },
      }
    );
  }

  return null;
}
