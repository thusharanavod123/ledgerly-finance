import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { readFileSync } from "node:fs";
import http from "node:http";
const db = new PGlite();
await db.exec(`create role authenticated;create schema auth;create schema storage;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql as $$select current_setting('request.jwt.claim.sub')::uuid$$;
create table storage.buckets(id text,name text,public boolean);
create table storage.objects(bucket_id text,name text);`);
await db.exec(
  readFileSync("supabase/migrations/202612290001_ledger.sql", "utf8"),
);
const socket = new PGLiteSocketServer({
  db,
  port: 55377,
  host: "127.0.0.1",
  maxConnections: 10,
});
await socket.start();
const users = new Map(),
  files = new Map();
http
  .createServer(async (req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "http://127.0.0.1:3123");
    res.setHeader("Access-Control-Allow-Headers", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
    res.setHeader("Content-Type", "application/json");
    if (req.method === "OPTIONS") return res.end();
    const parts = [];
    for await (const p of req) parts.push(p);
    const body = Buffer.concat(parts),
      path = req.url;
    const send = (x) => res.end(JSON.stringify(x));
    if (path === "/auth/v1/signup") {
      const id = crypto.randomUUID(),
        user = {
          id,
          email: JSON.parse(body).email,
          email_confirmed_at: new Date().toISOString(),
          app_metadata: {},
          user_metadata: {},
          aud: "authenticated",
        };
      users.set(id, user);
      await db.query("insert into auth.users values ($1)", [id]);
      if (process.env.LOCAL_DEMO === "1" && user.email === "demo@example.test") {
        await db.exec(readFileSync("supabase/seed.sql","utf8").replace("where email='demo@example.test'", "where id='"+id+"'"));
      }
      return send({
        user,
        access_token: id,
        token_type: "bearer",
        refresh_token: id,
        expires_in: 3600,
      });
    }
    if (path === "/auth/v1/user")
      return send(users.get(req.headers.authorization?.slice(7)) || {});
    if (path.includes("/object/sign/"))
      return send({ signedURL: "/object/sign/example" });
    if (path.includes("/object/")) {
      const k = path.split("receipts/").pop();
      if (req.method === "POST") {
        files.set(k, body);
        return send({ Key: k });
      }
      res.setHeader("Content-Type", "image/png");
      return res.end(files.get(k));
    }
    send({});
  })
  .listen(55378, "127.0.0.1");
