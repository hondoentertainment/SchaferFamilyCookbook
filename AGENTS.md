# AGENTS.md

Guidelines and local verification commands for contributors and coding agents working in `SchaferFamilyCookbook`.

## Package Manager & Runtime

- Node.js: `22` (matches `.github/workflows/ci.yml`)
- Package manager: `npm` (`npm ci` installs dependencies, runs `postinstall` to sync recipe data for `api/`, and activates Husky git hooks via `prepare`)

## Local Verification Commands (CI Parity)

Run these commands locally before pushing to match `.github/workflows/ci.yml`:

| Check            | Command                                                                                |
| ---------------- | -------------------------------------------------------------------------------------- |
| Format check     | `npm run format:check`                                                                 |
| Auto-format      | `npm run format`                                                                       |
| Lint             | `npm run lint`                                                                         |
| Typecheck        | `npm run type-check`                                                                   |
| Unit tests       | `npm run test:coverage` (or `npm run test:run` without coverage)                       |
| Build            | `npm run build`                                                                        |
| Bundle size      | `npm run test:bundle-size`                                                             |
| Bundled images   | `npm run images:verify`                                                                |
| Dependency audit | `npm audit --audit-level=critical`                                                     |
| Full CI bundle   | `npm run ci`                                                                           |
| E2E tests        | `npm run test:e2e -- --project=chromium` (requires Firestore and Storage emulators)    |
| Firestore rules  | `firebase emulators:exec --only firestore --project demo-schafer "npm run test:rules"` |

## Pre-commit Hooks

- Husky runs `.husky/pre-commit`, which executes `npx lint-staged`.
- Staged TypeScript files in `src/` and `api/` are formatted with Prettier and checked with ESLint (`--max-warnings 0`).
- Other staged files supported by Prettier are formatted automatically.
- Do not bypass hooks with `--no-verify` unless explicitly requested.
