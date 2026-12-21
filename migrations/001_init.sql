create table if not exists categories (
  id uuid primary key,
  owner text not null,
  name text not null,
  color text not null,
  sort_order integer not null default 0,
  visible boolean not null default true,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  unique (owner, name)
);

create table if not exists events (
  id uuid primary key,
  owner text not null,
  title text not null,
  category_id uuid references categories(id) on delete set null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  all_day boolean not null default false,
  location text not null default '',
  notes text not null default '',
  recurrence text not null default 'none',
  timezone text not null default 'Europe/London',
  uid text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint events_recurrence_check check (recurrence in ('none', 'daily', 'weekly', 'monthly')),
  constraint events_range_check check (ends_at > starts_at)
);

create index if not exists events_owner_starts_idx on events (owner, starts_at);
create index if not exists events_owner_uid_idx on events (owner, uid);
create index if not exists categories_owner_idx on categories (owner, sort_order);
