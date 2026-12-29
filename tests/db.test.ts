import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { test, expect } from "vitest";
test("Postgres RLS, receipt access, payment limits and trusted history", async () => {
  const db = new PGlite();
  const [u, v, c, d, i, p, k, h] = Array.from({ length: 8 }, () =>
    crypto.randomUUID(),
  );
  await db.exec(`create role authenticated;create schema auth;create schema storage;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql as $$select current_setting('request.jwt.claim.sub')::uuid$$;
create table storage.buckets(id text,name text,public boolean);
create table storage.objects(bucket_id text,name text);
alter table storage.objects enable row level security;
grant usage on schema storage,auth to authenticated;
grant select on storage.objects to authenticated;`);
  await db.exec(
    readFileSync("supabase/migrations/202612290001_ledger.sql", "utf8"),
  );
  await db.exec(`set search_path=ledger,public;set request.jwt.claim.sub='${u}';
insert into auth.users values('${u}'),('${v}');
insert into profiles(id,email) values('${u}','a'),('${v}','b');
insert into companies(id,name,currency,zone) values('${c}','A','LKR','UTC'),('${d}','B','USD','UTC');
insert into memberships(company,id,role) values('${c}','${u}','Owner'),('${d}','${v}','Owner');
insert into customers(company,id,name) values('${c}','${k}','X');
insert into invoices(company,id,customer,number,day,due,description,total,state) values('${c}','${i}','${k}','01',current_date,current_date,'Work',100,'finalized');
insert into attachments(company,id,hash,mime) values('${c}','${h}','hash','image/png');
insert into storage.objects values('receipts','${c}/${h}');`);
  const pay = (id: string) =>
    db.exec(
      `insert into payments(company,id,invoice,amount,day,method) values('${c}','${id}','${i}',60,current_date,'cash')`,
    );
  expect(
    (await Promise.allSettled([pay(p), pay(crypto.randomUUID())])).map(
      (x) => x.status,
    ),
  ).toEqual(["fulfilled", "rejected"]);
  await expect(pay(p)).rejects.toThrow();
  const voided = `update invoices set state='voided',reason='error'`;
  await expect(db.exec(voided)).rejects.toThrow(/Reverse/);
  await db.exec(
    `insert into reversals(company,id,reason) values('${c}','${p}','error');` +
      voided,
  );
  await expect(
    db.exec(`delete from memberships where id='${u}'`),
  ).rejects.toThrow();
  const visible = async (n: number) => {
    for (const t of ["invoices", "storage.objects", "payments"])
      expect((await db.query("select * from " + t)).rows).toHaveLength(n);
  };
  await db.exec("set role authenticated");
  await visible(1);
  await db.exec(`set request.jwt.claim.sub='${v}'`);
  await visible(0);
  await expect(db.exec("delete from invoices")).rejects.toThrow();
  await db.exec(
    `reset role;insert into memberships(company,id,role) values('${c}','${v}','Finance Staff');set role authenticated`,
  );
  await visible(1);
  expect(
    (await db.query(`select * from audit where company='${c}'`)).rows,
  ).toHaveLength(0);
  await db.exec(
    `reset role;delete from memberships where company='${c}' and id='${v}';set role authenticated`,
  );
  await visible(0);
  await db.close();
}, 60000);
