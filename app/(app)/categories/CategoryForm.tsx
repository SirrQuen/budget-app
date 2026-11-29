"use client";

import { useEffect, useRef, useState } from "react";
import { useActionForm } from "@/components/useActionForm";
import {
  createCategoryAction,
  updateCategoryAction,
  type ActionState,
} from "@/lib/actions/categories";
import { CATEGORY_COLOR_SWATCHES, categoryColorVar } from "@/lib/categoryOptions";
import { CATEGORY_ICON_NAMES, CategoryIcon } from "@/components/ui/CategoryIcon";
import type { CategoryWithGroup } from "@/lib/db/categories";
import { FormField, useFieldId } from "@/components/ui/FormField";
import { Input, FIELD_CLASS } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { CATEGORY_ROLE_OPTIONS } from "@/lib/categoryRole";

const PILL =
  "cursor-pointer rounded-full px-3 py-1.5 text-sm font-medium text-ink-secondary transition-colors duration-150 hover:text-ink has-[:checked]:bg-action has-[:checked]:text-action-ink has-[:focus-visible]:outline-none has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-action has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-surface-raised";

// Shared by the "Add category" flow and each row's "Edit" flow -- same
// fields either way, just pre-filled and pointed at a different action when
// a category is passed in.
export function CategoryForm({
  category,
  groups,
  onSuccess,
  onCancel,
}: {
  category?: CategoryWithGroup;
  groups: { id: string; name: string }[];
  onSuccess: () => void;
  onCancel: () => void;
}) {
  const isEdit = category !== undefined;
  const [state, action, pending, submit] = useActionForm<ActionState>(
    isEdit ? updateCategoryAction : createCategoryAction,
    undefined,
  );
  // The create form and any open edit row share a page -- see useFieldId.
  const fieldId = useFieldId();
  const wasPending = useRef(false);
  // "Used for" belongs to expense categories only (categories.role,
  // migration 83), so it follows the Type choice as it changes.
  const [categoryType, setCategoryType] = useState(category?.category_type ?? "");

  useEffect(() => {
    if (wasPending.current && !pending && !state?.error) {
      onSuccess();
    }
    wasPending.current = pending;
  }, [pending, state, onSuccess]);

  return (
    <form
      action={action}
      onSubmit={submit}
      className="flex flex-col gap-5 rounded-2xl border border-hairline bg-surface p-5"
    >
      {isEdit ? <input type="hidden" name="id" value={category.id} /> : null}

      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold text-ink">
          {isEdit ? "Edit category" : "New category"}
        </h2>
        <button
          type="button"
          onClick={onCancel}
          className="rounded text-sm font-medium text-ink-secondary transition-colors duration-150 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-action focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
        >
          Cancel
        </button>
      </div>

      <FormField label="Name" htmlFor={fieldId("category_name")} required>
        <Input
          id={fieldId("category_name")}
          name="category_name"
          required
          maxLength={60}
          defaultValue={category?.category_name}
        />
      </FormField>

      <fieldset className="flex flex-col gap-1.5">
        <legend className="text-sm font-medium text-ink-secondary">Type</legend>
        <div className="inline-flex w-fit rounded-full border border-field-border bg-surface-raised p-1">
          {(["Income", "Expense"] as const).map((value) => (
            <label key={value} className={PILL}>
              <input
                type="radio"
                name="category_type"
                value={value}
                required
                defaultChecked={category?.category_type === value}
                onChange={() => setCategoryType(value)}
                className="sr-only"
              />
              {value}
            </label>
          ))}
        </div>
      </fieldset>

      {categoryType === "Expense" ? (
        <fieldset className="flex flex-col gap-1.5">
          <legend className="text-sm font-medium text-ink-secondary">Used for</legend>
          <p className="text-sm text-ink-muted">
            A debt goal that follows a card shows interest charges and fees on their own lines.
          </p>
          <div className="inline-flex w-fit flex-wrap rounded-3xl border border-field-border bg-surface-raised p-1">
            {CATEGORY_ROLE_OPTIONS.map((option) => (
              <label key={option.value || "neither"} className={PILL}>
                <input
                  type="radio"
                  name="role"
                  value={option.value}
                  defaultChecked={(category?.role ?? "") === option.value}
                  className="sr-only"
                />
                {option.label}
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}

      <FormField label="Group" htmlFor={fieldId("groupid")} required>
        <select
          id={fieldId("groupid")}
          name="groupid"
          required
          defaultValue={category?.groupid ?? ""}
          className={FIELD_CLASS}
        >
          <option value="" disabled>
            Select a group
          </option>
          {groups.map((group) => (
            <option key={group.id} value={group.id}>
              {group.name}
            </option>
          ))}
        </select>
      </FormField>

      <fieldset className="flex flex-col gap-1.5">
        <legend className="text-sm font-medium text-ink-secondary">Icon</legend>
        <div className="flex flex-wrap gap-2">
          {CATEGORY_ICON_NAMES.map((name) => (
            <label
              key={name}
              className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg border border-field-border bg-surface-raised text-ink-secondary transition-all duration-150 hover:-translate-y-0.5 hover:border-ink-muted hover:text-ink has-[:checked]:border-action has-[:checked]:bg-action has-[:checked]:text-action-ink has-[:focus-visible]:outline-none has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-action has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-surface"
            >
              <input
                type="radio"
                name="icon"
                value={name}
                required
                defaultChecked={category?.icon === name}
                className="sr-only"
              />
              <CategoryIcon icon={name} className="h-5 w-5" />
              <span className="sr-only">{name.replace(/-/g, " ")}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-1.5">
        <legend className="text-sm font-medium text-ink-secondary">Colour</legend>
        <p className="text-sm text-ink-muted">
          Picked from the app&rsquo;s fixed data-colour set, so it stays readable in charts.
        </p>
        <div className="flex flex-wrap gap-2">
          {/* Focus is the global outline (2px --action), pushed out past the
              selection ring rather than recolouring it: ink -> action is
              only 1.79:1, so the selected swatch -- the group's first tab
              stop -- showed no visible focus. The input is sr-only, so the
              label carries the outline. */}
          {/* The swatch previews the slot as it looks in the CURRENT theme,
              not as the hex it stores -- otherwise the picker shows one
              colour and the dot it produces shows another. */}
          {CATEGORY_COLOR_SWATCHES.map((swatch) => (
            <label
              key={swatch.value}
              className="h-8 w-8 cursor-pointer rounded-full ring-2 ring-transparent ring-offset-2 ring-offset-surface transition-all duration-150 hover:scale-110 has-[:checked]:ring-ink has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-6 has-[:focus-visible]:outline-action"
              style={{ backgroundColor: categoryColorVar(swatch.value) }}
            >
              <input
                type="radio"
                name="color"
                value={swatch.value}
                required
                defaultChecked={category?.color === swatch.value}
                className="sr-only"
              />
              <span className="sr-only">{swatch.label}</span>
            </label>
          ))}
        </div>
      </fieldset>

      {state?.error ? <ErrorMessage message={state.error} /> : null}

      <Button type="submit" disabled={pending} className="self-start">
        {pending ? "Saving…" : isEdit ? "Save changes" : "Add category"}
      </Button>
    </form>
  );
}
