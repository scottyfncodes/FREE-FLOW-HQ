-- FREE FLOW HQ schema.
-- Tenant isolation is enforced twice: row-level security keyed on app.org_id for
-- the runtime role (ffhq_app), and composite (org_id, id) foreign keys so a row
-- can never point at another company's record.

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'ffhq_app') then
    create role ffhq_app nologin;
  end if;
end $$;

create function app_org() returns uuid language sql stable as
  $$ select nullif(current_setting('app.org_id', true), '')::uuid $$;
create function app_user() returns uuid language sql stable as
  $$ select nullif(current_setting('app.user_id', true), '')::uuid $$;

-- ───────────── identity ─────────────
create table users (
  id uuid primary key default gen_random_uuid(),
  email text not null check (email = lower(email) and email like '%_@_%'),
  name text not null check (length(name) between 1 and 120),
  password_hash text not null,
  recovery_hash text,
  created_at timestamptz not null default now(),
  unique (email)
);

create table organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 120),
  timezone text not null default 'UTC',
  plan text not null default 'founder',
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

create table memberships (
  org_id uuid not null references organizations(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  role text not null check (role in ('owner','office','crew')),
  created_at timestamptz not null default now(),
  primary key (org_id, user_id)
);
create index on memberships (user_id);

create table sessions (
  token_hash text primary key,
  user_id uuid not null references users(id) on delete cascade,
  org_id uuid not null references organizations(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index on sessions (user_id);

-- One-time links: kind 'org' opens a new company, kind 'member' joins one.
create table invites (
  token_hash text primary key,
  kind text not null check (kind in ('org','member')),
  org_id uuid references organizations(id) on delete cascade,
  org_name text,
  role text check (role in ('owner','office','crew')),
  brand text, -- artwork in db/brand that a new company starts with
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz,
  check ((kind = 'member') = (org_id is not null))
);

create table auth_attempts (key text not null, at timestamptz not null default now());
create index on auth_attempts (key, at);

-- ───────────── configuration ─────────────
create table business_settings (
  org_id uuid primary key references organizations(id) on delete cascade,
  phone text, email text, website text, address text, license_number text,
  service_area text,
  logo_file_id uuid,
  brand_color text not null default '#0A6C7E' check (brand_color ~ '^#[0-9A-Fa-f]{6}$'),
  review_url text,
  proposal_intro text, estimate_terms text, warranty text,
  estimate_valid_days int not null default 30 check (estimate_valid_days between 1 and 365),
  show_line_prices boolean not null default false,
  deposit_pct numeric(5,2) check (deposit_pct between 0 and 100),
  invoice_due_days int not null default 0 check (invoice_due_days between 0 and 180),
  payment_instructions text,
  followup_days int not null default 3 check (followup_days between 1 and 60),
  lead_sources text[] not null default array['Referral','Google','Facebook','Yard sign','Repeat customer','Other'],
  lost_reasons text[] not null default array['Price','Went with someone else','Timing','No response','Outside service area','Other'],
  calendar_token text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
);

-- Every rate is nullable on purpose: blank means "not set yet", never zero.
create table pricing_settings (
  org_id uuid primary key references organizations(id) on delete cascade,
  labor_rate numeric(10,2) check (labor_rate >= 0),
  material_markup_pct numeric(7,2) check (material_markup_pct >= 0),
  labor_markup_pct numeric(7,2) check (labor_markup_pct >= 0),
  overhead_pct numeric(6,2) check (overhead_pct >= 0),
  waste_pct numeric(5,2) check (waste_pct between 0 and 100),
  target_margin_pct numeric(5,2) check (target_margin_pct between 0 and 99),
  tax_rate_pct numeric(6,3) check (tax_rate_pct between 0 and 50),
  min_job_price numeric(12,2) check (min_job_price >= 0),
  difficulties jsonb not null default '[]',
  updated_at timestamptz not null default now()
);

create table counters (
  org_id uuid not null references organizations(id) on delete cascade,
  kind text not null check (kind in ('estimate','job','invoice')),
  next int not null default 1001,
  primary key (org_id, kind)
);

create table colors (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  name text not null check (length(name) between 1 and 60),
  hex text not null check (hex ~ '^#[0-9A-Fa-f]{6}$'),
  active boolean not null default true,
  sort int not null default 0,
  unique (org_id, id), unique (org_id, name)
);

create table products (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  category text not null check (category in ('gutter','downspout','elbow','inside_corner','outside_corner','end_cap','outlet','hanger','guard','accessory','removal')),
  name text not null check (length(name) between 1 and 120),
  description text,
  profile text, material text, size text,
  unit text not null default 'each' check (unit in ('ft','each')),
  supplier text, sku text,
  unit_cost numeric(12,4) check (unit_cost >= 0),
  pack_size numeric(10,2) check (pack_size > 0),
  waste_pct numeric(5,2) check (waste_pct between 0 and 100),
  price_method text not null default 'set' check (price_method in ('set','markup')),
  unit_price numeric(12,4) check (unit_price >= 0),
  markup_pct numeric(7,2) check (markup_pct >= 0),
  labor_method text not null default 'none' check (labor_method in ('none','time','piece')),
  labor_value numeric(10,3) check (labor_value >= 0),
  calc_basis text not null default 'manual' check (calc_basis in ('gutter_ft','downspout_ft','downspout_count','inside_corners','outside_corners','corners','end_caps','outlets','elbows','guard_ft','removal_ft','job','manual')),
  calc_units numeric(10,3) not null default 1 check (calc_units > 0),
  calc_every numeric(10,3) check (calc_every > 0),
  auto_include boolean not null default true,
  taxable boolean not null default true,
  active boolean not null default true,
  sort int not null default 0,
  cost_updated_at timestamptz,
  created_at timestamptz not null default now(),
  unique (org_id, id)
);
create index on products (org_id, category) where active;

create table crews (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  name text not null check (length(name) between 1 and 60),
  members text,
  active boolean not null default true,
  unique (org_id, id), unique (org_id, name)
);

create table message_templates (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  kind text not null check (kind in ('lead_reply','estimate_send','estimate_followup','appointment','on_my_way','invoice_send','payment_reminder','review_request','general')),
  name text not null check (length(name) between 1 and 80),
  subject text not null default '',
  body text not null check (length(body) between 1 and 4000),
  sort int not null default 0,
  unique (org_id, id)
);

-- ───────────── customers ─────────────
create table customers (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  name text not null check (length(name) between 1 and 120),
  company text, phone text, email text, notes text,
  phone_digits text generated always as (nullif(right(regexp_replace(coalesce(phone, ''), '\D', '', 'g'), 10), '')) stored,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (org_id, id)
);
create index on customers (org_id, name);
create index on customers (org_id, phone_digits);
create index on customers (org_id, lower(email));

create table properties (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  customer_id uuid not null,
  label text, street text not null check (length(street) between 1 and 200),
  city text, state text, zip text, notes text,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  unique (org_id, id),
  foreign key (org_id, customer_id) references customers (org_id, id) on delete cascade
);
create index on properties (org_id, customer_id);

-- A lead is the spine of one opportunity: its estimates and job hang off it.
create table leads (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  customer_id uuid not null,
  property_id uuid,
  status text not null default 'new' check (status in ('new','contacted','lost')),
  source text, referred_by text, need text,
  follow_up_on date,
  lost_reason text, lost_notes text, lost_at timestamptz,
  contacted_at timestamptz,
  created_at timestamptz not null default now(),
  unique (org_id, id),
  foreign key (org_id, customer_id) references customers (org_id, id) on delete cascade,
  foreign key (org_id, property_id) references properties (org_id, id) on delete set null (property_id),
  check ((status = 'lost') = (lost_at is not null))
);
create index on leads (org_id, status);
create index on leads (org_id, customer_id);

-- ───────────── estimates ─────────────
create table estimates (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  number int not null,
  lead_id uuid not null, customer_id uuid not null, property_id uuid,
  title text not null default 'Gutter installation',
  status text not null default 'draft' check (status in ('draft','sent','viewed','approved','declined')),
  revision int not null default 1,
  version int not null default 1,
  measurements jsonb not null default '{}',
  pricing jsonb not null default '{}',
  intro text, terms text, warranty text, internal_notes text,
  deposit_pct numeric(5,2) check (deposit_pct between 0 and 100),
  valid_until date,
  public_token text not null unique,
  sent_at timestamptz, viewed_at timestamptz, declined_at timestamptz, decline_reason text,
  approved_at timestamptz, approved_option_id uuid, approved_by_name text,
  approval_method text check (approval_method in ('online','in_person','phone','text','email')),
  approval_ip text, approval_agent text, approval_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (org_id, id), unique (org_id, number),
  foreign key (org_id, lead_id) references leads (org_id, id) on delete cascade,
  foreign key (org_id, customer_id) references customers (org_id, id) on delete cascade,
  foreign key (org_id, property_id) references properties (org_id, id) on delete set null (property_id),
  check ((status = 'approved') = (approved_at is not null and approved_option_id is not null and approved_by_name is not null))
);
create index on estimates (org_id, status);
create index on estimates (org_id, customer_id);
create index on estimates (org_id, lead_id);

create table estimate_options (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  estimate_id uuid not null,
  name text not null, description text,
  recommended boolean not null default false,
  sort int not null default 0,
  gutter_id uuid, downspout_id uuid, guard_id uuid,
  color_name text, color_hex text,
  discount_type text not null default 'none' check (discount_type in ('none','pct','amount')),
  discount_value numeric(12,2) not null default 0 check (discount_value >= 0),
  subtotal numeric(12,2) not null default 0, discount numeric(12,2) not null default 0,
  tax numeric(12,2) not null default 0, total numeric(12,2) not null default 0,
  material_cost numeric(12,2) not null default 0, labor_cost numeric(12,2) not null default 0,
  other_cost numeric(12,2) not null default 0, overhead_cost numeric(12,2) not null default 0,
  labor_hours numeric(10,2) not null default 0,
  price_complete boolean not null default false, cost_complete boolean not null default false,
  unique (org_id, id),
  foreign key (org_id, estimate_id) references estimates (org_id, id) on delete cascade
);
create index on estimate_options (org_id, estimate_id);

create table estimate_lines (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  option_id uuid not null,
  kind text not null check (kind in ('product','labor','expense','custom')),
  product_id uuid,
  category text, name text not null, description text, unit text not null default 'each',
  qty numeric(12,3) check (qty >= 0),
  spec jsonb not null,           -- the full pricing inputs, frozen with the estimate
  material_cost numeric(12,2), labor_cost numeric(12,2), other_cost numeric(12,2),
  labor_hours numeric(10,2), unit_price numeric(12,4), total numeric(12,2),
  visible boolean not null default true,
  sort int not null default 0,
  unique (org_id, id),
  foreign key (org_id, option_id) references estimate_options (org_id, id) on delete cascade,
  foreign key (org_id, product_id) references products (org_id, id) on delete set null (product_id)
);
create index on estimate_lines (org_id, option_id);

-- Exactly what the customer was shown, kept for every revision sent and approved.
create table estimate_snapshots (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  estimate_id uuid not null,
  revision int not null,
  event text not null check (event in ('sent','approved')),
  data jsonb not null,
  created_at timestamptz not null default now(),
  foreign key (org_id, estimate_id) references estimates (org_id, id) on delete cascade
);
create index on estimate_snapshots (org_id, estimate_id);

-- ───────────── jobs ─────────────
create table jobs (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  number int not null,
  estimate_id uuid not null, lead_id uuid not null, customer_id uuid not null, property_id uuid,
  title text not null,
  status text not null default 'approved' check (status in ('approved','scheduled','in_progress','completed','cancelled')),
  scheduled_start date, scheduled_end date, arrival_time time,
  crew_id uuid,
  instructions text, notes text,
  color_name text, color_hex text,
  scope jsonb not null default '[]', measurements jsonb not null default '{}',
  contract_subtotal numeric(12,2) not null, contract_tax numeric(12,2) not null default 0,
  contract_total numeric(12,2) not null, tax_rate_pct numeric(6,3) not null default 0,
  deposit_pct numeric(5,2),
  est_material_cost numeric(12,2) not null, est_labor_cost numeric(12,2) not null,
  est_other_cost numeric(12,2) not null, est_overhead_cost numeric(12,2) not null,
  est_labor_hours numeric(10,2) not null, est_cost_complete boolean not null,
  overhead_pct numeric(6,2) not null default 0,
  started_at timestamptz, completed_at timestamptz, completion_notes text, signoff_name text,
  cancelled_at timestamptz, cancel_reason text,
  review_requested_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (org_id, id), unique (org_id, number), unique (org_id, estimate_id),
  foreign key (org_id, estimate_id) references estimates (org_id, id),
  foreign key (org_id, lead_id) references leads (org_id, id),
  foreign key (org_id, customer_id) references customers (org_id, id),
  foreign key (org_id, property_id) references properties (org_id, id) on delete set null (property_id),
  foreign key (org_id, crew_id) references crews (org_id, id) on delete set null (crew_id),
  check (scheduled_end is null or scheduled_end >= scheduled_start),
  check (status <> 'scheduled' or scheduled_start is not null),
  check ((status = 'completed') = (completed_at is not null)),
  check ((status = 'cancelled') = (cancelled_at is not null))
);
create index on jobs (org_id, status);
create index on jobs (org_id, scheduled_start);
create index on jobs (org_id, customer_id);

create table job_materials (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  job_id uuid not null, product_id uuid,
  name text not null, category text, unit text not null default 'each',
  planned_qty numeric(12,3) not null default 0, order_qty numeric(12,3) not null default 0,
  planned_unit_cost numeric(12,4), planned_cost numeric(12,2),
  actual_qty numeric(12,3) check (actual_qty >= 0),
  actual_unit_cost numeric(12,4) check (actual_unit_cost >= 0),
  loaded boolean not null default false,
  sort int not null default 0,
  unique (org_id, id),
  foreign key (org_id, job_id) references jobs (org_id, id) on delete cascade,
  foreign key (org_id, product_id) references products (org_id, id) on delete set null (product_id)
);
create index on job_materials (org_id, job_id);

create table job_labor (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  job_id uuid not null,
  worker text not null check (length(worker) between 1 and 80),
  worked_on date not null,
  hours numeric(8,2) check (hours > 0),
  hourly_cost numeric(10,2) check (hourly_cost >= 0),
  amount numeric(12,2) not null check (amount >= 0),
  created_at timestamptz not null default now(),
  unique (org_id, id),
  foreign key (org_id, job_id) references jobs (org_id, id) on delete cascade
);
create index on job_labor (org_id, job_id);

create table files (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  storage_key text not null unique,
  name text not null, mime text not null, size int not null check (size > 0),
  kind text not null check (kind in ('before','during','after','site','vision','document','receipt','logo')),
  customer_id uuid, job_id uuid, lead_id uuid,
  caption text,
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (org_id, id),
  foreign key (org_id, customer_id) references customers (org_id, id) on delete cascade,
  foreign key (org_id, job_id) references jobs (org_id, id) on delete cascade,
  foreign key (org_id, lead_id) references leads (org_id, id) on delete cascade
);
create index on files (org_id, customer_id);
create index on files (org_id, job_id);

create table job_expenses (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  job_id uuid not null,
  category text not null check (category in ('equipment','disposal','subcontractor','permit','travel','other')),
  description text not null check (length(description) between 1 and 200),
  amount numeric(12,2) not null check (amount > 0),
  spent_on date not null,
  receipt_file_id uuid,
  created_at timestamptz not null default now(),
  unique (org_id, id),
  foreign key (org_id, job_id) references jobs (org_id, id) on delete cascade,
  foreign key (org_id, receipt_file_id) references files (org_id, id) on delete set null (receipt_file_id)
);
create index on job_expenses (org_id, job_id);

create table job_changes (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  job_id uuid not null,
  description text not null check (length(description) between 1 and 200),
  amount numeric(12,2) not null check (amount <> 0),
  agreed_by text,
  created_at timestamptz not null default now(),
  unique (org_id, id),
  foreign key (org_id, job_id) references jobs (org_id, id) on delete cascade
);
create index on job_changes (org_id, job_id);

-- ───────────── money ─────────────
create table invoices (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  number int not null,
  job_id uuid not null, customer_id uuid not null,
  kind text not null check (kind in ('deposit','progress','final')),
  status text not null default 'draft' check (status in ('draft','sent','void')),
  issued_on date not null, due_on date not null,
  lines jsonb not null,
  subtotal numeric(12,2) not null, tax numeric(12,2) not null default 0,
  credits numeric(12,2) not null default 0,
  total numeric(12,2) not null check (total >= 0),
  notes text,
  public_token text not null unique,
  sent_at timestamptz, viewed_at timestamptz, voided_at timestamptz,
  created_at timestamptz not null default now(),
  unique (org_id, id), unique (org_id, number),
  foreign key (org_id, job_id) references jobs (org_id, id),
  foreign key (org_id, customer_id) references customers (org_id, id),
  check (due_on >= issued_on),
  check (total = subtotal + tax - credits)
);
create index on invoices (org_id, job_id);
create index on invoices (org_id, status, due_on);
create unique index one_final_invoice on invoices (org_id, job_id) where kind = 'final' and status <> 'void';

create table payments (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  invoice_id uuid not null,
  amount numeric(12,2) not null check (amount > 0),
  method text not null check (method in ('cash','check','card','transfer','zelle','venmo','financing','other')),
  reference text,
  received_on date not null,
  created_at timestamptz not null default now(),
  voided_at timestamptz,
  unique (org_id, id),
  foreign key (org_id, invoice_id) references invoices (org_id, id)
);
create index on payments (org_id, invoice_id) where voided_at is null;
create index on payments (org_id, received_on) where voided_at is null;

-- ───────────── growth ─────────────
create table activities (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  customer_id uuid not null, lead_id uuid, estimate_id uuid, job_id uuid, invoice_id uuid,
  kind text not null check (kind in ('note','call','text','email','visit','system')),
  body text not null check (length(body) between 1 and 4000),
  user_id uuid references users(id) on delete set null,
  occurred_at timestamptz not null default now(),
  foreign key (org_id, customer_id) references customers (org_id, id) on delete cascade,
  foreign key (org_id, lead_id) references leads (org_id, id) on delete cascade,
  foreign key (org_id, estimate_id) references estimates (org_id, id) on delete cascade,
  foreign key (org_id, job_id) references jobs (org_id, id) on delete cascade,
  foreign key (org_id, invoice_id) references invoices (org_id, id) on delete cascade
);
create index on activities (org_id, customer_id, occurred_at desc);

create table tasks (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  customer_id uuid, lead_id uuid, job_id uuid,
  kind text not null default 'follow_up' check (kind in ('follow_up','visit','todo')),
  title text not null check (length(title) between 1 and 200),
  due_on date not null, due_time time,
  done_at timestamptz,
  created_at timestamptz not null default now(),
  unique (org_id, id),
  foreign key (org_id, customer_id) references customers (org_id, id) on delete cascade,
  foreign key (org_id, lead_id) references leads (org_id, id) on delete cascade,
  foreign key (org_id, job_id) references jobs (org_id, id) on delete cascade
);
create index on tasks (org_id, due_on) where done_at is null;

create table snoozes (
  org_id uuid not null references organizations(id) on delete cascade,
  key text not null, until date not null,
  primary key (org_id, key)
);

create table visuals (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  customer_id uuid, estimate_id uuid,
  file_id uuid not null,
  name text not null check (length(name) between 1 and 120),
  lines jsonb not null default '[]',
  looks jsonb not null default '[]',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (org_id, id),
  foreign key (org_id, customer_id) references customers (org_id, id) on delete cascade,
  foreign key (org_id, estimate_id) references estimates (org_id, id) on delete set null (estimate_id),
  foreign key (org_id, file_id) references files (org_id, id) on delete cascade
);
create index on visuals (org_id, estimate_id);

alter table business_settings add foreign key (org_id, logo_file_id) references files (org_id, id) on delete set null (logo_file_id);

-- ───────────── derived truth ─────────────
-- The pipeline stage is always derived, so it can never disagree with the records.
create view invoice_balances with (security_invoker = true) as
  select i.org_id, i.id as invoice_id, i.job_id, i.customer_id, i.number, i.kind, i.status, i.issued_on, i.due_on, i.total,
         coalesce(p.paid, 0) as paid,
         case when i.status = 'sent' then i.total - coalesce(p.paid, 0) else 0 end as balance
  from invoices i
  left join lateral (select sum(amount) as paid from payments p
    where p.org_id = i.org_id and p.invoice_id = i.id and p.voided_at is null) p on true;

create view job_money with (security_invoker = true) as
  select j.org_id, j.id as job_id,
    j.contract_total + round(coalesce(c.changes,0) * (1 + j.tax_rate_pct/100), 2) as billable_total,
    j.contract_subtotal + coalesce(c.changes,0) as revenue,
    coalesce(c.changes,0) as changes,
    coalesce(b.invoiced,0) as invoiced, coalesce(b.paid,0) as paid, coalesce(b.balance,0) as balance,
    coalesce(b.has_final,false) as has_final,
    m.actual_material, coalesce(m.material_rows,0) as material_rows, coalesce(m.recorded_rows,0) as recorded_rows,
    l.actual_labor, l.actual_hours, coalesce(x.actual_other,0) as actual_other
  from jobs j
  left join lateral (select sum(amount) changes from job_changes c where c.org_id=j.org_id and c.job_id=j.id) c on true
  left join lateral (select sum(b.total) filter (where b.status='sent') invoiced, sum(b.paid) filter (where b.status='sent') paid,
      sum(b.balance) balance, bool_or(b.kind='final' and b.status='sent') has_final
    from invoice_balances b where b.org_id=j.org_id and b.job_id=j.id) b on true
  left join lateral (select sum(round(actual_qty*actual_unit_cost,2)) actual_material, count(*) material_rows,
      count(*) filter (where actual_qty is not null and actual_unit_cost is not null) recorded_rows
    from job_materials m where m.org_id=j.org_id and m.job_id=j.id) m on true
  left join lateral (select sum(amount) actual_labor, sum(hours) actual_hours from job_labor l where l.org_id=j.org_id and l.job_id=j.id) l on true
  left join lateral (select sum(amount) actual_other from job_expenses x where x.org_id=j.org_id and x.job_id=j.id) x on true;

create view pipeline with (security_invoker = true) as
  select l.org_id, l.id as lead_id, l.customer_id, l.property_id, l.source, l.need, l.follow_up_on, l.created_at,
    c.name as customer_name, c.phone, pr.street, pr.city,
    e.id as estimate_id, e.number as estimate_number, e.status as estimate_status, e.sent_at, e.viewed_at, e.valid_until, e.value as estimate_value,
    j.id as job_id, j.number as job_number, j.scheduled_start, j.completed_at, j.contract_total,
    case
      when j.status = 'cancelled' then 'lost'
      when j.status = 'completed' and m.has_final and m.balance <= 0 then 'paid'
      when j.id is not null then j.status
      when l.status = 'lost' then 'lost'
      when e.status = 'declined' then 'declined'
      when e.status in ('sent','viewed') then 'estimate_sent'
      else l.status
    end as stage
  from leads l
  join customers c on c.org_id = l.org_id and c.id = l.customer_id
  left join properties pr on pr.org_id = l.org_id and pr.id = l.property_id
  left join lateral (
    select e.*, (select o.total from estimate_options o where o.org_id = e.org_id and o.estimate_id = e.id
                 order by (o.id = e.approved_option_id) desc nulls last, o.recommended desc, o.sort limit 1) as value
    from estimates e where e.org_id = l.org_id and e.lead_id = l.id
    order by case e.status when 'approved' then 0 when 'viewed' then 1 when 'sent' then 1 when 'draft' then 2 else 3 end, e.created_at desc
    limit 1) e on true
  left join lateral (select j.* from jobs j where j.org_id = l.org_id and j.lead_id = l.id
    order by (j.status = 'cancelled'), j.created_at desc limit 1) j on true
  left join job_money m on m.org_id = l.org_id and m.job_id = j.id;

-- ───────────── row-level security ─────────────
do $$
declare t text;
begin
  for t in select c.table_name from information_schema.columns c
           join information_schema.tables x on x.table_schema=c.table_schema and x.table_name=c.table_name and x.table_type='BASE TABLE'
           where c.table_schema='public' and c.column_name='org_id'
             and c.table_name not in ('sessions','invites','memberships')
  loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy tenant on %I to ffhq_app using (org_id = app_org()) with check (org_id = app_org())', t);
  end loop;
end $$;

alter table organizations enable row level security;
create policy tenant on organizations to ffhq_app using (id = app_org()) with check (id = app_org());
alter table memberships enable row level security;
create policy tenant on memberships to ffhq_app using (org_id = app_org() or user_id = app_user()) with check (org_id = app_org());
alter table users enable row level security;
create policy self_or_colleague on users for select to ffhq_app
  using (id = app_user() or exists (select 1 from memberships m where m.user_id = users.id and m.org_id = app_org()));
create policy self_update on users for update to ffhq_app using (id = app_user()) with check (id = app_user());
-- sessions, invites and auth_attempts are reachable only through the functions below.
alter table sessions enable row level security;
create policy own_sessions on sessions to ffhq_app using (user_id = app_user()) with check (user_id = app_user());
alter table invites enable row level security;
create policy tenant on invites to ffhq_app using (org_id = app_org()) with check (org_id = app_org() and kind = 'member');
alter table auth_attempts enable row level security;

-- Narrow, owner-run doors for the moments before a tenant is known.
create function auth_find_user(p_email text) returns table (id uuid, password_hash text, recovery_hash text)
  language sql security definer set search_path = public as
  $$ select id, password_hash, recovery_hash from users where email = lower(p_email) $$;
create function auth_create_user(p_email text, p_name text, p_password text, p_recovery text) returns uuid
  language sql security definer set search_path = public as
  $$ insert into users (email, name, password_hash, recovery_hash) values (lower(p_email), p_name, p_password, p_recovery) returning id $$;
create function auth_session(p_hash text) returns table (user_id uuid, org_id uuid, role text, user_name text, email text, org_name text, timezone text, is_demo boolean)
  language sql security definer set search_path = public as
  $$ select s.user_id, s.org_id, m.role, u.name, u.email, o.name, o.timezone, o.is_demo
     from sessions s join memberships m on m.org_id = s.org_id and m.user_id = s.user_id
     join users u on u.id = s.user_id join organizations o on o.id = s.org_id
     where s.token_hash = p_hash and s.expires_at > now() $$;
create function auth_throttle(p_key text, p_max int, p_minutes int) returns boolean
  language plpgsql security definer set search_path = public as $$
  begin
    delete from auth_attempts where at < now() - interval '1 day';
    if (select count(*) from auth_attempts where key = p_key and at > now() - make_interval(mins => p_minutes)) >= p_max then return false; end if;
    insert into auth_attempts (key) values (p_key);
    return true;
  end $$;
create function auth_clear(p_key text) returns void language sql security definer set search_path = public as
  $$ delete from auth_attempts where key = p_key $$;
create function auth_reset_password(p_user uuid, p_password text, p_recovery text) returns void
  language sql security definer set search_path = public as $$
    update users set password_hash = p_password, recovery_hash = p_recovery where id = p_user;
    delete from sessions where user_id = p_user $$;
create function invite_peek(p_hash text) returns table (kind text, org_id uuid, org_name text, role text, brand text)
  language sql security definer set search_path = public as
  $$ select i.kind, i.org_id, coalesce(o.name, i.org_name), i.role, i.brand from invites i left join organizations o on o.id = i.org_id
     where i.token_hash = p_hash and i.used_at is null and i.expires_at > now() $$;
create function invite_use(p_hash text) returns boolean language sql security definer set search_path = public as
  $$ with u as (update invites set used_at = now() where token_hash = p_hash and used_at is null and expires_at > now() returning 1)
     select exists (select 1 from u) $$;
create function public_estimate(p_token text) returns table (org_id uuid, estimate_id uuid)
  language sql stable security definer set search_path = public as
  $$ select org_id, id from estimates where public_token = p_token $$;
create function public_invoice(p_token text) returns table (org_id uuid, invoice_id uuid)
  language sql stable security definer set search_path = public as
  $$ select org_id, id from invoices where public_token = p_token $$;
create function public_calendar(p_token text) returns uuid
  language sql stable security definer set search_path = public as
  $$ select org_id from business_settings where calendar_token = p_token $$;
-- Demo sandboxes are disposable; real companies can never match is_demo.
create function demo_sweep() returns setof text language plpgsql security definer set search_path = public as $$
  declare o uuid;
  begin
    for o in select id from organizations where is_demo and created_at < now() - interval '2 days' loop
      return query select storage_key from files where org_id = o;
      delete from payments where org_id = o; delete from activities where org_id = o; delete from invoices where org_id = o;
      delete from jobs where org_id = o;
      delete from users u where exists (select 1 from memberships m where m.user_id = u.id and m.org_id = o)
        and not exists (select 1 from memberships m where m.user_id = u.id and m.org_id <> o);
      delete from organizations where id = o;
    end loop;
  end $$;

revoke all on all functions in schema public from public;
grant usage on schema public to ffhq_app;
grant execute on all functions in schema public to ffhq_app;
grant select, insert, update, delete on all tables in schema public to ffhq_app;
revoke all on auth_attempts, schema_migrations from ffhq_app;
revoke insert, delete on users from ffhq_app;
