import { useCallback, useEffect, useRef, useState } from 'react';

import { importErrorMessage, useImportApi } from '@/lib/import/api';
import type { BookingReference, ExtractResult, ListedOnly, ReferenceCatalog, ReferenceDefault, ServicesCheck } from '@/lib/import/types';

const LOAD_FAILED = 'We could not load your services. Please try again.';

/** Everything the Check your services step reads, and reading it again after a change (web `useServicesStep`). */
export function useServicesStep(sessionId: string, enabled: boolean) {
  const api = useImportApi();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [extract, setExtract] = useState<ExtractResult | null>(null);
  const [refs, setRefs] = useState<BookingReference[]>([]);
  const [staffFileIds, setStaffFileIds] = useState<ReadonlySet<string>>(new Set());
  const [resolved, setResolved] = useState(false);
  const [catalog, setCatalog] = useState<ReferenceCatalog | null>(null);
  const [check, setCheck] = useState<ServicesCheck | null>(null);
  const [defaults, setDefaults] = useState<Record<string, ReferenceDefault>>({});
  const [listedOnly, setListedOnly] = useState<ListedOnly[]>([]);

  const loadSession = useCallback(async () => {
    const data = await api.getSession(sessionId);
    const names = data.booking_references ?? [];
    setRefs(names);
    setResolved(data.session?.references_resolved === true);
    setStaffFileIds(new Set((data.files ?? []).filter((f) => f.file_type === 'staff').map((f) => f.id)));
    return names;
  }, [api, sessionId]);

  /** After a change: the names, the cards, and the services themselves when they changed too. */
  const reload = useCallback(
    async (servicesChanged = false) => {
      await Promise.all([
        loadSession(),
        api.servicesCheck(sessionId).then(setCheck),
        ...(servicesChanged ? [api.referenceCatalog(sessionId).then(setCatalog)] : []),
      ]);
    },
    [api, sessionId, loadSession],
  );

  /** Reads the files again, matches what it can, and loads the step. Choices already made are kept. */
  const start = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setExtract(await api.extractReferences(sessionId));
      const names = await loadSession();
      if (names.some((r) => !r.is_resolved)) {
        // Suggestions only: without them each name is matched by hand.
        await api.aiMapReferences(sessionId).catch(() => null);
      }
      const found = api.referenceDefaults(sessionId).catch(() => null);
      await reload(true);
      const got = await found;
      setDefaults(Object.fromEntries((got?.suggestions ?? []).map((s) => [s.reference_id, s])));
      setListedOnly(got?.listed_only ?? []);
    } catch (e) {
      setError(importErrorMessage(e, LOAD_FAILED));
    }
    setLoading(false);
  }, [api, sessionId, loadSession, reload]);

  // Once per visit: the read deletes the staged rows and writes them again.
  const started = useRef(false);
  useEffect(() => {
    if (!enabled || started.current) return;
    started.current = true;
    void start();
  }, [enabled, start]);

  return { api, loading, error, setError, extract, refs, staffFileIds, resolved, catalog, check, setCheck, defaults, listedOnly, start, reload };
}
