create table public.profiles (
 user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
 lang text not null check(lang in ('en','fr')),
 theme text not null check(theme in ('dark','light','system')),
 zone text not null check(length(zone) between 1 and 80),
 first integer not null check(first between 0 and 6)
);
create table public.todos (
 user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 id uuid not null,
 primary key(user_id,id),
 title text not null check(length(trim(title)) between 1 and 180),
 notes text not null default '' check(length(notes)<=4000),
 tag text check(tag in ('work','personal','design','learning')),
 priority text not null check(priority in ('normal','low','high','urgent')),
 placement text check(placement in ('today','week','later')),
 anchor date not null,
 due date,
 rank double precision not null check(rank between -1e300 and 1e300),
 wake timestamptz,
 completed timestamptz,
 version integer not null default 1 check(version>0),
 created_at timestamptz not null default now()
);
alter table public.todos enable row level security;
alter table public.profiles enable row level security;
revoke all on public.todos,public.profiles from public,anon,authenticated;
grant select,insert,update,delete on public.todos,public.profiles to authenticated;
create policy own_todos on public.todos for all to authenticated
 using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
create policy own_profile on public.profiles for all to authenticated
 using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
