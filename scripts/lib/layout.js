/*
 * 靜態頁共用版型：導覽列、頁尾、<head>（SEO meta、Open Graph、JSON-LD）
 * 最新消息（build-news.js）與維修案例頁（build-portfolio.js）共用
 * renderPage(opts.active)：'news' | 'cases'，決定導覽列哪一項為目前頁面
 */
'use strict';

const AR = require('../../js/article-render.js');

const SITE = AR.SITE;


function jsonLdScript(data) {
  // 避免內容中的 </script> 截斷 JSON-LD
  return `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;
}

function renderNavbar(active) {
  const links = [
    ['/#home', '首頁'],
    ['/#work', '服務項目'],
    ['/#about', '關於我們'],
    ['/news/', '最新消息', active === 'news'],
    ['/portfolio.html', '維修案例', active === 'cases'],
    ['/#reviews', '客戶評論'],
    ['/#contact', '聯絡我們']
  ];
  return `<header class="navbar navbar-fixed-top custom-navbar top-nav-collapse" role="navigation">
	<div class="container">
		<div class="navbar-header">
			<button class="navbar-toggle" data-toggle="collapse" data-target=".navbar-collapse" aria-label="開啟選單">
				<span class="icon icon-bar"></span>
				<span class="icon icon-bar"></span>
				<span class="icon icon-bar"></span>
			</button>
			<a href="/" class="navbar-brand">
				<img src="/800logo-w.png" alt="昌平手機維修" class="logo-img" width="40" height="40">
				<span class="brand-text">昌平手機維修</span>
			</a>
		</div>
		<nav class="collapse navbar-collapse" aria-label="主選單">
			<ul class="nav navbar-nav navbar-right">
${links.map(([href, label, active]) => `				<li${active ? ' class="active"' : ''}><a href="${href}"${active ? ' aria-current="page"' : ''}>${label}</a></li>`).join('\n')}
			</ul>
		</nav>
	</div>
</header>`;
}

function renderFooter(contact) {
  const phone = contact.phone || '0970-805-995';
  const tel = phone.replace(/[^0-9+]/g, '');
  const address = contact.address || '台中市北屯區昌平路一段107之12號';
  const fb = contact.facebook_url || 'https://www.facebook.com/profile.php?id=61579391294737';
  return `<footer>
	<div class="container">
		<div class="row">
			<div class="col-md-12 col-sm-12">
				<div class="footer-logo">
					<img src="/images/logo300.png" alt="昌平手機維修" class="footer-logo-img" loading="lazy">
				</div>
				<p>Copyright © 昌平手機維修 | ${AR.escapeHtml(address)} | 電話: ${AR.escapeHtml(phone)}</p>
				<hr>
				<ul class="social-icon">
					<li><a href="tel:${tel}" class="fa fa-phone" title="撥打電話" aria-label="撥打電話"></a></li>
					<li><a href="https://lin.ee/2vY34bQ" target="_blank" rel="noopener" class="fa fa-comment" title="LINE客服" aria-label="LINE客服"></a></li>
					<li><a href="${AR.escapeHtml(fb)}" target="_blank" rel="noopener" class="fa fa-facebook" title="Facebook粉絲頁" aria-label="Facebook粉絲頁"></a></li>
					<li><a href="https://maps.google.com/?q=${encodeURIComponent(address)}" target="_blank" rel="noopener" class="fa fa-map-marker" title="Google地圖" aria-label="Google地圖"></a></li>
				</ul>
			</div>
		</div>
	</div>
</footer>
<div class="floating-buttons">
	<a href="tel:${tel}" class="floating-btn phone" title="撥打電話 ${AR.escapeHtml(phone)}" aria-label="撥打電話"><i class="fa fa-phone" aria-hidden="true"></i></a>
	<a href="https://lin.ee/2vY34bQ" target="_blank" rel="noopener" class="floating-btn line" title="LINE 報價維修" aria-label="LINE 報價維修"><i class="fa fa-comment" aria-hidden="true"></i></a>
</div>`;
}

function renderPage(opts) {
  const e = AR.escapeHtml;
  const image = AR.absoluteUrl(opts.image || SITE.defaultImage);
  const robots = opts.noindex
    ? 'noindex, follow'
    : 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1';

  const articleOg = opts.article
    ? [
        `<meta property="article:published_time" content="${e(opts.article.published)}">`,
        `<meta property="article:modified_time" content="${e(opts.article.modified)}">`,
        `<meta property="article:author" content="${e(SITE.name)}">`,
        ...(opts.article.section ? [`<meta property="article:section" content="${e(opts.article.section)}">`] : []),
        ...opts.article.tags.map((t) => `<meta property="article:tag" content="${e(t)}">`)
      ].join('\n\t')
    : '';

  return `<!DOCTYPE html>
<html lang="zh-TW">
<head>
	<meta charset="utf-8">
	<meta name="viewport" content="width=device-width, initial-scale=1">
	<title>${e(opts.title)}</title>
	<meta name="description" content="${e(opts.description)}">
	<meta name="robots" content="${robots}">
	<link rel="canonical" href="${e(opts.canonical)}">
	<link rel="alternate" type="application/rss+xml" title="昌平手機維修 最新消息" href="${SITE.url}/news/feed.xml">
	<meta property="og:locale" content="zh_TW">
	<meta property="og:site_name" content="${e(SITE.name)}">
	<meta property="og:type" content="${opts.article ? 'article' : 'website'}">
	<meta property="og:title" content="${e(opts.ogTitle || opts.title)}">
	<meta property="og:description" content="${e(opts.description)}">
	<meta property="og:url" content="${e(opts.canonical)}">
	<meta property="og:image" content="${e(image)}">
	<meta property="og:image:alt" content="${e(opts.imageAlt || opts.ogTitle || opts.title)}">
	${articleOg}
	<meta name="twitter:card" content="summary_large_image">
	<meta name="twitter:title" content="${e(opts.ogTitle || opts.title)}">
	<meta name="twitter:description" content="${e(opts.description)}">
	<meta name="twitter:image" content="${e(image)}">
	<link rel="icon" type="image/png" href="/images/logo300.png">
	<link rel="apple-touch-icon" href="/images/logo300.png">
	${opts.preloadImage ? `<link rel="preload" as="image" href="${e(opts.preloadImage)}" fetchpriority="high">` : ''}
	<link rel="stylesheet" href="/css/bootstrap.min.css">
	<link rel="stylesheet" href="/css/font-awesome.min.css">
	<link rel="stylesheet" href="/css/style.css">
	<link rel="stylesheet" href="/css/article.css">
	${opts.jsonLd.map(jsonLdScript).join('\n\t')}
</head>
<body class="page-news">
${renderNavbar(opts.active)}
<main id="main" class="news-page">
	<div class="container">
${opts.main}
	</div>
</main>
${renderFooter(opts.contact)}
<script src="/js/jquery.js" defer></script>
<script src="/js/bootstrap.min.js" defer></script>
${opts.script || ''}
</body>
</html>
`;
}

function organizationLd() {
  return {
    '@type': 'Organization',
    name: SITE.name,
    url: SITE.url + '/',
    logo: { '@type': 'ImageObject', url: AR.absoluteUrl(SITE.logo) }
  };
}

module.exports = { renderPage, renderNavbar, renderFooter, organizationLd, jsonLdScript };
