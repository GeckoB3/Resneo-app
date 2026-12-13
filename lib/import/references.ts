/**
 * The Check your services step's rules, as pure functions: its tabs, what a name that is not a
 * service can be matched to, and what adding new ones sends. What the step says, and how a service
 * is matched, is `services-step-copy.ts`.
 */
import { parseCurrencyPence } from '@/lib/import/money';
import { addedAs, canAdd, type AddRow } from '@/lib/import/services-step-copy';
import type { BookingReference, CatalogEntity, ReferenceCatalog, ReferenceDefault } from '@/lib/import/types';

/** The tabs, in the web's order: staff first, since a new service is offered on their calendars. */
export const REFERENCE_TABS = [
  { type: 'staff', label: 'Staff' },
  { type: 'service', label: 'Services' },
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

/** `calendarIds`: services only, who offers the new one. */
export type CreateDraft = {
  name: string;
  duration: string;
  price: string;
  calendarIds: string[];
  /** From the uploaded service list. */
  processing?: { start_minute: number; duration_minutes: number } | null;
  category?: string | null;
  /** The services its rows come after; added as their add-on while `asAddon`. */
  addonOf?: string[] | null;
  asAddon?: boolean;
};

/** A create form seeded from the booking data: its name, a suggested length (60 by default) and price. */
export function defaultCreateDraft(ref: Pick<BookingReference, 'raw_value'>, suggestion: ReferenceDefault | undefined, calendarIds: string[] = []): CreateDraft {
  return {
    name: ref.raw_value,
    duration: suggestion?.suggested_duration_minutes ? String(suggestion.suggested_duration_minutes) : '60',
    price: suggestion?.suggested_price_pence != null ? (suggestion.suggested_price_pence / 100).toFixed(2) : '',
    calendarIds,
    processing: suggestion?.suggested_processing ?? null,
    category: suggestion?.suggested_category ?? null,
    addonOf: suggestion?.addon_of ?? null,
    asAddon: Boolean(suggestion?.addon_of?.length),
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

/** What a new service is made from, for the routes that add one. */
export function newServiceFields(draft: Pick<CreateDraft, 'duration' | 'price' | 'calendarIds' | 'processing' | 'category' | 'asAddon'>, currency?: string | null) {
  return {
    create_duration_minutes: parseDurationMinutes(draft.duration),
    create_price_pence: parsePriceMinor(draft.price, currency),
    create_calendar_ids: draft.calendarIds,
    ...(draft.processing ? { create_processing: draft.processing } : {}),
    ...(draft.category ? { create_category: draft.category } : {}),
    ...(draft.asAddon ? { create_as_addon: true } : {}),
  };
}

/** The PATCH body for "Add as new" on one reference. */
export function createReferenceBody(ref: Pick<BookingReference, 'reference_type' | 'raw_value'>, draft: CreateDraft, currency?: string | null): Record<string, unknown> {
  return {
    resolution_action: 'create',
    create_label: draft.name.trim() || ref.raw_value,
    ...(ref.reference_type === 'service' ? newServiceFields(draft, currency) : {}),
  };
}

export type BulkRow = AddRow & CreateDraft;

/** The `references/bulk` operations for the ticked rows. Names sharing a service go in as its options. */
export function bulkCreateOperations(rows: BulkRow[], type: 'service' | 'staff', currency?: string | null): Record<string, unknown>[] {
  const chosen = rows.filter(canAdd);
  return chosen.map((row) =>
    type === 'service'
      ? {
          reference_id: row.reference_id,
          action: 'create',
          ...addedAs(row, chosen),
          ...newServiceFields(row, currency),
        }
      : { reference_id: row.reference_id, action: 'create', create_label: row.name.trim() },
  );
}

/** The symbol shown beside a price box (GBP, EUR and USD by symbol, any other by its code). */
export function currencySymbolFor(code: string | null | undefined): string {
  const upper = (code ?? 'GBP').toUpperCase();
  const symbols: Record<string, string> = { GBP: '£', EUR: '€', USD: '$' };
  return symbols[upper] ?? upper;
}
