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

/**
 * Decide whether a section hash should change the active tab.
 * The same user and hash are applied once, so a later recipe refresh does not
 * pull the cook back to that section after they have moved on.
 */
export function nextSectionNavigation(
    previousStamp: string | null,
    userId: string | undefined,
    hash: string,
): { stamp: string; tab: string | null } {
    const tab = tabFromLocationHash(hash);
    const stamp = `${userId ?? ''}|${hash}`;
    if (!tab || previousStamp === stamp) return { stamp, tab: null };
    return { stamp, tab };
}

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
