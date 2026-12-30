import '@testing-library/jest-dom/vitest';
import { afterEach, vi } from 'vitest';
import { cleanup } from '@testing-library/react';

vi.mock('@sentry/react', () => ({
    init: vi.fn(),
    captureException: vi.fn(),
    browserTracingIntegration: vi.fn(() => ({})),
}));

// Cleanup after each test
afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.clearAllMocks();
});

// Mock Firebase
vi.mock('firebase/app', () => ({
    initializeApp: vi.fn(() => ({})),
    getApps: vi.fn(() => []),
    getApp: vi.fn(() => ({})),
}));

vi.mock('firebase/firestore', () => ({
    getFirestore: vi.fn(() => ({})),
    collection: vi.fn(),
    setDoc: vi.fn(),
    addDoc: vi.fn(() => Promise.resolve({ id: 'mock-doc-id' })),
    getDocs: vi.fn(() => Promise.resolve({ docs: [] })),
    doc: vi.fn(),
    getDoc: vi.fn(() => Promise.resolve({ exists: () => false, data: () => undefined })),
    deleteDoc: vi.fn(),
    updateDoc: vi.fn(),
    query: vi.fn(),
    orderBy: vi.fn(),
    limit: vi.fn(),
    serverTimestamp: vi.fn(() => ({ __type: 'serverTimestamp' })),
    Timestamp: class MockTimestamp {
        seconds: number;
        nanoseconds: number;
        constructor(seconds: number, nanoseconds: number) {
            this.seconds = seconds;
            this.nanoseconds = nanoseconds;
        }
        toDate() {
            return new Date(this.seconds * 1000 + Math.floor(this.nanoseconds / 1e6));
        }
        static fromDate(d: Date) {
            return new (this as unknown as { new (s: number, n: number): unknown })(
                Math.floor(d.getTime() / 1000),
                0
            );
        }
    },
    onSnapshot: vi.fn((q, callback) => {
        callback({ docs: [] });
        return vi.fn(); // unsubscribe function
    }),
}));

vi.mock('firebase/storage', () => ({
    getStorage: vi.fn(() => ({})),
    ref: vi.fn(),
    uploadBytes: vi.fn(),
    getDownloadURL: vi.fn(() => Promise.resolve('https://example.com/image.jpg')),
}));

vi.mock('firebase/auth', () => ({
    connectAuthEmulator: vi.fn(),
    getAuth: vi.fn(() => ({
        currentUser: { uid: 'test-uid', isAnonymous: true },
        authStateReady: vi.fn(() => Promise.resolve()),
    })),
    GoogleAuthProvider: vi.fn().mockImplementation(function (this: object) {
        return this;
    }),
    signInAnonymously: vi.fn(() => Promise.resolve({ user: { uid: 'anon-uid', isAnonymous: true } })),
    signInWithPopup: vi.fn(() => Promise.resolve()),
    signOut: vi.fn(() => Promise.resolve()),
    onAuthStateChanged: vi.fn(() => vi.fn()),
}));

// Mock Google GenAI (package exports GoogleGenAI)
vi.mock('@google/genai', () => ({
    GoogleGenAI: vi.fn(() => ({
        models: {
            generateContent: vi.fn(() => Promise.resolve({ text: '{"title": "Test Recipe", "ingredients": [], "instructions": []}' })),
            generateImages: vi.fn(() => Promise.resolve({
                generatedImages: [{
                    image: { imageBytes: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==' }
                }]
            })),
        },
    })),
    Type: {},
}));

// happy-dom's window.localStorage is getter-only. Vitest 5 forwards
// assignments on globalThis to that window, so replacing localStorage
// throws. Tests use the environment Storage; afterEach clears it.
