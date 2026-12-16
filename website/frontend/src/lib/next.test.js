import { describe, expect, it } from "vitest";
import { afterSignIn, loginUrl, safeNext } from "./next";
const employee = { role: "employee" };
const founder = { role: "admin" };
describe("after sign-in", () => {
    it("returns to the page that was open", () => {
        expect(afterSignIn(employee, "/expenses/42")).toBe("/expenses/42");
        expect(afterSignIn(founder, "/bills?month=2026-12")).toBe("/bills?month=2026-12");
    });
    it("never leaves XPNS or loops back to sign-in", () => {
        expect(safeNext("https://evil.example")).toBeNull();
        expect(safeNext("//evil.example")).toBeNull();
        expect(safeNext("/\\evil.example")).toBeNull();
        expect(safeNext("/login?next=/")).toBeNull();
        expect(afterSignIn(employee, "//evil.example")).toBe("/");
    });
    it("sends each person home when there is nothing to return to, and employees away from founder pages", () => {
        expect(afterSignIn(employee, null)).toBe("/");
        expect(afterSignIn(founder, null)).toBe("/admin");
        expect(afterSignIn(employee, "/admin/people")).toBe("/");
    });
    it("remembers the page in the sign-in link", () => {
        expect(loginUrl({ pathname: "/expenses/7", search: "" })).toBe("/login?next=%2Fexpenses%2F7");
        expect(loginUrl({ pathname: "/", search: "" })).toBe("/login");
    });
});
