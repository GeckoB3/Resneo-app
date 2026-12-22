import { useRouter, type Href } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  KpiTiles,
  PosRangeLine,
  PosReportCard,
  ReportInfoLine,
  ReportLoadError,
  ReportTable,
  reportStyles,
  useReportDownload,
} from '@/components/reports/pos/PosReportUi';
import { WholeVenueNote } from '@/components/reports/ReportCalendarFilter';
import { TakeAmountButton } from '@/components/take-amount/TakeAmountSheet';
import { Button } from '@/components/ui/Button';
import { DetailSkeleton } from '@/components/ui/Skeletons';
import { Text } from '@/components/ui/Text';
import { posErrorMessage } from '@/lib/pos/api';
import { reportsCopy, type ReportsCopyId } from '@/lib/pos/reports-copy';
import { posReportPaths, useSimpleTakings } from '@/lib/queries/usePosReports';
import { formatMoneyExact, periodLabel, periodsSoFar, rangeQuery } from '@/lib/reports/pos-report-format';
import { spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';
import type { PosReportAccess } from '@/types/pos';
import type { PosRangeChoice, ReportGrain, SimpleTakingsFigures } from '@/types/pos-reports';

const WAYS = ['cash', 'card', 'online', 'other'] as const;
const pence = (f: SimpleTakingsFigures, way: (typeof WAYS)[number]) => f[`${way}_pence`];

/**
 * "What you took" (UX audit MO-1; web `SimpleTakingsSection`): the Takings tab for a business that
 * has never used Checkout. The total, how it was paid, then the same for each day, from the same
 * money journal as the full Takings tab.
 */
export function SimpleTakingsSection({ access, today }: { access: PosReportAccess; today: string }) {
  const router = useRouter();
  const { colors } = useTheme();
  const [choice, setChoice] = useState<PosRangeChoice>({ kind: 'preset', preset: 'this-week' });
  const [grain, setGrain] = useState<ReportGrain>('day');
  const q = useSimpleTakings(choice, grain);
  const data = q.data;
  const download = useReportDownload();
  const money = (amount: number) => formatMoneyExact(amount, data?.currency);
  const exportable = access.can_export_takings === true && (data?.can_export ?? true);
  const totals = data?.simple.totals;
  // Never a day that has not happened yet.
  const periods = useMemo(() => periodsSoFar(data?.simple.by_period ?? [], data?.today ?? today), [data, today]);

  return (
    <View style={reportStyles.stack}>
      <PosRangeLine
        report={reportsCopy('tab.takings')}
        choice={choice}
        onChoice={setChoice}
        grain={grain}
        onGrain={setGrain}
        today={today}
        loading={q.isFetching}
        currentRange={data ? { from: data.from, to: data.to } : null}
      />
      <WholeVenueNote variant="tab" />
      {access.can_take_amount === true ? <TakeAmountButton /> : null}

      {q.isError || (!data && q.isPaused) ? (
        <ReportLoadError
          message={q.error ? posErrorMessage(q.error, reportsCopy('rep.error')) : null}
          onRetry={() => void q.refetch()}
        />
      ) : null}
      {!data && q.isLoading ? <DetailSkeleton /> : null}

      {data && totals ? (
        <View style={[reportStyles.stack, q.isFetching ? styles.busy : null]} accessibilityState={{ busy: q.isFetching }}>
          {data.estimated?.note ? (
            <View style={[styles.estimated, { borderColor: colors.warning, backgroundColor: colors.warningSurface }]}>
              <Text variant="bodySmall">{data.estimated.note}</Text>
            </View>
          ) : null}
          <PosReportCard title={reportsCopy('stk.title')}>
            <Text variant="display" adjustsFontSizeToFit numberOfLines={1}>
              {money(totals.total_pence)}
            </Text>
            <Text variant="bodySmall" tone="muted">
              {[
                totals.refunds_pence !== 0
                  ? reportsCopy('stk.afterRefunds', { amount: money(Math.abs(totals.refunds_pence)) })
                  : reportsCopy('stk.noRefunds'),
                totals.tips_pence !== 0 ? reportsCopy('stk.tips', { amount: money(totals.tips_pence) }) : null,
              ]
                .filter(Boolean)
                .join(' ')}
            </Text>
            <KpiTiles
              items={WAYS.map((way) => ({
                label: reportsCopy(`stk.${way}` as ReportsCopyId),
                value: money(pence(totals, way)),
                caption: reportsCopy(`stk.${way}.help` as ReportsCopyId),
                tone: 'slate' as const,
              }))}
            />
            {access.has_amount_sales === true ? (
              <Button
                label={reportsCopy('stk.seeSales')}
                variant="ghost"
                onPress={() => router.push('/checkout/all-sales' as Href)}
                fullWidth
              />
            ) : null}
          </PosReportCard>
          <ReportInfoLine
            text={reportsCopy('stk.help')}
            exportTitle={reportsCopy('stk.title')}
            onExport={
              exportable
                ? () =>
                    void download(
                      `${posReportPaths.takings(rangeQuery(choice, grain))}&format=csv&card=simple`,
                      reportsCopy('tab.takings'),
                    )
                : undefined
            }
          />
          <PosReportCard title={reportsCopy(`stk.${data.grain}` as ReportsCopyId)}>
            <ReportTable
              caption={reportsCopy(`stk.${data.grain}` as ReportsCopyId)}
              rows={periods}
              rowKey={(r) => r.period_start}
              columns={[
                { label: reportsCopy('rep.period'), value: (r) => periodLabel(r.period_start, r.period_end, data.grain) },
                ...WAYS.map((way) => ({
                  label: reportsCopy(`stk.${way}` as ReportsCopyId),
                  value: (r: (typeof periods)[number]) => money(pence(r, way)),
                  numeric: true,
                })),
                { label: reportsCopy('rep.total'), value: (r) => money(r.total_pence), numeric: true },
              ]}
              footer={[reportsCopy('rep.total'), ...WAYS.map((way) => money(pence(totals, way))), money(totals.total_pence)]}
            />
          </PosReportCard>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  busy: { opacity: 0.7 },
  estimated: { borderWidth: 1, borderRadius: 12, padding: spacing.md },
});
