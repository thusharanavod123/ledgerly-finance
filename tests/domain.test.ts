import { expect, test, vi, afterEach } from "vitest";
import {
  ledger,
  snapshot,
  minor,
  today,
  duplicates,
  csv,
  money,
} from "../lib/domain";
import { allowed, validateDraft, report, provider, selection } from "../lib/ai";
const data = () => ({
  invoices: ["finalized", "draft", "voided"].map((state, i) => ({
    id: String(i),
    state,
    total: "10000",
    day: "2024-02-29",
    due: "2024-03-01",
  })),
  payments: [{ id: "p", invoice: "0", day: "2024-03-02", amount: "3500" }],
  expenses: [
    { day: "2024-03-01", amount: "4000", category: "Rent", updated_at: "1" },
    { day: "2024-03-01", amount: "300", reason: "error" },
  ],
  reversals: [],
});
const snap = (d = data()) => snapshot(d, "2024-03", "2024-03-30", "LKR");
test("February revenue, March cash, current overdue and reversals", () => {
  const d = data(),
    s = snap(d);
  expect(s.previous.through).toBe("2024-02-29");
  expect(s.previous.revenue).toBe("10000");
  expect(s.current).toMatchObject({
    expenses: "4000",
    profit: "-4000",
    cash: "3500",
    margin: "Unavailable",
  });
  expect(s.overdue).toBe("6500");
  expect(
    ledger({ ...d, reversals: [{ id: "p" }] }, "2024-03-03").bills[0].balance,
  ).toBe("10000");
  d.expenses[0].updated_at = "2";
  expect(snap(d).revision).not.toEqual(s.revision);
});
test("elapsed days, month end and timezone", () => {
  expect(
    snapshot(data(), "2024-03", "2024-03-12", "LKR").previous.through,
  ).toBe("2024-02-12");
  expect(
    snapshot(data(), "2024-02", "2024-02-29", "LKR").previous.through,
  ).toBe("2024-01-31");
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-01-31T18:30:00Z"));
  expect(today("Asia/Colombo")).toBe("2026-02-01");
  vi.useRealTimers();
});
test("minor units and spreadsheet escaping", () => {
  expect(minor.parse("0.01") + minor.parse("0.10")).toBe(11n);
  expect(money(-1n)).toBe("-0.01");
  expect(minor.safeParse("1.005").success).toBe(false);
  expect(csv([{ memo: ' =SUM("x")' }])).toContain(`"' =SUM(""x"")"`);
});
test("strict extraction, mismatch and hash detection", () => {
  const input = {
    day: null,
    total: "12.00",
    currency: "USD",
    tax: "2",
    subtotal: "10",
    description: null,
    supplier: null,
    category: "Rent",
    warnings: [],
    missing: [],
    document: null,
  };
  expect(validateDraft(input, "LKR").warnings).toHaveLength(1);
  expect(() => validateDraft({ ...input, category: "Food" }, "USD")).toThrow();
  expect(
    duplicates(
      {
        expenses: [{ attachment: "a" }],
        attachments: [
          { id: "a", hash: "x" },
          { id: "b", hash: "x" },
        ],
      },
      "b",
      {},
    ),
  ).toHaveLength(1);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
test("quota, fabricated claims, unavailable and timeout", async () => {
  expect(allowed(50, 1, 50)).toBe(false);
  expect(allowed(0, 5, 50)).toBe(false);
  expect(() => report({ review0: "ok" }, { reviews: ["review1"] })).toThrow();
  vi.stubEnv("OPENAI_API_KEY", "");
  await expect(provider("mock", "", selection)).rejects.toThrow("unavailable");
  vi.stubEnv("OPENAI_API_KEY", "mock");
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockRejectedValueOnce(new Error("timeout"))
      .mockResolvedValueOnce(
        Response.json({
          output: [{ content: [{ type: "output_text", text: "{}" }] }],
        }),
      ),
  );
  await expect(provider("mock", "", selection)).rejects.toThrow("timeout");
  expect((await provider("mock", "", selection)).raw).toBe("{}");
});
