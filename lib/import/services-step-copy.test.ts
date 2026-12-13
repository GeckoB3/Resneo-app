import {
  addButtonWords,
  addRows,
  addedAs,
  agreeTogether,
  calendarsForNewService,
  leftToAdd,
  servicesMade,
  splitOption,
  checkedLine,
  choiceForTarget,
  choiceFromRef,
  choicePayload,
  choiceWords,
  matchTargets,
  settledOnServicesStep,
  stepBar,
  suggestionLine,
  tabWords,
  targetOf,
  type StepRef,
  type StepService,
} from '@/lib/import/services-step-copy';

const services: StepService[] = [
  {
    id: 'cut',
    name: 'Cut & Finish',
    options: [{ id: 'long', name: 'Long hair', price_pence: 6500, duration_minutes: 75 }],
    addons: [{ id: 'fringe', name: 'Fringe Trim', price_pence: 800, minutes: 10 }],
  },
  { id: 'colour', name: 'Full Head Colour', options: [], addons: [{ id: 'toner', name: 'Toner', price_pence: 1500, minutes: 15 }] },
];
const ref = (over: Partial<StepRef> = {}): StepRef => ({ id: 'r', raw_value: 'Ladies Cut Long', reference_type: 'service', is_resolved: false, ...over });

describe('matching a name', () => {
  it('lists services, then each add-on once', () => {
    expect(matchTargets([...services, { id: 'x', name: 'X', addons: services[1]!.addons }]).map((t) => t.name)).toEqual([
      'Cut & Finish',
      'Full Head Colour',
      'X',
      'Fringe Trim (add-on)',
      'Toner (add-on)',
    ]);
    expect(targetOf(choiceForTarget('addon:toner'))).toBe('addon:toner');
    expect(choiceForTarget('')).toBeNull();
  });

  it('opens with the suggestion, and with the decision once there is one', () => {
    const suggested = ref({ ai_suggested_entity_id: 'cut', ai_suggested_entity_type: 'service_item', ai_suggested_variant_id: 'long', ai_suggested_addon_ids: ['fringe'], ai_confidence: 'high' });
    const words = choiceWords(choiceFromRef(suggested), services);
    expect(words).toBe('Cut & Finish, Long hair, with Fringe Trim');
    expect(suggestionLine(suggested, words)).toBe('Suggested: Cut & Finish, Long hair, with Fringe Trim (sure)');
    expect(suggestionLine(ref(), null)).toBe('Nothing like it in ResNeo');
    const decided = { ...suggested, is_resolved: true, resolution_action: 'map', resolved_entity_id: 'toner', resolved_entity_type: 'service_addon' };
    expect(choiceWords(choiceFromRef(decided), services)).toBe('Toner, an add-on');
    // Skipped, then opened again: back to the suggestion.
    expect(choiceFromRef({ ...suggested, is_resolved: true, resolution_action: 'skip' })?.id).toBe('cut');
  });

  it('keeps what was chosen for lone rows when the same add-on is matched again', () => {
    const was = ref({ resolved_entity_id: 'toner', orphan_action: 'book', orphan_service_id: 'cut' });
    expect(choicePayload({ kind: 'addon', id: 'toner', variantId: null, addonIds: [] }, was)).toMatchObject({ orphan_action: 'book', orphan_service_id: 'cut' });
    expect(choicePayload({ kind: 'addon', id: 'fringe', variantId: null, addonIds: [] }, was)).toEqual({ resolved_entity_id: 'fringe', resolved_entity_type: 'service_addon' });
  });
});

describe('who offers a new service', () => {
  const calendars = [{ id: 'sophie' }, { id: 'dan' }, { id: 'kim' }];
  const staff = (over: Partial<StepRef>) => ref({ reference_type: 'staff', is_resolved: true, resolution_action: 'map', ...over });
  const refs = [
    staff({ raw_value: 'Sophie Lane', resolved_entity_id: 'sophie' }),
    staff({ raw_value: 'Daniel Price', resolution_action: 'create', resolved_entity_id: 'dan' }),
    staff({ raw_value: 'Left Us', resolution_action: 'skip', resolved_entity_id: null }),
  ];

  it('starts with the calendars of the staff the file books for it', () => {
    expect(calendarsForNewService(['daniel price '], refs, calendars)).toEqual(['dan']);
    expect(calendarsForNewService(['Sophie Lane', 'Daniel Price', 'Left Us'], refs, calendars)).toEqual(['sophie', 'dan']);
  });

  it('starts with every calendar when the file does not say, or nobody it names has one', () => {
    const all = ['sophie', 'dan', 'kim'];
    expect(calendarsForNewService(undefined, refs, calendars)).toEqual(all);
    expect(calendarsForNewService(['Left Us'], refs, calendars)).toEqual(all);
    expect(calendarsForNewService([''], refs, calendars)).toEqual(all);
  });
});

describe('adding the new services together', () => {
  const draft = (name: string, price: string, looksLike: string | null = null) => ({ reference_id: name, name, looksLike, price, duration: '60', calendarIds: [price] });

  it('reads a service and its option from the name', () => {
    expect(splitOption('Balayage (Long hair)')).toEqual({ service: 'Balayage', option: 'Long hair' });
    expect(splitOption('Cut - Short')).toEqual({ service: 'Cut', option: 'Short' });
    expect(splitOption('Massage: 60 min')).toEqual({ service: 'Massage', option: '60 min' });
    expect(splitOption('Cut & Finish Long hair')).toEqual({ service: 'Cut & Finish', option: 'Long hair' });
    expect(splitOption('Deep Tissue 60 mins')).toEqual({ service: 'Deep Tissue', option: '60 mins' });
    expect(splitOption('Half-head Highlights')).toBeNull();
    expect(splitOption('Root Tint')).toBeNull();
  });

  it('puts options side by side, cheapest first, and what we matched last and unticked', () => {
    const rows = addRows([draft('Tint', '40', 'Root Tint'), draft('Balayage (Long)', '160'), draft('Lash Lift', '45'), draft('Balayage (Short)', '130'), draft('Facial (Deep)', '70')]);
    expect(rows.map((r) => [r.reference_id, r.selected, r.set])).toEqual([
      ['Balayage (Short)', true, 'balayage'],
      ['Balayage (Long)', true, 'balayage'],
      ['Lash Lift', true, null],
      // One name with brackets is a service of its own.
      ['Facial (Deep)', true, null],
      ['Tint', false, null],
    ]);
    // Anyone who does one of them offers the service.
    expect(rows[0]!.calendarIds).toEqual(['130', '160']);
    expect(servicesMade(rows)).toBe(3);
    expect(addedAs(rows[0]!, rows)).toEqual({ create_label: 'Short', create_option_of: 'Balayage' });
    expect(addedAs(rows[2]!, rows)).toEqual({ create_label: 'Lash Lift' });
  });

  it('adds an add-on after the services, and counts it apart', () => {
    const rows = addRows([{ ...draft('Toner', '15'), addonOf: ['Root Tint'] }, draft('Root Tint', '60')]);
    expect(rows.map((r) => [r.reference_id, r.asAddon])).toEqual([['Root Tint', false], ['Toner', true]]);
    expect(addButtonWords(rows)).toBe('Add 1 service and 1 add-on');
    expect(addButtonWords(rows, 2)).toBe('Add 3 services and 1 add-on');
  });

  it('keeps them apart when asked, or when only one is wanted', () => {
    const rows = addRows([draft('Balayage (Long)', '160'), draft('Balayage (Short)', '130')]);
    expect(addedAs({ ...rows[0]!, asOptions: false }, rows)).toEqual({ create_label: 'Balayage (Short)' });
    const one = rows.map((r, i) => ({ ...r, selected: i === 0 }));
    expect(addedAs(one[0]!, one)).toEqual({ create_label: 'Balayage (Short)' });
  });

  it('tries again as an option when the others of its service went in', () => {
    const rows = addRows([draft('Balayage (Long)', '160'), draft('Balayage (Short)', '130')]);
    const left = leftToAdd(rows, [{ reference_id: 'Balayage (Long)' }]);
    expect(left).toHaveLength(1);
    expect(addedAs(left[0]!, left)).toEqual({ create_label: 'Long', create_option_of: 'Balayage' });
  });

  it('offers to agree services together only when nothing about them differs', () => {
    const c = (code?: string, checked = false) => ({ checked, can_check: true, flags: code ? [{ code }] : [] });
    expect(agreeTogether([c(), c('length_differs')])).toBeNull();
    expect(agreeTogether([c(), c(), c('price_differs')])).toMatchObject({ title: '2 services agree with your file', button: 'Both look right' });
    expect(agreeTogether([c(), c('quick_setup'), c(), c(undefined, true)])).toMatchObject({ button: 'All 3 look right', note: expect.stringContaining('just added') });
  });
});

describe('what the step says', () => {
  const check = (over = {}) => ({
    services: [
      { name: 'Cut', checked: true, changed: false },
      { name: 'Colour', checked: false, changed: false },
      { name: 'Tint', checked: false, changed: false },
    ],
    addons: [],
    unnamed: [],
    checked: 1,
    total: 3,
    summary: '1 of 3 services checked',
    ready: false,
    ...over,
  });

  it('counts names first, then checks and questions', () => {
    expect(stepBar(4, check())).toEqual({ text: '4 names still to match', note: 'Match, add or skip each one to see your service checks.' });
    expect(stepBar(0, check())).toEqual({ text: '1 of 3 services checked', note: 'Check the other 2 to continue.' });
    expect(stepBar(0, check({ services: check().services.slice(0, 2) })).note).toBe('Check Colour to continue.');
    expect(stepBar(0, check({ checked: 0, services: check().services.slice(1) })).note).toBe('Check both services to continue.');
    expect(stepBar(0, check({ addons: [{ needs_choice: true }], unnamed: [{ resolved: false }] })).note).toBe(
      'Answer the questions above and check the other 2 to continue.',
    );
    expect(stepBar(0, check({ services: [], checked: 0, total: 0, ready: true }))).toEqual({ text: 'No services to check', note: 'You can continue.' });
  });

  it('leaves names that are missing out of the tabs', () => {
    const staff = [ref({ is_resolved: true }), ref({ is_resolved: true }), ref({ raw_value: ' ' })];
    expect(tabWords('Staff', staff, false)).toBe('Staff: all 2 matched');
    expect(tabWords('Staff', [...staff, ref()], false)).toBe('Staff: 1 to match');
    expect(tabWords('Services', staff, true)).toBe('Services');
  });

  it('folds a checked service down to a line', () => {
    const setup = [{ label: 'Length', value: '45 minutes, then 30 minutes of development' }, { label: 'Price', value: '£60.00' }];
    expect(checkedLine({ names: [{ count: 33 }], setup, options: [] })).toBe('33 appointments. 45 minutes, then 30 minutes of development. £60.00');
    expect(checkedLine({ names: [{ count: 1 }], setup, options: [1, 2] })).toBe('1 appointment. 2 options');
  });

  it('knows which refusals this step settles', () => {
    expect(['SERVICES_CHANGED', 'IMPORT_LOCKED', undefined].map(settledOnServicesStep)).toEqual([true, false, false]);
  });
});
