import { useEffect, useMemo, useRef, useState } from 'react';

import type { EmbedAccentField } from '@/components/bookingPage/EmbedAndQrSection';
import { normalizeEmbedAccentHex } from '@/lib/embed/embedSnippet';
import { useUpdateVenue } from '@/lib/queries/useVenueSettings';
import type { VenueBootstrap } from '@/types/venue';

/**
 * The website embed's accent colour: one setting of the business, the same whichever page the embed
 * shows, so the Booking page screen and Manage Collective both edit it here.
 *
 * Saves on its own (web WidgetSection's debounce-and-save): when the normalised value differs from
 * the last one stored, so typing "#" and then six digits saves once and a cleared field saves ''.
 * Half-typed colours are not saved.
 */
export function useEmbedAccent(
  venue: Pick<VenueBootstrap, 'id' | 'embed_accent_colour'> | null,
  { canSave }: { canSave: boolean },
): EmbedAccentField {
  const updateVenue = useUpdateVenue();
  const [value, setValue] = useState('');
  const [status, setStatus] = useState<EmbedAccentField['status']>('idle');
  /** What the server holds, or null until the business has loaded. */
  const lastSaved = useRef<string | null>(null);
  // "Accent colour saved." fades after 2.5 s, as on the web, so it never reads as stale.
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (idleTimer.current) clearTimeout(idleTimer.current);
    },
    [],
  );

  // Seeded once per business: a background refetch brings the same id, so what is being typed stays.
  useEffect(() => {
    if (!venue) return;
    const seeded = normalizeEmbedAccentHex(venue.embed_accent_colour) ?? '';
    // eslint-disable-next-line react-hooks/set-state-in-effect -- seed local form state when the venue loads
    setValue(seeded);
    lastSaved.current = seeded;
    setStatus('idle');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [venue?.id]);

  const normalized = normalizeEmbedAccentHex(value);
  const invalid = value.trim() !== '' && normalized === null;

  useEffect(() => {
    if (!canSave || !venue || lastSaved.current === null || invalid) return;
    const next = normalized ?? ''; // '' clears it
    if (next === lastSaved.current) return;
    const handle = setTimeout(() => {
      setStatus('saving');
      updateVenue
        .mutateAsync({ embed_accent_colour: next })
        .then(() => {
          lastSaved.current = next;
          setStatus('saved');
          if (idleTimer.current) clearTimeout(idleTimer.current);
          idleTimer.current = setTimeout(() => setStatus('idle'), 2500);
        })
        .catch(() => setStatus('error'));
    }, 700);
    return () => clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [normalized, invalid, canSave]);

  return useMemo<EmbedAccentField>(
    () => ({
      value,
      normalized,
      invalid,
      status,
      onChange: (v: string) => {
        setValue(v.replace(/[^a-fA-F0-9#]/g, '').slice(0, 7));
        setStatus('idle');
      },
      onReset: () => setValue(''),
    }),
    [value, normalized, invalid, status],
  );
}
