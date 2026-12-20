-- Roll back the failed temporary VK book-download handoff.
-- The bucket is intentionally not deleted here: Supabase Storage protects its
-- internal tables from direct SQL deletion. It is empty and remains private.
do $$
declare
  j record;
begin
  for j in select jobid from cron.job where jobname = 'vk-book-transfer-cleanup' loop
    perform cron.unschedule(j.jobid);
  end loop;
end;
$$;

drop function if exists public.create_vk_book_export(text,bigint,text,text,timestamptz);
drop function if exists public.get_vk_book_export(text);
drop function if exists public.consume_vk_book_export(text);
drop function if exists public.list_expired_vk_book_exports();
drop function if exists public.delete_expired_vk_book_exports(text[]);
drop function if exists public.verify_vk_book_cleanup_token(text);

drop table if exists private.vk_book_exports;
drop table if exists private.vk_book_cleanup_keys;
