create table if not exists game_state (
  id integer primary key,
  round_number integer not null default 1,
  current_index integer not null default 0,
  initiative jsonb not null default '[]'::jsonb,
  gm_notes text not null default '',
  version integer not null default 1
);

insert into game_state (id)
values (1)
on conflict (id) do nothing;

create table if not exists actions (
  id serial primary key,
  round_number integer not null,
  player_name text not null,
  action_text text not null,
  created_at timestamptz not null default now()
);

create index if not exists actions_round_idx on actions (round_number, created_at);

create table if not exists assists (
  id serial primary key,
  round_number integer not null,
  action_id integer not null,
  helper_name text not null,
  help_description text not null,
  created_at timestamptz not null default now()
);

create index if not exists assists_round_idx on assists (round_number);
