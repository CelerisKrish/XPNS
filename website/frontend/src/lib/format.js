export const CATEGORY_GROUPS = [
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
export const CATEGORY_LABEL = Object.fromEntries(CATEGORY_GROUPS.flatMap((g) => g.items.map((i) => [i.value, i.label])));
export const STATUS_LABEL = {
    draft: "Draft",
    submitted: "Waiting for approval",
    sent_back: "Sent back for changes",
    approved: "Approved",
    rejected: "Rejected",
    paid: "Paid",
};
export const CURRENCIES = ["INR", "USD", "EUR", "GBP", "AED", "SGD", "JPY", "AUD", "CAD", "CHF", "CNY", "THB", "MYR"];
const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 });
export function formatINR(value) {
    return inr.format(Number(value ?? 0));
}
export function formatMoney(value, currency) {
    try {
        return new Intl.NumberFormat("en-IN", { style: "currency", currency }).format(Number(value));
    }
    catch {
        return `${currency} ${value}`;
    }
}
export function formatDate(iso) {
    if (!iso)
        return "";
    const [y = 1970, m = 1, d = 1] = iso.slice(0, 10).split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}
export function monthLabel(month) {
    const [y = 1970, m = 1] = month.split("-").map(Number);
    return new Date(y, m - 1, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
}
export function todayISO() {
    const now = new Date();
    return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}
export function currentMonth() {
    return todayISO().slice(0, 7);
}
