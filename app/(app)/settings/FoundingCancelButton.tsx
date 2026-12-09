"use client";

import { useActionForm } from "@/components/useActionForm";
import { cancelFoundingAction, undoFoundingCancelAction, type FoundingCancelState } from "@/lib/actions/billing";
import { Button } from "@/components/ui/Button";
import { ErrorMessage } from "@/components/ui/ErrorMessage";

/**
 * Cancel and Undo for a founding schedule (ruled 2026-12-07): one step,
 * always visible, never harder than signing up. Stripe's portal can't do
 * it without losing the founding price (lib/stripe.ts
 * cancelFoundingSchedule), so these are Sorrel's own. The answer shown is
 * Stripe's own date and figures.
 */
export function FoundingCancelButton({ cancelling }: { cancelling: boolean }) {
  const [state, action, pending, submit] = useActionForm<FoundingCancelState>(
    async () => (cancelling ? undoFoundingCancelAction() : cancelFoundingAction()),
    undefined,
  );
  return (
    <form action={action} onSubmit={submit} className="flex flex-col gap-3">
      <Button type="submit" variant="secondary" disabled={pending} className="self-start">
        {pending
          ? cancelling
            ? "Undoing…"
            : "Cancelling…"
          : cancelling
            ? "Undo cancel"
            : "Cancel subscription"}
      </Button>
      {state?.done ? (
        <p role="status" className="max-w-prose text-sm text-ink">
          {state.done}
        </p>
      ) : null}
      {state?.error ? <ErrorMessage message={state.error} /> : null}
    </form>
  );
}
