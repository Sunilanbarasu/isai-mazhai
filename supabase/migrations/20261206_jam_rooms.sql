create extension if not exists pgcrypto with schema extensions;

create table if not exists public.jam_rooms (
 id uuid primary key default gen_random_uuid(),
 room_code text not null unique,
 room_name text not null,
 password_hash text not null,
 host_id uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now(),
 closed_at timestamptz,
 shared_queue jsonb not null default '[]'::jsonb
);
create table if not exists public.jam_room_members (
 room_id uuid not null references public.jam_rooms(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 joined_at timestamptz not null default now(),
 primary key(room_id,user_id)
);
alter table public.jam_rooms enable row level security;
alter table public.jam_room_members enable row level security;
revoke all on public.jam_rooms from anon,authenticated;
revoke all on public.jam_room_members from anon,authenticated;

create or replace function public.create_jam_room(p_name text,p_password text)
returns table(id uuid,room_code text,room_name text,host_id uuid)
language plpgsql security definer set search_path=public,extensions as $$
declare v_id uuid; v_code text;
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 if length(coalesce(p_password,''))<4 then raise exception 'Password must contain at least 4 characters'; end if;
 v_code:=upper(substr(encode(gen_random_bytes(6),'hex'),1,8));
 insert into public.jam_rooms(room_code,room_name,password_hash,host_id)
 values(v_code,left(coalesce(nullif(trim(p_name),''),'Jam Room'),60),extensions.crypt(p_password,extensions.gen_salt('bf')),auth.uid())
 returning jam_rooms.id into v_id;
 insert into public.jam_room_members(room_id,user_id) values(v_id,auth.uid());
 return query select r.id,r.room_code,r.room_name,r.host_id from public.jam_rooms r where r.id=v_id;
end $$;

create or replace function public.join_jam_room(p_code text,p_password text)
returns table(id uuid,room_code text,room_name text,host_id uuid)
language plpgsql security definer set search_path=public,extensions as $$
declare v_room public.jam_rooms%rowtype;
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 select * into v_room from public.jam_rooms r
 where r.room_code=upper(trim(p_code)) and r.closed_at is null
 and r.password_hash=extensions.crypt(p_password,r.password_hash);
 if not found then raise exception 'Invalid room code or password'; end if;
 insert into public.jam_room_members(room_id,user_id) values(v_room.id,auth.uid()) on conflict do nothing;
 return query select v_room.id,v_room.room_code,v_room.room_name,v_room.host_id;
end $$;

create or replace function public.leave_jam_room(p_room_id uuid)
returns void language plpgsql security definer set search_path=public as $$
begin delete from public.jam_room_members where room_id=p_room_id and user_id=auth.uid(); end $$;

create or replace function public.close_jam_room(p_room_id uuid)
returns void language plpgsql security definer set search_path=public as $$
begin
 update public.jam_rooms set closed_at=now() where id=p_room_id and host_id=auth.uid() and closed_at is null;
 if not found then raise exception 'Only the room host can close this room'; end if;
 delete from public.jam_room_members where room_id=p_room_id;
end $$;

create or replace function public.is_jam_room_member(p_room_id uuid)
returns boolean language sql stable security definer set search_path=public as $$
 select exists(select 1 from public.jam_room_members m where m.room_id=p_room_id and m.user_id=auth.uid());
$$;

grant execute on function public.create_jam_room(text,text) to authenticated;
grant execute on function public.join_jam_room(text,text) to authenticated;
grant execute on function public.leave_jam_room(uuid) to authenticated;
grant execute on function public.close_jam_room(uuid) to authenticated;
grant execute on function public.is_jam_room_member(uuid) to authenticated;
grant select on public.jam_room_members to authenticated;

drop policy if exists "Members can view membership in their rooms" on public.jam_room_members;
create policy "Members can view membership in their rooms" on public.jam_room_members
for select to authenticated using (public.is_jam_room_member(room_id));

alter table realtime.messages enable row level security;
drop policy if exists "Jam room members receive room broadcasts" on realtime.messages;
create policy "Jam room members receive room broadcasts" on realtime.messages
for select to authenticated using (
 case when split_part(realtime.topic(),':',2) ~* '^[0-9a-f-]{36}$'
 then public.is_jam_room_member(split_part(realtime.topic(),':',2)::uuid) else false end
);
drop policy if exists "Jam room members send room broadcasts" on realtime.messages;
create policy "Jam room members send room broadcasts" on realtime.messages
for insert to authenticated with check (
 case when split_part(realtime.topic(),':',2) ~* '^[0-9a-f-]{36}$'
 then public.is_jam_room_member(split_part(realtime.topic(),':',2)::uuid) else false end
);

create or replace function public.get_jam_room_queue(p_room_id uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_queue jsonb;
begin
 if not exists(select 1 from public.jam_room_members where room_id=p_room_id and user_id=auth.uid()) then
 raise exception 'You are not a member of this room'; end if;
 select shared_queue into v_queue from public.jam_rooms where id=p_room_id and closed_at is null;
 return coalesce(v_queue,'[]'::jsonb);
end $$;

create or replace function public.set_jam_room_queue(p_room_id uuid,p_queue jsonb)
returns void language plpgsql security definer set search_path=public as $$
begin
 if not exists(select 1 from public.jam_room_members where room_id=p_room_id and user_id=auth.uid()) then
 raise exception 'You are not a member of this room'; end if;
 update public.jam_rooms set shared_queue=coalesce(p_queue,'[]'::jsonb)
 where id=p_room_id and closed_at is null;
end $$;
grant execute on function public.get_jam_room_queue(uuid) to authenticated;
grant execute on function public.set_jam_room_queue(uuid,jsonb) to authenticated;
