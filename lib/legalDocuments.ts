import "server-only";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseLegalMarkdown } from "@/lib/legal";

// Read once at module scope, at build time or on the server's first use,
// never per request. /terms prerenders; /privacy renders per request since
// the Founding 50 (it picks the policy in force on the viewer's day). A malformed file fails the build (see lib/legal.ts).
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

/** The privacy policy in force on `foundingLive`'s side of the programme start. */
export function privacyPolicy(foundingLive: boolean) {
  return foundingLive ? LEGAL_DOCUMENTS.privacy : PRIVACY_BEFORE_FOUNDING;
}
