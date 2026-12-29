import { z } from "zod";
import { categories, money, snapshot, minor, date } from "./domain";
const field = z.string().nullable();
export const extraction = z.strictObject({
  supplier: field,
  document: field,
  day: field,
  currency: field,
  subtotal: field,
  tax: field,
  total: field,
  category: z.enum(categories).nullable(),
  description: field,
  warnings: z.array(z.string()),
  missing: z.array(z.string()),
});
export function validateDraft(raw: unknown, currency: string) {
  const r = extraction.parse(raw);
  for (const [k, v] of Object.entries(r)) if (!v) r.missing.push(k);
  if (r.day && !date.safeParse(r.day).success) r.warnings.push("Check date");
  if (!minor.safeParse(r.total).success) r.warnings.push("Check total");
  if (r.currency !== currency)
    r.warnings.push("Resolve currency before saving. No automatic conversion.");
  if (r.subtotal && r.tax && r.total) {
    try {
      const cents = (s: string) =>
        /^0(\.0{1,2})?$/.test(s) ? 0n : minor.parse(s);
      if (cents(r.subtotal) + cents(r.tax) !== cents(r.total))
        r.warnings.push("Subtotal and tax do not match total");
    } catch {
      r.warnings.push("Verify printed amounts");
    }
  }
  return r;
}
export function facts(s: ReturnType<typeof snapshot>) {
  const c = s.current,
    p = s.previous;
  const changes = ["revenue", "expenses", "profit", "cash"].map((k) => {
    const key = k as "profit";
    return (
      k +
      " " +
      money(c[key]) +
      " vs " +
      money(p[key]) +
      " (change " +
      money(BigInt(c[key]) - BigInt(p[key])) +
      ")"
    );
  });
  const sorted = Object.keys(s.changes).sort(
    (a, b) => Math.abs(Number(s.changes[b])) - Math.abs(Number(s.changes[a])),
  );
  return {
    summary:
      "Through " +
      c.through +
      " in " +
      s.currency +
      ", recorded " +
      changes[2] +
      ". Margin " +
      c.margin +
      ".",
    comparison:
      "Compared with " +
      p.month +
      " through " +
      p.through +
      ": " +
      changes.join(", ") +
      ".",
    balances:
      "All dates as of " +
      s.asOf +
      ": " +
      money(s.outstanding) +
      " outstanding, including " +
      money(s.overdue) +
      " overdue.",
    contributors:
      "Largest expense changes: " +
      sorted
        .filter((k) => BigInt(s.changes[k]))
        .slice(0, 3)
        .map((k) => k + " " + money(s.changes[k]))
        .join(", ")
        .concat(sorted.every((k) => !BigInt(s.changes[k])) ? "none" : "") +
      ".",
    limitations: s.basis + " Missing entries can change these figures.",
    ...Object.fromEntries(
      (s.signals.length
        ? s.signals
        : [
            "Check that all delivered services and supplier bills were recorded.",
          ]
      ).map((v, i) => ["review" + i, v]),
    ),
  };
}
export const selection = z.strictObject({ reviews: z.array(z.string()) });
export function report(f: Record<string, string>, raw?: unknown) {
  let keys = Object.keys(f)
    .filter((k) => k.startsWith("review"))
    .slice(0, 3);
  if (raw) {
    keys = selection.parse(raw).reviews;
    if (
      !keys.length ||
      keys.length > 3 ||
      keys.some((k) => !/^review\d+$/.test(k) || !Object.hasOwn(f, k))
    )
      throw Error("Invalid report references");
  }
  return [
    "summary",
    "comparison",
    "contributors",
    "balances",
    ...new Set(keys),
    "limitations",
  ].map((ref) => ({ ref, text: f[ref] }));
}
export async function provider(
  model: string,
  prompt: string,
  schema: z.ZodType,
  file?: { mime: string; data: string },
) {
  if (!process.env.OPENAI_API_KEY) throw Error("AI unavailable");
  const content: unknown[] = [{ type: "input_text", text: prompt }];
  if (file)
    content.push(
      file.mime === "application/pdf"
        ? { type: "input_file", filename: "bill.pdf", file_data: file.data }
        : { type: "input_image", image_url: file.data },
    );
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + process.env.OPENAI_API_KEY,
      "Content-Type": "application/json",
    },
    signal: AbortSignal.timeout(25000),
    body: JSON.stringify({
      model,
      store: false,
      input: [{ role: "user", content }],
      max_output_tokens: 1600,
      text: {
        format: {
          type: "json_schema",
          name: "result",
          strict: true,
          schema: z.toJSONSchema(schema),
        },
      },
    }),
  });
  if (!response.ok) throw Error("Provider unavailable");
  const body = await response.json();
  return {
    tokens: body.usage ?? {},
    raw: body.output
      .flatMap((x: any) => x.content ?? [])
      .find((x: any) => x.type === "output_text")?.text,
  };
}
export const allowed = (company: number, user: number, quota: number) =>
  company < quota && user < 5;
