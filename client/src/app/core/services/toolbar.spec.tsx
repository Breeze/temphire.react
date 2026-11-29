import { renderHook } from '@testing-library/react';

import { ToolbarGroup, useToolbarGroup, useToolbarGroups } from './toolbar';

/** The toolbar store: what a screen contributes, as the shell sees it. */
describe('toolbar', () => {
  const group = (label: string): ToolbarGroup => ({ level: 1, actions: [{ label, execute: () => {} }] });

  it("shows a screen's group while it is mounted, in its latest version", () => {
    const shell = renderHook(() => useToolbarGroups());
    const labels = () => shell.result.current.flatMap((g) => g.actions.map((a) => a.label));

    const screen = renderHook(({ contributed }) => useToolbarGroup(contributed), {
      initialProps: { contributed: group('Add') },
    });
    expect(labels()).toEqual(['Add']);

    screen.rerender({ contributed: group('Save') });
    expect(labels()).toEqual(['Save']);

    screen.unmount();
    expect(labels()).toEqual([]);
  });

  it('keeps the groups of two screens apart', () => {
    const shell = renderHook(() => useToolbarGroups());
    const first = renderHook(() => useToolbarGroup(group('Add')));
    const second = renderHook(() => useToolbarGroup(group('Help')));

    expect(shell.result.current).toHaveLength(2);

    first.unmount();
    expect(shell.result.current.map((g) => g.actions[0].label)).toEqual(['Help']);
    second.unmount();
  });
});
