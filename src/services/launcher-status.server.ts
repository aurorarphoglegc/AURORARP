import crypto from "node:crypto";
import { createClient } from "@supabase/supabase-js";

export type LauncherStatus =
  "APPROVED" | "INTERVIEW_PENDING" | "PENDING" | "REJECTED" | "NOT_FOUND" | "BANNED";

const DISCORD_ID_RE = /^\d{17,20}$/;

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

function isAuthorized(request: Request): boolean {
  const expected = process.env["LAUNCHER_API_KEY"] ?? "";
  const auth = request.headers.get("authorization") ?? "";
  if (!expected || !auth.startsWith("Bearer ")) return false;

  const providedBuf = Buffer.from(auth.slice(7));
  const expectedBuf = Buffer.from(expected);
  if (providedBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}

function getSupabaseAdmin() {
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_SECRET_KEY"] ?? process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!url || !key) throw new Error("Missing Supabase server credentials");

  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

export async function launcherStatus(request: Request): Promise<Response> {
  if (request.method !== "GET") {
    return jsonResponse({ error: "method_not_allowed" }, 405);
  }

  if (!isAuthorized(request)) {
    return jsonResponse({ error: "unauthorized" }, 401);
  }

  const url = new URL(request.url);
  const discordId = (url.searchParams.get("discord_id") ?? "").trim();
  if (!DISCORD_ID_RE.test(discordId)) {
    return jsonResponse({ error: "invalid_discord_id" }, 400);
  }

  try {
    const supabase = getSupabaseAdmin();

    const { data: profile, error: profileErr } = await supabase
      .from("profiles")
      .select("id")
      .eq("discord_id", discordId)
      .maybeSingle();

    if (profileErr) throw profileErr;
    if (!profile) return jsonResponse({ status: "NOT_FOUND" satisfies LauncherStatus });

    const { data: activeBan, error: banErr } = await supabase
      .from("site_bans")
      .select("id")
      .eq("profile_id", profile.id)
      .is("revoked_at", null)
      .limit(1)
      .maybeSingle();

    if (banErr) throw banErr;
    if (activeBan) return jsonResponse({ status: "BANNED" satisfies LauncherStatus });

    const { data: grants, error: grantErr } = await supabase
      .from("role_grants")
      .select("role")
      .eq("profile_id", profile.id);

    if (grantErr) throw grantErr;

    const roles = new Set((grants ?? []).map((g) => String(g.role).toLowerCase()));
    if (roles.has("staff") || roles.has("professor")) {
      // Pendência da especificação: se Professor exigir personagem ativo em
      // teacher_characters, validar aqui antes de retornar APPROVED.
      return jsonResponse({ status: "APPROVED" satisfies LauncherStatus });
    }

    const { data: app, error: appErr } = await supabase
      .from("applications")
      .select("status")
      .eq("profile_id", profile.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (appErr) throw appErr;
    if (!app) return jsonResponse({ status: "PENDING" satisfies LauncherStatus });

    const status: LauncherStatus = (() => {
      switch (String(app.status).toLowerCase()) {
        case "admitted":
          return "APPROVED";
        case "approved":
        case "interview":
          return "INTERVIEW_PENDING";
        case "rejected":
          return "REJECTED";
        case "pending":
        default:
          return "PENDING";
      }
    })();

    return jsonResponse({ status });
  } catch (error) {
    console.error("[launcher-status]", error);
    return jsonResponse({ error: "internal_error" }, 500);
  }
}
