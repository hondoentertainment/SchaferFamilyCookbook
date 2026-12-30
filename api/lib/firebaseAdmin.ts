import admin from 'firebase-admin';

/**
 * Ensures the default Firebase Admin SDK app is initialized once.
 * Returns true if an Admin app is ready, false otherwise.
 */
export function ensureFirebaseAdmin(): boolean {
    if (admin.apps.length > 0) {
        return true;
    }

    const rawServiceAccount = process.env.FIREBASE_SERVICE_ACCOUNT;
    if (rawServiceAccount) {
        try {
            const serviceAccount = JSON.parse(rawServiceAccount) as admin.ServiceAccount & {
                project_id?: string;
            };
            if (serviceAccount.project_id) {
                admin.initializeApp({
                    credential: admin.credential.cert(serviceAccount),
                });
            }
        } catch (error) {
            console.error(
                'Invalid FIREBASE_SERVICE_ACCOUNT JSON; Firebase Admin not initialized.',
                error,
            );
        }
    } else if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
        // GOOGLE_APPLICATION_CREDENTIALS points to a credentials file on disk
        admin.initializeApp();
    }

    return admin.apps.length > 0;
}
