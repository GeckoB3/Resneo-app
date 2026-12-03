/**
 * How far text may grow with the phone's text size setting (web UX review AX-8).
 *
 * Text used to stop at 130% everywhere, so an owner with low vision who set a large text size got
 * little from it. Text in lists, forms and sheets now grows to twice its size, where rows and
 * fields grow with it. Only layouts whose size is fixed keep the old cap: the diary's time gutter,
 * column headers and appointment bars (their text is planned to fit a bar's measured width), the
 * week and month grids, segmented controls, avatars and the tab bar labels. Those opt in with
 * `<Text fixedLayout>` or by wrapping a region in `FixedTextScale` (`components/ui/Text.tsx`).
 */

/** Text in lists, forms, sheets and buttons: up to twice its size. */
export const DEFAULT_FONT_SCALE_MAX = 2;

/** Text inside a fixed-size layout (diary grid, segmented control, tab bar): up to 130%. */
export const FIXED_LAYOUT_FONT_SCALE = 1.3;
