import rawCatalog from '../recipes.public.generated.js';
import { PUBLIC_CATEGORIES, type PublicCategory } from './publicSite.js';

/** Fields copied from the seeded cookbook that signed-out visitors can already read. */
export type PublicRecipe = {
    id: string;
    title: string;
    contributor: string;
    category: string;
    ingredients: string[];
    instructions: string[];
    notes?: string;
    image?: string;
    stepImages?: string[];
    prepTime?: string;
    cookTime?: string;
    servings?: string | number;
    tags?: string[];
    collections?: string[];
    occasions?: string[];
    season?: string;
    featured?: boolean;
    calories?: number;
};

export type PublicRecipeSummary = {
    id: string;
    title: string;
    contributor: string;
    category: string;
    image?: string;
    prepTime?: string;
    cookTime?: string;
    servings?: string | number;
    featured?: boolean;
    url: string;
    html: string;
};

export type PublicRecipeDetail = PublicRecipe & {
    image?: string;
    stepImages?: string[];
    url: string;
    html: string;
    app: string;
};

export class PublicQueryError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'PublicQueryError';
    }
}

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const PHONE_RE = /\b(?:\+?1[-.\s]?)?(?:\(\d{3}\)|\d{3})[-.\s]\d{3}[-.\s]\d{4}\b/g;

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;
const MAX_OFFSET = 10_000;
const MAX_QUERY = 200;

let cached: PublicRecipe[] | null = null;

export function resetPublicCatalogForTests(): void {
    cached = null;
}

/** Redact contact details if they ever land in a recipe string. Quantities like "1-2 cups" are left alone. */
export function redactPublicText(value: string): string {
    return value.replace(EMAIL_RE, '[redacted]').replace(PHONE_RE, '[redacted]');
}

function cleanString(value: unknown): string | undefined {
    if (typeof value !== 'string') return undefined;
    const trimmed = redactPublicText(value).trim();
    return trimmed.length > 0 ? trimmed : undefined;
}

function cleanStringList(value: unknown): string[] | undefined {
    if (!Array.isArray(value)) return undefined;
    const items = value
        .filter((item): item is string => typeof item === 'string')
        .map((item) => redactPublicText(item).trim())
        .filter((item) => item.length > 0);
    return items.length > 0 ? items : undefined;
}

function safeImagePath(value: string | undefined): string | undefined {
    if (!value) return undefined;
    if (value.startsWith('data:')) return undefined;
    if (value.startsWith('/') || value.startsWith('https://') || value.startsWith('http://')) {
        return value;
    }
    return undefined;
}

function contributorName(value: string | undefined): string {
    if (!value) return 'Family';
    if (value.includes('[redacted]') || value.includes('@')) return 'Family';
    return value;
}

export function sanitizePublicRecipe(input: unknown): PublicRecipe | null {
    if (!input || typeof input !== 'object') return null;
    const record = input as Record<string, unknown>;
    const id = cleanString(record.id);
    const title = cleanString(record.title);
    const category = cleanString(record.category);
    const ingredients = cleanStringList(record.ingredients);
    const instructions = cleanStringList(record.instructions);
    if (!id || !/^[A-Za-z0-9_-]{1,64}$/.test(id) || !title || !category || !ingredients || !instructions) {
        return null;
    }
    const recipe: PublicRecipe = {
        id,
        title,
        contributor: contributorName(cleanString(record.contributor)),
        category,
        ingredients,
        instructions,
    };
    const notes = cleanString(record.notes);
    const image = safeImagePath(cleanString(record.image));
    const stepImages = cleanStringList(record.stepImages)
        ?.map((item) => safeImagePath(item))
        .filter((item): item is string => !!item);
    const prepTime = cleanString(record.prepTime);
    const cookTime = cleanString(record.cookTime);
    const tags = cleanStringList(record.tags);
    const collections = cleanStringList(record.collections);
    const occasions = cleanStringList(record.occasions);
    const season = cleanString(record.season);
    if (notes) recipe.notes = notes;
    if (image) recipe.image = image;
    if (stepImages && stepImages.length > 0) recipe.stepImages = stepImages;
    if (prepTime) recipe.prepTime = prepTime;
    if (cookTime) recipe.cookTime = cookTime;
    if (typeof record.servings === 'number' && Number.isFinite(record.servings) && record.servings > 0) {
        recipe.servings = record.servings;
    } else {
        const servings = cleanString(record.servings);
        if (servings) recipe.servings = servings;
    }
    if (tags) recipe.tags = tags;
    if (collections) recipe.collections = collections;
    if (occasions) recipe.occasions = occasions;
    if (season) recipe.season = season;
    if (record.featured === true) recipe.featured = true;
    if (typeof record.calories === 'number' && Number.isFinite(record.calories) && record.calories > 0) {
        recipe.calories = record.calories;
    }
    return recipe;
}

export function loadPublicRecipes(): PublicRecipe[] {
    if (cached) return cached;
    if (!Array.isArray(rawCatalog)) {
        throw new Error('Public recipe catalog is not an array');
    }
    cached = rawCatalog
        .map((entry) => sanitizePublicRecipe(entry))
        .filter((entry): entry is PublicRecipe => entry !== null);
    if (cached.length === 0) {
        throw new Error('Public recipe catalog is empty');
    }
    return cached;
}

export function absoluteAssetUrl(origin: string, path: string | undefined): string | undefined {
    if (!path) return undefined;
    if (path.startsWith('https://') || path.startsWith('http://')) return path;
    if (path.startsWith('/')) return `${origin}${path}`;
    return undefined;
}

function normalize(value: string): string {
    return value
        .toLowerCase()
        .normalize('NFKD')
        .replace(/[’‘]/g, "'")
        .replace(/\s+/g, ' ')
        .trim();
}

function searchScore(recipe: PublicRecipe, query: string): number {
    const q = normalize(query);
    const title = normalize(recipe.title);
    if (title === q) return 0;
    if (title.includes(q)) return 1;
    if (normalize(recipe.contributor).includes(q)) return 2;
    if (normalize(recipe.category).includes(q)) return 3;
    return 4;
}

function matchesQuery(recipe: PublicRecipe, query: string): boolean {
    const q = normalize(query);
    if (!q) return true;
    const haystack = [
        recipe.title,
        recipe.contributor,
        recipe.category,
        recipe.notes ?? '',
        recipe.season ?? '',
        ...(recipe.ingredients ?? []),
        ...(recipe.instructions ?? []),
        ...(recipe.tags ?? []),
        ...(recipe.collections ?? []),
        ...(recipe.occasions ?? []),
    ]
        .map(normalize)
        .join('\n');
    return haystack.includes(q);
}

export type RecipeListParams = {
    q?: string;
    category?: string;
    limit: number;
    offset: number;
};

export function parseRecipeListQuery(query: {
    q?: string | string[];
    category?: string | string[];
    limit?: string | string[];
    offset?: string | string[];
}): RecipeListParams {
    const qRaw = Array.isArray(query.q) ? query.q[0] : query.q;
    const categoryRaw = Array.isArray(query.category) ? query.category[0] : query.category;
    const limitRaw = Array.isArray(query.limit) ? query.limit[0] : query.limit;
    const offsetRaw = Array.isArray(query.offset) ? query.offset[0] : query.offset;

    let q: string | undefined;
    if (typeof qRaw === 'string' && qRaw.trim()) {
        q = qRaw.trim();
        if (q.length > MAX_QUERY) {
            throw new PublicQueryError(`Query q must be ${MAX_QUERY} characters or fewer.`);
        }
    }

    let category: string | undefined;
    if (typeof categoryRaw === 'string' && categoryRaw.trim()) {
        const match = PUBLIC_CATEGORIES.find(
            (item) => item.toLowerCase() === categoryRaw.trim().toLowerCase()
        );
        if (!match) {
            throw new PublicQueryError(
                `Unknown category. Use one of: ${PUBLIC_CATEGORIES.join(', ')}.`
            );
        }
        category = match;
    }

    const limit = parseBoundedInt(limitRaw, DEFAULT_LIMIT, 1, MAX_LIMIT, 'limit');
    const offset = parseBoundedInt(offsetRaw, 0, 0, MAX_OFFSET, 'offset');
    return { q, category, limit, offset };
}

function parseBoundedInt(
    raw: string | undefined,
    fallback: number,
    min: number,
    max: number,
    name: string
): number {
    if (raw === undefined || raw === '') return fallback;
    if (!/^\d+$/.test(raw)) {
        throw new PublicQueryError(`${name} must be a whole number.`);
    }
    const value = Number(raw);
    if (value < min || value > max) {
        throw new PublicQueryError(`${name} must be between ${min} and ${max}.`);
    }
    return value;
}

export function listPublicRecipes(params: RecipeListParams, origin: string): {
    total: number;
    limit: number;
    offset: number;
    hasMore: boolean;
    recipes: PublicRecipeSummary[];
} {
    const filtered = loadPublicRecipes().filter((recipe) => {
        if (params.category && recipe.category !== params.category) return false;
        if (params.q && !matchesQuery(recipe, params.q)) return false;
        return true;
    });
    const ranked = params.q
        ? [...filtered].sort((a, b) => {
              const score = searchScore(a, params.q!) - searchScore(b, params.q!);
              if (score !== 0) return score;
              return a.title.localeCompare(b.title);
          })
        : [...filtered].sort((a, b) => a.title.localeCompare(b.title));

    const page = ranked.slice(params.offset, params.offset + params.limit);
    return {
        total: ranked.length,
        limit: params.limit,
        offset: params.offset,
        hasMore: params.offset + params.limit < ranked.length,
        recipes: page.map((recipe) => toSummary(recipe, origin)),
    };
}

export function getPublicRecipe(id: string, origin: string): PublicRecipeDetail | null {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) return null;
    const recipe = loadPublicRecipes().find((item) => item.id === id);
    if (!recipe) return null;
    return toDetail(recipe, origin);
}

export function recipeHtmlPath(id: string): string {
    return `/recipe/${encodeURIComponent(id)}`;
}

export function recipeApiPath(id: string): string {
    return `/api/recipes/${encodeURIComponent(id)}`;
}

function toSummary(recipe: PublicRecipe, origin: string): PublicRecipeSummary {
    const summary: PublicRecipeSummary = {
        id: recipe.id,
        title: recipe.title,
        contributor: recipe.contributor,
        category: recipe.category,
        url: `${origin}${recipeApiPath(recipe.id)}`,
        html: `${origin}${recipeHtmlPath(recipe.id)}`,
    };
    const image = absoluteAssetUrl(origin, recipe.image);
    if (image) summary.image = image;
    if (recipe.prepTime) summary.prepTime = recipe.prepTime;
    if (recipe.cookTime) summary.cookTime = recipe.cookTime;
    if (recipe.servings !== undefined) summary.servings = recipe.servings;
    if (recipe.featured) summary.featured = true;
    return summary;
}

function toDetail(recipe: PublicRecipe, origin: string): PublicRecipeDetail {
    const detail: PublicRecipeDetail = {
        ...recipe,
        url: `${origin}${recipeApiPath(recipe.id)}`,
        html: `${origin}${recipeHtmlPath(recipe.id)}`,
        app: `${origin}/#recipe/${encodeURIComponent(recipe.id)}`,
    };
    const image = absoluteAssetUrl(origin, recipe.image);
    if (image) detail.image = image;
    else delete detail.image;
    if (recipe.stepImages) {
        const steps = recipe.stepImages
            .map((item) => absoluteAssetUrl(origin, item))
            .filter((item): item is string => !!item);
        if (steps.length > 0) detail.stepImages = steps;
        else delete detail.stepImages;
    }
    return detail;
}

export function isPublicCategory(value: string): value is PublicCategory {
    return (PUBLIC_CATEGORIES as readonly string[]).includes(value);
}
