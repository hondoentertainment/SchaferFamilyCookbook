import type { VercelRequest, VercelResponse } from '@vercel/node';
import { applyPublicPostCors, headerValue, requestOrigin, sendJsonError } from './lib/http.js';
import { encodeSse, handleMcpMessage, MCP_SERVER_VERSION } from './lib/mcpServer.js';
import { getClientIp, PUBLIC_MCP_RATE_LIMIT, slidingWindowTake } from './lib/rateLimit.js';

/**
 * POST /api/mcp — stateless streamable HTTP (JSON-RPC).
 * Tools: search_recipes, get_recipe. Same public catalog as /api/recipes.
 */
export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  applyPublicPostCors(res);
  res.setHeader('MCP-Protocol-Version', MCP_SERVER_VERSION);
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    sendJsonError(
      res,
      405,
      'This MCP endpoint accepts POST JSON-RPC messages. It does not open a server stream.'
    );
    return;
  }

  const gate = slidingWindowTake(
    `public-mcp:${getClientIp(req)}`,
    PUBLIC_MCP_RATE_LIMIT.max,
    PUBLIC_MCP_RATE_LIMIT.windowMs
  );
  if (!gate.allowed) {
    res.setHeader('Retry-After', '60');
    sendJsonError(res, 429, 'Too many requests. Try again in a minute.');
    return;
  }

  let payload: unknown = req.body;
  try {
    if (typeof payload === 'string') payload = payload.length ? JSON.parse(payload) : undefined;
    else if (Buffer.isBuffer(payload)) payload = JSON.parse(payload.toString('utf8'));
  } catch {
    res
      .status(400)
      .setHeader('Content-Type', 'application/json; charset=utf-8')
      .send(
        JSON.stringify({
          jsonrpc: '2.0',
          id: null,
          error: { code: -32700, message: 'Parse error' },
        })
      );
    return;
  }

  if (payload === undefined || payload === null || payload === '') {
    res
      .status(400)
      .setHeader('Content-Type', 'application/json; charset=utf-8')
      .send(
        JSON.stringify({
          jsonrpc: '2.0',
          id: null,
          error: { code: -32700, message: 'Parse error' },
        })
      );
    return;
  }

  const accept = headerValue(req, 'accept');
  const result = handleMcpMessage(payload, requestOrigin(req), accept);
  if (result.status === 202) {
    res.status(202).end();
    return;
  }
  const stream = result.status === 200 && result.stream;
  const body = stream ? encodeSse(result.body) : JSON.stringify(result.body);
  res
    .status(result.status)
    .setHeader(
      'Content-Type',
      stream ? 'text/event-stream; charset=utf-8' : 'application/json; charset=utf-8'
    )
    .setHeader('Cache-Control', 'no-store')
    .send(body);
}
