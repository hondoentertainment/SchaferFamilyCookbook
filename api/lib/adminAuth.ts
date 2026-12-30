import { timingSafeEqual } from 'node:crypto';
import admin from 'firebase-admin';

/** Constant-time UTF-8 string comparison to prevent timing side-channels on shared secrets. */
export function timingSafeStringEqual(a: string, b: string): boolean {
    const bufA = Buffer.from(a, 'utf8');
    const bufB = Buffer.from(b, 'utf8');
    if (bufA.length !== bufB.length) return false;
    return timingSafeEqual(bufA, bufB);
}

/** Extract the bearer token from an Authorization header, or null if absent/malformed. */
export function extractBearerToken(authHeader: string | string[] | undefined): string | null {
    if (typeof authHeader !== 'string') return null;
    const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
    const token = match?.[1]?.trim();
    return token || null;
}

/** Compare a single string header value against a configured server-only secret in constant time. */
export function matchesSecretHeader(
    headerValue: string | string[] | undefined,
    expectedSecret: string | undefined,
): boolean {
    if (!expectedSecret || typeof headerValue !== 'string' || !headerValue) return false;
    return timingSafeStringEqual(headerValue, expectedSecret);
}

export type FirebaseAdminAuthResult =
    | { ok: true }
    | { ok: false; status: 401 | 403 | 500; error: string };

/**
 * Verify a Firebase ID token and require the `admin === true` custom claim
 * (matching `src/services/firebaseCustodianAuth.ts`).
 */
export async function verifyFirebaseAdminToken(token: string): Promise<FirebaseAdminAuthResult> {
    if (!admin.apps.length) {
        return {
            ok: false,
            status: 500,
            error: 'Firebase Admin not initialized. Set FIREBASE_SERVICE_ACCOUNT or GOOGLE_APPLICATION_CREDENTIALS.',
        };
    }

    try {
        const decoded = await admin.auth().verifyIdToken(token);
        if (decoded.admin !== true) {
            return {
                ok: false,
                status: 403,
                error: 'Forbidden: custodian admin privileges required',
            };
        }
        return { ok: true };
    } catch {
        return {
            ok: false,
            status: 401,
            error: 'Invalid or expired authentication token. Please sign in again.',
        };
    }
}
