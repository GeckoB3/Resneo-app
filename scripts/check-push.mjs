#!/usr/bin/env node
/**
 * `npm run check:push`: the app's CI checks, run locally before a push (codebase health review,
 * 5 Dec 2026, item 5.2). Mirrors `.github/workflows/ci.yml`:
 *
 *   1. lint at the CI warning ceiling (read from ci.yml, so the two never drift);
 *   2. the Expo web export that generates the typed-route types `tsc` needs (to a throwaway folder,
 *      deleted afterwards: it is not gitignored);
 *   3. tsc --noEmit;
 *   4. jest --ci.
 *
 * Stops at the first failure and says which step failed. Each CI run costs about 33 minutes of the
 * monthly Actions budget, so a red push is worth catching here.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXPORT_DIR = '.expo-typecheck-export';

function lintCeiling() {
  const ci = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'ci.yml'), 'utf8');
  const match = /--max-warnings=(\d+)/.exec(ci);
  if (!match) throw new Error('Could not find --max-warnings in .github/workflows/ci.yml');
  return match[1];
}

function run(label, command, args, env = {}) {
  console.log(`\n=== ${label}: ${command} ${args.join(' ')}`);
  const started = Date.now();
  const result = spawnSync(command, args, {
    cwd: ROOT,
    stdio: 'inherit',
    // npm and npx are .cmd files on Windows.
    shell: process.platform === 'win32',
    env: { ...process.env, ...env },
  });
  const seconds = Math.round((Date.now() - started) / 1000);
  if (result.status !== 0) {
    console.error(`\ncheck:push FAILED at "${label}" (${seconds} s). Fix it before pushing.`);
    return false;
  }
  console.log(`=== ${label}: passed (${seconds} s)`);
  return true;
}

function removeExport() {
  fs.rmSync(path.join(ROOT, EXPORT_DIR), { recursive: true, force: true });
}

let ok = false;
try {
  ok =
    run('Lint', 'npm', ['run', 'lint', '--', `--max-warnings=${lintCeiling()}`]) &&
    // The same dummy public env as CI: Supabase only throws when the client is first used.
    run('Generate Expo types', 'npx', ['expo', 'export', '--platform', 'web', '--output-dir', EXPORT_DIR], {
      EXPO_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
      EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'dummy-anon-key',
      EXPO_PUBLIC_API_URL: 'https://example.com',
    }) &&
    run('Typecheck', 'npm', ['run', 'typecheck']) &&
    run('Test', 'npm', ['test', '--', '--ci']);
} finally {
  removeExport();
}

if (ok) console.log('\ncheck:push passed: lint, Expo types, typecheck and tests, as CI runs them.');
process.exit(ok ? 0 : 1);
