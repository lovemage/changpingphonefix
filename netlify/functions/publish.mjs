/*
 * 後台「發佈新版本」
 *   GET  /.netlify/functions/publish  → 本週剩餘次數、下次自動發佈時間
 *   POST /.netlify/functions/publish  → 觸發部署（每週最多 WEEKLY_LIMIT 次）
 * 兩者都需要後台登入（Netlify Identity 的 JWT，Authorization: Bearer）。
 */
import { WEEKLY_LIMIT, readWeek, appendWeek, quota, nextAutoPublish, pendingChanges, triggerBuild, json } from '../lib/publish.mjs';

// 向 Netlify Identity 驗證 token，回傳使用者（失敗回傳 null）
async function currentUser(req) {
  const auth = req.headers.get('authorization') || '';
  if (!/^Bearer\s+\S+/.test(auth)) return null;
  try {
    const res = await fetch(new URL('/.netlify/identity/user', req.url), { headers: { authorization: auth } });
    return res.ok ? await res.json() : null;
  } catch (err) {
    return null;
  }
}

function status(week, now) {
  const last = (week.manual || []).concat(week.auto || []).sort((a, b) => (a.at < b.at ? 1 : -1))[0] || null;
  return {
    quota: quota(week, now),
    nextAutoPublish: nextAutoPublish(now).toISOString(),
    lastTrigger: last
  };
}

export default async (req) => {
  const user = await currentUser(req);
  if (!user) return json({ error: '登入已過期，請重新整理後台再試一次。' }, 401);

  const now = new Date();
  const week = await readWeek(now);

  if (req.method === 'GET') return json(status(week, now));
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  if ((week.manual || []).length >= WEEKLY_LIMIT) {
    return json({ error: `本週 ${WEEKLY_LIMIT} 次手動發佈已用完，修改會在週一 09:00 自動上線。`, ...status(week, now) }, 429);
  }

  // 沒有新修改就不部署（比對失敗時不擋，避免誤判）
  const pending = await pendingChanges(new URL(req.url).origin);
  if (pending && pending.count === 0) {
    return json({ error: '目前沒有尚未上線的修改，不需要發佈。', ...status(week, now) }, 409);
  }

  try {
    await triggerBuild(`後台發佈新版本（${user.email || '後台使用者'}）`);
  } catch (err) {
    console.error('[publish]', err.message);
    return json({ error: '發佈失敗，請稍後再試；若持續失敗請聯絡網站管理員。', ...status(week, now) }, 502);
  }

  const updated = await appendWeek('manual', { at: now.toISOString(), by: user.email || '' }, now);
  return json({ ok: true, ...status(updated, now) });
};
