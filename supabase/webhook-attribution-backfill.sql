-- ============================================================================
-- 2026-11-30 一次性对账回填：processed_webhooks 归属到 payments
--
-- 背景：processed_webhooks 此前只写 (event_type,event_id)，25 条回调的
--       payment_id / order_id / amount / resolution 全为空，无法对账。
--       代码已在处理完成后回填（见 src/app/api/webhooks/waffo/route.ts），
--       本文件只补历史存量。
--
-- 口径：只改对账元数据，不改 payments、不改权益、不补造付款行。
--       event_id 能对上 payments.transaction_id 的标 matched；
--       对不上的标 unresolved，等 Waffo Dashboard 人工核对。
-- 幂等：可重复执行。
-- ============================================================================

-- 1) event_id = payments.transaction_id 的，回填付款归属
update public.processed_webhooks w
set resolution = 'matched',
    payment_id = p.transaction_id,
    order_merchant_external_id = coalesce(w.order_merchant_external_id, p.order_merchant_external_id),
    amount = coalesce(w.amount, p.amount),
    buyer_email = coalesce(w.buyer_email, p.buyer_email),
    notes = coalesce(w.notes, 'backfill 2026-11-30: event_id = payments.transaction_id')
from public.payments p
where p.transaction_id = w.event_id
  and w.resolution is distinct from 'matched';

-- 2) 其余仍未定性的，统一标 unresolved（不伪造归属）
update public.processed_webhooks
set resolution = 'unresolved',
    notes = coalesce(notes, 'backfill 2026-11-30: no matching payments row')
where resolution is null;

-- 3) 历史脚本标过 unresolved 但没有说明的，补齐备注
update public.processed_webhooks
set notes = 'backfill 2026-11-30: no matching payments row'
where resolution = 'unresolved' and notes is null;

-- 回填后核对（预期：matched 2、unresolved 23、总 25）
-- select resolution, count(*) from public.processed_webhooks group by 1 order by 1;
