import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getClientIp, slidingWindowTake, type SlidingWindowResult } from './rateLimit.js';
import { applyPublicGetCors, sendJsonError, setRateLimitHeaders } from './http.js';

export function beginPublicGet(
    req: VercelRequest,
    res: VercelResponse,
    bucket: string,
    limit: { max: number; windowMs: number }
): SlidingWindowResult | undefined {
    applyPublicGetCors(res);
    if (req.method === 'OPTIONS') {
        res.status(204).end();
        return undefined;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.setHeader('Allow', 'GET, HEAD, OPTIONS');
        sendJsonError(res, 405, 'Method not allowed');
        return undefined;
    }
    const gate = slidingWindowTake(`${bucket}:${getClientIp(req)}`, limit.max, limit.windowMs);
    setRateLimitHeaders(res, gate.limit, gate.remaining);
    if (!gate.allowed) {
        res.setHeader('Retry-After', '60');
        sendJsonError(res, 429, 'Too many requests. Try again in a minute.');
        return undefined;
    }
    return gate;
}
