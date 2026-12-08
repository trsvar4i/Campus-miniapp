-- SAFIA Campus — облачная база для ДЕМО-версии (GitHub Pages).
-- Выполнить один раз: Supabase → SQL Editor → New query → вставить этот файл → Run.
--
-- ВНИМАНИЕ: политики ниже открывают таблицы для чтения и записи по публичному (anon) ключу.
-- Для показа это нормально, но в базе будут имена и телефоны тестовых пользователей —
-- не используйте этот проект для настоящих клиентов. В боевой версии брони живут на сервере (server/).

create table if not exists public.users (
  tg_id        bigint primary key,
  first_name   text not null default '',
  username     text not null default '',
  full_name    text,
  phone        text,
  institution  text,
  role         text,
  created_at   bigint not null
);

create table if not exists public.bookings (
  id            uuid primary key,
  code          text not null unique,
  user_id       bigint not null references public.users (tg_id) on delete cascade,
  campus_id     text not null,
  seat_id       text not null,
  items         jsonb not null,
  total         integer not null,
  status        text not null,
  order_status  text not null default 'new',
  created_at    bigint not null,
  pay_deadline  bigint,
  paid_at       bigint,
  expires_at    bigint,
  checked_in_at bigint,
  ends_at       bigint,
  finished_at   bigint
);
create index if not exists bookings_campus_status on public.bookings (campus_id, status);
create index if not exists bookings_user on public.bookings (user_id, created_at desc);

create table if not exists public.seat_blocks (
  campus_id text not null,
  seat_id   text not null,
  primary key (campus_id, seat_id)
);

-- Доступ для демо: anon-ключ может читать и писать (без удаления пользователей и броней)
alter table public.users enable row level security;
alter table public.bookings enable row level security;
alter table public.seat_blocks enable row level security;

drop policy if exists demo_users_rw on public.users;
create policy demo_users_rw on public.users for all to anon using (true) with check (true);
drop policy if exists demo_bookings_rw on public.bookings;
create policy demo_bookings_rw on public.bookings for all to anon using (true) with check (true);
drop policy if exists demo_blocks_rw on public.seat_blocks;
create policy demo_blocks_rw on public.seat_blocks for all to anon using (true) with check (true);

grant select, insert, update on public.users, public.bookings to anon;
grant select, insert, update, delete on public.seat_blocks to anon;
alter table bookings add column if not exists bonus bigint not null default 0;
