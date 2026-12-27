create table public.connections (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 source text not null check(source in ('github','clickup')),
 account_id text not null,
 login text not null,
 login_key text generated always as (lower(login)) stored,
 token text not null,
 hooks jsonb not null default '[]',
 status text not null default 'active' check(status in ('active','expired')),
 created_at timestamptz not null default now(),
 cursor timestamptz,
 synced_at timestamptz,
 syncing_at timestamptz,
 unique(user_id,source)
);
create index connections_login on public.connections(source,login_key);

create table public.tags (
 user_id uuid not null references auth.users(id) on delete cascade,
 source text not null,
 external_id text not null,
 event_key text not null,
 kind text not null check(kind in ('mention','assignment','review')),
 actor text,
 url text not null,
 excerpt text not null default '',
 happened_at timestamptz not null,
 ignored boolean not null default false,
 primary key(user_id,source,external_id,event_key)
);

alter table public.todos
 add column source text check(source in ('github','clickup')),
 add column external_id text,
 add column origin jsonb,
 add constraint todos_source_item unique(user_id,source,external_id);

-- Connections hold credentials: no policy, so only the server's secret key reads them.
alter table public.connections enable row level security;
alter table public.tags enable row level security;
revoke all on public.connections,public.tags from public,anon,authenticated;
grant select on public.tags to authenticated;
create policy own_tags on public.tags for select to authenticated using ((select auth.uid())=user_id);
grant select,insert,update,delete on public.connections,public.tags,public.todos to service_role;
grant select on public.profiles to service_role;

-- Records the tags and updates the todo together, so a crash cannot mark a tag as seen without its todo.
create function public.ingest_tags(
 p_user uuid,p_source text,p_external text,p_today date,p_item jsonb,p_events jsonb
) returns boolean language plpgsql set search_path='' as $$
declare
 t public.todos;
 latest jsonb;
 latest_at timestamptz;
 v_title text := left(trim(p_item->>'title'),180);
 v_priority text := p_item->>'priority';
 v_due date := (p_item->>'due')::date;
 v_completed timestamptz;
begin
 perform pg_advisory_xact_lock(hashtextextended(p_user::text||p_source||p_external,0));
 with fresh as (
  insert into public.tags(user_id,source,external_id,event_key,kind,actor,url,excerpt,happened_at,ignored)
  select p_user,p_source,p_external,e.key,e.kind,e.actor,e.url,e.excerpt,e.at,coalesce(e.ignored,false)
  from jsonb_to_recordset(p_events) as e(key text,kind text,actor text,url text,excerpt text,at timestamptz,ignored boolean)
  on conflict do nothing returning *
 )
 select jsonb_build_object('reason',kind,'actor',actor,'url',url,'summary',excerpt,'taggedAt',happened_at),happened_at
 into latest,latest_at from fresh where not ignored order by happened_at desc limit 1;

 select * into t from public.todos
 where user_id=p_user and source=p_source and external_id=p_external for update;
 if not found then
  -- Without a new tag, a missing todo is one the user deleted.
  if latest is null then return false; end if;
  insert into public.todos(user_id,id,title,priority,due,anchor,rank,source,external_id,origin)
  values(p_user,gen_random_uuid(),v_title,v_priority,v_due,p_today,
   (select coalesce(max(rank),0)+1024 from public.todos where user_id=p_user),
   p_source,p_external,p_item||latest);
  return true;
 end if;

 -- A field follows the source only when the source changed it, so the user's own edits survive.
 if (t.origin->>'title') is not distinct from (p_item->>'title') then v_title := t.title; end if;
 if (t.origin->>'priority') is not distinct from (p_item->>'priority') then v_priority := t.priority; end if;
 if (t.origin->>'due') is not distinct from (p_item->>'due') then v_due := t.due; end if;
 v_completed := case when latest_at>t.completed then null else t.completed end;
 update public.todos set
  title=v_title,priority=v_priority,due=v_due,completed=v_completed,
  anchor=case when v_completed is distinct from t.completed then p_today else t.anchor end,
  origin=coalesce(t.origin,'{}')||p_item||coalesce(latest,'{}'),
  version=t.version+case when (v_title,v_priority,v_due,v_completed)
   is distinct from (t.title,t.priority,t.due,t.completed) then 1 else 0 end
 where user_id=p_user and id=t.id;
 return latest is not null;
end $$;
revoke all on function public.ingest_tags(uuid,text,text,date,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.ingest_tags(uuid,text,text,date,jsonb,jsonb) to service_role;
