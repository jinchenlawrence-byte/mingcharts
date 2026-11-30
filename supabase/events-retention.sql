-- 第一方统计事件保留期 · 14 个月（隐私政策 §4.3 / §7）
--
-- 目的：每天删除 created_at 早于 14 个月的 events 记录，让政策里的
--   「Event records are kept for up to 14 months and then deleted」可兑现。
--
-- 为什么不用 Vercel Cron：Hobby 套餐每日最多一次，且清理属于数据库内务，
--   放在 Supabase 侧更合适（与 ai_runs 的 30 天保留同一思路）。
--
-- 执行方式：Supabase Dashboard → SQL Editor 整段执行；幂等，可重复执行。
-- 前置：Database → Extensions 启用 pg_cron（下面也会尝试创建；已启用时 no-op）。
--
-- 核对：
--   select * from cron.job where jobname = 'events_retention_14m';
--   select status, return_message, start_time
--   from cron.job_run_details
--   where jobid = (select jobid from cron.job where jobname = 'events_retention_14m')
--   order by start_time desc limit 10;
-- 取消：
--   select cron.unschedule('events_retention_14m');
-- ============================================================================

begin;

create extension if not exists pg_cron with schema pg_catalog;

-- 幂等：先按 jobname 撤掉旧任务（不存在则跳过），再重建
do $outer$
declare
  v_job_id bigint;
begin
  select jobid into v_job_id from cron.job where jobname = 'events_retention_14m';
  if v_job_id is not null then
    perform cron.unschedule(v_job_id);
  end if;
end
$outer$;

-- 每天 04:40 UTC 执行一次（避开 ai_runs 的 04:20）
select cron.schedule(
  'events_retention_14m',
  '40 4 * * *',
  $$delete from public.events where created_at < now() - interval '14 months'$$
);

-- 首次执行时顺手清一次历史数据（当前 events 最早 2026-10-21，实际为 no-op）
delete from public.events where created_at < now() - interval '14 months';

commit;
