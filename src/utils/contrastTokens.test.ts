import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const INDEX_CSS_PATH = path.resolve(__dirname, '../index.css');
const TRIVIA_VIEW_PATH = path.resolve(__dirname, '../components/TriviaView.tsx');

function hexToRgb(hex: string): [number, number, number] {
    const clean = hex.trim().replace(/^#/, '');
    if (clean.length !== 6) {
        throw new Error(`Expected 6-digit hex color, got "${hex}"`);
    }
    return [
        parseInt(clean.slice(0, 2), 16),
        parseInt(clean.slice(2, 4), 16),
        parseInt(clean.slice(4, 6), 16),
    ];
}

function relativeLuminance(hex: string): number {
    const [r, g, b] = hexToRgb(hex).map((channel) => {
        const srgb = channel / 255;
        return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(fg: string, bg: string): number {
    const l1 = relativeLuminance(fg);
    const l2 = relativeLuminance(bg);
    const lighter = Math.max(l1, l2);
    const darker = Math.min(l1, l2);
    return (lighter + 0.05) / (darker + 0.05);
}

function extractCssBlock(css: string, selector: string): string {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = css.match(new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`));
    if (!match) {
        throw new Error(`Could not find CSS block for selector "${selector}"`);
    }
    return match[1];
}

function extractToken(block: string, tokenName: string): string {
    const escaped = tokenName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = block.match(new RegExp(`${escaped}\\s*:\\s*([^;]+);`));
    if (!match) {
        throw new Error(`Could not find token "${tokenName}" in CSS block`);
    }
    return match[1].trim();
}

describe('WCAG 2.2 SC 1.4.3 muted text semantic tokens', () => {
    const indexCss = fs.readFileSync(INDEX_CSS_PATH, 'utf8');

    it('defines light-mode muted tokens as #6b645e with >= 4.5:1 contrast across light surfaces', () => {
        const themeBlock = extractCssBlock(indexCss, '@theme');
        const rootBlock = extractCssBlock(indexCss, ':root');

        const colorInkMuted = extractToken(themeBlock, '--color-ink-muted').toLowerCase();
        const textMuted = extractToken(rootBlock, '--text-muted').toLowerCase();

        expect(colorInkMuted).toBe('#6b645e');
        expect(textMuted).toBe('#6b645e');

        const lightSurfaces = ['#ffffff', '#FDFBF7', '#fafaf9', '#FFF8EC', '#f5f5f4', '#e7e5e4'];
        for (const surface of lightSurfaces) {
            expect(contrastRatio(textMuted, surface)).toBeGreaterThanOrEqual(4.5);
        }
    });

    it('defines dark-mode muted tokens as #b5aea8 and secondary text as #d6d3d1 with >= 4.5:1 contrast', () => {
        const darkBlock = extractCssBlock(indexCss, '.dark');

        const textSecondary = extractToken(darkBlock, '--text-secondary').toLowerCase();
        const textMuted = extractToken(darkBlock, '--text-muted').toLowerCase();
        const colorInkMuted = extractToken(darkBlock, '--color-ink-muted').toLowerCase();

        expect(textSecondary).toBe('#d6d3d1');
        expect(textMuted).toBe('#b5aea8');
        expect(colorInkMuted).toBe('#b5aea8');

        const darkSurfaces = ['#0c0a09', '#1c1917', '#292524', '#44403c'];
        for (const surface of darkSurfaces) {
            expect(contrastRatio(textMuted, surface)).toBeGreaterThanOrEqual(4.5);
            expect(contrastRatio(textSecondary, surface)).toBeGreaterThanOrEqual(4.5);
        }
    });

    it('defines explicit high-contrast light and dark muted token overrides (>= 9.42:1 on primary surfaces)', () => {
        const hcLightBlock = extractCssBlock(indexCss, '.high-contrast');
        const hcDarkBlock = extractCssBlock(indexCss, '.high-contrast.dark');

        const lightTextMuted = extractToken(hcLightBlock, '--text-muted').toLowerCase();
        const lightInkMuted = extractToken(hcLightBlock, '--color-ink-muted').toLowerCase();
        expect(lightTextMuted).toBe('#44403c');
        expect(lightInkMuted).toBe('#44403c');
        expect(Number(contrastRatio(lightTextMuted, '#f5f5f4').toFixed(2))).toBeGreaterThanOrEqual(9.42);
        expect(contrastRatio(lightTextMuted, '#ffffff')).toBeGreaterThanOrEqual(10.0);

        const darkTextMuted = extractToken(hcDarkBlock, '--text-muted').toLowerCase();
        const darkInkMuted = extractToken(hcDarkBlock, '--color-ink-muted').toLowerCase();
        expect(darkTextMuted).toBe('#d6d3d1');
        expect(darkInkMuted).toBe('#d6d3d1');
        expect(contrastRatio(darkTextMuted, '#292524')).toBeGreaterThanOrEqual(10.0);
        expect(contrastRatio(darkTextMuted, '#0c0a09')).toBeGreaterThanOrEqual(13.0);
    });

    it('maps dark-mode stone-500/400/300 utility overrides to var(--text-muted) instead of #78716c', () => {
        expect(indexCss).toMatch(/\.dark\s+\.text-stone-500\s*\{\s*color:\s*var\(--text-muted\)\s*!important;\s*\}/);
        expect(indexCss).toMatch(/\.dark\s+\.text-stone-400\s*\{\s*color:\s*var\(--text-muted\)\s*!important;\s*\}/);
        expect(indexCss).toMatch(/\.dark\s+\.text-stone-300\s*\{\s*color:\s*var\(--text-muted\)\s*!important;\s*\}/);
        expect(indexCss).not.toMatch(/\.dark\s+\.text-stone-300\s*\{\s*color:\s*#78716c/i);
    });

    it('does not apply bare light-surface text-[#F4A460] in TriviaView', () => {
        const triviaSource = fs.readFileSync(TRIVIA_VIEW_PATH, 'utf8');
        const bareWarmAccent = triviaSource.match(/(?<![:\w-])text-\[#F4A460\]/g);
        expect(bareWarmAccent).toBeNull();
    });
});
