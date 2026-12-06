-- Isai Mazhai: Jam Rooms
-- Run this once in Supabase SQL Editor.

create table if not exists public.jam_rooms (
  id uuid primary key default gen_random_uuid(),
  room_code text not null unique,
  name text not null,
  password_hash text not null,
  created_by uuid not null references auth.users(id) on delete cascade,
  closed boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.jam_room_members (
  room_id uuid not null references public.jam_rooms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('host','member')),
  joined_at timestamptz not null default now(),
  primary key(room_id,user_id)
);

create table if not exists public.jam_room_queue (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.jam_rooms(id) on delete cascade,
  song_id uuid not null,
  title text not null,
  artist text not null default '',
  position integer not null default 0,
  added_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create or replace function public.is_jam_room_member(p_room_id uuid)
returns boolean
language sql stable security definer set search_path=public
as $$
  select exists(select 1 from public.jam_room_members m where m.room_id=p_room_id and m.user_id=auth.uid())
$$;

alter table public.jam_rooms enable row level security;
alter table public.jam_room_members enable row level security;
alter table public.jam_room_queue enable row level security;

drop policy if exists "members can view jam rooms" on public.jam_rooms;
create policy "members can view jam rooms" on public.jam_rooms for select to authenticated
using (public.is_jam_room_member(id));

drop policy if exists "host can close jam room" on public.jam_rooms;
create policy "host can close jam room" on public.jam_rooms for update to authenticated
using (created_by=auth.uid()) with check (created_by=auth.uid());

drop policy if exists "members can view room members" on public.jam_room_members;
create policy "members can view room members" on public.jam_room_members for select to authenticated
using (public.is_jam_room_member(room_id));

drop policy if exists "members can leave room" on public.jam_room_members;
create policy "members can leave room" on public.jam_room_members for delete to authenticated
using (user_id=auth.uid() or exists(select 1 from public.jam_rooms r where r.id=room_id and r.created_by=auth.uid()));

drop policy if exists "members can view jam queue" on public.jam_room_queue;
create policy "members can view jam queue" on public.jam_room_queue for select to authenticated
using (public.is_jam_room_member(room_id));

drop policy if exists "members can add to jam queue" on public.jam_room_queue;
create policy "members can add to jam queue" on public.jam_room_queue for insert to authenticated
with check (added_by=auth.uid() and public.is_jam_room_member(room_id) and exists(select 1 from public.shared_songs s where s.id=song_id));

drop policy if exists "members can remove from jam queue" on public.jam_room_queue;
create policy "members can remove from jam queue" on public.jam_room_queue for delete to authenticated
using (public.is_jam_room_member(room_id));

create or replace function public.create_jam_room(p_name text,p_password_hash text)
returns table(id uuid,room_code text,name text,created_by uuid)
language plpgsql security definer set search_path=public
as $$
declare v_id uuid; v_code text;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if length(trim(coalesce(p_name,'')))=0 or length(coalesce(p_password_hash,''))<32 then raise exception 'Room name and password are required'; end if;
  v_code:=upper(substr(replace(gen_random_uuid()::text,'-',''),1,8));
  insert into public.jam_rooms(room_code,name,password_hash,created_by)
  values(v_code,trim(p_name),p_password_hash,auth.uid()) returning jam_rooms.id into v_id;
  insert into public.jam_room_members(room_id,user_id,role) values(v_id,auth.uid(),'host');
  return query select r.id,r.room_code,r.name,r.created_by from public.jam_rooms r where r.id=v_id;
end $$;

create or replace function public.join_jam_room(p_room_code text,p_password_hash text)
returns table(id uuid,room_code text,name text,created_by uuid)
language plpgsql security definer set search_path=public
as $$
declare v_room public.jam_rooms%rowtype;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into v_room from public.jam_rooms
  where room_code=upper(trim(p_room_code)) and closed=false
    and password_hash=p_password_hash;
  if not found then raise exception 'Room not found or password is incorrect'; end if;
  insert into public.jam_room_members(room_id,user_id,role)
  values(v_room.id,auth.uid(),'member')
  on conflict(room_id,user_id) do nothing;
  return query select v_room.id,v_room.room_code,v_room.name,v_room.created_by;
end $$;

revoke all on function public.create_jam_room(text,text) from public;
revoke all on function public.join_jam_room(text,text) from public;
grant execute on function public.create_jam_room(text,text) to authenticated;
grant execute on function public.join_jam_room(text,text) to authenticated;

do $$
begin
  alter publication supabase_realtime add table public.jam_room_queue;
exception when duplicate_object then null;
when undefined_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.jam_room_members;
exception when duplicate_object then null;
when undefined_object then null;
end $$;
