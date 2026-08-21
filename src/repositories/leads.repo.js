import {
  insertRows,
  selectRows,
  supabase
} from "../config/db.js";

export async function createCallbackRequest({
  sessionId = null,
  careClientId = null,
  fullName = null,
  phone = null,
  email = null,
  preferredContactMethod = null,
  preferredContactTime = null,
  serviceInterest = null,
  serviceId = null,
  county = null,
  message = null,
  authenticatedUserId = null,
  slug
}) {
  const ownership = {};
  if (authenticatedUserId) {
    const { data: profile, error: profileError } = await supabase
      .from("care_profiles")
      .select("id,organization_id,branch_id")
      .eq("id", authenticatedUserId)
      .single();
    if (profileError || !profile) {
      throw new Error("The signed-in profile could not be resolved");
    }
    const { data: clients, error: clientError } = await supabase
      .from("care_clients")
      .select("id")
      .eq("portal_profile_id", authenticatedUserId)
      .limit(2);
    if (clientError) throw new Error(clientError.message);
    ownership.organization_id = profile.organization_id;
    ownership.branch_id = profile.branch_id;
    ownership.created_by = profile.id;
    if (careClientId) {
      const { data: selectedClient, error: selectedClientError } = await supabase
        .from("care_clients")
        .select("id,organization_id,portal_profile_id")
        .eq("id", careClientId)
        .maybeSingle();
      if (selectedClientError) throw new Error(selectedClientError.message);
      if (!selectedClient || selectedClient.organization_id !== profile.organization_id) {
        throw new Error("The selected patient is outside your organization");
      }
      if (
        (clients || []).length > 0 &&
        !clients.some((client) => client.id === selectedClient.id)
      ) {
        throw new Error("Patient accounts can only create callbacks for their own patient record");
      }
      ownership.care_client_id = selectedClient.id;
    } else if ((clients || []).length === 1) {
      ownership.care_client_id = clients[0].id;
    }
  }

  const { data: rpcData, error: rpcError } = await supabase.rpc(
    "care_create_callback_request_v2",
    {
      p_full_name: fullName,
      p_phone: phone,
      p_email: email,
      p_service_interest: serviceInterest,
      p_service: serviceId,
      p_care_client: ownership.care_client_id || careClientId || null,
      p_preferred_contact_method: preferredContactMethod,
      p_preferred_contact_time: preferredContactTime,
      p_county: county,
      p_message: message,
      p_session: sessionId,
      p_slug: slug,
      p_actor: authenticatedUserId
    }
  );

  if (!rpcError) {
    if (Array.isArray(rpcData)) return rpcData[0] || null;
    return rpcData || null;
  }

  const missingCallbackRpc =
    rpcError.code === "PGRST202" ||
    /could not find (?:the )?function[^\n]*care_create_callback_request_v2|care_create_callback_request_v2[^\n]*schema cache/i.test(
      rpcError.message || ""
    );
  if (!missingCallbackRpc) {
    throw new Error(`[callback_requests] ${rpcError.message}`);
  }

  // Compatibility for the brief deployment window before database migration
  // 12 is applied. This is the pre-existing website insert path and can be
  // removed once every environment reports callback_create_ready=true.
  const rows = await insertRows("callback_requests", {
    slug,
    session_id: sessionId,
    full_name: fullName,
    phone,
    email,
    preferred_contact_method: preferredContactMethod,
    preferred_contact_time: preferredContactTime,
    service_interest: serviceInterest,
    service_id: serviceId,
    county,
    message,
    status: "new",
    ...ownership
  });

  return rows[0] || null;
}

export async function createAppointmentRequest({
  sessionId = null,
  fullName = null,
  phone = null,
  email = null,
  desiredService = null,
  serviceId = null,
  serviceIds = [],
  authenticatedUserId = null,
  callbackRequestId = null,
  desiredDatetimeText = null,
  locationPreference = null,
  notes = null,
  slug
}) {
  const ownership = {};
  if (authenticatedUserId) {
    const { data: profile, error: profileError } = await supabase
      .from("care_profiles")
      .select("id,organization_id,branch_id")
      .eq("id", authenticatedUserId)
      .single();
    if (profileError || !profile) {
      throw new Error("The signed-in profile could not be resolved");
    }
    const { data: clients, error: clientError } = await supabase
      .from("care_clients")
      .select("id")
      .eq("portal_profile_id", authenticatedUserId)
      .limit(2);
    if (clientError) throw new Error(clientError.message);
    if ((clients || []).length !== 1) {
      throw new Error("The signed-in account must be linked to one client profile");
    }
    ownership.care_client_id = clients[0].id;
    ownership.organization_id = profile.organization_id;
    ownership.branch_id = profile.branch_id;
    ownership.created_by = profile.id;
  }
  const rows = await insertRows("appointment_requests", {
    slug,
    session_id: sessionId,
    full_name: fullName,
    phone,
    email,
    desired_service: desiredService,
    service_id: serviceId,
    desired_datetime_text: desiredDatetimeText,
    location_preference: locationPreference,
    notes,
    callback_request_id: callbackRequestId,
    status: "pending",
    ...ownership
  });

  const appointment = rows[0] || null;
  if (!appointment?.id) return appointment;

  const selectedServiceIds = [...new Set([serviceId, ...(serviceIds || [])].filter(Boolean))];
  if (selectedServiceIds.length) {
    const { error: serviceError } = await supabase
      .from("appointment_request_services")
      .upsert(
        selectedServiceIds.map((selectedServiceId, index) => ({
          appointment_request_id: appointment.id,
          service_id: selectedServiceId,
          is_primary: index === 0
        })),
        { onConflict: "appointment_request_id,service_id" }
      );

    if (serviceError) {
      await supabase.from("appointment_requests").delete().eq("id", appointment.id);
      throw new Error(`Appointment services were not saved: ${serviceError.message}`);
    }
  }

  return { ...appointment, service_ids: selectedServiceIds };
}

export async function getLeadQueue() {
  const rows = await selectRows({
    table: "lead_requests",
    columns: "*",
    orderBy: "created_at",
    ascending: false
  });

  return rows || [];
}

export async function getCallbackQueue() {
  const rows = await selectRows({
    table: "callback_requests",
    columns: "*",
    orderBy: "created_at",
    ascending: false
  });

  return rows || [];
}

export async function getAppointmentQueue() {
  const rows = await selectRows({
    table: "appointment_requests",
    columns: "*",
    orderBy: "created_at",
    ascending: false
  });

  return rows || [];
}
