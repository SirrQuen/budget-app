import { parseStart } from "@/lib/billing";
import { getBillingLive } from "@/lib/db/billing";
import { SignupForm } from "./signup-form";

// ?start=trial or ?start=now: a marketing link's choice of how to start a
// subscription (docs/Payments.md section 12), carried through signup to the
// enrollment screen, which preselects it.
// After launch it also asks for a friend's invite code (section 3.2).
export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const start = parseStart((await searchParams).start);
  // A friend's invite code is asked only once billing is live
  // (Payments.md 3.2): before launch no referral is recorded anyway.
  const askReferral = await getBillingLive();
  return (
    <>
      <h1 className="mb-6 text-2xl font-semibold text-ink">Create account</h1>
      <SignupForm start={start} askReferral={askReferral} />
    </>
  );
}
