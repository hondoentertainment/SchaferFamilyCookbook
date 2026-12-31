/** Re-export for Vercel serverless bundling (api/ cannot import ../shared at runtime). */
export {
    CONTRIBUTOR_ALIASES,
    CONTRIBUTOR_LABEL_TAGS,
    CONTRIBUTOR_LABELS_AS_TAGS,
    contributorNameMatches,
    normalizeContributorKey,
    normalizeContributorName,
    normalizeKey,
} from '../../shared/contributorAliases.mjs';
