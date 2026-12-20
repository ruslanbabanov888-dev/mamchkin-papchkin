-- Correct the path check to compare the exact token-derived object name.
create or replace function public.create_vk_book_export(
  p_token_hash text, p_vk_user_id bigint, p_object_path text, p_file_name text, p_expires_at timestamptz
) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_token_hash !~ '^[0-9a-f]{64}$' or p_vk_user_id <= 0
     or p_object_path <> p_token_hash || '.html'
     or p_file_name is null or length(p_file_name) > 160
     or p_expires_at <= pg_catalog.now()
     or p_expires_at > pg_catalog.now() + interval '10 minutes' then
    raise exception 'invalid_export_metadata';
  end if;
  insert into private.vk_book_exports(token_hash, vk_user_id, object_path, file_name, expires_at)
  values (p_token_hash, p_vk_user_id, p_object_path, p_file_name, p_expires_at);
end;
$$;