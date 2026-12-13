import { NotifyingEntityStore } from 'ideablade-validation';
import { breezeEntityStore } from 'ideablade-validation/breeze';
import {
  Entity,
  EntityAction,
  EntityManager,
  EntityState,
  SaveOptions,
} from 'breeze-client';

import { ChangeNotifier } from './change-notifier';
import { EntityManagerProvider } from './entity-manager-provider';
import { EntityCtor, Repository } from './repository';

/** What a unit of work tells its owner, the manager, which publishes it to the app. */
export interface UnitOfWorkCallbacks {
  /** Called after every successful save. */
  readonly onCommitted?: () => void;
  /** Called by every `refresh()`, once the unit of work is empty and before anything reloads. */
  readonly onRefreshed?: () => void;
}

/**
 * Port of the Angular client's `core/services/unit-of-work.ts`, itself a port of Punch's
 * `UnitOfWork`.
 *
 * A unit of work owns exactly one Breeze `EntityManager`, which is where TempHire's "sandbox
 * editing" comes from: the search list and every read-only view share one unit of work, while each
 * resource being *edited* gets its own.  Cancelling an edit is `manager.rejectChanges()` on that one
 * sandbox, with no effect on anything else on screen.
 *
 * **Breeze entities and React rendering.**  Breeze entities are plain mutable objects: setting
 * `address.city` changes the object in place, and React does not notice.  (React re-renders a
 * component when its *state* changes, and it compares state by identity, so an object changed in
 * place looks unchanged.)  The unit of work bridges the two.  It listens to its manager's
 * `entityChanged`, `hasChangesChanged` and `validationErrorsChanged` events, bumps `version`, and
 * notifies its subscribers.  A component that shows this unit of work's entities calls
 * `useUnitOfWork(unitOfWork)` (see `core/hooks/use-unit-of-work.ts`), which subscribes with
 * `useSyncExternalStore` - so the component renders again, and reads the entities afresh, whenever
 * one of them changes.
 *
 * The Angular version did the same with a counter *signal*, read inside `computed`s.  The two are
 * one idea: a version number that changes whenever an entity does.
 *
 * **An edit undone is no edit.**  Breeze marks an entity Modified on its first property change and
 * keeps it Modified when the user types the old value back.  The unit of work returns such an entity
 * to Unchanged (`unchangedIfReverted`), so Save and Cancel go back to disabled once every field holds
 * what was loaded again.
 */
export class UnitOfWork extends ChangeNotifier {
  protected readonly manager: EntityManager;

  /**
   * The live entities of this unit of work, as a validation entity store: what `store(type)` sees
   * in the validation rules, and what tells the forms that something changed.  The route's
   * validation service uses it for the unit of work it shows, and validates it continuously: the
   * errors that hold up a save (`ResourceMgt`).
   */
  readonly entityStore: NotifyingEntityStore;

  private _version = 0;

  /**
   * Bumped on every change to an entity in this unit of work: a property edit, a state change,
   * attach and detach, accept and reject, `clear()`, and a change to its validation errors.  The
   * snapshot `useUnitOfWork` gives React: a new number means "render again".
   */
  readonly version = (): number => this._version;

  /**
   * @param serviceName the URL root of the server controller of the workspace this unit of work
   *   belongs to: its queries and its saves go there, and nowhere else.
   * @param callbacks called after every save and refresh, so the owner can publish them.  This is
   *   where Punch published `SavedMessage`: the manager announces them (`EventAggregator`).
   */
  constructor(
    protected readonly emProvider: EntityManagerProvider,
    serviceName: string,
    private readonly callbacks: UnitOfWorkCallbacks = {},
  ) {
    super();
    this.manager = emProvider.newManager(serviceName);
    this.entityStore = breezeEntityStore(this.manager);

    const bump = () => {
      this._version++;
      this.notify();
    };
    this.manager.entityChanged.subscribe(bump);
    this.manager.hasChangesChanged.subscribe(bump);
    this.manager.validationErrorsChanged.subscribe(bump);

    this.manager.entityChanged.subscribe(({ entityAction, entity }) => {
      if (entityAction === EntityAction.PropertyChange && entity) unchangedIfReverted(entity);
    });
  }

  /** Whether anything is waiting to be saved - port of `IUnitOfWork.HasChanges`. */
  hasChanges(): boolean {
    return this.manager.hasChanges();
  }

  getChanges(): Entity[] {
    return this.manager.getChanges();
  }

  /** Port of `IUnitOfWork.CommitAsync`. */
  async commit(): Promise<Entity[]> {
    const saveOptions = new SaveOptions({ resourceName: 'SaveChanges' });
    const saveResult = await this.manager.saveChanges(null, saveOptions);

    this.callbacks.onCommitted?.();

    return saveResult.entities;
  }

  /** Port of `IUnitOfWork.Rollback`. */
  rollback(): void {
    this.manager.rejectChanges();
  }

  /**
   * Port of `IUnitOfWork.Clear` - drops everything and re-seeds the lookup entities.  Announces
   * nothing: the managers empty their shared units of work with it.  To reload what a screen shows,
   * use `refresh()`.
   */
  clear(): void {
    this.emProvider.clear(this.manager);
  }

  /**
   * Drops everything, unsaved changes included, for the caller to load again from the server.  As
   * after a save, what the shared units of work hold may be older than what is loaded next, so it is
   * announced and every manager drops its shared cache: no screen has to.
   */
  refresh(): void {
    this.clear();
    this.callbacks.onRefreshed?.();
  }

  protected createRepository<T extends Entity>(
    entityCtor: EntityCtor<T>,
    isCached = false,
  ): Repository<T> {
    return new Repository(this.manager, entityCtor, isCached);
  }
}

/**
 * Returns a Modified entity to Unchanged once none of its properties differs from its original value
 * any more.  Breeze's `getChangedProperties` does the comparing: dates by time, and complex and array
 * properties by their contents.  Each entity is judged on its own, so a resource whose fields are back
 * to their originals is Unchanged even while one of its addresses is still Modified (or Added), and
 * `hasChanges` stays true for that address.
 */
function unchangedIfReverted(entity: Entity): void {
  const aspect = entity.entityAspect;
  if (aspect.entityState === EntityState.Modified && aspect.getChangedProperties().length === 0) {
    aspect.setUnchanged();
  }
}
