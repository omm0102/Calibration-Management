import { createClient } from "npm:@supabase/supabase-js@2.95.3";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function reply(error: string, status: number) {
  return Response.json({ message: error }, { status, headers });
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { headers });
  if (request.method !== "POST") return reply("METHOD_NOT_ALLOWED", 405);
  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return reply("LOGIN_REQUIRED", 401);

  const url = Deno.env.get("SUPABASE_URL")!;
  const caller = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false },
  });
  const { data: workspace, error: accessError } = await caller.rpc(
    "calibration_admin_workspace", { p_slug: "calibration-management" },
  );
  if (accessError || !workspace) return reply("WRITE_ACCESS_DENIED", 403);

  const input = await request.json().catch(() => null);
  if (typeof input?.password !== "string" || input.password.length < 6 ||
      new TextEncoder().encode(input.password).length > 72) {
    return reply("INVALID_PASSWORD", 400);
  }
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });

  if (input.action === "reset") {
    if (typeof input.userId !== "string") return reply("INVALID_ACCOUNT", 400);
    const { data: member, error } = await admin.from("calibration_members")
      .select("user_id").eq("workspace_id", workspace).eq("user_id", input.userId).maybeSingle();
    if (error || !member) return reply("USER_NOT_FOUND", 404);
    const result = await admin.auth.admin.updateUserById(member.user_id, { password: input.password });
    return result.error ? reply("PASSWORD_RESET_FAILED", 400) : Response.json({ ok: true }, { headers });
  }
  if (input.action !== "create") return reply("INVALID_ACTION", 400);
  const account = typeof input.account === "string" ? input.account.trim().toLowerCase() : "";
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (!/^[a-z0-9][a-z0-9_-]{0,39}$/.test(account) || !name || name.length > 80) {
    return reply("INVALID_ACCOUNT", 400);
  }
  const email = `${account}@accounts.calibration.invalid`;
  const created = await admin.auth.admin.createUser({ email, password: input.password, email_confirm: true });
  if (created.error || !created.data.user) {
    return created.error?.code === "email_exists" || created.error?.code === "user_already_exists"
      ? reply("ACCOUNT_EXISTS", 409)
      : reply("ACCOUNT_CREATE_FAILED", 400);
  }
  const userId = created.data.user.id;
  const { error: insertError } = await admin.from("calibration_members").insert({
    workspace_id: workspace, user_id: userId, role: "viewer", account, display_name: name,
  });
  if (insertError) {
    await admin.auth.admin.deleteUser(userId);
    return insertError.code === "23505" ? reply("ACCOUNT_EXISTS", 409) : reply("ACCOUNT_CREATE_FAILED", 500);
  }
  return Response.json({ ok: true }, { status: 201, headers });
});
