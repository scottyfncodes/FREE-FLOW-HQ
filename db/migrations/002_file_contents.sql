-- Photo and document contents, used when no Blob store is connected. Same tenant rule as every other table.
create table file_contents (
  storage_key text primary key,
  org_id uuid not null references organizations(id) on delete cascade,
  body bytea not null,
  check (storage_key like org_id || '/%')
);
alter table file_contents alter column body set storage external; -- already compressed
create index on file_contents (org_id);
alter table file_contents enable row level security;
create policy tenant on file_contents to ffhq_app using (org_id = app_org()) with check (org_id = app_org());
grant select, insert, delete on file_contents to ffhq_app;
