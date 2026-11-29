import type { VercelRequest, VercelResponse } from '@vercel/node';
import { queryValue, requestOrigin, sendCachedJson, sendJsonError } from '../lib/http.js';
import { getPublicRecipe } from '../lib/publicCatalog.js';
import { beginPublicGet } from '../lib/publicRead.js';
import { PUBLIC_RECIPES_RATE_LIMIT } from '../lib/rateLimit.js';

/** GET /api/recipes/:id — one public recipe. */
export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
    if (!beginPublicGet(req, res, 'public-recipes', PUBLIC_RECIPES_RATE_LIMIT)) return;
    const id = queryValue(req.query.id);
    if (!id || !/^[A-Za-z0-9_-]{1,64}$/.test(id)) {
        sendJsonError(res, 400, 'Recipe id must be 1–64 letters, numbers, underscores, or hyphens.');
        return;
    }
    const recipe = getPublicRecipe(id, requestOrigin(req));
    if (!recipe) {
        sendJsonError(res, 404, 'Recipe not found.');
        return;
    }
    sendCachedJson(req, res, 200, recipe);
}
