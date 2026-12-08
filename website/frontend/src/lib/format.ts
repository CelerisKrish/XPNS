import type { Category, ExpenseStatus } from "./types";

export const CATEGORY_GROUPS: { group: string; items: { value: Category; label: string }[] }[] = [
  {
    group: "Accommodation",
    items: [
      { value: "hotel", label: "Hotel" },
      { value: "travel_meals", label: "Travel meals" },
    ],
  },
  {
    group: "Travel",
    items: [
      { value: "travel_domestic", label: "Travel within country" },
      { value: "travel_international", label: "Out of country" },
      { value: "work_allowance", label: "Work allowance" },
      { value: "airfare", label: "Airfare" },
    ],
  },
  {
    group: "Meals",
    items: [
      { value: "food_on_job", label: "Required food on the job" },
      { value: "client_staff_meetings", label: "Client / staff meetings" },
    ],
  },
  {
    group: "Office related",
    items: [
      { value: "internet_phone", label: "Internet / phone" },
      { value: "office_supplies", label: "Office supplies" },
      { value: "office_equipment", label: "Office equipment" },
      { value: "rent", label: "Rent" },
      { value: "employee_welfare", label: "Employee welfare" },
      { value: "misc", label: "Miscellaneous" },
      { value: "advertising", label: "Advertising" },
      { value: "business_promotion", label: "Business promotion" },
      { value: "marketing_conference", label: "Marketing / conference fees" },
    ],
  },
];

export const CATEGORY_LABEL = Object.fromEntries(
  CATEGORY_GROUPS.flatMap((g) => g.items.map((i) => [i.value, i.label])),
) as Record<Category, string>;

export const STATUS_LABEL: Record<ExpenseStatus, string> = {
  draft: "Draft",
  submitted: "Waiting for approval",
  sent_back: "Sent back to you",
  approved: "Approved",
  rejected: "Rejected",
  paid: "Paid",
};

export const CURRENCIES = ["INR", "USD", "EUR", "GBP", "AED", "SGD", "JPY", "AUD", "CAD", "CHF", "CNY", "THB", "MYR"];

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 });

export function formatINR(value: string | number | null | undefined): string {
  return inr.format(Number(value ?? 0));
}

export function formatMoney(value: string | number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-IN", { style: "currency", currency }).format(Number(value));
  } catch {
    return `${currency} ${value}`;
  }
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const [y = 1970, m = 1, d = 1] = iso.slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

export function monthLabel(month: string): string {
  const [y = 1970, m = 1] = month.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
}

export function todayISO(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export function currentMonth(): string {
  return todayISO().slice(0, 7);
}
