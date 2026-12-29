import { z } from "zod";
export const categories = [
  "Rent",
  "Salaries",
  "Electricity",
  "Water",
  "Internet",
  "Marketing",
  "Software",
  "Transport",
  "Office Supplies",
  "Other",
] as const;
export const date = z.iso
  .date()
  .refine((d) => d >= "1900-01-01" && d < "9999-01-01");
export const minor = z
  .string()
  .regex(
    /^\d{1,12}(\.\d{1,2})?$/,
    "Enter a positive amount with up to two decimals",
  )
  .transform((x) => {
    const [a, b = ""] = x.split(".");
    return BigInt(a + b.padEnd(2, "0"));
  })
  .refine((x) => x > 0n);
export function money(x: string | bigint) {
  const n = BigInt(x),
    s = (n < 0n ? -n : n).toString().padStart(3, "0");
  return (n < 0 ? "-" : "") + s.slice(0, -2) + "." + s.slice(-2);
}
export const today = (zone: string) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: zone }).format(new Date());
export const shift = (m: string, i: number) =>
  new Date(Date.UTC(+m.slice(0, 4), +m.slice(5) - 1 + i, 1))
    .toISOString()
    .slice(0, 7);
export type Row = Record<string, any>;
export type Data = Record<string, Row[]>;
const sum = (rows: Row[], key = "amount") =>
  rows.reduce((a, r) => a + BigInt(r[key]), 0n);
export function ledger(d: Data, now: string) {
  const valid = d.payments.filter(
    (p) => !d.reversals.some((r) => r.id === p.id),
  );
  const bills = d.invoices.map((i): Row => {
    const paid = sum(valid.filter((p) => p.invoice === i.id)),
      balance = i.state === "finalized" ? BigInt(i.total) - paid : 0n,
      late = balance > 0n && i.due < now;
    return {
      ...i,
      paid: String(paid),
      balance: String(balance),
      late,
      status:
        i.state !== "finalized"
          ? i.state
          : !balance
            ? "Paid"
            : (late ? "Overdue · " : "") + (paid ? "Partially paid" : "Unpaid"),
    };
  });
  return { valid, bills };
}
export const basis =
  "Simplified management figures based on recorded service invoices and expenses, before unrecorded costs, tax adjustments and depreciation. Profit differs from cash collected and bank balance.";
export function snapshot(d: Data, m: string, now: string, currency: string) {
  const { valid, bills } = ledger(d, now);
  function period(month: string, partial = false) {
    const end = new Date(Date.parse(shift(month, 1) + "-01") - 86400000)
      .toISOString()
      .slice(0, 10);
    const through =
      partial && month + now.slice(7) < end ? month + now.slice(7) : end;
    const inside = (r: Row) => r.day.startsWith(month) && r.day <= through;
    const sales = bills.filter((i) => inside(i) && i.state === "finalized"),
      costs = d.expenses.filter((e) => inside(e) && !e.reason),
      payments = valid.filter(inside);
    const revenue = sum(sales, "total"),
      expenses = sum(costs),
      profit = revenue - expenses;
    const margin = revenue
      ? money(
          (profit * 10000n + (profit < 0 ? -1n : 1n) * (revenue / 2n)) /
            revenue,
        ) + "%"
      : "Unavailable";
    return {
      month,
      through,
      revenue: String(revenue),
      expenses: String(expenses),
      profit: String(profit),
      margin,
      cash: String(sum(payments)),
      counts: [sales.length, costs.length, payments.length],
      categories: Object.fromEntries(
        categories.map((c) => [
          c,
          String(sum(costs.filter((e) => e.category === c))),
        ]),
      ),
    };
  }
  const partial =
    m === now.slice(0, 7) &&
    shift(m, 1) + "-01" !==
      new Date(Date.parse(now) + 86400000).toISOString().slice(0, 10);
  const current = period(m, partial),
    previous = period(shift(m, -1), partial);
  const changes = Object.fromEntries(
    categories.map((c) => [
      c,
      String(BigInt(current.categories[c]) - BigInt(previous.categories[c])),
    ]),
  );
  const overdue = bills.filter((i) => i.late),
    signals: string[] = [];
  if (overdue.length)
    signals.push("Review " + overdue.length + " overdue invoices.");
  if (BigInt(current.profit) < 0n)
    signals.push("Expenses exceed recorded revenue.");
  if (
    [...current.counts.slice(0, 2), ...previous.counts.slice(0, 2)].includes(0)
  )
    signals.push(
      "Some periods have no sales or expense records. Check completeness before comparing.",
    );
  else if (
    BigInt(current.expenses) > BigInt(previous.expenses) &&
    BigInt(current.expenses) * BigInt(previous.revenue) >
      BigInt(previous.expenses) * BigInt(current.revenue)
  )
    signals.push("Expenses grew faster than revenue.");
  for (const c of categories) {
    const delta = BigInt(changes[c]);
    if (
      delta &&
      (delta < 0 ? -delta : delta) * 4n >= BigInt(previous.categories[c])
    )
      signals.push(
        c + " changed by " + money(delta) + " (new or ≥25% change).",
      );
  }
  return {
    version: 1,
    basis,
    currency,
    partial,
    current,
    previous,
    changes,
    asOf: now,
    outstanding: String(sum(bills, "balance")),
    overdue: String(sum(overdue, "balance")),
    links: overdue.map((i) => i.id),
    signals,
    trend: Array.from({ length: 6 }, (_, i) =>
      period(shift(m, i - 5), i === 5 && partial),
    ),
    revision: ["invoices", "expenses", "payments", "reversals"].map(
      (t) =>
        d[t]
          .map((r) => r.updated_at)
          .filter(Boolean)
          .sort()
          .at(-1) ?? null,
    ),
  };
}
export function duplicates(d: Data, id: string, r: Row) {
  return d.expenses.filter(
    (e) =>
      e.attachment === id ||
      d.attachments.some(
        (a) =>
          a.id === e.attachment &&
          a.hash === d.attachments.find((b) => b.id === id)?.hash,
      ) ||
      (e.supplier &&
        e.supplier.toLowerCase() === r.supplier?.toLowerCase() &&
        ((r.document && e.document === r.document) ||
          (e.day === r.day && String(e.amount) === String(r.amount)))),
  );
}
export function csv(rows: Row[]) {
  const quote = (v: unknown) => {
    const s = String(v ?? "");
    return (
      '"' +
      (/^[\s\u0000-\u001f]*[=+@-]|^[\t\r\n]/.test(s) ? "'" : "") +
      s.replaceAll('"', '""') +
      '"'
    );
  };
  return [Object.keys(rows[0] ?? {}), ...rows.map((r) => Object.values(r))]
    .map((r) => r.map(quote).join(","))
    .join("\r\n");
}
export function filtered(rows: Row[], month = "", category = "", search = "") {
  return rows.filter(
    (r) =>
      r.day.startsWith(month) &&
      (!category || r.category === category) &&
      [r.description, r.supplier, r.notes, r.document]
        .join(" ")
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
}
