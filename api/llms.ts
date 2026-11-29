import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requestOrigin, sendCachedText } from './lib/http.js';
import { renderLlmsTxt } from './lib/llmsText.js';
import { beginPublicGet } from './lib/publicRead.js';
import { PUBLIC_DOCS_RATE_LIMIT } from './lib/rateLimit.js';

/** GET /llms.txt — short agent guide. Rewritten from /llms.txt in vercel.json. */
export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
    if (!beginPublicGet(req, res, 'public-docs', PUBLIC_DOCS_RATE_LIMIT)) return;
    sendCachedText(req, res, renderLlmsTxt(requestOrigin(req)));
}
