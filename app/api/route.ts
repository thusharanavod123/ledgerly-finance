import { createClient } from "@supabase/supabase-js";
import { execute, Problem } from "../../lib/server";
import { z } from "zod";
export async function POST(r: Request) {
  try {
    const token = r.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
    if (!token) throw new Problem("Please sign in");
    const {
      data: { user },
    } = await createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    ).auth.getUser(token);
    if (!user?.email || !user.email_confirmed_at)
      throw new Problem("Verify your email and sign in");
    if (Number(r.headers.get("content-length")) > 3200000)
      throw new Problem("Request too large");
    const form = await r.formData();
    const b = JSON.parse(String(form.get("body")));
    return Response.json(
      await execute(
        { id: user.id, email: user.email },
        b,
        form.get("file") as File,
      ),
    );
  } catch (e: any) {
    const error =
      e instanceof Problem
        ? e.message
        : e instanceof z.ZodError
          ? e.issues.map((i) => i.path.join(".") + " " + i.message).join(", ")
          : e.code === "P0001"
            ? e.message
            : e.code === "23505"
              ? "Already recorded. Check unique numbers."
              : "Unable to complete request. Check fields and server configuration.";
    return Response.json({ error }, { status: 400 });
  }
}
