import { notifications } from '@mantine/notifications';
import { vi } from 'vitest';

import * as dialogs from './dialog.service';
import type { DialogResult } from './dialog.service';
import { RefreshHandler } from './refresh-handler';

vi.mock('./dialog.service', () => ({ confirm: vi.fn() }));

/** Port of the Angular client's `core/services/refresh-handler.spec.ts`. */
describe('RefreshHandler', () => {
  afterEach(() => vi.restoreAllMocks());

  function setUp({ hasChanges = false, answer = 'ok' as DialogResult, found = true }) {
    const calls: string[] = [];
    const unitOfWork = {
      hasChanges: () => hasChanges,
      refresh: () => void calls.push('refresh'),
    };
    const reload = async () => {
      calls.push('reload');
      return found;
    };
    const confirm = vi.mocked(dialogs.confirm).mockReset().mockResolvedValue(answer);
    const show = vi.spyOn(notifications, 'show').mockImplementation(() => '');
    const clear = vi.spyOn(notifications, 'clean').mockImplementation(() => undefined);
    const refresh = () => new RefreshHandler().refresh(unitOfWork, reload);
    return { refresh, confirm, show, clear, calls };
  }

  it('reloads without asking or saying anything when nothing was changed', async () => {
    const { refresh, confirm, show, calls } = setUp({ hasChanges: false });

    expect(await refresh()).toBe(true);
    expect(calls).toEqual(['refresh', 'reload']);
    expect(confirm).not.toHaveBeenCalled();
    expect(show).not.toHaveBeenCalled();
  });

  it('says that the changes were discarded, in place of the messages about them', async () => {
    const { refresh, clear, show, calls } = setUp({ hasChanges: true });

    expect(await refresh()).toBe(true);
    expect(calls).toEqual(['refresh', 'reload']);
    expect(clear).toHaveBeenCalledTimes(1);
    expect(show).toHaveBeenCalledWith(expect.objectContaining({ title: 'Latest data loaded' }));
  });

  it('keeps the changes when the user cancels', async () => {
    const { refresh, clear, show, calls } = setUp({ hasChanges: true, answer: 'cancel' });

    expect(await refresh()).toBe(false);
    expect(calls).toEqual([]);
    expect(clear).not.toHaveBeenCalled();
    expect(show).not.toHaveBeenCalled();
  });

  it('does not say that the latest data is loaded when it no longer exists', async () => {
    const { refresh, show } = setUp({ hasChanges: true, found: false });

    expect(await refresh()).toBe(false);
    expect(show).not.toHaveBeenCalled();
  });
});
