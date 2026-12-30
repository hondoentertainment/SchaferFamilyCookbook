import { afterEach, describe, expect, it } from 'vitest';
import handler, { originFromReq, renderShareHtml } from './share';
import { PUBLIC_SITE_ORIGIN } from './lib/publicSite';
import { loadRecipesSeed } from './loadRecipesSeed';
import recipesJson from '../src/data/recipes.json' with { type: 'json' };

type RecipeLike = { id: string; title: string; contributor: string; image?: string };

const sampleRecipe = (recipesJson as RecipeLike[])[0];

function createMockRes() {
    const headers: Record<string, string | number> = {};
    let statusCode = 0;
    let body: unknown = undefined;
    return {
        headers,
        get statusCode() {
            return statusCode;
        },
        get body() {
            return body;
        },
        setHeader(name: string, value: string | number) {
            headers[name.toLowerCase()] = value;
            return this;
        },
        getHeader(name: string) {
            return headers[name.toLowerCase()];
        },
        status(code: number) {
            statusCode = code;
            return this;
        },
        send(payload: unknown) {
            body = payload;
            return this;
        },
        json(payload: unknown) {
            body = payload;
            return this;
        },
        end(payload?: unknown) {
            if (payload !== undefined) body = payload;
            return this;
        },
    };
}

describe('GET /api/share (recipe share HTML handler)', () => {
    it('loadRecipesSeed returns entries with ids used by smoke tests', () => {
        const seed = loadRecipesSeed();
        expect(seed.some((r) => r.id === '749d8765')).toBe(true);
        expect(seed.length).toBe((recipesJson as unknown[]).length);
    });

    it('returns 400 when id is missing', async () => {
        const req = {
            method: 'GET',
            query: {},
            headers: { 'x-forwarded-for': '203.0.113.11', host: 'example.test' },
        } as unknown as Parameters<typeof handler>[0];
        const res = createMockRes() as unknown as Parameters<typeof handler>[1];

        await handler(req, res);

        const rr = res as unknown as ReturnType<typeof createMockRes>;
        expect(rr.statusCode).toBe(400);
        expect(rr.body).toBe('Missing id');
    });

    it('returns 404 when the recipe id does not exist', async () => {
        const req = {
            method: 'GET',
            query: { id: 'does-not-exist' },
            headers: { 'x-forwarded-for': '203.0.113.12', host: 'example.test' },
        } as unknown as Parameters<typeof handler>[0];
        const res = createMockRes() as unknown as Parameters<typeof handler>[1];

        await handler(req, res);

        const rr = res as unknown as ReturnType<typeof createMockRes>;
        expect(rr.statusCode).toBe(404);
        expect(rr.body).toBe('Recipe not found');
    });

    afterEach(() => {
        delete process.env.VERCEL_URL;
    });

    it('returns crawler-friendly Open Graph HTML for a real recipe id', async () => {
        const canonicalHost = new URL(PUBLIC_SITE_ORIGIN).host;
        const req = {
            method: 'GET',
            query: { id: sampleRecipe.id },
            headers: {
                'x-forwarded-for': '203.0.113.13',
                'x-forwarded-proto': 'https',
                'x-forwarded-host': canonicalHost,
            },
        } as unknown as Parameters<typeof handler>[0];
        const res = createMockRes() as unknown as Parameters<typeof handler>[1];

        await handler(req, res);

        const rr = res as unknown as ReturnType<typeof createMockRes>;
        const html = rr.body as string;
        expect(rr.statusCode).toBe(200);
        expect(rr.headers['content-type']).toBe('text/html; charset=utf-8');
        expect(rr.headers['cache-control']).toContain('s-maxage=3600');
        expect(rr.headers['vary']).toBe('Host, X-Forwarded-Host');
        expect(html).toContain(
            `<meta property="og:image" content="${PUBLIC_SITE_ORIGIN}/api/og?recipeId=`
        );
        expect(html).toContain(
            `<meta property="og:url" content="${PUBLIC_SITE_ORIGIN}/share/recipe/${sampleRecipe.id}">`
        );
        expect(html).toContain(
            `<meta http-equiv="refresh" content="0; url=${PUBLIC_SITE_ORIGIN}/#recipe/${sampleRecipe.id}">`
        );
        expect(html).toContain('Schafer Family Cookbook');
    });

    it('falls back to PUBLIC_SITE_ORIGIN when X-Forwarded-Host and X-Forwarded-Proto are untrusted', async () => {
        const req = {
            method: 'GET',
            query: { id: '749d8765' },
            headers: {
                'x-forwarded-for': '203.0.113.51',
                'x-forwarded-proto': 'inertscheme',
                'x-forwarded-host': 'marker.example.invalid',
            },
        } as unknown as Parameters<typeof handler>[0];
        const res = createMockRes() as unknown as Parameters<typeof handler>[1];

        await handler(req, res);

        const rr = res as unknown as ReturnType<typeof createMockRes>;
        const html = rr.body as string;
        expect(rr.statusCode).toBe(200);
        expect(rr.headers['vary']).toBe('Host, X-Forwarded-Host');
        expect(rr.headers['cache-control']).toBe('public, max-age=300, s-maxage=3600');
        expect(html).not.toContain('marker.example.invalid');
        expect(html).not.toContain('inertscheme://');
        expect(html).toContain(
            `<meta http-equiv="refresh" content="0; url=${PUBLIC_SITE_ORIGIN}/#recipe/749d8765">`
        );
        expect(html).toContain(`<a href="${PUBLIC_SITE_ORIGIN}/#recipe/749d8765">`);
    });

    it('rejects javascript protocol injection and lookalike hostnames', async () => {
        const canonicalHost = new URL(PUBLIC_SITE_ORIGIN).host;
        const req = {
            method: 'GET',
            query: { id: sampleRecipe.id },
            headers: {
                'x-forwarded-for': '203.0.113.52',
                'x-forwarded-proto': 'javascript',
                'x-forwarded-host': `${canonicalHost}.evil.invalid`,
            },
        } as unknown as Parameters<typeof handler>[0];
        const res = createMockRes() as unknown as Parameters<typeof handler>[1];

        await handler(req, res);

        const rr = res as unknown as ReturnType<typeof createMockRes>;
        const html = rr.body as string;
        expect(rr.statusCode).toBe(200);
        expect(html).not.toContain('javascript:');
        expect(html).not.toContain('evil.invalid');
        expect(html).toContain(
            `<meta property="og:url" content="${PUBLIC_SITE_ORIGIN}/share/recipe/${sampleRecipe.id}">`
        );
    });

    it('emits full canonical URLs when Host headers are missing', async () => {
        const req = {
            method: 'GET',
            query: { id: sampleRecipe.id },
            headers: {
                'x-forwarded-for': '203.0.113.53',
            },
        } as unknown as Parameters<typeof handler>[0];
        const res = createMockRes() as unknown as Parameters<typeof handler>[1];

        await handler(req, res);

        const rr = res as unknown as ReturnType<typeof createMockRes>;
        const html = rr.body as string;
        expect(rr.statusCode).toBe(200);
        expect(html).toContain(
            `<meta property="og:url" content="${PUBLIC_SITE_ORIGIN}/share/recipe/${sampleRecipe.id}">`
        );
    });

    it('allows process.env.VERCEL_URL over https and disables public caching on preview hosts', async () => {
        process.env.VERCEL_URL = 'schafer-cookbook-git-preview-team.vercel.app';
        const req = {
            method: 'GET',
            query: { id: sampleRecipe.id },
            headers: {
                'x-forwarded-for': '203.0.113.54',
                'x-forwarded-proto': 'https',
                'x-forwarded-host': 'schafer-cookbook-git-preview-team.vercel.app',
            },
        } as unknown as Parameters<typeof handler>[0];
        const res = createMockRes() as unknown as Parameters<typeof handler>[1];

        await handler(req, res);

        const rr = res as unknown as ReturnType<typeof createMockRes>;
        const html = rr.body as string;
        expect(rr.statusCode).toBe(200);
        expect(rr.headers['vary']).toBe('Host, X-Forwarded-Host');
        expect(rr.headers['cache-control']).toBe('private, no-store');
        expect(html).toContain(
            `<meta property="og:url" content="https://schafer-cookbook-git-preview-team.vercel.app/share/recipe/${sampleRecipe.id}">`
        );

        // Non-https protocol on preview host falls back to PUBLIC_SITE_ORIGIN
        const httpPreviewReq = {
            headers: {
                'x-forwarded-proto': 'http',
                'x-forwarded-host': 'schafer-cookbook-git-preview-team.vercel.app',
            },
        } as unknown as Parameters<typeof handler>[0];
        expect(originFromReq(httpPreviewReq)).toBe(PUBLIC_SITE_ORIGIN);
    });

    it('allows localhost and 127.0.0.1 over http/https for local dev but rejects untrusted protocols', () => {
        expect(
            originFromReq({
                headers: { host: 'localhost:5173', 'x-forwarded-proto': 'http' },
            } as unknown as Parameters<typeof handler>[0])
        ).toBe('http://localhost:5173');

        expect(
            originFromReq({
                headers: { host: '127.0.0.1:3000', 'x-forwarded-proto': 'https' },
            } as unknown as Parameters<typeof handler>[0])
        ).toBe('https://127.0.0.1:3000');

        expect(
            originFromReq({
                headers: { host: 'localhost:5173', 'x-forwarded-proto': 'javascript' },
            } as unknown as Parameters<typeof handler>[0])
        ).toBe(PUBLIC_SITE_ORIGIN);

        expect(
            originFromReq({
                headers: { host: 'localhost.evil.com', 'x-forwarded-proto': 'http' },
            } as unknown as Parameters<typeof handler>[0])
        ).toBe(PUBLIC_SITE_ORIGIN);
    });

    it('escapes recipe text before placing it in HTML metadata', () => {
        const html = renderShareHtml(
            {
                id: 'special id',
                title: 'A <Great> & "Quoted" Recipe',
                contributor: "O'Family & Friends",
            },
            'https://cookbook.example.test'
        );

        expect(html).toContain('A &lt;Great&gt; &amp; &quot;Quoted&quot; Recipe');
        expect(html).toContain('O&#39;Family &amp; Friends');
        expect(html).not.toContain('<Great>');
    });

    it('returns 405 for non-GET methods', async () => {
        const req = {
            method: 'POST',
            query: { id: sampleRecipe.id },
            headers: { 'x-forwarded-for': '203.0.113.14', host: 'example.test' },
        } as unknown as Parameters<typeof handler>[0];
        const res = createMockRes() as unknown as Parameters<typeof handler>[1];

        await handler(req, res);

        const rr = res as unknown as ReturnType<typeof createMockRes>;
        expect(rr.statusCode).toBe(405);
        expect(rr.body).toEqual({ error: 'Method Not Allowed' });
    });
});
