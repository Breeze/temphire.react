/**
 * The base of `UnitOfWork`: tells subscribers that its Breeze entities changed.
 *
 * New in the React port; it takes the place of Angular's `changes` signal.
 *
 * In Angular, a service exposed signals, and a template that read one re-rendered when it changed.
 * React has no signals: a component renders again when *its* state changes.  The bridge is React's
 * `useSyncExternalStore(subscribe, getSnapshot)` hook - an "external store" is anything with those
 * two functions.  `UnitOfWork` extends this class, calls `notify()` whenever an entity changes, and
 * exposes a version number; a component reads it with `useUnitOfWork` and renders again on every
 * `notify()`.
 *
 * The services whose state is a plain immutable snapshot - the session, Quinn's conversation - keep
 * it in a Zustand store instead (`AuthService.store`, `QuinnConversation.store`), which is the same
 * idea packaged as a library.  A unit of work can't: its state is Breeze entities, changed in place.
 *
 * `subscribe` is an arrow function so it can be handed to React without binding it: React calls it
 * with no `this`.
 */
export class ChangeNotifier {
  private readonly listeners = new Set<() => void>();

  /** Registers a listener; returns the function that removes it again. */
  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  protected notify(): void {
    for (const listener of [...this.listeners]) {
      listener();
    }
  }
}
