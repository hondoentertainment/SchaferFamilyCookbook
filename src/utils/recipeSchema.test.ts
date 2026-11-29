import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import recipesJson from '../data/recipes.json' with { type: 'json' };
import type { Recipe } from '../types';
import { buildRecipeSchema, buildWebsiteSchema, durationToIso8601, validateRecipeJsonLd } from './recipeSchema';
import { injectWebsiteJsonLd, renderRecipeIndex, renderRecipePage } from './recipeDocument';

const recipes = recipesJson as Recipe[];
const apple = recipes.find((recipe) => recipe.id === '749d8765');

describe('Recipe JSON-LD', () => {
    it('publishes Google recipe fields and omits unknown times', () => {
        expect(apple).toBeTruthy();
        const schema = buildRecipeSchema(apple!);
        const report = validateRecipeJsonLd(schema);
        expect(report.errors).toEqual([]);
        expect(report.valid).toBe(true);
        expect(schema.name).toBe('Festive Apple Dip');
        expect((schema.author as { name: string }).name).toBe('Megan');
        expect((schema.contributor as { name: string }).name).toBe('Megan');
        expect(schema.recipeCategory).toBe('Dip/Sauce');
        expect(schema.image).toBe(
            'https://schafer-family-cookbook.vercel.app/recipe-images/749d8765.webp'
        );
        expect(schema.prepTime).toBeUndefined();
        expect(schema.cookTime).toBe('PT10M');
        expect(schema.totalTime).toBe('PT10M');
        const steps = schema.recipeInstructions as Array<{ '@type': string; text: string }>;
        expect(steps[0]?.['@type']).toBe('HowToStep');
        expect(steps[0]?.text).toBe(apple!.instructions[0]);
    });

    it('does not invent a duration when the label cannot be parsed', () => {
        expect(durationToIso8601('soon')).toBeNull();
        expect(durationToIso8601('1 hr 15 min')).toBe('PT75M');
        expect(durationToIso8601('1.5 hr')).toBe('PT90M');
        const schema = buildRecipeSchema({
            ...apple!,
            prepTime: 'soon',
            cookTime: '',
        });
        expect(schema.prepTime).toBeUndefined();
        expect(schema.cookTime).toBeUndefined();
        expect(schema.totalTime).toBeUndefined();
    });

    it('fails validation when the image is not crawlable', () => {
        const report = validateRecipeJsonLd({
            '@context': 'https://schema.org',
            '@type': 'Recipe',
            name: 'Bare',
            image: '/relative.webp',
            author: { '@type': 'Person', name: 'Ada' },
            recipeCategory: 'Snack',
            recipeIngredient: ['oats'],
            recipeInstructions: [{ '@type': 'HowToStep', text: 'Mix' }],
        });
        expect(report.valid).toBe(false);
        expect(report.errors.some((error) => error.includes('image'))).toBe(true);
    });
});

describe('home page WebSite JSON-LD', () => {
    it('includes Organization and a SearchAction aimed at the public API', () => {
        const schema = buildWebsiteSchema();
        const graph = schema['@graph'] as Array<Record<string, unknown>>;
        expect(graph.map((node) => node['@type'])).toEqual(['Organization', 'WebSite']);
        const site = graph[1] as {
            potentialAction: { '@type': string; target: { urlTemplate: string }; 'query-input': string };
        };
        expect(site.potentialAction['@type']).toBe('SearchAction');
        expect(site.potentialAction.target.urlTemplate).toBe(
            'https://schafer-family-cookbook.vercel.app/api/recipes?q={search_term_string}'
        );
        expect(site.potentialAction['query-input']).toBe('required name=search_term_string');
    });

    it('is present in the HTML crawlers download', () => {
        const html = readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');
        const match = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
        expect(match?.[1]).toBeTruthy();
        expect(JSON.parse(match![1] as string)).toEqual(buildWebsiteSchema());
        expect(html).toContain('href="/llms.txt"');
        expect(injectWebsiteJsonLd(html)).toBe(html);
        const bare = injectWebsiteJsonLd('<html><head></head><body></body></html>');
        expect(bare).toContain('SearchAction');
        expect(bare.match(/application\/ld\+json/g)?.length).toBe(1);
    });
});

describe('prerendered recipe HTML', () => {
    it('embeds valid Recipe JSON-LD and meaningful links', () => {
        const html = renderRecipePage(apple!);
        expect(html).toContain('type="application/ld+json"');
        const match = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
        const schema = JSON.parse(match![1] as string) as Record<string, unknown>;
        expect(validateRecipeJsonLd(schema).valid).toBe(true);
        expect(html).toContain('Cook 10 min');
        expect(html).toContain('Serves 8');
        expect(html).not.toContain('Serves Serves');
        expect(html).toContain('Open Festive Apple Dip in the cookbook');
        expect(html).toContain('Get Festive Apple Dip as JSON');
        const index = renderRecipeIndex(recipes.slice(0, 2));
        expect(index).toContain('ItemList');
        expect(index).toContain(recipes[0]?.title);
    });

    it('escapes HTML in recipe text', () => {
        const html = renderRecipePage({
            ...apple!,
            title: 'Tom & <Jerry>',
            notes: `Don't <script>`,
        });
        expect(html).toContain('Tom &amp; &lt;Jerry&gt;');
        expect(html).not.toContain("Don't <script>");
    });
});
