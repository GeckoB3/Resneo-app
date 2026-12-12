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
export const orphanQuestion = (name: string) => `When there is no appointment to add ${name} to`;
export const ORPHAN_BOOK = 'Book it as its own appointment';
export const ORPHAN_LEAVE_OUT = 'Leave these rows out';
export const NO_NAME: Record<'service' | 'staff', string> = { service: 'No service name', staff: 'No staff member' };
