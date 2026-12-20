-- Temporary, one-time VK family-book transfers. No family media is stored in Postgres.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.vk_book_exports (
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  vk_user_id bigint not null check (vk_user_id > 0),
  object_path text not null unique,
  file_name text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
alter table private.vk_book_exports enable row level security;
revoke all on table private.vk_book_exports from public, anon, authenticated;

create table if not exists private.vk_book_cleanup_keys (
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now()
);
alter table private.vk_book_cleanup_keys enable row level security;
revoke all on table private.vk_book_cleanup_keys from public, anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('vk-book-transfers', 'vk-book-transfers', false, 52428800, array['text/html'])
on conflict (id) do update
set public = false, file_size_limit = 52428800, allowed_mime_types = array['text/html'];

create or replace function public.create_vk_book_export(
  p_token_hash text, p_vk_user_id bigint, p_object_path text, p_file_name text, p_expires_at timestamptz
) returns void language plpgsql security definer set search_path = ''
as $$
begin
  if p_token_hash !~ '^[0-9a-f]{64}$' or p_vk_user_id <= 0
     or p_object_path !~ '^[0-9a-f]{64}\\.html$'
     or p_file_name is null or length(p_file_name) > 160
     or p_expires_at <= pg_catalog.now()
     or p_expires_at > pg_catalog.now() + interval '10 minutes' then
    raise exception 'invalid_export_metadata';
  end if;
  insert into private.vk_book_exports(token_hash, vk_user_id, object_path, file_name, expires_at)
  values (p_token_hash, p_vk_user_id, p_object_path, p_file_name, p_expires_at);
end;
$$;

create or replace function public.get_vk_book_export(p_token_hash text)
returns table(object_path text, file_name text)
language sql security definer set search_path = ''
as $$
  select e.object_path, e.file_name from private.vk_book_exports e
  where e.token_hash = p_token_hash and e.expires_at > pg_catalog.now() limit 1;
$$;

create or replace function public.consume_vk_book_export(p_token_hash text)
returns table(object_path text, file_name text)
language plpgsql security definer set search_path = ''
as $$
begin
  return query delete from private.vk_book_exports e
  where e.token_hash = p_token_hash and e.expires_at > pg_catalog.now()
  returning e.object_path, e.file_name;
end;
$$;

create or replace function public.list_expired_vk_book_exports()
returns table(token_hash text, object_path text)
language sql security definer set search_path = ''
as $$
  select e.token_hash, e.object_path from private.vk_book_exports e
  where e.expires_at <= pg_catalog.now() order by e.expires_at limit 500;
$$;

create or replace function public.delete_expired_vk_book_exports(p_token_hashes text[])
returns integer language plpgsql security definer set search_path = ''
as $$
declare removed integer;
begin
  delete from private.vk_book_exports e
  where e.token_hash = any(p_token_hashes) and e.expires_at <= pg_catalog.now();
  get diagnostics removed = row_count;
  return removed;
end;
$$;

create or replace function public.verify_vk_book_cleanup_token(p_token text)
returns boolean language sql security definer set search_path = ''
as $$
  select exists (
    select 1 from private.vk_book_cleanup_keys k
    where k.token_hash = pg_catalog.encode(extensions.digest(p_token, 'sha256'), 'hex')
  );
$$;

revoke all on function public.create_vk_book_export(text,bigint,text,text,timestamptz) from public, anon, authenticated;
revoke all on function public.get_vk_book_export(text) from public, anon, authenticated;
revoke all on function public.consume_vk_book_export(text) from public, anon, authenticated;
revoke all on function public.list_expired_vk_book_exports() from public, anon, authenticated;
revoke all on function public.delete_expired_vk_book_exports(text[]) from public, anon, authenticated;
revoke all on function public.verify_vk_book_cleanup_token(text) from public, anon, authenticated;
grant execute on function public.create_vk_book_export(text,bigint,text,text,timestamptz) to service_role;
grant execute on function public.get_vk_book_export(text) to service_role;
grant execute on function public.consume_vk_book_export(text) to service_role;
grant execute on function public.list_expired_vk_book_exports() to service_role;
grant execute on function public.delete_expired_vk_book_exports(text[]) to service_role;
grant execute on function public.verify_vk_book_cleanup_token(text) to service_role;

do $$
declare
  cleanup_token text := pg_catalog.encode(extensions.gen_random_bytes(32), 'hex');
  job_command text;
begin
  if exists (select 1 from cron.job where jobname = 'vk-book-transfer-cleanup') then
    perform cron.unschedule('vk-book-transfer-cleanup');
  end if;
  insert into private.vk_book_cleanup_keys(token_hash)
  values (pg_catalog.encode(extensions.digest(cleanup_token, 'sha256'), 'hex'));
  job_command := pg_catalog.format(
    'select net.http_post(url := %L, headers := %L::jsonb, body := %L::jsonb, timeout_milliseconds := 10000);',
    'https://hfjfjmkvqdqmdkcdeoxj.supabase.co/functions/v1/vk-book-transfer?action=cleanup',
    pg_catalog.jsonb_build_object('content-type','application/json','x-cleanup-token',cleanup_token)::text,
    '{}'
  );
  perform cron.schedule('vk-book-transfer-cleanup', '* * * * *', job_command);
end;
$$;
