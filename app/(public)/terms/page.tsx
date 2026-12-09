import type { Metadata } from "next";
import { LegalDocumentView } from "@/components/legal/LegalDocumentView";
import { getBillingLive } from "@/lib/db/billing";
import { termsOfService } from "@/lib/legalDocuments";

// Content is docs/legal/privacy-and-terms.md -- edit it there, never here.
// Until billing is live (billing_launch.live_at) it's
// docs/legal/privacy-and-terms-before-billing.md, the terms in force
// before it (ruled 2026-12-08): the billing wording shows from launch,
// after testers have been emailed.
export const metadata: Metadata = {
  title: "Terms of Service · Sorrel",
};

export default async function TermsPage() {
  return <LegalDocumentView doc={termsOfService(await getBillingLive())} />;
}
