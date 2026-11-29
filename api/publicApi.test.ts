import { beforeEach, describe, expect, it } from 'vitest';
import listHandler from './recipes/index';
import detailHandler from './recipes/[id]';
import llmsHandler from './llms';
import llmsFullHandler from './llms-full';
import openApiHandler from './openapi';
import mcpCardHandler from './mcp-card';
import mcpHandler from './mcp';
import { resetSlidingBucketsForTests } from './lib/rateLimit';
import { createMockRes, mockReq, nextIp } from './testing/mockHttp';
import type { VercelResponse } from '@vercel/node';

function asRes(res: ReturnType<typeof createMockRes>): VercelResponse {
    return res as unknown as VercelResponse;
}

function jsonBody(res: ReturnType<typeof createMockRes>): Record<string, unknown> {
    const raw = res.body;
    return typeof raw === 'string' ? (JSON.parse(raw) as Record<string, unknown>) : (raw as Record<string, unknown>);
}

describe('public recipe HTTP API', () => {
    beforeEach(() => {
        resetSlidingBucketsForTests();
    });

    it('lists recipes for a search and sends CORS, cache, and pagination headers', async () => {
        const req = mockReq({
            method: 'GET',
            query: { q: 'chili', limit: '1', offset: '0' },
            headers: { host: 'cookbook.test', 'x-forwarded-proto': 'https', 'x-forwarded-for': nextIp() },
        });
        const res = createMockRes();
        await listHandler(req, asRes(res));
        expect(res.statusCode).toBe(200);
        expect(res.headers['access-control-allow-origin']).toBe('*');
        expect(String(res.headers['cache-control'])).toContain('public');
        expect(res.headers.etag).toMatch(/^W\/"/);
        const body = jsonBody(res);
        expect(body.limit).toBe(1);
        const recipes = body.recipes as Array<{ title: string; url: string }>;
        expect(recipes.length).toBeGreaterThan(0);
        expect(recipes[0]?.title.toLowerCase()).toContain('chili');
        expect(recipes[0]?.url).toContain('https://cookbook.test/api/recipes/');
        if (body.hasMore) {
            expect(String(res.headers.link)).toContain('rel="next"');
        }
    });

    it('returns 304 when the list ETag matches', async () => {
        const headers = { host: 'cookbook.test', 'x-forwarded-for': nextIp() };
        const first = createMockRes();
        await listHandler(mockReq({ query: { limit: '1' }, headers }), asRes(first));
        const etag = String(first.headers.etag);
        const second = createMockRes();
        await listHandler(
            mockReq({ query: { limit: '1' }, headers: { ...headers, 'if-none-match': etag } }),
            asRes(second)
        );
        expect(second.statusCode).toBe(304);
        expect(second.body).toBeUndefined();

        const third = createMockRes();
        await listHandler(
            mockReq({
                query: { limit: '1' },
                headers: { ...headers, 'if-none-match': `W/"stale", ${etag}` },
            }),
            asRes(third)
        );
        expect(third.statusCode).toBe(304);
    });

    it('rejects a bad category and a non-GET method', async () => {
        const bad = createMockRes();
        await listHandler(
            mockReq({
                query: { category: 'Soup' },
                headers: { host: 'cookbook.test', 'x-forwarded-for': nextIp() },
            }),
            asRes(bad)
        );
        expect(bad.statusCode).toBe(400);

        const posted = createMockRes();
        await listHandler(
            mockReq({ method: 'POST', headers: { 'x-forwarded-for': nextIp() } }),
            asRes(posted)
        );
        expect(posted.statusCode).toBe(405);
        expect(posted.headers.allow).toBe('GET, HEAD, OPTIONS');
    });

    it('answers CORS preflight without spending a recipe', async () => {
        const res = createMockRes();
        await listHandler(mockReq({ method: 'OPTIONS', headers: { 'x-forwarded-for': nextIp() } }), asRes(res));
        expect(res.statusCode).toBe(204);
        expect(res.headers['access-control-allow-methods']).toContain('GET');
    });

    it('returns one recipe and 404s an unknown id', async () => {
        const ok = createMockRes();
        await detailHandler(
            mockReq({
                query: { id: '749d8765' },
                headers: { host: 'cookbook.test', 'x-forwarded-proto': 'https', 'x-forwarded-for': nextIp() },
            }),
            asRes(ok)
        );
        expect(ok.statusCode).toBe(200);
        const body = jsonBody(ok);
        expect(body.title).toBe('Festive Apple Dip');
        expect(body.ingredients).toEqual(expect.any(Array));
        expect(JSON.stringify(body)).not.toMatch(/@/);
        expect(body.prepTime).toBeUndefined();
        expect(body.cookTime).toBe('10 min');

        const missing = createMockRes();
        await detailHandler(
            mockReq({ query: { id: 'not-real' }, headers: { 'x-forwarded-for': nextIp() } }),
            asRes(missing)
        );
        expect(missing.statusCode).toBe(404);

        const weird = createMockRes();
        await detailHandler(
            mockReq({ query: { id: '../secret' }, headers: { 'x-forwarded-for': nextIp() } }),
            asRes(weird)
        );
        expect(weird.statusCode).toBe(400);
    });

    it('rate limits a noisy client', async () => {
        const ip = nextIp();
        let last = createMockRes();
        for (let i = 0; i < 121; i += 1) {
            last = createMockRes();
            await detailHandler(
                mockReq({ query: { id: '749d8765' }, headers: { 'x-forwarded-for': ip, host: 'cookbook.test' } }),
                asRes(last)
            );
        }
        expect(last.statusCode).toBe(429);
        expect(last.headers['retry-after']).toBe('60');
    });
});

describe('agent discovery documents', () => {
    beforeEach(() => {
        resetSlidingBucketsForTests();
    });

    it('serves llms.txt as text/plain with API and doc links', async () => {
        const res = createMockRes();
        await llmsHandler(
            mockReq({ headers: { host: 'preview.test', 'x-forwarded-proto': 'https', 'x-forwarded-for': nextIp() } }),
            asRes(res)
        );
        expect(res.statusCode).toBe(200);
        expect(res.headers['content-type']).toBe('text/plain; charset=utf-8');
        const text = String(res.body);
        expect(text).toContain('# Schafer Family Cookbook');
        expect(text).toContain('https://preview.test/api/recipes');
        expect(text).toContain('https://preview.test/openapi.json');
        expect(text).toContain('https://preview.test/llms-full.txt');
        expect(text).toContain('search_recipes');
        expect(text).not.toMatch(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
    });

    it('serves llms-full.txt with a real recipe body', async () => {
        const res = createMockRes();
        await llmsFullHandler(
            mockReq({ headers: { host: 'preview.test', 'x-forwarded-for': nextIp() } }),
            asRes(res)
        );
        const text = String(res.body);
        expect(text).toContain('## Festive Apple Dip');
        expect(text).toContain('Ingredients:');
        expect(res.headers['content-type']).toBe('text/plain; charset=utf-8');
    });

    it('publishes an OpenAPI 3.1 document', async () => {
        const res = createMockRes();
        await openApiHandler(
            mockReq({ headers: { host: 'preview.test', 'x-forwarded-proto': 'https', 'x-forwarded-for': nextIp() } }),
            asRes(res)
        );
        const spec = jsonBody(res);
        expect(spec.openapi).toBe('3.1.0');
        const paths = spec.paths as Record<string, unknown>;
        expect(paths['/api/recipes']).toBeTruthy();
        expect(paths['/api/recipes/{id}']).toBeTruthy();
        expect((spec.servers as Array<{ url: string }>)[0]?.url).toBe('https://preview.test');
    });

    it('publishes MCP discovery metadata', async () => {
        const res = createMockRes();
        await mcpCardHandler(
            mockReq({ headers: { host: 'preview.test', 'x-forwarded-proto': 'https', 'x-forwarded-for': nextIp() } }),
            asRes(res)
        );
        const card = jsonBody(res);
        expect(card.transport).toBe('streamable-http');
        expect(card.endpoint).toBe('https://preview.test/api/mcp');
        expect(card.tools).toEqual(['search_recipes', 'get_recipe']);
    });

    it('ignores a hostile Host header', async () => {
        const res = createMockRes();
        await llmsHandler(
            mockReq({ headers: { host: 'evil.test/path', 'x-forwarded-for': nextIp() } }),
            asRes(res)
        );
        expect(String(res.body)).toContain('https://schafer-family-cookbook.vercel.app/llms-full.txt');
    });
});

describe('MCP endpoint', () => {
    beforeEach(() => {
        resetSlidingBucketsForTests();
    });

    it('initializes and lists tools', async () => {
        const res = createMockRes();
        await mcpHandler(
            mockReq({
                method: 'POST',
                headers: {
                    host: 'preview.test',
                    accept: 'application/json, text/event-stream',
                    'content-type': 'application/json',
                    'x-forwarded-for': nextIp(),
                },
                body: { jsonrpc: '2.0', id: 1, method: 'tools/list' },
            }),
            asRes(res)
        );
        expect(res.statusCode).toBe(200);
        expect(res.headers['content-type']).toContain('application/json');
        const body = jsonBody(res);
        const tools = (body.result as { tools: Array<{ name: string }> }).tools.map((tool) => tool.name);
        expect(tools).toEqual(['search_recipes', 'get_recipe']);

        const init = createMockRes();
        await mcpHandler(
            mockReq({
                method: 'POST',
                headers: { 'x-forwarded-for': nextIp() },
                body: {
                    jsonrpc: '2.0',
                    id: 9,
                    method: 'initialize',
                    params: { protocolVersion: '1999-01-01', capabilities: {}, clientInfo: { name: 'curl', version: '1' } },
                },
            }),
            asRes(init)
        );
        expect((jsonBody(init).result as { protocolVersion: string }).protocolVersion).toBe('2025-03-26');
    });

    it('searches and fetches a recipe', async () => {
        const ip = nextIp();
        const search = createMockRes();
        await mcpHandler(
            mockReq({
                method: 'POST',
                headers: { host: 'preview.test', accept: 'application/json', 'x-forwarded-for': ip },
                body: {
                    jsonrpc: '2.0',
                    id: 2,
                    method: 'tools/call',
                    params: { name: 'search_recipes', arguments: { q: 'apple dip', limit: 5 } },
                },
            }),
            asRes(search)
        );
        const searchBody = jsonBody(search);
        const text = (searchBody.result as { content: Array<{ text: string }>; isError: boolean }).content[0]?.text;
        expect(searchBody.result && (searchBody.result as { isError: boolean }).isError).toBe(false);
        expect(text).toContain('Festive Apple Dip');

        const detail = createMockRes();
        await mcpHandler(
            mockReq({
                method: 'POST',
                headers: { host: 'preview.test', 'x-forwarded-for': ip },
                body: {
                    jsonrpc: '2.0',
                    id: 'get',
                    method: 'tools/call',
                    params: { name: 'get_recipe', arguments: { id: '749d8765' } },
                },
            }),
            asRes(detail)
        );
        const detailText = (jsonBody(detail).result as { content: Array<{ text: string }> }).content[0]?.text ?? '';
        expect(detailText).toContain('Festive Apple Dip');
        expect(detailText).not.toMatch(/@/);
    });

    it('reports an unknown tool and accepts the initialized notification', async () => {
        const unknown = createMockRes();
        await mcpHandler(
            mockReq({
                method: 'POST',
                headers: { 'x-forwarded-for': nextIp() },
                body: { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'delete_recipe' } },
            }),
            asRes(unknown)
        );
        expect((jsonBody(unknown).result as { isError: boolean }).isError).toBe(true);

        const note = createMockRes();
        await mcpHandler(
            mockReq({
                method: 'POST',
                headers: { 'x-forwarded-for': nextIp() },
                body: { jsonrpc: '2.0', method: 'notifications/initialized' },
            }),
            asRes(note)
        );
        expect(note.statusCode).toBe(202);
    });

    it('rejects GET, bad JSON, and can answer with SSE', async () => {
        const get = createMockRes();
        await mcpHandler(mockReq({ method: 'GET', headers: { 'x-forwarded-for': nextIp() } }), asRes(get));
        expect(get.statusCode).toBe(405);

        const bad = createMockRes();
        await mcpHandler(
            mockReq({
                method: 'POST',
                headers: { 'x-forwarded-for': nextIp() },
                body: '{',
            }),
            asRes(bad)
        );
        expect(bad.statusCode).toBe(400);

        const sse = createMockRes();
        await mcpHandler(
            mockReq({
                method: 'POST',
                headers: { accept: 'text/event-stream', 'x-forwarded-for': nextIp(), host: 'preview.test' },
                body: { jsonrpc: '2.0', id: 4, method: 'ping' },
            }),
            asRes(sse)
        );
        expect(sse.headers['content-type']).toContain('text/event-stream');
        expect(String(sse.body)).toContain('event: message');
    });
});
