#!/usr/bin/env node
/**
 * Upload an OTA update's bundles and source maps to Sentry, so errors from devices
 * running that update show real file names and lines.
 *
 * Run it straight after `eas update`, from the repo root, before anything else
 * rebuilds `dist/` (eas update exports the bundles and maps there):
 *
 *   npm run sentry:upload-ota
 *
 * Needs SENTRY_AUTH_TOKEN: an organisation token from Sentry (Settings, Auth
 * Tokens). Put it in your shell, or in `.env.sentry-build-plugin` at the repo root
 * as `SENTRY_AUTH_TOKEN=...` (git ignores every `.env*` file).
 * Sentry's own uploader reads that file with `dotenv`, which Expo no longer brings in, so it is a
 * dev dependency here; without it the run said the token was not set (3 Dec 2026). The org, project and
 * region default to ResNeo's; the environment overrides them.
 *
 * Matching is by debug ID (metro.config.js), so a map only ever decodes the bundle
 * it was built with, whatever the release name says.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const distDir = process.argv[2] ?? 'dist';

if (!existsSync(distDir) || !readdirSync(distDir, { recursive: true }).some((f) => String(f).endsWith('.map'))) {
  console.error(`No source maps in ${distDir}/. Run this straight after \`eas update\`, which exports them there.`);
  process.exit(1);
}

const env = {
  ...process.env,
  SENTRY_ORG: process.env.SENTRY_ORG ?? 'resneo',
  SENTRY_PROJECT: process.env.SENTRY_PROJECT ?? 'react-native',
  SENTRY_URL: process.env.SENTRY_URL ?? 'https://de.sentry.io',
};

const uploader = path.join(
  path.dirname(require.resolve('@sentry/react-native/package.json')),
  'scripts',
  'expo-upload-sourcemaps.js',
);
const result = spawnSync(process.execPath, [uploader, distDir], { env, stdio: 'inherit' });
process.exit(result.status ?? 1);
