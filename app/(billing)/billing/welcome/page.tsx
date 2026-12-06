import Link from "next/link";
import type Stripe from "stripe";
import { requireUser } from "@/lib/auth/dal";
import { getTimeZone } from "@/lib/db/settings";
import { formatCents, formatInstantDate, perPeriod } from "@/lib/billing";
import { amountCentsOf, periodEnd, planOf, stripe } from "@/lib/stripe";
import { buttonClass } from "@/components/ui/Button";

export const metadata = { title: "You're all set · Sorrel" };

// "You're all set" (docs/Payments.md section 4): the schedule as Stripe
// actually created it -- the real trial end and amount, never the
// enrollment screen's figures (ruling 5) -- and how to cancel. Reads the
// Checkout Session from Stripe, and shows it only to the person it was
// made for. Writes nothing: the webhook records the subscription.
export default async function WelcomePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const sessionId = String((await searchParams).session_id ?? "");
  const timeZone = await getTimeZone();

  let sub: Stripe.Subscription | null = null;
  if (/^cs_[A-Za-z0-9_]+$/.test(sessionId)) {
    try {
      const session = await stripe().checkout.sessions.retrieve(sessionId, { expand: ["subscription"] });
      if (session.client_reference_id === user.id && session.subscription && typeof session.subscription !== "string") {
        sub = session.subscription;
      }
    } catch (error) {
      console.error("[billing] welcome: session read failed:", (error as Error).message);
    }
  }

  if (!sub) {
    return (
      <>
        <h1 className="text-2xl font-semibold text-ink">You&rsquo;re all set</h1>
        <p className="mt-3 text-sm text-ink-secondary">
          Your subscription details are in Settings → Billing. We&rsquo;ve emailed them to you too.
        </p>
        <Link href="/dashboard" className={buttonClass("primary", "mt-6")}>
          Go to Sorrel
        </Link>
      </>
    );
  }

  const plan = planOf(sub);
  const amount = formatCents(amountCentsOf(sub));
  const per = perPeriod(plan);
  const trialEnd = sub.status === "trialing" && sub.trial_end ? formatInstantDate(sub.trial_end, timeZone) : null;
  const next = periodEnd(sub);
  const nextDate = next ? formatInstantDate(next, timeZone) : null;

  const lines = trialEnd
    ? [`Today: $0`, `Free until ${trialEnd}`, `Then ${amount} / ${per}, starting ${trialEnd}`]
    : [`Today: ${amount}`, nextDate ? `Then ${amount} / ${per}, next on ${nextDate}` : `Then ${amount} / ${per}`];

  return (
    <>
      <h1 className="text-2xl font-semibold text-ink">You&rsquo;re all set</h1>
      <p className="mt-3 text-sm text-ink-secondary">
        Your Sorrel {plan === "annual" ? "annual" : "monthly"} subscription is set up.
      </p>

      <section aria-labelledby="schedule-heading" className="mt-6 rounded-2xl border border-hairline bg-surface p-5">
        <h2 id="schedule-heading" className="text-base font-semibold text-ink">
          What you&rsquo;ll pay
        </h2>
        <ul className="mt-3 flex flex-col gap-1.5 text-sm text-ink">
          {lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        <p className="mt-4 text-sm text-ink-secondary">
          {trialEnd
            ? `Cancel any time before ${trialEnd} in Settings → Billing and you won't be charged.`
            : "Cancel any time in Settings → Billing. You keep full access until the end of what you've paid for."}
        </p>
      </section>

      <Link href="/dashboard" className={buttonClass("primary", "mt-6")}>
        Go to Sorrel
      </Link>
    </>
  );
}
