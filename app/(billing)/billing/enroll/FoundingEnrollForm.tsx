"use client";

import { useState } from "react";
import { useActionForm } from "@/components/useActionForm";
import { startFoundingCheckoutAction, type CheckoutState } from "@/lib/actions/billing";
import { Button } from "@/components/ui/Button";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { formatCents, perPeriod, type Plan } from "@/lib/billing";
import { ConsentText } from "./EnrollForm";

/** What one plan shows a Founding 50 member (section 4). */
export type FoundingOption = {
  plan: Plan;
  /** The regular price, for the plan picker. */
  regularCents: number;
  lines: string[];
  cancelLine: string;
  /** The consent sentence, exactly as recorded. */
  wording: string;
};

/** "save 17%" against twelve monthly payments at the regular price. Display only. */
function annualSaving(options: FoundingOption[]): number | null {
  const monthly = options.find((o) => o.plan === "monthly")?.regularCents;
  const annual = options.find((o) => o.plan === "annual")?.regularCents;
  if (!monthly || !annual) return null;
  const saving = Math.round(100 - (annual * 100) / (monthly * 12));
  return saving > 0 ? saving : null;
}

// Claim your Founding 50 subscription (docs/Payments.md section 4). The
// plan is the only choice: there's no trial-or-pay-now (the 3 free months
// are the offer), and the form sends only the plan -- never a coupon. The
// checkbox starts unticked; changing the plan unticks it. The wording sent
// back is compared on the server with the figures it recomputes.
export function FoundingEnrollForm({ options }: { options: FoundingOption[] }) {
  const [plan, setPlan] = useState<Plan>("monthly");
  const [consent, setConsent] = useState(false);
  const [state, action, pending, submit] = useActionForm<CheckoutState>(startFoundingCheckoutAction, undefined);

  const selected = options.find((o) => o.plan === plan) ?? options[0];
  const saving = annualSaving(options);

  return (
    <form action={action} onSubmit={submit} className="mt-6 flex flex-col gap-6">
      <fieldset className="flex flex-col gap-2">
        <legend className="sr-only">Plan</legend>
        <div className="flex flex-wrap gap-2">
          {options.map((o) => (
            <label
              key={o.plan}
              className="flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-field-border px-4 py-2 text-sm font-medium text-ink-secondary transition-colors duration-150 hover:text-ink has-[:checked]:border-action has-[:checked]:bg-action has-[:checked]:text-action-ink has-[:focus-visible]:outline-none has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-action has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-page"
            >
              <input
                type="radio"
                name="plan"
                value={o.plan}
                checked={plan === o.plan}
                onChange={() => {
                  setPlan(o.plan);
                  setConsent(false);
                }}
                className="sr-only"
              />
              <span>
                {o.plan === "annual" ? "Annual" : "Monthly"}: {formatCents(o.regularCents)} / {perPeriod(o.plan)}
                {o.plan === "annual" && saving ? ` · save ${saving}%` : ""}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <section aria-labelledby="pay-heading" className="rounded-2xl border border-hairline bg-surface p-5">
        <h2 id="pay-heading" className="text-base font-semibold text-ink">
          What you&rsquo;ll pay
        </h2>
        <ul className="mt-3 flex flex-col gap-1.5 text-sm text-ink">
          {selected.lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        <p className="mt-4 text-sm text-ink-secondary">{selected.cancelLine}</p>
      </section>

      <label className="flex cursor-pointer items-start gap-3 text-sm leading-relaxed text-ink">
        <input
          type="checkbox"
          name="consent"
          checked={consent}
          onChange={(e) => setConsent(e.target.checked)}
          className="mt-1 h-4 w-4 shrink-0 accent-action"
        />
        <ConsentText wording={selected.wording} />
      </label>
      <input type="hidden" name="wording" value={selected.wording} />

      {state?.error ? <ErrorMessage message={state.error} /> : null}

      <div className="flex flex-col gap-2">
        <Button type="submit" disabled={!consent || pending} className="self-start">
          {pending ? "Opening secure payment…" : "Continue to secure payment"}
        </Button>
        <p className="text-xs text-ink-muted">
          Card details are handled by Stripe. Sorrel never sees your card number.
        </p>
      </div>
    </form>
  );
}
