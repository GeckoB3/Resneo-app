import { useState } from 'react';

import { ImportBanner } from '@/components/import/ImportParts';
import { TreatmentRecordsSwitchOnSheet } from '@/components/treatment-records/TreatmentRecordsSwitchCard';
import { useTreatmentRecordsSwitchState } from '@/lib/queries/useTreatmentRecords';

/**
 * Where a booking file's colour and service notes will go (web `ImportTreatmentNotesNotice`; web
 * review P4): treatment records when they are on, otherwise staff notes, with the switch beside it.
 */
export function TreatmentNotesCard() {
  const state = useTreatmentRecordsSwitchState();
  const [open, setOpen] = useState(false);
  if (state.isLoading) return null;

  const on = state.data?.treatment_records_enabled;
  const off = on === false;
  return (
    <>
      <ImportBanner
        tone="info"
        title="Colour and service notes"
        testID="import-treatment-notes"
        action={off ? { label: 'Switch on treatment records', onPress: () => setOpen(true) } : undefined}>
        {on
          ? 'Each past appointment with colour or service notes becomes a treatment record, so every client has their formula history. The notes are also kept on each booking as staff notes, which clients never see.'
          : off
            ? 'Treatment records are switched off, so these notes will only be kept on each booking as staff notes, which clients never see. Switch treatment records on first to give every client a formula history they can find in one place.'
            : "These notes will be kept on each booking as staff notes, which clients never see. If your business uses treatment records, an admin can switch them on first so each past appointment's notes become a treatment record."}
      </ImportBanner>
      <TreatmentRecordsSwitchOnSheet
        visible={open}
        onClose={() => setOpen(false)}
        onSwitchedOn={() => {
          setOpen(false);
          void state.refetch();
        }}
      />
    </>
  );
}

/** A booking file maps colour or service notes, which can become treatment records. */
export function mapsTreatmentNotes(data: {
  files?: { id: string; file_type?: string | null }[];
  mappings?: { file_id: string; target_field: string | null; action?: string | null }[];
}): boolean {
  const bookingFiles = new Set((data.files ?? []).filter((f) => f.file_type === 'bookings').map((f) => f.id));
  return (data.mappings ?? []).some(
    (m) => bookingFiles.has(m.file_id) && m.action !== 'ignore' && (m.target_field === 'colour_notes' || m.target_field === 'service_notes'),
  );
}
