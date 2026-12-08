/** The 17 expense categories, in the column order of the company's reimbursement form. */
export const CATEGORIES = [
  "hotel",
  "travel_meals",
  "travel_domestic",
  "travel_international",
  "work_allowance",
  "airfare",
  "food_on_job",
  "client_staff_meetings",
  "internet_phone",
  "office_supplies",
  "office_equipment",
  "rent",
  "employee_welfare",
  "misc",
  "advertising",
  "business_promotion",
  "marketing_conference",
] as const;

export type Category = (typeof CATEGORIES)[number];

/** Exact header text in row 8 of each monthly sheet. */
export const CATEGORY_HEADERS: Record<Category, string> = {
  hotel: "Hotel",
  travel_meals: "Travel Meals",
  travel_domestic: "Travel within country",
  travel_international: "Out of Country",
  work_allowance: "Work Allowance",
  airfare: "Airfare",
  food_on_job: "Required food on the job",
  client_staff_meetings: "Client/Staff Mtgs",
  internet_phone: "Internet/Phone",
  office_supplies: "Office Supplies",
  office_equipment: "Office Equipment",
  rent: "Rent",
  employee_welfare: "Employee Welfare",
  misc: "Misc",
  advertising: "Advertising",
  business_promotion: "Business Promotion",
  marketing_conference: "Marketing/Conference Fees",
};

export const categoryIndex = (c: Category): number => CATEGORIES.indexOf(c);
