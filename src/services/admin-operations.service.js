import { createClient } from "@supabase/supabase-js";
import { env } from "../config/env.js";
import { hasAnyPermission, resolveCareAdminAccess } from "../middleware/care-admin-auth.js";

const R = (label, group, table, permissions, orderBy, columns, extra = {}) => ({
  label, group, table, permissions, orderBy, columns, ...extra
});

const D = (fields, managePermissions, extra = {}) => ({
  fields,
  directManage: true,
  managePermissions,
  canCreate: true,
  actions: ["edit", ...(extra.allowDelete ? ["delete"] : [])],
  ...extra
});

const RESOURCE_DEFINITIONS = {

  tasks: R("Tasks", "Work Management", "care_tasks", ["tasks.manage", "tasks.manage_assigned", "tasks.complete"], "created_at", [
    ["title","Task"],["client_id","Patient","clients"],["assigned_profile_id","Assigned To","profiles"],["task_type","Type"],["priority","Priority"],["starts_at","Starts"],["due_at","Due"],["status","Status"],["patient_visible","Patient Visible"],["reminder_enabled","Reminder"]
  ], { fields: [
    {key:"client_id",label:"Patient",type:"choice",source:"clients"},{key:"assigned_profile_id",label:"Assigned To",type:"choice",source:"profiles",required:true},{key:"title",label:"Task",type:"text",required:true},{key:"details",label:"Details",type:"textarea"},{key:"task_type",label:"Type",type:"text",default:"general"},{key:"priority",label:"Priority",type:"select",options:["low","normal","high","urgent"],default:"normal"},{key:"starts_at",label:"Starts",type:"datetime-local"},{key:"due_at",label:"Due",type:"datetime-local"},{key:"patient_visible",label:"Visible To Patient",type:"boolean",default:false},{key:"reminder_enabled",label:"Reminder",type:"boolean",default:true},{key:"reminder_minutes_before",label:"Reminder Minutes Before",type:"number",default:30}
  ], actions:["edit","start","complete","decline"], canCreate:true }),
  "task-events": R("Task History", "Work Management", "care_task_events", ["tasks.manage","tasks.manage_assigned","reports.read"], "changed_at", [["from_status","From"],["to_status","To"],["note","Note"],["changed_by","Changed By","profiles"],["changed_at","Changed"]]),
  appointments: R("Appointments", "Work Management", "appointment_requests", ["schedules.read_all","schedules.manage"], "created_at", [["full_name","Patient / Requestor"],["care_client_id","Patient","clients"],["desired_service","Requested Service"],["service_id","Service","services"],["caregiver_id","Caregiver","profiles"],["requested_starts_at","Requested Start"],["confirmed_starts_at","Confirmed Start"],["status","Status"],["phone","Phone"],["email","Email"]], { actions:["assign"], actionChoices:["caregivers"], canCreate:true, createFields:[{key:"client_id",label:"Patient",type:"choice",source:"clients",required:true},{key:"service_id",label:"Service",type:"choice",source:"services",required:true},{key:"starts_at",label:"Starts",type:"datetime-local",required:true},{key:"ends_at",label:"Ends",type:"datetime-local",required:true},{key:"notes",label:"Notes",type:"textarea"}] }),
  visits: R("Visits", "Work Management", "care_visits", ["schedules.read_all","schedules.manage","visits.review","visits.perform"], "starts_at", [["client_id","Patient","clients"],["service_id","Service","services"],["caregiver_id","Caregiver","profiles"],["starts_at","Starts"],["ends_at","Ends"],["status","Status"],["outcome","Outcome"],["follow_up_required","Follow-up"],["follow_up_due_at","Follow-up Due"]], { actions:["assign"], actionChoices:["caregivers"], canCreate:true, createFields:[{key:"client_id",label:"Patient",type:"choice",source:"clients",required:true},{key:"service_id",label:"Service",type:"choice",source:"services",required:true},{key:"caregiver_id",label:"Caregiver",type:"choice",source:"caregivers"},{key:"starts_at",label:"Starts",type:"datetime-local",required:true},{key:"ends_at",label:"Ends",type:"datetime-local",required:true}] }),
  callbacks: R("Callbacks", "Work Management", "callback_requests", ["schedules.read_all","schedules.manage","clients.manage"], "created_at", [["full_name","Name"],["care_client_id","Patient","clients"],["phone","Phone"],["email","Email"],["reason","Reason"],["preferred_contact_time","Preferred Time"],["follow_up_at","Follow-up"],["status","Status"],["outcome","Outcome"],["created_at","Created"]], { actions:["callback-status"], canCreate:true, createFields:[{key:"care_client_id",label:"Existing Patient",type:"choice",source:"clients"},{key:"full_name",label:"Name",type:"text",required:true},{key:"phone",label:"Phone",type:"tel",required:true},{key:"email",label:"Email",type:"email",required:true},{key:"preferred_contact_method",label:"Contact Method",type:"select",options:["phone","email","text"],default:"phone"},{key:"preferred_contact_time",label:"Preferred Contact Time",type:"text"},{key:"service_interest",label:"Service Interest",type:"text",required:true},{key:"service_id",label:"Service",type:"choice",source:"services",required:true},{key:"county",label:"County",type:"text"},{key:"message",label:"Message",type:"textarea"}] }),
  "shift-requests": R("Shift Requests", "Work Management", "care_shift_requests", ["schedules.read_all","schedules.manage"], "created_at", [["visit_id","Visit","visits"],["caregiver_id","Caregiver","profiles"],["status","Status"],["note","Note"],["decided_by","Decided By","profiles"],["decided_at","Decided"],["created_at","Created"]]),
  "schedule-changes": R("Schedule Changes", "Work Management", "care_schedule_change_requests", ["schedules.read_all","schedules.manage"], "created_at", [["appointment_request_id","Appointment","appointments"],["visit_id","Visit","visits"],["requested_by","Requested By","profiles"],["requested_starts_at","Requested Start"],["requested_ends_at","Requested End"],["reason","Reason"],["status","Status"],["decided_by","Decided By","profiles"],["decided_at","Decided"]]),
  availability: R("Availability", "Work Management", "care_availability", ["schedules.read_all","schedules.manage","users.manage"], "specific_date", [["caregiver_id","Caregiver","profiles"],["weekday","Weekday"],["specific_date","Date"],["start_time","Start"],["end_time","End"],["available","Available"],["effective_from","Effective From"],["effective_to","Effective To"]]),
  "visit-reminders": R("Visit Reminders", "Work Management", "care_visit_reminders", ["schedules.read_all","schedules.manage"], "due_at", [["visit_id","Visit","visits"],["profile_id","Recipient","profiles"],["offset_minutes","Offset Minutes"],["due_at","Due"],["status","Status"],["delivered_at","Delivered"],["created_at","Created"]]),

  clients: R("Patients", "People & Care", "care_clients", ["clients.read_all","clients.manage"], "created_at", [["client_number","Patient Number"],["legal_first_name","First Name"],["legal_last_name","Last Name"],["preferred_name","Preferred Name"],["phone","Phone"],["email","Email"],["status","Status"],["risk_level","Risk"],["city","City"],["state","State"]], { fields:[{key:"legal_first_name",label:"First Name",type:"text",required:true},{key:"legal_last_name",label:"Last Name",type:"text",required:true},{key:"preferred_name",label:"Preferred Name",type:"text"},{key:"phone",label:"Phone",type:"tel"},{key:"email",label:"Email",type:"email"},{key:"language",label:"Language",type:"text"},{key:"timezone",label:"Timezone",type:"text"},{key:"address_line_1",label:"Address",type:"text"},{key:"city",label:"City",type:"text"},{key:"state",label:"State",type:"text"},{key:"postal_code",label:"Postal Code",type:"text"},{key:"status",label:"Status",type:"select",options:["lead","intake","active","hold","discharged","deceased"]},{key:"risk_level",label:"Risk",type:"select",options:["standard","elevated","high","critical"]},{key:"emergency_instructions",label:"Emergency Instructions",type:"textarea"}], actions:["edit"], canCreate:true, createFields:[{key:"full_name",label:"Full Name",type:"text",required:true},{key:"phone",label:"Phone",type:"tel",required:true},{key:"email",label:"Email",type:"email",required:true}] }),
  "client-contacts": R("Patient Contacts", "People & Care", "care_client_contacts", ["clients.read_all","clients.manage"], "created_at", [["client_id","Patient","clients"],["full_name","Contact"],["relationship","Relationship"],["phone","Phone"],["email","Email"],["is_emergency","Emergency"],["is_responsible_party","Responsible Party"],["active","Active"]]),
  "client-relationships": R("Patient Relationships", "People & Care", "care_client_relationships", ["clients.read_all","clients.manage"], "created_at", [["guardian_client_id","Guardian / Responsible Party","clients"],["dependent_client_id","Dependent","clients"],["relationship","Relationship"],["active","Active"],["created_by","Created By","profiles"],["created_at","Created"]]),
  "registration-reviews": R("Registration Reviews", "People & Care", "care_registration_reviews", ["clients.manage","users.manage"], "created_at", [["email","Email"],["phone","Phone"],["first_name","First Name"],["last_name","Last Name"],["reason","Reason"],["status","Status"],["resolved_by","Resolved By","profiles"],["resolved_at","Resolved"],["created_at","Created"]]),
  caregivers: R("Caregivers", "People & Care", "care_caregivers", ["users.manage","schedules.read_all","schedules.manage"], "created_at", [["profile_id","Caregiver","profiles"],["employment_type","Employment Type"],["hire_date","Hire Date"],["available_for_open_shifts","Open Shifts"],["max_weekly_hours","Max Weekly Hours"],["travel_radius_km","Travel Radius (km)"],["evv_enabled","EVV"],["active","Active"]]),
  departments: R("Departments", "People & Care", "care_departments", ["users.manage","settings.manage"], "name", [["code","Code"],["name","Department"],["description","Description"],["active","Active"]]),

  assessments: R("Assessments", "Clinical Care", "care_assessments", ["clinical.manage","visits.review"], "created_at", [["client_id","Patient","clients"],["assessment_type","Assessment"],["assessor_id","Assessor","profiles"],["caregiver_id","Caregiver","profiles"],["status","Status"],["assessed_at","Assessed"],["follow_up_required","Follow-up"],["follow_up_due_at","Follow-up Due"],["referral_status","Referral"]]),
  "care-plans": R("Care Plans", "Clinical Care", "care_plans", ["clinical.manage","visits.review"], "created_at", [["client_id","Patient","clients"],["version","Version"],["status","Status"],["effective_from","Effective From"],["effective_to","Effective To"],["goals","Goals"],["precautions","Precautions"],["approved_by","Approved By","profiles"]]),
  "plan-tasks": R("Care Plan Tasks", "Clinical Care", "care_plan_tasks", ["clinical.manage","visits.review"], "sort_order", [["care_plan_id","Care Plan","plans"],["name","Task"],["category","Category"],["instructions","Instructions"],["required","Required"],["frequency","Frequency"],["active","Active"]]),
  medications: R("Medications", "Clinical Care", "care_medication_orders", ["medications.manage","medications.manage_assigned","medications.administer","clinical.manage"], "created_at", [["client_id","Patient","clients"],["medication_name","Medication"],["strength","Strength"],["dosage_form","Form"],["dose","Dose"],["route","Route"],["schedule_text","Schedule"],["is_prn","PRN"],["high_alert","High Alert"],["active","Active"]]),
  "medication-schedules": R("Medication Schedules", "Clinical Care", "care_medication_schedules", ["medications.manage","medications.manage_assigned","medications.administer"], "created_at", [["client_id","Patient","clients"],["medication_order_id","Medication","medications"],["schedule_type","Schedule Type"],["times_local","Times"],["assigned_profile_id","Assigned To","profiles"],["reminder_enabled","Reminder"],["active","Active"],["updated_at","Updated"]]),
  "medication-events": R("Medication Events", "Clinical Care", "care_medication_events", ["medications.manage","medications.manage_assigned","medications.administer","clinical.manage"], "occurred_at", [["visit_id","Visit","visits"],["medication_order_id","Medication","medications"],["caregiver_id","Caregiver","profiles"],["status","Status"],["occurred_at","Occurred"],["note","Note"]]),
  "medication-administrations": R("Medication Administration", "Clinical Care", "care_medication_administrations", ["medications.manage","medications.manage_assigned","medications.administer"], "created_at", [["client_id","Patient","clients"],["medication_order_id","Medication","medications"],["scheduled_for","Scheduled For"],["administered_at","Administered"],["status","Status"],["dose_given","Dose Given"],["route","Route"],["caregiver_id","Caregiver","profiles"],["reason","Reason"]]),
  "medication-dispense": R("Medication Dispensing", "Clinical Care", "care_medication_dispense_events", ["medications.manage","medications.manage_assigned"], "created_at", [["client_id","Patient","clients"],["medication_order_id","Medication","medications"],["quantity","Quantity"],["quantity_unit","Unit"],["lot_number","Lot"],["expires_on","Expires"],["dispensed_to","Dispensed To"],["dispensed_at","Dispensed"],["dispensed_by","Dispensed By","profiles"]]),
  "visit-tasks": R("Visit Tasks", "Clinical Care", "care_visit_tasks", ["visits.review","clinical.manage","visits.perform"], "completed_at", [["visit_id","Visit","visits"],["name","Task"],["category","Category"],["required","Required"],["status","Status"],["exception_reason","Exception"],["completed_by","Completed By","profiles"],["completed_at","Completed"]]),
  "visit-notes": R("Visit Notes", "Clinical Care", "care_visit_notes", ["visits.review","clinical.manage"], "created_at", [["visit_id","Visit","visits"],["author_id","Author","profiles"],["note_text","Note"],["change_in_condition","Change in Condition"],["follow_up_required","Follow-up"],["signed_at","Signed"],["created_at","Created"]]),
  vitals: R("Vital Signs", "Clinical Care", "care_vital_signs", ["visits.review","clinical.manage","visits.perform"], "recorded_at", [["visit_id","Visit","visits"],["client_id","Patient","clients"],["recorded_by","Recorded By","profiles"],["recorded_at","Recorded"],["temperature_c","Temperature °C"],["pulse_bpm","Pulse"],["systolic","Systolic"],["diastolic","Diastolic"],["oxygen_percent","Oxygen %"],["pain_score","Pain"]]),
  wounds: R("Wound Records", "Clinical Care", "care_wound_records", ["visits.review","clinical.manage"], "recorded_at", [["visit_id","Visit","visits"],["client_id","Patient","clients"],["recorded_by","Recorded By","profiles"],["recorded_at","Recorded"],["location","Location"],["wound_type","Type"],["treatment","Treatment"],["pain_score","Pain"],["escalated","Escalated"]]),
  signatures: R("Visit Signatures", "Clinical Care", "care_visit_signatures", ["visits.review","clinical.manage"], "signed_at", [["visit_id","Visit","visits"],["signer_name","Signer"],["signer_relationship","Relationship"],["verification_method","Verification"],["signed_at","Signed"],["captured_by","Captured By","profiles"]]),

  incidents: R("Incidents", "Safety & Compliance", "care_incidents", ["incidents.manage","visits.review"], "occurred_at", [["client_id","Patient","clients"],["incident_type","Incident"],["severity","Severity"],["occurred_at","Occurred"],["status","Status"],["assigned_to","Assigned To","profiles"],["reported_by","Reported By","profiles"],["location_text","Location"],["follow_up_due_at","Follow-up Due"]]),
  "incident-actions": R("Incident Actions", "Safety & Compliance", "care_incident_action_events", ["incidents.manage"], "occurred_at", [["incident_id","Incident","incidents"],["action_code","Action"],["active","Active"],["notes","Notes"],["performed_by","Performed By","profiles"],["occurred_at","Occurred"]]),
  "incident-assignments": R("Incident Assignments", "Safety & Compliance", "care_incident_assignments", ["incidents.manage"], "transferred_at", [["incident_id","Incident","incidents"],["from_profile_id","From","profiles"],["to_profile_id","To","profiles"],["transferred_by","Transferred By","profiles"],["transfer_note","Note"],["transferred_at","Transferred"]]),
  credentials: R("Credentials", "Safety & Compliance", "care_credentials", ["users.manage","reports.read"], "expires_on", [["caregiver_id","Caregiver","profiles"],["credential_type","Credential"],["credential_number","Number"],["issued_on","Issued"],["expires_on","Expires"],["status","Status"],["verified_by","Verified By","profiles"]]),
  documents: R("Documents", "Safety & Compliance", "care_documents", ["documents.manage","clients.manage"], "created_at", [["client_id","Patient","clients"],["profile_id","Staff","profiles"],["document_type","Type"],["file_name","File"],["confidential","Confidential"],["expires_on","Expires"],["uploaded_by","Uploaded By","profiles"],["created_at","Created"]]),
  "form-templates": R("Form Templates", "Safety & Compliance", "care_form_templates", ["documents.manage","clinical.manage"], "created_at", [["code","Code"],["name","Form"],["version","Version"],["active","Active"],["created_by","Created By","profiles"],["created_at","Created"]], D([{key:"code",label:"Code",type:"text",required:true},{key:"name",label:"Form Name",type:"text",required:true},{key:"version",label:"Version",type:"number",default:1,required:true},{key:"schema_json",label:"Form Schema",type:"json",required:true},{key:"active",label:"Active",type:"boolean",default:true}], ["documents.manage","clinical.manage"], {autoOrganization:true,autoCreatedBy:"created_by"})),
  "form-submissions": R("Form Submissions", "Safety & Compliance", "care_form_submissions", ["documents.manage","clinical.manage"], "created_at", [["template_id","Form","formTemplates"],["client_id","Patient","clients"],["visit_id","Visit","visits"],["submitted_by","Submitted By","profiles"],["status","Status"],["submitted_at","Submitted"],["created_at","Created"]]),
  evv: R("EVV", "Safety & Compliance", "care_evv_events", ["visits.review","schedules.manage","reports.read"], "occurred_at", [["visit_id","Visit","visits"],["caregiver_id","Caregiver","profiles"],["event_type","Event"],["occurred_at","Occurred"],["distance_from_client_m","Distance (m)"],["verification_method","Verification"],["exception_code","Exception"],["correction_reason","Correction"]]),
  audit: R("Audit History", "Safety & Compliance", "care_audit_events", ["reports.read","users.manage"], "occurred_at", [["actor_id","Actor","profiles"],["action","Action"],["table_name","Record Type"],["occurred_at","When"],["ip_hash","IP Reference"]]),

  messages: R("Secure Messages", "Communication", "care_messages", ["messages.oversee","messages.customer_care"], "created_at", [["thread_id","Conversation","threads"],["sender_id","Sender","profiles"],["body","Message"],["status","Status"],["sent_at","Sent"],["edited_at","Edited"],["recalled_at","Recalled"]]),
  notifications: R("Notifications", "Communication", "care_notifications", ["dashboard.read","users.manage"], "created_at", [["profile_id","Recipient","profiles"],["type","Type"],["title","Title"],["body","Message"],["read_at","Read"],["created_at","Created"]]),
  "reminder-preferences": R("Reminder Preferences", "Communication", "care_reminder_preferences", ["users.manage","settings.manage"], "updated_at", [["profile_id","Staff","profiles"],["enabled","Enabled"],["offsets_minutes","Offsets (minutes)"],["updated_at","Updated"]]),

  payers: R("Payers", "Finance", "care_payers", ["billing.manage"], "name", [["name","Payer"],["payer_type","Type"],["external_identifier","External Reference"],["active","Active"],["updated_at","Updated"]]),
  "client-payers": R("Patient Coverage", "Finance", "care_client_payers", ["billing.manage","clients.manage"], "priority", [["client_id","Patient","clients"],["payer_id","Payer","payers"],["member_number","Member Number"],["priority","Priority"],["effective_from","Effective From"],["effective_to","Effective To"],["active","Active"]]),
  authorizations: R("Authorizations", "Finance", "care_authorizations", ["billing.manage","clinical.manage"], "effective_to", [["client_payer_id","Coverage","clientPayers"],["service_id","Service","services"],["authorization_number","Authorization"],["effective_from","Effective From"],["effective_to","Effective To"],["authorized_units","Authorized Units"],["used_units","Used Units"],["unit_type","Unit"],["status","Status"]]),
  "service-agreements": R("Service Agreements", "Finance", "care_service_agreements", ["billing.manage","clients.manage"], "starts_on", [["client_id","Patient","clients"],["service_id","Service","services"],["payer_id","Payer","payers"],["starts_on","Starts"],["ends_on","Ends"],["bill_rate","Bill Rate"],["pay_rate","Pay Rate"],["billing_unit","Unit"],["status","Status"]]),
  invoices: R("Invoices", "Finance", "care_invoices", ["billing.manage"], "created_at", [["invoice_number","Invoice"],["client_id","Patient","clients"],["status","Status"],["subtotal","Subtotal"],["adjustments","Adjustments"],["total","Total"],["balance","Balance"],["due_date","Due"],["issued_at","Issued"]]),
  "invoice-lines": R("Invoice Lines", "Finance", "care_invoice_lines", ["billing.manage"], "id", [["invoice_id","Invoice","invoices"],["visit_id","Visit","visits"],["description","Description"],["quantity","Quantity"],["unit_price","Unit Price"],["amount","Amount"]]),
  payments: R("Payments", "Finance", "care_payments", ["billing.manage"], "created_at", [["invoice_id","Invoice","invoices"],["amount","Amount"],["payment_method","Method"],["external_reference","Reference"],["status","Status"],["paid_at","Paid"],["created_at","Created"]]),
  payroll: R("Payroll", "Finance", "care_payroll_entries", ["payroll.manage"], "created_at", [["caregiver_id","Caregiver","profiles"],["period_start","Period Start"],["period_end","Period End"],["regular_hours","Regular Hours"],["overtime_hours","Overtime Hours"],["gross_pay","Gross Pay"],["status","Status"]]),
  expenses: R("Expenses", "Finance", "care_expenses", ["billing.manage","payroll.manage"], "created_at", [["caregiver_id","Caregiver","profiles"],["visit_id","Visit","visits"],["expense_type","Type"],["amount","Amount"],["mileage","Mileage"],["status","Status"],["reviewed_by","Reviewed By","profiles"],["created_at","Created"]]),

  "website-leads": R("Website Leads", "Website & Growth", "lead_requests", ["dashboard.read","clients.manage","schedules.manage"], "created_at", [["full_name","Name"],["phone","Phone"],["email","Email"],["service_interest","Service"],["county","County"],["status","Status"],["assigned_to","Assigned To"],["created_at","Created"]]),
  "website-contacts": R("Website Messages", "Website & Growth", "contact_form_submissions", ["dashboard.read","clients.manage"], "created_at", [["full_name","Name"],["email","Email"],["subject","Subject"],["message","Message"],["status","Status"],["created_at","Created"]]),
  "web-conversations": R("Web Conversations", "Website & Growth", "conversation_sessions", ["dashboard.read","clients.manage"], "last_message_at", [["user_name","Name"],["user_phone","Phone"],["user_email","Email"],["channel","Channel"],["status","Status"],["last_intent","Last Intent"],["risk_level","Risk"],["last_message_at","Last Message"]]),
  services: R("Services", "Website & Growth", "services", ["dashboard.read","settings.manage"], "sort_order", [["name","Service"],["category","Category"],["short_description","Description"],["is_active","Active"],["sort_order","Order"],["updated_at","Updated"]], D([{key:"slug",label:"Slug",type:"text",required:true},{key:"name",label:"Service Name",type:"text",required:true},{key:"category",label:"Category",type:"text"},{key:"short_description",label:"Short Description",type:"textarea"},{key:"long_description",label:"Full Description",type:"textarea"},{key:"best_for",label:"Best For",type:"textarea"},{key:"what_is_included",label:"Included",type:"textarea"},{key:"not_included",label:"Not Included",type:"textarea"},{key:"call_to_action",label:"Call To Action",type:"text"},{key:"image_path",label:"Image",type:"text"},{key:"icon_path",label:"Icon",type:"text"},{key:"href",label:"Destination",type:"text"},{key:"is_active",label:"Active",type:"boolean",default:true},{key:"sort_order",label:"Order",type:"number",default:0}], ["settings.manage"])),
  pricing: R("Pricing", "Website & Growth", "service_pricing", ["dashboard.read","settings.manage","billing.manage"], "created_at", [["service_id","Service","services"],["pricing_label","Pricing Label"],["min_price","Minimum"],["max_price","Maximum"],["pricing_unit","Unit"],["pricing_display","Display"],["is_active","Active"]], D([{key:"service_id",label:"Service",type:"choice",source:"services",required:true},{key:"pricing_label",label:"Pricing Label",type:"text",required:true},{key:"min_price",label:"Minimum Price",type:"number"},{key:"max_price",label:"Maximum Price",type:"number"},{key:"pricing_unit",label:"Unit",type:"text"},{key:"pricing_display",label:"Display",type:"text"},{key:"disclaimer_text",label:"Disclaimer",type:"textarea"},{key:"is_active",label:"Active",type:"boolean",default:true}], ["settings.manage","billing.manage"], {allowDelete:true})),
  "business-profile": R("Business Profile", "Website & Growth", "business_profile", ["settings.manage"], "created_at", [["business_name","Business"],["tagline","Tagline"],["primary_phone","Phone"],["primary_email","Email"],["emergency_phone","Emergency Phone"],["base_city","City"],["state","State"],["website_status","Website Status"],["updated_at","Updated"]], D([{key:"slug",label:"Slug",type:"text",required:true},{key:"business_name",label:"Business Name",type:"text",required:true},{key:"tagline",label:"Tagline",type:"text"},{key:"description_short",label:"Short Description",type:"textarea"},{key:"description_long",label:"Full Description",type:"textarea"},{key:"primary_phone",label:"Primary Phone",type:"tel"},{key:"primary_email",label:"Primary Email",type:"email"},{key:"emergency_phone",label:"Emergency Phone",type:"tel"},{key:"office_hours_text",label:"Office Hours",type:"text"},{key:"appointments_text",label:"Appointments",type:"text"},{key:"base_city",label:"City",type:"text"},{key:"base_county",label:"County",type:"text"},{key:"state",label:"State",type:"text"},{key:"postal_code",label:"Postal Code",type:"text"},{key:"website_status",label:"Website Status",type:"text"}], ["settings.manage"], {canCreate:false})),
  locations: R("Locations", "Website & Growth", "locations", ["settings.manage"], "created_at", [["location_name","Location"],["address_line_1","Address"],["city","City"],["county","County"],["state","State"],["postal_code","Postal Code"],["landmark","Landmark"],["is_primary","Primary"],["is_active","Active"]], D([{key:"slug",label:"Slug",type:"text",required:true},{key:"location_name",label:"Location Name",type:"text",required:true},{key:"address_line_1",label:"Address",type:"text",required:true},{key:"address_line_2",label:"Address Line 2",type:"text"},{key:"city",label:"City",type:"text",required:true},{key:"county",label:"County",type:"text"},{key:"state",label:"State",type:"text",required:true},{key:"postal_code",label:"Postal Code",type:"text"},{key:"google_maps_url",label:"Map Link",type:"text"},{key:"landmark",label:"Landmark",type:"text"},{key:"is_primary",label:"Primary",type:"boolean"},{key:"is_active",label:"Active",type:"boolean",default:true}], ["settings.manage"], {autoBusinessProfile:"business_profile_id",allowDelete:true})),
  "service-areas": R("Service Areas", "Website & Growth", "service_areas", ["settings.manage"], "county_name", [["county_name","County"],["state","State"],["is_active","Active"],["notes","Notes"],["updated_at","Updated"]], D([{key:"slug",label:"Slug",type:"text",required:true},{key:"county_name",label:"County",type:"text",required:true},{key:"state",label:"State",type:"text",required:true},{key:"is_active",label:"Active",type:"boolean",default:true},{key:"notes",label:"Notes",type:"textarea"}], ["settings.manage"], {autoBusinessProfile:"business_profile_id",allowDelete:true})),
  "site-pages": R("Site Pages", "Website & Growth", "site_pages", ["settings.manage"], "route_path", [["page_key","Page"],["title","Title"],["route_path","Route"],["is_active","Active"],["meta_title","Meta Title"],["robots_index","Indexed"],["updated_at","Updated"]], D([{key:"slug",label:"Slug",type:"text",required:true},{key:"page_key",label:"Page Key",type:"text",required:true},{key:"title",label:"Title",type:"text",required:true},{key:"route_path",label:"Route",type:"text",required:true},{key:"is_active",label:"Active",type:"boolean",default:true},{key:"meta_title",label:"Meta Title",type:"text"},{key:"meta_description",label:"Meta Description",type:"textarea"},{key:"canonical_url",label:"Canonical URL",type:"text"},{key:"og_title",label:"Social Title",type:"text"},{key:"og_description",label:"Social Description",type:"textarea"},{key:"og_image",label:"Social Image",type:"text"},{key:"sitemap_priority",label:"Sitemap Priority",type:"number"},{key:"sitemap_changefreq",label:"Change Frequency",type:"text"},{key:"robots_index",label:"Search Indexed",type:"boolean",default:true}], ["settings.manage"])),
  "page-content": R("Page Content", "Website & Growth", "page_content_blocks", ["settings.manage"], "sort_order", [["page_id","Page","sitePages"],["block_key","Block"],["title","Title"],["subtitle","Subtitle"],["text_body","Content"],["button_label","Button"],["sort_order","Order"],["updated_at","Updated"]], D([{key:"page_id",label:"Page",type:"choice",source:"sitePages",required:true},{key:"slug",label:"Slug",type:"text",required:true},{key:"block_key",label:"Block Key",type:"text",required:true},{key:"title",label:"Title",type:"text"},{key:"subtitle",label:"Subtitle",type:"text"},{key:"text_body",label:"Content",type:"textarea"},{key:"text_body_2",label:"Additional Content",type:"textarea"},{key:"quote_text",label:"Quote",type:"textarea"},{key:"image_path",label:"Image",type:"text"},{key:"background_image",label:"Background Image",type:"text"},{key:"button_label",label:"Button Label",type:"text"},{key:"button_href",label:"Button Destination",type:"text"},{key:"meta_text",label:"Meta Text",type:"text"},{key:"sort_order",label:"Order",type:"number",default:0}], ["settings.manage"], {allowDelete:true})),
  "contact-channels": R("Contact Channels", "Website & Growth", "contact_channels", ["settings.manage"], "sort_order", [["channel_type","Type"],["label","Label"],["value","Value"],["url","URL"],["is_primary","Primary"],["is_public","Public"],["is_active","Active"],["sort_order","Order"]], D([{key:"slug",label:"Slug",type:"text",required:true},{key:"channel_type",label:"Channel Type",type:"text",required:true},{key:"label",label:"Label",type:"text",required:true},{key:"value",label:"Value",type:"text"},{key:"url",label:"URL",type:"text"},{key:"is_primary",label:"Primary",type:"boolean"},{key:"is_public",label:"Public",type:"boolean",default:true},{key:"is_active",label:"Active",type:"boolean",default:true},{key:"sort_order",label:"Order",type:"number",default:0}], ["settings.manage"], {autoBusinessProfile:"business_profile_id",allowDelete:true})),
  "blog-posts": R("Blog", "Website & Growth", "blog_posts", ["dashboard.read","settings.manage"], "created_at", [["title","Post"],["author_name","Author"],["post_date_label","Date"],["categories","Categories"],["is_featured","Featured"],["is_active","Active"],["updated_at","Updated"]], D([{key:"slug",label:"Slug",type:"text",required:true},{key:"title",label:"Title",type:"text",required:true},{key:"subtitle",label:"Subtitle",type:"text"},{key:"excerpt",label:"Excerpt",type:"textarea"},{key:"lead_text",label:"Lead",type:"textarea"},{key:"author_name",label:"Author",type:"text"},{key:"post_date_label",label:"Date Label",type:"text"},{key:"image_path",label:"Image",type:"text"},{key:"featured_image",label:"Featured Image",type:"text"},{key:"reading_time",label:"Reading Time",type:"text"},{key:"seo_title",label:"SEO Title",type:"text"},{key:"seo_description",label:"SEO Description",type:"textarea"},{key:"is_featured",label:"Featured",type:"boolean"},{key:"is_active",label:"Active",type:"boolean",default:true},{key:"sort_order",label:"Order",type:"number",default:0}], ["settings.manage"])),
  faqs: R("FAQs", "Website & Growth", "faqs", ["dashboard.read","settings.manage"], "sort_order", [["question","Question"],["topic","Topic"],["priority","Priority"],["is_active","Active"],["sort_order","Order"]], D([{key:"slug",label:"Slug",type:"text",required:true},{key:"question",label:"Question",type:"textarea",required:true},{key:"answer_guidance",label:"Answer",type:"textarea",required:true},{key:"topic",label:"Topic",type:"text"},{key:"priority",label:"Priority",type:"number",default:0},{key:"is_active",label:"Active",type:"boolean",default:true},{key:"sort_order",label:"Order",type:"number",default:0}], ["settings.manage"], {allowDelete:true})),
  "navigation-items": R("Navigation", "Website & Growth", "navigation_items", ["settings.manage"], "sort_order", [["label","Label"],["href","Destination"],["target","Target"],["sort_order","Order"],["is_active","Active"],["updated_at","Updated"]], D([{key:"group_id",label:"Navigation Group",type:"choice",source:"navigationGroups",required:true},{key:"slug",label:"Slug",type:"text",required:true},{key:"item_key",label:"Item Key",type:"text"},{key:"label",label:"Label",type:"text",required:true},{key:"href",label:"Destination",type:"text"},{key:"icon_class",label:"Icon",type:"text"},{key:"target",label:"Target",type:"text"},{key:"rel_attr",label:"Link Relationship",type:"text"},{key:"sort_order",label:"Order",type:"number",default:0},{key:"is_active",label:"Active",type:"boolean",default:true}], ["settings.manage"], {allowDelete:true})),
  "site-settings": R("Site Settings", "Website & Growth", "site_settings", ["settings.manage"], "setting_group", [["setting_group","Group"],["setting_key","Setting"],["setting_value","Value"],["is_public","Public"],["updated_at","Updated"]]),

  "medication-components": R("Medication Components", "Clinical Care", "care_medication_components", ["medications.manage","medications.manage_assigned","clinical.manage"], "sort_order", [["medication_order_id","Medication","medications"],["ingredient_name","Ingredient"],["strength","Strength"],["dosage_form","Form"],["sort_order","Order"],["created_at","Created"]]),

  "incident-history": R("Incident History", "Safety & Compliance", "care_incident_assignment_history", ["incidents.manage","incidents.read","reports.read"], "changed_at", [["incident_id","Incident","incidents"],["previous_assignee","Previous Assignee","profiles"],["new_assignee","New Assignee","profiles"],["previous_status","Previous Status"],["new_status","New Status"],["note","Note"],["changed_by","Changed By","profiles"],["changed_at","Changed"]]),
  "incident-types": R("Incident Types", "Safety & Compliance", "care_incident_types", ["incidents.manage","settings.manage"], "sort_order", [["code","Code"],["name","Incident Type"],["active","Active"],["sort_order","Order"],["updated_at","Updated"]], D([{key:"code",label:"Code",type:"text",required:true},{key:"name",label:"Incident Type",type:"text",required:true},{key:"active",label:"Active",type:"boolean",default:true},{key:"sort_order",label:"Order",type:"number",default:0}], ["incidents.manage"], {autoOrganization:true,allowDelete:true})),
  "secure-threads": R("Message Threads", "Communication", "care_threads", ["messages.oversee","messages.customer_care"], "updated_at", [["client_id","Patient","clients"],["subject","Subject"],["thread_type","Type"],["created_by","Created By","profiles"],["created_at","Created"],["updated_at","Updated"]]),
  "thread-members": R("Thread Members", "Communication", "care_thread_members", ["messages.oversee"], "last_read_at", [["thread_id","Conversation","threads"],["profile_id","Member","profiles"],["last_read_at","Last Read"],["muted","Muted"]]),
  "message-history": R("Message History", "Communication", "care_message_versions", ["messages.oversee","reports.read"], "changed_at", [["body","Message"],["version_action","Change"],["changed_by","Changed By","profiles"],["changed_at","Changed"]]),
  "mobile-devices": R("Mobile Devices", "Communication", "care_device_tokens", ["users.manage","reports.read"], "last_seen_at", [["profile_id","Staff Member","profiles"],["platform","Platform"],["device_id_hash","Device"],["active","Active"],["last_seen_at","Last Seen"],["created_at","Registered"]]),

  "invoice-change-requests": R("Invoice Change Requests", "Finance", "care_invoice_change_requests", ["billing.manage"], "created_at", [["invoice_id","Invoice","invoices"],["visit_id","Visit","visits"],["requested_by","Requested By","profiles"],["action","Action"],["description","Description"],["quantity","Quantity"],["unit_price","Unit Price"],["amount","Amount"],["status","Status"],["reviewed_by","Reviewed By","profiles"],["reviewed_at","Reviewed"],["created_at","Requested"]]),
  "payment-methods": R("Payment Methods", "Finance", "care_payment_methods", ["billing.manage","settings.manage"], "sort_order", [["code","Code"],["name","Payment Method"],["active","Active"],["sort_order","Order"],["updated_at","Updated"]], D([{key:"code",label:"Code",type:"text",required:true},{key:"name",label:"Payment Method",type:"text",required:true},{key:"active",label:"Active",type:"boolean",default:true},{key:"sort_order",label:"Order",type:"number",default:0}], ["billing.manage","settings.manage"], {autoOrganization:true,allowDelete:true})),

  "lead-history": R("Lead History", "Website & Growth", "care_lead_status_history", ["clients.manage","reports.read"], "changed_at", [["lead_id","Lead","leads"],["from_status","From"],["to_status","To"],["reason","Reason"],["changed_by","Changed By","profiles"],["changed_at","Changed"]]),
  "page-heroes": R("Page Heroes", "Website & Growth", "page_hero_sections", ["settings.manage"], "sort_order", [["page_id","Page","sitePages"],["title","Title"],["text_body","Content"],["button_label","Button"],["button_href","Destination"],["sort_order","Order"],["updated_at","Updated"]], D([{key:"page_id",label:"Page",type:"choice",source:"sitePages",required:true},{key:"slug",label:"Slug",type:"text",required:true},{key:"title",label:"Title",type:"text"},{key:"text_body",label:"Content",type:"textarea"},{key:"meta_text",label:"Meta Text",type:"text"},{key:"background_image",label:"Background Image",type:"text"},{key:"button_label",label:"Button Label",type:"text"},{key:"button_href",label:"Button Destination",type:"text"},{key:"sort_order",label:"Order",type:"number",default:0}], ["settings.manage"], {allowDelete:true})),
  "page-counters": R("Page Counters", "Website & Growth", "page_counters", ["settings.manage"], "sort_order", [["page_id","Page","sitePages"],["number_value","Value"],["label","Label"],["sort_order","Order"],["updated_at","Updated"]], D([{key:"page_id",label:"Page",type:"choice",source:"sitePages",required:true},{key:"slug",label:"Slug",type:"text",required:true},{key:"number_value",label:"Value",type:"number",required:true},{key:"label",label:"Label",type:"text",required:true},{key:"sort_order",label:"Order",type:"number",default:0}], ["settings.manage"], {allowDelete:true})),
  "page-feature-cards": R("Feature Cards", "Website & Growth", "page_feature_cards", ["settings.manage"], "sort_order", [["page_id","Page","sitePages"],["section_key","Section"],["subheading","Subheading"],["title","Title"],["text_body","Content"],["href","Destination"],["sort_order","Order"],["updated_at","Updated"]], D([{key:"page_id",label:"Page",type:"choice",source:"sitePages",required:true},{key:"slug",label:"Slug",type:"text",required:true},{key:"section_key",label:"Section",type:"text",required:true},{key:"subheading",label:"Subheading",type:"text"},{key:"title",label:"Title",type:"text"},{key:"text_body",label:"Content",type:"textarea"},{key:"icon_path",label:"Icon",type:"text"},{key:"image_path",label:"Image",type:"text"},{key:"href",label:"Destination",type:"text"},{key:"link_label",label:"Link Label",type:"text"},{key:"sort_order",label:"Order",type:"number",default:0}], ["settings.manage"], {allowDelete:true})),
  "page-service-cards": R("Service Cards", "Website & Growth", "page_service_cards", ["settings.manage"], "sort_order", [["page_id","Page","sitePages"],["service_id","Service","services"],["section_key","Section"],["title","Title"],["text_body","Content"],["href","Destination"],["sort_order","Order"],["updated_at","Updated"]], D([{key:"page_id",label:"Page",type:"choice",source:"sitePages",required:true},{key:"service_id",label:"Service",type:"choice",source:"services"},{key:"slug",label:"Slug",type:"text",required:true},{key:"section_key",label:"Section",type:"text"},{key:"title",label:"Title",type:"text",required:true},{key:"text_body",label:"Content",type:"textarea"},{key:"image_path",label:"Image",type:"text"},{key:"href",label:"Destination",type:"text"},{key:"sort_order",label:"Order",type:"number",default:0}], ["settings.manage"], {allowDelete:true})),
  "page-list-items": R("Page List Items", "Website & Growth", "page_list_items", ["settings.manage"], "sort_order", [["page_id","Page","sitePages"],["section_key","Section"],["item_title","Title"],["item_text","Text"],["item_value","Value"],["href","Destination"],["sort_order","Order"],["updated_at","Updated"]], D([{key:"page_id",label:"Page",type:"choice",source:"sitePages",required:true},{key:"slug",label:"Slug",type:"text",required:true},{key:"section_key",label:"Section",type:"text",required:true},{key:"item_title",label:"Title",type:"text"},{key:"item_text",label:"Text",type:"textarea"},{key:"item_value",label:"Value",type:"text"},{key:"image_path",label:"Image",type:"text"},{key:"icon_path",label:"Icon",type:"text"},{key:"href",label:"Destination",type:"text"},{key:"sort_order",label:"Order",type:"number",default:0}], ["settings.manage"], {allowDelete:true})),
  "service-details": R("Service Details", "Website & Growth", "service_detail_sections", ["settings.manage"], "sort_order", [["service_id","Service","services"],["section_key","Section"],["title","Title"],["body","Content"],["sort_order","Order"],["is_active","Active"],["updated_at","Updated"]], D([{key:"service_id",label:"Service",type:"choice",source:"services",required:true},{key:"slug",label:"Slug",type:"text",required:true},{key:"section_key",label:"Section",type:"text",required:true},{key:"title",label:"Title",type:"text",required:true},{key:"body",label:"Content",type:"textarea",required:true},{key:"image_path",label:"Image",type:"text"},{key:"sort_order",label:"Order",type:"number",default:0},{key:"is_active",label:"Active",type:"boolean",default:true}], ["settings.manage"], {allowDelete:true})),
  "service-media": R("Service Media", "Website & Growth", "service_media", ["settings.manage"], "sort_order", [["service_id","Service","services"],["media_type","Type"],["title","Title"],["url","Media"],["alt_text","Alt Text"],["caption","Caption"],["sort_order","Order"],["is_active","Active"]], D([{key:"service_id",label:"Service",type:"choice",source:"services",required:true},{key:"slug",label:"Slug",type:"text",required:true},{key:"media_type",label:"Media Type",type:"select",options:["image","video"],required:true},{key:"title",label:"Title",type:"text"},{key:"url",label:"Media URL",type:"text",required:true},{key:"thumbnail_url",label:"Thumbnail",type:"text"},{key:"alt_text",label:"Alt Text",type:"text"},{key:"caption",label:"Caption",type:"textarea"},{key:"sort_order",label:"Order",type:"number",default:0},{key:"is_active",label:"Active",type:"boolean",default:true}], ["settings.manage"], {allowDelete:true})),
  "blog-gallery": R("Blog Gallery", "Website & Growth", "blog_post_gallery", ["settings.manage"], "sort_order", [["post_id","Post","blogPosts"],["image_path","Image"],["alt_text","Alt Text"],["caption","Caption"],["sort_order","Order"],["updated_at","Updated"]], D([{key:"post_id",label:"Post",type:"choice",source:"blogPosts",required:true},{key:"slug",label:"Slug",type:"text",required:true},{key:"image_path",label:"Image",type:"text",required:true},{key:"alt_text",label:"Alt Text",type:"text"},{key:"caption",label:"Caption",type:"textarea"},{key:"sort_order",label:"Order",type:"number",default:0}], ["settings.manage"], {allowDelete:true})),
  "blog-comments": R("Blog Comments", "Website & Growth", "blog_comments", ["settings.manage"], "created_at", [["post_id","Post","blogPosts"],["commenter_name","Name"],["comment_date_label","Date"],["comment_text","Comment"],["is_published","Published"],["created_at","Created"]], D([{key:"post_id",label:"Post",type:"choice",source:"blogPosts",required:true},{key:"slug",label:"Slug",type:"text",required:true},{key:"commenter_name",label:"Name",type:"text",required:true},{key:"comment_date_label",label:"Date Label",type:"text"},{key:"comment_text",label:"Comment",type:"textarea",required:true},{key:"image_path",label:"Image",type:"text"},{key:"is_published",label:"Published",type:"boolean",default:true},{key:"sort_order",label:"Order",type:"number",default:0}], ["settings.manage"], {allowDelete:true})),
  "blog-sections": R("Blog Sections", "Website & Growth", "blog_post_sections", ["settings.manage"], "sort_order", [["post_id","Post","blogPosts"],["section_type","Type"],["title","Title"],["content","Content"],["sort_order","Order"],["updated_at","Updated"]], D([{key:"post_id",label:"Post",type:"choice",source:"blogPosts",required:true},{key:"section_type",label:"Section Type",type:"text",required:true},{key:"title",label:"Title",type:"text"},{key:"content",label:"Content",type:"textarea"},{key:"image_path",label:"Image",type:"text"},{key:"sort_order",label:"Order",type:"number",default:0}], ["settings.manage"], {allowDelete:true})),
  "blog-highlights": R("Blog Highlights", "Website & Growth", "blog_post_highlights", ["settings.manage"], "sort_order", [["post_id","Post","blogPosts"],["icon","Icon"],["title","Title"],["content","Content"],["sort_order","Order"]], D([{key:"post_id",label:"Post",type:"choice",source:"blogPosts",required:true},{key:"icon",label:"Icon",type:"text"},{key:"title",label:"Title",type:"text",required:true},{key:"content",label:"Content",type:"textarea"},{key:"sort_order",label:"Order",type:"number",default:0}], ["settings.manage"], {allowDelete:true})),
  "blog-takeaways": R("Blog Takeaways", "Website & Growth", "blog_post_takeaways", ["settings.manage"], "sort_order", [["post_id","Post","blogPosts"],["takeaway_text","Takeaway"],["sort_order","Order"]], D([{key:"post_id",label:"Post",type:"choice",source:"blogPosts",required:true},{key:"takeaway_text",label:"Takeaway",type:"textarea",required:true},{key:"sort_order",label:"Order",type:"number",default:0}], ["settings.manage"], {allowDelete:true})),
  "blog-related": R("Related Blog Posts", "Website & Growth", "blog_post_related", ["settings.manage"], "sort_order", [["post_id","Post","blogPosts"],["related_post_id","Related Post","blogPosts"],["sort_order","Order"],["created_at","Created"]], D([{key:"post_id",label:"Post",type:"choice",source:"blogPosts",required:true},{key:"related_post_id",label:"Related Post",type:"choice",source:"blogPosts",required:true},{key:"sort_order",label:"Order",type:"number",default:0}], ["settings.manage"], {allowDelete:true})),
  "blog-media": R("Blog Media", "Website & Growth", "blog_post_media", ["settings.manage"], "sort_order", [["post_id","Post","blogPosts"],["media_type","Type"],["media_url","Media"],["alt_text","Alt Text"],["caption","Caption"],["sort_order","Order"]], D([{key:"post_id",label:"Post",type:"choice",source:"blogPosts",required:true},{key:"media_type",label:"Media Type",type:"text",required:true},{key:"media_url",label:"Media URL",type:"text",required:true},{key:"alt_text",label:"Alt Text",type:"text"},{key:"caption",label:"Caption",type:"textarea"},{key:"sort_order",label:"Order",type:"number",default:0}], ["settings.manage"], {allowDelete:true})),
  "navigation-groups": R("Navigation Groups", "Website & Growth", "navigation_groups", ["settings.manage"], "created_at", [["group_key","Group"],["title","Title"],["updated_at","Updated"]], D([{key:"slug",label:"Slug",type:"text",required:true},{key:"group_key",label:"Group Key",type:"text",required:true},{key:"title",label:"Title",type:"text"}], ["settings.manage"], {allowDelete:true})),
  "web-messages": R("Conversation Messages", "Website & Growth", "conversation_messages", ["dashboard.read","clients.manage"], "created_at", [["session_id","Conversation","webSessions"],["role","Sender"],["message_text","Message"],["intent_detected","Intent"],["confidence_score","Confidence"],["risk_flags","Risk Flags"],["created_at","Created"]]),
  "web-summaries": R("Conversation Summaries", "Website & Growth", "conversation_summaries", ["dashboard.read","clients.manage"], "last_updated_at", [["session_id","Conversation","webSessions"],["running_summary","Summary"],["extracted_needs","Needs"],["extracted_preferences","Preferences"],["last_updated_at","Updated"]]),
  "web-rules": R("Web Automation Rules", "Website & Growth", "assistant_rules", ["settings.manage"], "priority", [["rule_type","Type"],["title","Rule"],["content","Content"],["priority","Priority"],["is_active","Active"],["updated_at","Updated"]], D([{key:"slug",label:"Slug",type:"text",required:true},{key:"rule_type",label:"Rule Type",type:"text",required:true},{key:"title",label:"Title",type:"text",required:true},{key:"content",label:"Content",type:"textarea",required:true},{key:"priority",label:"Priority",type:"number",default:0},{key:"is_active",label:"Active",type:"boolean",default:true}], ["settings.manage"], {allowDelete:true})),
  "web-prompts": R("Web Conversation Templates", "Website & Growth", "assistant_prompts", ["settings.manage"], "created_at", [["prompt_name","Template"],["prompt_type","Type"],["prompt_text","Content"],["version","Version"],["is_active","Active"],["updated_at","Updated"]], D([{key:"slug",label:"Slug",type:"text",required:true},{key:"prompt_name",label:"Template Name",type:"text",required:true},{key:"prompt_type",label:"Template Type",type:"text",required:true},{key:"prompt_text",label:"Template",type:"textarea",required:true},{key:"version",label:"Version",type:"number",default:1},{key:"is_active",label:"Active",type:"boolean",default:true}], ["settings.manage"], {allowDelete:true})),
  "web-actions": R("Web Actions", "Website & Growth", "assistant_actions", ["settings.manage"], "sort_order", [["action_key","Action"],["label","Label"],["action_type","Type"],["template_url","Destination"],["template_text","Template"],["requires_confirmation","Confirmation"],["sort_order","Order"],["is_active","Active"]], D([{key:"slug",label:"Slug",type:"text",required:true},{key:"action_key",label:"Action Key",type:"text",required:true},{key:"label",label:"Label",type:"text",required:true},{key:"action_type",label:"Action Type",type:"text",required:true},{key:"template_url",label:"Destination",type:"text"},{key:"template_text",label:"Template",type:"textarea"},{key:"icon_name",label:"Icon",type:"text"},{key:"requires_confirmation",label:"Confirmation Required",type:"boolean"},{key:"sort_order",label:"Order",type:"number",default:0},{key:"is_active",label:"Active",type:"boolean",default:true}], ["settings.manage"], {allowDelete:true})),
  "escalation-rules": R("Escalation Rules", "Website & Growth", "escalation_rules", ["settings.manage","clients.manage"], "created_at", [["trigger_type","Trigger"],["trigger_pattern","Pattern"],["severity","Severity"],["response_text","Response"],["handoff_required","Handoff"],["is_active","Active"],["updated_at","Updated"]], D([{key:"slug",label:"Slug",type:"text",required:true},{key:"trigger_type",label:"Trigger Type",type:"text",required:true},{key:"trigger_pattern",label:"Trigger Pattern",type:"textarea",required:true},{key:"severity",label:"Severity",type:"text",required:true},{key:"response_text",label:"Response",type:"textarea",required:true},{key:"handoff_required",label:"Handoff Required",type:"boolean"},{key:"is_active",label:"Active",type:"boolean",default:true}], ["settings.manage"], {allowDelete:true})),
  "risk-events": R("Conversation Risk Events", "Website & Growth", "risk_events", ["reports.read","clients.manage"], "created_at", [["severity","Severity"],["detected_text","Detected Text"],["action_taken","Action Taken"],["created_at","Created"],["updated_at","Updated"]]),

  organizations: R("Organization", "System", "care_organizations", ["settings.manage","users.manage"], "created_at", [["timezone","Timezone"],["currency_code","Currency"],["active","Active"],["created_at","Created"],["updated_at","Updated"]]),
  "access-matrix": R("Role Permission Matrix", "System", "care_role_permissions", ["users.manage","settings.manage"], "permission_code", [["role_id","Role","roles"],["permission_code","Permission"]]),
  "staff-role-assignments": R("Staff Role Assignments", "System", "care_user_roles", ["users.manage"], "granted_at", [["profile_id","Staff Member","profiles"],["role_id","Role","roles"],["branch_id","Branch","branches"],["granted_by","Granted By","profiles"],["granted_at","Granted"],["expires_at","Expires"]]),

  roles: R("Roles & Access", "System", "care_roles", ["users.manage","settings.manage"], "name", [["code","Code"],["name","Role"],["description","Description"],["system_role","System Role"],["active","Active"]]),
  permissions: R("Permissions", "System", "care_permissions", ["users.manage","settings.manage"], "module", [["code","Permission"],["module","Module"],["action","Action"],["description","Description"]]),
  "organization-settings": R("Organization Settings", "System", "care_organization_settings", ["settings.manage"], "key", [["key","Setting"],["value","Value"],["description","Description"],["updated_by","Updated By","profiles"],["updated_at","Updated"]]),
  branches: R("Branches", "System", "care_branches", ["users.manage","settings.manage"], "code", [["code","Code"],["location_id","Location","locations"],["active","Active"],["updated_at","Updated"]]),
  "module-config": R("Admin Modules", "System", "care_module_config", ["settings.manage"], "sort_order", [["code","Code"],["title","Module"],["source_table","Source"],["required_permission","Permission"],["allow_create","Create"],["allow_update","Update"],["active","Active"],["sort_order","Order"]]),
  insights: R("Operational Insights", "System", "care_ai_insights", ["reports.read","clinical.manage"], "created_at", [["client_id","Patient","clients"],["visit_id","Visit","visits"],["insight_type","Type"],["severity","Severity"],["summary","Summary"],["status","Status"],["reviewed_by","Reviewed By","profiles"],["reviewed_at","Reviewed"],["created_at","Created"]])
};

function visibleResource(definition, careAdmin) {
  return hasAnyPermission(careAdmin, definition.permissions || ["dashboard.read"]);
}

function canCreateResource(careAdmin, resourceKey, definition) {
  if (!definition?.canCreate) return false;
  if (definition.directManage) return hasAnyPermission(careAdmin, definition.managePermissions || definition.permissions || []);
  if (resourceKey === "tasks") return hasAnyPermission(careAdmin, ["tasks.manage", "tasks.manage_assigned"]);
  if (["appointments", "visits"].includes(resourceKey)) return hasAnyPermission(careAdmin, ["schedules.manage"]);
  if (resourceKey === "callbacks") return hasAnyPermission(careAdmin, ["clients.manage", "schedules.manage"]);
  if (resourceKey === "clients") return hasAnyPermission(careAdmin, ["clients.manage"]);
  return false;
}

function allowedResourceActions(careAdmin, resourceKey, definition) {
  const configured = definition?.actions || [];
  if (!configured.length) return [];
  if (definition.directManage) {
    return hasAnyPermission(careAdmin, definition.managePermissions || definition.permissions || []) ? configured : [];
  }
  if (resourceKey === "tasks") {
    const result = [];
    if (hasAnyPermission(careAdmin, ["tasks.manage", "tasks.manage_assigned"]) && configured.includes("edit")) result.push("edit");
    if (hasAnyPermission(careAdmin, ["tasks.manage", "tasks.manage_assigned", "tasks.complete"])) {
      for (const action of ["start", "complete", "decline"]) if (configured.includes(action)) result.push(action);
    }
    return result;
  }
  if (["appointments", "visits"].includes(resourceKey)) return hasAnyPermission(careAdmin, ["schedules.manage"]) ? configured : [];
  if (resourceKey === "callbacks") return hasAnyPermission(careAdmin, ["clients.manage", "schedules.manage"]) ? configured : [];
  if (resourceKey === "clients") return hasAnyPermission(careAdmin, ["clients.manage"]) ? configured : [];
  return [];
}

function cleanLimit(value) {
  const parsed = Number(value || 100);
  if (!Number.isFinite(parsed)) return 100;
  return Math.max(1, Math.min(Math.trunc(parsed), 500));
}

async function selectRows(client, table, { orderBy, limit = 100, ascending = false, columns = "*" } = {}) {
  let query = client.from(table).select(columns).limit(cleanLimit(limit));
  if (orderBy) query = query.order(orderBy, { ascending });
  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

async function optionalRows(client, table, options = {}) {
  try {
    return await selectRows(client, table, options);
  } catch (error) {
    console.warn(`[ADMIN OPERATIONS] ${table}: ${error.message}`);
    return [];
  }
}

function profileLabel(row) {
  if (!row) return "";
  const name = [row.preferred_name || row.first_name, row.last_name].filter(Boolean).join(" ").trim();
  return [row.employee_number, name].filter(Boolean).join(" — ") || "Staff member";
}

function clientLabel(row) {
  if (!row) return "";
  const name = [row.preferred_name || row.legal_first_name, row.legal_last_name].filter(Boolean).join(" ").trim();
  return [row.client_number, name].filter(Boolean).join(" — ") || "Patient";
}

async function buildLookups(client) {
  const [clients, profiles, caregiverRows, services, visits, invoices, threads, formTemplates, appointments, plans, medications, payers, clientPayers, incidents, sitePages, locations, blogPosts, webSessions, roles, branches, leads, navigationGroups] = await Promise.all([
    optionalRows(client, "care_clients", { columns: "id,client_number,legal_first_name,legal_last_name,preferred_name,status", orderBy: "legal_last_name", ascending: true, limit: 500 }),
    optionalRows(client, "care_profiles", { columns: "id,employee_number,first_name,last_name,preferred_name,status,job_title", orderBy: "last_name", ascending: true, limit: 500 }),
    optionalRows(client, "care_caregivers", { columns: "profile_id,active", limit: 500 }),
    optionalRows(client, "services", { columns: "id,name,is_active", orderBy: "sort_order", ascending: true, limit: 500 }),
    optionalRows(client, "care_visits", { columns: "id,client_id,starts_at,status", orderBy: "starts_at", ascending: false, limit: 500 }),
    optionalRows(client, "care_invoices", { columns: "id,invoice_number,client_id,status", orderBy: "created_at", ascending: false, limit: 500 }),
    optionalRows(client, "care_threads", { columns: "id,subject,client_id,thread_type", orderBy: "updated_at", ascending: false, limit: 500 }),
    optionalRows(client, "care_form_templates", { columns: "id,code,name,active", orderBy: "name", ascending: true, limit: 500 }),
    optionalRows(client, "appointment_requests", { columns: "id,care_client_id,full_name,requested_starts_at,status", orderBy: "created_at", ascending: false, limit: 500 }),
    optionalRows(client, "care_plans", { columns: "id,client_id,version,status,effective_from", orderBy: "created_at", ascending: false, limit: 500 }),
    optionalRows(client, "care_medication_orders", { columns: "id,client_id,medication_name,strength,active", orderBy: "created_at", ascending: false, limit: 500 }),
    optionalRows(client, "care_payers", { columns: "id,name,payer_type,active", orderBy: "name", ascending: true, limit: 500 }),
    optionalRows(client, "care_client_payers", { columns: "id,client_id,payer_id,member_number,active", limit: 500 }),
    optionalRows(client, "care_incidents", { columns: "id,client_id,incident_type,severity,occurred_at,status", orderBy: "occurred_at", ascending: false, limit: 500 }),
    optionalRows(client, "site_pages", { columns: "id,page_key,title,route_path,is_active", orderBy: "route_path", ascending: true, limit: 500 }),
    optionalRows(client, "locations", { columns: "id,location_name,city,state,is_active", orderBy: "location_name", ascending: true, limit: 500 }),
    optionalRows(client, "blog_posts", { columns: "id,title,is_active", orderBy: "created_at", ascending: false, limit: 500 }),
    optionalRows(client, "conversation_sessions", { columns: "id,user_name,user_email,user_phone,status", orderBy: "last_message_at", ascending: false, limit: 500 }),
    optionalRows(client, "care_roles", { columns: "id,code,name,active", orderBy: "name", ascending: true, limit: 500 }),
    optionalRows(client, "care_branches", { columns: "id,code,location_id,active", orderBy: "code", ascending: true, limit: 500 }),
    optionalRows(client, "lead_requests", { columns: "id,full_name,email,phone,status", orderBy: "created_at", ascending: false, limit: 500 }),
    optionalRows(client, "navigation_groups", { columns: "id,group_key,title", orderBy: "group_key", ascending: true, limit: 100 })
  ]);

  const clientsMap = new Map(clients.map((row) => [row.id, clientLabel(row)]));
  const profilesMap = new Map(profiles.map((row) => [row.id, profileLabel(row)]));
  const servicesMap = new Map(services.map((row) => [row.id, row.name || "Service"]));
  const visitsMap = new Map(visits.map((row) => {
    const patient = clientsMap.get(row.client_id) || "Patient";
    const date = row.starts_at ? new Date(row.starts_at).toLocaleString("en-US") : "Unscheduled";
    return [row.id, `${patient} — ${date}`];
  }));
  const invoicesMap = new Map(invoices.map((row) => [row.id, row.invoice_number || "Invoice"]));
  const threadsMap = new Map(threads.map((row) => [row.id, row.subject || clientsMap.get(row.client_id) || "Conversation"]));
  const formTemplatesMap = new Map(formTemplates.map((row) => [row.id, [row.code, row.name].filter(Boolean).join(" — ")]));
  const appointmentsMap = new Map(appointments.map((row) => {
    const patient = clientsMap.get(row.care_client_id) || row.full_name || "Appointment";
    const date = row.requested_starts_at ? new Date(row.requested_starts_at).toLocaleString("en-US") : "Requested time not set";
    return [row.id, `${patient} — ${date}`];
  }));
  const plansMap = new Map(plans.map((row) => [row.id, `${clientsMap.get(row.client_id) || "Patient"} — Care Plan v${row.version || 1}`]));
  const medicationsMap = new Map(medications.map((row) => [row.id, `${clientsMap.get(row.client_id) || "Patient"} — ${[row.medication_name, row.strength].filter(Boolean).join(" ")}`]));
  const payersMap = new Map(payers.map((row) => [row.id, row.name || "Payer"]));
  const clientPayersMap = new Map(clientPayers.map((row) => [row.id, `${clientsMap.get(row.client_id) || "Patient"} — ${payersMap.get(row.payer_id) || "Payer"}${row.member_number ? ` — ${row.member_number}` : ""}`]));
  const incidentsMap = new Map(incidents.map((row) => [row.id, `${clientsMap.get(row.client_id) || "General"} — ${row.incident_type || "Incident"} — ${row.severity || ""}`]));
  const sitePagesMap = new Map(sitePages.map((row) => [row.id, row.title || row.page_key || row.route_path || "Site Page"]));
  const locationsMap = new Map(locations.map((row) => [row.id, [row.location_name, row.city, row.state].filter(Boolean).join(" — ") || "Location"]));
  const blogPostsMap = new Map(blogPosts.map((row) => [row.id, row.title || "Blog Post"]));
  const webSessionsMap = new Map(webSessions.map((row) => [row.id, row.user_name || row.user_email || row.user_phone || "Website Visitor"]));
  const rolesMap = new Map(roles.map((row) => [row.id, row.name || row.code || "Role"]));
  const branchesMap = new Map(branches.map((row) => [row.id, `${row.code || "Branch"}${locationsMap.get(row.location_id) ? ` — ${locationsMap.get(row.location_id)}` : ""}`]));
  const leadsMap = new Map(leads.map((row) => [row.id, row.full_name || row.email || row.phone || "Lead"]));
  const navigationGroupsMap = new Map(navigationGroups.map((row) => [row.id, row.title || row.group_key || "Navigation Group"]));

  return {
    clients: clientsMap,
    profiles: profilesMap,
    services: servicesMap,
    visits: visitsMap,
    invoices: invoicesMap,
    threads: threadsMap,
    formTemplates: formTemplatesMap,
    appointments: appointmentsMap,
    plans: plansMap,
    medications: medicationsMap,
    payers: payersMap,
    clientPayers: clientPayersMap,
    incidents: incidentsMap,
    sitePages: sitePagesMap,
    locations: locationsMap,
    blogPosts: blogPostsMap,
    webSessions: webSessionsMap,
    roles: rolesMap,
    branches: branchesMap,
    leads: leadsMap,
    navigationGroups: navigationGroupsMap,
    choices: {
      clients: clients.map((row) => ({ value: row.id, label: clientLabel(row) })),
      profiles: profiles.filter((row) => row.status !== "terminated").map((row) => ({ value: row.id, label: profileLabel(row) })),
      caregivers: caregiverRows.filter((row) => row.active !== false).map((row) => ({ value: row.profile_id, label: profilesMap.get(row.profile_id) || "Caregiver" })),
      services: services.filter((row) => row.is_active !== false).map((row) => ({ value: row.id, label: row.name })),
      visits: visits.map((row) => ({ value: row.id, label: visitsMap.get(row.id) })),
      invoices: invoices.map((row) => ({ value: row.id, label: invoicesMap.get(row.id) })),
      threads: threads.map((row) => ({ value: row.id, label: threadsMap.get(row.id) })),
      formTemplates: formTemplates.map((row) => ({ value: row.id, label: formTemplatesMap.get(row.id) })),
      appointments: appointments.map((row) => ({ value: row.id, label: appointmentsMap.get(row.id) })),
      plans: plans.map((row) => ({ value: row.id, label: plansMap.get(row.id) })),
      medications: medications.map((row) => ({ value: row.id, label: medicationsMap.get(row.id) })),
      payers: payers.filter((row) => row.active !== false).map((row) => ({ value: row.id, label: payersMap.get(row.id) })),
      clientPayers: clientPayers.filter((row) => row.active !== false).map((row) => ({ value: row.id, label: clientPayersMap.get(row.id) })),
      incidents: incidents.map((row) => ({ value: row.id, label: incidentsMap.get(row.id) })),
      sitePages: sitePages.map((row) => ({ value: row.id, label: sitePagesMap.get(row.id) })),
      locations: locations.filter((row) => row.is_active !== false).map((row) => ({ value: row.id, label: locationsMap.get(row.id) })),
      blogPosts: blogPosts.map((row) => ({ value: row.id, label: blogPostsMap.get(row.id) })),
      webSessions: webSessions.map((row) => ({ value: row.id, label: webSessionsMap.get(row.id) })),
      roles: roles.filter((row) => row.active !== false).map((row) => ({ value: row.id, label: rolesMap.get(row.id) })),
      branches: branches.filter((row) => row.active !== false).map((row) => ({ value: row.id, label: branchesMap.get(row.id) })),
      leads: leads.map((row) => ({ value: row.id, label: leadsMap.get(row.id) })),
      navigationGroups: navigationGroups.map((row) => ({ value: row.id, label: navigationGroupsMap.get(row.id) }))
    }
  };
}
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function humanSafeValue(value) {
  if (typeof value === "string") return UUID_PATTERN.test(value.trim()) ? "Internal reference" : value;
  if (Array.isArray(value)) return value.map(humanSafeValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, humanSafeValue(item)]));
  }
  return value;
}

function displayValue(value, lookupName, lookups) {
  if (lookupName) return lookups[lookupName]?.get(value) || "Not assigned";
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  const safe = humanSafeValue(value);
  if (Array.isArray(safe)) return safe.join(", ") || "—";
  if (typeof safe === "object") return JSON.stringify(safe);
  return safe;
}

function formatRows(rows, definition, lookups) {
  return rows.map((row) => {
    const values = {};
    for (const [key, label, lookupName] of definition.columns) {
      values[label] = displayValue(row[key], lookupName, lookups);
    }
    return {
      key: row.id || row.profile_id || null,
      values,
      edit: Object.fromEntries((definition.fields || []).map((field) => [field.key, row[field.key] ?? null]))
    };
  });
}

export async function loginAdmin({ email, username, password }) {
  const loginEmail = String(email || username || "").trim();
  if (!loginEmail || !password) {
    const error = new Error("Email and password are required.");
    error.status = 400;
    throw error;
  }

  const authClient = createClient(env.supabaseUrl, env.supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const { data, error } = await authClient.auth.signInWithPassword({ email: loginEmail, password });
  if (error || !data?.session || !data?.user) {
    const next = new Error("Email or password is incorrect.");
    next.status = 401;
    throw next;
  }

  const access = await resolveCareAdminAccess(data.user.id);
  if (!access) {
    const next = new Error("This account does not have Serenity Admin access.");
    next.status = 403;
    throw next;
  }

  return {
    token: data.session.access_token,
    expiresAt: data.session.expires_at ? new Date(data.session.expires_at * 1000).toISOString() : null,
    user: sessionPayload(data.user, access)
  };
}

export function sessionPayload(user, careAdminOrAccess) {
  const access = careAdminOrAccess?.profile ? careAdminOrAccess : {
    profile: careAdminOrAccess.profile,
    roles: careAdminOrAccess.roles,
    permissions: careAdminOrAccess.permissions
  };
  const profile = access.profile;
  const displayName = [profile.preferred_name || profile.first_name, profile.last_name].filter(Boolean).join(" ").trim();
  return {
    email: user.email || "",
    displayName: displayName || user.email || "Serenity Admin",
    employeeNumber: profile.employee_number || "",
    jobTitle: profile.job_title || "",
    status: profile.status,
    roles: (access.roles || []).map((role) => ({ code: role.code, name: role.name })),
    permissions: [...(access.permissions || [])].sort()
  };
}

export function resourceCatalog(careAdmin) {
  return Object.entries(RESOURCE_DEFINITIONS)
    .filter(([, definition]) => visibleResource(definition, careAdmin))
    .map(([key, definition]) => {
      const actions = allowedResourceActions(careAdmin, key, definition);
      return {
        key,
        label: definition.label,
        group: definition.group,
        fields: definition.fields || [],
        createFields: definition.createFields || definition.fields || [],
        actions,
        canCreate: canCreateResource(careAdmin, key, definition),
        canEdit: actions.includes("edit")
      };
    });
}

export async function resourceRows(careAdmin, resourceKey, options = {}) {
  const definition = RESOURCE_DEFINITIONS[resourceKey];
  if (!definition) {
    const error = new Error("Unknown admin resource.");
    error.status = 404;
    throw error;
  }
  if (!visibleResource(definition, careAdmin)) {
    const error = new Error("You do not have permission to view this area.");
    error.status = 403;
    throw error;
  }

  const [rows, lookups] = await Promise.all([
    selectRows(careAdmin.client, definition.table, { orderBy: definition.orderBy, ascending: false, limit: options.limit || 200 }),
    buildLookups(careAdmin.client)
  ]);

  const choiceSources = new Set([
    ...(definition.fields || []).map((field) => field.source).filter(Boolean),
    ...(definition.createFields || []).map((field) => field.source).filter(Boolean),
    ...(definition.actionChoices || [])
  ]);
  return {
    resource: {
      key: resourceKey,
      label: definition.label,
      group: definition.group,
      fields: definition.fields || [],
      createFields: definition.createFields || definition.fields || [],
      actions: allowedResourceActions(careAdmin, resourceKey, definition),
      canCreate: canCreateResource(careAdmin, resourceKey, definition),
      canEdit: allowedResourceActions(careAdmin, resourceKey, definition).includes("edit")
    },
    columns: definition.columns.map(([, label]) => label),
    rows: formatRows(rows, definition, lookups),
    choices: Object.fromEntries([...choiceSources].map((source) => [source, lookups.choices[source] || []]))
  };
}

function taskPayload(body = {}) {
  const reminder = Number(body.reminder_minutes_before ?? 30);
  return {
    p_task: body.key || body.id || null,
    p_client: body.client_id || null,
    p_assigned_profile: body.assigned_profile_id || null,
    p_title: String(body.title || "").trim(),
    p_details: String(body.details || "").trim() || null,
    p_task_type: String(body.task_type || "general").trim() || "general",
    p_priority: String(body.priority || "normal").trim().toLowerCase(),
    p_starts_at: body.starts_at || null,
    p_due_at: body.due_at || null,
    p_patient_visible: body.patient_visible === true || body.patient_visible === "true",
    p_reminder_enabled: body.reminder_enabled !== false && body.reminder_enabled !== "false",
    p_reminder_minutes_before: [Number.isFinite(reminder) ? Math.max(0, Math.trunc(reminder)) : 30]
  };
}

export async function createResource(careAdmin, resourceKey, body) {
  const definition = RESOURCE_DEFINITIONS[resourceKey];
  if (!definition || !canCreateResource(careAdmin, resourceKey, definition) || !visibleResource(definition, careAdmin)) {
    const error = new Error("Creation is not available for this area.");
    error.status = 405;
    throw error;
  }

  if (resourceKey === "tasks") {
    const { data, error } = await careAdmin.client.rpc("care_save_task", taskPayload(body));
    if (error) throw error;
    return { key: data };
  }

  if (resourceKey === "appointments") {
    const { data, error } = await careAdmin.client.rpc("care_create_appointment_mobile", {
      p_client: body.client_id,
      p_services: [body.service_id],
      p_starts_at: body.starts_at,
      p_ends_at: body.ends_at,
      p_callback: body.callback_request_id || null,
      p_notes: String(body.notes || "").trim() || null
    });
    if (error) throw error;
    return { key: data };
  }

  if (resourceKey === "visits") {
    const { data, error } = await careAdmin.client.rpc("care_create_visit_multi", {
      p_client: body.client_id,
      p_services: [body.service_id],
      p_caregiver: body.caregiver_id || null,
      p_starts_at: body.starts_at,
      p_ends_at: body.ends_at
    });
    if (error) throw error;
    return { key: data };
  }

  if (resourceKey === "callbacks") {
    const { data, error } = await careAdmin.client.rpc("care_create_callback_request_v2", {
      p_care_client: body.care_client_id || null,
      p_full_name: String(body.full_name || "").trim(),
      p_phone: String(body.phone || "").trim(),
      p_email: String(body.email || "").trim().toLowerCase(),
      p_preferred_contact_method: String(body.preferred_contact_method || "phone").trim(),
      p_preferred_contact_time: String(body.preferred_contact_time || "").trim() || null,
      p_service_interest: String(body.service_interest || "").trim(),
      p_service: body.service_id,
      p_county: String(body.county || "").trim() || null,
      p_message: String(body.message || "").trim() || null
    });
    if (error) throw error;
    return { key: data?.id || data };
  }

  if (resourceKey === "clients") {
    const { data, error } = await careAdmin.client.rpc("care_create_intake_client", {
      p_full_name: String(body.full_name || "").trim(),
      p_phone: String(body.phone || "").trim(),
      p_email: String(body.email || "").trim().toLowerCase()
    });
    if (error) throw error;
    return { key: data };
  }

  if (definition.directManage) {
    if (!hasAnyPermission(careAdmin, definition.managePermissions || definition.permissions || [])) {
      const denied = new Error("You do not have permission to create records in this area.");
      denied.status = 403;
      throw denied;
    }
    const allowed = new Set((definition.fields || []).map((field) => field.key));
    const values = Object.fromEntries(Object.entries(body || {}).filter(([field]) => allowed.has(field)));
    if (definition.autoOrganization) values.organization_id = careAdmin.profile.organization_id;
    if (definition.autoBusinessProfile) {
      const { data: organization, error: organizationError } = await careAdmin.client
        .from("care_organizations")
        .select("business_profile_id")
        .eq("id", careAdmin.profile.organization_id)
        .single();
      if (organizationError) throw organizationError;
      values[definition.autoBusinessProfile] = organization.business_profile_id;
    }
    if (definition.autoCreatedBy) values[definition.autoCreatedBy] = careAdmin.user.id;
    if (definition.autoUpdatedBy) values[definition.autoUpdatedBy] = careAdmin.user.id;
    const { data, error } = await careAdmin.client.from(definition.table).insert(values).select().single();
    if (error) throw error;
    return { key: data.id || data.profile_id || null };
  }

  const error = new Error("Creation for this area uses its dedicated Serenity workflow.");
  error.status = 405;
  throw error;
}

export async function updateResource(careAdmin, resourceKey, key, body) {
  const definition = RESOURCE_DEFINITIONS[resourceKey];
  if (!definition || !visibleResource(definition, careAdmin)) {
    const error = new Error("You do not have permission to update this area.");
    error.status = 403;
    throw error;
  }

  if (resourceKey === "tasks") {
    const { data, error } = await careAdmin.client.rpc("care_save_task", taskPayload({ ...body, key }));
    if (error) throw error;
    return { key: data || key };
  }

  if (resourceKey === "clients") {
    if (!hasAnyPermission(careAdmin, ["clients.manage"])) {
      const error = new Error("You do not have permission to edit patients.");
      error.status = 403;
      throw error;
    }
    const allowed = new Set((definition.fields || []).map((field) => field.key));
    const values = Object.fromEntries(Object.entries(body || {}).filter(([field]) => allowed.has(field)));
    values.updated_at = new Date().toISOString();
    const { data, error } = await careAdmin.client.from("care_clients").update(values).eq("id", key).select().single();
    if (error) throw error;
    return { key: data.id };
  }

  if (definition.directManage) {
    if (!hasAnyPermission(careAdmin, definition.managePermissions || definition.permissions || [])) {
      const denied = new Error("You do not have permission to edit records in this area.");
      denied.status = 403;
      throw denied;
    }
    const allowed = new Set((definition.fields || []).map((field) => field.key));
    const values = Object.fromEntries(Object.entries(body || {}).filter(([field]) => allowed.has(field)));
    if (definition.autoUpdatedBy) values[definition.autoUpdatedBy] = careAdmin.user.id;
    const { data, error } = await careAdmin.client.from(definition.table).update(values).eq("id", key).select().single();
    if (error) throw error;
    return { key: data.id || key };
  }

  const error = new Error("Updates for this area use its dedicated Serenity workflow.");
  error.status = 405;
  throw error;
}

export async function deleteResource(careAdmin, resourceKey, key) {
  const definition = RESOURCE_DEFINITIONS[resourceKey];
  if (!definition || !definition.directManage || !definition.allowDelete || !visibleResource(definition, careAdmin)) {
    const error = new Error("Deletion is not available for this area.");
    error.status = 405;
    throw error;
  }
  if (!hasAnyPermission(careAdmin, definition.managePermissions || definition.permissions || [])) {
    const error = new Error("You do not have permission to delete records in this area.");
    error.status = 403;
    throw error;
  }
  const { error } = await careAdmin.client.from(definition.table).delete().eq("id", key);
  if (error) throw error;
  return { key };
}

export async function resourceAction(careAdmin, resourceKey, key, action, body = {}) {
  if (!RESOURCE_DEFINITIONS[resourceKey] || !visibleResource(RESOURCE_DEFINITIONS[resourceKey], careAdmin)) {
    const error = new Error("You do not have permission to perform this action.");
    error.status = 403;
    throw error;
  }

  if (resourceKey === "tasks" && ["start", "complete", "decline"].includes(action)) {
    if (!hasAnyPermission(careAdmin, ["tasks.manage", "tasks.manage_assigned", "tasks.complete"])) { const error = new Error("You do not have permission to update tasks."); error.status = 403; throw error; }
    const status = action === "start" ? "in_progress" : action === "complete" ? "completed" : "declined";
    const { error } = await careAdmin.client.rpc("care_complete_task", {
      p_task: key,
      p_status: status,
      p_note: String(body.note || "").trim() || null
    });
    if (error) throw error;
    return { key, status };
  }

  if (resourceKey === "callbacks" && action === "callback-status") {
    if (!hasAnyPermission(careAdmin, ["clients.manage", "schedules.manage"])) { const denied = new Error("You do not have permission to update callbacks."); denied.status = 403; throw denied; }
    const { error } = await careAdmin.client.rpc("care_update_callback_mobile", {
      p_callback: key,
      p_status: body.status || "contacted",
      p_follow_up_at: body.follow_up_at || null,
      p_outcome: body.outcome || null,
      p_resolution_notes: body.resolution_notes || null,
      p_mark_contacted: body.mark_contacted !== false
    });
    if (error) throw error;
    return { key, status: body.status || "contacted" };
  }

  if (resourceKey === "appointments" && action === "assign") {
    if (!hasAnyPermission(careAdmin, ["schedules.manage"])) { const denied = new Error("You do not have permission to assign appointments."); denied.status = 403; throw denied; }
    const { error } = await careAdmin.client.rpc("care_assign_appointment_caregiver", {
      p_request: key,
      p_caregiver: body.caregiver_id || null
    });
    if (error) throw error;
    return { key };
  }

  if (resourceKey === "visits" && action === "assign") {
    if (!hasAnyPermission(careAdmin, ["schedules.manage"])) { const denied = new Error("You do not have permission to assign visits."); denied.status = 403; throw denied; }
    const { error } = await careAdmin.client.rpc("care_assign_visit_caregiver", {
      p_visit: key,
      p_caregiver: body.caregiver_id || null
    });
    if (error) throw error;
    return { key };
  }

  const error = new Error("This action is not available for the selected area.");
  error.status = 405;
  throw error;
}

function countBy(rows, key) {
  return rows.reduce((result, row) => {
    const value = String(row[key] ?? "Unknown").trim() || "Unknown";
    result[value] = (result[value] || 0) + 1;
    return result;
  }, {});
}

function dayKey(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 10);
}

function recentTrend(tasks, visits, days = 14) {
  const output = [];
  const now = new Date();
  for (let index = days - 1; index >= 0; index -= 1) {
    const date = new Date(now);
    date.setUTCHours(0, 0, 0, 0);
    date.setUTCDate(date.getUTCDate() - index);
    const key = date.toISOString().slice(0, 10);
    output.push({
      date: key,
      tasks: tasks.filter((row) => dayKey(row.created_at) === key).length,
      visits: visits.filter((row) => dayKey(row.starts_at) === key).length
    });
  }
  return output;
}

export async function controlCenter(careAdmin) {
  const client = careAdmin.client;
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const tomorrow = new Date(now);
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const next48 = new Date(now.getTime() + 48 * 60 * 60 * 1000);
  const next30 = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

  const [tasks, visits, clients, profiles, caregivers, appointments, callbacks, incidents, invoices, medications, credentials] = await Promise.all([
    optionalRows(client, "care_tasks", { orderBy: "created_at", limit: 500 }),
    optionalRows(client, "care_visits", { orderBy: "starts_at", limit: 500 }),
    optionalRows(client, "care_clients", { orderBy: "created_at", limit: 500 }),
    optionalRows(client, "care_profiles", { orderBy: "created_at", limit: 500 }),
    optionalRows(client, "care_caregivers", { orderBy: "created_at", limit: 500 }),
    optionalRows(client, "appointment_requests", { orderBy: "created_at", limit: 500 }),
    optionalRows(client, "callback_requests", { orderBy: "created_at", limit: 500 }),
    optionalRows(client, "care_incidents", { orderBy: "occurred_at", limit: 500 }),
    optionalRows(client, "care_invoices", { orderBy: "created_at", limit: 500 }),
    optionalRows(client, "care_medication_orders", { orderBy: "created_at", limit: 500 }),
    optionalRows(client, "care_credentials", { orderBy: "expires_on", limit: 500 })
  ]);

  const lookups = await buildLookups(client);
  const isOpenTask = (row) => !["completed", "declined", "cancelled"].includes(row.status);
  const openTasks = tasks.filter(isOpenTask);
  const overdueTasks = openTasks.filter((row) => row.due_at && new Date(row.due_at) < now);
  const todayVisits = visits.filter((row) => dayKey(row.starts_at) === today);
  const unassignedVisits = visits.filter((row) => !row.caregiver_id && new Date(row.starts_at) >= now && new Date(row.starts_at) <= next48 && !["cancelled", "complete", "missed"].includes(row.status));
  const pendingAppointments = appointments.filter((row) => ["draft", "pending", "awaiting_approval", "awaiting_confirmation", "rescheduling_requested"].includes(row.status));
  const openCallbacks = callbacks.filter((row) => !["completed", "closed", "cancelled", "resolved"].includes(String(row.status || "").toLowerCase()));
  const openIncidents = incidents.filter((row) => !["resolved", "reported_external"].includes(row.status));
  const highIncidents = openIncidents.filter((row) => ["high", "critical"].includes(row.severity));
  const activeClients = clients.filter((row) => ["active", "intake"].includes(row.status));
  const activeStaff = profiles.filter((row) => row.status === "active");
  const activeCaregivers = caregivers.filter((row) => row.active !== false);
  const openInvoices = invoices.filter((row) => ["issued", "partial", "overdue"].includes(row.status));
  const outstandingBalance = openInvoices.reduce((sum, row) => sum + Number(row.balance || 0), 0);
  const expiringCredentials = credentials.filter((row) => row.expires_on && new Date(`${row.expires_on}T23:59:59Z`) >= now && new Date(`${row.expires_on}T23:59:59Z`) <= next30);

  const workQueue = [...openTasks]
    .sort((a, b) => {
      const aDue = a.due_at ? new Date(a.due_at).getTime() : Number.MAX_SAFE_INTEGER;
      const bDue = b.due_at ? new Date(b.due_at).getTime() : Number.MAX_SAFE_INTEGER;
      return aDue - bDue;
    })
    .slice(0, 12)
    .map((row) => ({
      key: row.id,
      task: row.title,
      patient: lookups.clients.get(row.client_id) || "General",
      assignedTo: lookups.profiles.get(row.assigned_profile_id) || "Unassigned",
      priority: row.priority,
      due: row.due_at,
      status: row.status,
      overdue: Boolean(row.due_at && new Date(row.due_at) < now)
    }));

  const schedule = [...todayVisits]
    .sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at))
    .slice(0, 12)
    .map((row) => ({
      key: row.id,
      patient: lookups.clients.get(row.client_id) || "Patient",
      service: lookups.services.get(row.service_id) || "Service",
      caregiver: lookups.profiles.get(row.caregiver_id) || "Unassigned",
      startsAt: row.starts_at,
      endsAt: row.ends_at,
      status: row.status
    }));

  const attention = [
    overdueTasks.length ? { level: "danger", label: "Overdue tasks", count: overdueTasks.length, resource: "tasks" } : null,
    unassignedVisits.length ? { level: "warning", label: "Unassigned visits in the next 48 hours", count: unassignedVisits.length, resource: "visits" } : null,
    highIncidents.length ? { level: "danger", label: "High or critical open incidents", count: highIncidents.length, resource: "incidents" } : null,
    pendingAppointments.length ? { level: "info", label: "Appointments awaiting action", count: pendingAppointments.length, resource: "appointments" } : null,
    openCallbacks.length ? { level: "info", label: "Callbacks still open", count: openCallbacks.length, resource: "callbacks" } : null,
    expiringCredentials.length ? { level: "warning", label: "Credentials expiring within 30 days", count: expiringCredentials.length, resource: "credentials" } : null
  ].filter(Boolean);

  return {
    generatedAt: new Date().toISOString(),
    metrics: {
      openTasks: openTasks.length,
      overdueTasks: overdueTasks.length,
      todayVisits: todayVisits.length,
      unassignedVisits: unassignedVisits.length,
      pendingAppointments: pendingAppointments.length,
      activePatients: activeClients.length,
      activeStaff: activeStaff.length,
      activeCaregivers: activeCaregivers.length,
      openCallbacks: openCallbacks.length,
      openIncidents: openIncidents.length,
      activeMedications: medications.filter((row) => row.active !== false).length,
      openInvoices: openInvoices.length,
      outstandingBalance
    },
    charts: {
      taskStatus: countBy(tasks, "status"),
      taskPriority: countBy(openTasks, "priority"),
      visitStatus: countBy(visits, "status"),
      appointmentStatus: countBy(appointments, "status"),
      incidentSeverity: countBy(incidents, "severity"),
      patientStatus: countBy(clients, "status"),
      trend: recentTrend(tasks, visits, 14)
    },
    workQueue,
    schedule,
    attention,
    tomorrow: tomorrow.toISOString().slice(0, 10)
  };
}

export async function staffAccountOptions(careAdmin) {
  if (!hasAnyPermission(careAdmin, ["users.manage"])) {
    const error = new Error("You do not have permission to manage staff accounts.");
    error.status = 403;
    throw error;
  }

  const [roles, departments, profiles] = await Promise.all([
    selectRows(careAdmin.client, "care_roles", { columns: "id,code,name,active", orderBy: "name", ascending: true, limit: 500 }),
    optionalRows(careAdmin.client, "care_departments", { columns: "id,code,name,active", orderBy: "name", ascending: true, limit: 500 }),
    selectRows(careAdmin.client, "care_profiles", { columns: "id,employee_number,first_name,last_name,preferred_name,status", orderBy: "last_name", ascending: true, limit: 500 })
  ]);

  return {
    roles: roles.filter((row) => row.active !== false).map((row) => ({ value: row.id, label: [row.name, row.code].filter(Boolean).join(" — ") })),
    departments: departments.filter((row) => row.active !== false).map((row) => ({ value: row.id, label: [row.code, row.name].filter(Boolean).join(" — ") })),
    supervisors: profiles.filter((row) => row.status === "active").map((row) => ({ value: row.id, label: profileLabel(row) }))
  };
}
