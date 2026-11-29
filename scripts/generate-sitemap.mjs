/**
 * Build-time sitemap for the cookbook.
 *
 * Main routes use the SPA hash scheme the app actually opens
 * (`/#recipes`, `/#family`, …). Each recipe lists the share URL
 * (`/share/recipe/<id>`) and the static page (`/recipe/<id>`).
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const DEFAULT_SITE_ORIGIN = 'https://schafer-family-cookbook.vercel.app';

export const MAIN_ROUTES = [
    { path: '/', changefreq: 'weekly', priority: '1.0' },
    { path: '/#recipes', changefreq: 'weekly', priority: '0.9' },
    { path: '/#family', changefreq: 'weekly', priority: '0.8' },
    { path: '/#groceries', changefreq: 'monthly', priority: '0.6' },
    { path: '/#me', changefreq: 'monthly', priority: '0.5' },
    { path: '/#privacy', changefreq: 'yearly', priority: '0.3' },
    { path: '/#help', changefreq: 'yearly', priority: '0.3' },
];

export function escapeXml(value) {
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}

export function resolveSiteOrigin(env = {}) {
    const raw = String(env.SITEMAP_BASE_URL || env.VITE_SHARE_BASE || DEFAULT_SITE_ORIGIN).trim();
    return raw.replace(/\/+$/, '');
}

function recipeLastmod(value) {
    if (typeof value !== 'string') return '';
    const match = value.match(/^(\d{4}-\d{2}-\d{2})/);
    return match ? match[1] : '';
}

export function buildSitemapXml({ origin, recipes }) {
    const base = String(origin).replace(/\/+$/, '');
    const urls = MAIN_ROUTES.map((route) => ({
        loc: `${base}${route.path === '/' ? '/' : route.path}`,
        changefreq: route.changefreq,
        priority: route.priority,
    }));

    const seen = new Set();
    for (const recipe of recipes) {
        const id = typeof recipe?.id === 'string' ? recipe.id.trim() : '';
        if (!id || seen.has(id)) continue;
        seen.add(id);
        const idPath = encodeURIComponent(id);
        const lastmod = recipeLastmod(recipe.created_at);
        const share = {
            loc: `${base}/share/recipe/${idPath}`,
            changefreq: 'monthly',
            priority: '0.7',
        };
        const page = {
            loc: `${base}/recipe/${idPath}`,
            changefreq: 'monthly',
            priority: '0.8',
        };
        if (lastmod) {
            share.lastmod = lastmod;
            page.lastmod = lastmod;
        }
        urls.push(share, page);
    }

    const body = urls
        .map((url) => {
            const lines = ['  <url>', `    <loc>${escapeXml(url.loc)}</loc>`];
            if (url.lastmod) lines.push(`    <lastmod>${url.lastmod}</lastmod>`);
            lines.push(`    <changefreq>${url.changefreq}</changefreq>`, `    <priority>${url.priority}</priority>`, '  </url>');
            return lines.join('\n');
        })
        .join('\n');

    return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
}

export function renderRobotsTxt(origin) {
    const base = String(origin).replace(/\/+$/, '');
    return [
        'User-agent: *',
        'Allow: /',
        'Allow: /share/',
        'Allow: /llms.txt',
        'Allow: /llms-full.txt',
        'Allow: /openapi.json',
        'Allow: /api/recipes',
        'Allow: /api/mcp',
        'Allow: /.well-known/',
        'Allow: /recipe/',
        'Allow: /recipes',
        '',
        '# Operational and private endpoints. The public recipe API stays allowed above.',
        'Disallow: /api/gemini',
        'Disallow: /api/notify',
        'Disallow: /api/webhook',
        'Disallow: /api/recipe-of-the-week',
        'Disallow: /api/ping',
        '',
        `Sitemap: ${base}/sitemap.xml`,
        '',
    ].join('\n');
}

export async function writeSitemapFiles({ outDir, recipesPath, env = {} }) {
    const raw = await readFile(recipesPath, 'utf8');
    const recipes = JSON.parse(raw);
    if (!Array.isArray(recipes)) {
        throw new Error(`Expected an array of recipes in ${recipesPath}`);
    }
    const origin = resolveSiteOrigin(env);
    const xml = buildSitemapXml({ origin, recipes });
    await mkdir(outDir, { recursive: true });
    await writeFile(path.join(outDir, 'sitemap.xml'), xml, 'utf8');
    await writeFile(path.join(outDir, 'robots.txt'), renderRobotsTxt(origin), 'utf8');
    return { origin, xml, recipeCount: new Set(recipes.map((recipe) => recipe?.id).filter(Boolean)).size };
}
