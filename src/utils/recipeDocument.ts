import type { Recipe } from '../types';
import { siteConfig } from '../config/site';
import { buildRecipeSchema, buildWebsiteSchema } from './recipeSchema';

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => {
    switch (char) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });
}

export function jsonLdScript(data: unknown): string {
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  return `<script type="application/ld+json">${json}</script>`;
}

export function renderRecipePage(recipe: Recipe, origin = siteConfig.baseUrl): string {
  const base = origin.replace(/\/$/, '');
  const schema = buildRecipeSchema(recipe, base);
  const pageUrl = `${base}/recipe/${encodeURIComponent(recipe.id)}`;
  const description =
    recipe.notes || `${recipe.title}, a ${recipe.category.toLowerCase()} recipe from ${recipe.contributor}.`;
  const image = typeof schema.image === 'string' ? schema.image : '';
  const ingredients = recipe.ingredients.map((item) => `<li>${escapeHtml(item)}</li>`).join('');
  const steps = recipe.instructions.map((item) => `<li>${escapeHtml(item)}</li>`).join('');
  const yieldLabel =
    recipe.servings == null
      ? ''
      : typeof recipe.servings === 'number'
        ? `Serves ${recipe.servings}`
        : recipe.servings;
  const timeBits = [
    recipe.prepTime ? `Prep ${escapeHtml(recipe.prepTime)}` : '',
    recipe.cookTime ? `Cook ${escapeHtml(recipe.cookTime)}` : '',
    yieldLabel ? escapeHtml(yieldLabel) : '',
  ].filter(Boolean);
  const notes = recipe.notes ? `<p>${escapeHtml(recipe.notes)}</p>` : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(recipe.title)} — ${escapeHtml(siteConfig.siteName)}</title>
<meta name="description" content="${escapeHtml(description)}">
<link rel="canonical" href="${escapeHtml(pageUrl)}">
<meta name="robots" content="index, follow">
<link rel="alternate" type="application/json" href="${escapeHtml(`${base}/api/recipes/${encodeURIComponent(recipe.id)}`)}" title="Recipe JSON">
${jsonLdScript(schema)}
<style>
  body { font-family: Georgia, serif; background: #FDFBF7; color: #2D4635; margin: 0; }
  main { max-width: 42rem; margin: 0 auto; padding: 2rem 1.25rem 4rem; }
  a { color: #7A3F22; }
  h1 { font-style: italic; line-height: 1.1; }
  img { width: 100%; height: auto; border-radius: 1rem; }
  .meta { color: #5c5146; }
</style>
</head>
<body>
<main>
  <p><a href="${escapeHtml(`${base}/recipes`)}">All public recipes</a></p>
  <article>
    <h1>${escapeHtml(recipe.title)}</h1>
    <p class="meta">By ${escapeHtml(recipe.contributor)} · ${escapeHtml(recipe.category)}${timeBits.length ? ` · ${timeBits.join(' · ')}` : ''}</p>
    ${image ? `<img src="${escapeHtml(image)}" alt="${escapeHtml(recipe.title)}">` : ''}
    ${notes}
    <h2>Ingredients</h2>
    <ul>${ingredients}</ul>
    <h2>Instructions</h2>
    <ol>${steps}</ol>
    <p><a href="${escapeHtml(`${base}/#recipe/${encodeURIComponent(recipe.id)}`)}">Open ${escapeHtml(recipe.title)} in the cookbook</a></p>
    <p><a href="${escapeHtml(`${base}/api/recipes/${encodeURIComponent(recipe.id)}`)}">Get ${escapeHtml(recipe.title)} as JSON</a></p>
  </article>
</main>
</body>
</html>
`;
}

export function renderRecipeIndex(recipes: readonly Recipe[], origin = siteConfig.baseUrl): string {
  const base = origin.replace(/\/$/, '');
  const sorted = [...recipes].sort((a, b) => a.title.localeCompare(b.title));
  const items = sorted
    .map(
      (recipe) =>
        `<li><a href="${escapeHtml(`${base}/recipe/${encodeURIComponent(recipe.id)}`)}">${escapeHtml(recipe.title)}</a> <span class="meta">(${escapeHtml(recipe.category)}, ${escapeHtml(recipe.contributor)})</span></li>`
    )
    .join('\n');
  const itemList = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: `${siteConfig.siteName} recipes`,
    numberOfItems: sorted.length,
    itemListElement: sorted.map((recipe, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: recipe.title,
      url: `${base}/recipe/${encodeURIComponent(recipe.id)}`,
    })),
  };

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Public recipes — ${escapeHtml(siteConfig.siteName)}</title>
<meta name="description" content="Every public recipe in the ${escapeHtml(siteConfig.siteName)}.">
<link rel="canonical" href="${escapeHtml(`${base}/recipes`)}">
${jsonLdScript(itemList)}
<style>
  body { font-family: Georgia, serif; background: #FDFBF7; color: #2D4635; margin: 0; }
  main { max-width: 42rem; margin: 0 auto; padding: 2rem 1.25rem 4rem; }
  a { color: #7A3F22; }
  .meta { color: #5c5146; }
</style>
</head>
<body>
<main>
  <h1>Public recipes</h1>
  <p>${sorted.length} recipes from the seeded cookbook that signed-out visitors can read. <a href="${escapeHtml(`${base}/llms.txt`)}">Agent guide</a> · <a href="${escapeHtml(`${base}/api/recipes`)}">Recipe JSON</a></p>
  <ul>
    ${items}
  </ul>
</main>
</body>
</html>
`;
}

/** Inserts WebSite/Organization JSON-LD when the built home page does not already have it. */
export function injectWebsiteJsonLd(html: string, origin = siteConfig.baseUrl): string {
  if (html.includes('SearchAction') && html.includes('application/ld+json')) return html;
  const block = `  <link rel="alternate" type="text/plain" href="/llms.txt" title="LLM guidance">\n  ${jsonLdScript(buildWebsiteSchema(origin))}\n`;
  if (html.includes('</head>')) return html.replace('</head>', `${block}</head>`);
  return `${html}\n${block}`;
}
