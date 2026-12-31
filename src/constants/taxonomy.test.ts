import { describe, expect, it } from 'vitest';
import {
    CONTRIBUTOR_ALIASES,
    CONTRIBUTOR_LABELS_AS_TAGS,
    contributorMatchKey,
    deriveRecipeTags,
    normalizeContributorName,
    normalizeKey,
} from './taxonomy';

describe('taxonomy contributor aliases and normalization', () => {
    it('re-exports contributor aliases and generic label set from shared module', () => {
        expect(CONTRIBUTOR_ALIASES['wren feyereisen']).toBe('Wren');
        expect(CONTRIBUTOR_ALIASES['dawn (schafer) tessmer']).toBe('Dawn');
        expect(CONTRIBUTOR_LABELS_AS_TAGS.has('family favorite')).toBe(true);
        expect(CONTRIBUTOR_LABELS_AS_TAGS.has('heritage recipe')).toBe(true);
        expect(CONTRIBUTOR_LABELS_AS_TAGS.has('regional specialty')).toBe(true);
    });

    it('normalizes keys by trimming, lowercasing, and collapsing whitespace', () => {
        expect(normalizeKey('  Dawn   (Schafer)  Tessmer  ')).toBe('dawn (schafer) tessmer');
        expect(normalizeKey('')).toBe('');
    });

    it('maps known contributor aliases case-insensitively', () => {
        expect(normalizeContributorName('Dawn Schafer Tessmer')).toBe('Dawn');
        expect(normalizeContributorName('DAWN (SCHAFER) TESSMER')).toBe('Dawn');
        expect(normalizeContributorName('  harriet   oehler schafer  ')).toBe('Harriet');
        expect(normalizeContributorName('Harriet (Oehler) Schafer')).toBe('Harriet');
        expect(normalizeContributorName('Jana Schafer')).toBe('Jana');
        expect(normalizeContributorName('Robin Henderson')).toBe('Robin');
        expect(normalizeContributorName('Wren Feyereisen')).toBe('Wren');
        expect(normalizeContributorName('wren')).toBe('Wren');
    });

    it('maps generic labels to Family', () => {
        expect(normalizeContributorName('family favorite')).toBe('Family');
        expect(normalizeContributorName('Family Favorite')).toBe('Family');
        expect(normalizeContributorName('  HERITAGE   RECIPE ')).toBe('Family');
        expect(normalizeContributorName('Regional Specialty')).toBe('Family');
    });

    it('defaults empty or missing contributor names to Family and preserves unknown names', () => {
        expect(normalizeContributorName(undefined)).toBe('Family');
        expect(normalizeContributorName('')).toBe('Family');
        expect(normalizeContributorName('   ')).toBe('Family');
        expect(normalizeContributorName('  Alice  ')).toBe('Alice');
    });

    it('produces stable contributor match keys across aliases and generic labels', () => {
        expect(contributorMatchKey('Wren Feyereisen')).toBe('wren');
        expect(contributorMatchKey('WREN')).toBe('wren');
        expect(contributorMatchKey('Family Favorite')).toBe('family');
        expect(contributorMatchKey('')).toBe('family');
    });

    it('derives tags from generic contributor labels', () => {
        expect(
            deriveRecipeTags({
                title: 'Bars',
                category: 'Main',
                contributor: 'Family Favorite',
            })
        ).toContain('family-favorite');
        expect(
            deriveRecipeTags({
                title: 'Soup',
                category: 'Main',
                contributor: 'Heritage Recipe',
            })
        ).toContain('heritage');
        expect(
            deriveRecipeTags({
                title: 'Hotdish',
                category: 'Main',
                contributor: 'Regional Specialty',
            })
        ).toContain('regional');
    });
});
