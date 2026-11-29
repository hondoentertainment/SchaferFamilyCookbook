import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requestOrigin, sendCachedJson } from './lib/http.js';
import { MCP_SERVER_VERSION } from './lib/mcpServer.js';
import { beginPublicGet } from './lib/publicRead.js';
import { PUBLIC_DOCS_RATE_LIMIT } from './lib/rateLimit.js';
import { PUBLIC_SITE_DESCRIPTION, PUBLIC_SITE_NAME } from './lib/publicSite.js';

/** GET /.well-known/mcp.json — where to find the read-only MCP endpoint. */
export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
    if (!beginPublicGet(req, res, 'public-docs', PUBLIC_DOCS_RATE_LIMIT)) return;
    const origin = requestOrigin(req);
    sendCachedJson(
        req,
        res,
        200,
        {
            name: PUBLIC_SITE_NAME,
            description: `${PUBLIC_SITE_DESCRIPTION} Read-only public recipes. No authentication and no private family data.`,
            transport: 'streamable-http',
            protocolVersion: MCP_SERVER_VERSION,
            endpoint: `${origin}/api/mcp`,
            tools: ['search_recipes', 'get_recipe'],
            documentation: `${origin}/llms.txt`,
            openapi: `${origin}/openapi.json`,
        },
        'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800'
    );
}
