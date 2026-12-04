import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ReportTable, type Column } from '@/components/reports/pos/PosReportUi';
import { SvgStackedBarChart, type StackedRow } from '@/components/reports/SvgStackedBarChart';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { DatePickerField } from '@/components/ui/DatePickerField';
import { ErrorState } from '@/components/ui/ErrorState';
import { SearchBar } from '@/components/ui/SearchBar';
import { DetailSkeleton } from '@/components/ui/Skeletons';
import { StatTile } from '@/components/ui/StatTile';
import { Text } from '@/components/ui/Text';
import { ApiError } from '@/lib/api/client';
import { useSmsUsageExport, useSmsUsageReport } from '@/lib/queries/useSmsUsageReport';
import { buildAndShareCsv } from '@/lib/reports/csv-export';
import {
  plural,
  SMS_ERASED_COPY,
  SMS_NOT_KEPT_COPY,
  SMS_USAGE_FOOTNOTE,
  SMS_USAGE_PRESETS,
  SMS_USAGE_SEGMENT_FILTERS,
  SMS_USAGE_SORTS,
  smsClientLabel,
  smsSentLabel,
  smsUsageChartLabel,
  smsUsageCsvFilename,
  smsUsageCsvRows,
  smsUsagePageQuery,
  smsUsagePeriodLabel,
  smsUsageQuery,
  smsUsageRangeError,
  smsUsageRangeLabel,
  smsUsageShowingLine,
  smsWordingCaption,
  type SmsUsageRangeChoice,
} from '@/lib/reports/sms-usage-report';
import { useToast } from '@/providers/ToastProvider';
import { radius, spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';
import type { SmsUsageMessage, SmsUsageReport, SmsUsageSort } from '@/types/reports';

type TypeRow = SmsUsageReport['by_type'][number];

/**
 * Reports, SMS usage (web `SmsUsageSection.tsx`, 2026-12-04): every text the business sent in a
 * range and the segments it used, with totals, the allowance for a billing period, a chart, a
 * table by type, and the list itself with filters, the wording of each text, paging and a CSV.
 * Admins only, like its route.
 */
export function SmsUsageSection({
  today,
  clientWord = 'Client',
  enabled = true,
}: {
  today: string;
  /** The venue's word for a client ("Client", "Patient"...). */
  clientWord?: string;
  enabled?: boolean;
}) {
  const toast = useToast();
  const { colors } = useTheme();
  const [choice, setChoice] = useState<SmsUsageRangeChoice>({ kind: 'preset', preset: 'this_billing_period' });
  const [customOpen, setCustomOpen] = useState(false);
  const [customFrom, setCustomFrom] = useState(today);
  const [customTo, setCustomTo] = useState(today);
  const [type, setType] = useState('');
  const [minSegments, setMinSegments] = useState(1);
  const [searchDraft, setSearchDraft] = useState('');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<SmsUsageSort>('newest');
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  // The search waits for a pause in typing, so each key press is not a request.
  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchDraft.trim());
      setPage(1);
    }, 400);
    return () => clearTimeout(t);
  }, [searchDraft]);

  const baseQuery = smsUsageQuery(choice, { type, minSegments, search, sort });
  const query = useSmsUsageReport(smsUsagePageQuery(baseQuery, page), enabled);
  const fetchExport = useSmsUsageExport();
  const data = query.data;

  const chooseRange = (next: SmsUsageRangeChoice) => {
    setChoice(next);
    setPage(1);
    setType('');
    setOpenId(null);
  };
  const chooseType = (key: string) => {
    setType(key);
    setPage(1);
  };

  const chartRows = useMemo<StackedRow[]>(
    () =>
      (data?.periods ?? []).map((p) => ({
        key: p.period_start,
        label: smsUsageChartLabel(p.period_start, data!.grain),
        fullLabel: smsUsagePeriodLabel(p.period_start, p.period_end, data!.grain),
        values: { segments: p.segments },
      })),
    [data],
  );

  const customError = smsUsageRangeError({ from: customFrom, to: customTo }, today);
  const filtered = Boolean(type || minSegments > 1 || search);

  const exportCsv = async () => {
    if (!data || data.messages.total === 0) {
      toast.info('There are no texts to export for this range and these filters.');
      return;
    }
    setExporting(true);
    try {
      const full = await fetchExport(baseQuery);
      const result = await buildAndShareCsv(smsUsageCsvFilename(full), smsUsageCsvRows(full, clientWord));
      if (!result.ok) toast.error(result.message);
      else if (full.messages.truncated) {
        toast.info(
          `The CSV holds the first ${full.messages.rows.length.toLocaleString('en-GB')} texts. Choose a shorter range for the rest.`,
        );
      }
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not export SMS usage');
    } finally {
      setExporting(false);
    }
  };

  const typeColumns: Column<TypeRow>[] = [
    {
      label: 'Type of text',
      value: (t) => (
        <Pressable accessibilityRole="button" accessibilityLabel={`Show only ${t.label}`} onPress={() => chooseType(t.key)}>
          <Text variant="bodyMedium" tone="brand">
            {t.label}
          </Text>
        </Pressable>
      ),
    },
    { label: 'Texts', value: (t) => String(t.texts), numeric: true },
    { label: 'Segments', value: (t) => String(t.segments), numeric: true },
    { label: 'Per text', value: (t) => (Math.round((t.segments / t.texts) * 10) / 10).toFixed(1), numeric: true },
    {
      label: 'Share',
      value: (t) => (data && data.totals.segments > 0 ? `${Math.round((t.segments / data.totals.segments) * 100)}%` : ''),
      numeric: true,
    },
  ];

  const totals = data?.totals;
  const allowance = data?.billing_period ? data.allowance : null;
  const list = data?.messages;

  return (
    <View style={styles.section}>
      <Card style={styles.card}>
        <Text variant="overline" tone="muted">
          SMS usage
        </Text>
        <Text variant="subheading">Texts and segments</Text>
        <Text variant="bodySmall" tone="secondary">
          Every text your business sent, and how many segments each one used. Your SMS allowance counts segments, not
          texts, so a long text can use two or three.
        </Text>
        <View style={styles.chips}>
          {SMS_USAGE_PRESETS.map((preset) => (
            <Chip
              key={preset.id}
              label={preset.label}
              selected={choice.kind === 'preset' && choice.preset === preset.id}
              onPress={() => {
                setCustomOpen(false);
                chooseRange({ kind: 'preset', preset: preset.id });
              }}
            />
          ))}
          <Chip
            label="Custom range"
            selected={choice.kind === 'custom' || customOpen}
            onPress={() => {
              setCustomOpen(true);
              if (data && choice.kind === 'preset') {
                setCustomFrom(data.from);
                setCustomTo(data.to > data.today ? data.today : data.to);
              }
            }}
          />
        </View>
        {customOpen || choice.kind === 'custom' ? (
          <View style={styles.custom}>
            <View style={styles.dateField}>
              <Text variant="label">From</Text>
              <DatePickerField value={customFrom} onChange={setCustomFrom} accessibilityLabel="From" />
            </View>
            <View style={styles.dateField}>
              <Text variant="label">To</Text>
              <DatePickerField value={customTo} onChange={setCustomTo} accessibilityLabel="To" />
            </View>
            {customError ? (
              <Text variant="caption" tone="danger">
                {customError}
              </Text>
            ) : null}
            <Button
              label={query.isFetching ? 'Loading...' : 'Apply'}
              size="sm"
              disabled={Boolean(customError) || query.isFetching}
              onPress={() => chooseRange({ kind: 'custom', from: customFrom, to: customTo })}
            />
          </View>
        ) : null}
      </Card>

      {query.isLoading ? (
        <DetailSkeleton />
      ) : query.isError && !data ? (
        <ErrorState
          message={query.error instanceof ApiError ? query.error.message : 'Could not load SMS usage'}
          onRetry={() => void query.refetch()}
        />
      ) : data && totals && list ? (
        <>
          <Card style={styles.card}>
            <Text variant="overline" tone="muted">
              Report
            </Text>
            <Text variant="subheading">{`SMS usage, ${smsUsageRangeLabel(data)}`}</Text>
            {allowance ? (
              <View style={[styles.allowance, { borderColor: colors.border }]} testID="sms-usage-allowance">
                <View
                  style={[styles.track, { backgroundColor: colors.border }]}
                  accessibilityRole="progressbar"
                  accessibilityValue={{ min: 0, max: allowance.included, now: allowance.counted }}>
                  <View
                    style={[
                      styles.fill,
                      {
                        width: `${Math.min(100, allowance.included > 0 ? (allowance.counted / allowance.included) * 100 : 0)}%` as `${number}%`,
                        backgroundColor: allowance.over > 0 ? colors.warning : colors.brand,
                      },
                    ]}
                  />
                </View>
                <Text variant="bodySmall" tone="secondary">
                  {`${allowance.counted.toLocaleString('en-GB')} of ${allowance.included.toLocaleString('en-GB')} included segments used (${Math.max(0, allowance.included - allowance.counted).toLocaleString('en-GB')} left)`}
                </Text>
                {allowance.over > 0 ? (
                  <Text variant="bodySmall">
                    {`${plural(allowance.over, 'segment', 'segments')} beyond your allowance, about £${(allowance.over_pence / 100).toFixed(2)}.`}
                  </Text>
                ) : null}
              </View>
            ) : null}
            <View style={styles.tiles}>
              <StatTile label="Texts sent" value={totals.texts.toLocaleString('en-GB')} style={styles.tile} />
              <StatTile label="Segments used" value={totals.segments.toLocaleString('en-GB')} style={styles.tile} />
              <StatTile
                label="Segments per text"
                value={totals.texts > 0 ? totals.average_segments.toFixed(1) : '0'}
                caption="On average"
                style={styles.tile}
              />
              <StatTile
                label="Longer texts"
                value={totals.long_texts.toLocaleString('en-GB')}
                caption={
                  totals.texts > 0
                    ? `${Math.round((totals.long_texts / totals.texts) * 100)}% used 2 or more segments`
                    : '2 or more segments'
                }
                style={styles.tile}
              />
            </View>
            <Button
              label={exporting ? 'Exporting...' : 'Export CSV'}
              variant="secondary"
              disabled={exporting}
              onPress={() => void exportCsv()}
            />
          </Card>

          <Card style={styles.card}>
            {totals.texts === 0 ? (
              <Text variant="bodySmall" tone="muted">
                No texts were sent in this range.
              </Text>
            ) : (
              <SvgStackedBarChart
                rows={chartRows}
                series={[{ key: 'segments', label: 'Segments', color: colors.brand }]}
                formatValue={(v) => String(Math.round(v))}
              />
            )}
          </Card>

          {data.by_type.length > 0 ? (
            <Card style={styles.card}>
              <ReportTable caption="Texts and segments by type" columns={typeColumns} rows={data.by_type} rowKey={(t) => t.key} />
              <Text variant="caption" tone="muted">
                Choose a type to see only those texts below.
              </Text>
            </Card>
          ) : null}

          <Card style={styles.card}>
            <Text variant="overline" tone="muted">
              Each text
            </Text>
            <Text variant="subheading">Texts sent</Text>
            <SearchBar
              value={searchDraft}
              onChangeText={setSearchDraft}
              placeholder={`${clientWord} name or number`}
              onClear={() => setSearchDraft('')}
            />
            <Text variant="overline" tone="muted">
              Type of text
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
              <Chip label="All types" selected={type === ''} onPress={() => chooseType('')} />
              {data.by_type.map((t) => (
                <Chip key={t.key} label={t.label} selected={type === t.key} onPress={() => chooseType(t.key)} />
              ))}
            </ScrollView>
            <Text variant="overline" tone="muted">
              Segments
            </Text>
            <View style={styles.chips}>
              {SMS_USAGE_SEGMENT_FILTERS.map((f) => (
                <Chip
                  key={f.value}
                  label={f.label}
                  selected={minSegments === f.value}
                  onPress={() => {
                    setMinSegments(f.value);
                    setPage(1);
                  }}
                />
              ))}
            </View>
            <Text variant="overline" tone="muted">
              Sort
            </Text>
            <View style={styles.chips}>
              {SMS_USAGE_SORTS.map((s) => (
                <Chip
                  key={s.id}
                  label={s.label}
                  selected={sort === s.id}
                  onPress={() => {
                    setSort(s.id);
                    setPage(1);
                  }}
                />
              ))}
            </View>
            {filtered ? (
              <Button
                label="Clear filters"
                variant="ghost"
                size="sm"
                onPress={() => {
                  setType('');
                  setMinSegments(1);
                  setSearchDraft('');
                  setSearch('');
                  setPage(1);
                }}
              />
            ) : null}
            <Text variant="bodySmall" tone="secondary" accessibilityLiveRegion="polite">
              {smsUsageShowingLine(list, filtered)}
            </Text>

            {list.rows.map((row) => (
              <SmsRow
                key={row.id}
                row={row}
                today={data.today}
                open={openId === row.id}
                onToggle={() => setOpenId(openId === row.id ? null : row.id)}
              />
            ))}

            {list.pages > 1 ? (
              <View style={styles.pager}>
                <Button
                  label="Previous"
                  variant="secondary"
                  size="sm"
                  disabled={list.page <= 1 || query.isFetching}
                  onPress={() => setPage(list.page - 1)}
                />
                <Text variant="bodySmall" tone="muted">
                  {`Page ${list.page} of ${list.pages}`}
                </Text>
                <Button
                  label="Next"
                  variant="secondary"
                  size="sm"
                  disabled={list.page >= list.pages || query.isFetching}
                  onPress={() => setPage(list.page + 1)}
                />
              </View>
            ) : null}

            <Text variant="caption" tone="muted">
              {SMS_USAGE_FOOTNOTE}
            </Text>
          </Card>
        </>
      ) : null}
    </View>
  );
}

function SmsRow({
  row,
  today,
  open,
  onToggle,
}: {
  row: SmsUsageMessage;
  today: string;
  open: boolean;
  onToggle: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      accessibilityHint={open ? 'Hides the text' : 'Shows the text'}
      onPress={onToggle}
      testID={`sms-row-${row.id}`}
      style={[styles.row, { borderColor: colors.border }]}>
      <View style={styles.rowHead}>
        <View style={styles.rowMain}>
          <Text variant="bodyMedium">{smsClientLabel(row)}</Text>
          {row.client_name && row.recipient_phone ? (
            <Text variant="caption" tone="muted">
              {row.recipient_phone}
            </Text>
          ) : null}
          <Text variant="caption" tone="secondary">
            {`${smsSentLabel(row, today)} · ${row.type_label}`}
          </Text>
        </View>
        {row.segments >= 2 ? (
          <Badge label={String(row.segments)} tone="warning" />
        ) : (
          <Text variant="bodySmall" style={styles.numeric}>
            {String(row.segments)}
          </Text>
        )}
      </View>
      <Text variant="caption" tone="brand">
        {open ? 'Hide text' : 'Show text'}
      </Text>
      {open ? (
        row.client_erased ? (
          <Text variant="bodySmall" tone="muted">
            {SMS_ERASED_COPY}
          </Text>
        ) : !row.body ? (
          <Text variant="bodySmall" tone="muted">
            {SMS_NOT_KEPT_COPY}
          </Text>
        ) : (
          <View style={styles.wording}>
            <Text variant="bodySmall" style={[styles.body, { borderColor: colors.border, backgroundColor: colors.surface }]}>
              {row.body}
            </Text>
            <Text variant="caption" tone="muted">
              {smsWordingCaption(row)}
            </Text>
          </View>
        )
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.md },
  card: { gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  filterRow: { gap: spacing.xs },
  custom: { gap: spacing.sm },
  dateField: { gap: spacing.xs },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  tile: { flexGrow: 1, flexBasis: '45%' },
  allowance: { gap: spacing.xs, borderWidth: 1, borderRadius: radius.md, padding: spacing.md },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 4 },
  row: { gap: spacing.xs, borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: spacing.sm },
  rowHead: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  rowMain: { flex: 1, gap: 2 },
  numeric: { fontVariant: ['tabular-nums'] },
  wording: { gap: spacing.xs },
  body: { borderWidth: 1, borderRadius: radius.md, padding: spacing.sm },
  pager: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
});
