/**
 * Where a link inside an Ask ResNeo answer actually goes.
 *
 * Answers link three things and nothing else (`isRenderableHref`): a help
 * centre page, a dashboard page, or a YouTube video. The first two are web
 * paths, so they resolve against the WEB origin — never the API origin, which
 * is the same mistake the More tab's `webDashboardUrl` exists to avoid.
 *
 * A dashboard path is left as a dashboard path on purpose. When the model
 * gives an app client a dashboard link it is saying "this one is a web job"
 * (the prompt tells it to), so opening the web dashboard is the answer, not a
 * guess at the equivalent app screen.
 *
 * A dashboard link opens already signed in (AP-8): `assistantLinkNeedsSignIn` says so, and the
 * screen sends it through `useOpenWebDashboard`. Help and video links open as they are.
 */
import { webOrigin } from '@/lib/web/web-origin';

import { isRenderableHref } from './markdown';

/** Absolute URL for a link we allow, or null for one we do not. */
export function assistantLinkUrl(href: string): string | null {
  const target = href.trim();
  if (!isRenderableHref(target)) return null;
  if (target.startsWith('http')) return target;
  return `${webOrigin()}${target}`;
}

/** True for a video link, which is better handed to the YouTube app. */
export function isVideoLink(href: string): boolean {
  return /^https:\/\/(www\.)?(youtu\.be|youtube\.com)\//.test(href.trim());
}

/**
 * True for a link that opens the web dashboard (a bare `/dashboard` path, or that path on the web
 * origin), which the screen opens through the one-tap web sign-in (AP-8). Help pages need no
 * sign-in and videos are not ours.
 */
export function assistantLinkNeedsSignIn(href: string): boolean {
  const url = assistantLinkUrl(href);
  if (!url) return false;
  const path = url.startsWith(webOrigin()) ? url.slice(webOrigin().length) : url;
  return path === '/dashboard' || path.startsWith('/dashboard/') || path.startsWith('/dashboard?') || path.startsWith('/dashboard#');
}
