-- ============================================================================
-- 先付款后注册 · M1：数据标注 + 收入视图（可整份粘贴执行）
--
-- 这个文件做什么：
--   给 payments 加对账字段；把 7 笔 TEST-/QA- 标为 manual_test；
--   把 2 笔 Waffo 生产店查不到的 PAY_ 单标为 legacy_unverified；
--   新建 v_revenue_verified（只算已核验收入）与 v_payments_needs_review。
--
-- 跑完应该看到：
--   · v_revenue_verified        = 0 行，net_amount = 0.00
--   · v_payments_needs_review   = 9 行
--   · payments 仍是 9 行、总额 224.91；金额/状态/user_id 均未改变
--
-- 执行方式：Supabase SQL Editor 整份粘贴运行。事务包裹，失败整体回滚。
-- 可重复执行：加列用 IF NOT EXISTS；UPDATE 只在值不一致时命中；视图用 REPLACE。
-- ============================================================================

begin;

-- 1) 对账/来源字段
--    guest_order_id 先以普通 uuid 列存在（视图要用）；外键在 M2 补。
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

-- 2) 标注 7 笔内部测试单（TEST-/QA-）
--    只在值不一致时更新，重跑不会刷新 verified_at、不会重复改数据。
update public.payments
set source = 'manual_test',
    is_test = true,
    verified_at = coalesce(verified_at, now()),
    verified_by = coalesce(verified_by, 'migration-2026-11-17')
where (transaction_id like 'TEST-%' or transaction_id like 'QA-%')
  and (
    source is distinct from 'manual_test'
    or is_test is distinct from true
    or verified_at is null
    or verified_by is null
  );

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
)
and (
  source is distinct from 'legacy_unverified'
  or is_test is distinct from false
  or verified_at is not null
  or verified_by is not null
  or reconciliation_note is distinct from 'not found in Waffo store STO_4gw8wb6sc3ujCjcna7akWi on 2026-11-17'
);

-- 4) 只算已核验收入的视图
--    口径：paid 计正数、refunded 计负数；is_test=false 且 source in ('waffo','waffo_backfill')。
--    payments 表本身没有 currency 列（历史金额按 USD 记账），故视图不输出币种。
--    当前数据下应为 0 行：7 笔测试单被排除，2 笔幽灵单被标 legacy_unverified。
create or replace view public.v_revenue_verified as
select
  coalesce(p.user_id::text, p.buyer_email, 'guest:' || p.guest_order_id::text) as payer_key,
  p.sku,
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
group by 1, 2;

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

commit;

-- ============================================================================
-- 跑完自查（只读）
-- 期望：
--   v_revenue_verified      row_count = 0, net_amount = 0.00
--   v_payments_needs_review row_count = 9
--   payments_total          row_count = 9, total_amount = 224.91
-- ============================================================================

select
  'v_revenue_verified' as check_name,
  count(*)::bigint as row_count,
  coalesce(sum(net_amount), 0)::numeric(12,2) as net_amount
from public.v_revenue_verified;

select
  'v_payments_needs_review' as check_name,
  count(*)::bigint as row_count
from public.v_payments_needs_review;

select
  'payments_total' as check_name,
  count(*)::bigint as row_count,
  coalesce(sum(amount), 0)::numeric(12,2) as total_amount
from public.payments;
