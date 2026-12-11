/** Request validation (zod). Messages are shown to users as-is. */
import { z } from "zod";
import { CATEGORIES } from "./categories.js";
import { isValidISODate, todayISO } from "./lib/dates.js";
import { parseMinor, parseRateMicros } from "./lib/money.js";
const text = (max) => z.string().trim().max(max, `Keep this under ${max} characters.`);
const required = (max, label) => text(max).min(1, `${label} is required.`);
export const email = z
    .string()
    .trim()
    .toLowerCase()
    .max(254)
    .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Enter a valid email address.");
export const password = z
    .string()
    .min(10, "Passwords need at least 10 characters.")
    .max(128, "Passwords can be at most 128 characters.");
export const isoDate = z.string().refine(isValidISODate, "Enter a valid date.");
const pastDate = isoDate.refine((d) => d <= todayISO(), "Bill date cannot be in the future.");
/** Money as "450.00" or 450 → integer paise. */
const money = (label) => z.union([z.string(), z.number()]).transform((value, ctx) => {
    const minor = parseMinor(value);
    if (minor === null || minor <= 0) {
        ctx.addIssue({ code: "custom", message: `${label} must be a positive amount with at most 2 decimals.` });
        return z.NEVER;
    }
    return minor;
});
const optionalMoney = (label) => z
    .union([z.string(), z.number(), z.null()])
    .optional()
    .transform((value, ctx) => {
    if (value === null || value === undefined || value === "")
        return null;
    const minor = parseMinor(value);
    if (minor === null) {
        ctx.addIssue({ code: "custom", message: `${label} must be an amount with at most 2 decimals.` });
        return z.NEVER;
    }
    return minor;
});
const rate = z
    .union([z.string(), z.number()])
    .default("1")
    .transform((value, ctx) => {
    const micros = parseRateMicros(value);
    if (micros === null) {
        ctx.addIssue({ code: "custom", message: "The exchange rate must be a positive number." });
        return z.NEVER;
    }
    return micros;
});
const currency = z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/, "Use a 3-letter currency code like INR or USD.")
    .default("INR");
const category = z.enum(CATEGORIES, { error: "Choose a category." });
const id = z.coerce.number().int().positive();
/** A monthly budget in rupees → paise. Left out (or empty) means "keep it" or "the default for their role". */
const optionalBudget = z
    .union([z.string(), z.number()])
    .optional()
    .transform((value, ctx) => {
    if (value === undefined || value === "")
        return undefined;
    const minor = parseMinor(value);
    if (minor === null || minor <= 0) {
        ctx.addIssue({ code: "custom", message: "The monthly budget must be a positive amount with at most 2 decimals." });
        return z.NEVER;
    }
    return minor;
});
export const budgetQuery = z.object({
    month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Choose a month as YYYY-MM."),
});
export const loginSchema = z.object({ email, password: z.string().min(1).max(128) });
export const passwordChangeSchema = z.object({ current_password: z.string().min(1).max(128), new_password: password });
export const passwordResetSchema = z.object({ password });
export const userCreateSchema = z.object({
    email,
    full_name: required(120, "Name"),
    designation: text(120).default(""),
    reporting_manager: text(120).default(""),
    role: z.enum(["admin", "employee"]).default("employee"),
    password,
    monthly_budget_inr: optionalBudget,
});
export const userUpdateSchema = z.object({
    full_name: required(120, "Name").optional(),
    designation: text(120).optional(),
    reporting_manager: text(120).optional(),
    role: z.enum(["admin", "employee"]).optional(),
    is_active: z.boolean().optional(),
    monthly_budget_inr: optionalBudget,
});
export const tripSchema = z
    .object({
    name: required(160, "Trip name"),
    project_client: text(160).default(""),
    location: text(160).default(""),
    start_date: isoDate,
    end_date: isoDate,
    purpose: text(1000).default(""),
})
    .refine((t) => t.end_date >= t.start_date, "End date must be on or after the start date.");
export const advanceSchema = z.object({
    user_id: id,
    trip_id: id.nullable().optional(),
    amount_inr: money("The advance"),
    given_on: isoDate,
    note: text(200).default(""),
});
const taxFields = {
    payment_mode: text(32).default(""),
    invoice_number: text(64).default(""),
    gstin: text(15).toUpperCase().default(""),
    cgst: optionalMoney("CGST"),
    sgst: optionalMoney("SGST"),
    igst: optionalMoney("IGST"),
};
export const expenseCreateSchema = z.object({
    trip_id: id.nullable().optional(),
    trip_name: required(160, "Trip"),
    receipt_id: id.nullable().optional(),
    bill_date: pastDate,
    paid_to: required(200, "Paid to"),
    project_client: required(160, "Project / client"),
    bill_available: z.boolean().default(true),
    currency,
    fx_rate: rate,
    ...taxFields,
    extraction: z.record(z.string(), z.unknown()).default({}),
    extraction_source: z.enum(["local", "cloud", "manual"]).default("manual"),
    lines: z
        .array(z.object({ category, amount_original: money("Each amount"), description: text(200).default("") }))
        .min(1, "Add at least one row.")
        .max(5, "A bill can be split into at most 5 rows."),
    submit: z.boolean().default(false),
});
export const expenseUpdateSchema = z.object({
    trip_id: id.nullable().optional(),
    trip_name: required(160, "Trip"),
    bill_date: pastDate,
    paid_to: required(200, "Paid to"),
    project_client: required(160, "Project / client"),
    description: text(200).default(""),
    category,
    currency,
    amount_original: money("The amount"),
    fx_rate: rate,
    ...taxFields,
});
export const reviewSchema = z
    .object({ action: z.enum(["approve", "reject", "send_back"]), note: text(500).default("") })
    .refine((r) => r.action === "approve" || r.note.length > 0, "Add a note so the employee knows why.");
export const reopenSchema = z.object({ reason: z.string().trim().min(5, "Say why the bill is reopened (at least 5 characters).").max(500) });
export const paidSchema = z.object({ paid_at: isoDate, payment_reference: text(100).default("") });
const optionalId = id.optional();
export const expenseFilterSchema = z.object({
    user_id: optionalId,
    trip_id: optionalId,
    status: z.enum(["draft", "submitted", "sent_back", "approved", "rejected", "paid"]).optional(),
    month: z
        .string()
        .regex(/^\d{4}-\d{2}$/)
        .optional(),
    year: z.coerce.number().int().min(2000).max(2100).optional(),
    date_from: isoDate.optional(),
    date_to: isoDate.optional(),
});
export const yearQuery = z.object({ year: z.coerce.number().int().min(2000).max(2100), user_id: optionalId });
export const fxQuery = z.object({ currency: z.string().regex(/^[A-Za-z]{3}$/), on: isoDate });
