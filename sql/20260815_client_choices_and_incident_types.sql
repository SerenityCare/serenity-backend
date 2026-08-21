begin;

create table if not exists public.care_incident_types (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.care_organizations(id) on delete cascade,
  code text not null,
  name text not null,
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint care_incident_types_code_not_blank check (btrim(code) <> ''),
  constraint care_incident_types_name_not_blank check (btrim(name) <> ''),
  constraint care_incident_types_organization_code_key unique (organization_id, code)
);

create index if not exists care_incident_types_active_order_idx
  on public.care_incident_types (organization_id, active, sort_order, name);

insert into public.care_incident_types (organization_id, code, name)
select distinct
  i.organization_id,
  lower(trim(both '_' from regexp_replace(i.incident_type, '[^a-zA-Z0-9]+', '_', 'g'))),
  i.incident_type
from public.care_incidents i
where nullif(btrim(i.incident_type), '') is not null
on conflict (organization_id, code) do nothing;

alter table public.care_incident_types enable row level security;

drop policy if exists care_incident_types_org_read on public.care_incident_types;
create policy care_incident_types_org_read
on public.care_incident_types
for select
to authenticated
using (
  exists (
    select 1
    from public.care_profiles p
    where p.id = auth.uid()
      and p.organization_id = care_incident_types.organization_id
      and p.status = 'active'
  )
);

drop policy if exists care_incident_types_manage on public.care_incident_types;
create policy care_incident_types_manage
on public.care_incident_types
for all
to authenticated
using (
  exists (
    select 1
    from public.care_profiles p
    join public.care_user_roles ur on ur.profile_id = p.id
    join public.care_role_permissions rp on rp.role_id = ur.role_id
    where p.id = auth.uid()
      and p.organization_id = care_incident_types.organization_id
      and p.status = 'active'
      and (ur.expires_at is null or ur.expires_at > now())
      and rp.permission_code = 'incidents.manage'
  )
)
with check (
  exists (
    select 1
    from public.care_profiles p
    join public.care_user_roles ur on ur.profile_id = p.id
    join public.care_role_permissions rp on rp.role_id = ur.role_id
    where p.id = auth.uid()
      and p.organization_id = care_incident_types.organization_id
      and p.status = 'active'
      and (ur.expires_at is null or ur.expires_at > now())
      and rp.permission_code = 'incidents.manage'
  )
);

revoke all on public.care_incident_types from anon;
grant select, insert, update, delete on public.care_incident_types to authenticated;

drop function if exists public.care_client_choices(text[]);
create function public.care_client_choices(
  p_statuses text[] default array['active', 'intake']::text[]
)
returns table (
  id uuid,
  client_number text,
  legal_first_name text,
  legal_last_name text,
  preferred_name text,
  status text,
  risk_level text,
  city text,
  state text,
  email text,
  phone text,
  portal_profile_id uuid,
  source_client_ids uuid[],
  created_at timestamptz
)
language plpgsql
security definer
set search_path = public, auth
as $function$
declare
  actor_organization uuid;
  can_read_all boolean;
begin
  select p.organization_id
  into actor_organization
  from public.care_profiles p
  where p.id = auth.uid()
    and p.status = 'active';

  if actor_organization is null then
    raise exception 'Authentication required';
  end if;

  select exists (
    select 1
    from public.care_user_roles ur
    join public.care_role_permissions rp on rp.role_id = ur.role_id
    where ur.profile_id = auth.uid()
      and (ur.expires_at is null or ur.expires_at > now())
      and rp.permission_code = any (
        array[
          'clients.read_all',
          'clients.manage',
          'schedules.manage',
          'visits.create',
          'incidents.manage',
          'clinical.manage',
          'users.manage'
        ]::text[]
      )
  ) into can_read_all;

  return query
  with eligible as (
    select c.*,
      case
        when c.portal_profile_id is not null
          then 'profile:' || c.portal_profile_id::text
        when nullif(lower(btrim(c.email)), '') is not null
          then 'email:' || lower(btrim(c.email))
        when nullif(regexp_replace(coalesce(c.phone, ''), '[^0-9+]', '', 'g'), '') is not null
          then 'phone:' || regexp_replace(c.phone, '[^0-9+]', '', 'g')
        else 'client:' || c.id::text
      end as identity_key,
      case
        when c.portal_profile_id is not null then 0
        when c.status = 'active' then 1
        when c.status = 'intake' then 2
        else 3
      end as identity_priority
    from public.care_clients c
    left join public.care_profiles linked_profile
      on linked_profile.id = c.portal_profile_id
    where c.organization_id = actor_organization
      and (p_statuses is null or c.status = any (p_statuses))
      and (
        can_read_all
        or c.portal_profile_id = auth.uid()
        or exists (
          select 1
          from public.care_visits v
          where v.client_id = c.id
            and v.caregiver_id = auth.uid()
        )
        or exists (
          select 1
          from public.care_client_contacts cc
          where cc.client_id = c.id
            and cc.portal_profile_id = auth.uid()
            and cc.active
        )
      )
      and (
        c.portal_profile_id is null
        or linked_profile.identity_type = 'client'
      )
      and not exists (
        select 1
        from auth.users u
        join public.care_profiles staff_profile on staff_profile.id = u.id
        where c.portal_profile_id is null
          and staff_profile.organization_id = c.organization_id
          and staff_profile.identity_type <> 'client'
          and (
            (
              nullif(lower(btrim(c.email)), '') is not null
              and lower(btrim(u.email)) = lower(btrim(c.email))
            )
            or (
              nullif(regexp_replace(coalesce(c.phone, ''), '[^0-9+]', '', 'g'), '') is not null
              and regexp_replace(coalesce(staff_profile.phone, ''), '[^0-9+]', '', 'g') =
                  regexp_replace(c.phone, '[^0-9+]', '', 'g')
            )
          )
      )
  ), ranked as (
    select e.*,
      array_agg(e.id) over (partition by e.identity_key) as source_client_ids,
      row_number() over (
        partition by e.identity_key
        order by e.identity_priority, e.created_at, e.id
      ) as identity_rank
    from eligible e
  )
  select
    r.id,
    r.client_number,
    r.legal_first_name,
    r.legal_last_name,
    r.preferred_name,
    r.status,
    r.risk_level,
    r.city,
    r.state,
    r.email,
    r.phone,
    r.portal_profile_id,
    r.source_client_ids,
    r.created_at
  from ranked r
  where r.identity_rank = 1
  order by r.legal_last_name, r.legal_first_name, r.client_number;
end;
$function$;

revoke all on function public.care_client_choices(text[]) from public, anon;
grant execute on function public.care_client_choices(text[]) to authenticated;

commit;
