/**
 * Three words for working with other businesses, and only three (UX audit CO-8): "collective" for
 * the group, "shared booking page" for its page, "linked businesses" for the links. One idea had
 * six names, so a member on a phone and a host on a laptop could not tell they were looking at the
 * same thing. This refuses the retired ones anywhere a person can read or hear them. The web has
 * the same check over its own screens.
 *
 * Search words are let through: people still type the old names, and those words are never shown.
 */
import * as ts from 'typescript';

// The Node built-ins this test needs, with local shapes rather than widening every other file's
// global types (as `lib/api/raw-fetch-guard.test.ts` does).
declare const __dirname: string;
declare function require(id: string): unknown;
interface Entry {
  name: string;
  isDirectory: () => boolean;
}
const { readFileSync, readdirSync } = require('fs') as {
  readFileSync: (file: string, encoding: string) => string;
  readdirSync: (dir: string, options: { withFileTypes: true }) => Entry[];
};
const { join, relative } = require('path') as {
  join: (...parts: string[]) => string;
  relative: (from: string, to: string) => string;
};

const ROOT = join(__dirname, '..', '..');
const SCANNED = ['app', 'components', 'lib', 'providers'];

const RETIRED =
  /combined (?:booking )?page|(?:collective|collective['\u2019]s) (?:booking )?page|(?:business|venue) collective|linked accounts?|linked-account(?![-\w])|account links?\b|(?<!-)\bshared page\b/i;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : sourceFiles(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$|\.d\.ts$/.test(entry.name) ? [path] : [];
  });
}

/** The words in a file that end up on a screen: its strings and the text between its tags. */
function wordsIn(file: string, text: string): { line: number; words: string }[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const out: { line: number; words: string }[] = [];
  const take = (node: ts.Node, words: string) => {
    out.push({ line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1, words: words.replace(/\s+/g, ' ') });
  };
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return;
    if (ts.isPropertyAssignment(node)) {
      // More's and Search's own index of the words people type.
      if (/keywords$/i.test(node.name.getText())) return;
      visit(node.initializer);
      return;
    }
    if (ts.isTemplateExpression(node)) {
      // Read as a person would: a name goes in each gap.
      take(node, node.head.text + node.templateSpans.map((span) => `Aura${span.literal.text}`).join(''));
      node.templateSpans.forEach((span) => visit(span.expression));
      return;
    }
    if (ts.isStringLiteralLike(node) || ts.isJsxText(node)) take(node, node.text);
    ts.forEachChild(node, visit);
  };
  visit(source);
  return out;
}

function retiredWords(file: string, text: string): string[] {
  // Most files name none of them even in a comment, and are not worth parsing.
  if (!RETIRED.test(text.replace(/\s+/g, ' '))) return [];
  return wordsIn(file, text)
    .filter(({ words }) => RETIRED.test(words))
    .map(({ line, words }) => `${relative(ROOT, file).split('\\').join('/')}:${line} ${words.trim().slice(0, 140)}`);
}

describe('the words for working with other businesses', () => {
  it('uses "collective", "shared booking page" and "linked businesses", and none of the retired names', () => {
    const found = SCANNED.flatMap((dir) => sourceFiles(join(ROOT, dir))).flatMap((file) =>
      retiredWords(file, readFileSync(file, 'utf8')),
    );
    expect(found).toEqual([]);
  });

  it('sees the retired names wherever they would be read, and not in comments or search words', () => {
    const file = join(ROOT, 'app', 'example.tsx');
    const bad = [
      `const a = 'Manage combined page';`,
      `const a = <Text>Open the combined{'\\n'} booking page</Text>;`.replace("{'\\n'} ", '\n  '),
      'const a = `The collective page for ${name}`;',
      `const a = "Create a business collective";`,
      `const a = 'Change it in Linked Accounts';`,
      `const a = 'Your account links stay';`,
      `const a = 'No shared page with them';`,
    ];
    for (const text of bad) expect(retiredWords(file, text)).toHaveLength(1);
    const good = [
      `// The combined page`,
      `const a = { keywords: ['combined page', 'linked accounts'] };`,
      'const a = `Clients land on the ${collective} page`;',
      `const a = 'the {collective} page, a shared booking page';`,
      `const a = '/dashboard/linked-accounts?review=1';`,
      `import { x } from '@/lib/linked accounts';`,
    ];
    for (const text of good) expect(retiredWords(file, text)).toEqual([]);
  });
});
