import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const PUBLIC_VITE_KEYS = [
    'VITE_SHARE_BASE',
    'VITE_FIREBASE_API_KEY',
    'VITE_FIREBASE_PROJECT_ID',
    'VITE_FIREBASE_AUTH_DOMAIN',
    'VITE_FIREBASE_STORAGE_BUCKET',
    'VITE_FIREBASE_MESSAGING_SENDER_ID',
    'VITE_FIREBASE_APP_ID',
    'VITE_FCM_VAPID_KEY',
    'VITE_SENTRY_DSN',
    'VITE_SENTRY_TRACES_SAMPLE_RATE',
    'VITE_SENTRY_REPLAYS_ON_ERROR_SAMPLE_RATE',
    'VITE_FIREBASE_APP_CHECK_SITE_KEY',
    'VITE_GALLERY_UPLOADS_ENABLED',
];

describe('client env guard', () => {
    it('does not compile GEMINI_API_KEY into the Vite client define map', async () => {
        const source = await readFile(path.join(root, 'vite.config.ts'), 'utf8');
        expect(source).not.toMatch(/define:[\s\S]*GEMINI_API_KEY/);
        expect(source).not.toMatch(/VITE_GEMINI_API_KEY/);
    });

    it('keeps .env.production out of git and documents public VITE_* placeholders', async () => {
        const ignore = await readFile(path.join(root, '.gitignore'), 'utf8');
        expect(ignore).toMatch(/^\.env\.production$/m);

        const example = await readFile(path.join(root, '.env.example'), 'utf8');
        for (const key of PUBLIC_VITE_KEYS) {
            expect(example).toContain(`${key}=`);
        }
        expect(example).not.toMatch(/AIza/);
        expect(example).not.toMatch(/^GEMINI_API_KEY=\S/m);
        expect(example).not.toMatch(/^VITE_GEMINI_API_KEY=/m);
        expect(example).not.toMatch(/VITE_NOTIFY_SECRET/);
        expect(example).toMatch(/GEMINI_API_KEY/);

        const prodExample = await readFile(path.join(root, '.env.production.example'), 'utf8');
        expect(prodExample).not.toMatch(/VITE_NOTIFY_SECRET/);
    });
});
