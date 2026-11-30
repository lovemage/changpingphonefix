/*
 * 發佈新版本：共用邏輯（netlify/functions/publish.mjs、publish-weekly.mjs）
 *
 * 後台「儲存」的 commit 帶 [skip netlify]，不會觸發部署；
 * 網站只在這兩種情況重新部署（透過 build hook，環境變數 BUILD_HOOK_URL）：
 *   1. 每週一 09:00（台北）自動發佈，有待上線的修改才部署
 *   2. 後台按「發佈新版本」，每週最多 WEEKLY_LIMIT 次（週一 00:00 重置）
 */
import { getStore } from '@netlify/blobs';

export const WEEKLY_LIMIT = 2;
export const REPO = process.env.PUBLISH_REPO || 'lovemage/changpingphonefix';
export const BRANCH = process.env.PUBLISH_BRANCH || 'main';
const TZ_OFFSET_MS = 8 * 3600 * 1000; // Asia/Taipei，無日光節約

/* ---------- 週次（台北時間，週一開始） ---------- */

export function weekStart(now = new Date()) {
  const local = new Date(now.getTime() + TZ_OFFSET_MS);
  const day = (local.getUTCDay() + 6) % 7; // 週一 = 0
  const monday = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - day);
  return new Date(monday - TZ_OFFSET_MS); // 台北週一 00:00 的 UTC 時間
}

export function weekKey(now = new Date()) {
  return 'week-' + new Date(weekStart(now).getTime() + TZ_OFFSET_MS).toISOString().slice(0, 10);
}

export function nextAutoPublish(now = new Date()) {
  const start = weekStart(now).getTime();
  const thisMonday9 = start + 9 * 3600 * 1000;
  return new Date(now.getTime() < thisMonday9 ? thisMonday9 : thisMonday9 + 7 * 24 * 3600 * 1000);
}

/* ---------- 發佈紀錄（Netlify Blobs） ---------- */

function store() {
  return getStore('publish-log');
}

export async function readWeek(now = new Date()) {
  const data = await store().get(weekKey(now), { type: 'json' });
  return { manual: [], auto: [], ...(data || {}) };
}

export async function appendWeek(kind, entry, now = new Date()) {
  const data = await readWeek(now);
  data[kind] = [...(data[kind] || []), entry];
  await store().setJSON(weekKey(now), data);
  return data;
}

export function quota(week, now = new Date()) {
  const used = (week.manual || []).length;
  return {
    limit: WEEKLY_LIMIT,
    used,
    remaining: Math.max(0, WEEKLY_LIMIT - used),
    resetAt: new Date(weekStart(now).getTime() + 7 * 24 * 3600 * 1000).toISOString()
  };
}

/* ---------- 待上線的修改 ---------- */

// 線上版本（build 時寫出的 /version.json）與 GitHub main 比對；任何一步失敗回傳 null（呼叫端視為「不確定」）
export async function pendingChanges(siteOrigin) {
  try {
    const vRes = await fetch(new URL('/version.json', siteOrigin), { headers: { 'cache-control': 'no-cache' } });
    if (!vRes.ok) return null;
    const version = await vRes.json();
    if (!version.commit) return null;
    const headers = { 'user-agent': 'cpfix-publish', accept: 'application/vnd.github+json' };
    if (process.env.GITHUB_TOKEN) headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
    const cRes = await fetch(`https://api.github.com/repos/${REPO}/compare/${version.commit}...${BRANCH}`, { headers });
    if (!cRes.ok) return null;
    const compare = await cRes.json();
    return { version, count: compare.ahead_by || 0 };
  } catch (err) {
    return null;
  }
}

/* ---------- 觸發部署 ---------- */

export async function triggerBuild(title) {
  const hook = process.env.BUILD_HOOK_URL;
  if (!hook) throw new Error('BUILD_HOOK_URL 未設定');
  const url = `${hook}${hook.includes('?') ? '&' : '?'}trigger_title=${encodeURIComponent(title)}`;
  const res = await fetch(url, { method: 'POST', body: '{}' });
  if (!res.ok) throw new Error(`build hook 回應 ${res.status}`);
}

export function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
  });
}
