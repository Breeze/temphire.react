import { EventAggregator } from './event-aggregator';
import { createQueryClient, queryKeys } from './query-client';

/** The app's query client: what a save and a sign-out do to the cached answers. */
describe('createQueryClient', () => {
  function setUp() {
    const events = new EventAggregator();
    const queryClient = createQueryClient(events);
    queryClient.setQueryData(queryKeys.staffingResourceSearch('Cal'), []);
    queryClient.setQueryData(queryKeys.usage, {});
    const state = (key: readonly unknown[]) => queryClient.getQueryState(key);
    return { events, queryClient, state };
  }

  it('marks every search stale after a save, and nothing else', () => {
    const { events, state } = setUp();

    events.saved({});

    expect(state(queryKeys.staffingResourceSearch('Cal'))?.isInvalidated).toBe(true);
    expect(state(queryKeys.usage)?.isInvalidated).toBe(false);
  });

  it('marks every search stale after a change Quinn saved', () => {
    const { events, state } = setUp();

    events.savedElsewhere({ by: 'Quinn', staffingResourceIds: ['id-1'] });

    expect(state(queryKeys.staffingResourceSearch('Cal'))?.isInvalidated).toBe(true);
  });

  it('forgets everything at sign-out', () => {
    const { events, queryClient } = setUp();

    events.loggedOut();

    expect(queryClient.getQueryCache().getAll()).toEqual([]);
  });
});
