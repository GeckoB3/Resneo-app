/**
 * The Check your services step's rules, as pure functions: its tabs, what a name that is not a
 * service can be matched to, and what adding new ones sends. What the step says, and how a service
 * is matched, is `services-step-copy.ts`.
 */
import { parseCurrencyPence } from '@/lib/import/money';
import { isUnnamed } from '@/lib/import/services-step-copy';
import type { BookingReference, CatalogEntity, ReferenceCatalog, ReferenceDefault } from '@/lib/import/types';

/** The tabs, in the web's order. */
export const REFERENCE_TABS = [
  { type: 'service', label: 'Services' },
  { type: 'staff', label: 'Staff' },
  { type: 'event', label: 'Events' },
  { type: 'class', label: 'Classes' },
  { type: 'resource', label: 'Resources' },
] as const;
export type ReferenceTab = (typeof REFERENCE_TABS)[number]['type'];

/** What each kind of name becomes. */
export const ENTITY_TYPE: Record<string, string> = {
  service: 'service_item',
  staff: 'unified_calendar',
  event: 'event_session',
  class: 'class_instance',
  resource: 'unified_calendar',
};

/** What a name can be matched to, for everything but a service. */
export function othersFor(type: string, catalog: ReferenceCatalog | null): CatalogEntity[] {
  if (!catalog) return [];
  if (type === 'staff') return catalog.calendars;
  if (type === 'event') return catalog.eventSessions ?? [];
  if (type === 'class') return catalog.classInstances ?? [];
  return catalog.resourceCalendars ?? [];
}

/** The "Add as new" button, for the kinds that can be added here. */
export function createLabelFor(type: string): string | null {
  return type === 'service' ? 'Add as new service' : type === 'staff' ? 'Add as bookable staff' : null;
}

export type CreateDraft = { name: string; duration: string; price: string };

/** A create form seeded from the booking data: its name, a suggested length (60 by default) and price. */
export function defaultCreateDraft(ref: Pick<BookingReference, 'raw_value'>, suggestion: ReferenceDefault | undefined): CreateDraft {
  return {
    name: ref.raw_value,
    duration: suggestion?.suggested_duration_minutes ? String(suggestion.suggested_duration_minutes) : '60',
    price: suggestion?.suggested_price_pence != null ? (suggestion.suggested_price_pence / 100).toFixed(2) : '',
  };
}

/** Minutes typed into the length box, or null when it is not a positive whole number. */
export function parseDurationMinutes(text: string): number | null {
  const n = Number.parseInt(text, 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * A typed price in the minor unit (pence, cents), or null when the box is empty or not a price.
 * Read as the web reads it (money.ts): any currency sign, a decimal comma ("12,50"), and thousands.
 */
export function parsePriceMinor(text: string, currency?: string | null): number | null {
  const value = parseCurrencyPence(text, currency);
  return value !== null && value >= 0 ? value : null;
}

/** The PATCH body for "Add as new" on one reference. */
export function createReferenceBody(ref: Pick<BookingReference, 'reference_type' | 'raw_value'>, draft: CreateDraft, currency?: string | null): Record<string, unknown> {
  const body: Record<string, unknown> = {
    resolution_action: 'create',
    create_label: draft.name.trim() || ref.raw_value,
  };
  if (ref.reference_type === 'service') {
    const duration = parseDurationMinutes(draft.duration);
    if (duration) body.create_duration_minutes = duration;
    const price = parsePriceMinor(draft.price, currency);
    if (price != null) body.create_price_pence = price;
  }
  return body;
}

export type BulkRow = { reference_id: string; selected: boolean; name: string; duration: string; price: string };

export function bulkRowsFor(refs: BookingReference[], type: 'service' | 'staff', defaults: Record<string, ReferenceDefault>): BulkRow[] {
  return refs
    .filter((r) => !r.is_resolved && r.reference_type === type && !isUnnamed(r))
    .map((r) => ({ reference_id: r.id, selected: true, ...defaultCreateDraft(r, defaults[r.id]) }));
}

/** The `references/bulk` operations for the ticked rows. */
export function bulkCreateOperations(rows: BulkRow[], type: 'service' | 'staff', currency?: string | null): Record<string, unknown>[] {
  const isService = type === 'service';
  return rows
    .filter((r) => r.selected && r.name.trim())
    .map((row) => {
      const op: Record<string, unknown> = {
        reference_id: row.reference_id,
        action: 'create',
        create_label: row.name.trim(),
      };
      if (isService) {
        op.create_duration_minutes = parseDurationMinutes(row.duration);
        op.create_price_pence = parsePriceMinor(row.price, currency);
      }
      return op;
    });
}

/** The symbol shown beside a price box (GBP, EUR and USD by symbol, any other by its code). */
export function currencySymbolFor(code: string | null | undefined): string {
  const upper = (code ?? 'GBP').toUpperCase();
  const symbols: Record<string, string> = { GBP: '£', EUR: '€', USD: '$' };
  return symbols[upper] ?? upper;
}
