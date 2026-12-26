import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { occurrenceKey } from "../lib/calendar.js";
import { ApiError, apiFetch } from "./client.js";
import { ME_KEY, signOutLocally } from "./queryClient.js";

/** Every bill due date between two ISO dates, with its status and amount. */
export function useOccurrences(start, end) {
  return useQuery({
    queryKey: ["occurrences", start, end],
    queryFn: ({ signal }) =>
      apiFetch(`/occurrences?${new URLSearchParams({ start, end })}`, { signal }),
  });
}

/** People and their pay schedules; archived people are included only when asked for. */
export function useEarners(includeInactive = false) {
  return useQuery({
    queryKey: ["earners", { includeInactive }],
    queryFn: ({ signal }) => apiFetch(`/earners?include_inactive=${includeInactive}`, { signal }),
  });
}

/**
 * Change one due date's status, keeping any one-off amount. The calendar shows it at once and reverts if saving
 * fails; changes are saved one at a time in order, and data reloads once the last one is done.
 */
export function useSetBillStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ["bill-status"],
    scope: { id: "bill-status" },
    mutationFn: ({ occurrence, status }) =>
      apiFetch(`/bills/${occurrence.bill_id}/occurrences/${occurrence.scheduled_date}`, {
        method: "PUT",
        body: { status },
      }),
    onMutate: async ({ occurrence, status }) => {
      await queryClient.cancelQueries({ queryKey: ["occurrences"] });
      const previous = queryClient.getQueriesData({ queryKey: ["occurrences"] });
      queryClient.setQueriesData({ queryKey: ["occurrences"] }, (items) =>
        items?.map((item) => (occurrenceKey(item) === occurrenceKey(occurrence) ? { ...item, status } : item))
      );
      return { previous };
    },
    onError: (_error, _variables, context) => {
      for (const [key, data] of context?.previous ?? []) queryClient.setQueryData(key, data);
    },
    onSettled: () => {
      if (queryClient.isMutating({ mutationKey: ["bill-status"] }) > 1) return;
      for (const key of ["occurrences", "summary", "overdue", "debts", "savings"]) {
        queryClient.invalidateQueries({ queryKey: [key] });
      }
    },
  });
}

/** Every unpaid bill due before today, for the calendar's overdue count; rechecked every few minutes so a new day shows up. */
export function useOverdue() {
  return useQuery({
    queryKey: ["overdue"],
    queryFn: ({ signal }) => apiFetch("/overdue", { signal }),
    refetchInterval: 5 * 60_000,
  });
}

/** Invalidate everything a bill change can affect: the bill list, calendar, weekly summary, overdue count, debts and savings. */
function refreshAfterBillChange(queryClient) {
  for (const key of ["bills", "occurrences", "summary", "overdue", "debts", "savings"]) {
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

/**
 * One bill, for a form to start from: loaded fresh each time the form opens, then left alone so a background
 * refresh can't replace what is being typed.
 */
export function useBill(id) {
  return useQuery({
    queryKey: ["bill", id],
    queryFn: ({ signal }) => apiFetch(`/bills/${id}`, { signal }),
    staleTime: Infinity,
    gcTime: 0,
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

/** Give one due date its own amount and day: { amount_override, moved_to }, null for the bill's usual. */
export function useAdjustOccurrence() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ occurrence, changes }) =>
      apiFetch(`/bills/${occurrence.bill_id}/occurrences/${occurrence.scheduled_date}/adjustment`, {
        method: "PUT",
        body: changes,
      }),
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

/** Household settings, or null until they have been saved for the first time. */
export function useHouseholdSettings() {
  return useQuery({
    queryKey: ["settings"],
    queryFn: async ({ signal }) => {
      try {
        return await apiFetch("/settings", { signal });
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return null;
        throw error;
      }
    },
  });
}

/** "?savings_amounts=per_month" when savings transfers should keep about the same each month, otherwise "". */
function savingsQuery(savingsAmounts) {
  return savingsAmounts === "per_month" ? "?savings_amounts=per_month" : "";
}

/**
 * Choose where budget weeks start: { follows_earner_id } or { budget_anchor_payday, budget_weeks_per_period }.
 * Savings transfers move to the new paydays, so bills refresh too.
 */
export function useSaveHouseholdSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ body, savingsAmounts }) =>
      apiFetch(`/settings${savingsQuery(savingsAmounts)}`, { method: "PUT", body }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["settings"] });
      refreshAfterBillChange(queryClient);
    },
  });
}

/** Invalidate everything a change to someone's pay can affect, including weeks and savings transfers that follow them. */
function refreshAfterEarnerChange(queryClient) {
  for (const key of ["earners", "settings"]) {
    queryClient.invalidateQueries({ queryKey: [key] });
  }
  refreshAfterBillChange(queryClient);
}

/** Add a person. */
export function useCreateEarner() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body) => apiFetch("/earners", { method: "POST", body }),
    onSuccess: () => refreshAfterEarnerChange(queryClient),
  });
}

/** Change some of a person's settings (including archiving and restoring); savingsAmounts works as for settings. */
export function useUpdateEarner() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, changes, savingsAmounts }) =>
      apiFetch(`/earners/${id}${savingsQuery(savingsAmounts)}`, { method: "PATCH", body: changes }),
    onSuccess: () => refreshAfterEarnerChange(queryClient),
  });
}

/** Permanently delete a person and their recorded hours. */
export function useDeleteEarner() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id) => apiFetch(`/earners/${id}`, { method: "DELETE" }),
    onSuccess: () => refreshAfterEarnerChange(queryClient),
  });
}

/** Payday-to-payday windows projected forward from the latest bank balance; changing the count keeps the old rows until the new ones arrive. */
export function useSummary(windowCount) {
  return useQuery({
    queryKey: ["summary", windowCount],
    queryFn: ({ signal }) => apiFetch(`/summary?windows=${windowCount}`, { signal }),
    placeholderData: keepPreviousData,
  });
}

/** Save a new bank balance reading. */
export function useRecordBalance() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body) => apiFetch("/balances", { method: "POST", body }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["summary"] });
      queryClient.invalidateQueries({ queryKey: ["balances"] });
    },
  });
}

/** Say the latest bank balance already includes the bills marked paid since it was entered. */
export function useConfirmBalance() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id) => apiFetch(`/balances/${id}/confirm`, { method: "POST" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["summary"] }),
  });
}

/** Record hours worked in one workweek, or clear them (hours null) to fall back to the usual hours. */
export function useSetHours() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ earnerId, weekStart, hours }) =>
      hours === null
        ? apiFetch(`/earners/${earnerId}/hours/${weekStart}`, { method: "DELETE" })
        : apiFetch(`/earners/${earnerId}/hours/${weekStart}`, { method: "PUT", body: { hours } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["summary"] }),
  });
}

/** Set the take-home amount expected for one paycheck, or pass net: null to go back to the calculation. */
export function useSetPaycheckAmount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ earnerId, payday, net }) =>
      net === null
        ? apiFetch(`/earners/${earnerId}/paychecks/${payday}`, { method: "DELETE" })
        : apiFetch(`/earners/${earnerId}/paychecks/${payday}`, { method: "PUT", body: { net } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["summary"] }),
  });
}

/** The signed-in user, or null when nobody is signed in. */
export function useMe() {
  return useQuery({
    queryKey: ME_KEY,
    queryFn: async ({ signal }) => {
      try {
        return await apiFetch("/auth/me", { signal });
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return null;
        throw error;
      }
    },
  });
}

/** Sign in with email and password; on success the app replaces the sign-in page. */
export function useLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body) => apiFetch("/auth/login", { method: "POST", body }),
    onSuccess: (user) => queryClient.setQueryData(ME_KEY, user),
  });
}

/** Sign this browser out and drop every cached record so nothing is left on screen. */
export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiFetch("/auth/logout", { method: "POST" }),
    onSuccess: () => signOutLocally(queryClient),
  });
}

/** Change your own password; other browsers signed in to your account are signed out. */
export function useChangePassword() {
  return useMutation({
    mutationFn: (body) => apiFetch("/auth/password", { method: "PUT", body }),
  });
}

/** Server status: whether the API is reachable, and whether this deployment is the public demo. */
export function useHealth({ refetchInterval } = {}) {
  return useQuery({
    queryKey: ["health"],
    queryFn: ({ signal }) => apiFetch("/health", { signal }),
    refetchInterval,
  });
}

/** On the demo site, sign in as the sample-data account without a password. */
export function useDemoSignIn() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiFetch("/auth/demo", { method: "POST" }),
    onSuccess: (user) => queryClient.setQueryData(ME_KEY, user),
  });
}

/** The Debts tab: open debts with today's balances, totals, and both payoff orders with extra money each month. */
export function useDebtOverview(extra) {
  return useQuery({
    queryKey: ["debts", "overview", extra],
    queryFn: ({ signal }) => apiFetch(`/debts/overview?${new URLSearchParams({ extra })}`, { signal }),
    placeholderData: (previous) => previous,
  });
}

/** A debt write that refreshes the Debts tab afterwards. */
function useDebtMutation(mutationFn) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn, onSuccess: () => queryClient.invalidateQueries({ queryKey: ["debts"] }) });
}

/** Add a debt with its latest statement balance. */
export function useCreateDebt() {
  return useDebtMutation((body) => apiFetch("/debts", { method: "POST", body }));
}

/** Change a debt, including marking it paid off, closed, or back to open. */
export function useUpdateDebt() {
  return useDebtMutation(({ id, changes }) => apiFetch(`/debts/${id}`, { method: "PATCH", body: changes }));
}

/** Permanently delete a debt and its history. */
export function useDeleteDebt() {
  return useDebtMutation((id) => apiFetch(`/debts/${id}`, { method: "DELETE" }));
}

/** Record a statement balance for a debt. */
export function useAddDebtBalance() {
  return useDebtMutation(({ id, body }) => apiFetch(`/debts/${id}/balances`, { method: "POST", body }));
}

/** Record a payment made outside the debt's linked bill. */
export function useAddDebtPayment() {
  return useDebtMutation(({ id, body }) => apiFetch(`/debts/${id}/payments`, { method: "POST", body }));
}

/** A debt's saved entries, newest first: { payments, balances }, for finding and deleting a mistake. */
export function useDebtHistory(id) {
  return useQuery({
    queryKey: ["debts", "history", id],
    queryFn: async ({ signal }) => {
      const [payments, balances] = await Promise.all([
        apiFetch(`/debts/${id}/payments`, { signal }),
        apiFetch(`/debts/${id}/balances`, { signal }),
      ]);
      return { payments, balances };
    },
  });
}

/** Delete a payment logged by mistake. */
export function useDeleteDebtPayment() {
  return useDebtMutation(({ id, entryId }) => apiFetch(`/debts/${id}/payments/${entryId}`, { method: "DELETE" }));
}

/** Delete a statement balance entered by mistake; the one before it takes over. */
export function useDeleteDebtBalance() {
  return useDebtMutation(({ id, entryId }) => apiFetch(`/debts/${id}/balances/${entryId}`, { method: "DELETE" }));
}

/** Savings goals with today's balances, totals and archived goals. */
export function useSavings() {
  return useQuery({ queryKey: ["savings"], queryFn: ({ signal }) => apiFetch("/savings", { signal }) });
}

/** A savings write; goals own transfer bills, so the calendar, bills and weekly numbers refresh too. */
function useSavingsMutation(mutationFn) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn, onSuccess: () => refreshAfterBillChange(queryClient) });
}

/** Add a savings goal and its every-payday transfer. */
export function useCreateGoal() {
  return useSavingsMutation((body) => apiFetch("/savings", { method: "POST", body }));
}

/** Change a goal, including archiving or restoring it. */
export function useUpdateGoal() {
  return useSavingsMutation(({ id, changes }) => apiFetch(`/savings/${id}`, { method: "PATCH", body: changes }));
}

/** Delete a goal with its history and transfer bill. */
export function useDeleteGoal() {
  return useSavingsMutation((id) => apiFetch(`/savings/${id}`, { method: "DELETE" }));
}

/** Record the balance read off a savings account. */
export function useAddSavingsBalance() {
  return useSavingsMutation(({ id, body }) => apiFetch(`/savings/${id}/balances`, { method: "POST", body }));
}
