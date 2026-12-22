import { AddonsStep } from '@/components/booking-wizard/AddonsStep';
import { VariantStep } from '@/components/booking-wizard/VariantStep';
import type { AppointmentCatalogVariant, AppointmentServiceOption } from '@/types/appointment-catalog';

/**
 * A service after the first in a multi-service visit (web 2026-09-02's
 * `chainExtras`): its own option, variant and add-on choices, collected in turn
 * before the times. The first ticked service stays `selectedService`, so the
 * single-service code keeps working unchanged.
 */
export type ChainExtra = {
  option: AppointmentServiceOption;
  variant: AppointmentCatalogVariant | null;
  addonIds: string[];
  durationOverride: number | null;
};

/** Where the chain-options step is in its walk over the extras. */
export type ChainCursor = { index: number; phase: 'variant' | 'addons' };

/** What an extra still has to ask for; null when nothing. */
function chainExtraFirstPhase(extra: ChainExtra): 'variant' | 'addons' | null {
  if ((extra.option.variants ?? []).length > 0) return 'variant';
  if ((extra.option.addonGroups ?? []).length > 0) return 'addons';
  return null;
}

/** The first extra from `from` that has options to collect, with its first phase. */
export function nextChainCursor(extras: ChainExtra[], from: number): ChainCursor | null {
  for (let i = from; i < extras.length; i += 1) {
    const phase = chainExtraFirstPhase(extras[i]!);
    if (phase) return { index: i, phase };
  }
  return null;
}

/**
 * The extras' options, asked in turn (first extra first) before the times: the
 * same variant / add-ons steps, pointed at the extra under the cursor.
 */
export function ChainOptionsStep({
  extras,
  cursor,
  onUpdate,
  onMove,
}: {
  extras: ChainExtra[];
  cursor: ChainCursor;
  onUpdate: (index: number, patch: Partial<ChainExtra>) => void;
  /** The next question, or null when the last extra has been asked. */
  onMove: (next: ChainCursor | null) => void;
}) {
  const extra = extras[cursor.index];
  if (!extra) return null;
  const moveOn = () =>
    onMove(
      cursor.phase === 'variant' && (extra.option.addonGroups ?? []).length > 0
        ? { index: cursor.index, phase: 'addons' }
        : nextChainCursor(extras, cursor.index + 1),
    );
  return cursor.phase === 'variant' ? (
    <VariantStep
      key={`chain-variant-${cursor.index}`}
      serviceName={extra.option.serviceName}
      variants={extra.option.variants ?? []}
      selected={extra.variant}
      initialDurationOverride={extra.durationOverride}
      onSelect={(variant) => onUpdate(cursor.index, { variant })}
      onContinue={(customDuration) => {
        onUpdate(cursor.index, { durationOverride: customDuration });
        moveOn();
      }}
    />
  ) : (
    <AddonsStep
      key={`chain-addons-${cursor.index}`}
      serviceName={extra.option.serviceName}
      groups={extra.option.addonGroups ?? []}
      value={extra.addonIds}
      onChange={(ids) => onUpdate(cursor.index, { addonIds: ids })}
      onContinue={moveOn}
    />
  );
}
