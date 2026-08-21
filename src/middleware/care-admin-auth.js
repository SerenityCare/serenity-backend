import { createClient } from "@supabase/supabase-js";
import { env } from "../config/env.js";
import { supabase } from "../config/db.js";

function bearerToken(req) {
  const value = String(req.headers.authorization || "").trim();
  return value.toLowerCase().startsWith("bearer ") ? value.slice(7).trim() : "";
}

async function requireAnyPermission(req, res, next, permissionCodes, message) {
  try {
    const token = bearerToken(req);
    if (!token) {
      return res.status(401).json({ success: false, error: "Authentication required." });
    }

    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data?.user) {
      return res.status(401).json({ success: false, error: "Your session is invalid or expired." });
    }

    const { data: access, error: accessError } = await supabase
      .from("care_user_roles")
      .select("care_roles!inner(care_role_permissions!inner(permission_code))")
      .eq("profile_id", data.user.id);
    if (accessError) throw accessError;
    const granted = new Set(
      (access || []).flatMap((row) =>
        (row.care_roles?.care_role_permissions || [])
          .map((item) => item.permission_code)
          .filter(Boolean)
      )
    );
    if (!permissionCodes.some((code) => granted.has(code))) {
      return res.status(403).json({ success: false, error: message });
    }

    const userClient = createClient(env.supabaseUrl, env.supabaseAnonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false }
    });
    req.careAdmin = { user: data.user, client: userClient };
    next();
  } catch (error) {
    next(error);
  }
}

export async function requireUserManagement(req, res, next) {
  return requireAnyPermission(
    req,
    res,
    next,
    ["users.manage"],
    "You do not have permission to manage accounts."
  );
}

export async function requirePatientPortalManagement(req, res, next) {
  return requireAnyPermission(
    req,
    res,
    next,
    ["clients.manage", "users.manage"],
    "You do not have permission to manage patient portal access."
  );
}
