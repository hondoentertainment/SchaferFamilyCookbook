# Firebase security (production)

## Model: public read, community append, custodian moderate

The hosted app uses Firestore and Storage with:

- **Read:** public (`allow read: if true`) — anyone with the site URL can view recipes, gallery, trivia, contributors, history, and config used by the client.
- **Gallery append:** family members signed in with Firebase Auth (non-custodians sign in via **Anonymous Auth** automatically; custodians via **Google Sign-In**) may **create** gallery items (Firestore + Storage `gallery/*`) with validated shape, size (< 25 MB), and an explicit raster/video MIME allowlist (`image/jpeg`, `image/png`, `image/webp`, `image/heic`, `image/heif`, `image/gif`, `video/mp4`, `video/quicktime`, `video/webm` — active formats like `image/svg+xml` are blocked). Community uploads — including Take a photo, Choose from library, and the Android share sheet — are stored as **`status: 'pending'`** until a custodian approves. Admin uploads may go live immediately as **`approved`**. They cannot edit or delete existing items.
- **User preferences (`userPrefs/{userId}`):** writes require Firebase Authentication and UID ownership (`request.auth.uid == userId`), with the chosen family display name stored in `displayName`. Returning visitors migrate legacy display-name-slug docs into their UID document on first load.
- **Write (other collections + gallery moderation):** Firebase Authentication users with **custom claim** `admin: true` (set via Admin SDK) — full create/update/delete on recipes, gallery edits/deletes, trivia, etc.

The **name-based “login”** in the app controls UI attribution (`displayName` / contributor name), while **Firebase Anonymous Auth** provides a per-visitor `request.auth.uid` for gallery uploads and `userPrefs/{uid}` ownership. **Cloud writes** for recipes/trivia/moderation still require the custodian to use **Sign in with Google** under **Profile → Admin tools** so requests carry a valid ID token with the `admin` claim.

**Server** code using the **Firebase Admin SDK** (notify, recipe of the week, admin claim) bypasses Security Rules. Gallery photos from the app do not.

## One-time setup (project owner)

1. **Firebase Console → Authentication → Sign-in method:** enable **Anonymous** (required before deploying the stricter Storage & `userPrefs` rules so community gallery uploads and `userPrefs` sync succeed) and **Google** (for custodians). Add **authorized domains** (e.g. `localhost`, your Vercel domain, `*.github.io` if using GitHub Pages).
2. **Enable Firebase Storage** (if not already): [Console → Storage → Get started](https://console.firebase.google.com/project/schafer-cookbook/storage). Community gallery uploads store files under `gallery/*`.
3. **Deploy rules** (from repo root):

   ```bash
   npm run deploy:firebase-rules
   ```

   Or: `firebase deploy --only firestore:rules,storage:rules --project schafer-cookbook`

4. Custodian signs in on the site with **Sign in with Google (custodian)** once.
5. In **Authentication → Users**, copy their **User UID**.
6. Grant the claim (same service account JSON you use for Vercel Admin SDK / notify):

   ```bash
   FIREBASE_SERVICE_ACCOUNT='<paste-json-one-line>' npm run admin:set-claim -- <UID>
   ```

7. Ask the custodian to **sign out** of Google (Admin tools) and **sign in again** (or wait up to ~1 hour for token refresh) so the new claim appears in the ID token.

## Optional hardening

- **App Check** — reduce abuse of your client Firebase config. Set `VITE_FIREBASE_APP_CHECK_SITE_KEY` (reCAPTCHA v3 site key) on Vercel Production (the app initializes App Check in production builds when this var is present), and enable **App Check enforcement** for both **Cloud Firestore** and **Cloud Storage** in the Firebase Console.
- **Tighter read** — e.g. hide `config/settings` from anonymous users if that document starts holding private fields.

## Related

- `firebase/firestore.rules`, `firebase/storage.rules`
- `api/gemini.ts` — rate limiting per IP on Vercel
- `src/pwa/shareTarget.ts` — Android share-to-gallery handoff (stays pending)

## CI / Emulator testing

- **Emulator-based rules tests in CI** — **shipped**. `.github/workflows/ci.yml` defines a dedicated `firestore-rules` job (after the main `ci` build) that boots the Firestore and Storage emulators via `firebase emulators:exec --only firestore,storage --project demo-schafer` and runs `npm run test:rules` (Vitest config `vitest.rules.config.ts`) against them. Every push to `main`/`master` and every PR exercises both `firebase/firestore.rules.test.ts` and `firebase/storage.rules.test.ts`, so a rules change that breaks public-read / UID-ownership / MIME-allowlist / admin-write contracts will fail CI before merge.
- **Coverage today** — the `test:rules` suite covers Firestore (`recipes`, `gallery`, `userPrefs` UID ownership, `trivia`, `contributors`, `history`, `triviaScores`, `recipe_versions`, `fcm_tokens`, `analytics_events`) and Storage (`gallery` auth + explicit raster/video MIME allowlist excluding `image/svg+xml`, public reads, admin-only deletes, and admin-only `recipes` writes).
- **Known gaps / room to grow** — collection-specific edge cases can continue to grow (e.g. rate-limited fields on `triviaScores`, deeper validation for nested `userPrefs` arrays such as collections and meal plans). Add cases here when you change a rule.
- **Deploying Firestore rules** — Custodians should run `firebase deploy --only firestore:rules` (with the correct `--project`) deliberately: confirm the diff matches intent, avoid deploying from stale checkouts, and coordinate if multiple people touch rules. Storage rules: `firebase deploy --only storage:rules`.
- **Source of truth** — Review and edit `firebase/firestore.rules` (and `firebase/storage.rules`) in the repo before deploy; keep production aligned with what is merged. CI failure on the `firestore-rules` job is a hard block — fix the rule or the test before deploying.
