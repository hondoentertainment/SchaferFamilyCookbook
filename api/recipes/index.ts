import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requestOrigin, sendCachedJson, sendJsonError } from '../lib/http.js';
import { listPublicRecipes, parseRecipeListQuery, PublicQueryError } from '../lib/publicCatalog.js';
import { beginPublicGet } from '../lib/publicRead.js';
import { PUBLIC_RECIPES_RATE_LIMIT } from '../lib/rateLimit.js';

/**
 * GET /api/recipes?q=&category=&limit=&offset=
 * Read-only public catalog. CORS is open for GET. Cached and ETag'd.
 */
export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
    if (!beginPublicGet(req, res, 'public-recipes', PUBLIC_RECIPES_RATE_LIMIT)) return;
    try {
        const params = parseRecipeListQuery({
            q: req.query.q,
            category: req.query.category,
            limit: req.query.limit,
            offset: req.query.offset,
        });
        const origin = requestOrigin(req);
        const page = listPublicRecipes(params, origin);
        const next = page.hasMore
            ? `${origin}/api/recipes?${nextQuery(params.q, params.category, params.limit, params.offset + params.limit)}`
            : undefined;
        if (next) res.setHeader('Link', `<${next}>; rel="next"`);
        sendCachedJson(req, res, 200, next ? { ...page, next } : page);
    } catch (err) {
        if (err instanceof PublicQueryError) {
            sendJsonError(res, 400, err.message);
            return;
        }
        throw err;
    }
}

function nextQuery(q: string | undefined, category: string | undefined, limit: number, offset: number): string {
    const search = new URLSearchParams();
    if (q) search.set('q', q);
    if (category) search.set('category', category);
    search.set('limit', String(limit));
    search.set('offset', String(offset));
    return search.toString();
}
