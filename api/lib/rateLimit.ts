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

type HeaderMap =
    | Record<string, string | string[] | undefined>
    | { [key: string]: string | string[] | undefined };

function readHeader(headers: HeaderMap, name: string): string | undefined {
    const lower = name.toLowerCase();
    let raw = headers[lower];
    if (raw === undefined) {
        for (const key of Object.keys(headers)) {
            if (key.toLowerCase() === lower) {
                raw = headers[key];
                break;
            }
        }
    }
    if (typeof raw === 'string') {
        const trimmed = raw.trim();
        return trimmed.length > 0 ? trimmed : undefined;
    }
    if (Array.isArray(raw)) {
        const joined = raw
            .map((entry) => String(entry).trim())
            .filter(Boolean)
            .join(',');
        return joined.length > 0 ? joined : undefined;
    }
    return undefined;
}

function normalizeIpForCheck(raw: string): string {
    let ip = raw.trim().toLowerCase();
    // Strip IPv6 brackets and optional port: [2001:db8::1]:443 -> 2001:db8::1
    if (ip.startsWith('[')) {
        const end = ip.indexOf(']');
        if (end !== -1) {
            ip = ip.slice(1, end);
        }
    } else if (ip.includes('.') && ip.includes(':') && !ip.startsWith('::ffff:')) {
        // IPv4 with port: 203.0.113.10:54321 -> 203.0.113.10
        ip = ip.slice(0, ip.lastIndexOf(':'));
    }
    // Strip IPv4-mapped IPv6 prefix
    if (ip.startsWith('::ffff:')) {
        ip = ip.slice('::ffff:'.length);
    }
    return ip;
}

function isPrivateIp(raw: string): boolean {
    const ip = normalizeIpForCheck(raw);
    if (!ip) return true;

    // IPv4 private, loopback, link-local, CGNAT, and unspecified ranges
    const ipv4Parts = ip.split('.');
    if (ipv4Parts.length === 4 && ipv4Parts.every((p) => /^\d{1,3}$/.test(p))) {
        const [a, b] = ipv4Parts.map(Number);
        if (a === 10) return true; // 10.0.0.0/8
        if (a === 127) return true; // 127.0.0.0/8
        if (a === 0) return true; // 0.0.0.0/8
        if (a === 169 && b === 254) return true; // 169.254.0.0/16
        if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
        if (a === 192 && b === 168) return true; // 192.168.0.0/16
        if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
        return false;
    }

    // IPv6 loopback, unspecified, unique-local (fc00::/7), and link-local (fe80::/10)
    if (ip === '::1' || ip === '::') return true;
    if (/^f[cd][0-9a-f]{2}:/i.test(ip) || /^f[cd][0-9a-f]{2}$/i.test(ip)) return true;
    if (/^fe[89ab][0-9a-f]:/i.test(ip) || /^fe[89ab][0-9a-f]$/i.test(ip)) return true;

    return false;
}

function rightmostNonPrivateIp(headerValue: string): string | undefined {
    const hops = headerValue
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean);
    for (let i = hops.length - 1; i >= 0; i -= 1) {
        if (!isPrivateIp(hops[i]!)) {
            return hops[i]!;
        }
    }
    return undefined;
}

export function getClientIp(req: {
    headers?: HeaderMap;
    socket?: { remoteAddress?: string | null };
}): string {
    const headers = req.headers ?? {};

    // 1. Prefer Vercel's trusted edge headers (set by the platform, not spoofable by clients).
    const realIp = readHeader(headers, 'x-real-ip');
    if (realIp) return realIp;

    const vercelForwarded = readHeader(headers, 'x-vercel-forwarded-for');
    if (vercelForwarded) {
        const trusted = rightmostNonPrivateIp(vercelForwarded);
        if (trusted) return trusted;
        const hops = vercelForwarded
            .split(',')
            .map((part) => part.trim())
            .filter(Boolean);
        if (hops.length > 0) return hops[hops.length - 1]!;
    }

    // 2. Fall back to the rightmost non-private hop of x-forwarded-for so callers
    //    cannot spoof rate-limit buckets by prepending fake leftmost entries.
    const xf = readHeader(headers, 'x-forwarded-for');
    if (xf) {
        const candidate = rightmostNonPrivateIp(xf);
        if (candidate) return candidate;
    }

    // 3. Final fallback to the TCP socket peer address.
    const ra = req.socket?.remoteAddress?.trim();
    return ra && ra.length > 0 ? ra : 'unknown';
}

/** Default: 45 Gemini API calls per IP per rolling minute. */
export const GEMINI_RATE_LIMIT = { max: 45, windowMs: 60_000 };

/** Crawler-heavy HTML landing for recipe shares. */
export const SHARE_PAGE_RATE_LIMIT = { max: 120, windowMs: 60_000 };

/** PNG OG cards are CPU-heavy — tighter cap than HTML. */
export const OG_IMAGE_RATE_LIMIT = { max: 90, windowMs: 60_000 };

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
