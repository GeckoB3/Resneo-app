import {
  createContext,
  useContext,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';

/**
 * Where the booking panel's primary action bar is drawn (DD-16).
 *
 * The panel (`BookingDetailContent`) decides what the bar holds, because it owns the booking's
 * state and every handler; the host (the sheet, the full-screen route) owns the layout, and the
 * bar must sit OUTSIDE its ScrollView so it stays fixed at the bottom however far the body
 * scrolls. The panel hands the bar to the host through this slot: a tiny store the panel writes on
 * each render and only the host's outlet reads, so the host itself never re-renders for it (and
 * the panel, its child, is not re-rendered in a loop).
 *
 * With no host slot (a test, or a host that has none) the bar draws inline where the panel put it.
 */
export interface ActionBarSlotStore {
  get: () => ReactNode;
  set: (node: ReactNode) => void;
  subscribe: (listener: () => void) => () => void;
}

export function createActionBarSlotStore(): ActionBarSlotStore {
  let node: ReactNode = null;
  const listeners = new Set<() => void>();
  return {
    get: () => node,
    set: (next) => {
      if (next === node) return;
      node = next;
      for (const listener of listeners) listener();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

const SlotContext = createContext<ActionBarSlotStore | null>(null);

/** A host's slot, stable for its lifetime. */
export function useActionBarSlot(): ActionBarSlotStore {
  const [store] = useState(createActionBarSlotStore);
  return store;
}

export function ActionBarSlotProvider({ store, children }: { store: ActionBarSlotStore; children: ReactNode }) {
  return <SlotContext.Provider value={store}>{children}</SlotContext.Provider>;
}

/** Draws whatever the panel put in the slot. Place it after the host's ScrollView. */
export function ActionBarSlotOutlet({ store }: { store: ActionBarSlotStore }) {
  const node = useSyncExternalStore(store.subscribe, store.get, store.get);
  return <>{node}</>;
}

/** The panel's side: sends `children` to the host's slot, or draws them here when there is none. */
export function ActionBarPortal({ children }: { children: ReactNode }) {
  const store = useContext(SlotContext);
  useLayoutEffect(() => {
    store?.set(children);
  });
  useLayoutEffect(() => () => store?.set(null), [store]);
  return store ? null : <>{children}</>;
}
