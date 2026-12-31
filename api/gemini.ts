import { VercelRequest, VercelResponse } from '@vercel/node';
import { GoogleGenAI } from '@google/genai';
import { getClientIp, slidingWindowAllow, GEMINI_RATE_LIMIT } from './lib/rateLimit.js';
import {
    buildLLMPromptText,
    normalizeDescription,
    buildRecipeImagePrompt,
    extractGeneratedImage,
    TEXT_MODEL,
    RECIPE_IMAGE_MODEL,
} from './lib/recipeImagePrompts.js';
import {
    fetchRecipeHtml,
    extractRecipeFromJsonLd,
    extractReadableText,
    UrlImportValidationError,
    UrlImportFetchError,
} from './lib/recipeUrlImport.js';

// Server-only. A VITE_ prefixed key would be compiled into the browser bundle.
const API_KEY = process.env.GEMINI_API_KEY;

type RecipeInput = {
    title?: string;
    category?: string;
    ingredients?: string[];
    instructions?: string[];
};

const RECIPE_EXTRACTION_INSTRUCTION =
    'Analyze this recipe and extract structured JSON data. Fields: title, category (Breakfast|Main|Dessert|Side|Appetizer|Bread|Dip/Sauce|Snack), ingredients (list), instructions (list), prepTime, cookTime, calories (number - estimated total).';

const RECIPE_EXTRACTION_SCHEMA = {
    type: 'OBJECT',
    properties: {
        title: { type: 'STRING' },
        category: { type: 'STRING' },
        ingredients: { type: 'ARRAY', items: { type: 'STRING' } },
        instructions: { type: 'ARRAY', items: { type: 'STRING' } },
        prepTime: { type: 'STRING' },
        cookTime: { type: 'STRING' },
        calories: { type: 'NUMBER' }
    }
};

const IMPORT_PHOTO_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];

// 8 MB of raw image data, measured against its base64 encoding (4/3 overhead).
const IMPORT_PHOTO_MAX_BASE64_CHARS = 11_000_000;

function getErrorMessage(err: unknown): string {
    if (err instanceof Error) return err.message;
    return String(err ?? '');
}

function isQuotaError(message: string): boolean {
    const lower = message.toLowerCase();
    return lower.includes('429') || lower.includes('quota') || lower.includes('rate limit');
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Method Not Allowed' });
    }

    if (process.env.GEMINI_RATE_LIMIT_DISABLED !== '1') {
        const ip = getClientIp(req);
        if (!slidingWindowAllow(`gemini:${ip}`, GEMINI_RATE_LIMIT.max, GEMINI_RATE_LIMIT.windowMs)) {
            return res.status(429).json({
                error: 'Too many requests. Please wait a minute and try again.',
            });
        }
    }

    try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const action = typeof body.action === 'string' ? body.action : '';

        if (action === 'importUrl') {
            const url = typeof body.url === 'string' ? body.url.trim() : '';
            if (!url) {
                return res.status(400).json({ error: 'Missing url' });
            }

            const html = await fetchRecipeHtml(url);
            const structuredRecipe = extractRecipeFromJsonLd(html);
            if (structuredRecipe) {
                return res.status(200).json({ json: JSON.stringify(structuredRecipe) });
            }

            const readableText = extractReadableText(html);
            if (!readableText) {
                return res.status(422).json({
                    error: 'Could not extract readable recipe text from that page. Try pasting the recipe text manually instead.',
                });
            }

            if (!API_KEY) {
                return res.status(500).json({ error: 'GEMINI_API_KEY not configured on server' });
            }

            const ai = new GoogleGenAI({ apiKey: API_KEY });
            const response = await ai.models.generateContent({
                model: TEXT_MODEL,
                contents: [{ role: 'user', parts: [{ text: `Recipe webpage text: ${readableText}` }] }],
                config: {
                    systemInstruction: RECIPE_EXTRACTION_INSTRUCTION,
                    responseMimeType: 'application/json',
                    responseSchema: RECIPE_EXTRACTION_SCHEMA,
                },
            });
            const result = typeof response.text === 'string' ? response.text : '{}';
            return res.status(200).json({ json: result });
        }

        if (!API_KEY) {
            return res.status(500).json({ error: 'GEMINI_API_KEY not configured on server' });
        }

        const ai = new GoogleGenAI({ apiKey: API_KEY });

        if (action === 'generateContent') {
            const text = typeof body.text === 'string' ? body.text : '';
            if (!text) return res.status(400).json({ error: 'Missing text' });
            if (text.length > 10000) {
                return res.status(400).json({ error: 'Text exceeds maximum length of 10000 characters' });
            }
            const response = await ai.models.generateContent({
                model: TEXT_MODEL,
                contents: [{ role: 'user', parts: [{ text }] }]
            });
            const result = typeof response.text === 'string' ? response.text : '';
            return res.status(200).json({ text: result });
        }

        if (action === 'generateImage') {
            const recipe = (body.recipe && typeof body.recipe === 'object')
                ? (body.recipe as RecipeInput)
                : undefined;
            if (!recipe?.title) return res.status(400).json({ error: 'Missing recipe' });
            if (typeof recipe.title !== 'string') {
                return res.status(400).json({ error: 'recipe.title must be a string' });
            }
            if (recipe.category !== undefined && typeof recipe.category !== 'string') {
                return res.status(400).json({ error: 'recipe.category must be a string' });
            }
            if (recipe.ingredients !== undefined && !Array.isArray(recipe.ingredients)) {
                return res.status(400).json({ error: 'recipe.ingredients must be an array' });
            }
            if (recipe.instructions !== undefined && !Array.isArray(recipe.instructions)) {
                return res.status(400).json({ error: 'recipe.instructions must be an array' });
            }

            const promptText = buildLLMPromptText(recipe);
            const contentResp = await ai.models.generateContent({
                model: TEXT_MODEL,
                contents: [{ role: 'user', parts: [{ text: promptText }] }]
            });
            const raw = typeof contentResp.text === 'string' ? contentResp.text : '';
            const description = normalizeDescription(raw, recipe);

            const imageResp = await ai.models.generateContent({
                model: RECIPE_IMAGE_MODEL,
                contents: [{ role: 'user', parts: [{ text: buildRecipeImagePrompt(description) }] }],
                config: {
                    responseModalities: ['TEXT', 'IMAGE'],
                    imageConfig: {
                        aspectRatio: '4:3',
                        imageSize: '1K'
                    }
                }
            });
            const generatedImage = extractGeneratedImage(imageResp);
            if (!generatedImage?.imageBase64) {
                return res.status(500).json({ error: 'Image generation failed' });
            }

            return res.status(200).json({ 
                imageBase64: generatedImage.imageBase64,
                mimeType: generatedImage.mimeType,
                imageSource: 'nano-banana'
            });
        }

        if (action === 'magicImport') {
            const rawText = typeof body.rawText === 'string' ? body.rawText : '';
            if (!rawText) return res.status(400).json({ error: 'Missing rawText' });
            if (rawText.length > 50000) {
                return res.status(400).json({ error: 'rawText exceeds maximum length of 50000 characters' });
            }
            const response = await ai.models.generateContent({
                model: TEXT_MODEL,
                contents: [{ role: 'user', parts: [{ text: `Recipe text: ${rawText}` }] }],
                config: {
                    systemInstruction: RECIPE_EXTRACTION_INSTRUCTION,
                    responseMimeType: 'application/json',
                    responseSchema: RECIPE_EXTRACTION_SCHEMA
                }
            });
            const result = typeof response.text === 'string' ? response.text : '{}';
            return res.status(200).json({ json: result });
        }

        if (action === 'importPhoto') {
            const imageBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64 : '';
            const mimeType = typeof body.mimeType === 'string' ? body.mimeType : '';
            if (!imageBase64) return res.status(400).json({ error: 'Missing imageBase64' });
            if (!IMPORT_PHOTO_MIME_TYPES.includes(mimeType)) {
                return res.status(400).json({ error: 'Unsupported image type. Use a JPEG, PNG, WebP, or HEIC photo.' });
            }
            if (imageBase64.length > IMPORT_PHOTO_MAX_BASE64_CHARS) {
                return res.status(400).json({ error: 'Photo exceeds the 8 MB limit' });
            }
            const response = await ai.models.generateContent({
                model: TEXT_MODEL,
                contents: [{
                    role: 'user',
                    parts: [
                        { inlineData: { data: imageBase64, mimeType } },
                        { text: 'Transcribe the recipe shown in this photo (it may be a handwritten card, a cookbook page, or a printout). Preserve the original wording of ingredients and steps.' }
                    ]
                }],
                config: {
                    systemInstruction: RECIPE_EXTRACTION_INSTRUCTION,
                    responseMimeType: 'application/json',
                    responseSchema: RECIPE_EXTRACTION_SCHEMA
                }
            });
            const result = typeof response.text === 'string' ? response.text : '{}';
            return res.status(200).json({ json: result });
        }

        return res.status(400).json({ error: `Unknown action: ${action}` });
    } catch (err: unknown) {
        if (err instanceof UrlImportValidationError) {
            return res.status(err.statusCode).json({ error: err.message });
        }
        if (err instanceof UrlImportFetchError) {
            return res.status(err.statusCode).json({ error: err.message });
        }
        console.error('Gemini API error:', err);
        const message = getErrorMessage(err);
        if (isQuotaError(message)) {
            return res.status(429).json({
                error: 'AI quota exceeded for Gemini. Please try again later or upgrade the Gemini API plan.'
            });
        }
        return res.status(500).json({ error: 'Gemini API error' });
    }
}

