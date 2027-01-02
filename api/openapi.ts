import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requestOrigin, sendCachedJson } from './lib/http.js';
import { buildOpenApiSpec } from './lib/openapiSpec.js';
import { beginPublicGet } from './lib/publicRead.js';
import { PUBLIC_DOCS_RATE_LIMIT } from './lib/rateLimit.js';

/** GET /openapi.json — OpenAPI 3.1 for the public recipe API. */
export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (!beginPublicGet(req, res, 'public-docs', PUBLIC_DOCS_RATE_LIMIT)) return;
  const origin = requestOrigin(req);
  sendCachedJson(
    req,
    res,
    200,
    buildOpenApiSpec(origin),
    'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800'
  );
}
