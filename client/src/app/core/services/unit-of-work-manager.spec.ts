import { vi } from 'vitest';

import type { EntityManagerProvider } from './entity-manager-provider';
import { EventAggregator } from './event-aggregator';
import type { UnitOfWork, UnitOfWorkCallbacks } from './unit-of-work';
import { SHARED_UNIT_OF_WORK_KEY, UnitOfWorkManager } from './unit-of-work-manager';

/** A unit of work as far as the managers see one: it can commit, refresh, report changes and be cleared. */
type FakeUnitOfWork = UnitOfWork & { commit(): Promise<void>; clear: ReturnType<typeof vi.fn> };

function fakeUnitOfWork({ onCommitted, onRefreshed }: UnitOfWorkCallbacks): FakeUnitOfWork {
  return {
    commit: async () => onCommitted?.(),
    refresh: () => onRefreshed?.(),
    hasChanges: () => false,
    clear: vi.fn(),
  } as unknown as FakeUnitOfWork;
}

/** Two workspaces, each with its own manager. */
class OrdersManager extends UnitOfWorkManager<FakeUnitOfWork> {
  protected override newUnitOfWork(callbacks: UnitOfWorkCallbacks) {
    return fakeUnitOfWork(callbacks);
  }
}
class InvoicesManager extends UnitOfWorkManager<FakeUnitOfWork> {
  protected override newUnitOfWork(callbacks: UnitOfWorkCallbacks) {
    return fakeUnitOfWork(callbacks);
  }
}

/**
 * The manager is generic: each workspace has its own, for its own unit of work.  Saves and sign-out
 * come as events (`EventAggregator`), and every manager reacts to them itself.  Port of the Angular
 * client's `core/services/unit-of-work-manager.spec.ts`.
 */
describe('UnitOfWorkManager', () => {
  function setUp() {
    const events = new EventAggregator();
    const emProvider = {} as EntityManagerProvider;
    return {
      orders: new OrdersManager(emProvider, events),
      invoices: new InvoicesManager(emProvider, events),
      events,
    };
  }

  it('holds its units of work weakly: a collected one is replaced on the next get', () => {
    // A test can't make the garbage collector run, so `WeakRef` is replaced by one whose target the
    // test can drop, as a collection would.
    const refs: { target: object | undefined }[] = [];
    vi.stubGlobal(
      'WeakRef',
      class {
        target: object | undefined;
        constructor(target: object) {
          this.target = target;
          refs.push(this);
        }
        deref() {
          return this.target;
        }
      },
    );
    try {
      const { orders } = setUp();
      const sandbox = orders.get('order-1');
      expect(orders.get('order-1')).toBe(sandbox);

      refs.forEach((ref) => (ref.target = undefined)); // nothing held it, and it was collected
      expect(orders.has('order-1')).toBe(false);
      expect(orders.get('order-1')).not.toBe(sandbox);
      expect(orders.has('order-1')).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('keeps one unit of work per key, and a new one for each create', () => {
    const { orders } = setUp();
    expect(orders.get(SHARED_UNIT_OF_WORK_KEY)).toBe(orders.get(SHARED_UNIT_OF_WORK_KEY));
    expect(orders.get('order-1')).not.toBe(orders.get(SHARED_UNIT_OF_WORK_KEY));
    expect(orders.create()).not.toBe(orders.create());
  });

  it('announces every save of its units of work, in any workspace', async () => {
    const { orders, invoices, events } = setUp();
    const listener = vi.fn();
    events.onSaved(listener);
    expect(events.lastSave()).toBeNull();

    const order = orders.get('order-1');
    await order.commit();
    const first = events.lastSave();
    expect(first?.unitOfWork?.deref()).toBe(order);

    const invoice = invoices.get('invoice-1');
    await invoice.commit();
    expect(events.lastSave()).not.toBe(first);
    expect(events.lastSave()?.unitOfWork?.deref()).toBe(invoice);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("drops every workspace's shared cache after a save, except the one saved", async () => {
    const { orders, invoices } = setUp();
    const ordersShared = orders.get(SHARED_UNIT_OF_WORK_KEY);
    const invoicesShared = invoices.get(SHARED_UNIT_OF_WORK_KEY);

    await orders.get('order-1').commit();
    expect(ordersShared.clear).toHaveBeenCalledTimes(1);
    expect(invoicesShared.clear).toHaveBeenCalledTimes(1);

    await ordersShared.commit();
    expect(ordersShared.clear).toHaveBeenCalledTimes(1);
    expect(invoicesShared.clear).toHaveBeenCalledTimes(2);
  });

  it("drops every workspace's shared cache after a change saved elsewhere (Quinn)", () => {
    const { orders, invoices, events } = setUp();
    const ordersShared = orders.get(SHARED_UNIT_OF_WORK_KEY);
    const invoicesShared = invoices.get(SHARED_UNIT_OF_WORK_KEY);

    events.savedElsewhere({ by: 'Quinn', staffingResourceIds: ['n1'] });

    expect(ordersShared.clear).toHaveBeenCalledTimes(1);
    expect(invoicesShared.clear).toHaveBeenCalledTimes(1);
  });

  it("drops every workspace's shared cache after a refresh, except the one refreshed", () => {
    const { orders, invoices } = setUp();
    const ordersShared = orders.get(SHARED_UNIT_OF_WORK_KEY);
    const invoicesShared = invoices.get(SHARED_UNIT_OF_WORK_KEY);

    // Its own at once: the screen reloads right after, and Cancel goes back to the shared one.
    orders.get('order-1').refresh();
    expect(ordersShared.clear).toHaveBeenCalledTimes(1);
    expect(ordersShared.clear).toHaveBeenCalledTimes(1);
    expect(invoicesShared.clear).toHaveBeenCalledTimes(1);

    ordersShared.refresh();
    expect(ordersShared.clear).toHaveBeenCalledTimes(1);
    expect(invoicesShared.clear).toHaveBeenCalledTimes(2);
  });

  it('does not announce a refresh as a save: the search list has nothing to reload', () => {
    const { orders, events } = setUp();
    orders.get('order-1').refresh();
    expect(events.lastSave()).toBeNull();
  });

  it('creates no shared unit of work just to clear it', async () => {
    const { orders, invoices } = setUp();
    await orders.get('order-1').commit();
    expect(invoices.has(SHARED_UNIT_OF_WORK_KEY)).toBe(false);
  });

  it("forgets every workspace's units of work at sign-out", () => {
    const { orders, invoices, events } = setUp();
    orders.get('order-1');
    invoices.get(SHARED_UNIT_OF_WORK_KEY);

    events.loggedOut();

    expect(orders.has('order-1')).toBe(false);
    expect(invoices.has(SHARED_UNIT_OF_WORK_KEY)).toBe(false);
  });
});
