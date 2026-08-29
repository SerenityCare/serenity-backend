import { createClient } from "@supabase/supabase-js";
import { env } from "../config/env.js";
import { supabase } from "../config/db.js";

const ADMIN_PERMISSIONS = new Set([
  "dashboard.read",
  "users.manage",
  "clients.read_all",
  "clients.manage",
  "schedules.read_all",
  "schedules.manage",
  "visits.review",
  "clinical.manage",
  "incidents.manage",
  "incidents.read",
  "billing.manage",
  "payroll.manage",
  "documents.manage",
  "reports.read",
  "settings.manage",
  "medications.manage",
  "medications.manage_assigned",
  "tasks.manage",
  "tasks.manage_assigned",
  "messages.oversee",
  "messages.customer_care",
  "tasks.complete",
  "medications.administer",
  "visits.perform"
]);

function bearerToken(req) {
  const value = String(req.headers.authorization || "").trim();
  return value.toLowerCase().startsWith("bearer ") ? value.slice(7).trim() : "";
}

function rolePermissionRows(access = []) {
  return access.flatMap((row) => {
    const role = row.care_roles;
    if (!role) return [];
    const permissions = (role.care_role_permissions || [])
      .map((item) => item.permission_code)
      .filter(Boolean);
    return [{
      id: role.id,
      code: role.code,
      name: role.name,
      active: role.active !== false,
      permissions
    }];
  });
}

function isAdministrativeAccess(roles, permissions) {
  const roleCodes = new Set(roles.map((role) => String(role.code || "").toLowerCase()));
  if (roleCodes.has("owner") || roleCodes.has("administrator") || roleCodes.has("system_admin")) {
    return true;
  }
  return [...permissions].some((permission) => ADMIN_PERMISSIONS.has(permission));
}

export async function resolveCareAdminAccess(userId) {
  const [{ data: profile, error: profileError }, { data: access, error: accessError }] = await Promise.all([
    supabase
      .from("care_profiles")
      .select("id,organization_id,branch_id,employee_number,first_name,last_name,preferred_name,status,identity_type,job_title")
      .eq("id", userId)
      .maybeSingle(),
    supabase
      .from("care_user_roles")
      .select("care_roles(id,code,name,active,care_role_permissions(permission_code))")
      .eq("profile_id", userId)
  ]);

  if (profileError) throw profileError;
  if (accessError) throw accessError;
  if (!profile || profile.status === "terminated" || profile.status === "suspended" || profile.identity_type !== "staff") {
    return null;
  }

  const roles = rolePermissionRows(access).filter((role) => role.active);
  const permissions = new Set(roles.flatMap((role) => role.permissions));
  if (!isAdministrativeAccess(roles, permissions)) {
    return null;
  }

  return { profile, roles, permissions };
}

export function hasAnyPermission(careAdmin, permissionCodes = []) {
  if (!careAdmin) return false;
  const roleCodes = new Set((careAdmin.roles || []).map((role) => String(role.code || "").toLowerCase()));
  if (roleCodes.has("owner") || roleCodes.has("system_admin")) return true;
  return permissionCodes.some((code) => careAdmin.permissions?.has(code));
}

export async function requireAdminSession(req, res, next) {
  try {
    const token = bearerToken(req);
    if (!token) {
      return res.status(401).json({ success: false, error: "Authentication required." });
    }

    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data?.user) {
      return res.status(401).json({ success: false, error: "Your session is invalid or expired." });
    }

    const access = await resolveCareAdminAccess(data.user.id);
    if (!access) {
      return res.status(403).json({ success: false, error: "This account does not have Serenity Admin access." });
    }

    const userClient = createClient(env.supabaseUrl, env.supabaseAnonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false }
    });

    req.careAdmin = {
      user: data.user,
      client: userClient,
      profile: access.profile,
      roles: access.roles,
      permissions: access.permissions,
      token
    };
    next();
  } catch (error) {
    next(error);
  }
}

export function requirePermissions(permissionCodes, message = "You do not have permission to perform this action.") {
  const codes = Array.isArray(permissionCodes) ? permissionCodes : [permissionCodes];
  return function permissionMiddleware(req, res, next) {
    if (!hasAnyPermission(req.careAdmin, codes)) {
      return res.status(403).json({ success: false, error: message });
    }
    next();
  };
}

export function requireUserManagement(req, res, next) {
  return requirePermissions(
    ["users.manage"],
    "You do not have permission to manage accounts."
  )(req, res, next);
}

export function requirePatientPortalManagement(req, res, next) {
  return requirePermissions(
    ["clients.manage", "users.manage"],
    "You do not have permission to manage patient portal access."
  )(req, res, next);
}
