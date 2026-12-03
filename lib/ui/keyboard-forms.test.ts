/**
 * Forms whose fields the keyboard could cover (web UX review AP-9, Phase 4). Each of these screens
 * used a plain ScrollView inside `<Screen scroll={false}>`, which does nothing for the keyboard on
 * Android: the app runs edge-to-edge, so the window no longer resizes, and the field being typed
 * into sat under the keyboard. They now render through `<Screen scroll keyboardAvoiding>`, which
 * pads the content by the keyboard's height and scrolls the focused field above it.
 *
 * Read from the source: rendering the four screens would mean mocking a dozen queries each, and
 * what matters is only which wrapper they use. `Screen`'s own keyboard behaviour is pinned in
 * `components/ui/Screen.test.tsx`, and the Communications save bar in
 * `app/(app)/manage/communications.bottom-bar.test.tsx`.
 */
// The project has no `@types/node` (it is an Expo app); see lib/big-files.test.ts.
declare const __dirname: string;
const { readFileSync } = require('fs') as { readFileSync: (p: string, e: string) => string };
const { join } = require('path') as { join: (...p: string[]) => string };

const ROOT = join(__dirname, '..', '..');

const SCREENS = [
  'app/(app)/support.tsx',
  'app/(app)/manage/account.tsx',
  'app/(app)/manage/compliance-settings.tsx',
  'app/(app)/manage/communications.tsx',
  // Already done before AP-9, kept here so it does not slip back.
  'app/(app)/manage/venue-profile.tsx',
];

/** Every `<Screen ...>` opening tag in the file, attributes included. */
function screenTags(source: string): string[] {
  const tags: string[] = [];
  const re = /<Screen\b/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(source))) {
    let depth = 0;
    let i = match.index + 1;
    for (; i < source.length; i += 1) {
      const ch = source[i];
      if (ch === '{') depth += 1;
      else if (ch === '}') depth -= 1;
      else if (ch === '>' && depth === 0) break;
    }
    tags.push(source.slice(match.index, i + 1));
  }
  return tags;
}

describe.each(SCREENS)('%s', (file) => {
  const source = readFileSync(join(ROOT, file), 'utf8');

  it('renders its form through a keyboard-avoiding scrolling Screen', () => {
    const forms = screenTags(source).filter((tag) => /\bkeyboardAvoiding\b/.test(tag));
    expect(forms.length).toBeGreaterThan(0);
    for (const tag of forms) {
      expect(tag).toMatch(/<Screen\s[^]*\bscroll\b(?!=\{false\})/);
    }
  });

  it('brings no ScrollView of its own that the keyboard would not reach', () => {
    expect(source).not.toMatch(/<ScrollView\b/);
  });
});
