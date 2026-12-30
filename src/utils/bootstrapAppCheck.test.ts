import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initializeAppCheck, ReCaptchaV3Provider } from 'firebase/app-check';
import { CloudArchive } from '../services/db';
import { setupLocalStorage } from '../test/utils';
import { bootstrapAppCheck, getAppCheckInstance, resetAppCheckForTests } from './bootstrapAppCheck';

vi.mock('firebase/app-check', () => ({
    initializeAppCheck: vi.fn(() => ({ app: {} })),
    ReCaptchaV3Provider: vi.fn(function MockProvider(this: { key: string }, key: string) {
        this.key = key;
    }),
}));

describe('bootstrapAppCheck', () => {
    beforeEach(() => {
        setupLocalStorage();
        localStorage.clear();
        CloudArchive._firebaseApp = null;
        CloudArchive._firestore = null;
        CloudArchive._storage = null;
        resetAppCheckForTests();
        vi.clearAllMocks();
        vi.stubEnv('VITE_FIREBASE_APP_CHECK_SITE_KEY', '');
        (import.meta.env as Record<string, unknown>).PROD = false;
    });

    afterEach(() => {
        (import.meta.env as Record<string, unknown>).PROD = false;
        vi.unstubAllEnvs();
    });

    it('does nothing outside production', () => {
        vi.stubEnv('VITE_FIREBASE_APP_CHECK_SITE_KEY', 'site-key');
        bootstrapAppCheck();
        expect(initializeAppCheck).not.toHaveBeenCalled();
    });

    it('does nothing in production when the site key or firebase provider is missing', () => {
        (import.meta.env as Record<string, unknown>).PROD = true;
        bootstrapAppCheck();
        expect(initializeAppCheck).not.toHaveBeenCalled();

        vi.stubEnv('VITE_FIREBASE_APP_CHECK_SITE_KEY', 'site-key');
        localStorage.setItem('schafer_active_provider', 'local');
        bootstrapAppCheck();
        expect(initializeAppCheck).not.toHaveBeenCalled();
    });

    it('initializes reCAPTCHA v3 App Check when production firebase is configured', () => {
        (import.meta.env as Record<string, unknown>).PROD = true;
        vi.stubEnv('VITE_FIREBASE_APP_CHECK_SITE_KEY', 'site-key');
        localStorage.setItem('schafer_active_provider', 'firebase');
        localStorage.setItem(
            'schafer_firebase_config',
            JSON.stringify({ apiKey: 'test-key', projectId: 'demo-proj' }),
        );

        bootstrapAppCheck();

        expect(ReCaptchaV3Provider).toHaveBeenCalledWith('site-key');
        expect(initializeAppCheck).toHaveBeenCalledWith(
            expect.anything(),
            expect.objectContaining({ isTokenAutoRefreshEnabled: true }),
        );
        expect(getAppCheckInstance()).not.toBeNull();
    });
});
