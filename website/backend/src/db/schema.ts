/**
 * Table types. Money is stored as integer paise, exchange rates as integer millionths,
 * dates as ISO "YYYY-MM-DD" text and timestamps as ISO-8601 text.
 */
import type { Generated, Insertable, Selectable, Updateable } from "kysely";

import type { Category } from "../categories.js";

export type Role = "admin" | "employee";
export type ExpenseStatus = "draft" | "submitted" | "sent_back" | "approved" | "rejected" | "paid";
export type ExtractionSource = "local" | "cloud" | "manual";

export interface UsersTable {
  id: Generated<number>;
  email: string;
  full_name: string;
  designation: string;
  reporting_manager: string;
  role: Role;
  password_hash: string;
  is_active: number;
  token_version: number;
  created_at: string;
  onboarded_at: string | null;
}

export interface TripsTable {
  id: Generated<number>;
  user_id: number;
  name: string;
  project_client: string;
  location: string;
  start_date: string;
  end_date: string;
  purpose: string;
  created_at: string;
}

export interface CashAdvancesTable {
  id: Generated<number>;
  user_id: number;
  trip_id: number | null;
  amount_paise: number;
  given_on: string;
  note: string;
  recorded_by_id: number;
  created_at: string;
}

export interface ReceiptsTable {
  id: Generated<number>;
  user_id: number;
  storage_key: string;
  mime: string;
  size_bytes: number;
  sha256: string;
  created_at: string;
}

export interface ExpensesTable {
  id: Generated<number>;
  user_id: number;
  trip_id: number | null;
  receipt_id: number | null;
  status: ExpenseStatus;
  bill_date: string;
  paid_to: string;
  project_client: string;
  description: string;
  category: Category;
  bill_available: number;
  currency: string;
  amount_original_minor: number;
  fx_rate_micros: number;
  amount_inr_paise: number;
  payment_mode: string;
  invoice_number: string;
  gstin: string;
  cgst_paise: number | null;
  sgst_paise: number | null;
  igst_paise: number | null;
  extraction: string;
  extraction_source: ExtractionSource;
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

export interface StatusEventsTable {
  id: Generated<number>;
  expense_id: number;
  actor_id: number;
  from_status: ExpenseStatus;
  to_status: ExpenseStatus;
  note: string;
  created_at: string;
}

export interface AiUsageTable {
  day: string;
  calls: number;
}

export interface Database {
  users: UsersTable;
  trips: TripsTable;
  cash_advances: CashAdvancesTable;
  receipts: ReceiptsTable;
  expenses: ExpensesTable;
  status_events: StatusEventsTable;
  ai_usage: AiUsageTable;
}

export type UserRow = Selectable<UsersTable>;
export type TripRow = Selectable<TripsTable>;
export type ReceiptRow = Selectable<ReceiptsTable>;
export type ExpenseRow = Selectable<ExpensesTable>;
export type NewExpense = Insertable<ExpensesTable>;
export type ExpenseUpdate = Updateable<ExpensesTable>;
