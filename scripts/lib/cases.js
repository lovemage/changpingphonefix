/*
 * 維修案例資料（_cases/*.md，後台「維修案例」）
 * generate-articles.js、build-portfolio.js、build-news.js（sitemap）共用
 *
 * 每個案例一個檔案（front matter + HTML 內文）。有填「案例說明」的案例會產生獨立頁面 /cases/<slug>/。
 */
'use strict';

const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const AR = require('../../js/article-render.js');

const ROOT = path.join(__dirname, '..', '..');
const CASES_DIR = path.join(ROOT, '_cases');
const MAP_FILE = path.join(ROOT, '.image-map.json');

function parseFrontMatter(raw) {
  const match = raw.replace(/^﻿/, '').match(/^---\s*\r?\n([\s\S]*?)\r?\n---\s*(?:\r?\n([\s\S]*))?$/);
  if (!match) return null;
  return { data: yaml.load(match[1]) || {}, body: match[2] || '' };
}

// 把 CMS 貼上的 markdown 符號轉成純文字，避免畫面出現 ** 或落落長的 alt
function toPlainText(value, maxLength) {
  if (typeof value !== 'string') return value;
  let text = value
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/__(.+?)__/g, '$1')
    .replace(/\*\*/g, '')
    .replace(/^\s*#+\s*/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (maxLength && text.length > maxLength) text = text.slice(0, maxLength).trim() + '…';
  return text;
}

function readImageMap() {
  try {
    return JSON.parse(fs.readFileSync(MAP_FILE, 'utf8'));
  } catch (err) {
    return {};
  }
}

function slugFromFilename(filename) {
  const m = filename.match(/^\d{4}-\d{2}-\d{2}-(.+)\.md$/);
  return (m ? m[1] : filename.replace(/\.md$/, '')).trim();
}

/*
 * 回傳已發佈的案例（新到舊）。
 * 每筆：{ title, slug, date, updated, category, image, alt, excerpt, body, seo_title, seo_description, noindex, hasPage, filename }
 */
function loadCases(options) {
  const log = (options && options.log) || (() => {});
  if (!fs.existsSync(CASES_DIR)) return [];
  const imageMap = readImageMap();
  const swap = (value) => (typeof value === 'string' && imageMap[value] ? imageMap[value].webp : value);
  const usedSlugs = new Set();
  const cases = [];

  fs.readdirSync(CASES_DIR).filter((f) => f.endsWith('.md')).sort().forEach((filename) => {
    let parsed;
    try {
      parsed = parseFrontMatter(fs.readFileSync(path.join(CASES_DIR, filename), 'utf8'));
    } catch (err) {
      log('error', `${filename} 讀取失敗：${err.message}`);
      return;
    }
    if (!parsed) {
      log('error', `${filename} 缺少 front matter，略過。`);
      return;
    }
    const data = parsed.data;
    if (data.published === false) return;

    let slug = String(data.slug || '').trim() || slugFromFilename(filename);
    if (!AR.SLUG_PATTERN.test(slug)) {
      log('error', `${filename} 網址代稱「${slug}」格式不符（只能用英文小寫、數字與連字號），不產生案例頁。`);
      slug = '';
    } else if (usedSlugs.has(slug)) {
      const fixed = `${slug}-${cases.length + 1}`;
      log('warn', `網址代稱「${slug}」重複，${filename} 改用「${fixed}」。`);
      slug = fixed;
    }
    if (slug) usedSlugs.add(slug);

    // 內文圖片也改用 WebP
    const body = String(parsed.body || data.body || '').trim()
      .replace(/(<img\b[^>]*\bsrc=["'])([^"']+)(["'])/gi, (m, pre, src, post) => pre + swap(src) + post);
    const title = toPlainText(String(data.title || ''), 60);
    const item = {
      title,
      slug,
      date: AR.toIso(data.date) || '',
      updated: AR.toIso(data.updated) || '',
      category: AR.CASE_CATEGORIES[data.category] ? data.category : 'iphone',
      image: swap(data.image || ''),
      imageOriginal: data.image || '',
      alt: toPlainText(String(data.alt || ''), 90),
      excerpt: toPlainText(String(data.excerpt || '')),
      body,
      seo_title: String(data.seo_title || '').trim(),
      seo_description: String(data.seo_description || '').trim(),
      noindex: data.noindex === true,
      filename
    };
    // 有說明文字才產生獨立頁（只有一張圖的案例不做頁面，避免內容過少的頁面被 Google 判定為低品質）
    item.hasPage = Boolean(slug) && AR.stripHtml(body).length > 0;
    if (!item.image && !item.title) return;
    cases.push(item);
  });

  cases.sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0) || b.filename.localeCompare(a.filename));
  return cases;
}

module.exports = { loadCases, CASES_DIR, toPlainText };
