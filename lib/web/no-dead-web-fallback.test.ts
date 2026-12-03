/**
 * No web link falls back to `app.resneo.com` (Phase 4 follow-up; AP-4 for the older name). That
 * host does not resolve, so a build without `EXPO_PUBLIC_WEB_URL` shared booking links, QR codes and
 * collective addresses that led nowhere. Every web link the app builds goes through `webOrigin()`
 * (`lib/web/web-origin.ts`), whose one fallback is the public site.
 */
// The project has no `@types/node` (it is an Expo app); see lib/big-files.test.ts.
declare const __dirname: string;
const { readdirSync, readFileSync, statSync } = require('fs') as {
  readdirSync: (p: string) => string[];
  readFileSync: (p: string, e: string) => string;
  statSync: (p: string) => { isDirectory: () => boolean };
};
const { join, relative, sep } = require('path') as {
  join: (...p: string[]) => string;
  relative: (from: string, to: string) => string;
  sep: string;
};

const ROOT = join(__dirname, '..', '..');
const DIRS = ['app', 'components', 'lib', 'providers', 'modules'];
const DEAD_HOST = /app\.resneo\.com/;

function sources(): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      if (name === 'node_modules' || name.startsWith('.')) continue;
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.(ts|tsx)$/.test(name) && !/\.(test|spec)\.[a-z]+$/.test(name)) out.push(path);
    }
  };
  for (const dir of DIRS) walk(join(ROOT, dir));
  return out;
}

it('no source file outside lib/web names the dead app.resneo.com host', () => {
  const offenders = sources()
    .map((path) => relative(ROOT, path).split(sep).join('/'))
    .filter((path) => !path.startsWith('lib/web/'))
    .filter((path) => DEAD_HOST.test(readFileSync(join(ROOT, path), 'utf8')));
  expect(offenders).toEqual([]);
});
