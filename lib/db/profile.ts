import "server-only";
import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/database.types";
import { describeReadError, describeWriteError, logDbError, sessionUserId } from "@/lib/db/errors";

type ProfileRow = Database["public"]["Tables"]["profiles"]["Row"];
type ProfileUpdate = Database["public"]["Tables"]["profiles"]["Update"];

export type DbResult<T> = { data: T; error: null } | { data: null; error: string };

// Only these columns have an UPDATE grant (see CLAUDE.md "Data layer
// rules"). id/created_at/invite_code are owned by handle_new_user() --
// an UPDATE touching any of them fails with a bare permission-denied error, so this
// type is restricted at compile time rather than left to that runtime
// surprise.
export type UpdateProfilePatch = Pick<
  ProfileUpdate,
  "first_name" | "last_name" | "username" | "phone" | "preferred_name" | "lastlogin" | "updated_at"
>;

// No `.eq("id", ...)` needed: the profiles RLS policy already scopes
// both SELECT and UPDATE to `id = auth.uid()`, and there is exactly one
// row per user, so an unfiltered query already resolves to "mine."
export async function getProfile(): Promise<DbResult<ProfileRow>> {
  const supabase = await createClient();

  const { data, error } = await supabase.from("profiles").select("*").single();

  if (error) {
    return { data: null, error: describeReadError(error, "profile") };
  }

  return { data, error: null };
}

export type LoginGreeting = {
  // Raw profile values -- '' / null when unset. Resolve them through
  // lib/displayName.ts, never directly.
  firstName: string;
  lastName: string;
  preferredName: string | null;
  /**
   * lastlogin as it stood *before* this request bumped it -- i.e. when the
   * user was last active. null on the very first login. The dashboard's
   * "since you were last here" strip keys off this.
   */
  previousLoginAt: string | null;
};

// Cached per-request (see lib/auth/dal.ts requireUser for the same
// pattern): app/(app)/layout.tsx calls this so the read-before-write runs
// for every entry into an authenticated route -- not just lib/auth/actions.ts
// login(), which only one of the two session-creating flows goes through
// (the email-confirmation callback in app/auth/confirm/route.ts verifies
// the OTP and redirects straight to /dashboard, bypassing login()
// entirely). The dashboard page calls it again to read the greeting values
// without a second round trip.
//
// The read-then-write is a single round trip: record_login() (migrations
// 17, 34) captures the name fields and prior lastlogin, stamps lastlogin =
// now(), and returns the old values -- all in one call, on the critical
// path of every authenticated route.
//
// Not the source of "is this their first login": lastlogin is stamped on
// every request, so previousLoginAt is null only on the account's very
// first page load. That's decided once per session instead -- see
// hasLoggedInBefore() and lib/auth/firstSession.ts.
export const recordLogin = cache(async (): Promise<DbResult<LoginGreeting>> => {
  const supabase = await createClient();

  const { data, error } = await supabase.rpc("record_login").maybeSingle();

  if (error) {
    return { data: null, error: describeWriteError(error, "profile") };
  }

  if (!data) {
    // No row means no profile for this session -- the same failure the old
    // getProfile().single() surfaced as a read error.
    return {
      data: null,
      error: "Your session's expired. Log in again to pick up where you left off.",
    };
  }

  // record_login() returns SQL NULL for these; the generated types widen
  // RETURNS TABLE columns to non-null strings, so annotate.
  const previousLoginAt: string | null = data.previous_login_at;
  const preferredName: string | null = data.preferred_name;

  return {
    data: {
      firstName: data.first_name,
      lastName: data.last_name,
      preferredName,
      previousLoginAt,
    },
    error: null,
  };
});

// Whether this user had used the app before the session that was just
// created. Called by login() and the email-confirmation route straight
// after they establish a session, before any authenticated page load runs
// record_login() and overwrites lastlogin -- so null here means "first
// session ever".
//
// Takes the client that just signed in rather than creating one: the new
// session lives on that instance, and a fresh createClient() would read
// the request's incoming cookies, which predate it.
//
// Errs towards "yes": if the read fails, a returning user must never be
// told "Welcome" as if they were new, while a new user being greeted
// "Welcome back" is harmless.
export async function hasLoggedInBefore(
  supabase: SupabaseClient<Database>,
): Promise<boolean> {
  const { data, error } = await supabase.from("profiles").select("lastlogin").maybeSingle();

  if (error) {
    logDbError("[db:read:profile] prior login check:", error);
    return true;
  }

  return data?.lastlogin != null;
}

export async function updateProfile(
  patch: UpdateProfilePatch,
): Promise<DbResult<ProfileRow>> {
  const supabase = await createClient();

  const session = sessionUserId(await supabase.auth.getClaims(), "profile");
  if (session.userid === null) {
    return { data: null, error: session.error };
  }
  const { userid } = session;

  // PostgREST rejects an UPDATE with no filter (error 21000), so this .eq
  // is required even though RLS already scopes the row -- filtering here
  // is for PostgREST's benefit, not security.
  const { data, error } = await supabase
    .from("profiles")
    .update(patch)
    .eq("id", userid)
    .select()
    .single();

  if (error) {
    return { data: null, error: describeWriteError(error, "profile") };
  }

  return { data, error: null };
}

// username_is_available(text) is SECURITY DEFINER. Since migration 74
// (2026-11-18) neither anon nor authenticated can execute it -- the app
// has no username login, and as granted it told anyone whether a
// username was taken -- so this fails until that's revisited. Unused:
// nothing imports it. When username login is built, resolve usernames
// server-side (see email_for_username()).
export async function checkUsernameAvailable(
  username: string,
): Promise<DbResult<boolean>> {
  const supabase = await createClient();

  const { data, error } = await supabase.rpc("username_is_available", {
    p_username: username,
  });

  if (error) {
    return { data: null, error: describeReadError(error, "username") };
  }

  return { data, error: null };
}

// Billing (tier, subscription) is not on profiles: profiles.subscription_plan
// and subscription_status were retired by migration 85, with getPlan() and
// getStripeSubscription(). Stripe is the source of truth; read the
// caller's state with getBillingStatus() (lib/db/billing.ts).

export type AccountDeletionSummary = {
  accounts: number;
  transactions: number;
  goals: number;
  budgets: number;
};

// Row counts for the "what will be deleted" summary on the delete-account
// screen. Every count is unfiltered -- deletion removes all of a user's
// rows, soft-deleted ones included -- and scoped to the caller by RLS.
export async function getAccountDeletionSummary(): Promise<
  DbResult<AccountDeletionSummary>
> {
  const supabase = await createClient();

  const count = (table: "accounts" | "transactions" | "goals" | "budgets") =>
    supabase.from(table).select("*", { count: "exact", head: true });

  const [accounts, transactions, goals, budgets] = await Promise.all([
    count("accounts"),
    count("transactions"),
    count("goals"),
    count("budgets"),
  ]);

  const firstError =
    accounts.error ?? transactions.error ?? goals.error ?? budgets.error;
  if (firstError) {
    return { data: null, error: describeReadError(firstError, "account details") };
  }

  return {
    data: {
      accounts: accounts.count ?? 0,
      transactions: transactions.count ?? 0,
      goals: goals.count ?? 0,
      budgets: budgets.count ?? 0,
    },
    error: null,
  };
}

// Permanently deletes the calling user -- every owned row in public.*, then
// their auth.users row (see migration 14). Irreversible, no backup. The
// delete_own_account() function takes no argument and operates only on
// auth.uid(), so this can never touch another user; never reach for the
// service_role key to do this.
//
// After this resolves the caller's session is dead at the database (the
// auth.sessions row cascaded away) -- the action that calls this must sign
// out locally and send the user somewhere public.
export async function deleteOwnAccount(): Promise<DbResult<null>> {
  const supabase = await createClient();

  const { error } = await supabase.rpc("delete_own_account");

  if (error) {
    // The caller (deleteAccountAction) replaces this string with its own
    // "nothing was removed" copy -- but describeWriteError still fires the
    // console.error, so a failed deletion is never silent on our side.
    return { data: null, error: describeWriteError(error, "profile") };
  }

  return { data: null, error: null };
}
