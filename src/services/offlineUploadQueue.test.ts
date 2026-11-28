import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    getPendingUploads,
    processPendingUploads,
    queueUpload,
    removeFromQueue,
} from './offlineUploadQueue';

/** Minimal IndexedDB stand-in. happy-dom does not ship a working IDB. */
function installFakeIndexedDB() {
    const rows = new Map<string, unknown>();
    const indexedDB = {
        open() {
            const request: {
                result?: unknown;
                onupgradeneeded: ((event: { target: { result: FakeDb } }) => void) | null;
                onsuccess: (() => void) | null;
                onerror: (() => void) | null;
            } = { onupgradeneeded: null, onsuccess: null, onerror: null };
            const db: FakeDb = {
                objectStoreNames: { contains: () => rows.size >= 0 && created },
                createObjectStore() {
                    created = true;
                },
                transaction() {
                    const tx: { objectStore: () => FakeStore; oncomplete: (() => void) | null } = {
                        oncomplete: null,
                        objectStore: () => store,
                    };
                    queueMicrotask(() => tx.oncomplete?.());
                    return tx;
                },
                close() {},
            };
            const store: FakeStore = {
                add(value: { id: string }) {
                    const req = deferred();
                    queueMicrotask(() => {
                        rows.set(value.id, value);
                        req.onsuccess?.();
                    });
                    return req;
                },
                getAll() {
                    const req = deferred();
                    queueMicrotask(() => {
                        req.result = [...rows.values()];
                        req.onsuccess?.();
                    });
                    return req;
                },
                delete(id: string) {
                    const req = deferred();
                    queueMicrotask(() => {
                        rows.delete(id);
                        req.onsuccess?.();
                    });
                    return req;
                },
            };
            queueMicrotask(() => {
                if (!created) {
                    request.onupgradeneeded?.({ target: { result: db } });
                }
                request.result = db;
                request.onsuccess?.();
            });
            return request;
        },
    };
    let created = false;
    vi.stubGlobal('indexedDB', indexedDB);
}

type FakeDb = {
    objectStoreNames: { contains: () => boolean };
    createObjectStore: () => void;
    transaction: () => { objectStore: () => FakeStore; oncomplete: (() => void) | null };
    close: () => void;
};
type FakeStore = {
    add: (value: { id: string }) => { onsuccess: (() => void) | null; onerror: (() => void) | null };
    getAll: () => { result?: unknown; onsuccess: (() => void) | null; onerror: (() => void) | null };
    delete: (id: string) => { onsuccess: (() => void) | null; onerror: (() => void) | null };
};

function deferred() {
    return { onsuccess: null as (() => void) | null, onerror: null as (() => void) | null, result: undefined as unknown };
}

describe('offlineUploadQueue', () => {
    beforeEach(() => {
        vi.restoreAllMocks();
        installFakeIndexedDB();
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('returns an empty id when IndexedDB is unavailable', async () => {
        vi.stubGlobal('indexedDB', undefined);
        const file = new File(['hi'], 'note.txt', { type: 'text/plain' });
        await expect(queueUpload(file, 'caption', 'Ada')).resolves.toBe('');
        await expect(getPendingUploads()).resolves.toEqual([]);
        await expect(removeFromQueue('missing')).resolves.toBeUndefined();
    });

    it('queues a file, lists it, uploads it, and removes it', async () => {
        const file = new File(['photo-bytes'], 'pie.jpg', { type: 'image/jpeg' });
        const id = await queueUpload(file, 'Apple pie', 'Ada');
        expect(id).toMatch(/^oq_/);

        const pending = await getPendingUploads();
        expect(pending).toHaveLength(1);
        expect(pending[0]).toMatchObject({
            id,
            fileName: 'pie.jpg',
            mimeType: 'image/jpeg',
            caption: 'Apple pie',
            contributor: 'Ada',
        });

        const upload = vi.fn(async () => 'gallery-1');
        const result = await processPendingUploads(upload);
        expect(upload).toHaveBeenCalledTimes(1);
        expect(result).toEqual({ processed: 1, failed: 0, uploadedIds: ['gallery-1'] });
        await expect(getPendingUploads()).resolves.toEqual([]);
    });

    it('keeps a failed upload in the queue', async () => {
        const file = new File(['x'], 'fail.jpg', { type: 'image/jpeg' });
        await queueUpload(file, 'Nope', 'Ada');
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

        const result = await processPendingUploads(async () => {
            throw new Error('offline');
        });

        expect(result.processed).toBe(0);
        expect(result.failed).toBe(1);
        expect(await getPendingUploads()).toHaveLength(1);
        warn.mockRestore();
    });
});
