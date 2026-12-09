export type Role = "admin" | "employee";
export type ExpenseStatus = "draft" | "submitted" | "sent_back" | "approved" | "rejected" | "paid";
export type ExtractionSource = "local" | "cloud" | "manual";

export type Category =
  | "hotel"
  | "travel_meals"
  | "travel_domestic"
  | "travel_international"
  | "work_allowance"
  | "airfare"
  | "food_on_job"
  | "client_staff_meetings"
  | "internet_phone"
  | "office_supplies"
  | "office_equipment"
  | "rent"
  | "employee_welfare"
  | "misc"
  | "advertising"
  | "business_promotion"
  | "marketing_conference";

export interface User {
  id: number;
  email: string;
  full_name: string;
  designation: string;
  reporting_manager: string;
  role: Role;
  is_active: boolean;
  created_at: string;
  /** Finished the first-run welcome. */
  onboarded: boolean;
}

export interface Trip {
  id: number;
  user_id: number;
  name: string;
  project_client: string;
  location: string;
  start_date: string;
  end_date: string;
  purpose: string;
  created_at: string;
  expense_count: number;
  total_inr: string;
  advance_inr: string;
  owner_name: string;
}

export interface Advance {
  id: number;
  user_id: number;
  trip_id: number | null;
  amount_inr: string;
  given_on: string;
  note: string;
}

export interface Expense {
  id: number;
  user_id: number;
  owner_name: string;
  trip_id: number | null;
  trip_name: string | null;
  status: ExpenseStatus;
  bill_date: string;
  paid_to: string;
  project_client: string;
  description: string;
  category: Category;
  bill_available: boolean;
  currency: string;
  amount_original: string;
  fx_rate: string;
  amount_inr: string;
  payment_mode: string;
  invoice_number: string;
  gstin: string;
  cgst: string | null;
  sgst: string | null;
  igst: string | null;
  extraction: Record<string, unknown>;
  extraction_source: ExtractionSource;
  receipt_id: number | null;
  receipt_mime: string | null;
  split_group: string | null;
  possible_duplicate_of: number | null;
  review_note: string;
  payment_reference: string;
  submitted_at: string | null;
  reviewed_at: string | null;
  paid_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ExpenseResult {
  expenses: Expense[];
  warnings: string[];
}

export interface Receipt {
  id: number;
  mime: string;
  size_bytes: number;
  sha256: string;
  created_at: string;
  duplicate_warning: string | null;
  pdf_text: string | null;
  /** The server can read this bill with the cloud reader right now. */
  cloud_available: boolean;
}

export interface LineItem {
  description: string;
  amount: string | null;
}

/** What was read off a bill, before classification. */
export interface Extraction {
  vendor: string | null;
  bill_date: string | null;
  invoice_number: string | null;
  currency: string | null;
  total: string | null;
  subtotal: string | null;
  gstin: string | null;
  cgst: string | null;
  sgst: string | null;
  igst: string | null;
  /** Service charge, VAT, cess, round-off and discounts between the subtotal and the total. */
  other_charges?: string | null;
  payment_mode: string | null;
  line_items: LineItem[];
  language: string | null;
  suggested_category: Category | null;
  is_handwritten: boolean | null;
  raw_text: string | null;
}

export interface MonthSummary {
  month: string;
  total_inr: string;
  by_status: Partial<Record<ExpenseStatus, string>>;
  count: number;
  excel_rows: number;
  row_limit: number;
}

export interface HistoryEvent {
  from: ExpenseStatus;
  to: ExpenseStatus;
  note: string;
  by: string;
  at: string;
}
