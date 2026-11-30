/*
 * 每週一 09:00（台北）自動發佈：有尚未上線的修改才部署
 * 排程以 UTC 表示：週一 01:00 UTC = 台北 09:00
 */
import { appendWeek, pendingChanges, triggerBuild } from '../lib/publish.mjs';

export default async () => {
  const origin = process.env.URL;
  const pending = origin ? await pendingChanges(origin) : null;
  if (pending && pending.count === 0) {
    console.log('[publish-weekly] 沒有新修改，略過本週自動發佈');
    return new Response('skipped');
  }
  // 比對失敗（pending 為 null）時仍發佈，寧可多部署一次也不要漏掉
  await triggerBuild('每週一自動發佈');
  await appendWeek('auto', { at: new Date().toISOString(), pending: pending ? pending.count : null });
  console.log(`[publish-weekly] 已觸發部署（待上線 ${pending ? pending.count : '未知'} 筆）`);
  return new Response('triggered');
};

export const config = {
  schedule: '0 1 * * 1'
};
