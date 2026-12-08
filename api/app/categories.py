"""The 17 expense categories, in the column order of the company's reimbursement form."""

from enum import StrEnum


class Category(StrEnum):
    HOTEL = "hotel"
    TRAVEL_MEALS = "travel_meals"
    TRAVEL_DOMESTIC = "travel_domestic"
    TRAVEL_INTERNATIONAL = "travel_international"
    WORK_ALLOWANCE = "work_allowance"
    AIRFARE = "airfare"
    FOOD_ON_JOB = "food_on_job"
    CLIENT_STAFF_MEETINGS = "client_staff_meetings"
    INTERNET_PHONE = "internet_phone"
    OFFICE_SUPPLIES = "office_supplies"
    OFFICE_EQUIPMENT = "office_equipment"
    RENT = "rent"
    EMPLOYEE_WELFARE = "employee_welfare"
    MISC = "misc"
    ADVERTISING = "advertising"
    BUSINESS_PROMOTION = "business_promotion"
    MARKETING_CONFERENCE = "marketing_conference"


# Exact header text in row 8 of each monthly sheet, keyed by category.
CATEGORY_HEADERS: dict[Category, str] = {
    Category.HOTEL: "Hotel",
    Category.TRAVEL_MEALS: "Travel Meals",
    Category.TRAVEL_DOMESTIC: "Travel within country",
    Category.TRAVEL_INTERNATIONAL: "Out of Country",
    Category.WORK_ALLOWANCE: "Work Allowance",
    Category.AIRFARE: "Airfare",
    Category.FOOD_ON_JOB: "Required food on the job",
    Category.CLIENT_STAFF_MEETINGS: "Client/Staff Mtgs",
    Category.INTERNET_PHONE: "Internet/Phone",
    Category.OFFICE_SUPPLIES: "Office Supplies",
    Category.OFFICE_EQUIPMENT: "Office Equipment",
    Category.RENT: "Rent",
    Category.EMPLOYEE_WELFARE: "Employee Welfare",
    Category.MISC: "Misc",
    Category.ADVERTISING: "Advertising",
    Category.BUSINESS_PROMOTION: "Business Promotion",
    Category.MARKETING_CONFERENCE: "Marketing/Conference Fees",
}
