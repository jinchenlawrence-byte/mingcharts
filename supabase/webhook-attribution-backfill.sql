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

-- 4) 2026-12-01 收尾：用户确认 2026-10 接入期使用的是 Waffo 测试模式。
--    生产交易列表只有 1 笔真实成交（10-21 年运 $19.99，jinchenlawrence@gmail.com，已退款），
--    其余 22 条在生产列表查无此单，统一标记 historical_test。
--    以下 update 只作用于仍未定性的行，不影响已 matched 的 2 条，
--    也不影响真实退款事件 REF_1mp5JvxyKUZiFBs5cBl0Wo（保持 unresolved）。
update public.processed_webhooks
set resolution = 'historical_test',
    notes = '2026-12-01 确认为 2026-10 接入期 Waffo 测试模式事件，生产交易列表无对应单'
where resolution = 'unresolved'
  and event_id <> 'REF_1mp5JvxyKUZiFBs5cBl0Wo';

-- 5) 2026-12-01 收尾：matched 只代表「渠道真实成交」。
--    下列 2 笔仅有本地 payments 行、生产交易列表查无此单，属测试模式本地流水，
--    统一改为 historical_test（退款事件 REF_1mp5… 仍保持 unresolved）。
update public.processed_webhooks
set resolution = 'historical_test',
    notes = '2026-12-01 确认为 2026-10 接入期 Waffo 测试模式本地流水（生产交易列表无此单），不计真实成交'
where resolution = 'matched'
  and event_id in ('PAY_6F6vfkZqkXS86ilgrMaJT6', 'PAY_0y0WaosKAwemZ4KPUlQQId');

-- 回填后核对（预期：historical_test 24、unresolved 1（退款）、matched 0、总 25）
-- select resolution, count(*) from public.processed_webhooks group by 1 order by 1;
