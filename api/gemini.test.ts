import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';

const mockDnsLookup = vi.fn(async () => [{ address: '93.184.216.34', family: 4 }]);

vi.mock('node:dns/promises', () => ({
    lookup: (...args: unknown[]) => mockDnsLookup(...(args as [])),
}));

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
        mockDnsLookup.mockReset();
        mockDnsLookup.mockResolvedValue([{ address: '93.184.216.34', family: 4 }]);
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
        vi.unstubAllGlobals();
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

    describe('action: importUrl', () => {
        function makeHtmlResponse(html: string, init: { status?: number; headers?: Record<string, string> } = {}) {
            return new Response(html, {
                status: init.status ?? 200,
                headers: {
                    'content-type': 'text/html; charset=utf-8',
                    ...(init.headers ?? {}),
                },
            });
        }

        it('extracts Schema.org Recipe JSON-LD (@graph, HowToSection, ISO durations, servings, calories) without calling Gemini', async () => {
            const html = `<!doctype html>
<html>
<head>
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "WebSite", "name": "Family Kitchen" },
    {
      "@type": ["Recipe"],
      "name": "Grandma&#39;s Cinnamon Rolls",
      "recipeCategory": ["Breakfast", "Baking"],
      "prepTime": "PT25M",
      "cookTime": "PT1H15M",
      "recipeYield": ["12", "12 rolls"],
      "nutrition": { "@type": "NutritionInformation", "calories": "340 kcal" },
      "recipeIngredient": ["3 cups flour", "1/2 cup &amp; 2 tbsp sugar"],
      "recipeInstructions": [
        {
          "@type": "HowToSection",
          "name": "Dough",
          "itemListElement": [
            { "@type": "HowToStep", "text": "Warm milk and activate yeast." },
            { "@type": "HowToStep", "text": "Knead until smooth." }
          ]
        },
        { "@type": "HowToStep", "text": "Bake at 350&deg;F until golden." }
      ]
    }
  ]
}
</script>
</head>
<body><h1>Grandma's Cinnamon Rolls</h1></body>
</html>`;

            vi.stubGlobal('fetch', vi.fn(async () => makeHtmlResponse(html)));

            const handler = await loadHandler();
            const { GoogleGenAI } = await import('@google/genai');
            vi.mocked(GoogleGenAI).mockClear();

            const res = createRes();
            await handler(
                { method: 'POST', body: { action: 'importUrl', url: 'https://recipes.example.com/cinnamon-rolls' }, headers: {} } as VercelRequest,
                res as unknown as VercelResponse,
            );

            expect(res.statusCode).toBe(200);
            expect(vi.mocked(GoogleGenAI)).not.toHaveBeenCalled();

            const parsed = JSON.parse((res.body as { json: string }).json);
            expect(parsed).toEqual({
                title: "Grandma's Cinnamon Rolls",
                category: 'Breakfast',
                prepTime: '25 min',
                cookTime: '1 hr 15 min',
                calories: 340,
                servings: '12 rolls',
                ingredients: ['3 cups flour', '1/2 cup & 2 tbsp sugar'],
                instructions: [
                    'Warm milk and activate yeast.',
                    'Knead until smooth.',
                    'Bake at 350°F until golden.',
                ],
            });
        });

        it('succeeds on JSON-LD pages even when GEMINI_API_KEY is missing', async () => {
            vi.stubEnv('GEMINI_API_KEY', '');
            const html = `<html><head><script type="application/ld+json">
{"@type":"Recipe","name":"Simple Salad","recipeCategory":"Side Dish","recipeIngredient":["Lettuce","Olive oil"],"recipeInstructions":["Toss together."]}
</script></head></html>`;

            vi.stubGlobal('fetch', vi.fn(async () => makeHtmlResponse(html)));

            const handler = await loadHandler();
            const res = createRes();
            await handler(
                { method: 'POST', body: { action: 'importUrl', url: 'https://recipes.example.com/salad' }, headers: {} } as VercelRequest,
                res as unknown as VercelResponse,
            );

            expect(res.statusCode).toBe(200);
            const parsed = JSON.parse((res.body as { json: string }).json);
            expect(parsed.title).toBe('Simple Salad');
            expect(parsed.category).toBe('Side');
            expect(parsed.ingredients).toEqual(['Lettuce', 'Olive oil']);
            expect(parsed.instructions).toEqual(['Toss together.']);
        });

        it('falls back to Gemini when no JSON-LD Recipe block exists, stripping boilerplate and capping at 50,000 chars', async () => {
            const hugeParagraph = 'Stir gently. '.repeat(6000); // > 50,000 chars
            const html = `<html>
<head><style>.nav { color: red; }</style><script>window.tracker = 1;</script></head>
<body>
  <nav>Home | About | Contact</nav>
  <main>
    <h1>Aunt Martha's Chili</h1>
    <p>Ingredients: 1 lb beef, 2 cans beans</p>
    <p>${hugeParagraph}</p>
  </main>
  <footer>Copyright 2026</footer>
</body>
</html>`;

            vi.stubGlobal('fetch', vi.fn(async () => makeHtmlResponse(html)));

            const generateContent = vi.fn(async (_args: unknown) => ({
                text: JSON.stringify({
                    title: "Aunt Martha's Chili",
                    category: 'Main',
                    ingredients: ['1 lb beef', '2 cans beans'],
                    instructions: ['Brown beef', 'Simmer with beans'],
                    prepTime: '15 min',
                    cookTime: '45 min',
                    calories: 410,
                }),
            }));

            const handler = await loadHandler();
            const { GoogleGenAI } = await import('@google/genai');
            vi.mocked(GoogleGenAI).mockImplementationOnce(function MockFallback() {
                return { models: { generateContent } };
            } as never);

            const res = createRes();
            await handler(
                { method: 'POST', body: { action: 'importUrl', url: 'https://oldblog.example.com/chili' }, headers: {} } as VercelRequest,
                res as unknown as VercelResponse,
            );

            expect(res.statusCode).toBe(200);
            expect(generateContent).toHaveBeenCalledTimes(1);
            const callArg = generateContent.mock.calls[0][0] as {
                contents: Array<{ parts: Array<{ text: string }> }>;
                config: { systemInstruction: string; responseMimeType: string; responseSchema: unknown };
            };
            const promptSent = callArg.contents[0].parts[0].text;
            expect(promptSent).not.toContain('window.tracker');
            expect(promptSent).not.toContain('.nav { color: red; }');
            expect(promptSent).not.toContain('Home | About | Contact');
            expect(promptSent).toContain("Aunt Martha's Chili");
            // Prefix "Recipe webpage text: " is 21 chars; extracted text is capped at 50,000
            expect(promptSent.length).toBeLessThanOrEqual(50_000 + 25);
            expect(callArg.config.responseMimeType).toBe('application/json');

            const parsed = JSON.parse((res.body as { json: string }).json);
            expect(parsed.title).toBe("Aunt Martha's Chili");
        });

        it('returns 500 on unstructured page fallback when GEMINI_API_KEY is missing', async () => {
            vi.stubEnv('GEMINI_API_KEY', '');
            vi.stubGlobal('fetch', vi.fn(async () => makeHtmlResponse('<html><body><h1>Plain Recipe</h1><p>Mix flour and water.</p></body></html>')));

            const handler = await loadHandler();
            const res = createRes();
            await handler(
                { method: 'POST', body: { action: 'importUrl', url: 'https://oldblog.example.com/plain' }, headers: {} } as VercelRequest,
                res as unknown as VercelResponse,
            );

            expect(res.statusCode).toBe(500);
            expect(res.body).toEqual({ error: 'GEMINI_API_KEY not configured on server' });
        });

        it.each([
            ['missing URL', ''],
            ['malformed URL', 'not-a-url'],
            ['file scheme', 'file:///etc/passwd'],
            ['ftp scheme', 'ftp://example.com/recipe.txt'],
            ['javascript scheme', 'javascript:alert(1)'],
            ['localhost', 'http://localhost:3000/admin'],
            ['IPv4 loopback', 'http://127.0.0.1/secret'],
            ['RFC 1918 10.x', 'http://10.0.0.5/internal'],
            ['RFC 1918 172.16.x', 'http://172.16.10.2/internal'],
            ['RFC 1918 192.168.x', 'http://192.168.1.1/router'],
            ['cloud metadata IP', 'http://169.254.169.254/latest/meta-data/'],
            ['GCP metadata hostname', 'http://metadata.google.internal/computeMetadata/v1/'],
            ['IPv6 loopback', 'http://[::1]/'],
            ['IPv6 unique-local', 'http://[fd00::1]/'],
            ['IPv6 link-local', 'http://[fe80::1]/'],
            ['IPv4-mapped IPv6 loopback', 'http://[::ffff:127.0.0.1]/'],
        ])('blocks unsafe URL (%s) with HTTP 400', async (_label, url) => {
            const fetchSpy = vi.fn();
            vi.stubGlobal('fetch', fetchSpy);

            const handler = await loadHandler();
            const res = createRes();
            await handler(
                { method: 'POST', body: { action: 'importUrl', url }, headers: {} } as VercelRequest,
                res as unknown as VercelResponse,
            );

            expect(res.statusCode).toBe(400);
            expect(fetchSpy).not.toHaveBeenCalled();
        });

        it('blocks hostnames whose DNS resolves to a private IP', async () => {
            mockDnsLookup.mockResolvedValueOnce([{ address: '10.20.30.40', family: 4 }]);
            const fetchSpy = vi.fn();
            vi.stubGlobal('fetch', fetchSpy);

            const handler = await loadHandler();
            const res = createRes();
            await handler(
                { method: 'POST', body: { action: 'importUrl', url: 'https://rebind.example.com/recipe' }, headers: {} } as VercelRequest,
                res as unknown as VercelResponse,
            );

            expect(res.statusCode).toBe(400);
            expect(fetchSpy).not.toHaveBeenCalled();
        });

        it('blocks redirects to a private IP with HTTP 400', async () => {
            const fetchSpy = vi.fn(async () => new Response(null, {
                status: 302,
                headers: { location: 'http://169.254.169.254/latest/meta-data/' },
            }));
            vi.stubGlobal('fetch', fetchSpy);

            const handler = await loadHandler();
            const res = createRes();
            await handler(
                { method: 'POST', body: { action: 'importUrl', url: 'https://recipes.example.com/redirect' }, headers: {} } as VercelRequest,
                res as unknown as VercelResponse,
            );

            expect(res.statusCode).toBe(400);
            expect(fetchSpy).toHaveBeenCalledTimes(1);
        });

        it('rejects redirect chains longer than 3 hops with HTTP 400', async () => {
            let hop = 0;
            const fetchSpy = vi.fn(async () => {
                hop += 1;
                return new Response(null, {
                    status: 302,
                    headers: { location: `https://recipes.example.com/step-${hop}` },
                });
            });
            vi.stubGlobal('fetch', fetchSpy);

            const handler = await loadHandler();
            const res = createRes();
            await handler(
                { method: 'POST', body: { action: 'importUrl', url: 'https://recipes.example.com/start' }, headers: {} } as VercelRequest,
                res as unknown as VercelResponse,
            );

            expect(res.statusCode).toBe(400);
            expect((res.body as { error: string }).error).toMatch(/too many redirects/i);
        });

        it('aborts responses exceeding the 2 MB limit', async () => {
            const oversizedHtml = 'a'.repeat(2 * 1024 * 1024 + 100);
            vi.stubGlobal('fetch', vi.fn(async () => makeHtmlResponse(oversizedHtml)));

            const handler = await loadHandler();
            const res = createRes();
            await handler(
                { method: 'POST', body: { action: 'importUrl', url: 'https://recipes.example.com/huge' }, headers: {} } as VercelRequest,
                res as unknown as VercelResponse,
            );

            expect(res.statusCode).toBe(400);
            expect((res.body as { error: string }).error).toMatch(/2 MB/i);
        });

        it('enforces the existing GEMINI_RATE_LIMIT on importUrl requests', async () => {
            vi.stubEnv('GEMINI_RATE_LIMIT_DISABLED', '0');
            const html = `<html><head><script type="application/ld+json">
{"@type":"Recipe","name":"Toast","recipeIngredient":["Bread"],"recipeInstructions":["Toast bread."]}
</script></head></html>`;
            vi.stubGlobal('fetch', vi.fn(async () => makeHtmlResponse(html)));

            const handler = await loadHandler();
            const ip = '203.0.113.55';
            let lastStatus = 200;
            for (let i = 0; i < 46; i++) {
                const res = createRes();
                await handler(
                    {
                        method: 'POST',
                        body: { action: 'importUrl', url: 'https://recipes.example.com/toast' },
                        headers: { 'x-forwarded-for': ip },
                    } as unknown as VercelRequest,
                    res as unknown as VercelResponse,
                );
                lastStatus = res.statusCode;
                if (lastStatus === 429) break;
            }
            expect(lastStatus).toBe(429);
        });
    });
});
