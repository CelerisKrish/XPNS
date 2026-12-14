import { beforeEach, describe, expect, it, vi } from "vitest";

const mockRequest = vi.fn();

vi.mock("../src/config.js", () => ({
    config: () => ({
        GEMINI_ENABLED: true,
        GEMINI_API_KEY: "test-key",
        GEMINI_MODEL: "model-a, model-b",
        GEMINI_DAILY_LIMIT: 100,
    }),
}));

vi.mock("../src/db/database.js", () => ({
    col: () => ({
        updateOne: vi.fn().mockResolvedValue({ modifiedCount: 1 }),
        findOne: vi.fn().mockResolvedValue(null),
    }),
}));

vi.mock("../src/services/gemini-request.js", async (importOriginal) => {
    const real = await importOriginal();
    return { ...real, requestExtraction: mockRequest };
});

const { extract, CloudUnavailable } = await import("../src/services/gemini.js");
const { QuotaExceeded } = await import("../src/services/gemini-request.js");

const READING = { vendor_name: "Test Shop", total_amount: 100 };

describe("Gemini model fallback", () => {
    beforeEach(() => {
        mockRequest.mockReset();
        vi.spyOn(console, "warn").mockImplementation(() => {});
    });

    it("uses the first model when it answers", async () => {
        mockRequest.mockResolvedValueOnce(READING);
        await expect(extract(Buffer.from("x"), "image/jpeg")).resolves.toEqual(READING);
        expect(mockRequest).toHaveBeenCalledTimes(1);
    });

    it("tries the next model when the first is over its free-tier limit", async () => {
        mockRequest.mockRejectedValueOnce(new QuotaExceeded("limit")).mockResolvedValueOnce(READING);
        await expect(extract(Buffer.from("x"), "image/jpeg")).resolves.toEqual(READING);
        expect(mockRequest.mock.calls.map((c) => c[3])).toEqual(["model-a", "model-b"]);
    });

    it("tries the next model when the first cannot be reached", async () => {
        const timedOut = Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError", code: 23 });
        const timeout = new CloudUnavailable("Could not reach the cloud reader.", { cause: timedOut });
        mockRequest.mockRejectedValueOnce(timeout).mockResolvedValueOnce(READING);
        await expect(extract(Buffer.from("x"), "image/jpeg")).resolves.toEqual(READING);
        expect(console.warn).toHaveBeenCalledWith("[gemini] model-a failed: TimeoutError");
    });

    it("tries the next model when the first answers with something unreadable", async () => {
        mockRequest.mockRejectedValueOnce(new SyntaxError("Unexpected token")).mockResolvedValueOnce(READING);
        await expect(extract(Buffer.from("x"), "image/jpeg")).resolves.toEqual(READING);
    });

    it("gives a plain message when every model fails", async () => {
        mockRequest.mockRejectedValue(new SyntaxError("Unexpected token"));
        await expect(extract(Buffer.from("x"), "image/jpeg")).rejects.toBeInstanceOf(CloudUnavailable);
        expect(mockRequest).toHaveBeenCalledTimes(2);
    });
});
