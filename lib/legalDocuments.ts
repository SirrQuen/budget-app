import "server-only";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseLegalMarkdown } from "@/lib/legal";

// Read once at module scope, at build time or on the server's first use,
// never per request. /privacy renders per request since the Founding 50
// (it picks the policy in force on the viewer's day), and /terms since
// Build B (it asks whether billing is live). A malformed file fails the build (see lib/legal.ts).
export const LEGAL_DOCUMENTS = parseLegalMarkdown(
  readFileSync(join(process.cwd(), "docs/legal/privacy-and-terms.md"), "utf8"),
);

// The privacy policy in force until the Founding 50 starts: main's policy
// before migration 84, kept word for word (its terms half is unused). /privacy
// shows it while foundingLive(today) is false and LEGAL_DOCUMENTS.privacy
// from the programme's start. Delete this file, and the switch, once that
// day has passed.
const PRIVACY_BEFORE_FOUNDING = parseLegalMarkdown(
  readFileSync(join(process.cwd(), "docs/legal/privacy-before-founding-50.md"), "utf8"),
).privacy;

// The privacy policy and terms in force until billing goes live
// (billing_launch.live_at, read through getBillingLive()): main's text
// before Build B, kept word for word (ruled 2026-12-08). The master copy,
// docs/legal/privacy-and-terms.md, carries the billing wording (the launch
// promise and its 12-month line, then the subscription sections) and shows
// from live_at, after testers have been emailed with the launch notice.
// Delete this file, and the switch, once billing is live on production.
const BEFORE_BILLING = parseLegalMarkdown(
  readFileSync(join(process.cwd(), "docs/legal/privacy-and-terms-before-billing.md"), "utf8"),
);

/**
 * The privacy policy in force: before the Founding 50 starts, the policy
 * before it; then, until billing is live, the policy before billing; then
 * the master copy.
 */
export function privacyPolicy(foundingLive: boolean, billingLive: boolean) {
  if (!foundingLive) return PRIVACY_BEFORE_FOUNDING;
  return billingLive ? LEGAL_DOCUMENTS.privacy : BEFORE_BILLING.privacy;
}

/** The terms in force: the master copy from billing's go-live, the terms before it until then. */
export function termsOfService(billingLive: boolean) {
  return billingLive ? LEGAL_DOCUMENTS.terms : BEFORE_BILLING.terms;
}
