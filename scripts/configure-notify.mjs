#!/usr/bin/env node
/**
 * Audit (and optionally bootstrap) the optional server-only NOTIFY_SECRET
 * for ops/server-to-server calls to /api/notify and /api/recipe-of-the-week.
 *
 * Browser admin calls authenticate with Firebase custodian ID tokens (`admin: true`)
 * and must NEVER use a client-exposed VITE_NOTIFY_SECRET.
 *
 * Usage:
 *   npm run configure:notify
 *   npm run configure:notify -- --generate   # print a random server-only secret to set on Vercel
 *   npm run configure:notify -- --apply      # generate + set server-only NOTIFY_SECRET on Vercel production
 */
import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadLocalOpsEnv } from './load-local-env.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
loadLocalOpsEnv(root);

const generate = process.argv.includes('--generate');
const apply = process.argv.includes('--apply');

function run(cmd, args, input) {
    const r = spawnSync(cmd, args, {
        encoding: 'utf8',
        shell: true,
        input,
    });
    return { status: r.status ?? 1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

function listVercelEnv() {
    const r = spawnSync('npx', ['vercel', 'env', 'ls'], { encoding: 'utf8', shell: true });
    if (r.status !== 0) return null;
    return r.stdout ?? '';
}

function setVercelEnv(name, value) {
    run('npx', ['vercel', 'env', 'rm', name, 'production', '--yes']);
    return run('npx', ['vercel', 'env', 'add', name, 'production'], `${value}\n`);
}

console.log('Push notify configuration\n');
console.log('ℹ️  Browser admin calls authenticate via Firebase custodian ID tokens (admin: true).');

const hasServer = !!process.env.NOTIFY_SECRET?.trim();

const vercelList = listVercelEnv();
const vercelNames = vercelList
    ? new Set(
          vercelList
              .split('\n')
              .map((line) => line.trim().split(/\s+/)[0])
              .filter((name) => name && /^[A-Z0-9_]+$/.test(name)),
      )
    : null;
const onVercel = vercelNames?.has('NOTIFY_SECRET') ?? false;
const deprecatedClientVarOnVercel = vercelNames?.has('VITE_NOTIFY_SECRET') ?? false;

if (deprecatedClientVarOnVercel) {
    console.log('⚠️  Deprecated VITE_NOTIFY_SECRET is still set on Vercel — remove it and rotate NOTIFY_SECRET:');
    console.log('   npx vercel env rm VITE_NOTIFY_SECRET production preview development --yes');
}

if (hasServer) {
    console.log('✅ Server-only NOTIFY_SECRET is set locally');
} else if (onVercel) {
    console.log('✅ Server-only NOTIFY_SECRET configured on Vercel (local copy optional)');
} else {
    console.log('ℹ️  Server-only NOTIFY_SECRET not set (optional — only needed for ops/CLI calls; browser admin uses Firebase ID tokens)');
}

const fcm = [
    'VITE_FIREBASE_MESSAGING_SENDER_ID',
    'VITE_FIREBASE_APP_ID',
    'VITE_FCM_VAPID_KEY',
].filter((k) => !process.env[k]?.trim());

if (fcm.length === 0) {
    console.log('✅ FCM client vars present (device tokens can register)');
} else {
    console.log('\nℹ️  FCM optional (needed for push delivery to devices):');
    for (const k of fcm) console.log(`   - ${k}`);
    console.log('   See docs/FIREBASE_PUSH_NOTIFICATIONS.md');
}

if (generate) {
    const secret = randomBytes(24).toString('base64url');
    console.log('\n── Generated server-only NOTIFY_SECRET (do not prefix with VITE_) ──');
    console.log(secret);
    console.log('\nVercel CLI (production):');
    console.log('  npx vercel env add NOTIFY_SECRET production');
    console.log('\nOr: npm run configure:notify -- --apply');
    console.log('\nThen redeploy production.');
} else if (apply) {
    const secret = hasServer ? process.env.NOTIFY_SECRET.trim() : randomBytes(24).toString('base64url');
    console.log('\nApplying server-only NOTIFY_SECRET to Vercel production…');
    const add = setVercelEnv('NOTIFY_SECRET', secret);
    if (add.status !== 0) {
        console.error('Failed to set NOTIFY_SECRET:', add.stderr || add.stdout);
        process.exit(add.status);
    }
    if (deprecatedClientVarOnVercel) {
        run('npx', ['vercel', 'env', 'rm', 'VITE_NOTIFY_SECRET', 'production', '--yes']);
        console.log('🧹 Removed deprecated VITE_NOTIFY_SECRET from Vercel production.');
    }
    console.log('✅ Server-only NOTIFY_SECRET set on Vercel production.');
    console.log('Redeploy: npx vercel deploy --prod --yes');
    process.exit(0);
}

process.exit(deprecatedClientVarOnVercel ? 1 : 0);
