import type { Recipe } from '../types';
import { siteConfig } from '../config/site';

/**
 * Production builds keep the canonical share host even when `VITE_SHARE_BASE`
 * is supplied by Vercel instead of a committed env file. Local and test builds
 * leave it unset so links stay on the current origin.
 */
export function resolveShareBase(
  shareBase: string | undefined,
  production: boolean,
  productionFallback: string
): string | undefined {
  const trimmed = shareBase?.trim().replace(/\/+$/, '');
  if (trimmed) return trimmed;
  if (!production) return undefined;
  const fallback = productionFallback.trim().replace(/\/+$/, '');
  return fallback || undefined;
}

/**
 * Build the URL to share for a given recipe.
 *
 * When a share base is set (Vercel `VITE_SHARE_BASE`, or the site origin in a
 * production build), we return `${base}/share/recipe/<id>` which hits the
 * serverless `/api/share` handler that serves an HTML document with OG meta
 * tags + a meta-refresh to the SPA. Crawlers (iMessage, Slack, WhatsApp) see
 * the card; humans get redirected.
 *
 * When no base is set (local dev, GitHub Pages, tests), we fall back to the
 * hash route on the current origin.
 */
export function getRecipeShareUrl(
  recipeId: string,
  shareBase?: string,
  windowOrigin?: string
): string {
  const base = resolveShareBase(shareBase, import.meta.env.PROD, siteConfig.baseUrl);
  if (base) {
    return `${base}/share/recipe/${encodeURIComponent(recipeId)}`;
  }
  const origin = windowOrigin ?? (typeof window !== 'undefined' ? window.location.origin : '');
  return `${origin}/#recipe/${encodeURIComponent(recipeId)}`;
}

/** Warm, short invite for SMS / email — complements the detailed “Copy recipe” text. */
export function buildFamilyInviteBody(recipe: Recipe, shareUrl: string): string {
  const titleBlock = [
    recipe.title,
    recipe.contributor ? `From ${recipe.contributor}'s corner of the archive.` : '',
  ]
    .filter(s => s.length > 0)
    .join('\n');
  const blocks = [
    `Thought you'd love this heirloom recipe from our family cookbook.`,
    titleBlock,
    shareUrl,
    'Tap the link for the full recipe card (ingredients, steps, and photos).',
    '— Schafer Family Cookbook',
  ];
  return blocks.join('\n\n');
}

export function buildFamilyInviteSubject(recipe: Recipe): string {
  return `${recipe.title} — Schafer Family Cookbook`;
}

/**
 * SMS compose URL. Android and modern browsers want `sms:?body=`.
 * Older iOS ignores `?` and needs `sms:&body=` — do not use `sms:?&body=`,
 * which Chrome treats as a relative path (`/sms?...`) when no handler exists.
 */
export function buildFamilySmsHref(recipe: Recipe, shareUrl: string, userAgent?: string): string {
  const body = encodeURIComponent(buildFamilyInviteBody(recipe, shareUrl));
  const ua = userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  const isIOS = /iPad|iPhone|iPod/.test(ua);
  return isIOS ? `sms:&body=${body}` : `sms:?body=${body}`;
}

export function buildFamilyMailtoHref(recipe: Recipe, shareUrl: string): string {
  const subject = encodeURIComponent(buildFamilyInviteSubject(recipe));
  const body = encodeURIComponent(buildFamilyInviteBody(recipe, shareUrl));
  return `mailto:?subject=${subject}&body=${body}`;
}
