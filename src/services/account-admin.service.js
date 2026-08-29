import { supabase } from "../config/db.js";
import { env } from "../config/env.js";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PROFILE_STATUSES = new Set(["invited", "active", "inactive", "suspended", "terminated"]);
const IDENTITY_TYPES = new Set(["staff"]);

export class AccountValidationError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}
const clean = (value) => String(value ?? "").trim();

function normalize(input = {}) {
  const payload = {
    email: clean(input.email).toLowerCase(), first_name: clean(input.first_name), last_name: clean(input.last_name),
    preferred_name: clean(input.preferred_name) || null, phone: clean(input.phone) || null,
    identity_type: clean(input.identity_type).toLowerCase(), status: clean(input.status || "invited").toLowerCase(),
    employee_number: clean(input.employee_number) || null, job_title: clean(input.job_title) || null,
    department_id: clean(input.department_id) || null, supervisor_id: clean(input.supervisor_id) || null,
    employment_start_date: clean(input.employment_start_date) || null,
    employment_end_date: clean(input.employment_end_date) || null,
    employment_type: clean(input.employment_type) || null,
    role_ids: Array.isArray(input.role_ids) ? [...new Set(input.role_ids.map(clean).filter(Boolean))] : []
  };
  if (!EMAIL_PATTERN.test(payload.email)) throw new AccountValidationError("Enter a valid email address.");
  if (!payload.first_name || !payload.last_name) throw new AccountValidationError("First and last name are required.");
  if (!IDENTITY_TYPES.has(payload.identity_type)) throw new AccountValidationError("Select a valid account type.");
  if (!PROFILE_STATUSES.has(payload.status)) throw new AccountValidationError("Select a valid account status.");
  if (!payload.role_ids.length) throw new AccountValidationError("Select at least one role.");
  return payload;
}

async function findByEmail(email) {
  for (let page = 1; page <= 100; page += 1) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    const found = data.users.find((user) => clean(user.email).toLowerCase() === email);
    if (found) return found;
    if (data.users.length < 1000) return null;
  }
  throw new Error("Authentication user search exceeded the supported page limit.");
}

async function saveDatabase(userClient, profileId, p) {
  const { error } = await userClient.rpc("care_admin_save_account", {
    p_profile_id: profileId, p_first_name: p.first_name, p_last_name: p.last_name,
    p_preferred_name: p.preferred_name, p_phone: p.phone, p_identity_type: p.identity_type,
    p_status: p.status, p_employee_number: p.employee_number, p_job_title: p.job_title,
    p_department_id: p.department_id, p_supervisor_id: p.supervisor_id,
    p_employment_start_date: p.employment_start_date, p_employment_end_date: p.employment_end_date,
    p_employment_type: p.employment_type, p_role_ids: p.role_ids, p_email: p.email
  });
  if (error) throw error;
}

export async function accountDetails(profileId) {
  const [{ data: authData, error: authError }, { data: profile, error: profileError }] = await Promise.all([
    supabase.auth.admin.getUserById(profileId),
    supabase.from("care_profiles").select("*,care_user_roles!care_user_roles_profile_id_fkey(role_id,care_roles(code,name)),care_caregivers(active,employment_type)").eq("id", profileId).single()
  ]);
  if (authError || profileError) throw authError || profileError;
  return { ...profile, email: authData.user.email, email_verified: Boolean(authData.user.email_confirmed_at) };
}

export async function accountsDirectory(actorId, query = {}) {
  const { data: actor, error: actorError } = await supabase
    .from("care_profiles").select("organization_id").eq("id", actorId).single();
  if (actorError) throw actorError;
  let request = supabase
    .from("care_profiles")
    .select("id,first_name,last_name,preferred_name,identity_type,status,employee_number,job_title,department_id,care_departments(name),care_user_roles!care_user_roles_profile_id_fkey(care_roles(name))")
    .eq("organization_id", actor.organization_id)
    .eq("identity_type", "staff")
    .order("last_name").order("first_name").limit(500);
  if (clean(query.department)) request = request.eq("department_id", clean(query.department));
  if (String(query.include_inactive) !== "true") request = request.in("status", ["invited", "active"]);
  const { data, error } = await request;
  if (error) throw error;
  const needle = clean(query.search).toLowerCase();
  return (data || []).map((row) => ({
    ...row,
    profile_id: row.id,
    profile_status: row.status,
    department_name: row.care_departments?.name || null,
    role_names: (row.care_user_roles || []).map((item) => item.care_roles?.name).filter(Boolean)
  })).filter((row) => !needle || [row.first_name, row.last_name, row.preferred_name, row.employee_number, row.job_title, row.department_name, row.identity_type]
    .some((value) => clean(value).toLowerCase().includes(needle)));
}

export async function createAccount(userClient, input) {
  const p = normalize(input);
  if (await findByEmail(p.email)) throw new AccountValidationError("An account with this email already exists. Open it from the directory to edit it.", 409);
  const { data, error } = await supabase.auth.admin.inviteUserByEmail(p.email, {
    redirectTo: env.mobileAuthRedirectUrl,
    data: {
      account_type: p.identity_type, identity_type: p.identity_type,
      first_name: p.first_name, last_name: p.last_name,
      preferred_name: p.preferred_name, phone: p.phone,
      invite_requires_password: true
    }
  });
  if (error || !data?.user) throw error || new Error("Authentication account was not created.");
  try { await saveDatabase(userClient, data.user.id, p); }
  catch (error) { await supabase.auth.admin.deleteUser(data.user.id).catch(() => null); throw error; }
  return accountDetails(data.user.id);
}

export async function updateAccount(userClient, profileId, input) {
  const p = normalize(input);
  const { data: current, error: currentError } = await supabase.auth.admin.getUserById(profileId);
  if (currentError || !current?.user) throw new AccountValidationError("Account was not found.", 404);
  if (clean(current.user.email).toLowerCase() !== p.email) throw new AccountValidationError("Use the verified email-change workflow to change an account email.");
  await saveDatabase(userClient, profileId, p);
  const { error } = await supabase.auth.admin.updateUserById(profileId, { user_metadata: {
    ...current.user.user_metadata, account_type: p.identity_type, first_name: p.first_name,
    last_name: p.last_name, preferred_name: p.preferred_name, phone: p.phone
  }});
  if (error) throw error;
  return accountDetails(profileId);
}
