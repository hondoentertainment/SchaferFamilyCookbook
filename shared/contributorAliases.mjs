/**
 * Shared contributor alias definitions and normalization helpers.
 * Used across frontend (src/constants/taxonomy.ts), serverless API
 * (api/lib/contributorAliases.ts), and Node scripts
 * (scripts/normalize-contributor-names-firestore.mjs,
 * scripts/normalize-recipe-ia.mjs) so all runtimes apply identical rules.
 */

/** @type {Record<string, string>} */
export const CONTRIBUTOR_ALIASES = {
    'dawn schafer tessmer': 'Dawn',
    'dawn (schafer) tessmer': 'Dawn',
    dawn: 'Dawn',
    'harriet oehler schafer': 'Harriet',
    'harriet (oehler) schafer': 'Harriet',
    harriet: 'Harriet',
    'jana schafer': 'Jana',
    'robin henderson': 'Robin',
    wren: 'Wren',
    'wren feyereisen': 'Wren',
};

/** @type {Record<string, string>} */
export const CONTRIBUTOR_LABEL_TAGS = {
    'family favorite': 'family-favorite',
    'heritage recipe': 'heritage',
    'regional specialty': 'regional',
};

/** @type {Set<string>} */
export const CONTRIBUTOR_LABELS_AS_TAGS = new Set(Object.keys(CONTRIBUTOR_LABEL_TAGS));

/**
 * @param {string} [value]
 * @returns {string}
 */
export function normalizeKey(value = '') {
    return String(value ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * @param {string} [value]
 * @returns {string}
 */
export function normalizeContributorName(value) {
    const name = String(value ?? '').trim() || 'Family';
    const key = normalizeKey(name);
    if (CONTRIBUTOR_LABELS_AS_TAGS.has(key)) return 'Family';
    return CONTRIBUTOR_ALIASES[key] ?? name;
}

/**
 * Canonical lowercase key for matching contributor names across aliases.
 * Returns '' for empty or whitespace inputs so callers such as push
 * notification filtering do not map missing usernames to 'family'.
 *
 * @param {string} [value]
 * @returns {string}
 */
export function normalizeContributorKey(value) {
    const name = String(value ?? '').trim();
    if (!name) return '';
    return normalizeKey(normalizeContributorName(name));
}

/**
 * Returns true when token userName matches any of the requested keys (alias-aware).
 *
 * @param {string} tokenUserName
 * @param {Set<string>} requestedKeys
 * @returns {boolean}
 */
export function contributorNameMatches(tokenUserName, requestedKeys) {
    if (requestedKeys.size === 0) return true;
    const tokenKey = normalizeContributorKey(tokenUserName);
    if (!tokenKey) return false;
    if (requestedKeys.has(tokenKey)) return true;
    for (const key of requestedKeys) {
        if (normalizeContributorKey(key) === tokenKey) return true;
    }
    return false;
}
