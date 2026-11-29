import { QueryClient } from '@tanstack/react-query';

import { EventAggregator } from './event-aggregator';

/**
 * The app's TanStack Query client: the cache for data that is only *shown*, not edited - the search
 * list, the usage page, address suggestions.
 *
 * New in the React port, replacing hand-written loading effects.  A component asks for data with
 * `useQuery({ queryKey, queryFn })`: the client runs `queryFn`, keeps the answer under `queryKey`,
 * tells the component whether it is loading or failed, drops an answer that a newer request has
 * replaced, and shares one request between components asking for the same key.  The Angular
 * client's `resource()` and `httpResource()` did part of that; React has nothing built in.
 *
 * Breeze entities do not go through here.  Breeze's `EntityManager` is already the cache for them
 * and tracks their changes; a second cache over the same entities would only disagree with it.
 *
 * Created once in `createAppServices`; `main.tsx` provides it with `<QueryClientProvider>`.
 */
export function createQueryClient(events: EventAggregator): QueryClient {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        // As before: a failed request is reported at once, not retried three times first.
        retry: false,
        // As before: the lists reload after a save (below) and on Refresh, not whenever the
        // window gets the focus back.
        refetchOnWindowFocus: false,
      },
    },
  });

  // A save anywhere - in a unit of work, or by Quinn on the server - can change the search list:
  // reload it.  Port of the search list's `IHandle<SavedMessage>`.  The unit-of-work managers
  // subscribed first (they are created before this), so the shared unit of work's cache is gone by
  // the time the list asks again.
  events.onSaved(() => void queryClient.invalidateQueries({ queryKey: queryKeys.staffingResources }));

  // Nothing one user saw is kept for the next.
  events.onLoggedOut(() => queryClient.clear());

  return queryClient;
}

/**
 * The query keys, in one place.  A key is an array; invalidating a key also invalidates every key
 * that starts with it, so `staffingResources` covers every search.
 */
export const queryKeys = {
  staffingResources: ['staffingResources'] as const,
  staffingResourceSearch: (text: string) => ['staffingResources', 'search', text] as const,
  usage: ['usage'] as const,
  addressSuggestions: (text: string) => ['addressSuggestions', text] as const,
};
