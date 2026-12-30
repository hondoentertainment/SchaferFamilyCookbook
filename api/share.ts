import type { VercelRequest, VercelResponse } from '@vercel/node';
import { loadRecipesSeed } from './loadRecipesSeed.js';
import { headerValue } from './lib/http.js';
import { PUBLIC_SITE_ORIGIN } from './lib/publicSite.js';
import { getClientIp, SHARE_PAGE_RATE_LIMIT, slidingWindowAllow } from './lib/rateLimit.js';

/**
 * Share landing page.
 *
 * GET /api/share?id=<recipeId>  →  minimal HTML document whose <head> contains
 * Open Graph + Twitter Card tags pointing at /api/og?recipeId=<id>, plus a
 * <meta http-equiv="refresh"> that sends human visitors to the SPA hash route
 * `/#recipe/<id>`.
 *
 * OG/crawlers (iMessage, Slack, WhatsApp, Discord, Twitter) don't run JS, so
 * we need a real HTML document whose meta tags reference the image. Once a
 * crawler has scraped the tags, the meta-refresh takes the human user to the
 * normal SPA view.
 *
 * Wired up via `vercel.json` rewrite `/share/recipe/:id` → `/api/share?id=:id`.
 */

type RecipeLike = {
    id: string;
    title: string;
    contributor: string;
    image?: string;
    category?: string;
};

const recipes = (() => {
    try {
        return loadRecipesSeed();
    } catch (err) {
        console.error('[api/share] Failed to load recipe seed:', err);
        return [] as RecipeLike[];
    }
})();

function escapeHtml(s: string): string {
    return s.replace(/[<>&"']/g, (c) => {
        switch (c) {
            case '<':
                return '&lt;';
            case '>':
                return '&gt;';
            case '&':
                return '&amp;';
            case '"':
                return '&quot;';
            case "'":
                return '&#39;';
            default:
                return c;
        }
    });
}

const CANONICAL_HOST = new URL(PUBLIC_SITE_ORIGIN).host.toLowerCase();
const LOCALHOST_HOST_RE = /^(?:localhost|127\.0\.0\.1)(?::(\d{1,5}))?$/;
const PLAIN_HOST_RE = /^[a-z0-9.-]+(?::(\d{1,5}))?$/;

function isValidOptionalPort(port: string | undefined): boolean {
    if (!port) return true;
    const portNum = Number(port);
    return Number.isInteger(portNum) && portNum >= 1 && portNum <= 65535;
}

function getAllowlistedVercelHost(): string | null {
    const raw = process.env.VERCEL_URL?.trim().toLowerCase();
    if (!raw) return null;
    const normalized = raw.replace(/^https?:\/\//, '').replace(/\/+$/, '');
    const match = PLAIN_HOST_RE.exec(normalized);
    if (!match || !isValidOptionalPort(match[1])) return null;
    return normalized;
}

export function originFromReq(req: VercelRequest): string {
    const host = (headerValue(req, 'x-forwarded-host') || headerValue(req, 'host'))?.toLowerCase();
    if (!host) return PUBLIC_SITE_ORIGIN;

    const proto = headerValue(req, 'x-forwarded-proto')?.toLowerCase();

    if (host === CANONICAL_HOST) {
        return PUBLIC_SITE_ORIGIN;
    }

    const vercelHost = getAllowlistedVercelHost();
    if (vercelHost && host === vercelHost) {
        if (proto && proto !== 'https') return PUBLIC_SITE_ORIGIN;
        return `https://${vercelHost}`;
    }

    const localMatch = LOCALHOST_HOST_RE.exec(host);
    if (localMatch && isValidOptionalPort(localMatch[1])) {
        if (!proto || proto === 'http') return `http://${host}`;
        if (proto === 'https') return `https://${host}`;
        return PUBLIC_SITE_ORIGIN;
    }

    return PUBLIC_SITE_ORIGIN;
}

export function renderShareHtml(recipe: RecipeLike, origin: string): string {
    const title = `${recipe.title} — Schafer Family Cookbook`;
    const description = `A family recipe contributed by ${recipe.contributor}.`;
    const shareCanonicalUrl = `${origin}/share/recipe/${encodeURIComponent(recipe.id)}`;
    const ogImage = `${origin}/api/og?recipeId=${encodeURIComponent(recipe.id)}`;
    const appUrl = `${origin}/#recipe/${encodeURIComponent(recipe.id)}`;

    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>${escapeHtml(title)}</title>
<meta name="description" content="${escapeHtml(description)}">
<meta property="og:type" content="article">
<meta property="og:title" content="${escapeHtml(recipe.title)}">
<meta property="og:description" content="${escapeHtml(description)}">
<meta property="og:image" content="${escapeHtml(ogImage)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:url" content="${escapeHtml(shareCanonicalUrl)}">
<meta property="og:site_name" content="Schafer Family Cookbook">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${escapeHtml(recipe.title)}">
<meta name="twitter:description" content="${escapeHtml(description)}">
<meta name="twitter:image" content="${escapeHtml(ogImage)}">
<meta http-equiv="refresh" content="0; url=${escapeHtml(appUrl)}">
<link rel="canonical" href="${escapeHtml(shareCanonicalUrl)}">
</head>
<body>
<p>Redirecting to <a href="${escapeHtml(appUrl)}">${escapeHtml(recipe.title)}</a>…</p>
</body>
</html>`;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
    if (req.method && req.method !== 'GET' && req.method !== 'HEAD') {
        res.status(405).json({ error: 'Method Not Allowed' });
        return;
    }

    const ipKey = `share-html:${getClientIp(req)}`;
    if (
        !slidingWindowAllow(
            ipKey,
            SHARE_PAGE_RATE_LIMIT.max,
            SHARE_PAGE_RATE_LIMIT.windowMs
        )
    ) {
        res.status(429).setHeader('Retry-After', '60').send('Too many requests');
        return;
    }

    const raw = req.query?.id;
    const id = Array.isArray(raw) ? raw[0] : raw;
    if (!id || typeof id !== 'string') {
        res.status(400).send('Missing id');
        return;
    }

    const recipe = recipes.find((r) => r.id === id);
    if (!recipe) {
        res.status(404).send('Recipe not found');
        return;
    }

    const origin = originFromReq(req);
    const html = renderShareHtml(recipe, origin);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Vary', 'Host, X-Forwarded-Host');
    res.setHeader(
        'Cache-Control',
        origin === PUBLIC_SITE_ORIGIN
            ? 'public, max-age=300, s-maxage=3600'
            : 'private, no-store'
    );
    res.status(200).send(html);
}
