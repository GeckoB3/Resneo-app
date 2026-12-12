import {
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
