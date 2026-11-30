/*
 * 昌平手機維修 CMS 擴充
 * 1. htmleditor：富文本（Jodit）與 HTML 原始碼可切換的內容編輯器，支援從媒體庫插入圖片
 * 2. 最新消息預覽：與前台相同的文章版型 + SEO 檢查（Google 搜尋結果、社群分享、檢查清單）
 */
(function () {
  'use strict';

  var CMS = window.CMS;
  var h = window.h || (window.React && window.React.createElement);
  var createClass = window.createClass;
  var AR = window.ArticleRender;
  var Jodit = window.Jodit;

  if (!CMS || !h || !createClass || !AR) {
    console.error('[cms] Decap CMS 或文章模組未正確載入');
    return;
  }

  var MODE_KEY = 'cpfix-editor-mode';
  var idCounter = 0;

  function readMode() {
    try { return window.localStorage.getItem(MODE_KEY) === 'code' ? 'code' : 'rich'; } catch (e) { return 'rich'; }
  }

  function saveMode(mode) {
    try { window.localStorage.setItem(MODE_KEY, mode); } catch (e) { /* 忽略 */ }
  }

  // Jodit 在空白內容時會輸出 <p><br></p>，視為空字串，讓「必填」檢查正常運作
  function normalizeHtml(html) {
    var value = String(html || '');
    if (!AR.stripHtml(value) && !/<(img|iframe|video|hr|table)\b/i.test(value)) return '';
    return value;
  }

  // 將區塊元素分行，方便在原始碼模式閱讀（不改變顯示結果）
  function tidyHtml(html) {
    var blocks = 'p|h[1-6]|ul|ol|li|table|thead|tbody|tfoot|tr|blockquote|figure|figcaption|div|pre|hr|section|iframe';
    return String(html || '')
      .replace(new RegExp('\\s*(<(?:' + blocks + ')\\b[^>]*>)', 'gi'), '\n$1')
      .replace(new RegExp('(</(?:' + blocks + ')>)\\s*', 'gi'), '$1\n')
      .replace(/(<hr\b[^>]*>)\s*/gi, '$1\n')
      .replace(/\n{2,}/g, '\n')
      .trim();
  }

  function escapeAttr(text) {
    return AR.escapeHtml(text);
  }

  function toPaths(mediaPath) {
    if (!mediaPath) return [];
    if (typeof mediaPath.toJS === 'function') mediaPath = mediaPath.toJS();
    return Array.isArray(mediaPath) ? mediaPath : [mediaPath];
  }

  /* =========================================================
   * 1. 內容編輯器 widget
   * ========================================================= */
  var HtmlEditorControl = createClass({
    getInitialState: function () {
      return { mode: Jodit ? readMode() : 'code' };
    },

    // Decap 外層 Widget 預設只在 value 改變時重繪；媒體庫選圖會更新 mediaPaths，需一併納入判斷
    shouldComponentUpdate: function (nextProps, nextState) {
      if (nextState && nextState.mode !== this.state.mode) return true;
      var id = this.mediaControlId;
      var prevPicked = this.props.mediaPaths && this.props.mediaPaths.get && this.props.mediaPaths.get(id);
      var nextPicked = nextProps.mediaPaths && nextProps.mediaPaths.get && nextProps.mediaPaths.get(id);
      return prevPicked !== nextPicked ||
        this.props.value !== nextProps.value ||
        this.props.classNameWrapper !== nextProps.classNameWrapper ||
        this.props.hasActiveStyle !== nextProps.hasActiveStyle;
    },

    componentDidMount: function () {
      idCounter += 1;
      this.mediaControlId = 'htmleditor-media-' + idCounter + '-' + Date.now();
      if (this.state.mode === 'rich') this.mountRich();
    },

    componentWillUnmount: function () {
      this.destroyRich();
      if (this.props.onRemoveMediaControl) this.props.onRemoveMediaControl(this.mediaControlId);
    },

    componentDidUpdate: function (prevProps, prevState) {
      // 媒體庫選好圖片後插入
      var mediaPaths = this.props.mediaPaths;
      var picked = mediaPaths && mediaPaths.get && mediaPaths.get(this.mediaControlId);
      if (picked && picked !== this.lastPicked) {
        this.lastPicked = picked;
        this.insertImages(toPaths(picked));
        if (this.props.onRemoveInsertedMedia) this.props.onRemoveInsertedMedia(this.mediaControlId);
      } else if (!picked) {
        this.lastPicked = null;
      }

      // 模式切換
      if (prevState.mode !== this.state.mode) {
        if (this.state.mode === 'rich') this.mountRich();
        else this.destroyRich();
      }

      // 外部變更（例如還原草稿）同步到編輯器
      if (this.editor && this.props.value !== prevProps.value) {
        var next = this.props.value || '';
        if (next !== this.lastEmitted && next !== this.editor.value) {
          this.setEditorValue(next);
        }
      }
    },

    emit: function (html) {
      var value = normalizeHtml(html);
      this.lastEmitted = value;
      this.props.onChange(value);
    },

    mountRich: function () {
      if (!Jodit || this.editor || !this.richHost) return;
      var self = this;
      var paragraphList = {
        p: '內文',
        h2: '標題 2（段落大標）',
        h3: '標題 3（小標）',
        h4: '標題 4',
        blockquote: '引言',
        pre: '程式碼'
      };

      this.editor = Jodit.make(this.richHost, {
        language: 'zh_tw',
        minHeight: 420,
        height: 560,
        toolbarAdaptive: false,
        // Decap 編輯區是獨立捲動容器，黏性工具列會蓋住上方的模式切換按鈕
        toolbarSticky: false,
        statusbar: true,
        showCharsCounter: true,
        showWordsCounter: false,
        showXPathInStatusbar: false,
        askBeforePasteHTML: false,
        askBeforePasteFromWord: false,
        defaultActionOnPaste: 'insert_clear_html',
        enter: 'p',
        uploader: { insertImageAsBase64URI: false },
        link: { noFollowCheckbox: true, openInNewTabCheckbox: true },
        buttons: [
          'paragraph', '|',
          'bold', 'italic', 'underline', 'strikethrough', '|',
          'ul', 'ol', 'indent', 'outdent', '|',
          'link', 'table', 'video', 'hr', '|',
          'align', '|',
          'eraser', 'undo', 'redo', '|',
          'fullsize'
        ],
        controls: {
          paragraph: { list: Jodit.atom ? Jodit.atom(paragraphList) : paragraphList }
        }
      });

      this.setEditorValue(this.props.value || '');
      var events = this.editor.e || this.editor.events;
      events.on('change', function (html) {
        // 程式設定內容後，Jodit 會正規化 HTML 並觸發 change；這段期間不回寫，避免誤判為「有未儲存變更」
        if (Date.now() < self.ignoreChangeUntil) return;
        if (normalizeHtml(html) === self.lastEmitted) return;
        self.emit(html);
      });
      events.on('focus', function () { if (self.props.setActiveStyle) self.props.setActiveStyle(); });
      events.on('blur', function () { if (self.props.setInactiveStyle) self.props.setInactiveStyle(); });
    },

    setEditorValue: function (html) {
      this.ignoreChangeUntil = Date.now() + 500;
      this.lastEmitted = normalizeHtml(html);
      this.editor.value = html;
    },

    destroyRich: function () {
      if (this.editor) {
        try { this.editor.destruct(); } catch (e) { /* 忽略 */ }
        this.editor = null;
      }
    },

    setMode: function (mode) {
      if (mode === this.state.mode) return;
      if (mode === 'rich' && !Jodit) return;
      if (this.editor) this.emit(this.editor.value);
      saveMode(mode);
      this.setState({ mode: mode });
    },

    openMediaLibrary: function (e) {
      e.preventDefault();
      if (!this.props.onOpenMediaLibrary) return;
      if (this.editor && this.editor.s) {
        try { this.editor.s.save(); } catch (err) { /* 忽略 */ }
      }
      if (this.textarea) {
        this.codeSelection = { start: this.textarea.selectionStart, end: this.textarea.selectionEnd };
      }
      this.props.onOpenMediaLibrary({
        controlID: this.mediaControlId,
        forImage: true,
        privateUpload: false,
        value: '',
        allowMultiple: false,
        field: this.props.field
      });
    },

    insertImages: function (paths) {
      if (!paths.length) return;
      var html = paths.map(function (src) {
        var alt = window.prompt('請輸入圖片說明（替代文字 alt，有助 SEO 與無障礙）：', '') || '';
        return '<p><img src="' + escapeAttr(src) + '" alt="' + escapeAttr(alt.trim()) + '"></p>';
      }).join('');

      if (this.state.mode === 'rich' && this.editor) {
        try { this.editor.s.restore(); } catch (err) { /* 忽略 */ }
        this.editor.s.insertHTML(html);
        this.emit(this.editor.value);
        return;
      }

      var value = this.props.value || '';
      var sel = this.codeSelection || { start: value.length, end: value.length };
      this.emit(value.slice(0, sel.start) + '\n' + html + '\n' + value.slice(sel.end));
    },

    handleCodeChange: function (e) {
      this.emit(e.target.value);
    },

    handleCodeKeyDown: function (e) {
      // Tab 鍵插入兩個空白，而不是跳到下一個欄位
      if (e.key === 'Tab' && !e.shiftKey) {
        e.preventDefault();
        var el = e.target;
        var start = el.selectionStart;
        var end = el.selectionEnd;
        var value = el.value;
        this.emit(value.slice(0, start) + '  ' + value.slice(end));
        var self = this;
        window.requestAnimationFrame(function () {
          if (self.textarea) self.textarea.selectionStart = self.textarea.selectionEnd = start + 2;
        });
      }
    },

    tidy: function (e) {
      e.preventDefault();
      this.emit(tidyHtml(this.props.value));
    },

    render: function () {
      var self = this;
      var mode = this.state.mode;
      var value = this.props.value || '';

      function tab(id, label) {
        var active = mode === id;
        return h('button', {
          type: 'button',
          className: 'cpfix-mode-btn' + (active ? ' is-active' : ''),
          'aria-pressed': active ? 'true' : 'false',
          disabled: id === 'rich' && !Jodit,
          onClick: function () { self.setMode(id); }
        }, label);
      }

      return h('div', { className: 'cpfix-editor ' + (this.props.classNameWrapper || ''), id: this.props.forID },
        h('div', { className: 'cpfix-editor-bar' },
          h('div', { className: 'cpfix-mode', role: 'group', 'aria-label': '編輯模式' },
            tab('rich', '富文本編輯'),
            tab('code', 'HTML 原始碼')
          ),
          h('div', { className: 'cpfix-editor-actions' },
            mode === 'code' ? h('button', { type: 'button', className: 'cpfix-action-btn', onClick: this.tidy }, '整理排版') : null,
            h('button', { type: 'button', className: 'cpfix-action-btn', onClick: this.openMediaLibrary }, '插入圖片（媒體庫）')
          )
        ),
        mode === 'rich'
          ? h('div', { className: 'cpfix-rich' }, h('textarea', { ref: function (el) { self.richHost = el; } }))
          : h('div', { className: 'cpfix-code' },
              h('textarea', {
                ref: function (el) { self.textarea = el; },
                className: 'cpfix-code-input',
                value: value,
                spellCheck: false,
                onChange: this.handleCodeChange,
                onKeyDown: this.handleCodeKeyDown,
                onFocus: this.props.setActiveStyle,
                onBlur: this.props.setInactiveStyle,
                placeholder: '<h2>段落標題</h2>\n<p>內文…</p>'
              }),
              h('p', { className: 'cpfix-code-note' },
                '可直接貼上 HTML（例如 YouTube 內嵌碼、表格）。切回「富文本編輯」時，編輯器可能會調整部分語法；<script> 會被移除。')
            )
      );
    }
  });

  var HtmlEditorPreview = createClass({
    render: function () {
      return h('div', { dangerouslySetInnerHTML: { __html: this.props.value || '' } });
    }
  });

  CMS.registerWidget('htmleditor', HtmlEditorControl, HtmlEditorPreview);

  /* =========================================================
   * 2. 最新消息預覽
   * ========================================================= */
  function toPlain(value) {
    if (value && typeof value.toJS === 'function') return value.toJS();
    return value;
  }

  function entryToPost(entry) {
    // 切換頁面或剛發布時，entry 可能暫時是空的
    var data = entry && entry.get && entry.get('data');
    if (!data || !data.get) return null;
    var get = function (key) { return toPlain(data.get(key)); };
    return {
      title: get('title') || '',
      slug: get('slug') || '',
      date: get('date') || new Date().toISOString(),
      updated: get('updated') || '',
      excerpt: get('excerpt') || '',
      featured_image: get('featured_image') || '',
      featured_image_alt: get('featured_image_alt') || '',
      tags: AR.normalizeTags(get('tags')),
      category: get('category') || '',
      seo_title: get('seo_title') || '',
      seo_description: get('seo_description') || '',
      noindex: get('noindex') === true,
      pinned: get('pinned') === true,
      bodyHtml: get('body') || ''
    };
  }

  // 分類名稱對照（由 build 產生 /news/categories.json；剛新增、尚未上線的分類會先顯示網址代稱）
  var categoryNames = null;
  var categoryWaiters = [];
  function loadCategoryNames(cb) {
    if (categoryNames) return cb(categoryNames);
    categoryWaiters.push(cb);
    if (categoryWaiters.length > 1) return;
    fetch('/news/categories.json', { cache: 'no-cache' })
      .then(function (r) { return r.ok ? r.json() : []; })
      .catch(function () { return []; })
      .then(function (list) {
        categoryNames = {};
        (list || []).forEach(function (c) { categoryNames[c.slug] = c.name; });
        categoryWaiters.splice(0).forEach(function (fn) { fn(categoryNames); });
      });
  }

  function entryToCase(entry) {
    var data = entry && entry.get && entry.get('data');
    if (!data || !data.get) return null;
    var get = function (key) { return toPlain(data.get(key)); };
    var item = {
      title: get('title') || '',
      slug: get('slug') || '',
      date: get('date') || new Date().toISOString(),
      category: get('category') || 'iphone',
      image: get('image') || '',
      alt: get('alt') || '',
      excerpt: get('excerpt') || '',
      body: get('body') || '',
      seo_title: get('seo_title') || '',
      seo_description: get('seo_description') || '',
      noindex: get('noindex') === true
    };
    var post = AR.caseToPost(item);
    post.caseItem = item;
    return post;
  }

  // 最新消息與維修案例共用：上方 SEO 檢查、下方前台頁面預覽
  function makeArticlePreview(kind) {
  var isCase = kind === 'cases';
  return createClass({
    getInitialState: function () {
      return { seoOpen: true, categoryNames: categoryNames || {} };
    },

    componentDidMount: function () {
      var self = this;
      this.mounted = true;
      loadCategoryNames(function (names) { if (self.mounted) self.setState({ categoryNames: names }); });
    },

    componentWillUnmount: function () {
      this.mounted = false;
    },

    resolveAsset: function (path) {
      if (!path) return '';
      try {
        var asset = this.props.getAsset(path);
        var url = asset && asset.toString();
        return url || path;
      } catch (e) {
        return path;
      }
    },

    render: function () {
      var self = this;
      var post = isCase ? entryToCase(this.props.entry) : entryToPost(this.props.entry);
      if (!post) return null;
      if (!isCase && post.category) post.categoryName = this.state.categoryNames[post.category] || post.category;
      var meta = AR.buildMeta(post);
      var audit = AR.seoAudit(post);

      // 內文中剛上傳、尚未發佈的圖片改用暫存網址顯示
      var previewPost = Object.assign({}, post, {
        bodyHtml: post.bodyHtml.replace(/(<img\b[^>]*\bsrc=")(\/images\/[^"]+)(")/gi, function (m, a, src, b) {
          return a + self.resolveAsset(src) + b;
        })
      });

      var hasPage = !isCase || AR.stripHtml(post.bodyHtml).length > 0;
      var articleHtml = hasPage
        ? AR.renderArticleMain(previewPost, {
            section: isCase ? AR.CASES_SECTION : AR.NEWS_SECTION,
            resolveAsset: function (p) { return self.resolveAsset(p); }
          })
        : '<div class="cpfix-cases-grid">' + AR.renderCaseCard(post.caseItem, {
            expanded: true,
            resolveAsset: function (p) { return self.resolveAsset(p); }
          }) + '</div>';

      var counts = { error: 0, warn: 0, ok: 0 };
      audit.forEach(function (r) { counts[r.level] += 1; });

      var googleTitle = AR.truncateByWidth(meta.fullTitle, 64);
      var googleDesc = AR.truncateByWidth(meta.description, 240);
      var urlPath = 'cp-phonefix.com › ' + (isCase ? 'cases' : 'news') + ' › ' + (post.slug || '網址代稱');
      var coverUrl = this.resolveAsset(post.featured_image || AR.SITE.defaultImage);

      var statusLabel = counts.error ? counts.error + ' 項需修正' : counts.warn ? counts.warn + ' 項建議' : '全部通過';

      if (!hasPage) {
        return h('div', { className: 'cpfix-preview cpfix-cases' },
          h('p', { className: 'cpfix-cases-note' }, '尚未填寫「案例說明」：這個案例只會以卡片出現在維修案例頁，不會產生獨立網頁。填寫說明後，這裡會顯示案例頁預覽與 SEO 檢查。'),
          h('div', { dangerouslySetInnerHTML: { __html: articleHtml } })
        );
      }

      return h('div', { className: 'cpfix-preview' },
        h('section', { className: 'cpfix-seo' + (this.state.seoOpen ? '' : ' is-collapsed') },
          h('button', {
            type: 'button',
            className: 'cpfix-seo-toggle',
            onClick: function () { self.setState({ seoOpen: !self.state.seoOpen }); }
          },
            h('span', { className: 'cpfix-seo-heading' }, 'SEO 檢查'),
            h('span', { className: 'cpfix-seo-status ' + (counts.error ? 'is-error' : counts.warn ? 'is-warn' : 'is-ok') }, statusLabel),
            h('span', { className: 'cpfix-seo-caret' }, this.state.seoOpen ? '收合' : '展開')
          ),
          this.state.seoOpen ? h('div', { className: 'cpfix-seo-body' },
            h('div', { className: 'cpfix-seo-cols' },
              h('div', { className: 'cpfix-seo-col' },
                h('p', { className: 'cpfix-seo-label' }, 'Google 搜尋結果預覽'),
                h('div', { className: 'cpfix-serp' },
                  h('div', { className: 'cpfix-serp-site' },
                    h('img', { src: '/images/logo300.png', alt: '', width: 26, height: 26 }),
                    h('div', null,
                      h('div', { className: 'cpfix-serp-name' }, AR.SITE.name),
                      h('div', { className: 'cpfix-serp-url' }, urlPath)
                    )
                  ),
                  h('div', { className: 'cpfix-serp-title' }, googleTitle || '（尚未輸入標題）'),
                  h('div', { className: 'cpfix-serp-desc' }, googleDesc || '（尚未輸入摘要）')
                ),
                h('p', { className: 'cpfix-seo-label' }, 'Facebook / LINE 分享預覽'),
                h('div', { className: 'cpfix-social' },
                  h('div', { className: 'cpfix-social-img', style: { backgroundImage: 'url("' + coverUrl + '")' } }),
                  h('div', { className: 'cpfix-social-text' },
                    h('div', { className: 'cpfix-social-domain' }, 'CP-PHONEFIX.COM'),
                    h('div', { className: 'cpfix-social-title' }, meta.seoTitle || '（尚未輸入標題）'),
                    h('div', { className: 'cpfix-social-desc' }, AR.truncateByWidth(meta.description, 120))
                  )
                )
              ),
              h('div', { className: 'cpfix-seo-col' },
                h('p', { className: 'cpfix-seo-label' }, '檢查清單'),
                h('ul', { className: 'cpfix-checklist' }, audit.map(function (r, i) {
                  var icon = r.level === 'ok' ? '✓' : r.level === 'warn' ? '!' : '✕';
                  return h('li', { key: i, className: 'is-' + r.level },
                    h('span', { className: 'cpfix-check-icon', 'aria-hidden': 'true' }, icon),
                    h('span', null, r.msg)
                  );
                }))
              )
            )
          ) : null
        ),
        h('div', { className: 'page-news cpfix-page' },
          h('main', { className: 'news-page' },
            h('div', { className: 'container', dangerouslySetInnerHTML: { __html: articleHtml } })
          )
        )
      );
    }
  });

  }

  CMS.registerPreviewTemplate('news', makeArticlePreview('news'));
  CMS.registerPreviewTemplate('cases', makeArticlePreview('cases'));

  /* =========================================================
   * 3. 單一頁面設定（文章分類／首頁設定／聯絡資訊）
   *    導航點下去直接進入編輯畫面，不必再點一次清單
   * ========================================================= */
  var SINGLE_FILE = { categories: 'categories', homepage: 'homepage', contact: 'contact' };

  function entryHashFor(name) {
    return '#/collections/' + name + '/entries/' + SINGLE_FILE[name];
  }

  function singleFileTarget(name) {
    // 已在該頁編輯畫面（例如按左上角「←」）→ 回最新消息；否則直接開編輯畫面
    return window.location.hash.indexOf(entryHashFor(name)) === 0 ? '#/collections/news' : entryHashFor(name);
  }

  // 在點擊當下就改目的地，不經過清單頁。
  // 若先進清單頁再跳轉，會跟 Decap 載入清單的時機衝突，偶爾跳出「無法預覽內容」錯誤。
  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var link = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!link) return;
    var m = (link.getAttribute('href') || '').match(/^#?\/collections\/([^/?#]+)\/?$/);
    if (!m || !SINGLE_FILE[m[1]]) return;
    e.preventDefault();
    e.stopPropagation();
    window.location.hash = singleFileTarget(m[1]);
  }, true);

  // 直接輸入或從書籤開啟清單網址時的備援（頁面載入當下、Decap 尚未渲染前處理）
  function openSingleFileEntry() {
    var m = window.location.hash.match(/^#\/collections\/([^/?]+)\/?(\?.*)?$/);
    if (m && SINGLE_FILE[m[1]]) window.location.replace(entryHashFor(m[1]));
  }

  window.addEventListener('hashchange', openSingleFileEntry);
  openSingleFileEntry();
  /* =========================================================
   * 4. 發佈新版本
   *    「儲存」只存檔（commit 帶 [skip netlify]，不部署）；
   *    網站每週一 09:00 自動發佈，急件由右下角「發佈新版本」觸發（每週最多 2 次，由 /.netlify/functions/publish 把關）
   * ========================================================= */

  // Decap 的「發布」實際上只是存檔，改名避免跟「發佈新版本」混淆
  (function relabelSave() {
    var base = CMS.getLocale && CMS.getLocale('zh_Hant');
    if (!base) return;
    var phrases = JSON.parse(JSON.stringify(base));
    var map = {
      publishing: '儲存中...',
      publish: '儲存',
      published: '已儲存',
      publishNow: '儲存',
      publishAndCreateNew: '儲存並新增',
      publishAndDuplicate: '儲存並複製',
      entryPublished: '已儲存（尚未上線，週一 09:00 自動發佈）',
      onFailToPublishEntry: '無法儲存： %{details}',
      deployButtonLabel: '查看線上版本'
    };
    (function walk(obj) {
      Object.keys(obj).forEach(function (key) {
        if (obj[key] && typeof obj[key] === 'object') walk(obj[key]);
        else if (Object.prototype.hasOwnProperty.call(map, key) && typeof obj[key] === 'string') obj[key] = map[key];
      });
    })(phrases);
    CMS.registerLocale('zh_Hant', phrases);
  })();

  var PUBLISH = {
    api: '/.netlify/functions/publish',
    repo: 'lovemage/changpingphonefix',
    branch: 'main',
    noticeKey: 'cpfix-deploy-notice-v1',
    collapsedKey: 'cpfix-publish-collapsed',
    pendingKey: 'cpfix-publish-sent-at'
  };

  var ICONS = {
    close: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15"/></svg>',
    info: '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7.25"/><path d="M10 9v5M10 6.2v.1"/></svg>',
    chevron: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 8l4 4 4-4"/></svg>',
    upload: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 13V4M6.5 7.5L10 4l3.5 3.5M4 12.5V16h12v-3.5"/></svg>'
  };

  function el(tag, cls, html) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (html != null) node.innerHTML = html;
    return node;
  }

  function esc(text) {
    return String(text == null ? '' : text).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function store(key, value) {
    try {
      if (value === undefined) return window.localStorage.getItem(key);
      if (value === null) window.localStorage.removeItem(key);
      else window.localStorage.setItem(key, value);
    } catch (e) { return null; }
    return null;
  }

  var WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];
  function formatTime(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '—';
    var t = new Date(d.getTime() + 8 * 3600 * 1000); // 台北時間
    var pad = function (n) { return (n < 10 ? '0' : '') + n; };
    return (t.getUTCMonth() + 1) + '/' + t.getUTCDate() + '（' + WEEKDAYS[t.getUTCDay()] + '）' + pad(t.getUTCHours()) + ':' + pad(t.getUTCMinutes());
  }

  // commit 訊息 → 給業主看的修改描述
  function describeCommit(message) {
    var line = String(message || '').split('\n')[0].replace(/\s*\[skip netlify\]\s*/i, '').trim();
    var m = line.match(/^(Create|Update|Delete)\s+(.+?)\s+“(.+?)”$/);
    if (m) {
      var verb = { Create: '新增', Update: '修改', Delete: '刪除' }[m[1]];
      var name = m[3].replace(/^\d{4}-\d{2}-\d{2}-/, '');
      return verb + '｜' + m[2] + (name && name !== m[2] ? '：' + name : '');
    }
    m = line.match(/^(Upload|Delete)\s+“(.+?)”$/);
    if (m) return (m[1] === 'Upload' ? '上傳圖片' : '刪除圖片') + '：' + m[2].split('/').pop();
    return '網站程式更新';
  }

  function token() {
    var id = window.netlifyIdentity;
    var user = id && id.currentUser();
    return user ? user.jwt() : Promise.reject(new Error('not logged in'));
  }

  function callApi(method) {
    return token().then(function (jwt) {
      return fetch(PUBLISH.api, { method: method, headers: { Authorization: 'Bearer ' + jwt } });
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (body) {
        body.httpStatus = res.status;
        return body;
      });
    });
  }

  // 線上版本與待上線修改（由瀏覽器直接查 GitHub 公開 API）
  function loadPending() {
    return fetch('/version.json', { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('no version'); return r.json(); })
      .then(function (version) {
        if (!version.commit) return { version: version, commits: null };
        return fetch('https://api.github.com/repos/' + PUBLISH.repo + '/compare/' + version.commit + '...' + PUBLISH.branch, { cache: 'no-store' })
          .then(function (r) { if (!r.ok) throw new Error('compare ' + r.status); return r.json(); })
          .then(function (cmp) {
            var commits = (cmp.commits || []).slice().reverse().map(function (c) {
              return { text: describeCommit(c.commit && c.commit.message), at: c.commit && c.commit.author && c.commit.author.date };
            });
            return { version: version, commits: commits, count: cmp.ahead_by || commits.length };
          })
          .catch(function () { return { version: version, commits: null }; });
      })
      .catch(function () { return { version: null, commits: null }; });
  }

  /* ---------- 部署更新說明（中英雙語，可關閉） ---------- */

  function renderNotice(dock) {
    var old = dock.querySelector('.cpfix-notice');
    if (old) old.remove();
    var notice = el('section', 'cpfix-notice');
    notice.setAttribute('aria-labelledby', 'cpfix-notice-title');
    notice.innerHTML =
      '<header class="cpfix-notice-head">' +
        '<h2 id="cpfix-notice-title">伺服器部署更新說明<span lang="en">Server deployment update</span></h2>' +
        '<button type="button" class="cpfix-icon-btn" data-close aria-label="關閉說明 Close">' + ICONS.close + '</button>' +
      '</header>' +
      '<ol class="cpfix-notice-list">' +
        '<li><p>按「儲存」只會存檔，網站不會馬上更新。</p><p lang="en">Saving keeps your changes, but the live site is not updated right away.</p></li>' +
        '<li><p>每週一 09:00 自動發佈這一週儲存的所有修改。</p><p lang="en">Every Monday at 09:00 (Taiwan time), all saved changes go live automatically.</p></li>' +
        '<li><p>急件（例如臨時店休、優惠異動）可按右下角「發佈新版本」，每週最多 2 次。</p><p lang="en">For urgent updates, use “Publish new version” at the bottom right — up to 2 times per week.</p></li>' +
        '<li><p>建議把這週要發的文章、案例都完成後再一起發佈。固定每週更新一次，新內容會一起進入 sitemap，Google 也比較容易一次抓到。</p><p lang="en">Finish the week’s posts and cases first, then publish them together. A steady weekly update adds new pages to the sitemap at once, which makes them easier for Google to pick up.</p></li>' +
      '</ol>' +
      '<div class="cpfix-notice-foot"><button type="button" class="cpfix-btn" data-close>我知道了<span lang="en">Got it</span></button></div>';
    notice.addEventListener('click', function (e) {
      if (!e.target.closest('[data-close]')) return;
      store(PUBLISH.noticeKey, '1');
      notice.remove();
    });
    dock.insertBefore(notice, dock.firstChild);
  }

  /* ---------- 右下角狀態卡 ---------- */

  var state = { pending: null, status: null, busy: false, message: '', error: '' };
  var dock, card, dialog;

  function sentRecently() {
    var sent = Number(store(PUBLISH.pendingKey) || 0);
    if (!sent) return false;
    var builtAt = state.pending && state.pending.version ? Date.parse(state.pending.version.builtAt) : 0;
    if (builtAt > sent || Date.now() - sent > 15 * 60 * 1000) {
      store(PUBLISH.pendingKey, null);
      return false;
    }
    return true;
  }

  function renderCard() {
    if (!card) return;
    var p = state.pending;
    var q = state.status && state.status.quota;
    var deploying = sentRecently();
    var count = p && p.commits ? p.count : null;
    var collapsed = store(PUBLISH.collapsedKey) === '1';

    var pendingText = deploying ? '發佈中，約 1～2 分鐘後上線'
      : count === null ? '無法取得待上線的修改'
      : count === 0 ? '所有修改都已上線'
      : '<strong>' + count + '</strong> 筆修改尚未上線';
    var disabledReason = deploying ? '發佈中'
      : !q ? '讀取中'
      : q.remaining <= 0 ? '本週次數已用完'
      : count === 0 ? '沒有新修改'
      : '';

    card.classList.toggle('is-collapsed', collapsed);
    card.innerHTML =
      '<header class="cpfix-card-head">' +
        '<h2>網站發佈</h2>' +
        '<div class="cpfix-card-tools">' +
          '<button type="button" class="cpfix-icon-btn" data-notice aria-label="部署更新說明" title="部署更新說明">' + ICONS.info + '</button>' +
          '<button type="button" class="cpfix-icon-btn cpfix-collapse" data-collapse aria-expanded="' + (!collapsed) + '" aria-label="' + (collapsed ? '展開' : '收合') + '">' + ICONS.chevron + '</button>' +
        '</div>' +
      '</header>' +
      '<p class="cpfix-card-pending" aria-live="polite">' + pendingText + '</p>' +
      (collapsed ? '' :
        '<dl class="cpfix-card-meta">' +
          '<div><dt>線上版本</dt><dd>' + (p && p.version ? formatTime(p.version.builtAt) : '—') + '</dd></div>' +
          '<div><dt>自動發佈</dt><dd>' + (state.status ? formatTime(state.status.nextAutoPublish) : '每週一 09:00') + '</dd></div>' +
          '<div><dt>本週手動</dt><dd>' + (q ? '剩 <strong>' + q.remaining + '</strong> / ' + q.limit + ' 次' : '—') + '</dd></div>' +
        '</dl>' +
        (state.error ? '<p class="cpfix-card-error" role="alert">' + esc(state.error) + '</p>' : '') +
        (state.message ? '<p class="cpfix-card-ok" role="status">' + esc(state.message) + '</p>' : '')) +
      '<button type="button" class="cpfix-btn cpfix-btn-primary" data-publish' + (disabledReason ? ' disabled' : '') + '>' +
        ICONS.upload + '<span>' + (disabledReason && disabledReason !== '讀取中' ? '發佈新版本（' + disabledReason + '）' : '發佈新版本') + '</span>' +
      '</button>';
  }

  function refresh() {
    return Promise.all([
      loadPending(),
      callApi('GET').catch(function () { return { httpStatus: 0 }; })
    ]).then(function (res) {
      state.pending = res[0];
      if (res[1] && res[1].quota) state.status = res[1];
      else state.error = res[1] && res[1].httpStatus === 401 ? '登入已過期，請重新整理頁面。' : (res[1] && res[1].error) || '無法連線到發佈服務。';
      renderCard();
    });
  }

  /* ---------- 發佈確認視窗 ---------- */

  function openDialog() {
    var p = state.pending || {};
    var q = state.status.quota;
    var commits = p.commits || [];
    var shown = commits.slice(0, 8);
    if (!dialog) {
      dialog = el('dialog', 'cpfix-dialog');
      dialog.setAttribute('aria-labelledby', 'cpfix-dialog-title');
      document.body.appendChild(dialog);
      dialog.addEventListener('click', function (e) {
        if (e.target === dialog || e.target.closest('[data-cancel]')) dialog.close();
        if (e.target.closest('[data-confirm]')) confirmPublish(e.target.closest('[data-confirm]'));
      });
    }
    dialog.innerHTML =
      '<form method="dialog" class="cpfix-dialog-body">' +
        '<h2 id="cpfix-dialog-title">發佈新版本</h2>' +
        '<p class="cpfix-dialog-lead">' + (commits.length
          ? '以下 ' + p.count + ' 筆修改會一起上線，約 1～2 分鐘後生效。'
          : '無法取得修改清單，發佈後會上線目前所有已儲存的內容。') + '</p>' +
        (shown.length ? '<ul class="cpfix-change-list">' + shown.map(function (c) {
          return '<li><span>' + esc(c.text) + '</span><time>' + (c.at ? formatTime(c.at) : '') + '</time></li>';
        }).join('') + (commits.length > shown.length ? '<li class="is-more">…還有 ' + (commits.length - shown.length) + ' 筆</li>' : '') + '</ul>' : '') +
        '<div class="cpfix-dialog-tip">' +
          '<p><strong>發佈前請確認本週要發的文章、案例都完成了。</strong></p>' +
          '<p>手動發佈每週只有 ' + q.limit + ' 次（本週剩 ' + q.remaining + ' 次）。沒有急件的話，等週一 09:00 自動發佈就好；固定每週更新一次，新內容會一起進入 sitemap，Google 也比較容易一次抓到。</p>' +
        '</div>' +
        '<div class="cpfix-dialog-actions">' +
          '<button type="button" class="cpfix-btn" data-cancel>先不要，等週一自動發佈</button>' +
          '<button type="button" class="cpfix-btn cpfix-btn-primary" data-confirm>確認發佈（用掉 1 次）</button>' +
        '</div>' +
      '</form>';
    dialog.showModal();
  }

  function confirmPublish(button) {
    button.disabled = true;
    button.textContent = '發佈中…';
    state.error = '';
    state.message = '';
    callApi('POST').then(function (res) {
      if (res.quota) state.status = res;
      if (res.ok) {
        store(PUBLISH.pendingKey, String(Date.now()));
        state.message = '已送出，約 1～2 分鐘後網站會更新。';
      } else {
        state.error = res.error || '發佈失敗，請稍後再試。';
      }
    }).catch(function () {
      state.error = '無法連線到發佈服務，請稍後再試。';
    }).then(function () {
      if (dialog.open) dialog.close();
      renderCard();
    });
  }

  /* ---------- 掛載 ---------- */

  var pollTimer = null;
  function mount() {
    if (dock) return;
    dock = el('aside', 'cpfix-dock');
    dock.setAttribute('aria-label', '網站發佈');
    card = el('section', 'cpfix-card');
    dock.appendChild(card);
    document.body.appendChild(dock);
    if (!store(PUBLISH.noticeKey)) renderNotice(dock);

    card.addEventListener('click', function (e) {
      if (e.target.closest('[data-notice]')) renderNotice(dock);
      if (e.target.closest('[data-collapse]')) {
        store(PUBLISH.collapsedKey, store(PUBLISH.collapsedKey) === '1' ? null : '1');
        renderCard();
      }
      var btn = e.target.closest('[data-publish]');
      if (btn && !btn.disabled) {
        state.message = '';
        state.error = '';
        openDialog();
      }
    });

    renderCard();
    refresh();
    // 剛存檔或剛發佈後狀態會變，定期更新（分頁在背景時不查）
    pollTimer = window.setInterval(function () {
      if (!document.hidden) refresh();
    }, 60 * 1000);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) refresh(); });
  }

  function unmount() {
    if (pollTimer) window.clearInterval(pollTimer);
    pollTimer = null;
    if (dock) dock.remove();
    dock = card = null;
  }

  if (window.netlifyIdentity) {
    window.netlifyIdentity.on('init', function (user) { if (user) mount(); });
    window.netlifyIdentity.on('login', mount);
    window.netlifyIdentity.on('logout', unmount);
  }
  window.addEventListener('load', function () {
    var id = window.netlifyIdentity;
    if (id && id.currentUser()) mount();
  });

  CMS.registerPreviewStyle('/css/bootstrap.min.css');
  CMS.registerPreviewStyle('/css/font-awesome.min.css');
  CMS.registerPreviewStyle('/css/style.css');
  CMS.registerPreviewStyle('/css/article.css');
  CMS.registerPreviewStyle('/css/portfolio.css');
  CMS.registerPreviewStyle('/admin/preview.css');
})();
