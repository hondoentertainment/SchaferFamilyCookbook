import { readFileSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import {
    DEFAULT_SITE_ORIGIN,
    MAIN_ROUTES,
    buildSitemapXml,
    renderRobotsTxt,
    resolveSiteOrigin,
    writeSitemapFiles,
} from './generate-sitemap.mjs';

const temps = [];

afterEach(async () => {
    await Promise.all(temps.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('sitemap generation', () => {
    it('uses the public site origin unless an env override is set', () => {
        expect(resolveSiteOrigin({})).toBe(DEFAULT_SITE_ORIGIN);
        expect(resolveSiteOrigin({ VITE_SHARE_BASE: 'https://cookbook.example/' })).toBe('https://cookbook.example');
        expect(resolveSiteOrigin({ SITEMAP_BASE_URL: 'https://family.example', VITE_SHARE_BASE: 'https://other.example' })).toBe(
            'https://family.example',
        );
    });

    it('lists main routes and one share URL per recipe', () => {
        const xml = buildSitemapXml({
            origin: 'https://cookbook.example/',
            recipes: [
                { id: 'apple', title: 'Apple', created_at: '2024-03-02T12:00:00.000Z' },
                { id: 'apple', title: 'duplicate' },
                { id: '  ', title: 'blank' },
                { id: 'a&b', title: 'Amp' },
                { title: 'missing id' },
            ],
        });

        for (const route of MAIN_ROUTES) {
            const loc = `https://cookbook.example${route.path === '/' ? '/' : route.path}`;
            expect(xml).toContain(`<loc>${loc}</loc>`);
        }
        expect(xml).toContain('<loc>https://cookbook.example/share/recipe/apple</loc>');
        expect(xml).toContain('<loc>https://cookbook.example/recipe/apple</loc>');
        expect(xml).toContain('<lastmod>2024-03-02</lastmod>');
        expect(xml).toContain('<loc>https://cookbook.example/share/recipe/a%26b</loc>');
        expect(xml).toContain('<loc>https://cookbook.example/recipe/a%26b</loc>');
        expect(xml.match(/<loc>/g)).toHaveLength(MAIN_ROUTES.length + 4);
        expect(xml).not.toContain('missing id');
    });

    it('points robots.txt at the sitemap', () => {
        const robots = renderRobotsTxt('https://cookbook.example/');
        expect(robots).toContain('Sitemap: https://cookbook.example/sitemap.xml');
        expect(robots).toContain('Allow: /share/');
        expect(robots).toContain('Allow: /llms.txt');
        expect(robots).toContain('Allow: /api/recipes');
        expect(robots).toContain('Disallow: /api/gemini');
        expect(robots).toContain('Disallow: /api/ping');
        expect(renderRobotsTxt(DEFAULT_SITE_ORIGIN)).toBe(readFileSync('public/robots.txt', 'utf8'));
    });

    it('writes sitemap.xml and robots.txt from a recipe file', async () => {
        const dir = await mkdtemp(path.join(tmpdir(), 'sitemap-'));
        temps.push(dir);
        const recipesPath = path.join(dir, 'recipes.json');
        await writeFile(recipesPath, JSON.stringify([{ id: 'pie', created_at: 'not-a-date' }]));
        const outDir = path.join(dir, 'dist');

        const result = await writeSitemapFiles({
            outDir,
            recipesPath,
            env: { VITE_SHARE_BASE: 'https://schafer-family-cookbook.vercel.app' },
        });

        expect(result.recipeCount).toBe(1);
        const xml = await readFile(path.join(outDir, 'sitemap.xml'), 'utf8');
        const robots = await readFile(path.join(outDir, 'robots.txt'), 'utf8');
        expect(xml.startsWith('<?xml')).toBe(true);
        expect(xml).toContain('https://schafer-family-cookbook.vercel.app/share/recipe/pie');
        expect(xml).toContain('https://schafer-family-cookbook.vercel.app/recipe/pie');
        expect(xml).not.toContain('<lastmod>');
        expect(robots).toContain('Sitemap: https://schafer-family-cookbook.vercel.app/sitemap.xml');
        expect(robots).toContain('Disallow: /api/notify');
    });

    it('rejects a recipe file that is not an array', async () => {
        const dir = await mkdtemp(path.join(tmpdir(), 'sitemap-bad-'));
        temps.push(dir);
        const recipesPath = path.join(dir, 'recipes.json');
        await writeFile(recipesPath, '{"id":"nope"}');
        await expect(writeSitemapFiles({ outDir: dir, recipesPath, env: {} })).rejects.toThrow(/array of recipes/);
    });
});
