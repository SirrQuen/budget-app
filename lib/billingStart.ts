import "server-only";
import { cookies } from "next/headers";
import { parseStart, type Start } from "@/lib/billing";

// Trial or pay now (docs/Payments.md section 12). The marketing site links
// to /signup?start=trial or ?start=now; the person lands on the enrollment
// screen with that option preselected, and still confirms it there. The
// confirmation email always links to /dashboard (supabase/templates/
// confirmation.html), so the choice rides in a cookie from the signup
// action to /billing/enroll. A cookie, not a column: it's a preselection,
// not data, and a page render must never write. Opened on another device,
// the screen simply selects the trial, its default.

const COOKIE = "sorrel_billing_start";

/** Long enough to confirm the email and sign in; short enough to be forgotten. */
const MAX_AGE_S = 60 * 60 * 24 * 7;

/** The start a link asked for, if any. Read-only: safe in a render. */
export async function getAskedStart(): Promise<Start | null> {
  return parseStart((await cookies()).get(COOKIE)?.value);
}

/** Server Function only -- a cookie can't be set once a render streams. */
export async function rememberAskedStart(start: Start): Promise<void> {
  (await cookies()).set(COOKIE, start, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: MAX_AGE_S,
  });
}

/** Server Function only: once Checkout opens, the preselection has done its job. */
export async function forgetAskedStart(): Promise<void> {
  (await cookies()).delete(COOKIE);
}
