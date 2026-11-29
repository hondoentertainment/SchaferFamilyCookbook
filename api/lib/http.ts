import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createHash } from 'node:crypto';
import { PUBLIC_SITE_ORIGIN } from './publicSite.js';

export function headerValue(
    req: VercelRequest,
    name: string,
    options?: { all?: boolean }
): string | undefined {
    const raw = req.headers?.[name.toLowerCase()];
    const value = Array.isArray(raw) ? raw[0] : raw;
    if (typeof value !== 'string') return undefined;
    if (options?.all) {
        const full = value.trim();
        return full || undefined;
    }
    const first = value.split(',')[0]?.trim();
    return first || undefined;
}

/** Origin for absolute links. Falls back when the Host header is not a plain hostname. */
export function requestOrigin(req: VercelRequest): string {
    const host = headerValue(req, 'x-forwarded-host') || headerValue(req, 'host');
    const proto = (headerValue(req, 'x-forwarded-proto') || 'https').toLowerCase();
    if (!host || !/^[a-z0-9.-]+(?::\d+)?$/i.test(host)) return PUBLIC_SITE_ORIGIN;
    if (proto !== 'http' && proto !== 'https') return PUBLIC_SITE_ORIGIN;
    return `${proto}://${host}`;
}

export function queryValue(value: string | string[] | undefined): string | undefined {
    const raw = Array.isArray(value) ? value[0] : value;
    if (typeof raw !== 'string') return undefined;
    const trimmed = raw.trim();
    return trimmed.length > 0 ? trimmed : undefined;
}

export function applyPublicGetCors(res: VercelResponse): void {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept, If-None-Match');
    res.setHeader('Access-Control-Max-Age', '86400');
    res.setHeader('Access-Control-Expose-Headers', 'ETag, Link, Retry-After, X-RateLimit-Limit, X-RateLimit-Remaining');
}

export function applyPublicPostCors(res: VercelResponse): void {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Accept, MCP-Protocol-Version, Mcp-Session-Id'
    );
    res.setHeader('Access-Control-Max-Age', '86400');
    res.setHeader('Access-Control-Expose-Headers', 'MCP-Protocol-Version, Retry-After');
}

export function setRateLimitHeaders(res: VercelResponse, limit: number, remaining: number): void {
    res.setHeader('X-RateLimit-Limit', String(limit));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
}

export function weakEtag(body: string): string {
    const hash = createHash('sha256').update(body).digest('base64url').slice(0, 27);
    return `W/"${hash}"`;
}

export function ifNoneMatch(req: VercelRequest, etag: string): boolean {
    const header = headerValue(req, 'if-none-match', { all: true });
    if (!header) return false;
    return header.split(',').some((part) => {
        const token = part.trim();
        return token === '*' || token === etag;
    });
}

const PUBLIC_CACHE = 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400';
const DOCS_CACHE = 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800';

export function sendCachedJson(
    req: VercelRequest,
    res: VercelResponse,
    status: number,
    payload: unknown,
    cacheControl = PUBLIC_CACHE
): void {
    const body = JSON.stringify(payload);
    const etag = weakEtag(body);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', status === 200 ? cacheControl : 'no-store');
    res.setHeader('ETag', etag);
    if (status === 200 && (req.method === 'GET' || req.method === 'HEAD') && ifNoneMatch(req, etag)) {
        res.status(304).end();
        return;
    }
    if (req.method === 'HEAD') {
        res.status(status).end();
        return;
    }
    res.status(status).send(body);
}

export function sendCachedText(
    req: VercelRequest,
    res: VercelResponse,
    body: string,
    contentType = 'text/plain; charset=utf-8'
): void {
    const etag = weakEtag(body);
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', DOCS_CACHE);
    res.setHeader('ETag', etag);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if ((req.method === 'GET' || req.method === 'HEAD') && ifNoneMatch(req, etag)) {
        res.status(304).end();
        return;
    }
    if (req.method === 'HEAD') {
        res.status(200).end();
        return;
    }
    res.status(200).send(body);
}

export function sendJsonError(
    res: VercelResponse,
    status: number,
    error: string,
    extra?: Record<string, unknown>
): void {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.status(status).send(JSON.stringify({ error, ...extra }));
}
