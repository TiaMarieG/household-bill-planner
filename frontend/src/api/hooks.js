import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "./client.js";

/** Every bill due date between two ISO dates, with its status and amount. */
export function useOccurrences(start, end) {
  return useQuery({
    queryKey: ["occurrences", start, end],
    queryFn: ({ signal }) =>
      apiFetch(`/occurrences?${new URLSearchParams({ start, end })}`, { signal }),
  });
}

/** Active people and their pay schedules. */
export function useEarners() {
  return useQuery({
    queryKey: ["earners"],
    queryFn: ({ signal }) => apiFetch("/earners", { signal }),
  });
}

/** Change one due date's status, keeping any one-off amount it already has. */
export function useSetBillStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ occurrence, status }) =>
      apiFetch(`/bills/${occurrence.bill_id}/occurrences/${occurrence.due_date}`, {
        method: "PUT",
        body: {
          status,
          amount_override: occurrence.amount_overridden ? occurrence.amount : null,
        },
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["occurrences"] });
      queryClient.invalidateQueries({ queryKey: ["summary"] });
    },
  });
}

/** Invalidate everything a bill change can affect: the bill list, calendar and weekly summary. */
function refreshAfterBillChange(queryClient) {
  for (const key of ["bills", "occurrences", "summary"]) {
    queryClient.invalidateQueries({ queryKey: [key] });
  }
}

/** Bills, optionally including archived ones. */
export function useBills(includeInactive) {
  return useQuery({
    queryKey: ["bills", { includeInactive }],
    queryFn: ({ signal }) => apiFetch(`/bills?include_inactive=${includeInactive}`, { signal }),
  });
}

/** Add a bill. */
export function useCreateBill() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body) => apiFetch("/bills", { method: "POST", body }),
    onSuccess: () => refreshAfterBillChange(queryClient),
  });
}

/** Change some fields of a bill (including archiving and restoring). */
export function useUpdateBill() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, changes }) => apiFetch(`/bills/${id}`, { method: "PATCH", body: changes }),
    onSuccess: () => refreshAfterBillChange(queryClient),
  });
}

/** Permanently delete a bill and its payment history. */
export function useDeleteBill() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id) => apiFetch(`/bills/${id}`, { method: "DELETE" }),
    onSuccess: () => refreshAfterBillChange(queryClient),
  });
}
