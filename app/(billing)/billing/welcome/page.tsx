import Link from "next/link";
import type Stripe from "stripe";
import { requireUser } from "@/lib/auth/dal";
import { getTimeZone } from "@/lib/db/settings";
import { getBillingStatus } from "@/lib/db/billing";
import {
  FOUNDING_FREE_MONTHS,
  formatCents,
  formatInstantDate,
  formatInstantMonth,
  perPeriod,
  type Plan,
} from "@/lib/billing";
import { amountCentsOf, foundingScheduleFor, idOf, periodEnd, planOf, previewDiscountedCents, stripe } from "@/lib/stripe";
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
  let founding: { schedule: Stripe.SubscriptionSchedule | null } | null = null;
  if (/^cs_[A-Za-z0-9_]+$/.test(sessionId)) {
    try {
      const session = await stripe().checkout.sessions.retrieve(sessionId, { expand: ["subscription"] });
      if (session.client_reference_id === user.id) {
        if (session.mode === "setup" && session.metadata?.purpose === "founding") {
          // The webhook creates the schedule; it may be a moment behind.
          const customer = idOf(session.customer);
          founding = { schedule: customer ? await foundingScheduleFor(customer, session.id) : null };
        } else if (session.subscription && typeof session.subscription !== "string") {
          sub = session.subscription;
        }
      }
    } catch (error) {
      console.error("[billing] welcome: session read failed:", (error as Error).message);
    }
  }

  if (founding) {
    // No schedule: either the webhook is a moment behind, or it refused the
    // claim (the offer closed between agreeing and Stripe's event). A
    // refusal charges nothing; say so rather than "setting up" forever.
    const offer = founding.schedule ? null : (await getBillingStatus()).data?.foundingOffer ?? null;
    const refused = offer !== null && offer !== "eligible" && offer !== "claimed";
    return <FoundingWelcome schedule={founding.schedule} refused={refused} timeZone={timeZone} />;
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

// The founding schedule as Stripe created it: the real phase dates, never
// the enrollment screen's (ruling 5), and Stripe's figure for a founding
// payment. Reads only.
async function FoundingWelcome({
  schedule,
  refused,
  timeZone,
}: {
  schedule: Stripe.SubscriptionSchedule | null;
  refused: boolean;
  timeZone: string | null;
}) {
  if (!schedule && refused) {
    return (
      <>
        <h1 className="text-2xl font-semibold text-ink">Your Founding 50 subscription wasn&rsquo;t set up</h1>
        <p className="mt-3 text-sm text-ink-secondary">
          The Founding 50 offer is no longer open on this account, so nothing was set up and nothing was charged. The
          regular plans are open to you.
        </p>
        <Link href="/billing/enroll" className={buttonClass("primary", "mt-6")}>
          See the plans
        </Link>
      </>
    );
  }
  if (!schedule || schedule.phases.length < 3) {
    return (
      <>
        <h1 className="text-2xl font-semibold text-ink">Setting up your Founding 50 subscription</h1>
        <p className="mt-3 text-sm text-ink-secondary">
          This takes a few seconds. Refresh this page to see your schedule; it&rsquo;s in Settings → Billing too, and
          we&rsquo;ll email it to you.
        </p>
        <Link href="/settings#billing" className={buttonClass("primary", "mt-6")}>
          Go to Billing
        </Link>
      </>
    );
  }

  const [free, discount, regular] = schedule.phases;
  const plan: Plan = schedule.metadata?.sorrel_plan === "annual" ? "annual" : "monthly";
  const priceRef = regular.items[0]?.price;
  const regularPrice =
    typeof priceRef === "string" ? await stripe().prices.retrieve(priceRef) : (priceRef as Stripe.Price | undefined);
  const regularAmount = formatCents(regularPrice?.unit_amount ?? 0);
  const discounted = formatCents(await previewDiscountedCents(plan, idOf(schedule.customer)));
  const first = formatInstantDate(free.end_date, timeZone);
  const lines =
    plan === "annual"
      ? [
          "Today: $0",
          `${FOUNDING_FREE_MONTHS} free months, until ${first}`,
          `Then ${discounted} for your first year (charged ${first})`,
          `Then ${regularAmount} / year, from ${formatInstantDate(discount.end_date, timeZone)}`,
        ]
      : [
          "Today: $0",
          `${FOUNDING_FREE_MONTHS} free months, until ${first}`,
          `Then ${discounted} / month until ${formatInstantMonth(discount.end_date, timeZone)}`,
          `Then ${regularAmount} / month, from ${formatInstantDate(discount.end_date, timeZone)}`,
        ];

  return (
    <>
      <h1 className="text-2xl font-semibold text-ink">You&rsquo;re all set</h1>
      <p className="mt-3 text-sm text-ink-secondary">
        Your Founding 50 {plan === "annual" ? "annual" : "monthly"} subscription is set up.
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
          {`Cancel any time before ${first} in Settings → Billing and you won't be charged.`}
        </p>
      </section>

      <Link href="/dashboard" className={buttonClass("primary", "mt-6")}>
        Go to Sorrel
      </Link>
    </>
  );
}
