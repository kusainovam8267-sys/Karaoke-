-- LyriLingo: облачная синхронизация между устройствами.
-- Выполните этот файл целиком в Supabase → SQL Editor → New query → Run.
-- Его можно запускать повторно: ничего не сломается и не удалится.

-- Песни: каждая запись — трек целиком (JSON), как он хранится в браузере.
create table if not exists public.sync_tracks (
  user_id    uuid    not null default auth.uid() references auth.users on delete cascade,
  id         text    not null,
  data       jsonb   not null default '{}'::jsonb,
  updated_at bigint  not null,            -- время изменения на устройстве, мс
  deleted    boolean not null default false,
  primary key (user_id, id)
);

-- Личный словарь (без аудио; отрывки лежат в Storage)
create table if not exists public.sync_dictionary (
  user_id    uuid    not null default auth.uid() references auth.users on delete cascade,
  id         text    not null,
  data       jsonb   not null default '{}'::jsonb,
  updated_at bigint  not null,
  deleted    boolean not null default false,
  primary key (user_id, id)
);

-- Каждый пользователь видит и меняет только свои записи
alter table public.sync_tracks enable row level security;
alter table public.sync_dictionary enable row level security;

drop policy if exists "own tracks" on public.sync_tracks;
create policy "own tracks" on public.sync_tracks
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "own words" on public.sync_dictionary;
create policy "own words" on public.sync_dictionary
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Приватное хранилище аудио: файлы лежат в папке <user_id>/...
insert into storage.buckets (id, name, public)
values ('audio', 'audio', false)
on conflict (id) do nothing;

drop policy if exists "own audio read" on storage.objects;
create policy "own audio read" on storage.objects for select
  using (bucket_id = 'audio' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "own audio insert" on storage.objects;
create policy "own audio insert" on storage.objects for insert
  with check (bucket_id = 'audio' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "own audio update" on storage.objects;
create policy "own audio update" on storage.objects for update
  using (bucket_id = 'audio' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "own audio delete" on storage.objects;
create policy "own audio delete" on storage.objects for delete
  using (bucket_id = 'audio' and (storage.foldername(name))[1] = auth.uid()::text);
