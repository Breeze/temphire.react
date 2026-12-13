import { EntityManagerProvider } from './entity-manager-provider';
import { EventAggregator } from './event-aggregator';
import { UnitOfWork, UnitOfWorkCallbacks } from './unit-of-work';

/** The key used for the single shared, view-only unit of work.  DevForce used `Guid.Empty`. */
export const SHARED_UNIT_OF_WORK_KEY = '00000000-0000-0000-0000-000000000000';

/**
 * Port of the Angular client's `core/services/unit-of-work-manager.ts`, itself a port of Punch's
 * `IUnitOfWorkManager<T>`.  Each workspace has a manager of its own, for its own kind of unit of
 * work: `ResourceMgtUnitOfWorkManager` is Resource Management's.  A subclass only says how to create
 * its unit of work (`newUnitOfWork`).
 *
 *  - `get(SHARED_UNIT_OF_WORK_KEY)` returns the one long-lived unit of work that every *read-only*
 *    screen of the workspace shares.
 *  - `get(resourceId)` returns a **sandbox** unit of work dedicated to editing that one resource,
 *    with its own `EntityManager`, so `Cancel` is a `rejectChanges()` on the sandbox alone.
 *
 * **The cache holds its units of work weakly**, as Punch's did (Cocktail's `ObjectManager` kept them
 * in a `WeakRefDictionary`): a unit of work stays as long as a screen holds it, and once nothing
 * does, the garbage collector may take it and the next `get` creates a new one.  So a cancelled or
 * saved edit leaves nothing behind, with no code to release it.  Until the collector runs, `get`
 * can still return the old one, which is harmless.  A `FinalizationRegistry` removes the keys of
 * collected units of work.
 *
 * **Saves, refreshes and sign-out come as events** (`EventAggregator`), as `SavedMessage` and
 * `LoggedOutMessage` did in Punch.  A unit of work announces its saves and refreshes there, and
 * every manager - every workspace's - subscribes when it is created: after a save or a refresh it
 * drops its shared cache, and at sign-out it forgets every unit of work.  Nobody calls a manager for
 * any of them.  A manager lives as long as the app, so it never unsubscribes.  (Angular: an
 * `effect` reading the event's signal.)
 */
export abstract class UnitOfWorkManager<T extends UnitOfWork> {
  private readonly cache = new Map<string, WeakRef<T>>();

  /** Removes a key once its unit of work is collected, unless the key has a newer one by then. */
  private readonly collected = new FinalizationRegistry<string>((key) => {
    if (!this.cache.get(key)?.deref()) {
      this.cache.delete(key);
    }
  });

  constructor(
    protected readonly emProvider: EntityManagerProvider,
    private readonly events: EventAggregator,
  ) {
    // `IHandle<SavedMessage>` and `IHandle<LoggedOutMessage>`.  Listeners run synchronously, as
    // soon as the save has committed or the unit of work was refreshed: before anything reloads.
    events.onSaved((save) => this.dropSharedCache(save.unitOfWork?.deref()));
    events.onRefreshed((refresh) => this.dropSharedCache(refresh.unitOfWork.deref()));
    events.onLoggedOut(() => this.forgetAll());
  }

  /**
   * Creates the workspace's unit of work.
   *
   * @param callbacks to be passed to the unit of work, which calls them after every save and refresh.
   */
  protected abstract newUnitOfWork(callbacks: UnitOfWorkCallbacks): T;

  /** Returns the unit of work for `key`, creating it if there is none, or it has been collected. */
  get(key: string): T {
    let unitOfWork = this.find(key);

    if (!unitOfWork) {
      unitOfWork = this.create();
      this.add(key, unitOfWork);
    }

    return unitOfWork;
  }

  /**
   * Creates a unit of work without keeping it under a key - port of `IUnitOfWorkManager.Create`.
   * See `add`.  Its saves and refreshes are announced as events.
   */
  create(): T {
    const unitOfWork = this.newUnitOfWork({
      onCommitted: () => this.events.saved(unitOfWork),
      onRefreshed: () => this.events.refreshed(unitOfWork),
    });
    return unitOfWork;
  }

  /**
   * Keeps a unit of work under a key.  Used when adding a resource: the sandbox has to be created
   * *before* the new resource has an id, then filed under that id once it does.
   */
  add(key: string, unitOfWork: T): void {
    this.cache.set(key, new WeakRef(unitOfWork));
    this.collected.register(unitOfWork, key);
  }

  /** Whether `key` has a unit of work that hasn't been collected. */
  has(key: string): boolean {
    return this.find(key) !== undefined;
  }

  /** Forgets a sandbox at once, such as one whose resource was deleted. */
  remove(key: string): void {
    if (key !== SHARED_UNIT_OF_WORK_KEY) {
      this.cache.delete(key);
    }
  }

  /**
   * After a save or a refresh: drops the shared unit of work's cache, unless there is none (yet, or
   * any more) or it is `source`, the one just saved or refreshed.
   *
   * Any workspace's save can change what this one has loaded, and it happened in a sandbox, so the
   * shared unit of work still holds whatever it last loaded, including children the save just
   * deleted.  A Breeze query merge never detaches cached entities the server omitted, so re-querying
   * would not remove them; the cache has to be dropped and re-seeded.
   *
   * A refreshed sandbox loads data newer than the shared cache holds, perhaps with other users'
   * changes, so going back to the shared unit of work (Cancel) would show the older data.
   */
  protected dropSharedCache(source: object | undefined): void {
    const shared = this.find(SHARED_UNIT_OF_WORK_KEY);
    if (shared && shared !== source) {
      shared.clear();
    }
  }

  /** At sign-out: forgets every unit of work. */
  protected forgetAll(): void {
    this.cache.clear();
  }

  /** The unit of work kept under `key`, if it hasn't been collected. */
  private find(key: string): T | undefined {
    return this.cache.get(key)?.deref();
  }
}
