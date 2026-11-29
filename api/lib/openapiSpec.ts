import { PUBLIC_CATEGORIES, PUBLIC_SITE_DESCRIPTION, PUBLIC_SITE_NAME } from './publicSite.js';

export function buildOpenApiSpec(origin: string): Record<string, unknown> {
    const categoryEnum = [...PUBLIC_CATEGORIES];
    return {
        openapi: '3.1.0',
        info: {
            title: `${PUBLIC_SITE_NAME} public API`,
            version: '1.0.0',
            summary: 'Read-only JSON for recipes already visible to signed-out visitors.',
            description:
                `${PUBLIC_SITE_DESCRIPTION} This API serves the seeded public cookbook only. ` +
                'It does not expose accounts, private notes, grocery lists, meal plans, ratings, ' +
                'phone numbers, emails, or unapproved uploads. No authentication.',
        },
        servers: [{ url: origin }],
        tags: [{ name: 'recipes', description: 'Public recipe catalog' }],
        paths: {
            '/api/recipes': {
                get: {
                    operationId: 'listRecipes',
                    tags: ['recipes'],
                    summary: 'List public recipes',
                    parameters: [
                        {
                            name: 'q',
                            in: 'query',
                            required: false,
                            description:
                                'Case-insensitive search across title, contributor, category, ingredients, instructions, notes, and tags.',
                            schema: { type: 'string', maxLength: 200 },
                        },
                        {
                            name: 'category',
                            in: 'query',
                            required: false,
                            schema: { type: 'string', enum: categoryEnum },
                        },
                        {
                            name: 'limit',
                            in: 'query',
                            required: false,
                            schema: { type: 'integer', minimum: 1, maximum: 50, default: 20 },
                        },
                        {
                            name: 'offset',
                            in: 'query',
                            required: false,
                            schema: { type: 'integer', minimum: 0, maximum: 10000, default: 0 },
                        },
                    ],
                    responses: {
                        '200': {
                            description: 'A page of public recipe summaries.',
                            headers: cacheHeaders(),
                            content: {
                                'application/json': {
                                    schema: { $ref: '#/components/schemas/RecipeList' },
                                },
                            },
                        },
                        '304': { description: 'Not modified (If-None-Match).' },
                        '400': { $ref: '#/components/responses/BadRequest' },
                        '405': { $ref: '#/components/responses/MethodNotAllowed' },
                        '429': { $ref: '#/components/responses/TooManyRequests' },
                    },
                },
            },
            '/api/recipes/{id}': {
                get: {
                    operationId: 'getRecipe',
                    tags: ['recipes'],
                    summary: 'Get one public recipe',
                    parameters: [
                        {
                            name: 'id',
                            in: 'path',
                            required: true,
                            schema: { type: 'string', pattern: '^[A-Za-z0-9_-]{1,64}$' },
                            example: '749d8765',
                        },
                    ],
                    responses: {
                        '200': {
                            description: 'The public recipe.',
                            headers: cacheHeaders(),
                            content: {
                                'application/json': {
                                    schema: { $ref: '#/components/schemas/RecipeDetail' },
                                },
                            },
                        },
                        '304': { description: 'Not modified (If-None-Match).' },
                        '400': { $ref: '#/components/responses/BadRequest' },
                        '404': {
                            description: 'No public recipe with that id.',
                            content: {
                                'application/json': {
                                    schema: { $ref: '#/components/schemas/Error' },
                                },
                            },
                        },
                        '405': { $ref: '#/components/responses/MethodNotAllowed' },
                        '429': { $ref: '#/components/responses/TooManyRequests' },
                    },
                },
            },
        },
        components: {
            schemas: {
                RecipeSummary: {
                    type: 'object',
                    required: ['id', 'title', 'contributor', 'category', 'url', 'html'],
                    properties: {
                        id: { type: 'string' },
                        title: { type: 'string' },
                        contributor: { type: 'string', description: 'Display name, never an email or phone number.' },
                        category: { type: 'string', enum: categoryEnum },
                        image: { type: 'string', format: 'uri' },
                        prepTime: { type: 'string', description: 'Present only when the cookbook recorded a prep time.' },
                        cookTime: { type: 'string', description: 'Present only when the cookbook recorded a cook time.' },
                        servings: { anyOf: [{ type: 'string' }, { type: 'number' }] },
                        featured: { type: 'boolean' },
                        url: { type: 'string', format: 'uri', description: 'JSON URL for this recipe.' },
                        html: { type: 'string', format: 'uri', description: 'Static HTML page with Recipe JSON-LD.' },
                    },
                },
                RecipeList: {
                    type: 'object',
                    required: ['total', 'limit', 'offset', 'hasMore', 'recipes'],
                    properties: {
                        total: { type: 'integer' },
                        limit: { type: 'integer' },
                        offset: { type: 'integer' },
                        hasMore: { type: 'boolean' },
                        next: { type: 'string', format: 'uri' },
                        recipes: {
                            type: 'array',
                            items: { $ref: '#/components/schemas/RecipeSummary' },
                        },
                    },
                },
                RecipeDetail: {
                    allOf: [
                        { $ref: '#/components/schemas/RecipeSummary' },
                        {
                            type: 'object',
                            required: ['ingredients', 'instructions', 'app'],
                            properties: {
                                ingredients: { type: 'array', items: { type: 'string' } },
                                instructions: { type: 'array', items: { type: 'string' } },
                                notes: { type: 'string' },
                                tags: { type: 'array', items: { type: 'string' } },
                                collections: { type: 'array', items: { type: 'string' } },
                                occasions: { type: 'array', items: { type: 'string' } },
                                season: { type: 'string' },
                                calories: { type: 'number' },
                                stepImages: { type: 'array', items: { type: 'string', format: 'uri' } },
                                app: { type: 'string', format: 'uri', description: 'In-app hash route.' },
                            },
                        },
                    ],
                },
                Error: {
                    type: 'object',
                    required: ['error'],
                    properties: {
                        error: { type: 'string' },
                    },
                },
            },
            responses: {
                BadRequest: {
                    description: 'The query string is invalid.',
                    content: {
                        'application/json': { schema: { $ref: '#/components/schemas/Error' } },
                    },
                },
                MethodNotAllowed: {
                    description: 'Only GET, HEAD, and OPTIONS are supported.',
                },
                TooManyRequests: {
                    description: 'Per-instance rate limit. Retry after the Retry-After header.',
                    headers: {
                        'Retry-After': { schema: { type: 'integer' } },
                    },
                },
            },
        },
    };
}

function cacheHeaders(): Record<string, unknown> {
    return {
        ETag: { schema: { type: 'string' } },
        'Cache-Control': { schema: { type: 'string' } },
        'X-RateLimit-Limit': { schema: { type: 'integer' } },
        'X-RateLimit-Remaining': { schema: { type: 'integer' } },
    };
}
