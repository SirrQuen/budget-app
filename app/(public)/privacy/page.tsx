import type { Metadata } from "next";
import { LegalDocumentView } from "@/components/legal/LegalDocumentView";
import { getBillingLive } from "@/lib/db/billing";
import { getToday } from "@/lib/db/settings";
import { foundingLive } from "@/lib/founding";
import { privacyPolicy } from "@/lib/legalDocuments";

// Content is docs/legal/privacy-and-terms.md -- edit it there, never here.
// Until the Founding 50 starts it's docs/legal/privacy-before-founding-50.md,
// the policy in force before it: the switch is foundingLive (lib/founding.ts)
// on the viewer's day -- their zone when signed in, UTC otherwise -- the
// same day that decides whether anything of the programme is kept. Until
// billing is live it's docs/legal/privacy-and-terms-before-billing.md
// (ruled 2026-12-08).
export const metadata: Metadata = {
  title: "Privacy Policy · Sorrel",
};

export default async function PrivacyPage() {
  const [today, billingLive] = await Promise.all([getToday(), getBillingLive()]);
  return <LegalDocumentView doc={privacyPolicy(foundingLive(today), billingLive)} />;
}
