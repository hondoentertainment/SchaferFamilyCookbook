/**
 * Web Share Target for the Family Gallery.
 *
 * Android (and other browsers that implement the Share Target API) POST a
 * multipart form to `/share-target`. The service worker stashes the files
 * here, then redirects to `/?galleryShare=1#gallery`. The page reads the
 * same store after sign-in and prefills the normal pending upload.
 *
 * IndexedDB is shared by the service worker and the window on this origin.
 */

export const SHARE_TARGET_PATH = '/share-target';
export const GALLERY_SHARE_PARAM = 'galleryShare';
export const GALLERY_SHARE_VALUE = '1';
export const SHARE_TARGET_DB_NAME = 'schafer-share-target';
export const SHARE_TARGET_STORE = 'pending';
const SHARE_RECORD_KEY = 'latest';
const DB_VERSION = 1;

/** Keep captions aligned with the gallery upload limit without importing UI code into the SW graph twice. */
const MAX_CAPTION = 500;

export interface StashedShareFile {
    name: string;
    type: string;
    buffer: ArrayBuffer;
}

export interface StashedShare {
    files: StashedShareFile[];
    caption: string;
    savedAt: number;
}

export interface ShareTargetStore {
    save(record: StashedShare): Promise<void>;
    read(): Promise<StashedShare | null>;
    clear(): Promise<void>;
}

export function isShareTargetPath(pathname: string): boolean {
    const path = pathname.replace(/\/+$/, '') || '/';
    return path === SHARE_TARGET_PATH || path.endsWith('/share-target');
}

export function captionFromShareFields(title: unknown, text: unknown): string {
    const heading = typeof title === 'string' ? title.trim() : '';
    const body = typeof text === 'string' ? text.trim() : '';
    const caption = heading && body && heading !== body ? `${heading} — ${body}` : body || heading;
    return caption.slice(0, MAX_CAPTION);
}

export function isShareMedia(file: File): boolean {
    return file.size > 0 && (file.type.startsWith('image/') || file.type.startsWith('video/'));
}

export async function parseShareFormData(form: FormData): Promise<StashedShare> {
    const files: StashedShareFile[] = [];
    for (const entry of form.getAll('media')) {
        if (!(entry instanceof File) || !isShareMedia(entry)) continue;
        const buffer = await entry.arrayBuffer();
        const fallback = entry.type.startsWith('video/') ? 'shared-video.mp4' : 'shared-photo.jpg';
        files.push({
            name: entry.name?.trim() || fallback,
            type: entry.type,
            buffer,
        });
    }
    return {
        files,
        caption: captionFromShareFields(form.get('title'), form.get('text')),
        savedAt: Date.now(),
    };
}

/** First shared photo or video, reconstructed as a File the upload panel can submit. */
export function fileFromStash(record: StashedShare | null): File | null {
    const first = record?.files[0];
    if (!first || first.buffer.byteLength === 0) return null;
    return new File([first.buffer], first.name, { type: first.type });
}

/**
 * Redirect onto the cookbook shell with the Gallery hash and a query flag.
 * The scope prefix is preserved when the app is hosted under a subpath.
 */
export function galleryShareRedirectUrl(requestUrl: string): string {
    const url = new URL(requestUrl);
    const scope = url.pathname.replace(/\/share-target\/?$/, '/') || '/';
    const next = new URL(scope, url.origin);
    next.searchParams.set(GALLERY_SHARE_PARAM, GALLERY_SHARE_VALUE);
    next.hash = 'gallery';
    return next.toString();
}

export function hasGalleryShareQuery(search: string): boolean {
    return new URLSearchParams(search).get(GALLERY_SHARE_PARAM) === GALLERY_SHARE_VALUE;
}

export function hrefWithoutGalleryShareQuery(href: string): string {
    const url = new URL(href, 'https://cookbook.local');
    url.searchParams.delete(GALLERY_SHARE_PARAM);
    return `${url.pathname}${url.search}${url.hash}`;
}

export function stripGalleryShareQuery(): void {
    if (typeof window === 'undefined') return;
    if (!hasGalleryShareQuery(window.location.search)) return;
    const next = hrefWithoutGalleryShareQuery(window.location.href);
    window.history.replaceState(null, '', next);
}

function openShareDb(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(SHARE_TARGET_DB_NAME, DB_VERSION);
        request.onupgradeneeded = () => {
            const db = request.result;
            if (!db.objectStoreNames.contains(SHARE_TARGET_STORE)) {
                db.createObjectStore(SHARE_TARGET_STORE);
            }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error ?? new Error('Could not open the share store'));
    });
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
    return new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error ?? new Error('Share store request failed'));
    });
}

export function createIndexedDbShareStore(): ShareTargetStore {
    return {
        async save(record) {
            const db = await openShareDb();
            try {
                const tx = db.transaction(SHARE_TARGET_STORE, 'readwrite');
                tx.objectStore(SHARE_TARGET_STORE).put(record, SHARE_RECORD_KEY);
                await new Promise<void>((resolve, reject) => {
                    tx.oncomplete = () => resolve();
                    tx.onerror = () => reject(tx.error ?? new Error('Could not save the shared photo'));
                    tx.onabort = () => reject(tx.error ?? new Error('Share save was aborted'));
                });
            } finally {
                db.close();
            }
        },
        async read() {
            const db = await openShareDb();
            try {
                const tx = db.transaction(SHARE_TARGET_STORE, 'readonly');
                const record = await requestToPromise(
                    tx.objectStore(SHARE_TARGET_STORE).get(SHARE_RECORD_KEY) as IDBRequest<StashedShare | undefined>,
                );
                return record ?? null;
            } finally {
                db.close();
            }
        },
        async clear() {
            const db = await openShareDb();
            try {
                const tx = db.transaction(SHARE_TARGET_STORE, 'readwrite');
                tx.objectStore(SHARE_TARGET_STORE).delete(SHARE_RECORD_KEY);
                await new Promise<void>((resolve, reject) => {
                    tx.oncomplete = () => resolve();
                    tx.onerror = () => reject(tx.error ?? new Error('Could not clear the shared photo'));
                    tx.onabort = () => reject(tx.error ?? new Error('Share clear was aborted'));
                });
            } finally {
                db.close();
            }
        },
    };
}

/** In-memory store for unit tests and for callers that inject their own persistence. */
export function createMemoryShareStore(): ShareTargetStore {
    let current: StashedShare | null = null;
    return {
        async save(record) {
            current = record;
        },
        async read() {
            return current;
        },
        async clear() {
            current = null;
        },
    };
}

let activeStore: ShareTargetStore = createIndexedDbShareStore();

export function setShareTargetStore(store: ShareTargetStore): void {
    activeStore = store;
}

export function getShareTargetStore(): ShareTargetStore {
    return activeStore;
}

export async function saveStashedShare(record: StashedShare, store: ShareTargetStore = activeStore): Promise<void> {
    await store.save(record);
}

export async function readStashedShare(store: ShareTargetStore = activeStore): Promise<StashedShare | null> {
    return store.read();
}

export async function clearStashedShare(store: ShareTargetStore = activeStore): Promise<void> {
    await store.clear();
}

async function readShareForm(request: Request): Promise<StashedShare> {
    try {
        const form = await request.formData();
        return await parseShareFormData(form);
    } catch {
        return { files: [], caption: '', savedAt: Date.now() };
    }
}

export async function handleShareTargetRequest(
    request: Request,
    store: ShareTargetStore = activeStore,
): Promise<Response> {
    const stashed = await readShareForm(request);
    await store.save(stashed);
    return Response.redirect(galleryShareRedirectUrl(request.url), 303);
}

type ShareFetchEvent = {
    request: Request;
    respondWith(response: Promise<Response> | Response): void;
};

/**
 * Register the share-target fetch handler. Only POST /share-target is claimed
 * so Workbox can still answer every other request.
 */
export function registerShareTargetFetch(
    target: { addEventListener(type: 'fetch', listener: (event: ShareFetchEvent) => void): void },
    store: ShareTargetStore = activeStore,
): void {
    target.addEventListener('fetch', (event) => {
        let url: URL;
        try {
            url = new URL(event.request.url);
        } catch {
            return;
        }
        if (event.request.method !== 'POST' || !isShareTargetPath(url.pathname)) return;
        event.respondWith(handleShareTargetRequest(event.request, store));
    });
}
