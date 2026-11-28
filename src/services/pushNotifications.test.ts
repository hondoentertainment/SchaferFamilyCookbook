import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getToken, onMessage } from 'firebase/messaging';
import { setDoc } from 'firebase/firestore';
import { setupLocalStorage } from '../test/utils';
import {
    listenForForegroundMessages,
    requestNotificationPermission,
    saveTokenToFirestore,
    subscribeToPushNotifications,
} from './pushNotifications';

vi.mock('firebase/messaging', () => ({
    getMessaging: vi.fn(() => ({ name: 'messaging' })),
    getToken: vi.fn(async () => 'fcm-token'),
    onMessage: vi.fn(() => vi.fn()),
}));

describe('pushNotifications', () => {
    beforeEach(() => {
        setupLocalStorage();
        localStorage.clear();
        vi.clearAllMocks();
        vi.stubEnv('VITE_FCM_VAPID_KEY', 'test-vapid');
    });

    it('returns null when the browser cannot do web push', async () => {
        await expect(requestNotificationPermission()).resolves.toBeNull();
        expect(getToken).not.toHaveBeenCalled();
    });

    it('returns a token and can store it when permission is granted', async () => {
        vi.stubGlobal('Notification', {
            requestPermission: vi.fn(async () => 'granted'),
        });
        vi.stubGlobal('PushManager', function PushManager() {});
        Object.defineProperty(navigator, 'serviceWorker', {
            configurable: true,
            value: { ready: Promise.resolve({ scope: '/' }) },
        });
        localStorage.setItem('schafer_active_provider', 'firebase');
        localStorage.setItem(
            'schafer_firebase_config',
            JSON.stringify({ apiKey: 'k', projectId: 'p', messagingSenderId: '1', appId: 'app' }),
        );

        await expect(requestNotificationPermission()).resolves.toBe('fcm-token');
        expect(getToken).toHaveBeenCalled();

        await saveTokenToFirestore('fcm-token', 'Alice');
        expect(setDoc).toHaveBeenCalled();

        await expect(subscribeToPushNotifications('Alice')).resolves.toBe(true);
    });

    it('returns false when notification permission is denied', async () => {
        vi.stubGlobal('Notification', {
            requestPermission: vi.fn(async () => 'denied'),
        });
        vi.stubGlobal('PushManager', function PushManager() {});
        Object.defineProperty(navigator, 'serviceWorker', {
            configurable: true,
            value: { ready: Promise.resolve({}) },
        });
        localStorage.setItem(
            'schafer_firebase_config',
            JSON.stringify({ apiKey: 'k', projectId: 'p' }),
        );

        await expect(subscribeToPushNotifications('Alice')).resolves.toBe(false);
    });

    it('listens for foreground recipe titles and unsubscribes', async () => {
        vi.stubGlobal('Notification', { requestPermission: vi.fn() });
        vi.stubGlobal('PushManager', function PushManager() {});
        Object.defineProperty(navigator, 'serviceWorker', {
            configurable: true,
            value: { ready: Promise.resolve({}) },
        });
        localStorage.setItem(
            'schafer_firebase_config',
            JSON.stringify({ apiKey: 'k', projectId: 'p' }),
        );
        const unsubscribe = vi.fn();
        vi.mocked(onMessage).mockImplementation((_messaging, handler) => {
            if (typeof handler === 'function') {
                handler({ notification: { title: 'Sunday Roast' } } as never);
            }
            return unsubscribe;
        });

        const onRecipe = vi.fn();
        const stop = listenForForegroundMessages(onRecipe);
        await vi.waitFor(() => expect(onRecipe).toHaveBeenCalledWith('Sunday Roast'));
        stop();
        expect(unsubscribe).toHaveBeenCalled();
    });
});
