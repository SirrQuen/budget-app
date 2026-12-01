"use client";

import { useId, useState } from "react";
import { useActionForm } from "@/components/useActionForm";
import { submitBetaSurveyAction, type SurveyActionState } from "@/lib/actions/founding";
import { FormField } from "@/components/ui/FormField";
import { FIELD_CLASS } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { InfoIcon } from "@/components/ui/icons";
import {
  EMPTY_SURVEY_ANSWERS,
  MOST_USED_OPTIONS,
  SURVEY_COPY,
  SURVEY_TEXT_MAX,
  USEFULNESS_OPTIONS,
  WOULD_PAY_OPTIONS,
  validateSurvey,
  type SurveyAnswers,
  type SurveyErrors,
  type SurveyField,
  type SurveyOption,
} from "@/lib/betaSurvey";

// The day-21 survey (docs/Founding-Gardeners.md; migration 84). A quiet
// line on the dashboard, never a modal: it says the survey is ready and
// opens in place when asked. Neutral ink, no status colour, no count. The
// dashboard shows it from day 21 until it's answered (surveyLineVisible).

const FOCUS_RING =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-action focus-visible:ring-offset-2 focus-visible:ring-offset-surface";

const CHIP =
  "relative inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-full border border-field-border bg-surface px-4 py-2 text-sm font-medium text-ink transition-colors duration-150 hover:bg-surface-raised has-[:checked]:border-action has-[:checked]:bg-action has-[:checked]:text-action-ink has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-action has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-surface motion-reduce:transition-none";

export function SurveyLine() {
  const [open, setOpen] = useState(false);
  const [state, action, pending, submit] = useActionForm<SurveyActionState>(submitBetaSurveyAction, undefined);
  const [answers, setAnswers] = useState<SurveyAnswers>(EMPTY_SURVEY_ANSWERS);
  const [attempted, setAttempted] = useState(false);
  const formId = useId();

  if (state?.done) {
    return (
      <p role="status" className="rounded-2xl border border-hairline bg-surface px-4 py-3 text-sm text-ink">
        {state.done.message}
      </p>
    );
  }

  const live = validateSurvey(answers);
  const errors: SurveyErrors = attempted ? { ...(state?.errors ?? {}), ...(live.ok ? {} : live.errors) } : {};
  const set = (field: SurveyField, value: string) => setAnswers((prev) => ({ ...prev, [field]: value }));

  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    setAttempted(true);
    if (live.ok) {
      submit(e);
      return;
    }
    e.preventDefault();
    const first = (["usefulness", "most_used", "confusing", "missing", "would_pay"] as const).find(
      (f) => !live.ok && live.errors[f] !== undefined,
    );
    if (first) document.getElementById(`${formId}-${first}`)?.querySelector<HTMLElement>("input, textarea")?.focus();
  };

  return (
    <section aria-label="Your three-week survey" className="rounded-2xl border border-hairline bg-surface px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="text-sm text-ink">Your three-week survey is ready. Five quick questions.</p>
        {!open ? (
          <Button type="button" variant="secondary" onClick={() => setOpen(true)}>
            Answer it
          </Button>
        ) : null}
      </div>

      {open ? (
        <form action={action} onSubmit={onSubmit} noValidate className="mt-4 flex flex-col gap-6">
          <Choices
            id={`${formId}-usefulness`}
            name="usefulness"
            legend={SURVEY_COPY.usefulness}
            hint={SURVEY_COPY.usefulnessHint}
            options={USEFULNESS_OPTIONS}
            value={answers.usefulness}
            onPick={(v) => set("usefulness", v)}
            error={errors.usefulness}
          />
          <Choices
            id={`${formId}-most_used`}
            name="most_used"
            legend={SURVEY_COPY.mostUsed}
            options={MOST_USED_OPTIONS}
            value={answers.most_used}
            onPick={(v) => set("most_used", v)}
            error={errors.most_used}
          />
          {(["confusing", "missing"] as const).map((field) => (
            <div key={field} id={`${formId}-${field}`}>
              <FormField
                label={field === "confusing" ? SURVEY_COPY.confusing : SURVEY_COPY.missing}
                htmlFor={`${formId}-${field}-input`}
                hint={SURVEY_COPY.textHint}
                error={errors[field]}
                errorTone="neutral"
              >
                <textarea
                  id={`${formId}-${field}-input`}
                  name={field}
                  rows={3}
                  maxLength={SURVEY_TEXT_MAX}
                  value={answers[field]}
                  onChange={(e) => set(field, e.target.value)}
                  className={`${FIELD_CLASS} resize-y`}
                />
              </FormField>
            </div>
          ))}
          <Choices
            id={`${formId}-would_pay`}
            name="would_pay"
            legend={SURVEY_COPY.wouldPay}
            options={WOULD_PAY_OPTIONS}
            value={answers.would_pay}
            onPick={(v) => set("would_pay", v)}
            error={errors.would_pay}
          />
          {state?.error ? <p className="text-sm text-ink-secondary">{state.error}</p> : null}
          <div>
            <Button type="submit" disabled={pending}>
              {pending ? "Sending…" : "Send my answers"}
            </Button>
          </div>
        </form>
      ) : null}
    </section>
  );
}

function Choices({
  id,
  name,
  legend,
  hint,
  options,
  value,
  onPick,
  error,
}: {
  id: string;
  name: string;
  legend: string;
  hint?: string;
  options: readonly SurveyOption[];
  value: string;
  onPick: (value: string) => void;
  error?: string;
}) {
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(" ");
  return (
    <fieldset id={id} aria-describedby={describedBy || undefined} className="flex min-w-0 flex-col gap-2">
      <legend className="mb-2 text-sm font-medium text-ink">{legend}</legend>
      {hint ? (
        <p id={hintId} className="-mt-1 text-sm text-ink-muted">
          {hint}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <label key={o.code} className={CHIP}>
            <input
              type="radio"
              name={name}
              value={o.code}
              checked={value === o.code}
              onChange={() => onPick(o.code)}
              className={`sr-only ${FOCUS_RING}`}
            />
            {o.label}
          </label>
        ))}
      </div>
      {error ? (
        <p id={errorId} className="flex items-center gap-2 text-sm text-ink-secondary">
          <InfoIcon className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}
