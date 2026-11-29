import { describe, expect, it } from 'vitest';
import { siteConfig } from '../config/site';
import { getCookbookJoinUrl } from './cookbookLink';

describe('getCookbookJoinUrl', () => {
    it('prefers a configured share base and strips trailing slashes', () => {
        expect(getCookbookJoinUrl('https://family.example///')).toBe('https://family.example');
    });

    it('falls back to the site origin when no share base is set', () => {
        expect(getCookbookJoinUrl(undefined)).toBe(siteConfig.baseUrl);
        expect(getCookbookJoinUrl('   ')).toBe(siteConfig.baseUrl);
    });
});
