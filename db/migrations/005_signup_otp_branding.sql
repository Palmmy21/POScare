-- 005: phone-verified sign-up (4-digit OTP), customer-page theme + logo, decorated table QR

alter table users
  add column phone text unique check (phone ~ '^0[0-9]{8,9}$'),
  add column phone_verified_at timestamptz,
  add column full_name text check (full_name is null or length(full_name) <= 80);

create table phone_otps (
  id                uuid primary key default gen_random_uuid(),
  phone             text not null check (phone ~ '^0[0-9]{8,9}$'),
  code_hash         text not null,
  ip                text,
  attempts          int not null default 0,
  expires_at        timestamptz not null,
  verified_at       timestamptz,
  verify_token_hash text unique,
  consumed_at       timestamptz,
  created_at        timestamptz not null default now()
);
create index phone_otps_phone on phone_otps (phone, created_at desc);
create index phone_otps_ip on phone_otps (ip, created_at desc);

alter table stores
  add column theme jsonb not null default '{}'::jsonb check (jsonb_typeof(theme) = 'object'),
  add column logo_url text check (logo_url is null or logo_url ~ '^/api/images/[0-9a-f-]{36}$'),
  add column qr_design jsonb not null default '{}'::jsonb check (jsonb_typeof(qr_design) = 'object');
