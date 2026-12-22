import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { SimpleTakingsSection } from '@/components/reports/pos/SimpleTakingsSection';
import { StaffPosReportsPanel } from '@/components/reports/pos/StaffPosReportsPanel';
import { ErrorState } from '@/components/ui/ErrorState';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { ApiError } from '@/lib/api/client';
import { reportsCopy } from '@/lib/pos/reports-copy';
import { spacing } from '@/theme/index';
import type { PosReportAccess } from '@/types/pos';

/**
 * Reports for a team member who is not an admin. One given `view_reports` sees Takings and Sales
 * only (web `StaffPosReportsPanel`), or the short Takings at a business without Checkout (UX audit
 * MO-1); everything else in Reports stays admin only, and the routes check again on every request.
 */
export function StaffReports({
  access,
  header,
  today,
  initialTab,
}: {
  access: Pick<UseQueryResult<PosReportAccess>, 'data' | 'isLoading' | 'isPaused' | 'isError' | 'error' | 'refetch'>;
  /** The screen's title. */
  header: ReactNode;
  today: string;
  initialTab: 'takings' | 'sales';
}) {
  const data = access.data;

  if (data?.visible === true && data.can_view === true) {
    return (
      <Screen scroll={false} padded={false}>
        {header}
        <StaffPosReportsPanel canExport={data.can_export === true} today={today} initialTab={initialTab} />
      </Screen>
    );
  }
  if (data && data.visible !== true && data.can_view_takings === true) {
    return (
      <Screen scroll={false} padded={false}>
        {header}
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <SimpleTakingsSection access={data} today={today} />
          <View style={styles.spacer} />
        </ScrollView>
      </Screen>
    );
  }

  const refused = access.error instanceof ApiError && access.error.status === 403;
  const ask = data?.visible === true ? 'staff.ask' : data?.simple_takings === true ? 'staff.askTakings' : null;
  return (
    <Screen>
      {header}
      {!data && access.isLoading ? (
        <Text variant="bodySmall" tone="muted">
          {reportsCopy('staff.loading')}
        </Text>
      ) : !data && (access.isPaused || (access.isError && !refused)) ? (
        // Not answered is not "admins only": with no connection the question is still waiting.
        <ErrorState message={reportsCopy('rep.error')} onRetry={() => void access.refetch()} />
      ) : ask ? (
        <Text variant="bodySmall" tone="secondary">
          {reportsCopy(ask)}
        </Text>
      ) : (
        <ErrorState message="Reports are only available to business admins." />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.base, paddingTop: spacing.sm, gap: spacing.base },
  spacer: { height: spacing['2xl'] },
});
