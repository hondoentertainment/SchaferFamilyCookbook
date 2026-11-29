/**
 * Public site facts safe to publish on unauthenticated responses.
 * Do not import `src/config/site` here: that module also lists private admin identifiers.
 * `publicSite.test.ts` keeps these strings aligned with the public site config fields.
 */
export const PUBLIC_SITE_NAME = 'Schafer Family Cookbook';
export const PUBLIC_SITE_DESCRIPTION =
    'A digital archive of heirloom recipes, family photos, and culinary history.';
export const PUBLIC_SITE_ORIGIN = 'https://schafer-family-cookbook.vercel.app';
export const PUBLIC_SITE_LOGO_PATH = '/icons/icon-512.svg';

export const PUBLIC_CATEGORIES = [
    'Breakfast',
    'Main',
    'Dessert',
    'Side',
    'Appetizer',
    'Bread',
    'Dip/Sauce',
    'Snack',
] as const;

export type PublicCategory = (typeof PUBLIC_CATEGORIES)[number];
