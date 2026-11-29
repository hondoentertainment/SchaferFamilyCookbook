/** Hash routes the SPA opens for primary sections. Kept in sync with sitemap main routes. */
const SECTION_TABS: Record<string, string> = {
    home: 'Home',
    recipes: 'Recipes',
    family: 'Gallery',
    gallery: 'Gallery',
    groceries: 'Grocery List',
    'grocery-list': 'Grocery List',
    me: 'Profile',
    profile: 'Profile',
    privacy: 'Privacy',
    help: 'Help',
};

/** Map `#recipes` (and aliases) to a tab id. Recipe hashes (`#recipe/...`) are ignored. */
export function tabFromLocationHash(hash: string): string | null {
    const body = hash.startsWith('#') ? hash.slice(1) : hash;
    if (!body || body.includes('/') || body.includes('?')) return null;
    let key = body.trim().toLowerCase();
    try {
        key = decodeURIComponent(key);
    } catch {
        return null;
    }
    return SECTION_TABS[key] ?? null;
}
