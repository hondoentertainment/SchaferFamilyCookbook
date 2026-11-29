import { loadPublicRecipes, recipeApiPath, recipeHtmlPath, type PublicRecipe } from './publicCatalog.js';
import { PUBLIC_CATEGORIES, PUBLIC_SITE_DESCRIPTION, PUBLIC_SITE_NAME } from './publicSite.js';

function recipeLine(recipe: PublicRecipe, origin: string): string {
    const time = [recipe.prepTime && `prep ${recipe.prepTime}`, recipe.cookTime && `cook ${recipe.cookTime}`]
        .filter(Boolean)
        .join(', ');
    const bits = [recipe.category, `by ${recipe.contributor}`, time].filter(Boolean).join(', ');
    return `- [${recipe.title}](${origin}${recipeHtmlPath(recipe.id)}): ${bits}. JSON: ${origin}${recipeApiPath(recipe.id)}`;
}

/**
 * Concise agent guide (llmstxt.org). Links use the request origin so preview
 * deployments point at themselves.
 */
export function renderLlmsTxt(origin: string): string {
    const categories = PUBLIC_CATEGORIES.join(', ');
    return `# ${PUBLIC_SITE_NAME}

> ${PUBLIC_SITE_DESCRIPTION} This file describes only the public seeded cookbook that signed-out visitors can read.

The site is a family recipe archive. Assistants can read each recipe as HTML with schema.org Recipe JSON-LD, or as JSON. Personal accounts, private notes, grocery lists, meal plans, ratings, phone numbers, emails, and unapproved gallery uploads are not in these documents or in the public API.

## Recipes

- [Public recipe index](${origin}/recipes): Every public recipe as a normal link, plus an ItemList.
- [Recipe HTML](${origin}/recipe/{id}): Static page for one recipe. The HTML includes Recipe JSON-LD (name, author, recipeIngredient, HowToStep instructions, recipeCategory, image, and prepTime or cookTime only when the cookbook recorded them).
- [List recipes](${origin}/api/recipes): JSON list. \`q\` searches title, contributor, category, ingredients, instructions, and notes. \`category\` is one of ${categories}. \`limit\` (1–50, default 20) and \`offset\` paginate. Responses send CORS for GET, cache headers, and an ETag.
- [Get one recipe](${origin}/api/recipes/{id}): Full public recipe JSON.

## Docs

- [OpenAPI 3.1](${origin}/openapi.json): The read-only HTTP API.
- [Full agent guide](${origin}/llms-full.txt): The same guide plus every public recipe's ingredients and instructions.
- [MCP server card](${origin}/.well-known/mcp.json): Discovery for the read-only Model Context Protocol endpoint.

## Optional

- [Cookbook home](${origin}/): The app. Signed-out visitors browse the same seeded recipes.
- [MCP endpoint](${origin}/api/mcp): Streamable HTTP. Tools: \`search_recipes\`, \`get_recipe\`. No authentication. POST a JSON-RPC \`tools/list\` or \`tools/call\` body. Send \`Accept: application/json, text/event-stream\`.
`;
}

export function renderLlmsFullTxt(origin: string): string {
    const recipes = [...loadPublicRecipes()].sort((a, b) => a.title.localeCompare(b.title));
    const sections = recipes.map((recipe) => {
        const ingredients = recipe.ingredients.map((item) => `- ${item}`).join('\n');
        const steps = recipe.instructions.map((item, index) => `${index + 1}. ${item}`).join('\n');
        const notes = recipe.notes ? `\nNote: ${recipe.notes}\n` : '';
        return `## ${recipe.title}

${recipeLine(recipe, origin)}
${notes}
Ingredients:

${ingredients}

Instructions:

${steps}
`;
    });

    return `${renderLlmsTxt(origin)}
# Full public catalog

${recipes.length} recipes. Each section is public cookbook text only.

${sections.join('\n')}
`;
}
