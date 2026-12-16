import { describe, expect, it } from "vitest";
import { greeting } from "@/components/app-shell";

const at = (h, m = 0) => new Date(2026, 11, 16, h, m);

describe("greeting", () => {
    it("follows the clock through the day", () => {
        expect(greeting(at(5))).toBe("Good morning");
        expect(greeting(at(11, 59))).toBe("Good morning");
        expect(greeting(at(12))).toBe("Good afternoon");
        expect(greeting(at(16, 59))).toBe("Good afternoon");
        expect(greeting(at(17))).toBe("Good evening");
        expect(greeting(at(23, 30))).toBe("Good evening");
        expect(greeting(at(2))).toBe("Good evening");
    });
});
