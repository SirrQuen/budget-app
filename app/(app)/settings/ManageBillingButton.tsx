"use client";

import { useActionForm } from "@/components/useActionForm";
import { openPortalAction, type PortalState } from "@/lib/actions/billing";
import { Button } from "@/components/ui/Button";
import { ErrorMessage } from "@/components/ui/ErrorMessage";

/** "Manage billing": Stripe's customer portal (card, invoices, cancel or undo). */
export function ManageBillingButton({ label = "Manage billing" }: { label?: string }) {
  const [state, action, pending, submit] = useActionForm<PortalState>(openPortalAction, undefined);
  return (
    <form action={action} onSubmit={submit} className="flex flex-col gap-3">
      <Button type="submit" disabled={pending} className="self-start">
        {pending ? "Opening billing…" : label}
      </Button>
      {state?.error ? <ErrorMessage message={state.error} /> : null}
    </form>
  );
}
