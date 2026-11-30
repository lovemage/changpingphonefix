/*
 * 維修案例建置
 * 產出：
 *   /cases/<slug>/index.html   每個有說明文案的案例一個獨立頁（完整 SEO meta、Open Graph、JSON-LD）
 *   /portfolio.html            CASES:START / CASES:END 之間寫入案例卡片（不必執行 JS 就讀得到內容）
 * 資料來源：_cases/*.md（scripts/lib/cases.js）
 */
'use strict';

const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const AR = require('../js/article-render.js');
const { loadCases } = require('./lib/cases.js');
const { renderPage, organizationLd } = require('./lib/layout.js');

const ROOT = path.join(__dirname, '..');
const PAGE = path.join(ROOT, 'portfolio.html');
const CASES_OUT = path.join(ROOT, 'cases');
const START = '<!-- CASES:START -->';
const END = '<!-- CASES:END -->';
const SITE = AR.SITE;

function readContact() {
  try {
    return yaml.load(fs.readFileSync(path.join(ROOT, '_data', 'contact.yml'), 'utf8')) || {};
  } catch (err) {
    return {};
  }
}

function writeFile(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

function renderCasePage(item, related, contact) {
  const post = AR.caseToPost(item);
  const meta = AR.buildMeta(post);
  const main = AR.renderArticleMain(post, { contact, section: AR.CASES_SECTION });

  const relatedHtml = related.length
    ? `<section class="article-related" aria-labelledby="related-heading">
	<h2 id="related-heading" class="article-related-title">更多維修案例</h2>
	<div class="news-card-grid">
		${related.map((c) => AR.renderCard(AR.caseToPost(c), { headingTag: 'h3' })).join('\n\t\t')}
	</div>
	<p class="news-more-wrap"><a class="article-btn" href="/portfolio.html">查看全部維修案例</a></p>
</section>`
    : '';

  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: meta.title,
      description: meta.description,
      image: [AR.absoluteUrl(meta.image)],
      datePublished: meta.published,
      dateModified: meta.modified,
      inLanguage: 'zh-TW',
      author: organizationLd(),
      publisher: organizationLd(),
      mainEntityOfPage: { '@type': 'WebPage', '@id': meta.url },
      url: meta.url,
      articleSection: '維修案例'
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: '首頁', item: SITE.url + '/' },
        { '@type': 'ListItem', position: 2, name: '維修案例', item: SITE.url + '/portfolio.html' },
        { '@type': 'ListItem', position: 3, name: meta.title, item: meta.url }
      ]
    }
  ];

  return renderPage({
    active: 'cases',
    title: meta.fullTitle,
    ogTitle: meta.seoTitle,
    description: meta.description,
    canonical: meta.url,
    image: meta.image,
    imageAlt: meta.imageAlt,
    preloadImage: item.image,
    noindex: meta.noindex,
    article: { published: meta.published, modified: meta.modified, tags: [], section: '維修案例' },
    jsonLd,
    contact,
    main: main + relatedHtml
  });
}

function buildCasePages(cases, contact) {
  fs.rmSync(CASES_OUT, { recursive: true, force: true });
  const withPage = cases.filter((c) => c.hasPage);
  withPage.forEach((item) => {
    AR.seoAudit(AR.caseToPost(item))
      .filter((r) => r.level === 'error')
      .forEach((r) => console.log(`[cases][error] ${item.filename}：${r.msg}`));
    const related = withPage
      .filter((c) => c.slug !== item.slug && c.noindex !== true)
      .sort((a, b) => (b.category === item.category) - (a.category === item.category) || (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0))
      .slice(0, 3);
    writeFile(path.join(CASES_OUT, item.slug, 'index.html'), renderCasePage(item, related, contact));
  });
  return withPage.length;
}

function injectPortfolio(cases) {
  if (!fs.existsSync(PAGE)) return;
  const html = fs.readFileSync(PAGE, 'utf8');
  const s = html.indexOf(START);
  const e = html.indexOf(END);
  if (s === -1 || e === -1 || e < s) {
    console.warn('[cases] portfolio.html 找不到 CASES:START / CASES:END 標記，略過。');
    return;
  }
  cases.forEach((c) => {
    if (!c.image) console.warn(`[cases][warn] ${c.filename} 沒有圖片。`);
    if (c.image && !c.alt) console.warn(`[cases][warn] ${c.filename} 沒有填圖片描述（alt），將以標題代替。`);
  });
  const block = cases.length
    ? '\n' + cases.map((c, i) => AR.renderCaseCard(c, { index: i, pageUrl: c.hasPage ? AR.caseUrl(c.slug) : '' })).join('\n') + '\n'
    : '\n<p class="case-empty">目前沒有維修案例。</p>\n';
  const next = html.slice(0, s + START.length) + block + html.slice(e);
  if (next !== html) fs.writeFileSync(PAGE, next);
}

function main() {
  const cases = loadCases({ log: (level, msg) => console.log(`[cases][${level}] ${msg}`) });
  const pages = buildCasePages(cases, readContact());
  injectPortfolio(cases);
  console.log(`[cases] 已寫入 ${cases.length} 筆維修案例、產生 ${pages} 個案例頁`);
}

main();
