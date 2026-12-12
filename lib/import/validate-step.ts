/**
 * The Check your files step's words and rules. The server names and counts what the check found
 * (web `issue-groups.ts`); this keeps the choice labels and when the import may be approved.
 */
import type { IssueOverview } from '@/lib/import/types';

export type IssueDecision = 'skip' | 'update_existing' | 'import_anyway' | 'add_new';
export type DateFormatChoice = 'dd/MM/yyyy' | 'MM/dd/yyyy';

/** The two ways to read 03/04/2025, named without a country. */
export const DATE_FORMAT_OPTIONS: { value: DateFormatChoice; label: string }[] = [
  { value: 'dd/MM/yyyy', label: 'Day first (DD/MM/YYYY)' },
  { value: 'MM/dd/yyyy', label: 'Month first (MM/DD/YYYY)' },
];

/** What each choice on a row says. */
export const ISSUE_DECISION_LABELS: Record<string, string> = {
  import_anyway: 'Import anyway',
  skip: 'Leave this row out',
};

/** `{client}` and `{clients}` in the server's labels, in the business's own word. */
export function inClientWords(label: string, clientLabel: string): string {
  const word = clientLabel.toLowerCase();
  const text = label.replace(/\{clients\}/g, `${word}s`).replace(/\{client\}/g, word);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Whether "Review and approve" is open: checked, nothing undecided, and not already run. */
export function canApproveImport(state: {
  jobError: string | null;
  busy: boolean;
  started: boolean;
  overview: Pick<IssueOverview, 'existing_undecided' | 'setup_missing'> | null;
}): boolean {
  return (
    state.overview !== null &&
    !state.jobError &&
    !state.busy &&
    !state.started &&
    state.overview.existing_undecided === 0 &&
    !state.overview.setup_missing
  );
}

export const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
