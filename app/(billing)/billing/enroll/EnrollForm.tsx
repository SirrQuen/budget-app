"use client";

import Link from "next/link";
import { useState } from "react";
import { useActionForm } from "@/components/useActionForm";
import { startCheckoutAction, type CheckoutState } from "@/lib/actions/billing";
import { Button } from "@/components/ui/Button";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { formatCents, perPeriod, type Plan } from "@/lib/billing";
import { TERMS_PATH } from "@/lib/legal";

export type EnrollOption = {
  plan: Plan;
  amountCents: number;
  lines: string[];
  cancelLine: string;
  /** The consent sentence, exactly as recorded. */
  wording: string;
};

const INLINE_LINK =
  "rounded font-medium text-action underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-action focus-visible:ring-offset-2 focus-visible:ring-offset-page";

/** "save 17%" against twelve monthly payments, from Stripe's figures. Display only. */
function annualSaving(options: EnrollOption[]): number | null {
  const monthly = options.find((o) => o.plan === "monthly")?.amountCents;
  const annual = options.find((o) => o.plan === "annual")?.amountCents;
  if (!monthly || !annual) return null;
  const saving = Math.round(100 - (annual * 100) / (monthly * 12));
  return saving > 0 ? saving : null;
}

// The checkbox starts unticked and the button stays disabled until it's
// ticked (section 4). The wording sent back is compared on the server with
// the figures it recomputes, so what was agreed is what is charged.
export function EnrollForm({ options }: { options: EnrollOption[] }) {
  const [plan, setPlan] = useState<Plan>("monthly");
  const [consent, setConsent] = useState(false);
  const [state, action, pending, submit] = useActionForm<CheckoutState>(startCheckoutAction, undefined);

  const selected = options.find((o) => o.plan === plan) ?? options[0];
  const saving = annualSaving(options);
  const termsIdx = selected.wording.lastIndexOf("Terms of Service");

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
                  // A new plan is a new agreement.
                  setConsent(false);
                }}
                className="sr-only"
              />
              <span>
                {o.plan === "annual" ? "Annual" : "Monthly"}: {formatCents(o.amountCents)} / {perPeriod(o.plan)}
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
        <span>
          {termsIdx >= 0 ? (
            <>
              {selected.wording.slice(0, termsIdx)}
              <Link href={TERMS_PATH} target="_blank" rel="noopener" className={INLINE_LINK}>
                Terms of Service
                <span className="sr-only"> (opens in a new tab)</span>
              </Link>
              {selected.wording.slice(termsIdx + "Terms of Service".length)}
            </>
          ) : (
            selected.wording
          )}
        </span>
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
