import { ReactNode, useEffect, useId } from 'react';
import { create } from 'zustand';
import { useShallow } from 'zustand/react/shallow';

/**
 * Port of `Common/Toolbar/ToolbarAction.cs`, by way of the Angular client.
 *
 * Angular's version carried a `canExecute` thunk that read signals, so the toolbar re-evaluated it
 * by itself.  In React the screen that owns an action works out `disabled` while it renders and
 * registers the group again, so the toolbar always shows the latest - see `useToolbarGroup`.
 */
export interface ToolbarAction {
  label: string;
  icon?: ReactNode;
  execute: () => void;
  disabled?: boolean;
}

/** Port of `Common/Toolbar/ToolbarGroup`.  `level` controls left-to-right ordering. */
export interface ToolbarGroup {
  level: number;
  actions: ToolbarAction[];
}

/** Flattens groups into one action list, ordered by group level. */
export function toolbarActions(groups: readonly ToolbarGroup[]): ToolbarAction[] {
  return [...groups].sort((a, b) => a.level - b.level).flatMap((group) => group.actions);
}

/**
 * The groups contributed by screens, by the id of the component that contributed each.
 *
 * Port of `Common/Toolbar/IToolbarManager.cs` + `ToolbarManager.cs`, by way of the Angular
 * client's `ToolbarService`.  A Zustand store: a value outside React that components subscribe to
 * with a hook, and that any code can change with `setState`.  The shell combines these groups with
 * its own (see `App`).
 *
 * It was a context provider before.  A provider needed two contexts - the groups, and a setter
 * that never changes - so that a screen registering its group would not render again every time
 * the groups changed, which would have gone round in a loop.  With a store that falls away: a
 * screen only *writes* (`setGroup`, a plain function) and never subscribes, and only the shell
 * reads.  And nothing has to wrap the app.
 */
const useToolbarStore = create<{ groups: ReadonlyMap<string, ToolbarGroup> }>()(() => ({
  groups: new Map(),
}));

function setGroup(id: string, group: ToolbarGroup | null): void {
  useToolbarStore.setState(({ groups }) => {
    const next = new Map(groups);
    if (group) {
      next.set(id, group);
    } else {
      next.delete(id);
    }
    return { groups: next };
  });
}

/**
 * The groups contributed by screens.  `useShallow` compares the list item by item, so the shell
 * renders again only when a group was added, removed or replaced.
 */
export function useToolbarGroups(): readonly ToolbarGroup[] {
  return useToolbarStore(useShallow((state) => [...state.groups.values()]));
}

/**
 * Shows `group` in the toolbar for as long as the calling component is mounted, kept up to date as
 * the component re-renders with new commands or new `disabled` states.
 *
 * The counterpart of Angular's `registerToolbarGroup`, which added the group in the constructor and
 * removed it through `DestroyRef`.  React has no constructor or destroy hook; it has **effects**.
 * `useEffect(fn, deps)` runs `fn` after the component has rendered, and again whenever a value in
 * `deps` changed since the last render; the function `fn` returns is the clean-up, run before the
 * next run and when the component unmounts.  So the first effect below re-registers the group after
 * every render that produced a new one, and the second removes it on unmount.
 */
export function useToolbarGroup(group: ToolbarGroup): void {
  const id = useId();

  useEffect(() => {
    setGroup(id, group);
  }, [id, group]);

  useEffect(() => () => setGroup(id, null), [id]);
}
