import { describe, expect, it } from 'vitest';
import { siteConfig } from '../../src/config/site';
import {
    getPublicRecipe,
    listPublicRecipes,
    loadPublicRecipes,
    parseRecipeListQuery,
    PublicQueryError,
    redactPublicText,
    resetPublicCatalogForTests,
    sanitizePublicRecipe,
} from './publicCatalog';
import { PUBLIC_SITE_DESCRIPTION, PUBLIC_SITE_LOGO_PATH, PUBLIC_SITE_NAME, PUBLIC_SITE_ORIGIN } from './publicSite';
import { slidingWindowTake, resetSlidingBucketsForTests } from './rateLimit';

describe('public site constants', () => {
    it('matches the public fields of site config', () => {
        expect(PUBLIC_SITE_NAME).toBe(siteConfig.siteName);
        expect(PUBLIC_SITE_DESCRIPTION).toBe(siteConfig.description);
        expect(PUBLIC_SITE_ORIGIN).toBe(siteConfig.baseUrl);
        expect(PUBLIC_SITE_LOGO_PATH).toBe(siteConfig.logoUrl);
    });
});

describe('public recipe catalog', () => {
    it('loads the seeded cookbook without contact details or image-workflow fields', () => {
        resetPublicCatalogForTests();
        const recipes = loadPublicRecipes();
        expect(recipes.length).toBeGreaterThan(50);
        const blob = JSON.stringify(recipes);
        expect(blob).not.toMatch(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
        expect(blob).not.toContain('generatedImagePrompt');
        expect(blob).not.toContain('imageApprovedBy');
        expect(blob).not.toContain('actualImageUploadedBy');
        const apple = recipes.find((recipe) => recipe.id === '749d8765');
        expect(apple?.title).toBe('Festive Apple Dip');
        expect(apple?.ingredients.length).toBeGreaterThan(0);
        expect(apple?.prepTime).toBeUndefined();
        expect(apple?.cookTime).toBe('10 min');
    });

    it('redacts emails and phone numbers and leaves quantities alone', () => {
        expect(redactPublicText('Write ada@example.com or 555-123-4567')).toBe(
            'Write [redacted] or [redacted]'
        );
        expect(redactPublicText('Use 1-2 cups of sugar')).toBe('Use 1-2 cups of sugar');
    });

    it('drops private fields and replaces an email contributor', () => {
        const recipe = sanitizePublicRecipe({
            id: 'abc12345',
            title: 'Secret <Dip>',
            contributor: 'ada@example.com',
            category: 'Snack',
            ingredients: ['chips'],
            instructions: ['serve'],
            notes: 'Call 555-111-2222',
            image: 'data:image/png;base64,abc',
            generatedImagePrompt: 'do not publish',
            imageApprovedBy: 'pat@example.com',
        });
        expect(recipe?.contributor).toBe('Family');
        expect(recipe?.notes).toBe('Call [redacted]');
        expect(recipe?.image).toBeUndefined();
        expect(recipe && 'generatedImagePrompt' in recipe).toBe(false);
    });

    it('rejects an unsafe id', () => {
        expect(
            sanitizePublicRecipe({
                id: '../etc/passwd',
                title: 'Nope',
                contributor: 'Ada',
                category: 'Snack',
                ingredients: ['x'],
                instructions: ['y'],
            })
        ).toBeNull();
    });

    it('searches, filters, and paginates', () => {
        const origin = 'https://cookbook.test';
        const page = listPublicRecipes(
            parseRecipeListQuery({ q: 'apple', category: 'dip/sauce', limit: '1', offset: '0' }),
            origin
        );
        expect(page.total).toBeGreaterThan(0);
        expect(page.recipes).toHaveLength(1);
        expect(page.recipes[0]?.title.toLowerCase()).toContain('apple');
        expect(page.recipes[0]?.url).toBe(`${origin}/api/recipes/${page.recipes[0]?.id}`);
        expect(page.recipes[0]?.image).toMatch(/^https:\/\/cookbook\.test\/recipe-images\//);
        expect(page.hasMore).toBe(page.total > 1);

        const detail = getPublicRecipe('749d8765', origin);
        expect(detail?.ingredients.length).toBeGreaterThan(0);
        expect(detail?.html).toBe(`${origin}/recipe/749d8765`);
        expect(detail?.app).toBe(`${origin}/#recipe/749d8765`);
        expect(getPublicRecipe('missing00', origin)).toBeNull();
        expect(getPublicRecipe('../nope', origin)).toBeNull();
    });

    it('rejects unknown categories and out-of-range pages', () => {
        expect(() => parseRecipeListQuery({ category: 'Soup' })).toThrow(PublicQueryError);
        expect(() => parseRecipeListQuery({ limit: '0' })).toThrow(/limit/);
        expect(() => parseRecipeListQuery({ q: 'x'.repeat(201) })).toThrow(/200/);
        expect(() => parseRecipeListQuery({ offset: '-1' })).toThrow(/offset/);
    });
});

describe('slidingWindowTake', () => {
    it('reports remaining requests', () => {
        resetSlidingBucketsForTests();
        const first = slidingWindowTake('remaining', 2, 1000);
        expect(first).toEqual({ allowed: true, remaining: 1, limit: 2 });
        expect(slidingWindowTake('remaining', 2, 1000).remaining).toBe(0);
        expect(slidingWindowTake('remaining', 2, 1000)).toEqual({ allowed: false, remaining: 0, limit: 2 });
    });
});
