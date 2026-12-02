import type { Metadata } from "next";
import { LegalDocumentView } from "@/components/legal/LegalDocumentView";
import { getToday } from "@/lib/db/settings";
import { foundingLive } from "@/lib/founding";
import { privacyPolicy } from "@/lib/legalDocuments";

// Content is docs/legal/privacy-and-terms.md -- edit it there, never here.
// Until the Founding 50 starts it's docs/legal/privacy-before-founding-50.md,
// the policy in force before it: the switch is foundingLive (lib/founding.ts)
// on the viewer's day -- their zone when signed in, UTC otherwise -- the
// same day that decides whether anything of the programme is kept.
export const metadata: Metadata = {
  title: "Privacy Policy · Sorrel",
};

export default async function PrivacyPage() {
  return <LegalDocumentView doc={privacyPolicy(foundingLive(await getToday()))} />;
}
