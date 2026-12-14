import { describe, expect, it } from "vitest";
import { findPaymentMode, parseBillText } from "../src/services/ocr/parse.js";

// How Tesseract reads a thermal restaurant bill: mixed-case name on top, the address and a
// "GST -" line in capitals below it, two-line item names, stray marks at line starts, and
// "Sub Total" split over two lines.
const DHABA_BILL = `Punjab Se (Belapur)
OM SHIV DHARSHAN APARTMENT,
Shop 23, 24 and 25, Sector 15 ,
Belapur, Navi Mumbai-400614,
GST - 27AYCPA1041M1ZS
Name:
Date: 02/11/26 Dine In: 9
21:01
Cashier: biller Bill No.: 11278
Item Qty. Price Amount
Lassi Malai Wali 1 123.00 123.00
Fresh Lime Soda 2 96.00 192.00
Amritsari Paneer 1 249.00 249.00
Tikka Kathi Roll
} Jeera Rice 1 195.00 195.00
i Aloo Pyaaz Mirch 1 231.00 231.00
Chur Chur
Dal Tadka Dhaba 1 249.00 249.00
: Water Big 1 25.00 25.00
Total Qty: 8 Sub 1264.00
Total
CGST@2.5 2.5% 31.60
SGST@2.5 2.5% 31.60
Round off -0.20
Grand Total ₹1327.00
Not Paid
Thanks`;

describe("parseBillText on a thermal restaurant bill", () => {
    const bill = parseBillText(DHABA_BILL);

    it("takes the restaurant's name, not the capitalised GST line", () => {
        expect(bill.vendor).toBe("Punjab Se (Belapur)");
    });

    it("reads the totals and taxes", () => {
        expect(bill.total).toBe("1327.00");
        expect(bill.subtotal).toBe("1264.00");
        expect(bill.cgst).toBe("31.60");
        expect(bill.sgst).toBe("31.60");
    });

    it("lists only the food, with whole two-line names and no stray marks", () => {
        expect(bill.line_items).toEqual([
            { description: "Lassi Malai Wali", amount: "123.00" },
            { description: "Fresh Lime Soda", amount: "192.00" },
            { description: "Amritsari Paneer Tikka Kathi Roll", amount: "249.00" },
            { description: "Jeera Rice", amount: "195.00" },
            { description: "Aloo Pyaaz Mirch Chur Chur", amount: "231.00" },
            { description: "Dal Tadka Dhaba", amount: "249.00" },
            { description: "Water Big", amount: "25.00" },
        ]);
    });
});

describe("parseBillText on noisy restaurant OCR", () => {
    const NOISY_HOTEL_BILL = `4        HOTEL WL ees
La           Vrindavan Vey Restaurant
Bhavan's College Main Gate
Date : 10/12/26
Sub Totsl + 4535.00
STATE GeT 2.5%    113.38
CENTRAL GT 2.5%   113.38
4/9/2 Tora ATS`;

    it("prefers the real restaurant name over a noisy border line and computes total from subtotal + taxes", () => {
        const bill = parseBillText(NOISY_HOTEL_BILL);
        expect(bill.vendor).toBe("Vrindavan Vey Restaurant");
        expect(bill.subtotal).toBe("4535.00");
        expect(bill.sgst).toBe("113.38");
        expect(bill.cgst).toBe("113.38");
        expect(bill.total).toBe("4761.76");
        expect(bill.line_items).toEqual([]);
    });
});

describe("findPaymentMode", () => {
    it.each([
        ["GRAND TOTAL (INR) 1008.00\nPaid by card. Thank you!", "card"],
        ["Payment Mode: UPI", "upi"],
        ["Paid using GPay", "upi"],
        ["Mode of payment - Debit Card", "card"],
        ["VISA XXXX1234", "card"],
        ["Tendered: Cash 500", "cash"],
        ["Cash 500.00 Change 20.00", "cash"],
        ["paid via NEFT ref 1234", "bank_transfer"],
        ["Payment: Online Transfer", "bank_transfer"],
    ])("reads %j as %s", (text, mode) => {
        expect(findPaymentMode(text)).toBe(mode);
    });

    it.each([
        "Cashier: Ravi\nTotal 200",
        "Amount paid: 1008.00",
        "Thank you, visit again",
    ])("leaves %j blank", (text) => {
        expect(findPaymentMode(text)).toBeNull();
    });

    it("fills Paid by on a whole bill", () => {
        const bill = "HARBOUR VIEW RESTAURANT\nGSTIN: 27ABCDE1234F1Z0\nBill No: HV-77812\nDate: 13/12/2026\n"
            + "Paneer Tikka x1 320.00\nSubtotal 320.00\nGRAND TOTAL (INR) 320.00\nPaid by card. Thank you!";
        expect(parseBillText(bill).payment_mode).toBe("card");
    });
});
