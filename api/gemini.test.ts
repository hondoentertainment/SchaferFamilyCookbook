import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';

function createRes() {
    const res = {
        statusCode: 200,
        body: undefined as unknown,
        status(code: number) {
            this.statusCode = code;
            return this;
        },
        json(payload: unknown) {
            this.body = payload;
            return this;
        },
    };
    return res;
}

async function loadHandler() {
    vi.resetModules();
    const mod = await import('./gemini');
    return mod.default;
}

describe('api/gemini', () => {
    beforeEach(async () => {
        vi.stubEnv('GEMINI_API_KEY', 'test-gemini-key');
        vi.stubEnv('VITE_GEMINI_API_KEY', '');
        vi.stubEnv('GEMINI_RATE_LIMIT_DISABLED', '1');
        const { GoogleGenAI } = await import('@google/genai');
        vi.mocked(GoogleGenAI).mockImplementation(function MockGoogleGenAI() {
            return {
                models: {
                    generateContent: vi.fn(async () => ({
                        text: '{"title": "Test Recipe", "ingredients": [], "instructions": []}',
                    })),
                },
            };
        } as never);
    });

    afterEach(() => {
        vi.unstubAllEnvs();
        vi.resetModules();
    });

    it('rejects non-POST requests', async () => {
        const handler = await loadHandler();
        const res = createRes();
        await handler({ method: 'GET', body: {} } as VercelRequest, res as unknown as VercelResponse);
        expect(res.statusCode).toBe(405);
    });

    it('ignores a client-exposed VITE_GEMINI_API_KEY', async () => {
        vi.stubEnv('GEMINI_API_KEY', '');
        vi.stubEnv('VITE_GEMINI_API_KEY', 'should-not-authorize');
        const handler = await loadHandler();
        const res = createRes();
        await handler(
            { method: 'POST', body: { action: 'generateContent', text: 'pie' }, headers: {} } as VercelRequest,
            res as unknown as VercelResponse,
        );
        expect(res.statusCode).toBe(500);
        expect(res.body).toEqual({ error: 'GEMINI_API_KEY not configured on server' });
    });

    it('reports a missing server key without calling a live API', async () => {
        vi.stubEnv('GEMINI_API_KEY', '');
        vi.stubEnv('VITE_GEMINI_API_KEY', '');
        const handler = await loadHandler();
        const res = createRes();
        await handler(
            { method: 'POST', body: { action: 'generateContent', text: 'pie' }, headers: {} } as VercelRequest,
            res as unknown as VercelResponse,
        );
        expect(res.statusCode).toBe(500);
        expect(res.body).toEqual({ error: 'GEMINI_API_KEY not configured on server' });
    });

    it('validates generateContent and returns mocked text', async () => {
        const handler = await loadHandler();
        const missing = createRes();
        await handler(
            { method: 'POST', body: { action: 'generateContent', text: '' }, headers: {} } as VercelRequest,
            missing as unknown as VercelResponse,
        );
        expect(missing.statusCode).toBe(400);

        const ok = createRes();
        await handler(
            { method: 'POST', body: { action: 'generateContent', text: 'Grandma pie' }, headers: {} } as VercelRequest,
            ok as unknown as VercelResponse,
        );
        expect(ok.statusCode).toBe(200);
        expect(ok.body).toEqual({
            text: '{"title": "Test Recipe", "ingredients": [], "instructions": []}',
        });
    });

    it('rejects unknown actions and maps quota failures to 429', async () => {
        const handler = await loadHandler();
        const unknown = createRes();
        await handler(
            { method: 'POST', body: { action: 'nope' }, headers: {} } as VercelRequest,
            unknown as unknown as VercelResponse,
        );
        expect(unknown.statusCode).toBe(400);

        const { GoogleGenAI } = await import('@google/genai');
        vi.mocked(GoogleGenAI).mockImplementationOnce(function MockQuota() {
            return {
                models: {
                    generateContent: vi.fn(async () => {
                        throw new Error('429 quota exceeded');
                    }),
                },
            };
        } as never);
        const limited = createRes();
        await handler(
            { method: 'POST', body: { action: 'generateContent', text: 'pie' }, headers: {} } as VercelRequest,
            limited as unknown as VercelResponse,
        );
        expect(limited.statusCode).toBe(429);
    });
});
