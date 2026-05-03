-- =========================================================
-- Serenity Care Service Admin Views
-- Purpose:
-- Feed Gentelella admin dashboard from the same Serenity DB.
-- Safe to re-run.
-- =========================================================

create or replace view public.v_admin_dashboard_counts as
select
  (select count(*) from public.lead_requests) as total_leads,
  (select count(*) from public.lead_requests where status in ('new', 'pending')) as open_leads,
  (select count(*) from public.appointment_requests) as total_appointments,
  (select count(*) from public.appointment_requests where status in ('pending', 'confirmed', 'rescheduled')) as open_appointments,
  (select count(*) from public.contact_form_submissions) as total_contact_messages,
  (select count(*) from public.contact_form_submissions where status = 'new') as unread_contact_messages,
  (select count(*) from public.conversation_sessions) as total_conversations,
  (select count(*) from public.conversation_sessions where status = 'active') as active_conversations,
  (select count(*) from public.blog_posts where is_active = true) as active_blog_posts,
  (select count(*) from public.faqs where is_active = true) as active_faqs,
  (select count(*) from public.service_pricing where is_active = true) as active_pricing_rows,
  (select count(*) from public.services where is_active = true) as active_services;


create or replace view public.v_admin_recent_leads as
select
  id,
  slug,
  full_name,
  phone,
  email,
  preferred_contact_method,
  preferred_contact_time,
  service_interest,
  county,
  message,
  status,
  assigned_to,
  created_at,
  updated_at
from public.lead_requests
order by created_at desc;


create or replace view public.v_admin_recent_appointments as
select
  id,
  slug,
  full_name,
  phone,
  email,
  desired_service,
  desired_datetime_text,
  location_preference,
  notes,
  status,
  created_at,
  updated_at
from public.appointment_requests
order by created_at desc;


create or replace view public.v_admin_recent_contact_messages as
select
  id,
  slug,
  first_name,
  last_name,
  full_name,
  email,
  subject,
  message,
  status,
  created_at,
  updated_at
from public.contact_form_submissions
order by created_at desc;


create or replace view public.v_admin_recent_conversations as
select
  cs.id,
  cs.session_token,
  cs.user_name,
  cs.user_phone,
  cs.user_email,
  cs.channel,
  cs.status,
  cs.location_guess,
  cs.last_intent,
  cs.risk_level,
  cs.started_at,
  cs.last_message_at,
  cs.closed_at,
  cs.created_at,
  cs.updated_at,
  coalesce(cm.message_count, 0) as message_count,
  latest.latest_message_text,
  latest.latest_message_role,
  latest.latest_message_at
from public.conversation_sessions cs
left join (
  select
    session_id,
    count(*) as message_count
  from public.conversation_messages
  group by session_id
) cm on cm.session_id = cs.id
left join lateral (
  select
    message_text as latest_message_text,
    role as latest_message_role,
    created_at as latest_message_at
  from public.conversation_messages m
  where m.session_id = cs.id
  order by created_at desc
  limit 1
) latest on true
order by cs.last_message_at desc;


create or replace view public.v_admin_conversation_messages as
select
  m.id,
  m.session_id,
  s.session_token,
  s.user_name,
  s.user_phone,
  s.user_email,
  m.role,
  m.message_text,
  m.message_json,
  m.intent_detected,
  m.confidence_score,
  m.risk_flags,
  m.created_at
from public.conversation_messages m
join public.conversation_sessions s on s.id = m.session_id
order by m.created_at asc;


create or replace view public.v_admin_services as
select
  id,
  slug,
  name,
  short_description,
  long_description,
  icon_path,
  image_path,
  href,
  false as is_featured,
  is_active,
  sort_order,
  created_at,
  updated_at
from public.services
order by sort_order asc, name asc;

create or replace view public.v_admin_service_pricing as
select
  sp.id,
  null::text as slug,
  sp.service_id,
  s.slug as service_slug,
  s.name as service_name,
  sp.pricing_label,
  sp.pricing_display,
  sp.min_price as price_min,
  sp.max_price as price_max,
  sp.pricing_unit as billing_unit,
  sp.disclaimer_text as note,
  sp.is_active,
  0 as sort_order,
  sp.created_at,
  sp.updated_at
from public.service_pricing sp
left join public.services s on s.id = sp.service_id
order by s.name asc, sp.pricing_label asc;


create or replace view public.v_admin_blog_posts as
select
  id,
  slug,
  title,
  excerpt,
  post_date_label,
  author_name,
  comments_label,
  href,
  categories,
  tags,
  is_featured,
  is_active,
  sort_order,
  created_at,
  updated_at
from public.blog_posts
order by created_at desc;


create or replace view public.v_admin_faqs as
select
  id,
  slug,
  question,
  answer_guidance,
  topic,
  priority,
  is_active,
  sort_order,
  created_at,
  updated_at
from public.faqs
order by priority desc, sort_order asc, question asc;


create or replace view public.v_admin_monthly_request_stats as
select
  date_trunc('month', created_at)::date as month_start,
  to_char(date_trunc('month', created_at), 'Mon YYYY') as month_label,
  count(*) filter (where source_type = 'lead') as lead_count,
  count(*) filter (where source_type = 'appointment') as appointment_count,
  count(*) filter (where source_type = 'contact') as contact_count,
  count(*) as total_count
from (
  select created_at, 'lead' as source_type from public.lead_requests
  union all
  select created_at, 'appointment' as source_type from public.appointment_requests
  union all
  select created_at, 'contact' as source_type from public.contact_form_submissions
) x
group by date_trunc('month', created_at)
order by month_start desc;


create or replace view public.v_admin_status_breakdown as
select
  'lead' as source_type,
  status,
  count(*) as total
from public.lead_requests
group by status

union all

select
  'appointment' as source_type,
  status,
  count(*) as total
from public.appointment_requests
group by status

union all

select
  'contact' as source_type,
  status,
  count(*) as total
from public.contact_form_submissions
group by status

union all

select
  'conversation' as source_type,
  status,
  count(*) as total
from public.conversation_sessions
group by status;


create or replace view public.v_admin_activity_feed as
select
  id,
  'lead' as activity_type,
  coalesce(full_name, 'Website visitor') as title,
  coalesce(service_interest, message, 'New lead request') as description,
  status,
  created_at
from public.lead_requests

union all

select
  id,
  'appointment' as activity_type,
  coalesce(full_name, 'Website visitor') as title,
  coalesce(desired_service, notes, 'New appointment request') as description,
  status,
  created_at
from public.appointment_requests

union all

select
  id,
  'contact' as activity_type,
  coalesce(full_name, email, 'Website visitor') as title,
  coalesce(subject, message, 'New contact form message') as description,
  status,
  created_at
from public.contact_form_submissions

union all

select
  id,
  'conversation' as activity_type,
  coalesce(user_name, user_email, user_phone, 'Assistant visitor') as title,
  coalesce(last_intent, 'Assistant conversation') as description,
  status,
  last_message_at as created_at
from public.conversation_sessions

order by created_at desc;