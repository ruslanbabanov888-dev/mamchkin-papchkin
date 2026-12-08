create table if not exists public.vk_payment_orders (
  order_id bigint not null,
  is_test boolean not null default false,
  vk_user_id bigint not null check (vk_user_id > 0),
  product_id text not null check (product_id in ('waiting_deck','team_deck','secret_deck','family_archive')),
  price_votes integer not null check (price_votes in (50,99)),
  status text not null check (status in ('chargeable','canceled','refunded')),
  app_order_id bigint not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (order_id,is_test)
);
create index if not exists vk_payment_orders_user_product_idx on public.vk_payment_orders(vk_user_id,product_id,status);
create table if not exists public.vk_deck_entitlements (
  vk_user_id bigint not null check (vk_user_id > 0),
  product_id text not null check (product_id in ('waiting_deck','team_deck','secret_deck','family_archive')),
  active boolean not null default true,
  purchased_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (vk_user_id,product_id)
);
alter table public.vk_payment_orders enable row level security;
alter table public.vk_deck_entitlements enable row level security;
comment on table public.vk_payment_orders is 'Idempotent VK Votes order ledger. Contains payment metadata only; no family media or personal notes.';
comment on table public.vk_deck_entitlements is 'Server-authoritative permanent VK deck purchases by VK user ID. Contains no family media or personal notes.';

create or replace function public.record_vk_payment_order(
  p_order_id bigint,p_is_test boolean,p_vk_user_id bigint,p_product_id text,p_price_votes integer,p_status text
) returns bigint language plpgsql security definer set search_path=public as $$
declare v_app_order_id bigint; v_existing public.vk_payment_orders%rowtype;
begin
  if p_order_id<=0 or p_vk_user_id<=0
    or p_product_id not in ('waiting_deck','team_deck','secret_deck','family_archive')
    or p_price_votes not in (50,99)
    or p_status not in ('chargeable','canceled','refunded') then
    raise exception 'invalid_vk_payment_order';
  end if;
  v_app_order_id:=p_order_id;
  insert into public.vk_payment_orders(order_id,is_test,vk_user_id,product_id,price_votes,status,app_order_id)
  values(p_order_id,p_is_test,p_vk_user_id,p_product_id,p_price_votes,p_status,v_app_order_id)
  on conflict(order_id,is_test) do nothing;
  select * into v_existing from public.vk_payment_orders where order_id=p_order_id and is_test=p_is_test for update;
  if v_existing.vk_user_id<>p_vk_user_id or v_existing.product_id<>p_product_id or v_existing.price_votes<>p_price_votes then
    raise exception 'vk_order_replay_mismatch';
  end if;
  if v_existing.status in ('refunded','canceled') and p_status='chargeable' then return v_existing.app_order_id; end if;
  if p_status='chargeable' then
    update public.vk_payment_orders set status='chargeable',updated_at=now() where order_id=p_order_id and is_test=p_is_test;
    insert into public.vk_deck_entitlements(vk_user_id,product_id,active) values(p_vk_user_id,p_product_id,true)
    on conflict(vk_user_id,product_id) do update set active=true,updated_at=now();
  elsif p_status='refunded' then
    update public.vk_payment_orders set status='refunded',updated_at=now() where order_id=p_order_id and is_test=p_is_test;
    update public.vk_deck_entitlements e set active=exists(
      select 1 from public.vk_payment_orders o where o.vk_user_id=p_vk_user_id and o.product_id=p_product_id
      and o.status='chargeable' and not(o.order_id=p_order_id and o.is_test=p_is_test)
    ),updated_at=now() where e.vk_user_id=p_vk_user_id and e.product_id=p_product_id;
  elsif v_existing.status<>'chargeable' then
    update public.vk_payment_orders set status='canceled',updated_at=now() where order_id=p_order_id and is_test=p_is_test;
  end if;
  return v_existing.app_order_id;
end; $$;
revoke all on function public.record_vk_payment_order(bigint,boolean,bigint,text,integer,text) from public,anon,authenticated;
grant execute on function public.record_vk_payment_order(bigint,boolean,bigint,text,integer,text) to service_role;
