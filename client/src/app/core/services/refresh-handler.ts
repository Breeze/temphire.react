import { notifications } from '@mantine/notifications';

import { confirm } from './dialog.service';
import type { UnitOfWork } from './unit-of-work';

/** What the handler needs of a unit of work. */
export type RefreshableUnitOfWork = Pick<UnitOfWork, 'hasChanges' | 'refresh'>;

/** What the user is told after a refresh that discarded unsaved changes. */
const CHANGES_DISCARDED = {
  title: 'Latest data loaded',
  message: 'Your unsaved changes were discarded. You now see what is saved, including changes by other users.',
};

/**
 * Refreshes what a workspace shows: the refresh logic every workspace shares, so none has to
 * remember it.  The counterpart of `SaveHandler`.  Port of the Angular client's
 * `RefreshHandler`; created once in `createAppServices` (`useServices().refreshHandler`).
 *
 * It asks before discarding unsaved changes, refreshes the unit of work and has the workspace load its
 * data again.  When changes were discarded, a message says so, because the screen may not show it:
 * after two users add the same skill, the second one's is replaced by the first one's, which looks the
 * same.
 *
 * Dropping the shared caches, which the refreshed data outdates, follows from the unit of work's
 * refreshed event (`EventAggregator`), as after a save.
 */
export class RefreshHandler {
  /**
   * @param reload loads the workspace's data into the emptied unit of work and shows it.  Resolves
   *   with false when the data no longer exists.
   * @returns true when refreshed; false when the user kept their changes, or the data is gone.
   */
  async refresh(unitOfWork: RefreshableUnitOfWork, reload: () => Promise<boolean>): Promise<boolean> {
    const hadChanges = unitOfWork.hasChanges();
    if (
      hadChanges &&
      (await confirm(
        'There are unsaved changes. Refreshing the data will discard all unsaved changes.',
      )) !== 'ok'
    ) {
      return false;
    }

    unitOfWork.refresh();
    if (!(await reload())) {
      return false;
    }

    if (hadChanges) {
      // An error about the discarded changes, such as a refused save, no longer applies.
      notifications.clean();
      notifications.show({ color: 'blue', ...CHANGES_DISCARDED, autoClose: 6000 });
    }
    return true;
  }
}
