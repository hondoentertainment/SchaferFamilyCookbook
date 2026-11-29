import { describe, expect, it } from 'vitest';
import { nextSectionNavigation, tabFromLocationHash } from './sectionHash';

describe('tabFromLocationHash', () => {
    it('maps primary section hashes to tabs', () => {
        expect(tabFromLocationHash('#recipes')).toBe('Recipes');
        expect(tabFromLocationHash('#family')).toBe('Gallery');
        expect(tabFromLocationHash('#groceries')).toBe('Grocery List');
        expect(tabFromLocationHash('#me')).toBe('Profile');
        expect(tabFromLocationHash('#privacy')).toBe('Privacy');
        expect(tabFromLocationHash('#help')).toBe('Help');
        expect(tabFromLocationHash('#HOME')).toBe('Home');
    });

    it('applies a section hash once per user, then again after the hash or user changes', () => {
        const first = nextSectionNavigation(null, undefined, '#me');
        expect(first.tab).toBe('Profile');

        const refresh = nextSectionNavigation(first.stamp, undefined, '#me');
        expect(refresh.tab).toBeNull();

        const signedIn = nextSectionNavigation(first.stamp, 'ada', '#me');
        expect(signedIn.tab).toBe('Profile');

        const stillThere = nextSectionNavigation(signedIn.stamp, 'ada', '#me');
        expect(stillThere.tab).toBeNull();

        const moved = nextSectionNavigation(signedIn.stamp, 'ada', '#recipes');
        expect(moved.tab).toBe('Recipes');

        const recipeLink = nextSectionNavigation(moved.stamp, 'ada', '#recipe/stew');
        expect(recipeLink.tab).toBeNull();
        expect(recipeLink.stamp).not.toBe(moved.stamp);
    });

    it('leaves recipe and story deep links alone', () => {
        expect(tabFromLocationHash('#recipe/abc')).toBeNull();
        expect(tabFromLocationHash('#recipe/abc/cook')).toBeNull();
        expect(tabFromLocationHash('#story/origins')).toBeNull();
        expect(tabFromLocationHash('')).toBeNull();
        expect(tabFromLocationHash('#not-a-section')).toBeNull();
    });
});
