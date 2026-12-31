import { describe, expect, it } from 'vitest';
import {
    CONTRIBUTOR_ALIASES,
    CONTRIBUTOR_LABEL_TAGS,
    CONTRIBUTOR_LABELS_AS_TAGS,
    contributorNameMatches,
    normalizeContributorKey,
    normalizeContributorName,
    normalizeKey,
} from './contributorAliases';

describe('api/lib/contributorAliases', () => {
    it('re-exports shared alias and label maps', () => {
        expect(CONTRIBUTOR_ALIASES['jana schafer']).toBe('Jana');
        expect(CONTRIBUTOR_LABEL_TAGS).toEqual({
            'family favorite': 'family-favorite',
            'heritage recipe': 'heritage',
            'regional specialty': 'regional',
        });
        expect(CONTRIBUTOR_LABELS_AS_TAGS.size).toBe(3);
    });

    it('normalizes contributor names including aliases and generic labels', () => {
        expect(normalizeContributorName('Wren Feyereisen')).toBe('Wren');
        expect(normalizeContributorName('Harriet (Oehler) Schafer')).toBe('Harriet');
        expect(normalizeContributorName('family favorite')).toBe('Family');
        expect(normalizeContributorName('Heritage Recipe')).toBe('Family');
        expect(normalizeContributorName('Regional Specialty')).toBe('Family');
        expect(normalizeContributorName('')).toBe('Family');
        expect(normalizeContributorName('   ')).toBe('Family');
        expect(normalizeContributorName(undefined)).toBe('Family');
        expect(normalizeContributorName('  Charlie  ')).toBe('Charlie');
    });

    it('returns empty string from normalizeContributorKey for empty or whitespace inputs', () => {
        expect(normalizeContributorKey(undefined)).toBe('');
        expect(normalizeContributorKey('')).toBe('');
        expect(normalizeContributorKey('   ')).toBe('');
    });

    it('normalizes contributor keys across aliases, case, whitespace, and generic labels', () => {
        expect(normalizeContributorKey('Wren Feyereisen')).toBe('wren');
        expect(normalizeContributorKey('  DAWN   (SCHAFER) TESSMER  ')).toBe('dawn');
        expect(normalizeContributorKey('Family Favorite')).toBe('family');
        expect(normalizeContributorKey('Heritage Recipe')).toBe('family');
        expect(normalizeContributorKey('Regional Specialty')).toBe('family');
        expect(normalizeContributorKey('  Alice  ')).toBe('alice');
        expect(normalizeKey('  Robin  Henderson ')).toBe('robin henderson');
    });

    it('matches contributor names case-insensitively and alias-aware', () => {
        expect(contributorNameMatches('Alice', new Set())).toBe(true);
        expect(contributorNameMatches('', new Set())).toBe(true);

        expect(contributorNameMatches('Wren Feyereisen', new Set(['wren']))).toBe(true);
        expect(contributorNameMatches('wren', new Set(['WREN FEYEREISEN']))).toBe(true);
        expect(contributorNameMatches('Dawn Schafer Tessmer', new Set(['Dawn (Schafer) Tessmer']))).toBe(true);
        expect(contributorNameMatches('Family Favorite', new Set(['family']))).toBe(true);
        expect(contributorNameMatches('Alice', new Set(['wren']))).toBe(false);
    });

    it('does not match missing or blank token userName when requestedKeys is non-empty', () => {
        expect(contributorNameMatches('', new Set(['family']))).toBe(false);
        expect(contributorNameMatches('   ', new Set(['family']))).toBe(false);
        expect(contributorNameMatches('', new Set(['wren']))).toBe(false);
    });
});
