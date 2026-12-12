import { useState } from 'react';

import { ImportBanner } from '@/components/import/ImportParts';
import { TreatmentRecordsSwitchOnSheet } from '@/components/treatment-records/TreatmentRecordsSwitchCard';
import { Text } from '@/components/ui/Text';
import { notesNoticeLines, notesNoticeTitle, type NotesKinds } from '@/lib/import/notes-notice-copy';
import { useTreatmentRecordsSwitchState } from '@/lib/queries/useTreatmentRecords';

/**
 * Where colour and service notes, and clients' alerts, will go (web `ImportTreatmentNotesNotice`; web
 * review P4): treatment records when they are on, otherwise staff notes, with the switch beside it.
 */
export function TreatmentNotesCard({ kinds }: { kinds: NotesKinds }) {
  const state = useTreatmentRecordsSwitchState();
  const [open, setOpen] = useState(false);
  if (state.isLoading) return null;

  const on = state.data?.treatment_records_enabled;
  const off = on === false;
  return (
    <>
      <ImportBanner
        tone="info"
        title={notesNoticeTitle(kinds)}
        testID="import-treatment-notes"
        action={off ? { label: 'Switch on treatment records', onPress: () => setOpen(true) } : undefined}>
        {notesNoticeLines(kinds, on ? 'on' : off ? 'off' : 'unknown').map((line) => (
          <Text key={line} variant="bodySmall">
            {line}
          </Text>
        ))}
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
