// What an expense category is used for on a card (categories.role,
// migration 83): "Interest charges", "Fees", or neither. Expense only --
// the database refuses a role on an income category
// (categories_role_expense_only), and the form never offers one. Read by
// a debt goal's "Where it stands" to show interest and fees apart from
// new charges. Never inferred from a category's name. Pure.

export type CategoryRole = "interest" | "fees";

export const CATEGORY_ROLE_OPTIONS: readonly { value: "" | CategoryRole; label: string }[] = [
  { value: "interest", label: "Interest charges" },
  { value: "fees", label: "Fees" },
  { value: "", label: "Neither" },
];

/**
 * The role a submitted form sets: null for "Neither" and for any income
 * category (the field isn't there); an error for anything off the list.
 */
export function parseCategoryRole(
  raw: FormDataEntryValue | null,
  categoryType: "Income" | "Expense",
): { role: CategoryRole | null } | { error: string } {
  if (categoryType !== "Expense") return { role: null };
  const value = typeof raw === "string" ? raw : "";
  if (value === "") return { role: null };
  if (value === "interest" || value === "fees") return { role: value };
  return { error: "Choose what this category is used for." };
}
