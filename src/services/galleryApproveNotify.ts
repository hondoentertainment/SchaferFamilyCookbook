import { normalizeContributorName } from '../constants/taxonomy';
import type { GalleryItem } from '../types';
import { getCustodianIdToken } from './firebaseCustodianAuth';

/**
 * Notify the uploader (when they have push enabled) that their gallery photo was approved.
 * No-op when no custodian is signed in with Firebase Auth or FCM is not configured.
 */
export async function notifyGalleryApproved(item: GalleryItem): Promise<void> {
    let idToken: string | null;
    try {
        idToken = await getCustodianIdToken();
    } catch (err) {
        console.warn('Gallery approve notify auth error:', err);
        return;
    }
    if (!idToken) return;

    const contributor = normalizeContributorName(item.contributor);
    const caption = item.caption?.trim() || 'Your memory';

    try {
        const resp = await fetch('/api/notify', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({
                title: 'Your photo is live!',
                body: `"${caption}" is now in the family gallery.`,
                userName: contributor,
            }),
        });
        if (!resp.ok) {
            console.warn('Gallery approve notify failed:', resp.status);
        }
    } catch (err) {
        console.warn('Gallery approve notify error:', err);
    }
}
