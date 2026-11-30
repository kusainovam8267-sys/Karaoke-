-- Схема для этапа 2: синхронизация библиотеки и словаря между устройствами + подписки.
-- В MVP данные живут локально в IndexedDB (lib/db.ts); эта схема повторяет те же сущности.

create table if not exists profiles (
  id uuid primary key references auth.users on delete cascade,
  native_lang text not null default 'ru',
  target_lang text not null default 'en',
  plan text not null default 'free' check (plan in ('free', 'pro')),
  plan_renews_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists tracks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  title text not null,
  artist text,
  language text not null default 'en',
  duration real,
  mode text not null check (mode in ('stems', 'center', 'youtube', 'spotify', 'apple')),
  youtube_id text,
  external_id text,              -- id трека в Spotify / Apple Music (этап 2)
  lines jsonb not null default '[]',
  lyrics_source text,
  translated_to text,
  -- пути к файлам в Supabase Storage (bucket "audio"), только для личных загрузок
  original_path text,
  instrumental_path text,
  vocals_path text,
  created_at timestamptz not null default now(),
  last_played_at timestamptz
);

create table if not exists dictionary_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  track_id uuid references tracks on delete set null,
  phrase text not null,
  translation text,
  context_line text,
  context_translation text,
  language text not null default 'en',
  start_sec real,
  end_sec real,
  analysis jsonb,
  clip_path text,
  box smallint not null default 0,
  next_review timestamptz not null default now(),
  reviews int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists dictionary_due on dictionary_entries (user_id, next_review);

-- Учёт использования для Freemium-лимитов (lib/plan.ts)
create table if not exists usage_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users on delete cascade,
  feature text not null,
  created_at timestamptz not null default now()
);
create index if not exists usage_month on usage_events (user_id, feature, created_at);

alter table profiles enable row level security;
alter table tracks enable row level security;
alter table dictionary_entries enable row level security;
alter table usage_events enable row level security;

create policy "own profile" on profiles for all using (auth.uid() = id) with check (auth.uid() = id);
create policy "own tracks" on tracks for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own words" on dictionary_entries for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own usage read" on usage_events for select using (auth.uid() = user_id);
