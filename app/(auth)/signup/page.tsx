import { parseStart } from "@/lib/billing";
import { SignupForm } from "./signup-form";

// ?start=trial or ?start=now: a marketing link's choice of how to start a
// subscription (docs/Payments.md section 12), carried through signup to the
// enrollment screen, which preselects it.
export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const start = parseStart((await searchParams).start);
  return (
    <>
      <h1 className="mb-6 text-2xl font-semibold text-ink">Create account</h1>
      <SignupForm start={start} />
    </>
  );
}
