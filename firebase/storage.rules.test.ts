import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    assertFails,
    assertSucceeds,
    initializeTestEnvironment,
    type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { deleteObject, getBytes, ref, uploadBytes } from 'firebase/storage';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

const __dirname = dirname(fileURLToPath(import.meta.url));
const RULES = readFileSync(resolve(__dirname, 'storage.rules'), 'utf8');

let env: RulesTestEnvironment;

beforeAll(async () => {
    env = await initializeTestEnvironment({
        projectId: 'demo-schafer',
        storage: {
            rules: RULES,
        },
    });
}, 120_000);

afterAll(async () => {
    await env.cleanup();
});

beforeEach(async () => {
    await env.clearStorage();
});

describe('storage.rules (emulator)', () => {
    function adminStorage() {
        return env
            .authenticatedContext('custodian1', {
                firebase: {
                    sign_in_provider: 'custom',
                },
                admin: true,
            })
            .storage();
    }

    it('denies unauthenticated uploads to /gallery/', async () => {
        const anon = env.unauthenticatedContext().storage();
        const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
        await assertFails(
            uploadBytes(ref(anon, 'gallery/unauth.jpg'), bytes, {
                contentType: 'image/jpeg',
            }),
        );
    });

    it('denies authenticated image/svg+xml uploads to /gallery/marker-test.svg', async () => {
        const user = env.authenticatedContext('uid-alice').storage();
        const svgBytes = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
        await assertFails(
            uploadBytes(ref(user, 'gallery/marker-test.svg'), svgBytes, {
                contentType: 'image/svg+xml',
            }),
        );
    });

    it('denies authenticated non-allowlisted MIME types in /gallery/', async () => {
        const user = env.authenticatedContext('uid-alice').storage();
        const htmlBytes = new TextEncoder().encode('<html><script>alert(1)</script></html>');
        await assertFails(
            uploadBytes(ref(user, 'gallery/payload.html'), htmlBytes, {
                contentType: 'text/html',
            }),
        );
    });

    it('allows authenticated raster image and video uploads to /gallery/ and public reads', async () => {
        const user = env.authenticatedContext('uid-alice').storage();
        const sample = new Uint8Array([1, 2, 3, 4]);

        await assertSucceeds(
            uploadBytes(ref(user, 'gallery/photo.jpg'), sample, {
                contentType: 'image/jpeg',
            }),
        );
        await assertSucceeds(
            uploadBytes(ref(user, 'gallery/photo.png'), sample, {
                contentType: 'image/png',
            }),
        );
        await assertSucceeds(
            uploadBytes(ref(user, 'gallery/photo.webp'), sample, {
                contentType: 'image/webp',
            }),
        );
        await assertSucceeds(
            uploadBytes(ref(user, 'gallery/clip.mp4'), sample, {
                contentType: 'video/mp4',
            }),
        );

        const anon = env.unauthenticatedContext().storage();
        await assertSucceeds(getBytes(ref(anon, 'gallery/photo.jpg')));
    });

    it('denies non-admin deletes on /gallery/ and allows admin deletes', async () => {
        const user = env.authenticatedContext('uid-alice').storage();
        const sample = new Uint8Array([1, 2, 3, 4]);
        await assertSucceeds(
            uploadBytes(ref(user, 'gallery/delete-me.jpg'), sample, {
                contentType: 'image/jpeg',
            }),
        );

        await assertFails(deleteObject(ref(user, 'gallery/delete-me.jpg')));
        await assertSucceeds(deleteObject(ref(adminStorage(), 'gallery/delete-me.jpg')));
    });

    it('restricts /recipes/ writes to admins only', async () => {
        const user = env.authenticatedContext('uid-alice').storage();
        const sample = new Uint8Array([1, 2, 3, 4]);
        await assertFails(
            uploadBytes(ref(user, 'recipes/pie.jpg'), sample, {
                contentType: 'image/jpeg',
            }),
        );
        await assertSucceeds(
            uploadBytes(ref(adminStorage(), 'recipes/pie.jpg'), sample, {
                contentType: 'image/jpeg',
            }),
        );
    });
});
