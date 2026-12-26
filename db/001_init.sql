-- Every table lives in its own schema and has row level security on with no policies.
-- The app connects as the table owner. Auto-generated APIs (such as Supabase's) get nothing.
create schema if not exists loom;
set search_path to loom, public;

create table users (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  name text not null,
  password_hash text,
  google_sub text unique,
  email_on boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index users_email on users (lower(email));

create table workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

create table workspace_members (
  workspace_id uuid not null references workspaces(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner','admin','member')),
  joined_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);
create index on workspace_members (user_id);

create table sessions (
  token_hash text primary key,
  user_id uuid not null references users(id) on delete cascade,
  workspace_id uuid references workspaces(id) on delete set null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index on sessions (user_id);

create table password_resets (
  token_hash text primary key,
  user_id uuid not null references users(id) on delete cascade,
  expires_at timestamptz not null
);

create table invites (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  role text not null default 'member' check (role in ('admin','member')),
  created_by uuid references users(id) on delete set null,
  expires_at timestamptz not null default now() + interval '7 days',
  created_at timestamptz not null default now()
);
create index on invites (workspace_id);

create table projects (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  name text not null,
  brief text not null default '',
  color text not null default 'teal',
  private boolean not null default false,
  owner_id uuid references users(id) on delete set null,
  due_on date,
  archived_at timestamptz,
  chat_webhook text,
  created_at timestamptz not null default now()
);
create index on projects (workspace_id);

create table project_members (
  project_id uuid not null references projects(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  primary key (project_id, user_id)
);
create index on project_members (user_id);

create table sections (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  name text not null,
  position double precision not null
);
create index on sections (project_id, position);

create table tasks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  project_id uuid references projects(id) on delete cascade,
  section_id uuid references sections(id) on delete set null,
  parent_id uuid references tasks(id) on delete cascade,
  title text not null,
  notes text not null default '',
  kind text not null default 'task' check (kind in ('task','milestone','approval')),
  approval text check (approval in ('approved','changes','rejected')),
  priority text not null default 'none' check (priority in ('none','low','medium','high')),
  assignee_id uuid references users(id) on delete set null,
  start_on date,
  due_on date,
  repeat text not null default 'none' check (repeat in ('none','daily','weekly','monthly')),
  completed_at timestamptz,
  position double precision not null default 0,
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint dates_in_order check (start_on is null or due_on is null or start_on <= due_on)
);
create index on tasks (project_id, section_id, position);
create index on tasks (assignee_id, completed_at, due_on);
create index on tasks (parent_id);
create index on tasks (workspace_id);
create index on tasks (section_id);

create table task_followers (
  task_id uuid not null references tasks(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  primary key (task_id, user_id)
);
create index on task_followers (user_id);

create table task_dependencies (
  task_id uuid not null references tasks(id) on delete cascade,
  blocked_by uuid not null references tasks(id) on delete cascade,
  primary key (task_id, blocked_by),
  check (task_id <> blocked_by)
);
create index on task_dependencies (blocked_by);

create table events (
  id bigint generated always as identity primary key,
  task_id uuid not null references tasks(id) on delete cascade,
  user_id uuid references users(id) on delete set null,
  kind text not null check (kind in ('comment','activity')),
  body text not null,
  created_at timestamptz not null default now()
);
create index on events (task_id, created_at);

create table attachments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references tasks(id) on delete cascade,
  source text not null check (source in ('drive','link')),
  name text not null,
  url text not null,
  added_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index on attachments (task_id);

create table fields (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  name text not null,
  type text not null check (type in ('text','number','select')),
  options jsonb not null default '[]',
  position double precision not null default 0
);
create index on fields (project_id);

create table field_values (
  task_id uuid not null references tasks(id) on delete cascade,
  field_id uuid not null references fields(id) on delete cascade,
  value text not null,
  primary key (task_id, field_id)
);
create index on field_values (field_id);

create table rules (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  trigger text not null check (trigger in ('moved_to','completed','created')),
  trigger_section uuid references sections(id) on delete cascade,
  action text not null check (action in ('complete','assign','move_to','set_priority')),
  action_value text,
  created_at timestamptz not null default now()
);
create index on rules (project_id);

create table status_updates (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  user_id uuid references users(id) on delete set null,
  status text not null check (status in ('on_track','at_risk','off_track','done')),
  body text not null default '',
  created_at timestamptz not null default now()
);
create index on status_updates (project_id, created_at desc);

create table notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references users(id) on delete cascade,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  task_id uuid references tasks(id) on delete cascade,
  actor_id uuid references users(id) on delete set null,
  body text not null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index on notifications (user_id, workspace_id, created_at desc);

create table goals (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  name text not null,
  owner_id uuid references users(id) on delete set null,
  project_id uuid references projects(id) on delete set null,
  target numeric not null default 100 check (target > 0),
  current numeric not null default 0,
  unit text not null default '%',
  due_on date,
  created_at timestamptz not null default now()
);
create index on goals (workspace_id);

create table api_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  name text not null,
  token_hash text not null unique,
  last_used_at timestamptz,
  created_at timestamptz not null default now()
);
create index on api_tokens (user_id);

create table google_accounts (
  user_id uuid primary key references users(id) on delete cascade,
  email text not null,
  refresh_token_enc text not null,
  scopes text not null,
  calendar_id text,
  calendar_on boolean not null default false,
  last_error text,
  updated_at timestamptz not null default now()
);

-- Work for the calendar sync. One row per user and task, so repeated edits collapse.
create table calendar_queue (
  user_id uuid not null references users(id) on delete cascade,
  task_id uuid not null,
  attempts int not null default 0,
  run_after timestamptz not null default now(),
  primary key (user_id, task_id)
);
create index on calendar_queue (run_after);

create table rate_limits (
  key text primary key,
  hits int not null,
  resets_at timestamptz not null
);

-- The two functions below are the only definition of who sees what.
create function loom.can_see_project(u uuid, p uuid) returns boolean language sql stable as $f$
  select exists (
    select 1 from loom.projects pr
    join loom.workspace_members wm on wm.workspace_id = pr.workspace_id and wm.user_id = u
    where pr.id = p and (not pr.private or pr.owner_id = u
      or exists (select 1 from loom.project_members pm where pm.project_id = pr.id and pm.user_id = u)))
$f$;

create function loom.can_see_task(u uuid, t uuid) returns boolean language sql stable as $f$
  select exists (
    select 1 from loom.tasks tk
    join loom.workspace_members wm on wm.workspace_id = tk.workspace_id and wm.user_id = u
    where tk.id = t and case
      when tk.project_id is not null then loom.can_see_project(u, tk.project_id)
      else tk.created_by = u or tk.assignee_id = u
        or exists (select 1 from loom.task_followers f where f.task_id = tk.id and f.user_id = u)
        or (tk.parent_id is not null and loom.can_see_task(u, tk.parent_id)) end)
$f$;

do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'loom' loop
    execute format('alter table loom.%I enable row level security', t);
  end loop;
end $$;
