import { supabase } from "../config/db.js";
import { env } from "../config/env.js";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const clean = (value) => String(value ?? "").trim();

export class PatientPortalError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

async function findAuthUserByEmail(email) {
  for (let page = 1; page <= 100; page += 1) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    const user = data.users.find((item) => clean(item.email).toLowerCase() === email);
    if (user) return user;
    if (data.users.length < 1000) return null;
  }
  throw new Error("Authentication user search exceeded the supported page limit.");
}

async function actorOrganization(actorId) {
  const { data, error } = await supabase
    .from("care_profiles")
    .select("organization_id")
    .eq("id", actorId)
    .single();
  if (error || !data?.organization_id) throw error || new PatientPortalError("Administrator profile was not found.", 403);
  return data.organization_id;
}

async function patientForActor(actorId, clientId) {
  const organizationId = await actorOrganization(actorId);
  const { data, error } = await supabase
    .from("care_clients")
    .select("id,organization_id,branch_id,portal_profile_id,client_number,legal_first_name,legal_last_name,preferred_name,phone,email,status,risk_level")
    .eq("id", clientId)
    .eq("organization_id", organizationId)
    .single();
  if (error || !data) throw new PatientPortalError("Patient record was not found in your organization.", 404);
  return data;
}

async function assertAuthUserSafeForPatient(user, client) {
  const [{ data: profile, error: profileError }, { data: linkedClient, error: linkedError }] = await Promise.all([
    supabase.from("care_profiles").select("id,identity_type,organization_id,status").eq("id", user.id).maybeSingle(),
    supabase.from("care_clients").select("id,organization_id").eq("portal_profile_id", user.id).maybeSingle()
  ]);
  if (profileError) throw profileError;
  if (linkedError) throw linkedError;

  if (linkedClient && linkedClient.id !== client.id) {
    throw new PatientPortalError("This email is already linked to a different patient account.", 409);
  }
  if (profile && profile.identity_type !== "client") {
    throw new PatientPortalError("This email already belongs to a non-patient account and cannot be reassigned.", 409);
  }
  if (profile && profile.organization_id !== client.organization_id) {
    throw new PatientPortalError("This email belongs to an account in a different organization.", 409);
  }
  return { profile, linkedClient };
}

async function sendInvite(client) {
  const email = clean(client.email).toLowerCase();
  const { data, error } = await supabase.auth.admin.inviteUserByEmail(email, {
    redirectTo: env.mobileAuthRedirectUrl,
    data: {
      account_type: "client",
      identity_type: "client",
      client_id: client.id,
      first_name: clean(client.legal_first_name),
      last_name: clean(client.legal_last_name),
      preferred_name: clean(client.preferred_name) || null,
      phone: clean(client.phone) || null,
      invite_requires_password: true
    }
  });
  if (error || !data?.user) throw error || new Error("Patient invitation email could not be created.");
  return {
    mode: "invite",
    email_sent: true,
    email,
    auth_user_id: data.user.id,
    message: "Verification and password setup email sent."
  };
}

async function sendRecovery(email) {
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: env.mobileAuthRedirectUrl
  });
  if (error) throw error;
  return {
    mode: "recovery",
    email_sent: true,
    email,
    message: "Password reset email sent."
  };
}

export async function sendPatientPortalEmail(actorId, clientId) {
  const client = await patientForActor(actorId, clientId);
  const email = clean(client.email).toLowerCase();
  if (!EMAIL_PATTERN.test(email)) {
    throw new PatientPortalError("The patient must have a valid email address before portal access can be sent.");
  }

  if (client.portal_profile_id) {
    const { data, error } = await supabase.auth.admin.getUserById(client.portal_profile_id);
    if (error || !data?.user) {
      throw new PatientPortalError("The linked patient authentication account could not be found.", 409);
    }
    if (clean(data.user.email).toLowerCase() !== email) {
      throw new PatientPortalError("The patient record email does not match the linked portal account.", 409);
    }
    await assertAuthUserSafeForPatient(data.user, client);
    return {
      client_id: client.id,
      portal_profile_id: client.portal_profile_id,
      verified: Boolean(data.user.email_confirmed_at),
      ...(await sendRecovery(email))
    };
  }

  const existing = await findAuthUserByEmail(email);
  if (!existing) {
    return {
      client_id: client.id,
      portal_profile_id: null,
      verified: false,
      ...(await sendInvite(client))
    };
  }

  const safety = await assertAuthUserSafeForPatient(existing, client);
  if (existing.email_confirmed_at) {
    return {
      client_id: client.id,
      portal_profile_id: safety.linkedClient?.id === client.id ? existing.id : null,
      verified: true,
      ...(await sendRecovery(email))
    };
  }

  // A normal self-signup can be resent without destroying the user's chosen
  // password. Invited users cannot be resent with auth.resend(type: signup),
  // so an unaccepted invite is safely replaced only while it has no profile
  // and no patient linkage.
  if (!existing.invited_at) {
    const { error } = await supabase.auth.resend({
      type: "signup",
      email,
      options: { emailRedirectTo: env.mobileAuthRedirectUrl }
    });
    if (error) throw error;
    return {
      client_id: client.id,
      portal_profile_id: null,
      verified: false,
      mode: "verification",
      email_sent: true,
      email,
      message: "Verification email resent."
    };
  }

  if (safety.profile || safety.linkedClient) {
    throw new PatientPortalError("The pending authentication account is already linked and cannot be replaced automatically.", 409);
  }
  const { error: deleteError } = await supabase.auth.admin.deleteUser(existing.id);
  if (deleteError) throw deleteError;
  return {
    client_id: client.id,
    portal_profile_id: null,
    verified: false,
    ...(await sendInvite(client)),
    resent: true
  };
}
