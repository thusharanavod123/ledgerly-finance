"use client";
import { createClient, Session } from "@supabase/supabase-js";
import { useEffect, useState, useRef, FormEvent } from "react";
import {
  LayoutDashboard,
  Users,
  ReceiptText,
  ChartNoAxesCombined,
  Settings,
  UserRoundPlus,
  Layers,
  LogOut,
} from "lucide-react";
import { Button } from "./button";
import {
  Data,
  Row,
  ledger,
  filtered,
  categories,
  minor,
  money,
  duplicates,
  snapshot,
} from "../lib/domain";
import { Dashboard } from "./report";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
  key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const auth = url && key ? createClient(url, key).auth : null;
const pages = [
  "Overview",
  "Customers & invoices",
  "Expenses",
  "Monthly insights",
  "Team",
  "Settings",
];
const icons = [
  LayoutDashboard,
  Users,
  ReceiptText,
  ChartNoAxesCombined,
  UserRoundPlus,
  Settings,
];
const brand = (
  <strong className="brand">
    <Layers size={29} /> Ledgerly
  </strong>
);
const choices = ["LKR", "USD", "EUR", "GBP", "AUD", "CAD", "INR", "SGD", "AED"];
const zones = Array.from(
  new Set(["Asia/Colombo", "UTC", ...Intl.supportedValuesOf("timeZone")]),
);
function field(
  name: string,
  label: string,
  value = "",
  type: string | readonly string[] = "text",
  optional = false,
) {
  return (
    <label key={name}>
      {label}
      {typeof type === "string" ? (
        <input
          name={name}
          type={type}
          required={!optional}
          defaultValue={value ?? ""}
          maxLength={2000}
        />
      ) : (
        <select name={name} required={!optional} defaultValue={value}>
          {type.map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      )}
    </label>
  );
}
function companyFields(r: Row = {}) {
  return (
    <>
      {field("name", "Business name", r.name)}
      {field("currency", "Currency", r.currency || "LKR", choices)}
      {field("zone", "Time zone", r.zone || "Asia/Colombo", zones)}
    </>
  );
}
async function api(body: Row, file?: File) {
  const f = new FormData();
  f.set("body", JSON.stringify(body));
  if (file) f.set("file", file);
  const token = (await auth!.getSession()).data.session?.access_token;
  const r = await fetch("/api", {
    method: "POST",
    headers: { Authorization: "Bearer " + token },
    body: f,
  });
  const result = await r.json();
  if (result.error) throw Error(result.error);
  return result;
}
export default function Page() {
  const [session, set] = useState<Session | null>(null),
    [mode, change] = useState("Sign in"),
    [notice, say] = useState(""),
    [busy, wait] = useState(false);
  useEffect(() => {
    const listener = auth?.onAuthStateChange((event, s) => {
      set(s);
      if (event === "PASSWORD_RECOVERY") change("New password");
    });
    return () => listener?.data.subscription.unsubscribe();
  }, []);
  if (!auth)
    return (
      <main>
        {brand}
        <article>
          <h1>Connect your workspace</h1>Set the Supabase URL and anonymous key
          in .env.local, then restart Ledgerly.
        </article>
      </main>
    );
  if (process.env.NEXT_PUBLIC_LOCAL_DEMO === "1" && !session)
    return <div className="gate"><section>{brand}<h1>Explore Ledgerly</h1></section>
      <article><h2>Fictional Studio</h2><p>This temporary demo uses simulated services. Use fictional information only.</p>
      <Button disabled={busy} onClick={async()=>{
        wait(true)
        try {
          const {error}=await auth.signUp({email:"demo@example.test", password:crypto.randomUUID()})
          if(error) throw error
        } catch {say("Demo unavailable. Restart the demo server.")} finally {wait(false)}
      }}>Open demo</Button><p role="status">{notice}</p></article></div>
  if (session && mode !== "New password")
    return <Work key={session.user.id} session={session} />;
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    wait(true);
    say("");
    const f = new FormData(e.currentTarget),
      email = String(f.get("email")),
      password = String(f.get("password"));
    try {
      const { error } =
        mode === "Sign in"
          ? await auth!.signInWithPassword({ email, password })
          : mode === "Sign up"
            ? await auth!.signUp({ email, password })
            : mode === "Reset password"
              ? await auth!.resetPasswordForEmail(email, {
                  redirectTo: location.origin,
                })
              : await auth!.updateUser({ password });
      if (error) throw error;
      say(
        mode === "New password"
          ? "Password updated"
          : "Check your inbox if email confirmation is required.",
      );
      change("Sign in");
    } catch (e: any) {
      say(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <div className="gate">
      <section>
        {brand}
        <h1>
          Business finances,
          <br />
          month by month.
        </h1>
        <p>
          Track service revenue, expenses and unpaid invoices in one workspace.
        </p>
      </section>
      <article>
        <h2>{mode}</h2>
        <form onSubmit={submit}>
          {mode !== "New password" && field("email", "Email", "", "email")}
          {mode !== "Reset password" &&
            field("password", "Password", "", "password")}
          <Button disabled={busy}>{mode}</Button>
        </form>
        <p role="status">{notice}</p>
        {["Sign in", "Sign up", "Reset password"]
          .filter((m) => m !== mode)
          .map((m) => (
            <button key={m} onClick={() => change(m)}>
              {m}
            </button>
          ))}
      </article>
    </div>
  );
}
function Work({ session }: { session: Session }) {
  const [companies, list] = useState<Row[]>([]),
    [state, set] = useState<Row>(),
    [page, go] = useState(0),
    [busy, wait] = useState(false),
    [notice, say] = useState(""),
    [month, period] = useState(""),
    [newCo, onboard] = useState(false),
    [token, invite] = useState("");
  const [detail, select] = useState(""),
    [source, preview] = useState<Row>(),
    [replace, correct] = useState<Row>(),
    [lines, count] = useState(1),
    [cat, category] = useState(""),
    [search, find] = useState(""),
    [offset, skip] = useState(0);
  const lock = useRef(false);
  async function load(company?: string) {
    const { companies } = await api({ action: "home" });
    list(companies);
    const id = company || companies[0]?.id;
    if (id) {
      const r = await api({ action: "load", company: id });
      set(r);
      if (id !== state?.co.id) {
        period(r.now.slice(0, 7));
        preview(undefined);
        correct(undefined);
        select("");
        go(0);
        onboard(false);
        skip(0);
        category("");
        find("");
      }
    } else onboard(true);
  }
  useEffect(() => {
    invite(new URLSearchParams(location.search).get("invite") || "");
    load().catch((e) => say(e.message));
  }, []);
  const co = state?.co || {},
    owner = state?.owner,
    d = state?.data as Data,
    now = state?.now;
  async function act(
    action: string,
    args: Row = {},
    form?: HTMLFormElement,
    file?: File,
  ) {
    if (lock.current) return;
    lock.current = true;
    wait(true);
    say("");
    try {
      if (action === "switch") {
        set(undefined);
        await load(args.id);
        return;
      }
      const r = await api({ ...args, company: co.id, action }, file);
      if (action === "export") {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob([r.csv], { type: "text/csv" }));
        a.download = args.kind + "-" + month + ".csv";
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 500);
        return;
      }
      if (action === "view" || action === "upload") {
        const link =
          action === "view"
            ? r
            : await api({ action: "view", company: co.id, id: args.id });
        preview({ id: args.id, url: link.url });
        if (action === "view") return;
      }
      if (action === "join") {
        invite("");
        history.replaceState(null, "", "/");
      }
      await load(["join", "create"].includes(action) ? r.id : co.id);
      if (form) {
        form.reset();
        delete form.dataset.id;
        form.closest("details")?.removeAttribute("open");
      }
      if (action === "invoice") {
        count(1);
        correct(undefined);
      }
      if (action === "expense") preview(undefined);
      say(r.message || "Saved successfully");
    } catch (e: any) {
      say(e.message);
    } finally {
      wait(false);
      lock.current = false;
    }
  }
  function submit(action: string, extra: Row = {}) {
    return (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const form = e.currentTarget,
        f = new FormData(form);
      const args: Row = {
        ...Object.fromEntries(f),
        id: (form.dataset.id ??= crypto.randomUUID()),
        ...extra,
      };
      for (const k of ["confirm", "override"]) args[k] = f.has(k);
      if (action === "invoice")
        args.lines = f
          .getAll("label")
          .map((label, i) => ({
            label,
            qty: f.getAll("qty")[i],
            price: f.getAll("price")[i],
          }));
      act(action, args, form, f.get("file") as File);
    };
  }
  function reason(action: string, id: string, label: string) {
    return (
      <details>
        <summary>{label}</summary>
        <form onSubmit={submit(action, { id })}>
          {field("reason", "Reason")}
          <Button>{label}</Button>
        </form>
      </details>
    );
  }
  function download(kind: string) {
    return (
      owner && (
        <Button
          variant="outline"
          onClick={() => act("export", { month, kind, category: cat, search })}
        >
          Export {kind} CSV
        </Button>
      )
    );
  }
  const { bills, valid } = d ? ledger(d, now) : { bills: [], valid: [] };
  const customer = (r: Row = {}) => (
    <details>
      <summary>{r.id ? "Edit customer" : "+ New customer"}</summary>
      <form
        onSubmit={submit(
          r.id ? "editCustomer" : "customer",
          r.id ? { id: r.id } : {},
        )}
      >
        {field("name", "Customer name", r.name)}
        {["business", "email", "phone", "notes"].map((k, i) =>
          field(
            k,
            ["Company", "Email", "Phone", "Notes"][i],
            r[k],
            k === "email" ? "email" : "text",
            true,
          ),
        )}
        <Button>Save customer</Button>
      </form>
    </details>
  );
  const invoice = (i: Row) => (
    <article key={i.id} id={i.id}>
      <div className="row">
        <h3>
          {i.number} · {d.customers.find((x) => x.id === i.customer)?.name}
        </h3>
        <b>{i.status}</b>
      </div>
      <p>
        {i.description} · {i.day} → Due {i.due}
      </p>
      {d.items
        .filter((l) => l.invoice === i.id)
        .map((l) => (
          <p key={l.id}>
            {l.label} · {l.qty} × {money(l.price)}
          </p>
        ))}
      <strong>
        {money(i.total)} · Outstanding {money(i.balance)}
      </strong>
      {i.replaces && (
        <p>Replaces {bills.find((x) => x.id === i.replaces)?.number}</p>
      )}
      {i.state === "draft" && (
        <form onSubmit={submit("finalize", { id: i.id })}>
          <label>
            <input required type="checkbox" name="confirm" /> Service delivered
          </label>
          <Button>Finalize</Button>
        </form>
      )}
      {d.payments
        .filter((p) => p.invoice === i.id)
        .map((p) => {
          const rev = d.reversals.find((r) => r.id === p.id);
          return (
            <section key={p.id}>
              {p.day} · {money(p.amount)} · {p.method} {p.reference} {p.notes}{" "}
              {rev
                ? "Reversed · " + rev.reason
                : reason("reverse", p.id, "Reverse entry (no refund)")}
            </section>
          );
        })}
      {BigInt(i.balance) > 0n && (
        <details>
          <summary>Record payment</summary>
          <form onSubmit={submit("pay", { invoice: i.id })}>
            {field("amount", "Payment amount", money(i.balance))}
            {field("day", "Payment date", now, "date")}
            {field("method", "Method", "Cash", [
              "Cash",
              "Bank transfer",
              "Card",
              "Other",
            ])}
            {field("reference", "Reference", "", "text", true)}
            {field("notes", "Notes", "", "text", true)}
            <Button>Save payment</Button>
          </form>
        </details>
      )}
      {i.state === "voided" ? (
        <p>
          Voided · {i.reason}{" "}
          {bills.some((x) => x.replaces === i.id) ? (
            "Replaced by " + bills.find((x) => x.replaces === i.id)?.number
          ) : (
            <button
              onClick={() => {
                correct(i);
                select(i.customer);
                window.scrollTo(0, 0);
              }}
            >
              Create replacement
            </button>
          )}
        </p>
      ) : i.paid === "0" ? (
        reason("voidInvoice", i.id, "Void invoice")
      ) : (
        <p>Reverse payments before voiding.</p>
      )}
    </article>
  );
  const customers = () => {
    const r = d.customers.find((x) => x.id === detail),
      shown = bills.filter((i) => !detail || i.customer === detail);
    return (
      <>
        {customer()}
        <article>
          <label>
            Customer
            <select
              value={detail}
              onChange={(e) => {
                select(e.target.value);
                correct(undefined);
              }}
            >
              <option value="">All customers</option>
              {d.customers.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                  {x.archived ? " · Archived" : ""}
                </option>
              ))}
            </select>
          </label>
          {r && (
            <>
              <p>
                {r.business} {r.email} {r.phone} {r.notes}
              </p>
              {customer(r)}
              {!r.archived && (
                <button onClick={() => act("archive", { id: r.id })}>
                  Archive customer
                </button>
              )}
            </>
          )}
          <h3>
            Current outstanding ·{" "}
            {money(shown.reduce((s, i) => s + BigInt(i.balance), 0n))}
          </h3>
        </article>
        <details key={replace?.id || detail} open={!!replace}>
          <summary>
            {replace ? "Replace " + replace.number : "+ New invoice"}
          </summary>
          <form onSubmit={submit("invoice", { replaces: replace?.id ?? null })}>
            <label>
              Bill to
              <select required name="customer" defaultValue={detail}>
                {d.customers
                  .filter((x) => !x.archived)
                  .map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
              </select>
            </label>
            {field("number", "Invoice number")}
            {field("day", "Invoice date", now, "date")}
            {field("due", "Due date", now, "date")}
            {field("description", "Service description", replace?.description)}
            {Array.from({ length: lines }, (_, i) => (
              <section key={i} className="line">
                {field("label", "Line item")}
                {field("qty", "Quantity", "1", "number")}
                {field("price", "Unit price")}
              </section>
            ))}
            <button type="button" onClick={() => count(lines + 1)}>
              + Line item
            </button>
            {lines > 1 && (
              <button type="button" onClick={() => count(lines - 1)}>
                Remove last line
              </button>
            )}
            <Button>Save draft</Button>
          </form>
        </details>
        <h2>Invoices · All dates</h2>
        {shown.length ? (
          shown.map(invoice)
        ) : (
          <p>No invoices yet. Save a draft to get started.</p>
        )}
      </>
    );
  };
  const costs = d ? filtered(d.expenses, month, cat, search) : [];
  function expense(r: Row = {}, attachment?: string) {
    return (
      <form
        key={r.id || attachment + (r.total || "")}
        onSubmit={submit(
          r.id ? "editExpense" : "expense",
          r.id ? { id: r.id } : { attachment: attachment || null },
        )}
      >
        {field("description", "Description", r.description)}
        {field("supplier", "Supplier", r.supplier, "text", true)}
        {field("document", "Document number", r.document, "text", true)}
        {field("day", "Expense date", r.day || now, "date")}
        {field("category", "Category", r.category || "Other", categories)}
        {field("currency", "Currency", r.currency || co.currency)}
        {field("amount", "Amount", r.id ? money(r.amount) : r.total)}
        {field("notes", "Notes", r.notes, "text", true)}
        {attachment && (
          <>
            <label>
              <input type="checkbox" required name="confirm" /> I checked the
              source, currency and total
            </label>
            <label>
              <input type="checkbox" name="override" /> I checked possible
              duplicates and this is separate
            </label>
          </>
        )}
        <Button>{r.id ? "Update expense" : "Save expense"}</Button>
      </form>
    );
  }
  function expenses() {
    const job = d.scans.find((s) => s.id === source?.id),
      draft = job?.draft || {},
      matches = job
        ? duplicates(d, job.id, {
            ...draft,
            amount: minor.safeParse(draft.total).data,
          })
        : [];
    return (
      <>
        <details>
          <summary>+ New expense</summary>
          {expense()}
        </details>
        <article>
          <h2>Attach a receipt or bill</h2>
          <p>
            JPEG, PNG or PDF · 3 MB · Up to 5 pages. Upload privately, then
            enter manually or scan. Scanning sends this file to OpenAI.
          </p>
          <form onSubmit={submit("upload")}>
            <label>
              Document
              <input
                type="file"
                name="file"
                required
                accept="image/jpeg,image/png,application/pdf"
              />
            </label>
            <Button>Upload privately</Button>
          </form>
          {d.scans
            .filter((s) => !d.expenses.some((e) => e.attachment === s.id))
            .map((s) => (
              <button key={s.id} onClick={() => act("view", { id: s.id })}>
                Review {s.created_at.slice(0, 16)}
              </button>
            ))}
        </article>
        {source && (
          <article key={source.id}>
            <button onClick={() => preview(undefined)}>Close document</button>
            <button onClick={() => act("view", { id: source.id })}>
              Refresh link
            </button>
            <div className="split">
              <div>
                <a target="_blank" rel="noreferrer" href={source.url}>
                  Open original document
                </a>
                <iframe title="Receipt source" sandbox="" src={source.url} />
              </div>
              <section>
                {job && !d.expenses.some((e) => e.attachment === job.id) && (
                  <>
                    {!job.draft && (
                      <Button onClick={() => act("scan", { id: job.id })}>
                        {job.error ? "Retry scan" : "Scan with OpenAI"}
                      </Button>
                    )}
                    <p role="alert">
                      {job.error} {draft.warnings?.join(" · ")}{" "}
                      {draft.missing?.length
                        ? "Missing: " + draft.missing.join(", ")
                        : ""}
                    </p>
                    {job.draft && (
                      <p>
                        Subtotal {draft.subtotal || "—"} · Tax{" "}
                        {draft.tax || "—"} · Check the printed total.
                      </p>
                    )}
                    {matches.map((e) => (
                      <p role="alert" key={e.id}>
                        Possible duplicate · {e.supplier} {e.document}{" "}
                        {e.description} {e.day} {money(e.amount)}
                      </p>
                    ))}
                    {expense(draft, job.id)}
                  </>
                )}
              </section>
            </div>
          </article>
        )}
        <article>
          <div className="row">
            <label>
              Search
              <input
                value={search}
                onChange={(e) => {
                  find(e.target.value);
                  skip(0);
                }}
              />
            </label>
            <label>
              Category filter
              <select
                value={cat}
                onChange={(e) => {
                  category(e.target.value);
                  skip(0);
                }}
              >
                <option value="">All categories</option>
                {categories.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            {download("expenses")}
          </div>
          {costs.slice(offset, offset + 10).map((e) => (
            <section key={e.id}>
              <div className="row">
                <h3>
                  {e.description} · {e.category}
                </h3>
                <b>
                  {money(e.amount)} · {e.reason ? "Voided" : "Active"}
                </b>
              </div>
              <p>
                {e.day} · {e.supplier} {e.document} {e.notes} {e.reason}
              </p>
              {e.attachment && (
                <button onClick={() => act("view", { id: e.attachment })}>
                  View receipt
                </button>
              )}
              {!e.reason && (
                <>
                  <details>
                    <summary>Edit expense</summary>
                    {expense(e)}
                  </details>
                  {reason("voidExpense", e.id, "Void expense")}
                </>
              )}
            </section>
          ))}
          {!costs.length && <p>No expenses match these filters.</p>}
          <button disabled={!offset} onClick={() => skip(offset - 10)}>
            Previous
          </button>
          {offset / 10 + 1}
          <button
            disabled={offset + 10 >= costs.length}
            onClick={() => skip(offset + 10)}
          >
            Next
          </button>
        </article>
      </>
    );
  }
  return (
    <div className="shell">
      <aside>
        {brand}
        <label>
          Workspace
          <select
            disabled={busy}
            value={newCo ? "new" : co.id || ""}
            onChange={(e) =>
              e.target.value === "new"
                ? onboard(true)
                : act("switch", { id: e.target.value })
            }
          >
            <option value="" disabled>
              Choose company
            </option>
            {companies.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
            <option value="new">+ Create company</option>
          </select>
        </label>
        <nav>
          {pages.map((p, i) => {
            const Icon = icons[i];
            return (
              state &&
              (![4, 5].includes(i) || owner) && (
                <button
                  key={p}
                  aria-current={page === i ? "page" : undefined}
                  disabled={busy}
                  onClick={() => {
                    go(i);
                    onboard(false);
                    say("");
                  }}
                >
                  <Icon size={18} />
                  {p}
                </button>
              )
            );
          })}
        </nav>
        <footer>
          {session.user.email}
          <br />
          {state && (owner ? "Owner" : "Finance Staff")}
          <button onClick={() => auth!.signOut()}>
            <LogOut size={16} /> Sign out
          </button>
        </footer>
      </aside>
      <main>
        <div role="status">{busy ? "Working…" : notice}</div>
        <fieldset disabled={busy} key={co.id}>
          {token && (
            <Button onClick={() => act("join", { token })}>
              Accept invitation
            </Button>
          )}
          {newCo ? (
            <article>
              <h1>Create company</h1>
              <form onSubmit={submit("create")}>
                {companyFields()}
                <Button>Create workspace</Button>
              </form>
            </article>
          ) : (
            state &&
            month && (
              <>
                <header className="row">
                  <div>
                    <small>
                      {co.name} / {co.currency}
                    </small>
                    <h1>{pages[page]}</h1>
                  </div>
                  {page !== 4 && (
                    <label>
                      Reporting month
                      <input
                        type="month"
                        value={month}
                        min="1900-01"
                        max={now.slice(0, 7)}
                        onChange={(e) => {
                          const m = e.target.value;
                          if (m >= "1900-01" && m <= now.slice(0, 7)) {
                            period(m);
                            skip(0);
                          }
                        }}
                      />
                    </label>
                  )}
                </header>
                {(page === 0 || page === 3) && (
                  <Dashboard
                    data={d}
                    now={now}
                    month={month}
                    currency={co.currency}
                    explain={() => act("explain", { month })}
                    open={(id: string) => {
                      select(id);
                      go(1);
                    }}
                  />
                )}
                {page === 1 && customers()}
                {page === 2 && expenses()}
                {owner && page === 4 && (
                  <article>
                    <form onSubmit={submit("invite")}>
                      {field("email", "Finance Staff email", "", "email")}
                      <Button>Create invitation link</Button>
                    </form>
                    <p>Share privately. No email is sent.</p>
                    {d.invitations.map((x) => (
                      <section key={x.id}>
                        {x.email} · {x.state} · Expires {x.expires}
                        {x.state === "pending" && (
                          <>
                            <input
                              aria-label="Invitation link"
                              readOnly
                              value={location.origin + "/?invite=" + x.id}
                            />
                            <button onClick={() => act("revoke", { id: x.id })}>
                              Revoke
                            </button>
                          </>
                        )}
                      </section>
                    ))}
                    <h2>Members</h2>
                    {d.members.map((x) => (
                      <section key={x.id}>
                        {x.email} · {x.role}
                        {x.role !== "Owner" && (
                          <button onClick={() => act("remove", { id: x.id })}>
                            Remove
                          </button>
                        )}
                      </section>
                    ))}
                  </article>
                )}
                {owner && page === 5 && (
                  <>
                    <article>
                      <form onSubmit={submit("settings")}>
                        {companyFields(co)}
                        {field(
                          "quota",
                          "Monthly AI requests (0–500)",
                          co.quota,
                          "number",
                        )}
                        <Button>Save settings</Button>
                      </form>
                      <p>
                        {d.usage_log.length} AI requests recorded across all
                        months
                      </p>
                    </article>
                    <article>
                      <h2>Exports · {month}</h2>
                      {["invoices", "payments", "monthly"].map((k) => (
                        <section key={k}>{download(k)}</section>
                      ))}
                      <p>Export filtered expenses from Expenses.</p>
                    </article>
                    <article>
                      <h2>Latest 100 changes</h2>
                      {d.audit.map((x) => (
                        <details key={x.id}>
                          <summary>
                            {x.at.slice(0, 16)} · {x.entity} · {x.operation}
                          </summary>
                          <pre>{JSON.stringify(x, null, 2)}</pre>
                        </details>
                      ))}
                    </article>
                  </>
                )}
              </>
            )
          )}
        </fieldset>
      </main>
    </div>
  );
}
