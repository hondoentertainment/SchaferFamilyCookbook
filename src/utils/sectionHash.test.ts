import { describe, expect, it } from 'vitest';
import { tabFromLocationHash } from './sectionHash';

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

    it('leaves recipe and story deep links alone', () => {
        expect(tabFromLocationHash('#recipe/abc')).toBeNull();
        expect(tabFromLocationHash('#recipe/abc/cook')).toBeNull();
        expect(tabFromLocationHash('#story/origins')).toBeNull();
        expect(tabFromLocationHash('')).toBeNull();
        expect(tabFromLocationHash('#not-a-section')).toBeNull();
    });
});
