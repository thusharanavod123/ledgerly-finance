import { test, expect } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { execute } from "../lib/server";
import sharp from "sharp";
import postgres from "postgres";

// Run only against a dedicated local Supabase stack. No email or AI calls.
test.skipIf(process.env.RUN_LOCAL_SUPABASE !== "1")(
  "two Supabase identities and private objects",
  async () => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    for (const value of [url, process.env.DATABASE_URL!])
      expect(["127.0.0.1", "localhost"]).toContain(new URL(value).hostname);
    const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
      auth: { persistSession: false },
    });
    async function login() {
      const email = crypto.randomUUID() + "@example.test",
        password = crypto.randomUUID();
      const { error } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      });
      if (error) throw error;
      const client = createClient(
        url,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        { auth: { persistSession: false } },
      );
      const { data } = await client.auth.signInWithPassword({
        email,
        password,
      });
      const identity = { id: data.user!.id, email };
      const co = await execute(identity, {
        action: "create",
        name: "DEMO live test",
        currency: "LKR",
        zone: "Asia/Colombo",
      });
      return { client, identity, company: co.id };
    }
    const a = await login(),
      b = await login();
    const id = crypto.randomUUID();
    const file = new File(
      [
        new Uint8Array(
          await sharp({
            create: { width: 2, height: 2, channels: 3, background: "white" },
          })
            .png()
            .toBuffer(),
        ),
      ],
      "example.png",
    );
    await execute(
      a.identity,
      { action: "upload", company: a.company, id },
      file,
    );
    const download = (x: typeof a) =>
      x.client.storage.from("receipts").download(a.company + "/" + id);
    expect((await download(a)).data).toBeTruthy();
    expect((await download(b)).error).toBeTruthy();
    await expect(
      execute(b.identity, { action: "load", company: a.company }),
    ).rejects.toThrow("Access denied");
    const { id: token } = await execute(a.identity, {
      action: "invite",
      company: a.company,
      email: b.identity.email,
    });
    const sql = postgres(process.env.DATABASE_URL!, { prepare: false });
    try {
      // Administrative fixtures also need the audit actor in the transaction.
      await sql.begin(async (q) => {
        await q`select set_config('request.jwt.claim.sub',${a.identity.id},true)`;
        await q`update ledger.invitations set expires=now()-interval '1 minute' where id=${token}`;
      });
    } finally {
      await sql.end();
    }
    await expect(
      execute(b.identity, { action: "join", token }),
    ).rejects.toThrow(/expired/);
    const fresh = await execute(a.identity, {
      action: "invite",
      company: a.company,
      email: b.identity.email,
    });
    await execute(b.identity, { action: "join", token: fresh.id });
    const run = (body: Record<string, unknown>) =>
      execute(a.identity, { ...body, company: a.company });
    const { data, now } = await run({ action: "load" });
    const invoice = crypto.randomUUID();
    await run({
      action: "invoice",
      id: invoice,
      day: now,
      due: now,
      number: "TEST",
      customer: data.customers[0].id,
      description: "Demo work",
      lines: [{ label: "Test", qty: 1, price: "10" }],
      replaces: null,
    });
    await run({ action: "finalize", id: invoice, confirm: true });
    const pay = (id: string) =>
      run({
        action: "pay",
        id,
        invoice,
        amount: "6",
        day: now,
        method: "Cash",
        notes: "",
        reference: "",
      });
    const ids = [crypto.randomUUID(), crypto.randomUUID()];
    const race = await Promise.allSettled(ids.map(pay));
    expect(race.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    await pay(ids[race.findIndex((r) => r.status === "fulfilled")]);
    expect((await run({ action: "load" })).data.payments).toHaveLength(1);
    expect((await download(b)).data).toBeTruthy();
    await execute(a.identity, {
      action: "remove",
      company: a.company,
      id: b.identity.id,
    });
    expect((await download(b)).error).toBeTruthy();
  },
  60000,
);
