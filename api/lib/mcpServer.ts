import {
    getPublicRecipe,
    listPublicRecipes,
    parseRecipeListQuery,
    PublicQueryError,
} from './publicCatalog.js';
import { PUBLIC_CATEGORIES, PUBLIC_SITE_NAME } from './publicSite.js';

export const MCP_PROTOCOL_VERSIONS = ['2024-11-05', '2025-03-26', '2025-06-18'] as const;
export const MCP_SERVER_VERSION = '2025-03-26';

export type JsonRpcId = string | number | null;

export type McpResponse =
    | { status: 202 }
    | { status: 200; body: Record<string, unknown>; stream: boolean }
    | { status: 400; body: Record<string, unknown> };

const TOOLS = [
    {
        name: 'search_recipes',
        title: 'Search public recipes',
        description:
            'Search the public Schafer Family Cookbook. Returns recipes signed-out visitors can already read. Does not return accounts, private notes, grocery lists, emails, phone numbers, or unapproved uploads.',
        inputSchema: {
            type: 'object',
            additionalProperties: false,
            properties: {
                q: {
                    type: 'string',
                    description: 'Search text matched against title, contributor, ingredients, instructions, and notes.',
                },
                category: {
                    type: 'string',
                    description: `One of: ${PUBLIC_CATEGORIES.join(', ')}.`,
                    enum: [...PUBLIC_CATEGORIES],
                },
                limit: { type: 'integer', minimum: 1, maximum: 20, default: 10 },
                offset: { type: 'integer', minimum: 0, maximum: 10000, default: 0 },
            },
        },
        annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    },
    {
        name: 'get_recipe',
        title: 'Get a public recipe',
        description: 'Fetch one public recipe by id, including ingredients and instructions.',
        inputSchema: {
            type: 'object',
            additionalProperties: false,
            properties: {
                id: { type: 'string', description: 'Public recipe id, for example 749d8765.' },
            },
            required: ['id'],
        },
        annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    },
] as const;

export function wantsEventStream(accept: string | undefined): boolean {
    if (!accept) return false;
    const types = accept.split(',').map((part) => part.split(';')[0]?.trim().toLowerCase());
    const json = types.includes('application/json');
    const sse = types.includes('text/event-stream');
    return sse && !json;
}

export function handleMcpMessage(body: unknown, origin: string, accept?: string): McpResponse {
    if (Array.isArray(body)) {
        return rpcError(null, -32600, 'Batch JSON-RPC is not supported.');
    }
    if (!body || typeof body !== 'object') {
        return rpcError(null, -32600, 'Invalid JSON-RPC request.');
    }
    const message = body as Record<string, unknown>;
    if (message.jsonrpc !== '2.0' || typeof message.method !== 'string') {
        return rpcError(idOf(message.id), -32600, 'Invalid JSON-RPC request.');
    }
    const id = message.id;
    const hasId = id !== undefined;
    if (!hasId) {
        return { status: 202 };
    }
    if (typeof id !== 'string' && typeof id !== 'number' && id !== null) {
        return rpcError(null, -32600, 'Invalid JSON-RPC id.');
    }

    const stream = wantsEventStream(accept);
    const result = dispatch(message.method, message.params, origin);
    if ('error' in result) {
        return { status: 200, stream, body: { jsonrpc: '2.0', id, error: result.error } };
    }
    return { status: 200, stream, body: { jsonrpc: '2.0', id, result: result.result } };
}

function idOf(id: unknown): JsonRpcId {
    if (typeof id === 'string' || typeof id === 'number' || id === null) return id;
    return null;
}

function rpcError(id: JsonRpcId, code: number, message: string): McpResponse {
    return { status: 400, body: { jsonrpc: '2.0', id, error: { code, message } } };
}

function dispatch(
    method: string,
    params: unknown,
    origin: string
): { result: Record<string, unknown> } | { error: { code: number; message: string } } {
    switch (method) {
        case 'initialize':
            return { result: initializeResult(params) };
        case 'ping':
            return { result: {} };
        case 'tools/list':
            return { result: { tools: TOOLS.map((tool) => ({ ...tool })) } };
        case 'tools/call':
            return callTool(params, origin);
        default:
            return { error: { code: -32601, message: `Method not found: ${method}` } };
    }
}

function initializeResult(params: unknown): Record<string, unknown> {
    const requested =
        params && typeof params === 'object' && typeof (params as { protocolVersion?: unknown }).protocolVersion === 'string'
            ? (params as { protocolVersion: string }).protocolVersion
            : MCP_SERVER_VERSION;
    const protocolVersion = (MCP_PROTOCOL_VERSIONS as readonly string[]).includes(requested)
        ? requested
        : MCP_SERVER_VERSION;
    return {
        protocolVersion,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'schafer-family-cookbook', title: PUBLIC_SITE_NAME, version: '1.0.0' },
        instructions:
            'Read-only public recipes from the Schafer Family Cookbook. Use search_recipes and get_recipe. ' +
            'Personal accounts, private notes, grocery lists, emails, phone numbers, and unapproved uploads are not available.',
    };
}

function callTool(
    params: unknown,
    origin: string
): { result: Record<string, unknown> } | { error: { code: number; message: string } } {
    if (!params || typeof params !== 'object' || typeof (params as { name?: unknown }).name !== 'string') {
        return { error: { code: -32602, message: 'tools/call requires a tool name.' } };
    }
    const name = (params as { name: string }).name;
    const args = (params as { arguments?: unknown }).arguments;
    const record = args && typeof args === 'object' && !Array.isArray(args) ? (args as Record<string, unknown>) : {};
    if (name === 'search_recipes') {
        const payload = searchRecipes(record, origin);
        const failed =
            !!payload &&
            typeof payload === 'object' &&
            'error' in payload &&
            Object.keys(payload as object).length === 1;
        return { result: toolText(payload, failed) };
    }
    if (name === 'get_recipe') return getRecipeTool(record, origin);
    return {
        result: toolText({ error: `Unknown tool: ${name}` }, true),
    };
}

function searchRecipes(args: Record<string, unknown>, origin: string): unknown {
    try {
        const q = typeof args.q === 'string' ? args.q : undefined;
        const category = typeof args.category === 'string' ? args.category : undefined;
        const limit = args.limit === undefined || args.limit === null ? '10' : String(args.limit);
        const offset = args.offset === undefined || args.offset === null ? '0' : String(args.offset);
        const parsed = parseRecipeListQuery({
            q,
            category,
            limit,
            offset,
        });
        const capped = { ...parsed, limit: Math.min(parsed.limit, 20) };
        return listPublicRecipes(capped, origin);
    } catch (err) {
        if (err instanceof PublicQueryError) return { error: err.message };
        throw err;
    }
}

function getRecipeTool(args: Record<string, unknown>, origin: string): { result: Record<string, unknown> } {
    const id = typeof args.id === 'string' ? args.id.trim() : '';
    if (!id) {
        return { result: toolText({ error: 'id is required.' }, true) };
    }
    const recipe = getPublicRecipe(id, origin);
    if (!recipe) {
        return { result: toolText({ error: 'Recipe not found.', id }, true) };
    }
    return { result: toolText(recipe) };
}

function toolText(payload: unknown, isError = false): Record<string, unknown> {
    return {
        content: [{ type: 'text', text: JSON.stringify(payload) }],
        structuredContent: payload && typeof payload === 'object' ? payload : { value: payload },
        isError,
    };
}

export function encodeSse(message: Record<string, unknown>): string {
    return `event: message\ndata: ${JSON.stringify(message)}\n\n`;
}
