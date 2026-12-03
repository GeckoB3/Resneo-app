/**
 * ModifyBookingSheet's styles, kept apart so the sheet itself stays under its size limit.
 */
import { StyleSheet } from 'react-native';

import { fonts, radius, spacing } from '@/theme/index';

export const styles = StyleSheet.create({
  moveAllBox: {
    gap: spacing.xs,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    padding: spacing.md,
  },
  moveAllRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  moveAllLabel: {
    flex: 1,
  },
  // `flex: 1` + a `fill` Sheet: the form is long enough to exceed the sheet's
  // height, and a content-sized body pushes the pinned Save/Cancel row off the
  // bottom of the screen. The ScrollView must be the part that gives.
  //
  // `fill` Sheets supply no horizontal padding (they delegate it to the child),
  // so every pane pads itself to the standard sheet inset — otherwise the form
  // runs flush to the screen edges while the content-sized sheets beside it
  // (deposit, filters, take payment) sit inset, and Modify reads as too wide.
  body: {
    flex: 1,
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  headerBlock: {
    gap: spacing.xs,
  },
  scroll: {
    flex: 1,
  },
  scrollBody: {
    gap: spacing.lg,
    paddingBottom: spacing.sm,
  },
  fieldBlock: {
    gap: spacing.sm,
  },
  // The visit's OS time picker sits on its label's row, matching RescheduleSheet.
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  visitServiceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.base,
  },
  visitServiceMain: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  visitServiceBlock: {
    gap: spacing.xs,
  },
  visitServiceEdit: {
    gap: spacing.sm,
    paddingHorizontal: spacing.xs,
  },
  visitServiceEditToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    minHeight: 32,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  processingPanel: {
    gap: spacing.xs,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  addonGroup: {
    gap: spacing.sm,
  },
  addonGroupHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  addonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.base,
  },
  addonCheck: {
    width: 22,
    height: 22,
    borderRadius: radius.sm,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addonCheckMark: {
    fontSize: 13,
    fontFamily: fonts.bold,
    lineHeight: 16,
  },
  addonText: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  whenRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.base,
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  actionButton: {
    flex: 1,
  },
});
