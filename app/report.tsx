import {
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";
import { Data, ledger, snapshot, money } from "../lib/domain";
import { Button } from "./button";
import { Sparkles } from "lucide-react";
export function Dashboard({
  data,
  month,
  now,
  currency,
  explain,
  open,
}: {
  data: Data;
  month: string;
  now: string;
  currency: string;
  explain: () => void;
  open: (id: string) => void;
}) {
  const s = snapshot(data, month, now, currency),
    { current: c, previous: p } = s;
  const r = data.reports.find((x) => x.period === month);
  const fresh =
    r &&
    JSON.stringify(r.snapshot.revision) === JSON.stringify(s.revision) &&
    r.snapshot.asOf === now &&
    r.snapshot.currency === currency &&
    r.snapshot.version === s.version;
  const format = (v: string) => money(v).replace(/\B(?=(\d{3})+\.)/g, ",");
  return (
    <>
      <div className="row">
        <p>
          {s.partial ? "Month to date" : "Full month"} through {c.through} ·
          Compared with {p.month} through {p.through}
        </p>
        <Button onClick={explain}>
          <Sparkles size={17} />
          {r && !fresh ? "Regenerate explanation" : "Explain my month"}
        </Button>
      </div>
      {r && (
        <article className="insight">
          <small>
            {fresh
              ? r.model === "fallback"
                ? "Calculated summary"
                : "Monthly explanation"
              : "Outdated · Refresh to see current figures"}{" "}
            · {r.created_at.slice(0, 16)}
          </small>
          {fresh &&
            r.result.map((x: any) => (
              <p key={x.ref}>
                {x.text}{" "}
                <a
                  href={
                    x.ref === "balances"
                      ? "#balances"
                      : x.ref === "contributors"
                        ? "#categories"
                        : "#metrics"
                  }
                >
                  {x.ref}
                </a>
              </p>
            ))}
        </article>
      )}
      <div className="metrics" id="metrics">
        {(["revenue", "expenses", "profit", "margin", "cash"] as const).map(
          (k, i) => (
            <article key={k}>
              <small>
                {
                  [
                    "Revenue",
                    "Expenses",
                    "Profit / loss",
                    "Profit margin",
                    "Cash collected",
                  ][i]
                }
              </small>
              <h2>{k === "margin" ? c.margin : format(c[k])}</h2>
              <span>
                {k === "margin"
                  ? p.margin + " prior"
                  : BigInt(p[k]) === 0n
                    ? "Prior 0 · No rate"
                    : money(BigInt(c[k]) - BigInt(p[k])) + " vs prior"}
              </span>
            </article>
          ),
        )}
      </div>
      <div className="split">
        <article>
          <h2>Six-month performance</h2>
          <p>
            {currency} ·{" "}
            {s.partial ? "Latest period is partial" : "Completed months"}
          </p>
          <ResponsiveContainer width="100%" height={290}>
            <ComposedChart
              data={s.trend.map((x) => ({
                Month: x.month.slice(2),
                Revenue: Number(x.revenue) / 100,
                Expenses: Number(x.expenses) / 100,
                Profit: Number(x.profit) / 100,
              }))}
            >
              <CartesianGrid vertical={false} stroke="#edf0ec" />
              <XAxis dataKey="Month" />
              <YAxis
                width={65}
                tickFormatter={(n) =>
                  Intl.NumberFormat("en", { notation: "compact" }).format(n)
                }
              />
              <Tooltip />
              <Legend />
              <Bar dataKey="Revenue" fill="#11664e" radius={[5, 5, 0, 0]} />
              <Bar dataKey="Expenses" fill="#efac6f" radius={[5, 5, 0, 0]} />
              <Line dataKey="Profit" stroke="#5972ae" strokeWidth={3} />
            </ComposedChart>
          </ResponsiveContainer>
        </article>
        <article id="categories">
          <h2>Largest expenses</h2>
          {Object.entries(c.categories)
            .filter(([, v]) => BigInt(v))
            .sort((a, b) => Number(b[1]) - Number(a[1]))
            .map(([k, v]) => (
              <section key={k}>
                <div className="row">
                  {k}
                  <b>{format(v)}</b>
                </div>
                <progress value={Number(v)} max={Number(c.expenses)} />
              </section>
            ))}
          {c.expenses === "0" && <p>No active expenses recorded.</p>}
        </article>
      </div>
      <div className="split">
        <article id="balances">
          <small>All invoice dates · As of {now}</small>
          <h2>{format(s.outstanding)} outstanding</h2>
          <p>{format(s.overdue)} overdue</p>
          {ledger(data, now)
            .bills.filter((i) => i.late)
            .map((i) => (
              <button key={i.id} onClick={() => open(i.customer)}>
                {i.number} ·{" "}
                {data.customers.find((x) => x.id === i.customer)?.name} ·{" "}
                {format(i.balance)} due {i.due}
              </button>
            ))}
        </article>
        <article>
          <h2>Worth reviewing</h2>
          {s.signals.length
            ? s.signals.map((x) => <p key={x}>{x}</p>)
            : "No review flags for this period."}
        </article>
      </div>
      <p>{s.basis} Recording an expense does not confirm payment.</p>
    </>
  );
}
