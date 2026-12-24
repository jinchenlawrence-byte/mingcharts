-- ============================================================================
-- 先付款后注册（游客结账）数据库迁移草案
--
-- 状态：DRAFT，尚未执行；生产库不要直接跑。
-- 执行方式：Supabase SQL Editor 手工执行（本项目没有 migration runner）。
--
-- 执行顺序（严格按 M1 → 确认 → M2）：
--   M1  数据标注 + 收入视图          —— 只加列/索引/视图 + 标注 9 行，不改金额/状态/user_id
--   M2  游客订单表 + RPC + RLS       —— 新表/新列/新函数，不碰现有查询
--
-- 设计文档：2026-11-17/guest-checkout-binding/outputs/
--           guest-checkout-order-binding-design_2026-11-17.md
--
-- 硬约束：
--   · 不改现有登录用户的结账/报告/权益/退款逻辑；
--   · 不删除、不改写 payments 现有 9 行的金额/状态/user_id；
--   · 不在生产库用真实卡测试；
--   · 本文件全部语句幂等，可重复执行（M2 的 RPC 用 CREATE OR REPLACE）。
-- ============================================================================


-- ############################################################################
-- M1：数据标注 + 收入视图（最小改动，可先单独执行）
-- ############################################################################

-- 1) 给 payments 增加对账/来源字段。
--    guest_order_id 先以普通 uuid 列存在（M1 的视图要用），FK 在 M2 补，避免 M1 依赖尚未创建的表。
alter table public.payments
  add column if not exists buyer_email text,
  add column if not exists guest_order_id uuid,
  add column if not exists source text not null default 'waffo'
    check (source in ('waffo','waffo_backfill','manual_test','legacy_unverified','manual_grant')),
  add column if not exists is_test boolean not null default false,
  add column if not exists verified_at timestamptz,
  add column if not exists verified_by text,
  add column if not exists reconciliation_note text;

create index if not exists idx_payments_buyer_email
  on public.payments (lower(buyer_email));

-- 2) 标注 7 笔内部测试单（TEST-/QA-），不删除、不改金额
update public.payments
set source = 'manual_test',
    is_test = true,
    verified_at = now(),
    verified_by = 'migration-2026-11-17'
where transaction_id like 'TEST-%'
   or transaction_id like 'QA-%';

-- 3) 标注 2 笔 Waffo 生产店查不到的历史单（$54.98，站主 mingcharts@163.com）
--    Waffo 店：STO_4gw8wb6sc3ujCjcna7akWi
update public.payments
set source = 'legacy_unverified',
    is_test = false,
    verified_at = null,
    verified_by = null,
    reconciliation_note = 'not found in Waffo store STO_4gw8wb6sc3ujCjcna7akWi on 2026-11-17'
where transaction_id in (
  'PAY_6F6vfkZqkXS86ilgrMaJT6',
  'PAY_0y0WaosKAwemZ4KPUlQQId'
);

-- 4) 只算已核验收入的视图
--    口径：status='paid' 计入正数，status='refunded' 计入负数；
--          is_test=false 且 source in ('waffo','waffo_backfill')。
--    当前数据下应为 0 行 / 净额 0：7 笔测试单被排除，2 笔幽灵单被标 legacy_unverified。
create or replace view public.v_revenue_verified as
select
  coalesce(p.user_id::text, p.buyer_email, 'guest:' || p.guest_order_id::text) as payer_key,
  p.sku,
  p.currency,
  count(*) filter (where p.status = 'paid') as paid_count,
  coalesce(sum(
    case
      when p.status = 'paid' then p.amount
      when p.status = 'refunded' then -p.amount
      else 0
    end
  ), 0) as net_amount
from public.payments p
where p.is_test = false
  and p.source in ('waffo', 'waffo_backfill')
group by 1, 2, 3;

-- 5) 待人工对账视图（当前应为 9 行：7 测试 + 2 幽灵）
create or replace view public.v_payments_needs_review as
select *
from public.payments
where source = 'legacy_unverified'
   or is_test = true;

comment on column public.payments.source is
  'waffo=渠道已核验；waffo_backfill=人工补录；manual_test=内部测试；legacy_unverified=渠道查不到；manual_grant=人工赠送';
comment on column public.payments.is_test is
  '内部测试/QA 流水；收入视图与对外报表必须排除';
comment on column public.payments.reconciliation_note is
  '对账备注：说明为什么该行不在 Waffo 生产店或被排除';

-- 验证（手工执行，不要写进自动化）：
--   select count(*) from public.payments;                          -- 应为 9
--   select source, is_test, count(*), sum(amount)
--     from public.payments group by 1,2 order by 1;               -- manual_test 7 / legacy 2
--   select * from public.v_revenue_verified;                      -- 应为 0 行
--   select count(*) from public.v_payments_needs_review;          -- 应为 9


-- ############################################################################
-- M2：游客订单表、凭证、RPC、RLS（等 M1 结果确认后再执行）
-- ############################################################################

-- 1) 游客订单：账号不存在时的报告归属实体
create table if not exists public.guest_orders (
  id uuid primary key default gen_random_uuid(),

  -- 商户单号：MCG-<guest_order_id>-<13位时间戳>；与 MC-<userId>-<ts> 区分
  order_merchant_external_id text not null unique,

  -- Waffo 收银台收集；创建时为空，支付回调补全
  buyer_email text,

  -- 第一方匿名 cookie，仅用于付款前查重
  guest_cookie_id uuid,

  locale text not null default 'zh-Hans'
    check (locale in ('zh-Hans','zh-Hant','en')),

  -- 首期只开命书；其余 4 个报告 + bundle3 暂不开放
  sku text not null
    check (sku in ('fatebook','annual_report','hemun','ziwei_deep','geo')),

  amount numeric(10,2) not null check (amount >= 0),
  currency text not null default 'USD',

  status text not null default 'created'
    check (status in ('created','paid','generating','ready','failed','claimed','refunded','expired')),

  -- 生成输入快照（出生信息 / 合婚双方 / 目标年份 / 命盘 input）
  report_input jsonb not null,
  -- 命书专用：/api/paipan 的完整命盘快照，认领时物化 charts
  chart_snapshot jsonb,
  -- 查重：sha256(sku + canonical(report_input))
  input_fingerprint text not null,

  -- 生成物：认领前只存在这里，不写 reports
  report_title text,
  report_result jsonb,

  -- 认领凭证：只存 SHA-256；raw token 只出现在邮件
  claim_token_hash text not null unique,
  claim_expires_at timestamptz not null,
  claim_revoked_at timestamptz,

  claimed_user_id uuid references public.profiles(id) on delete set null,
  claimed_at timestamptz,
  report_id uuid references public.reports(id) on delete set null,

  paid_at timestamptz,
  first_viewed_at timestamptz,
  refunded_at timestamptz,
  amount_mismatch boolean not null default false,

  generation_attempts int not null default 0,
  last_error text,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  -- 认领必须有邮箱；付款/生成阶段允许暂时为空，避免 webhook 因缺邮箱丢账
  constraint guest_orders_claim_requires_email
    check (claimed_user_id is null or buyer_email is not null)
);

create index if not exists idx_guest_orders_status_created
  on public.guest_orders (status, created_at);

create index if not exists idx_guest_orders_buyer_email
  on public.guest_orders (lower(buyer_email));

create index if not exists idx_guest_orders_claimed_user
  on public.guest_orders (claimed_user_id);

create index if not exists idx_guest_orders_cookie
  on public.guest_orders (guest_cookie_id, sku, input_fingerprint);

-- 查重用；不建唯一索引（支付已发生后硬拦会让 webhook 报错）
create index if not exists idx_guest_orders_dedupe
  on public.guest_orders (sku, input_fingerprint, lower(buyer_email));

-- 2) 审计流水
create table if not exists public.guest_order_events (
  id bigserial primary key,
  guest_order_id uuid not null references public.guest_orders(id) on delete cascade,
  event text not null check (event in (
    'created','paid','generation_started','generation_succeeded','generation_failed',
    'claim_email_sent','claim_email_failed','claimed','refunded','expired','duplicate'
  )),
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_guest_order_events_order
  on public.guest_order_events (guest_order_id, created_at);

-- 3) payments 关联游客订单（M1 已加 buyer_email/source/is_test/guest_order_id 普通列）
--    M1 的 guest_order_id 不带 FK；这里补约束（幂等，不重复添加）。
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'payments_guest_order_id_fkey'
      and conrelid = 'public.payments'::regclass
  ) then
    alter table public.payments
      add constraint payments_guest_order_id_fkey
      foreign key (guest_order_id) references public.guest_orders(id)
      on delete set null;
  end if;
end $$;

create index if not exists idx_payments_guest_order
  on public.payments (guest_order_id);

-- 4) reports 反向追溯（user_id 仍然 NOT NULL，认领时才插入）
alter table public.reports
  add column if not exists guest_order_id uuid
    references public.guest_orders(id) on delete set null;

create unique index if not exists idx_reports_guest_order_unique
  on public.reports (guest_order_id)
  where guest_order_id is not null;

-- 5) webhook 对账字段（只存定位信息，不存完整 payload）
alter table public.processed_webhooks
  add column if not exists order_id text,
  add column if not exists payment_id text,
  add column if not exists order_merchant_external_id text,
  add column if not exists buyer_email text,
  add column if not exists amount numeric(10,2),
  add column if not exists resolution text
    check (resolution in ('matched','guest_matched','historical_test','backfilled','unresolved')),
  add column if not exists notes text;

-- 只做标注，不自动补账：现有 23 条回调里，凡 event_id 不在 payments.transaction_id 的，
-- 先标 unresolved，等 Waffo Dashboard 人工核对。不要在这里 INSERT payments。
update public.processed_webhooks w
set resolution = 'unresolved'
where w.resolution is null
  and not exists (
    select 1 from public.payments p
    where p.transaction_id = w.event_id
  );

-- 6) RLS：游客订单与审计表只允许 service_role
alter table public.guest_orders enable row level security;
alter table public.guest_order_events enable row level security;

-- 不要创建任何 anon/authenticated policy。
revoke all on public.guest_orders from anon, authenticated;
revoke all on public.guest_order_events from anon, authenticated;

grant select, insert, update, delete on public.guest_orders to service_role;
grant select, insert, update, delete on public.guest_order_events to service_role;
grant usage, select on sequence public.guest_order_events_id_seq to service_role;

-- 7) 认领 RPC：幂等、单订单单账号、邮箱匹配
--    命书的 charts 物化由服务端 TS 在调用前完成，并传入 p_chart_id。
create or replace function public.claim_guest_order(
  p_token_hash text,
  p_user_id uuid,
  p_email text,
  p_chart_id uuid default null
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.guest_orders%rowtype;
  v_report_id uuid;
  v_kind text;
  v_input jsonb;
  v_result jsonb;
  v_cache_key text;
begin
  if p_token_hash is null or p_user_id is null or p_email is null then
    raise exception 'CLAIM_INVALID_ARGUMENT';
  end if;

  select * into v_order
  from public.guest_orders
  where claim_token_hash = p_token_hash
  for update;

  if not found then
    raise exception 'CLAIM_NOT_FOUND';
  end if;

  if v_order.claim_revoked_at is not null then
    raise exception 'CLAIM_REVOKED';
  end if;

  if v_order.claim_expires_at <= now() then
    raise exception 'CLAIM_EXPIRED';
  end if;

  if v_order.buyer_email is null
     or lower(v_order.buyer_email) <> lower(p_email) then
    raise exception 'CLAIM_EMAIL_MISMATCH';
  end if;

  -- 同一用户重复打开幂等；不同用户一律拒绝
  if v_order.claimed_user_id is not null then
    if v_order.claimed_user_id = p_user_id then
      return v_order.report_id;
    end if;
    raise exception 'CLAIM_ALREADY_CLAIMED';
  end if;

  if v_order.status <> 'ready' then
    raise exception 'CLAIM_NOT_READY';
  end if;

  v_kind := case
    when v_order.sku = 'annual_report' then 'annual'
    when v_order.sku = 'ziwei_deep' then 'ziwei'
    else v_order.sku
  end;

  if v_kind = 'fatebook' then
    if p_chart_id is null then
      raise exception 'FATEBOOK_CHART_REQUIRED';
    end if;
    -- 命盘必须属于当前认领账号（服务端物化时写入 user_id）
    if not exists (
      select 1 from public.charts c
      where c.id = p_chart_id and c.user_id = p_user_id
    ) then
      raise exception 'FATEBOOK_CHART_NOT_OWNED';
    end if;
    v_input := jsonb_build_object('chart_id', p_chart_id);
    v_result := jsonb_build_object('source', 'fatebook', 'chart_id', p_chart_id);
    v_cache_key := p_chart_id::text;
  else
    if v_order.report_result is null then
      raise exception 'CLAIM_REPORT_MISSING';
    end if;
    v_input := v_order.report_input;
    v_result := v_order.report_result;
    v_cache_key := null;
  end if;

  begin
    insert into public.reports (
      user_id, kind, title, input, result, cache_key, guest_order_id
    ) values (
      p_user_id, v_kind, coalesce(v_order.report_title, v_order.sku),
      v_input, v_result, v_cache_key, v_order.id
    )
    returning id into v_report_id;
  exception when unique_violation then
    -- 命书同盘已存在报告：复用已有行，不重复插入
    select id into v_report_id
    from public.reports
    where user_id = p_user_id
      and kind = v_kind
      and cache_key is not distinct from v_cache_key
    limit 1;

    if v_report_id is null then
      raise;
    end if;
  end;

  -- 命书要把 chart_id 一并回填，否则现有「按盘判定是否已付费」的权益逻辑认不到
  update public.payments
  set user_id = p_user_id,
      chart_id = coalesce(p_chart_id, chart_id)
  where guest_order_id = v_order.id
    and user_id is null;

  update public.guest_orders
  set claimed_user_id = p_user_id,
      claimed_at = now(),
      report_id = v_report_id,
      claim_revoked_at = now(),
      status = 'claimed',
      updated_at = now()
  where id = v_order.id;

  insert into public.guest_order_events (guest_order_id, event, detail)
  values (
    v_order.id,
    'claimed',
    jsonb_build_object('user_id', p_user_id, 'report_id', v_report_id)
  );

  return v_report_id;
end;
$$;

revoke all on function public.claim_guest_order(text, uuid, text, uuid)
  from PUBLIC, anon, authenticated;
grant execute on function public.claim_guest_order(text, uuid, text, uuid)
  to service_role;

-- 8) 未认领提醒队列（1/7/30 天；90 天清理由 cron 处理）
create or replace view public.v_guest_orders_unclaimed as
select id, buyer_email, sku, paid_at, claim_expires_at, status, generation_attempts
from public.guest_orders
where claimed_user_id is null
  and status in ('paid','generating','ready','failed')
  and paid_at is not null
  and paid_at < now() - interval '7 days';

-- 验证（手工执行）：
--   select column_name, data_type
--     from information_schema.columns
--     where table_name in ('guest_orders','guest_order_events')
--     order by table_name, ordinal_position;
--   select relrowsecurity from pg_class
--     where relname in ('guest_orders','guest_order_events');       -- 均应为 true
--   select proname, prosecdef from pg_proc
--     where proname = 'claim_guest_order';                           -- prosecdef=true
--   -- RPC 手工测试需用 service_role，并准备一条 status='ready' 的 guest_orders；
--   -- 不在生产库用真实数据跑，建议 staging/本地 Supabase 验证。
