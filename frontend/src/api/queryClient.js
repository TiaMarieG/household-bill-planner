import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import { ApiError } from "./client.js";

export const ME_KEY = ["me"];

/** Retry network and server failures twice, but never retry a request the server rejected. */
export function shouldRetry(failureCount, error) {
  if (error instanceof ApiError && error.status < 500) return false;
  return failureCount < 2;
}

/** Forget the signed-in user and every cached record, which shows the sign-in page. */
export function signOutLocally(queryClient) {
  queryClient.setQueryData(ME_KEY, null);
  queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== ME_KEY[0] });
}

/**
 * Shared cache; refetching when the window regains focus picks up changes the other person made.
 * Any 401 (an expired or revoked session) signs this browser out instead of showing an error.
 */
export function createQueryClient({ retry = shouldRetry } = {}) {
  const onError = (error) => {
    if (error instanceof ApiError && error.status === 401) signOutLocally(queryClient);
  };
  const queryClient = new QueryClient({
    queryCache: new QueryCache({ onError }),
    mutationCache: new MutationCache({ onError }),
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        refetchOnWindowFocus: true,
        retry,
      },
    },
  });
  return queryClient;
}
