import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { GEMINI_RATE_LIMIT, resetSlidingBucketsForTests } from './lib/rateLimit';

const { adminMocks } = vi.hoisted(() => {
    const verifyIdToken = vi.fn();
    const verifyToken = vi.fn();
    const adminMocks = {
        apps: [{}] as unknown[],
        verifyIdToken,
        verifyToken,
    };
    return { adminMocks };
});

vi.mock('firebase-admin', () => ({
    default: {
        get apps(): unknown[] {
            return adminMocks.apps;
        },
        initializeApp: vi.fn(() => {
            adminMocks.apps = [{}];
        }),
        credential: { cert: vi.fn() },
        auth: vi.fn(() => ({
            verifyIdToken: adminMocks.verifyIdToken,
        })),
        appCheck: vi.fn(() => ({
            verifyToken: adminMocks.verifyToken,
        })),
    },
}));

const VALID_AUTH_HEADERS = {
    authorization: 'Bearer valid-id-token',
};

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
    let mockGenerateContent: ReturnType<typeof vi.fn>;

    beforeEach(async () => {
        vi.stubEnv('GEMINI_API_KEY', 'test-gemini-key');
        vi.stubEnv('VITE_GEMINI_API_KEY', '');
        vi.stubEnv('GEMINI_RATE_LIMIT_DISABLED', '1');
        vi.stubEnv('GEMINI_AUTH_DISABLED', '');
        resetSlidingBucketsForTests();

        adminMocks.apps = [{}];
        adminMocks.verifyIdToken.mockReset();
        adminMocks.verifyToken.mockReset();
        adminMocks.verifyIdToken.mockImplementation(async (token: string) => {
            if (token === 'valid-id-token') return { uid: 'user-1' };
            if (token === 'valid-id-token-2') return { uid: 'user-2' };
            throw new Error('Invalid ID token');
        });
        adminMocks.verifyToken.mockImplementation(async (token: string) => {
            if (token === 'valid-app-check-token') return { appId: 'app-1' };
            throw new Error('Invalid App Check token');
        });

        mockGenerateContent = vi.fn(async () => ({
            text: '{"title": "Test Recipe", "ingredients": [], "instructions": []}',
        }));

        const { GoogleGenAI } = await import('@google/genai');
        vi.mocked(GoogleGenAI).mockImplementation(function MockGoogleGenAI() {
            return {
                models: {
                    generateContent: mockGenerateContent,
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

    it('rejects unauthenticated requests with 401 without calling Gemini', async () => {
        const handler = await loadHandler();
        for (const body of [
            { action: 'generateContent', text: 'pie' },
            { action: 'generateImage', recipe: { title: 'Pie' } },
            { action: 'magicImport', rawText: '2 cups flour' },
            { action: 'importPhoto', imageBase64: 'abc', mimeType: 'image/jpeg' },
        ]) {
            const res = createRes();
            await handler(
                { method: 'POST', body, headers: {} } as VercelRequest,
                res as unknown as VercelResponse,
            );
            expect(res.statusCode).toBe(401);
            expect(res.body).toEqual({ error: 'Unauthorized' });
        }
        expect(mockGenerateContent).not.toHaveBeenCalled();
    });

    it('rejects invalid Auth and App Check tokens with 401', async () => {
        const handler = await loadHandler();
        const res = createRes();
        await handler(
            {
                method: 'POST',
                body: { action: 'generateContent', text: 'pie' },
                headers: {
                    authorization: 'Bearer bad-token',
                    'x-firebase-appcheck': 'bad-app-check',
                },
            } as unknown as VercelRequest,
            res as unknown as VercelResponse,
        );
        expect(res.statusCode).toBe(401);
        expect(mockGenerateContent).not.toHaveBeenCalled();
    });

    it('accepts a valid X-Firebase-AppCheck token', async () => {
        const handler = await loadHandler();
        const res = createRes();
        await handler(
            {
                method: 'POST',
                body: { action: 'generateContent', text: 'pie' },
                headers: { 'x-firebase-appcheck': 'valid-app-check-token' },
            } as unknown as VercelRequest,
            res as unknown as VercelResponse,
        );
        expect(res.statusCode).toBe(200);
        expect(mockGenerateContent).toHaveBeenCalledTimes(1);
    });

    it('succeeds when Auth token is invalid but App Check token is valid', async () => {
        const handler = await loadHandler();
        const res = createRes();
        await handler(
            {
                method: 'POST',
                body: { action: 'generateContent', text: 'pie' },
                headers: {
                    authorization: 'Bearer expired-token',
                    'x-firebase-appcheck': 'valid-app-check-token',
                },
            } as unknown as VercelRequest,
            res as unknown as VercelResponse,
        );
        expect(res.statusCode).toBe(200);
    });

    it('fails closed with 401 when Firebase Admin is not initialized', async () => {
        adminMocks.apps = [];
        const handler = await loadHandler();
        const res = createRes();
        await handler(
            {
                method: 'POST',
                body: { action: 'generateContent', text: 'pie' },
                headers: VALID_AUTH_HEADERS,
            } as VercelRequest,
            res as unknown as VercelResponse,
        );
        expect(res.statusCode).toBe(401);
        expect(mockGenerateContent).not.toHaveBeenCalled();
    });

    it('ignores GEMINI_AUTH_DISABLED in production', async () => {
        vi.stubEnv('NODE_ENV', 'production');
        vi.stubEnv('GEMINI_AUTH_DISABLED', '1');
        const handler = await loadHandler();
        const res = createRes();
        await handler(
            {
                method: 'POST',
                body: { action: 'generateContent', text: 'pie' },
                headers: {},
            } as VercelRequest,
            res as unknown as VercelResponse,
        );
        expect(res.statusCode).toBe(401);
        expect(mockGenerateContent).not.toHaveBeenCalled();
    });

    it('ignores a client-exposed VITE_GEMINI_API_KEY', async () => {
        vi.stubEnv('GEMINI_API_KEY', '');
        vi.stubEnv('VITE_GEMINI_API_KEY', 'should-not-authorize');
        const handler = await loadHandler();
        const res = createRes();
        await handler(
            { method: 'POST', body: { action: 'generateContent', text: 'pie' }, headers: VALID_AUTH_HEADERS } as VercelRequest,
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
            { method: 'POST', body: { action: 'generateContent', text: 'pie' }, headers: VALID_AUTH_HEADERS } as VercelRequest,
            res as unknown as VercelResponse,
        );
        expect(res.statusCode).toBe(500);
        expect(res.body).toEqual({ error: 'GEMINI_API_KEY not configured on server' });
    });

    it('validates generateContent and returns mocked text', async () => {
        const handler = await loadHandler();
        const missing = createRes();
        await handler(
            { method: 'POST', body: { action: 'generateContent', text: '' }, headers: VALID_AUTH_HEADERS } as VercelRequest,
            missing as unknown as VercelResponse,
        );
        expect(missing.statusCode).toBe(400);

        const ok = createRes();
        await handler(
            { method: 'POST', body: { action: 'generateContent', text: 'Grandma pie' }, headers: VALID_AUTH_HEADERS } as VercelRequest,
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
            { method: 'POST', body: { action: 'nope' }, headers: VALID_AUTH_HEADERS } as VercelRequest,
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
            { method: 'POST', body: { action: 'generateContent', text: 'pie' }, headers: VALID_AUTH_HEADERS } as VercelRequest,
            limited as unknown as VercelResponse,
        );
        expect(limited.statusCode).toBe(429);
    });

    it('blocks rotating X-Forwarded-For spoofing: 401 for unauthenticated and 429 after 45 authenticated calls', async () => {
        vi.stubEnv('GEMINI_RATE_LIMIT_DISABLED', '');
        const handler = await loadHandler();

        // 50 unauthenticated requests with rotating X-Forwarded-For all return 401 and never call Gemini
        for (let i = 1; i <= GEMINI_RATE_LIMIT.max + 5; i += 1) {
            const res = createRes();
            await handler(
                {
                    method: 'POST',
                    headers: {
                        'content-type': 'application/json',
                        'x-forwarded-for': `198.51.100.${i}, 10.0.0.1`,
                    },
                    socket: { remoteAddress: '203.0.113.10' },
                    body: { action: 'generateContent', text: 'hello marker' },
                } as unknown as VercelRequest,
                res as unknown as VercelResponse,
            );
            expect(res.statusCode).toBe(401);
        }
        expect(mockGenerateContent).not.toHaveBeenCalled();

        // 50 authenticated requests from one client IP rotating leftmost X-Forwarded-For hit 429 after 45
        for (let i = 1; i <= GEMINI_RATE_LIMIT.max + 5; i += 1) {
            const res = createRes();
            await handler(
                {
                    method: 'POST',
                    headers: {
                        'content-type': 'application/json',
                        ...VALID_AUTH_HEADERS,
                        'x-real-ip': '203.0.113.10',
                        'x-forwarded-for': `198.51.100.${i}, 203.0.113.10`,
                    },
                    socket: { remoteAddress: '203.0.113.10' },
                    body: { action: 'generateContent', text: 'hello marker' },
                } as unknown as VercelRequest,
                res as unknown as VercelResponse,
            );
            if (i <= GEMINI_RATE_LIMIT.max) {
                expect(res.statusCode).toBe(200);
            } else {
                expect(res.statusCode).toBe(429);
            }
        }
        expect(mockGenerateContent).toHaveBeenCalledTimes(GEMINI_RATE_LIMIT.max);

        // A different authenticated user on the same IP has a separate rate-limit bucket
        const otherUserRes = createRes();
        await handler(
            {
                method: 'POST',
                headers: {
                    'content-type': 'application/json',
                    authorization: 'Bearer valid-id-token-2',
                    'x-real-ip': '203.0.113.10',
                },
                socket: { remoteAddress: '203.0.113.10' },
                body: { action: 'generateContent', text: 'hello from user 2' },
            } as unknown as VercelRequest,
            otherUserRes as unknown as VercelResponse,
        );
        expect(otherUserRes.statusCode).toBe(200);
    });
});
