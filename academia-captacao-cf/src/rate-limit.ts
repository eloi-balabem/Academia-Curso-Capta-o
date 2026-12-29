import { HttpError } from './http.ts';

interface Bucket {
  count: number;
  resetAt: number;
}

// Rate limiter simples por isolate para o MVP.
// Em produção com alto volume, considere Cloudflare Rate Limiting rules na borda.
const buckets = new Map<string, Bucket>();

export function checkRateLimit(
  key: string,
  maxRequests = 120,
  windowMs = 60_000,
): void {
  const now = Date.now();
  const current = buckets.get(key);

  if (!current || now >= current.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }

  current.count += 1;
  if (current.count > maxRequests) {
    throw new HttpError(429, 'Muitas requisições. Tente novamente em instantes.', 'RATE_LIMITED');
  }
}
