/**
 * What the Check your services step says and how a name is matched (web
 * `src/lib/import/services-step-copy.ts`, plan `Docs/import-services-check-plan.md` sections 5 and 6).
 * The same file in both, so they say the same thing. What a card says about a service comes from
 * the server.
 */

export interface StepService {
  id: string;
  name: string;
  price_pence?: number | null;
  duration_minutes?: number;
  options?: { id: string; name: string; price_pence: number | null; duration_minutes: number }[];
  addons?: { id: string; name: string; price_pence: number; minutes: number }[];
}

export interface StepRef {
  id: string;
  file_id?: string | null;
  raw_value: string;
  reference_type: string;
  booking_count?: number;
  is_resolved: boolean;
  resolution_action?: string | null;
  resolved_entity_id?: string | null;
  resolved_entity_type?: string | null;
  resolved_variant_id?: string | null;
  resolved_addon_ids?: string[] | null;
  orphan_action?: string | null;
  orphan_service_id?: string | null;
  ai_suggested_entity_id?: string | null;
  ai_suggested_entity_type?: string | null;
  ai_suggested_variant_id?: string | null;
  ai_suggested_addon_ids?: string[] | null;
  ai_confidence?: string | null;
}

/** What a service name is matched to: a service (with an option and add-ons), or an add-on on its own. */
export interface ServiceChoice {
  kind: 'service' | 'addon';
  id: string;
  variantId: string | null;
  addonIds: string[];
}

/** Refusals of a check or an approval that this step settles. */
const STEP_REFUSALS = ['SERVICES_NOT_CONFIRMED', 'SERVICES_CHANGED', 'ADDON_CHOICE_REQUIRED'];
export const settledOnServicesStep = (code: unknown) => typeof code === 'string' && STEP_REFUSALS.includes(code);

export const STEP_TITLE = 'Check your services';
export const STEP_INTRO =
  "Your appointments are made from these services. Check each one now, so your appointments come in right and you don't have to fix them one by one.";
export const OPTIONS_TITLE = 'Which option do these appointments get?';
export const OPTIONS_NOTE = 'Appointments whose price matches one option take that one. The rest take the one you choose.';
/** What the upload says about a service list. */
export const SERVICE_LIST_REASON =
  'This is your service list. It sets up your services on Check your services, with their lengths, prices and development time.';
export const OFFERED_BY = 'Offered by';
export const NO_CALENDARS_YET = 'You have no calendars yet. Match or add your staff first, then choose who offers this service.';
export const STAFF_FIRST_NOTE = 'Some staff in your file are not matched yet. Match them first to see their calendars here.';
export const STAFF_FIRST_INTRO = 'Match each person in your file to one of your calendars, or add them as new. Services come next.';
export const SERVICES_INTRO = 'Match each name to a service or add-on you have, or add it as a new service.';
export const CALENDAR_LIMIT_HELP = 'Close this and match each of them to a calendar you have. Several people can share one.';
export const UNDO_NOTE = 'Undo removes services this import created. Changes you make to your existing services stay.';
export const ADD_ALL_NOTE =
  'Add them all in one go with the length and price your file usually has, or set them up from your old booking page.';

const ADDON = 'service_addon';

export function countWords(n: number, one: string, many = `${one}s`): string {
  return `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`;
}

/** Rows that name no service, or nobody, are answered in a section of their own. */
export const isUnnamed = (ref: Pick<StepRef, 'raw_value'>) => ref.raw_value.trim() === '';

/** Every add-on once, since one can belong to several services. */
export function allAddons(services: readonly StepService[]): { id: string; name: string }[] {
  const seen = new Map<string, string>();
  for (const s of services) for (const a of s.addons ?? []) seen.set(a.id, a.name);
  return [...seen].map(([id, name]) => ({ id, name }));
}

/** What a service name can be matched to, as one list: services, then add-ons. */
export function matchTargets(services: readonly StepService[]): { id: string; name: string }[] {
  return [
    ...services.map((s) => ({ id: `service:${s.id}`, name: s.name })),
    ...allAddons(services).map((a) => ({ id: `addon:${a.id}`, name: `${a.name} (add-on)` })),
  ];
}

export const targetOf = (choice: ServiceChoice | null): string => (choice ? `${choice.kind}:${choice.id}` : '');

export function choiceForTarget(target: string): ServiceChoice | null {
  const at = target.indexOf(':');
  if (at < 0) return null;
  return { kind: target.slice(0, at) === 'addon' ? 'addon' : 'service', id: target.slice(at + 1), variantId: null, addonIds: [] };
}

/** The choice a name opens with: what was decided, or else what was suggested. */
export function choiceFromRef(ref: StepRef): ServiceChoice | null {
  const decided = ref.is_resolved && ref.resolution_action !== 'skip' && ref.resolved_entity_id;
  const id = decided ? ref.resolved_entity_id : ref.ai_suggested_entity_id;
  if (!id) return null;
  return {
    kind: (decided ? ref.resolved_entity_type : ref.ai_suggested_entity_type) === ADDON ? 'addon' : 'service',
    id,
    variantId: (decided ? ref.resolved_variant_id : ref.ai_suggested_variant_id) ?? null,
    addonIds: (decided ? ref.resolved_addon_ids : ref.ai_suggested_addon_ids) ?? [],
  };
}

/**
 * The calendars a new service starts with: those of the staff the file books for it. All of them when
 * the file does not say, or none of those staff has a calendar.
 */
export function calendarsForNewService(
  staffNames: readonly string[] | undefined,
  refs: readonly StepRef[],
  calendars: readonly { id: string }[],
): string[] {
  const key = (name: string) => name.trim().toLowerCase();
  const wanted = new Set((staffNames ?? []).map(key));
  const theirs = new Set(
    refs.flatMap((r) =>
      r.reference_type === 'staff' && r.is_resolved && r.resolution_action !== 'skip' && r.resolved_entity_id && wanted.has(key(r.raw_value))
        ? [r.resolved_entity_id]
        : [],
    ),
  );
  const found = calendars.filter((c) => theirs.has(c.id));
  return (found.length > 0 ? found : calendars).map((c) => c.id);
}

/** "Balayage (Long hair)" or "Cut - Short": a service and one of its options. Null when it is one plain name. */
export function splitOption(name: string): { service: string; option: string } | null {
  const m =
    /^(.+?)\s*\(([^()]+)\)$/.exec(name.trim()) ??
    /^(.+?)(?:\s+[-\u2013\u2014|]\s+|:\s+)(.+)$/.exec(name.trim()) ??
    // Written straight after the name, as Phorest does: "Cut & Finish Long hair", "Massage 60 mins".
    /^(.+?)\s+((?:extra\s+)?(?:short|medium|mid|long)(?:\s+length)?(?:\s+hair)?|\d+\s?(?:min|mins|minutes|hr|hrs|hour|hours)|(?:junior|senior|director|master|graduate|top)(?:\s+stylist)?)$/i.exec(name.trim());
  return m ? { service: m[1]!.trim(), option: m[2]!.trim() } : null;
}

/** One name in the "Add all" list. Names sharing a service ("Balayage ...") start as its options. */
export interface AddRow {
  reference_id: string;
  selected: boolean;
  name: string;
  /** The service it could be an option of, or null. The same for every name of the set. */
  set: string | null;
  asOptions: boolean;
  service: string;
  option: string;
  /** What we suggested matching it to instead: adding it as new would make a second one. */
  looksLike: string | null;
  /** The services its rows nearly always come after: it is added as their add-on unless unticked. */
  addonOf?: string[] | null;
  asAddon?: boolean;
  /** Others of its set are added already, so it joins them even on its own. */
  joining?: boolean;
}

/** The "Add all" list: names with nothing like them in ResNeo first and ticked, options side by side. */
export function addRows<T extends { calendarIds: string[]; price: string; duration: string }>(
  names: readonly ({ reference_id: string; name: string; looksLike: string | null; addonOf?: string[] | null } & T)[],
): (AddRow & T)[] {
  const split = names.map((n) => ({ n, parts: n.looksLike || n.addonOf?.length ? null : splitOption(n.name) }));
  const keyOf = (s: string) => s.toLowerCase();
  const sizes = new Map<string, Set<string>>();
  for (const { parts } of split) if (parts) sizes.set(keyOf(parts.service), (sizes.get(keyOf(parts.service)) ?? new Set()).add(keyOf(parts.option)));
  const size = (n: { price: string; duration: string }) => (Number(n.price) || 0) * 10_000 + (Number(n.duration) || 0);
  const rows = split.map(({ n, parts }) => {
    const isSet = parts !== null && (sizes.get(keyOf(parts.service))?.size ?? 0) > 1;
    return {
      ...n,
      selected: n.looksLike === null,
      asAddon: Boolean(n.addonOf?.length),
      set: isSet ? keyOf(parts.service) : null,
      asOptions: isSet,
      service: isSet ? parts.service : n.name,
      option: isSet ? parts.option : '',
    };
  });
  // A set sits where its first name was, its options smallest first. People offering any of them offer the service.
  const out: (AddRow & T)[] = [];
  // Add-ons after the services they go with, which are made first.
  const order = (r: (typeof rows)[number]) => (r.selected ? 0 : 2) + (r.asAddon ? 1 : 0);
  for (const row of [...rows].sort((a, b) => order(a) - order(b))) {
    if (!row.set) out.push(row);
    else if (!out.some((r) => r.set === row.set)) {
      const all = rows.filter((r) => r.set === row.set).sort((a, b) => size(a) - size(b));
      const calendarIds = [...new Set(all.flatMap((r) => r.calendarIds))];
      out.push(...all.map((r) => ({ ...r, service: row.service, calendarIds })));
    }
  }
  return out;
}

/** What a ticked row is added as: a service, or an option of one when another of its set is ticked too. */
export function addedAs(row: AddRow, rows: readonly AddRow[]): { create_label: string; create_option_of?: string } {
  const together = row.set !== null && row.asOptions && (row.joining || rows.filter((r) => r.set === row.set && r.selected).length > 1);
  return together ? { create_label: row.option.trim(), create_option_of: row.service.trim() } : { create_label: row.name.trim() };
}

/** How many services the ticked rows make: a set added as options is one, and an add-on is none. */
export function servicesMade(rows: readonly AddRow[]): number {
  const ticked = rows.filter((r) => canAdd(r) && !r.asAddon);
  return new Set(ticked.map((r) => (addedAs(r, ticked).create_option_of && r.set ? `set:${r.set}` : r.reference_id))).size;
}

/** Whether two service names are the same one, case, punctuation and spacing aside. */
export function sameServiceName(a: string, b: string): boolean {
  const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  return key(a) === key(b);
}

/** "Add as an add-on: it comes after Root Tint and Full Head Colour in your file." */
export function addonOfWords(services: readonly string[]): string {
  return `Add as an add-on. In your file it comes after ${names(services.slice(0, 4))}${services.length > 4 ? ' and others' : ''}, so it is offered with ${services.length === 1 ? 'that service' : 'those services'}.`;
}

/** The services on the uploaded list that nothing books. */
export function extrasWords(services: readonly string[]): string {
  const n = services.length;
  return `Also add the ${countWords(n, 'other service')} on your service list that nobody has booked: ${names(services.slice(0, 6))}${n > 6 ? ` and ${n - 6} more` : ''}.`;
}

/** "Add 12 services and 2 add-ons". */
export function addButtonWords(rows: readonly AddRow[], more = 0): string {
  const services = servicesMade(rows) + more;
  const addons = rows.filter((r) => canAdd(r) && r.asAddon).length;
  return ['Add', services > 0 ? countWords(services, 'service') : '', services > 0 && addons > 0 ? 'and' : '', addons > 0 ? countWords(addons, 'add-on') : '']
    .filter(Boolean)
    .join(' ');
}

/** "Then 30 minutes of development": where a new service's development sits, in words. */
export function developmentWords(processing: { start_minute: number; duration_minutes: number } | null | undefined, minutes: number): string | null {
  if (!processing) return null;
  const dev = `${processing.duration_minutes} minutes of development`;
  return processing.start_minute >= minutes ? `Then ${dev}, from your service list.` : `Includes ${dev} after the first ${processing.start_minute} minutes, from your service list.`;
}

/** What stays in the list after adding: what could not be added, to put right and try again. */
export function leftToAdd<T extends AddRow>(rows: readonly T[], errors: readonly { reference_id: string }[]): T[] {
  const failed = new Set(errors.map((e) => e.reference_id));
  const added = new Set(rows.flatMap((r) => (r.set && r.selected && r.asOptions && !failed.has(r.reference_id) ? [r.set] : [])));
  return rows.filter((r) => failed.has(r.reference_id)).map((r) => (r.set && added.has(r.set) ? { ...r, joining: true } : r));
}

/** Whether a ticked row has the names it needs. */
export const canAdd = (row: AddRow) => row.selected && (row.asOptions ? Boolean(row.option.trim() && row.service.trim()) : Boolean(row.name.trim()));

/** What the match routes are sent for a choice. An add-on keeps the answer already given for it. */
export function choicePayload(choice: ServiceChoice, ref?: StepRef) {
  if (choice.kind === 'addon') {
    const same = ref?.resolved_entity_id === choice.id;
    return {
      resolved_entity_id: choice.id,
      resolved_entity_type: ADDON,
      ...(same && ref?.orphan_action ? { orphan_action: ref.orphan_action, orphan_service_id: ref.orphan_service_id ?? null } : {}),
    };
  }
  return {
    resolved_entity_id: choice.id,
    resolved_entity_type: 'service_item',
    resolved_variant_id: choice.variantId,
    resolved_addon_ids: choice.addonIds,
  };
}

function names(list: readonly string[]): string {
  return list.length < 2 ? (list[0] ?? '') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
}

/** "Cut & Finish, Long hair, with Fringe Trim", "Toner, an add-on", or null when it is no longer here. */
export function choiceWords(choice: ServiceChoice | null, services: readonly StepService[]): string | null {
  if (!choice) return null;
  if (choice.kind === 'addon') {
    const addon = allAddons(services).find((a) => a.id === choice.id);
    return addon ? `${addon.name}, an add-on` : null;
  }
  const service = services.find((s) => s.id === choice.id);
  if (!service) return null;
  const option = service.options?.find((o) => o.id === choice.variantId);
  const addons = choice.addonIds.flatMap((id) => service.addons?.find((a) => a.id === id)?.name ?? []);
  return [service.name, option?.name, addons.length > 0 ? `with ${names(addons)}` : null].filter(Boolean).join(', ');
}

const SURE: Record<string, string> = { high: 'sure', medium: 'fairly sure', low: 'not sure, please check' };

/** "Suggested: Cut & Finish, Long hair (sure)". */
export function suggestionLine(ref: StepRef, label: string | null): string {
  if (!ref.ai_suggested_entity_id || !label) return 'Nothing like it in ResNeo';
  const sure = SURE[ref.ai_confidence ?? ''];
  return `Suggested: ${label}${sure ? ` (${sure})` : ''}`;
}

/** The tab's words: "Services", "Staff: 2 to match", "Staff: all 4 matched". */
export function tabWords(label: string, refs: readonly Pick<StepRef, 'is_resolved' | 'raw_value'>[], always: boolean): string {
  const named = refs.filter((r) => !isUnnamed(r));
  const open = named.filter((r) => !r.is_resolved).length;
  if (open > 0) return `${label}: ${open} to match`;
  if (always || named.length === 0) return label;
  return named.length === 1 ? `${label}: matched` : `${label}: all ${named.length} matched`;
}

export interface StepProgress {
  services: { name: string; checked: boolean; changed: boolean }[];
  addons: { needs_choice: boolean }[];
  unnamed: { resolved: boolean }[];
  checked: number;
  total: number;
  summary: string;
  ready: boolean;
}

/** The bar at the foot of the step: how far it has got, and what to do next. */
export function stepBar(openNames: number, check: StepProgress): { text: string; note: string } {
  if (openNames > 0) {
    return {
      text: `${countWords(openNames, 'name')} still to match`,
      note: 'Match, add or skip each one to see your service checks.',
    };
  }
  const text = check.total > 0 ? check.summary : 'No services to check';
  if (check.ready) return { text, note: 'You can continue.' };
  const questions = check.addons.filter((a) => a.needs_choice).length + check.unnamed.filter((u) => !u.resolved).length;
  const left = check.services.filter((s) => !s.checked);
  const checks =
    left.length === 0 ? '' : left.length === 1 ? `check ${left[0]!.name}` : `check the other ${left.length}`;
  const asks = questions === 0 ? '' : questions === 1 ? 'answer the question above' : 'answer the questions above';
  const all = [asks, check.checked === 0 && left.length > 1 ? (left.length === 2 ? 'check both services' : `check all ${left.length}`) : checks].filter(Boolean).join(' and ');
  return { text, note: `${all.charAt(0).toUpperCase()}${all.slice(1)} to continue.` };
}

/** Nothing about the service differs from the file. A new one's reminder to look at its extras is not a difference. */
export const agreesWithFile = (card: { flags: readonly { code: string }[] }) => card.flags.every((f) => f.code === 'quick_setup');

/** The services that can be agreed in one go, with the words for it. Null when there are fewer than two. */
export function agreeTogether<T extends { checked: boolean; can_check: boolean; flags: readonly { code: string }[] }>(
  cards: readonly T[],
): { cards: T[]; title: string; note: string; button: string } | null {
  const same = cards.filter((c) => !c.checked && c.can_check && agreesWithFile(c));
  if (same.length < 2) return null;
  const fresh = same.filter((c) => c.flags.length > 0).length;
  return {
    cards: same,
    title: `${same.length} services agree with your file`,
    note:
      fresh > 0
        ? 'Their length and price match. Some you just added have no processing time or add-ons, so edit any that need them first.'
        : 'Their length and price match. Have a quick look below, then agree them together.',
    button: same.length === 2 ? 'Both look right' : `All ${same.length} look right`,
  };
}

/** The one line a checked service folds down to: "33 appointments. 45 minutes. £60.00". */
export function checkedLine(card: {
  names: { count: number }[];
  setup: { label: string; value: string }[];
  options: unknown[];
}): string {
  const n = card.names.reduce((t, name) => t + name.count, 0);
  const at = (label: string) => card.setup.find((l) => l.label === label)?.value;
  const details = card.options.length > 0 ? [countWords(card.options.length, 'option')] : [at('Length'), at('Price')];
  return [countWords(n, 'appointment'), ...details].filter(Boolean).join('. ');
}

export const serviceChangedTitle = (name: string) => `${name} changed after you checked it`;
export const SERVICE_CHANGED_NOTE = 'It was edited since. Check it again, then approve the import.';
export const orphanQuestion = (rows: number) => `What should happen to ${rows === 1 ? 'this row' : `these ${rows.toLocaleString('en-GB')} rows`}?`;
export const orphanJoin = (name: string, rows: number) =>
  rows === 1 ? `Add ${name} to the appointment it goes with` : `Add ${name} to the ${rows.toLocaleString('en-GB')} appointments they go with`;
export const orphanNewService = (name: string) => `Add ${name} as a new service`;
export const notAnAddon = (name: string) => `Not an add-on? Match ${name} to something else`;
export const ORPHAN_BOOK = 'Book them as appointments of their own';
export const ORPHAN_LEAVE_OUT = 'Leave them out';
export const NO_NAME: Record<'service' | 'staff', string> = { service: 'No service name', staff: 'No staff member' };
