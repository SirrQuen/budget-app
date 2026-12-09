"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useActionForm } from "@/components/useActionForm";
import { Check, Circle } from "lucide-react";
import { signup, type SignupActionState } from "@/lib/auth/actions";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { PRIVACY_PATH, TERMS_PATH } from "@/lib/legal";
import { rememberSignupEmail } from "@/lib/auth/signupEmailHandoff";
import { NAME_MAX, PREFERRED_NAME_MAX } from "@/lib/displayName";
import { REFERRAL_SIGNUP_HINT, type Start } from "@/lib/billing";
import {
  PASSWORD_RULES,
  validateSignup,
  type SignupField,
  type SignupValues,
} from "@/lib/signupValidation";

// Underlined at rest: these sit inside a sentence, so colour alone
// wouldn't mark them as links.
const NOTICE_LINK =
  "rounded text-ink underline underline-offset-2 transition-colors duration-150 hover:text-action focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-action focus-visible:ring-offset-2 focus-visible:ring-offset-surface";

const EMPTY: SignupValues = {
  email: "",
  firstName: "",
  lastName: "",
  preferredName: "",
  password: "",
  confirmPassword: "",
};

const FIELD_ORDER: SignupField[] = [
  "email",
  "firstName",
  "lastName",
  "preferredName",
  "password",
  "confirmPassword",
];

// Controlled, so a server-side rejection (e.g. the email's taken) keeps
// everything the user typed -- React resets uncontrolled fields after a form
// action. Each field validates when the user leaves it, and again as they
// edit it once it has shown an error; submit validates everything.
export function SignupForm({ start = null, askReferral = false }: { start?: Start | null; askReferral?: boolean }) {
  const [state, action, pending, submit] = useActionForm<SignupActionState>(
    signup,
    undefined,
  );
  const [values, setValues] = useState<SignupValues>(EMPTY);
  const [touched, setTouched] = useState<Partial<Record<SignupField, boolean>>>({});
  // The server result whose field error the user has since edited away.
  const [dismissed, setDismissed] = useState<SignupActionState>(undefined);
  // Private beta. Judged only by the server (lib/auth/inviteCode.ts), so
  // it has no client-side rule; this is just the value and its server error.
  const [inviteCode, setInviteCode] = useState("");
  // A friend's invite code (Payments.md 3.2): optional, never checked here
  // or said to be wrong -- a code that isn't a Founding 50 member's is
  // ignored without comment (ruling 6).
  const [referralCode, setReferralCode] = useState("");
  const router = useRouter();

  // The screen a cross-device signup leaves behind on this computer. No
  // polling for "confirmed yet?": an endpoint that answers that for an
  // address is an email-enumeration oracle. The person says when, and
  // /login opens with their address filled in.
  if (state?.success) {
    return (
      <div className="flex flex-col gap-6">
        <p role="status" className="text-sm text-ink-secondary">
          {state.success}
        </p>
        <Button
          type="button"
          className="w-full"
          onClick={() => {
            rememberSignupEmail(values.email.trim());
            router.push("/login");
          }}
        >
          I&rsquo;ve confirmed &mdash; sign in
        </Button>
      </div>
    );
  }

  const clientErrors = validateSignup(values);
  const serverResult = state && state !== dismissed ? state : undefined;

  const errorFor = (field: SignupField) =>
    (touched[field] ? clientErrors[field] : null) ??
    (serverResult?.field === field ? serverResult.error : undefined) ??
    undefined;

  const bind = (field: SignupField) => ({
    id: field,
    name: field,
    value: values[field],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      const value = e.target.value;
      setValues((v) => ({ ...v, [field]: value }));
      if (serverResult?.field === field) setDismissed(serverResult);
    },
    onBlur: () => {
      // Tabbing through an untouched optional field isn't an attempt.
      setTouched((t) => (t[field] || values[field] !== "" ? { ...t, [field]: true } : t));
    },
  });

  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    const firstInvalid = FIELD_ORDER.find((field) => clientErrors[field]);
    if (!firstInvalid) {
      submit(e);
      return;
    }
    e.preventDefault();
    setTouched(Object.fromEntries(FIELD_ORDER.map((f) => [f, true])));
    document.getElementById(firstInvalid)?.focus();
  };

  return (
    <form action={action} onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      {start ? <input type="hidden" name="start" value={start} /> : null}
      {/* First, so someone without a code finds out before typing the rest. */}
      <FormField
        label="Beta access code"
        htmlFor="inviteCode"
        hint="Sorrel is in private beta. You'll have received an access code with your invitation."
        error={serverResult?.field === "inviteCode" ? serverResult.error : undefined}
        required
      >
        <Input
          id="inviteCode"
          name="inviteCode"
          value={inviteCode}
          onChange={(e) => {
            setInviteCode(e.target.value);
            if (serverResult?.field === "inviteCode") setDismissed(serverResult);
          }}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          required
        />
      </FormField>

      <FormField label="Email" htmlFor="email" error={errorFor("email")} required>
        <Input {...bind("email")} type="email" autoComplete="email" required />
      </FormField>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="First name" htmlFor="firstName" error={errorFor("firstName")} required>
          <Input
            {...bind("firstName")}
            autoComplete="given-name"
            maxLength={NAME_MAX}
            required
          />
        </FormField>
        <FormField label="Last name" htmlFor="lastName" error={errorFor("lastName")}>
          <Input {...bind("lastName")} autoComplete="family-name" maxLength={NAME_MAX} />
        </FormField>
      </div>

      <FormField
        label="Nickname"
        htmlFor="preferredName"
        hint="What should we call you?"
        error={errorFor("preferredName")}
      >
        <Input
          {...bind("preferredName")}
          autoComplete="nickname"
          maxLength={PREFERRED_NAME_MAX}
        />
      </FormField>

      <div className="flex flex-col gap-2">
        <FormField label="Password" htmlFor="password" error={errorFor("password")} required>
          <Input
            {...bind("password")}
            type="password"
            autoComplete="new-password"
            aria-describedby="password-rules"
            required
          />
        </FormField>
        <PasswordRules password={values.password} />
      </div>

      <FormField
        label="Confirm password"
        htmlFor="confirmPassword"
        error={errorFor("confirmPassword")}
        required
      >
        <Input {...bind("confirmPassword")} type="password" autoComplete="new-password" required />
      </FormField>

      {askReferral ? (
        <FormField label="Friend's invite code" htmlFor="referralCode" hint={REFERRAL_SIGNUP_HINT}>
          <Input
            id="referralCode"
            name="referralCode"
            value={referralCode}
            onChange={(e) => setReferralCode(e.target.value)}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={40}
          />
        </FormField>
      ) : null}

      {serverResult?.error && !serverResult.field ? (
        <ErrorMessage message={serverResult.error} />
      ) : null}

      {/* Notice, not a checkbox: creating the account is the agreement.
          New tab, so following a link never costs the half-filled form. */}
      <p className="mt-2 text-sm text-ink-secondary">
        By creating an account you agree to our{" "}
        <Link href={TERMS_PATH} target="_blank" className={NOTICE_LINK}>
          Terms<span className="sr-only"> (opens in a new tab)</span>
        </Link>{" "}
        and{" "}
        <Link href={PRIVACY_PATH} target="_blank" className={NOTICE_LINK}>
          Privacy Policy<span className="sr-only"> (opens in a new tab)</span>
        </Link>
        .
      </p>

      <Button type="submit" disabled={pending} className="w-full">
        {pending ? "Creating account…" : "Create account"}
      </Button>

      <p className="text-center text-sm text-ink-secondary">
        Already have an account?{" "}
        <Link
          href="/login"
          className="rounded text-ink transition-colors duration-150 hover:text-action focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-action focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
        >
          Log in
        </Link>
      </p>
    </form>
  );
}

// Shown from the first render, so the requirements are known before typing.
// Each rule ticks as it's met: icon + label, never colour alone.
function PasswordRules({ password }: { password: string }) {
  return (
    <ul id="password-rules" aria-label="Password needs" className="flex flex-col gap-1">
      {PASSWORD_RULES.map((rule) => {
        const met = rule.test(password);
        return (
          <li key={rule.id} className="flex items-center gap-2 text-sm text-ink-muted">
            {met ? (
              <Check aria-hidden="true" className="size-4 shrink-0 text-good" />
            ) : (
              <Circle aria-hidden="true" className="size-4 shrink-0" />
            )}
            <span className={met ? "text-ink-secondary" : undefined}>{rule.label}</span>
            {met ? <span className="sr-only">(done)</span> : null}
          </li>
        );
      })}
    </ul>
  );
}
