create extension if not exists pgcrypto;

create table if not exists public.studies (
 id uuid primary key default gen_random_uuid(), name text not null,
 slug text not null unique check (slug ~ '^[a-z0-9-]{4,60}$'),
 owner_uid uuid not null, created_at timestamptz not null default now()
);
create table if not exists public.participants (
 id uuid primary key default gen_random_uuid(), study_id uuid not null references public.studies(id) on delete cascade,
 name text not null, access_code_hash text not null, claimed_by uuid, created_at timestamptz not null default now(), unique(study_id,name)
);
create table if not exists public.responses (
 id uuid primary key default gen_random_uuid(), study_id uuid not null references public.studies(id) on delete cascade,
 respondent_id uuid not null references public.participants(id) on delete cascade,
 target_id uuid not null references public.participants(id) on delete cascade,
 stage smallint not null check(stage between 1 and 3), question_key text not null, answer text not null,
 updated_at timestamptz not null default now(), unique(respondent_id,target_id,stage,question_key)
);
create table if not exists public.ai_reports (
 id uuid primary key default gen_random_uuid(), study_id uuid not null references public.studies(id) on delete cascade,
 target_id uuid not null references public.participants(id) on delete cascade,
 content text not null, model text, created_at timestamptz not null default now()
);
create index if not exists responses_study_idx on public.responses(study_id);
create index if not exists responses_relation_idx on public.responses(respondent_id,target_id);
create index if not exists participants_claim_idx on public.participants(claimed_by);
create index if not exists ai_reports_target_idx on public.ai_reports(study_id,target_id,created_at desc);

alter table public.studies enable row level security;
alter table public.participants enable row level security;
alter table public.responses enable row level security;
alter table public.ai_reports enable row level security;

create or replace function public.has_study_access(p_study uuid)
returns boolean language sql stable security definer set search_path=public as $$
 select exists(select 1 from studies s where s.id=p_study and s.owner_uid=auth.uid())
 or exists(select 1 from participants p where p.study_id=p_study and p.claimed_by=auth.uid());
$$;
create or replace function public.is_study_owner(p_study uuid)
returns boolean language sql stable security definer set search_path=public as $$
 select exists(select 1 from studies s where s.id=p_study and s.owner_uid=auth.uid());
$$;

drop policy if exists studies_select on public.studies;
create policy studies_select on public.studies for select to authenticated using(public.has_study_access(id));
drop policy if exists participants_select on public.participants;
create policy participants_select on public.participants for select to authenticated using(public.has_study_access(study_id));
drop policy if exists responses_select on public.responses;
create policy responses_select on public.responses for select to authenticated using(public.has_study_access(study_id));
drop policy if exists responses_insert on public.responses;
create policy responses_insert on public.responses for insert to authenticated with check(
 public.has_study_access(study_id)
 and exists(select 1 from participants p where p.id=respondent_id and p.study_id=study_id and p.claimed_by=auth.uid())
 and exists(select 1 from participants t where t.id=target_id and t.study_id=study_id)
);
drop policy if exists responses_update on public.responses;
create policy responses_update on public.responses for update to authenticated
 using(exists(select 1 from participants p where p.id=respondent_id and p.claimed_by=auth.uid()))
 with check(exists(select 1 from participants p where p.id=respondent_id and p.claimed_by=auth.uid()));
drop policy if exists reports_select on public.ai_reports;
create policy reports_select on public.ai_reports for select to authenticated using(public.has_study_access(study_id));

create or replace function public.get_public_study(p_slug text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare s studies%rowtype;
begin
 select * into s from studies where slug=lower(trim(p_slug));
 if not found then return jsonb_build_object('study',null,'participants','[]'::jsonb); end if;
 return jsonb_build_object(
  'study',jsonb_build_object('id',s.id,'name',s.name,'slug',s.slug),
  'participants',(select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.name) order by p.created_at),'[]'::jsonb) from participants p where p.study_id=s.id)
 );
end $$;

create or replace function public.create_study(p_name text,p_slug text,p_people text[])
returns jsonb language plpgsql security definer set search_path=public as $$
declare sid uuid; person text; code text; codes jsonb='[]'::jsonb;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 if coalesce(array_length(p_people,1),0)<2 then raise exception 'Minimum 2 participants'; end if;
 insert into studies(name,slug,owner_uid) values(trim(p_name),lower(trim(p_slug)),auth.uid()) returning id into sid;
 foreach person in array p_people loop
  person:=trim(person);
  if person<>'' then
   code:=lpad((floor(random()*1000000))::int::text,6,'0');
   insert into participants(study_id,name,access_code_hash) values(sid,person,crypt(code,gen_salt('bf')));
   codes:=codes||jsonb_build_array(jsonb_build_object('name',person,'code',code));
  end if;
 end loop;
 return jsonb_build_object('study_id',sid,'codes',codes);
end $$;

create or replace function public.claim_participant(p_slug text,p_participant_id uuid,p_code text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare rec participants%rowtype;
begin
 if auth.uid() is null then return jsonb_build_object('ok',false,'message','Brak sesji.'); end if;
 select pt.* into rec from participants pt join studies s on s.id=pt.study_id
 where pt.id=p_participant_id and s.slug=lower(trim(p_slug));
 if not found then return jsonb_build_object('ok',false,'message','Nie znaleziono uczestnika.'); end if;
 if rec.access_code_hash<>crypt(p_code,rec.access_code_hash) then return jsonb_build_object('ok',false,'message','Nieprawidłowy kod.'); end if;
 if rec.claimed_by is not null and rec.claimed_by<>auth.uid() then return jsonb_build_object('ok',false,'message','Ta osoba została już zajęta na innym urządzeniu.'); end if;
 update participants set claimed_by=auth.uid() where id=rec.id;
 return jsonb_build_object('ok',true,'study_id',rec.study_id,'participant_id',rec.id);
end $$;

grant execute on function public.get_public_study(text) to authenticated;
grant execute on function public.create_study(text,text,text[]) to authenticated;
grant execute on function public.claim_participant(text,uuid,text) to authenticated;
grant execute on function public.has_study_access(uuid) to authenticated;
grant execute on function public.is_study_owner(uuid) to authenticated;
grant select on public.studies,public.participants,public.responses,public.ai_reports to authenticated;
grant insert,update on public.responses to authenticated;

do $$ begin
 alter publication supabase_realtime add table public.responses;
exception when duplicate_object then null;
end $$;
