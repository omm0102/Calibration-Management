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
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });

  if (input?.action === "delete") {
    if (typeof input.userId !== "string") return reply("INVALID_ACCOUNT", 400);
    const { data: memberships, error } = await admin.from("calibration_members")
      .select("workspace_id, role, account").eq("user_id", input.userId);
    if (error) return reply("ACCOUNT_DELETE_FAILED", 500);
    const member = memberships.find((item) => item.workspace_id === workspace);
    if (!member) return reply("USER_NOT_FOUND", 404);
    if (member.role === "admin" || memberships.length !== 1 || !member.account) {
      return reply("ACCOUNT_DELETE_PROTECTED", 403);
    }
    const { data: target, error: targetError } = await admin.auth.admin.getUserById(input.userId);
    if (targetError || target.user?.email !== `${member.account}@accounts.calibration.invalid`) {
      return reply("ACCOUNT_DELETE_PROTECTED", 403);
    }
    const { error: deleteError } = await admin.auth.admin.deleteUser(input.userId);
    return deleteError ? reply("ACCOUNT_DELETE_FAILED", 500) : Response.json({ ok: true }, { headers });
  }

  if (input?.action === "credentials") {
    if (typeof input.userId !== "string") return reply("INVALID_ACCOUNT", 400);
    const account = typeof input.account === "string" ? input.account.trim().toLowerCase() : "";
    const password = input.password;
    if (input.account !== undefined && !/^[a-z0-9][a-z0-9_-]{0,39}$/.test(account)) {
      return reply("INVALID_LOGIN_ACCOUNT", 400);
    }
    if (password !== undefined && (typeof password !== "string" || password.length < 6 ||
        new TextEncoder().encode(password).length > 72)) {
      return reply("INVALID_PASSWORD", 400);
    }
    if (!account && password === undefined) return reply("INVALID_ACTION", 400);
    const { data: memberships, error } = await admin.from("calibration_members")
      .select("workspace_id").eq("user_id", input.userId);
    if (error) return reply("CREDENTIAL_UPDATE_FAILED", 500);
    if (!memberships.some((member) => member.workspace_id === workspace)) return reply("USER_NOT_FOUND", 404);
    if (memberships.length !== 1) return reply("ACCOUNT_UPDATE_PROTECTED", 403);
    const result = await admin.auth.admin.updateUserById(input.userId, {
      ...(account ? { email: `${account}@accounts.calibration.invalid`, email_confirm: true } : {}),
      ...(password !== undefined ? { password } : {}),
    });
    if (result.error) {
      return ["email_exists", "user_already_exists"].includes(result.error.code || "")
        ? reply("ACCOUNT_EXISTS", 409)
        : reply("CREDENTIAL_UPDATE_FAILED", 400);
    }
    return Response.json({ ok: true }, { headers });
  }

  if (typeof input?.password !== "string" || input.password.length < 6 ||
      new TextEncoder().encode(input.password).length > 72) {
    return reply("INVALID_PASSWORD", 400);
  }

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
