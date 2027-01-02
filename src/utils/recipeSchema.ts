import { Recipe } from '../types';
import { siteConfig } from '../config/site';

/**
 * Build Schema.org Recipe structured data for SEO and rich results.
 * https://schema.org/Recipe
 */
export function buildRecipeSchema(
  recipe: Recipe,
  origin = siteConfig.baseUrl
): Record<string, unknown> {
  const base = origin.replace(/\/$/, '');
  const imageUrl = absoluteImage(recipe.image, base);
  const author = {
    '@type': 'Person',
    name: recipe.contributor,
  };

  const schema: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Recipe',
    '@id': `${base}/recipe/${encodeURIComponent(recipe.id)}#recipe`,
    name: recipe.title,
    url: `${base}/recipe/${encodeURIComponent(recipe.id)}`,
    description: recipe.notes || `${recipe.title} from ${recipe.contributor}`,
    author,
    contributor: author,
    recipeCategory: recipe.category,
  };

  if (imageUrl) {
    schema.image = imageUrl;
  }

  if (recipe.ingredients?.length) {
    schema.recipeIngredient = recipe.ingredients;
  }

  if (recipe.instructions?.length) {
    schema.recipeInstructions = recipe.instructions.map((text, i) => ({
      '@type': 'HowToStep',
      position: i + 1,
      text,
    }));
  }

  const prep = recipe.prepTime ? durationToIso8601(recipe.prepTime) : null;
  const cook = recipe.cookTime ? durationToIso8601(recipe.cookTime) : null;
  if (prep) schema.prepTime = prep;
  if (cook) schema.cookTime = cook;
  const totalMinutes = (prep ? isoMinutes(prep) : 0) + (cook ? isoMinutes(cook) : 0);
  if (totalMinutes > 0) schema.totalTime = `PT${totalMinutes}M`;
  if (recipe.calories) {
    schema.nutrition = {
      '@type': 'NutritionInformation',
      calories: `${recipe.calories} calories`,
    };
  }
  if (recipe.servings !== undefined && recipe.servings !== null) {
    schema.recipeYield =
      typeof recipe.servings === 'number' ? `${recipe.servings} servings` : String(recipe.servings);
  }

  if (recipe.tags?.length) {
    schema.keywords = recipe.tags.join(', ');
  }

  return schema;
}

function absoluteImage(image: string | undefined, origin: string): string | undefined {
  if (!image || image.startsWith('data:')) return undefined;
  if (image.startsWith('https://') || image.startsWith('http://')) return image;
  if (image.startsWith('/')) return `${origin}${image}`;
  return undefined;
}

/** Parse "30 min", "1 hr", "1.5 hr", "1 hr 15 min", "45 minutes" into an ISO 8601 duration, or null when unknown. */
export function durationToIso8601(input: string): string | null {
  const minutes = durationMinutes(input);
  return minutes ? `PT${minutes}M` : null;
}

function durationMinutes(input: string): number | null {
  const s = input.toLowerCase().replace(/\s/g, '');
  // Decimal-aware so "1.5hr" reads as 90 minutes, not a stray "5h" match.
  const hourMatch = s.match(/(\d+(?:\.\d+)?)h(?:ou?rs?|rs?)?/);
  const minMatch = s.match(/(\d+)m(?:in(?:utes?)?s?)?/);
  let totalMins = 0;
  if (hourMatch) totalMins += Math.round(parseFloat(hourMatch[1]) * 60);
  if (minMatch) totalMins += parseInt(minMatch[1], 10);
  if (!hourMatch && !minMatch) {
    const digits = input.replace(/\D/g, '');
    if (!digits) return null;
    const num = parseInt(digits, 10);
    if (!Number.isNaN(num) && num > 0) totalMins = num;
  }
  return totalMins > 0 ? totalMins : null;
}

function isoMinutes(duration: string): number {
  const match = /^PT(\d+)M$/.exec(duration);
  return match ? parseInt(match[1], 10) : 0;
}

export type RecipeJsonLdReport = {
  valid: boolean;
  errors: string[];
  warnings: string[];
};

const ISO_DURATION = /^PT(?:\d+H)?(?:\d+M)?(?:\d+S)?$/;

/**
 * Checks a Recipe JSON-LD object the way Google's recipe rich result requires
 * a name and crawlable image, and the way this cookbook publishes author,
 * ingredients, HowToStep instructions, and category. Times must be ISO 8601
 * when present; missing times are not errors.
 */
export function validateRecipeJsonLd(schema: Record<string, unknown>): RecipeJsonLdReport {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (schema['@context'] !== 'https://schema.org')
    errors.push('@context must be https://schema.org');
  if (schema['@type'] !== 'Recipe') errors.push('@type must be Recipe');
  if (typeof schema.name !== 'string' || schema.name.trim() === '') errors.push('name is required');

  const images = Array.isArray(schema.image) ? schema.image : schema.image ? [schema.image] : [];
  if (images.length === 0) {
    errors.push('image is required and must be an absolute http(s) URL');
  } else {
    for (const image of images) {
      if (typeof image !== 'string' || !/^https?:\/\//.test(image)) {
        errors.push('image must be an absolute http(s) URL');
        break;
      }
    }
  }

  const authorName = personName(schema.author) || personName(schema.contributor);
  if (!authorName) errors.push('author or contributor must name a person');

  if (typeof schema.recipeCategory !== 'string' || schema.recipeCategory.trim() === '') {
    errors.push('recipeCategory is required');
  }

  if (!Array.isArray(schema.recipeIngredient) || schema.recipeIngredient.length === 0) {
    errors.push('recipeIngredient must be a non-empty array of strings');
  } else if (schema.recipeIngredient.some(item => typeof item !== 'string' || item.trim() === '')) {
    errors.push('recipeIngredient entries must be non-empty strings');
  }

  if (!Array.isArray(schema.recipeInstructions) || schema.recipeInstructions.length === 0) {
    errors.push('recipeInstructions must be a non-empty array of HowToStep');
  } else {
    for (const step of schema.recipeInstructions) {
      if (!step || typeof step !== 'object') {
        errors.push('recipeInstructions entries must be HowToStep objects');
        break;
      }
      const record = step as Record<string, unknown>;
      if (
        record['@type'] !== 'HowToStep' ||
        typeof record.text !== 'string' ||
        record.text.trim() === ''
      ) {
        errors.push('each recipeInstructions entry must be a HowToStep with text');
        break;
      }
    }
  }

  for (const key of ['prepTime', 'cookTime', 'totalTime'] as const) {
    const value = schema[key];
    if (value === undefined) continue;
    if (typeof value !== 'string' || !ISO_DURATION.test(value) || value === 'PT') {
      errors.push(`${key} must be an ISO 8601 duration when present`);
    }
  }

  if (typeof schema.description !== 'string' || schema.description.trim() === '') {
    warnings.push('description is recommended');
  }

  return { valid: errors.length === 0, errors, warnings };
}

function personName(value: unknown): string | undefined {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (
    value &&
    typeof value === 'object' &&
    typeof (value as { name?: unknown }).name === 'string'
  ) {
    const name = (value as { name: string }).name.trim();
    return name || undefined;
  }
  return undefined;
}

/** WebSite + Organization graph for the home page, including a recipe search action. */
export function buildWebsiteSchema(origin = siteConfig.baseUrl): Record<string, unknown> {
  const base = origin.replace(/\/$/, '');
  const orgId = `${base}/#organization`;
  const logo = siteConfig.logoUrl.startsWith('http')
    ? siteConfig.logoUrl
    : `${base}${siteConfig.logoUrl}`;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': orgId,
        name: siteConfig.siteName,
        url: `${base}/`,
        logo,
        description: siteConfig.description,
      },
      {
        '@type': 'WebSite',
        '@id': `${base}/#website`,
        name: siteConfig.siteName,
        url: `${base}/`,
        description: siteConfig.description,
        publisher: { '@id': orgId },
        potentialAction: {
          '@type': 'SearchAction',
          target: {
            '@type': 'EntryPoint',
            urlTemplate: `${base}/api/recipes?q={search_term_string}`,
          },
          'query-input': 'required name=search_term_string',
        },
      },
    ],
  };
}
