/**
 * In-memory sliding-window rate limiter for serverless handlers.
 * Note: Each warm instance has its own map; under heavy load use Redis/Upstash for shared limits.
 */

type TimestampBucket = number[];

const buckets = new Map<string, TimestampBucket>();

const MAX_BUCKET_ENTRIES = 10_000;

/** Clears counters — only for Vitest; keeps serverless buckets isolated per instance. */
export function resetSlidingBucketsForTests(): void {
    buckets.clear();
}

/** Evict entries older than windowMs when the map grows too large. */
function evictStaleBuckets(windowMs: number): void {
    if (buckets.size <= MAX_BUCKET_ENTRIES) return;
    const now = Date.now();
    const cutoff = now - windowMs;
    for (const [key, times] of buckets) {
        // Remove the bucket if all its timestamps are older than the window
        if (times.length === 0 || times[times.length - 1]! < cutoff) {
            buckets.delete(key);
        }
    }
}

export type SlidingWindowResult = {
    allowed: boolean;
    remaining: number;
    limit: number;
};

/** Consumes one request slot and reports how many remain in the window. */
export function slidingWindowTake(
    key: string,
    maxRequests: number,
    windowMs: number
): SlidingWindowResult {
    const now = Date.now();

    // Prevent unbounded memory growth: evict stale entries when map is too large
    evictStaleBuckets(windowMs);

    let times = buckets.get(key);
    if (!times) {
        times = [];
        buckets.set(key, times);
    }
    const cutoff = now - windowMs;
    while (times.length > 0 && times[0]! < cutoff) {
        times.shift();
    }
    if (times.length >= maxRequests) {
        return { allowed: false, remaining: 0, limit: maxRequests };
    }
    times.push(now);
    return { allowed: true, remaining: Math.max(0, maxRequests - times.length), limit: maxRequests };
}

export function slidingWindowAllow(key: string, maxRequests: number, windowMs: number): boolean {
    return slidingWindowTake(key, maxRequests, windowMs).allowed;
}

export function getClientIp(req: {
    headers?: Record<string, string | string[] | undefined> | { [key: string]: string | string[] | undefined };
    socket?: { remoteAddress?: string | null };
}): string {
    const headers = req.headers ?? {};
    const xf = headers['x-forwarded-for'];
    if (typeof xf === 'string') {
        const first = xf.split(',')[0]?.trim();
        if (first) return first;
    }
    if (Array.isArray(xf) && xf[0]) {
        return String(xf[0]).split(',')[0]?.trim() || 'unknown';
    }
    const ra = req.socket?.remoteAddress;
    return ra && ra.length > 0 ? ra : 'unknown';
}

/** Default: 45 Gemini API calls per IP per rolling minute. */
export const GEMINI_RATE_LIMIT = { max: 45, windowMs: 60_000 };

/** Crawler-heavy HTML landing for recipe shares. */
export const SHARE_PAGE_RATE_LIMIT = { max: 120, windowMs: 60_000 };

/** PNG OG cards are CPU-heavy — tighter cap than HTML. */
export const OG_IMAGE_RATE_LIMIT = { max: 90, windowMs: 60_000 };

/** Twilio inbound webhook — bounded per IP before downstream work. */
export const TWILIO_WEBHOOK_RATE_LIMIT = { max: 80, windowMs: 60_000 };

/** POST /api/notify after secret auth — per-IP throttle. */
export const NOTIFY_PUSH_RATE_LIMIT = { max: 24, windowMs: 60_000 };

/**
 * Public read-only recipe JSON. Generous per-instance cap plus cache headers
 * so polite clients rarely hit it. Not a global quota (each isolate has its own map).
 */
export const PUBLIC_RECIPES_RATE_LIMIT = { max: 120, windowMs: 60_000 };

/** Streamable-HTTP MCP. Same public catalog, slightly tighter because responses are larger. */
export const PUBLIC_MCP_RATE_LIMIT = { max: 60, windowMs: 60_000 };

/** Discovery documents (llms.txt, OpenAPI, well-known). */
export const PUBLIC_DOCS_RATE_LIMIT = { max: 120, windowMs: 60_000 };
