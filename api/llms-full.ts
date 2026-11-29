import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requestOrigin, sendCachedText } from './lib/http.js';
import { renderLlmsFullTxt } from './lib/llmsText.js';
import { beginPublicGet } from './lib/publicRead.js';
import { PUBLIC_DOCS_RATE_LIMIT } from './lib/rateLimit.js';

/** GET /llms-full.txt — agent guide plus the full public catalog. */
export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
    if (!beginPublicGet(req, res, 'public-docs', PUBLIC_DOCS_RATE_LIMIT)) return;
    sendCachedText(req, res, renderLlmsFullTxt(requestOrigin(req)));
}
