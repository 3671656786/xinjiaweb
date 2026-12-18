/* ============================================================
   星甲娱乐插件官网 · 交互脚本
   依据：phase2-ux.md §2 / §3 / §4 / §8 / §10
   纯原生 JS，无依赖。首行完成 no-js → js 切换。
   ============================================================ */
(function () {
  'use strict';

  var root = document.documentElement;
  root.classList.remove('no-js');
  root.classList.add('js');

  var header = document.getElementById('site-header');
  var nav = document.getElementById('site-nav');
  var toggle = document.querySelector('.nav-toggle');
  var copyStatus = document.getElementById('copy-status');
  var desktopMQ = window.matchMedia('(min-width: 768px)');
  var mobileMQ = window.matchMedia('(max-width: 767px)');
  var reduceMQ = window.matchMedia('(prefers-reduced-motion: reduce)');

  var SECTION_IDS = ['home', 'features', 'usage', 'download', 'faq', 'contact'];
  var sections = SECTION_IDS.map(function (id) { return document.getElementById(id); }).filter(Boolean);
  var navLinks = Array.prototype.slice.call(document.querySelectorAll('.nav-list a[href^="#"]'));

  function focusTarget(el) {
    if (!el) return;
    try {
      el.focus({ preventScroll: true });
    } catch (err) {
      el.focus();
    }
  }

  /* ----------------------------------------------------------
     0. Phase 3 共用工具：转义 / 版本归一 / Markdown / /api/latest
     ---------------------------------------------------------- */
  var FALLBACK_VERSION = '3.3.24';

  function escapeHtml(text) {
    return String(text == null ? '' : text).replace(/[&<>"']/g, function (ch) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch];
    });
  }

  function normalizeVersion(value) {
    return String(value == null ? '' : value).trim().replace(/^[vV]/, '');
  }

  function formatVersion(value) {
    var normalized = normalizeVersion(value);
    return 'v' + (normalized || FALLBACK_VERSION);
  }

  function versionParts(value) {
    var normalized = normalizeVersion(value);
    if (!/^\d+(\.\d+)*$/.test(normalized)) return null;
    return normalized.split('.').map(function (part) { return parseInt(part, 10); });
  }

  function compareVersion(a, b) {
    var left = versionParts(a);
    var right = versionParts(b);
    if (!left || !right) return 0;
    var len = Math.max(left.length, right.length);
    for (var i = 0; i < len; i++) {
      var diff = (left[i] || 0) - (right[i] || 0);
      if (diff) return diff > 0 ? 1 : -1;
    }
    return 0;
  }

  function firstLine(text, max) {
    var line = String(text == null ? '' : text).trim().split(/\r?\n/)[0] || '';
    return line.length > max ? line.slice(0, max) + '…' : line;
  }

  // 输入为已转义文本；链接只放行 http(s)，外链附 sr-only 提示
  function renderInline(escaped) {
    var s = escaped
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/^\[\]\s*/, '☐ ').replace(/^\[ \]\s*/, '☐ '); // markdown 任务列表未勾选项（[] / [ ] 两种写法）
    // 白名单还原简单内联标签（公告 summary 里常用 <b>），先抽成占位符避免被链接正则处理
    var tags = [];
    s = s.replace(/&lt;(b|strong|i|em|u)&gt;([\s\S]*?)&lt;\/\1&gt;/g, function (all, tag, inner) {
      var k = '\u0000T' + tags.length + '\u0000';
      tags.push('<' + tag + '>' + inner + '</' + tag + '>');
      return k;
    });
    s = s.replace(/(https?:\/\/[^\s<]+)/gi, function (all, url) {
      if (!/^https?:\/\//i.test(url)) return all;
      return '<a href="' + url + '" target="_blank" rel="noopener noreferrer">' +
        url + '<span class="sr-only">（在新窗口打开）</span></a>';
    });
    return s.replace(/\u0000(T\d+)\u0000/g, function (all, key) {
      return tags[parseInt(key.slice(1), 10)] || '';
    });
  }

  // 公告渲染：支持 #/##/### 标题、表格、图片徽章、details 折叠、列表、粗体/代码/链接。
  // 安全：先 escapeHtml，复杂结构用占位符白名单还原，绝不回灌用户原始标签。
  function renderMarkdown(raw, headingToken, headingClass) {
    var store = [];
    function ph(html) { var k = '\u0000PH' + store.length + '\u0000'; store.push(html); return k; }
    var lines = escapeHtml(raw).split(/\r?\n/);
    var out = '';
    var inParagraph = false, paragraphLines = 0, listKind = null;
    var inDetails = false;
    var tableRows = null;

    function closeParagraph() { if (inParagraph) { out += '</p>'; inParagraph = false; paragraphLines = 0; } }
    function closeList() { if (listKind) { out += '</' + listKind + '>'; listKind = null; } }
    function closeTable() {
      if (!tableRows) return;
      if (tableRows.length) {
        out += '<div class="log-md-table-wrap"><table class="log-md-table"><tbody>';
        tableRows.forEach(function (cells, i) {
          out += '<tr>' + cells.map(function (c) {
            return (i === 0 ? '<th>' : '<td>') + renderInline(c) + (i === 0 ? '</th>' : '</td>');
          }).join('') + '</tr>';
        });
        out += '</tbody></table></div>';
      }
      tableRows = null;
    }

    lines.forEach(function (line) {
      // details/summary 折叠块（仅白名单标签；支持 <details><summary>…</summary> 同行写法）
      var ds = line.match(/^\s*&lt;details&gt;\s*&lt;summary&gt;([\s\S]*?)&lt;\/summary&gt;\s*$/);
      if (ds) {
        closeList(); closeParagraph(); closeTable();
        out += ph('<details class="log-md-details"><summary>' + renderInline(ds[1]) + '</summary>');
        inDetails = true; return;
      }
      if (/^\s*&lt;details&gt;\s*$/.test(line)) { closeList(); closeParagraph(); closeTable(); out += ph('<details class="log-md-details">'); inDetails = true; return; }
      if (/^\s*&lt;\/details&gt;\s*$/.test(line)) { if (inDetails) { out += ph('</details>'); inDetails = false; } return; }
      var sm = line.match(/^\s*&lt;summary&gt;([\s\S]*?)&lt;\/summary&gt;\s*$/);
      if (sm) { out += ph('<summary>' + renderInline(sm[1]) + '</summary>'); return; }

      // 标题：# / ## / ### 都识别（headingToken 决定用哪个 class 强调）
      var hm = line.match(/^\s*(#{1,3})\s+(.+)$/);
      if (hm) {
        closeList(); closeParagraph(); closeTable();
        out += '<div class="' + headingClass + (hm[1].length > 2 ? ' log-md-h3' : '') + '">' + renderInline(hm[2]) + '</div>';
        return;
      }

      // 表格行：| a | b |（分隔行 |---|---| 跳过）
      if (/^\s*\|.*\|\s*$/.test(line)) {
        var cells = line.trim().replace(/^\||\|$/g, '').split('|').map(function (c) { return c.trim(); });
        if (cells.every(function (c) { return /^:?-+:?$/.test(c); })) return; // 分隔行
        closeList(); closeParagraph();
        if (!tableRows) tableRows = [];
        tableRows.push(cells);
        return;
      }
      closeTable();

      // 图片徽章：![alt](https://url)
      var im = line.match(/^\s*!\[([^\]]*)\]\((https:\/\/[^\s)]+)\)\s*$/);
      if (im) {
        closeList(); closeParagraph();
        // shields.io 外链图在国内常加载失败且 CSP 禁内联事件：直接渲染本地文字徽章
        out += ph('<span class="log-md-badge">' + im[1] + '</span>');
        return;
      }

      var match = line.match(/^\s*\d+\.\s+(.+)$/);
      var kind = match ? 'ol' : null;
      if (!match) { match = line.match(/^\s*[-*]\s+(.+)$/); if (match) kind = 'ul'; }
      if (match) {
        closeParagraph();
        if (listKind !== kind) { closeList(); out += '<' + kind + '>'; listKind = kind; }
        out += '<li>' + renderInline(match[1]) + '</li>';
        return;
      }
      if (!line.trim()) { closeList(); closeParagraph(); return; }
      closeList();
      if (!inParagraph) { out += '<p>'; inParagraph = true; paragraphLines = 0; }
      out += (paragraphLines > 0 ? '<br>' : '') + renderInline(line);
      paragraphLines++;
    });

    closeTable(); closeList(); closeParagraph();
    return out.replace(/\u0000(PH\d+)\u0000/g, function (all, key) {
      return store[parseInt(key.slice(2), 10)] || '';
    });
  }

  /* ---- QQ 风格渲染（仅在线体验区使用） ------------------------
     与 QQ 内显示保持一致：处理 <@openid>、[文字](链接)、> 引用、
     ### 标题、**粗体**、`代码`、<qqbot-cmd-input> 可点指令。
     安全：一律先 escapeHtml，所有还原片段只由白名单构造，不回灌用户输入。
     ------------------------------------------------------------ */
  function renderPlayInline(escaped, store) {
    var s = escaped;
    // 1) @某人：<@openid> → 展示为 @玩家（不暴露 openid）
    s = s.replace(/&lt;@[A-Za-z0-9_-]{6,64}&gt;/g, function () {
      var key = 'PH' + store.length;
      store.push('<span class="qq-at">@玩家</span>');
      return '\u0000' + key + '\u0000';
    });
    // 2) QQ 指令按钮：<qqbot-cmd-input text="星甲菜单" show="菜单" .../>
    //    注意：escapeHtml 后引号变成 &quot;，必须按转义后的形态匹配
    function decodeAttr(v) {
      var s = String(v).replace(/&quot;/g, '"').replace(/&#39;/g, "'")
        .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
      // 插件对含 % 的按钮属性做 encodeURIComponent（qq.mjs 的属性规则），QQ 客户端会自动解码
      if (/%[0-9A-Fa-f]{2}/.test(s)) {
        try { s = decodeURIComponent(s); } catch (_) { /* 保留原值 */ }
      }
      return s;
    }
    s = s.replace(/&lt;qqbot-cmd-input\b([\s\S]*?)\/&gt;/g, function (all, attrs) {
      var tm = attrs.match(/text=&quot;([\s\S]*?)&quot;/) || attrs.match(/text="([^"]*)"/);
      var sm = attrs.match(/show=&quot;([\s\S]*?)&quot;/) || attrs.match(/show="([^"]*)"/);
      if (!tm) return all;
      var cmd = decodeAttr(tm[1]);
      var label = sm ? decodeAttr(sm[1]) : cmd;
      var key = 'PH' + store.length;
      store.push('<button type="button" class="qq-cmd" data-cmd="' + escapeHtml(cmd) + '">' +
        escapeHtml(label) + '</button>');
      return '\u0000' + key + '\u0000';
    });
    // 3) Markdown 链接 [文字](https://...) —— 链接协议白名单
    s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/gi, function (all, label, url) {
      var key = 'PH' + store.length;
      store.push('<a href="' + url + '" target="_blank" rel="noopener noreferrer">' +
        label + '<span class="sr-only">（在新窗口打开）</span></a>');
      return '\u0000' + key + '\u0000';
    });
    // 4) 裸链接
    s = s.replace(/(https?:\/\/[^\s<]+)/gi, function (all, url) {
      var key = 'PH' + store.length;
      store.push('<a href="' + url + '" target="_blank" rel="noopener noreferrer">' +
        url + '<span class="sr-only">（在新窗口打开）</span></a>');
      return '\u0000' + key + '\u0000';
    });
    // 5) 粗体 / 行内代码（不含占位符内部）
    s = s.replace(/\*\*([^*\u0000]+)\*\*/g, '<strong>$1</strong>')
         .replace(/`([^`\u0000]+)`/g, '<code>$1</code>');
    return s;
  }

  function renderPlayReply(md) {
    var store = [];
    var lines = escapeHtml(md).split(/\r?\n/);
    var out = '';
    var quoteOpen = false;
    var paraOpen = false;
    var listKind = null;

    function closeQuote() { if (quoteOpen) { out += '</div>'; quoteOpen = false; } }
    function closePara() { if (paraOpen) { out += '</p>'; paraOpen = false; } }
    function closeList() { if (listKind) { out += '</' + listKind + '>'; listKind = null; } }

    lines.forEach(function (line) {
      var trimmed = line.replace(/^\s+|\s+$/g, '');

      // 引用行：> 文本（QQ 中显示为淡色小字）
      var qm = line.match(/^\s*&gt;\s?(.*)$/);
      if (qm) {
        closePara(); closeList();
        if (!quoteOpen) { out += '<div class="qq-quote">'; quoteOpen = true; }
        else out += '<br>';
        out += renderPlayInline(qm[1], store);
        return;
      }
      closeQuote();

      // 标题 ###
      var hm = line.match(/^\s*###\s+(.+)$/);
      if (hm) {
        closePara(); closeList();
        out += '<div class="play-md-h">' + renderPlayInline(hm[1], store) + '</div>';
        return;
      }

      // 列表
      var lm = line.match(/^\s*\d+\.\s+(.+)$/);
      var kind = lm ? 'ol' : null;
      if (!lm) { lm = line.match(/^\s*[-*]\s+(.+)$/); if (lm) kind = 'ul'; }
      if (lm) {
        closePara();
        if (listKind !== kind) { closeList(); out += '<' + kind + '>'; listKind = kind; }
        out += '<li>' + renderPlayInline(lm[1], store) + '</li>';
        return;
      }
      closeList();

      if (!trimmed) { closePara(); return; }
      if (!paraOpen) { out += '<p>'; paraOpen = true; out += renderPlayInline(line, store); }
      else out += '<br>' + renderPlayInline(line, store);
    });

    closeQuote(); closeList(); closePara();
    // 还原占位符
    return out.replace(/\u0000(PH\d+)\u0000/g, function (all, key) {
      var idx = parseInt(key.slice(2), 10);
      return store[idx] || '';
    });
  }

  function renderLogBody(md) { return renderMarkdown(md, '##', 'log-md-h'); }

  // 下载区与公告区共用同一份 /api/latest 结果（含兜底口径）
  var latestPromise = null;
  function getLatestInfo() {
    if (!latestPromise) {
      latestPromise = fetch('/api/latest', { credentials: 'same-origin' })
        .then(function (resp) { return resp.ok ? resp.json() : null; })
        .catch(function () { return null; });
    }
    return latestPromise;
  }

  // 首页访问统计（累计 / 30 / 15 / 7 / 今日）
  (function initSiteStats() {
    if (!document.getElementById('site-stats')) return;
    fetch('/api/stats', { credentials: 'same-origin' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        var r = j && j.ranges;
        if (!r) return;
        var vals = { total: r.total, d30: r.d30, d15: r.d15, d7: r.d7, today: r.today };
        Object.keys(vals).forEach(function (k) {
          var el = document.getElementById('ss-' + k);
          if (el) el.textContent = Number(vals[k] || 0).toLocaleString('zh-CN');
        });
      }).catch(function () {});
  })();

  // 代理下载：代码包 / 数据包分别用 gh-proxy.com 独立下载
  (function initProxyDownload() {
    var pairs = [
      [document.getElementById('download-code'), ['downloadCodeUrl', 'downloadUrl']],
      [document.getElementById('download-data'), ['downloadDataUrl']]
    ];
    getLatestInfo().then(function (info) {
      pairs.forEach(function (p) {
        var link = p[0], keys = p[1];
        if (!link || !info) return;
        var target = '';
        for (var i = 0; i < keys.length; i++) { if (info[keys[i]]) { target = info[keys[i]]; break; } }
        // 兜底：服务端缓存旧版缺字段时，用 tag + 资产名拼 GitHub 下载直链
        if (!target && info.tag) {
          var v = String(info.version || info.tag).replace(/^v/i, '');
          target = 'https://github.com/3671656786/GF-plugin-xjyl/releases/download/' + info.tag + '/' +
            (keys[0] === 'downloadDataUrl' ? 'GF-plugin-xjyl-data-v' + v + '.zip' : 'GF-plugin-xjyl-v' + v + '.zip');
        }
        if (!target) return;
        // 通过 gh-proxy.com 独立下载（不经本站中转，速度与稳定性更好）
        link.href = 'https://gh-proxy.com/' + target.replace(/^https?:\/\//, '');
        link.setAttribute('target', '_blank');
        link.setAttribute('rel', 'noopener noreferrer');
      });
    }).catch(function () {});
  })();

  /* ----------------------------------------------------------
     1. 吸顶导航滚动态（rAF 节流）
     ---------------------------------------------------------- */
  (function initHeaderScroll() {
    if (!header) return;
    var ticking = false;
    function apply() {
      header.classList.toggle('is-scrolled', window.scrollY > 4);
      ticking = false;
    }
    window.addEventListener('scroll', function () {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(apply);
    }, { passive: true });
    apply();
  })();

  /* ----------------------------------------------------------
     2. 当前区块高亮：IO 主方案 + scroll/rAF 降级
     ---------------------------------------------------------- */
  (function initScrollSpy() {
    if (!sections.length || !navLinks.length) return;

    function setActive(id) {
      navLinks.forEach(function (link) {
        var on = link.getAttribute('href') === '#' + id;
        if (on) {
          link.setAttribute('aria-current', 'location');
          link.classList.add('is-active');
        } else {
          link.removeAttribute('aria-current');
          link.classList.remove('is-active');
        }
      });
    }

    function clampDecision(visibleEntries) {
      var doc = document.documentElement;
      var atBottom = window.scrollY + window.innerHeight >= doc.scrollHeight - 2;
      if (atBottom) return 'contact';
      if (window.scrollY <= 8) return 'home';

      var bestId = null;
      var bestTop = Infinity;
      visibleEntries.forEach(function (entry) {
        var top = entry.boundingClientRect ? entry.boundingClientRect.top : Infinity;
        if (top < bestTop) {
          bestTop = top;
          bestId = entry.target ? entry.target.id : null;
        }
      });
      return bestId; // 空集合时返回 null → 调用方保持上一次 active
    }

    if ('IntersectionObserver' in window) {
      // 用数组维护当前可见集合，避免 Set 迭代器兼容问题
      var visible = [];
      function addVisible(el) {
        if (visible.indexOf(el) === -1) visible.push(el);
      }
      function removeVisible(el) {
        var i = visible.indexOf(el);
        if (i > -1) visible.splice(i, 1);
      }

      var observer = null;
      function createObserver() {
        if (observer) observer.disconnect();
        visible.length = 0;
        var margin = mobileMQ.matches ? '-72px 0px -60% 0px' : '-80px 0px -65% 0px';
        observer = new IntersectionObserver(function (entries) {
          entries.forEach(function (entry) {
            if (entry.isIntersecting) addVisible(entry.target);
            else removeVisible(entry.target);
          });
          var entriesArr = visible.map(function (el) {
            return { target: el, boundingClientRect: el.getBoundingClientRect() };
          });
          var id = clampDecision(entriesArr);
          if (id) setActive(id);
        }, { rootMargin: margin, threshold: 0 });
        sections.forEach(function (section) { observer.observe(section); });
      }

      createObserver();
      var onMQ = function () { createObserver(); };
      if (desktopMQ.addEventListener) {
        desktopMQ.addEventListener('change', onMQ);
      } else if (desktopMQ.addListener) {
        desktopMQ.addListener(onMQ);
      }
    } else {
      // 降级：scroll + rAF
      var ticking = false;
      function update() {
        var offset = mobileMQ.matches ? 72 : 80;
        var threshold = window.scrollY + offset;
        var doc = document.documentElement;
        var current = 'home';
        if (window.scrollY + window.innerHeight >= doc.scrollHeight - 2) {
          current = 'contact';
        } else {
          sections.forEach(function (section) {
            if (section.offsetTop <= threshold) current = section.id;
          });
        }
        setActive(current);
        ticking = false;
      }
      window.addEventListener('scroll', function () {
        if (ticking) return;
        ticking = true;
        window.requestAnimationFrame(update);
      }, { passive: true });
      update();
    }

    // 供锚点点击时乐观高亮
    window.__setActiveSection = setActive;
  })();

  /* ----------------------------------------------------------
     3. 移动端折叠导航
     ---------------------------------------------------------- */
  (function initDrawer() {
    if (!toggle || !nav) return;

    var open = false;
    var savedScrollY = 0;
    var iOS = /iP(hone|od|ad)/.test(navigator.platform || '') ||
              /iPad|iPhone|iPod/.test(navigator.userAgent);

    function setInert(on) {
      if (on) nav.setAttribute('inert', '');
      else nav.removeAttribute('inert');
    }

    function lockScroll() {
      savedScrollY = window.scrollY;
      document.body.classList.add('nav-open');
      if (iOS) {
        document.body.style.top = -savedScrollY + 'px';
        document.body.classList.add('nav-open-ios');
      }
    }

    function unlockScroll() {
      document.body.classList.remove('nav-open');
      if (document.body.classList.contains('nav-open-ios')) {
        document.body.classList.remove('nav-open-ios');
        document.body.style.top = '';
        window.scrollTo(0, savedScrollY);
      }
    }

    function closeDrawer(options) {
      if (!open) return;
      open = false;
      nav.classList.remove('is-open');
      toggle.setAttribute('aria-expanded', 'false');
      toggle.setAttribute('aria-label', '打开导航菜单');
      unlockScroll();
      setInert(true);
      if (options && options.returnFocus) focusTarget(toggle);
    }

    function openDrawer() {
      if (open || desktopMQ.matches) return;
      open = true;
      setInert(false);
      nav.classList.add('is-open');
      toggle.setAttribute('aria-expanded', 'true');
      toggle.setAttribute('aria-label', '关闭导航菜单');
      lockScroll();
    }

    toggle.addEventListener('click', function () {
      if (open) closeDrawer();
      else openDrawer();
    });

    // 视口变宽：强制复位，清除桌面态残留的 overflow:hidden
    function syncMode() {
      if (desktopMQ.matches) {
        open = false;
        nav.classList.remove('is-open');
        toggle.setAttribute('aria-expanded', 'false');
        toggle.setAttribute('aria-label', '打开导航菜单');
        unlockScroll();
        setInert(false);
      } else if (!open) {
        setInert(true);
      }
    }
    if (desktopMQ.addEventListener) desktopMQ.addEventListener('change', syncMode);
    else if (desktopMQ.addListener) desktopMQ.addListener(syncMode);
    syncMode();

    // 点击抽屉内链接自收起（锚点默认行为随后发生）
    nav.addEventListener('click', function (event) {
      var link = event.target.closest ? event.target.closest('a[href]') : null;
      if (link && nav.contains(link)) closeDrawer();
    });

    // 点击外部关闭
    document.addEventListener('pointerdown', function (event) {
      if (!open) return;
      if (nav.contains(event.target) || toggle.contains(event.target)) return;
      closeDrawer();
    });

    // ESC 关闭并回焦；Tab 焦点循环
    document.addEventListener('keydown', function (event) {
      if (!open) return;
      if (event.key === 'Escape') {
        closeDrawer({ returnFocus: true });
        return;
      }
      if (event.key !== 'Tab') return;
      var items = [toggle].concat(Array.prototype.slice.call(
        nav.querySelectorAll('a[href], button:not([disabled])')
      ));
      if (!items.length) return;
      var first = items[0];
      var last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        focusTarget(last);
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        focusTarget(first);
      } else if (items.indexOf(document.activeElement) === -1) {
        event.preventDefault();
        focusTarget(first);
      }
    });

    window.__closeDrawer = closeDrawer;
  })();

  /* ----------------------------------------------------------
     4. 锚点跳转：乐观高亮 + 目标焦点转移
     ---------------------------------------------------------- */
  document.addEventListener('click', function (event) {
    var link = event.target.closest ? event.target.closest('a[href^="#"]') : null;
    if (!link) return;
    var hash = link.getAttribute('href');
    if (!hash || hash === '#') return;
    var target = document.getElementById(hash.slice(1));
    if (!target) return;

    if (window.__closeDrawer) window.__closeDrawer();
    if (nav && nav.contains(link) && window.__setActiveSection) {
      window.__setActiveSection(hash.slice(1));
    }
    window.requestAnimationFrame(function () {
      focusTarget(target);
    });
  });

  /* ----------------------------------------------------------
     5. FAQ 单开折叠（200ms + 收起结束加 hidden）
     ---------------------------------------------------------- */
  (function initFaq() {
    var buttons = Array.prototype.slice.call(document.querySelectorAll('.faq-q'));
    if (!buttons.length) return;

    // 无 JS 降级时答案静态展开（aria-expanded=true）；JS 可用后复位为单开折叠的收起态
    buttons.forEach(function (btn) { btn.setAttribute('aria-expanded', 'false'); });

    function panelOf(btn) {
      return document.getElementById(btn.getAttribute('aria-controls'));
    }

    function cancelPending(btn) {
      if (btn.__faqCleanup) {
        btn.__faqCleanup();
        btn.__faqCleanup = null;
      }
    }

    function openFaq(btn) {
      var panel = panelOf(btn);
      if (!panel) return;
      cancelPending(btn);
      btn.setAttribute('aria-expanded', 'true');
      panel.hidden = false;
      if (reduceMQ.matches) {
        panel.classList.add('is-open');
        return;
      }
      void panel.offsetHeight; // 强制回流，确保 0fr → 1fr 过渡生效
      panel.classList.add('is-open');
    }

    function closeFaq(btn) {
      var panel = panelOf(btn);
      if (!panel) return;
      cancelPending(btn);
      btn.setAttribute('aria-expanded', 'false');
      panel.classList.remove('is-open');
      if (reduceMQ.matches) {
        panel.hidden = true;
        return;
      }

      var done = false;
      function finish() {
        if (done) return;
        done = true;
        panel.hidden = true;
        btn.__faqCleanup = null;
        panel.removeEventListener('transitionend', onEnd);
      }
      function onEnd(e) {
        if (e.target !== panel) return;
        if (e.propertyName && e.propertyName.indexOf('grid-template') === -1) return;
        finish();
      }
      panel.addEventListener('transitionend', onEnd);
      var timer = window.setTimeout(finish, 260); // transitionend 未触发时的兜底
      btn.__faqCleanup = function () {
        window.clearTimeout(timer);
        panel.removeEventListener('transitionend', onEnd);
      };
    }

    buttons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var wasOpen = btn.getAttribute('aria-expanded') === 'true';
        buttons.forEach(function (other) {
          if (other !== btn && other.getAttribute('aria-expanded') === 'true') closeFaq(other);
        });
        if (wasOpen) closeFaq(btn);
        else openFaq(btn);
      });
    });
  })();

  /* ----------------------------------------------------------
     6. 复制指令：Clipboard API → execCommand → 手动提示
     ---------------------------------------------------------- */
  (function initCopy() {
    var buttons = Array.prototype.slice.call(document.querySelectorAll('.copy-btn'));
    if (!buttons.length) return;
    var announceTimer = null;

    function readCommands(btn) {
      var selector = btn.getAttribute('data-copy-target');
      var target = selector ? document.querySelector(selector) : null;
      if (!target) return '';
      var cmds = target.querySelectorAll('.code-cmd');
      if (cmds.length) {
        return Array.prototype.map.call(cmds, function (node) {
          return node.textContent.replace(/\s+$/, '');
        }).join('\n');
      }
      // 兜底：逐行剥离 $ 提示符（提示符不进入复制内容）
      return target.textContent.split('\n').map(function (line) {
        return line.replace(/^\$\s?/, '').trim();
      }).filter(Boolean).join('\n');
    }

    function legacyCopy(text) {
      var textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.top = '-9999px';
      textarea.style.left = '-9999px';
      document.body.appendChild(textarea);
      var ok = false;
      try {
        textarea.select();
        textarea.setSelectionRange(0, textarea.value.length);
        ok = document.execCommand('copy');
      } catch (err) {
        ok = false;
      }
      document.body.removeChild(textarea);
      return ok;
    }

    function copyText(text) {
      if (navigator.clipboard && window.isSecureContext) {
        return navigator.clipboard.writeText(text).then(function () {
          return true;
        }).catch(function () {
          return legacyCopy(text);
        });
      }
      // 无 await，保持用户手势上下文（file:// 场景）
      return Promise.resolve(legacyCopy(text));
    }

    function announce(message) {
      if (!copyStatus) return;
      window.clearTimeout(announceTimer);
      copyStatus.textContent = '';
      announceTimer = window.setTimeout(function () {
        copyStatus.textContent = message;
      }, 30);
    }

    function feedback(btn, state, text) {
      window.clearTimeout(btn.__copyTimer);
      btn.classList.remove('is-copied', 'is-failed');
      if (state) btn.classList.add(state === 'ok' ? 'is-copied' : 'is-failed');
      var label = btn.querySelector('.copy-text');
      if (label) label.textContent = text;
      btn.__copyTimer = window.setTimeout(function () {
        btn.classList.remove('is-copied', 'is-failed');
        if (label) label.textContent = '复制';
      }, 1600);
    }

    buttons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var text = readCommands(btn);
        var name = btn.getAttribute('data-copy-name') || '指令';
        copyText(text).then(function (ok) {
          if (ok) {
            feedback(btn, 'ok', '已复制');
            announce('已复制：' + name);
          } else {
            feedback(btn, 'fail', '复制失败');
            announce('复制失败，请手动选择代码文本：' + name);
          }
        });
      });
    });
  })();

  /* ----------------------------------------------------------
     7. 版本号与更新公告：实时拉取公开 Releases（失败静默降级）
     ---------------------------------------------------------- */
  (function initLiveRelease() {
    var nodes = document.querySelectorAll('[data-live-version]');
    var bodyEl = document.getElementById('release-note-body');
    if (!nodes.length && !bodyEl) return;

    getLatestInfo()
      .then(function (info) {
        if (!info || typeof info.version !== 'string' || !info.version) return;
        var full = formatVersion(info.version);
        Array.prototype.forEach.call(nodes, function (el) {
          var tpl = el.getAttribute('data-live-version') || '';
          if (el.getAttribute('name') === 'description') {
            el.setAttribute('content', tpl.replace('{version}', full));
          } else {
            el.textContent = tpl.indexOf('{version}') === -1 ? full : tpl.replace('{version}', full);
          }
        });

        var metaEl = document.getElementById('release-note-meta');
        var fallbackEl = document.getElementById('release-note-fallback');
        if (bodyEl && info.body) {
          bodyEl.innerHTML = renderLogBody(info.body);
          bodyEl.hidden = false;
          if (fallbackEl) fallbackEl.hidden = true;
          if (metaEl) {
            var when = info.publishedAt ? new Date(info.publishedAt) : null;
            metaEl.textContent = when && !isNaN(when.getTime())
              ? '发布于 ' + when.getFullYear() + '-' + String(when.getMonth() + 1).padStart(2, '0') + '-' + String(when.getDate()).padStart(2, '0') + ' · 来自公开 Releases'
              : '来自公开 Releases';
            metaEl.hidden = false;
          }
        }
      })
      .catch(function () {
        // 静默降级：保留 HTML 中的兜底版本号与 GitHub 链接
      });
  })();

  /* ----------------------------------------------------------
     8. #play 在线体验：状态机 / 焦点 / 滚动 / 无障碍
     ---------------------------------------------------------- */
  (function initPlayground() {
    var form = document.getElementById('play-form');
    if (!form) return;

    var input = document.getElementById('play-input');
    var log = document.getElementById('play-log');
    var sendBtn = document.getElementById('play-send');
    // 已移除「重置会话」按钮：避免误解为清空游戏进度
    var wrap = log ? log.parentNode : null;
    var playStatus = document.getElementById('play-status');
    var versionEl = document.querySelector('[data-play-version]');
    var versionBadge = versionEl && versionEl.closest ? versionEl.closest('.play-version') : null;
    var sendLabel = sendBtn ? sendBtn.querySelector('.play-send-text') : null;
    var KEY = 'xjyl_play_state_v1';
    var TTL = 24 * 60 * 60 * 1000;

    var ICON_USER = '<svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="9" r="3"/><path d="M6.5 18.5c1-2.6 3-3.8 5.5-3.8s4.5 1.2 5.5 3.8"/></svg>';
    var ICON_BOT = '<svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 18 6v4.6c0 3.6-2.5 6.1-6 7.9-3.5-1.8-6-4.3-6-7.9V6l6-3Z"/><path d="m12 8.2.9 2.5 2.5.9-2.5.9-.9 2.5-.9-2.5-2.5-.9 2.5-.9.9-2.5Z"/></svg>';
    var ICON_WARN = '<svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4 3.5 19h17L12 4Z"/><path d="M12 10v4.5"/><path d="M12 17.2h.01"/></svg>';

    var busy = false;
    var sessionId = 0;
    var typingEl = null;
    var lastPayload = null;
    var statusTimer = null;
    var focusAtSubmit = false;
    var focusMoved = false;
    var scrolledUp = false;

    function announce(message) {
      if (!playStatus) return;
      window.clearTimeout(statusTimer);
      playStatus.textContent = '';
      statusTimer = window.setTimeout(function () { playStatus.textContent = message; }, 30);
    }

    // 浏览器缓存永久保留：只要用户不主动清浏览器数据，就一直可用
    function readState() {
      try {
        var stored = JSON.parse(localStorage.getItem(KEY) || 'null');
        if (!stored || !stored.state || typeof stored.savedAt !== 'number') return {};
        return stored.state;
      } catch (_) { return {}; }
    }

    function writeState(state) {
      try { localStorage.setItem(KEY, JSON.stringify({ savedAt: Date.now(), state: state })); } catch (_) {}
    }

    function distanceFromBottom() {
      return log.scrollHeight - log.scrollTop - log.clientHeight;
    }

    function isNearBottom() {
      return distanceFromBottom() <= 24;
    }

    function updateFade() {
      var overflow = log.scrollHeight - log.clientHeight > 2;
      var scrollable = overflow && distanceFromBottom() > 2;
      log.classList.toggle('is-scrollable', scrollable);
      if (wrap) wrap.classList.toggle('is-scrollable', scrollable);
    }

    function afterAppend(wasNearBottom) {
      if (wasNearBottom) log.scrollTop = log.scrollHeight;
      updateFade();
    }

    function makeAvatar(role) {
      var avatar = document.createElement('span');
      avatar.className = 'play-avatar play-avatar--' + role;
      avatar.setAttribute('aria-hidden', 'true');
      avatar.innerHTML = role === 'bot' ? ICON_BOT : ICON_USER;
      return avatar;
    }

    function makeTime() {
      var now = new Date();
      var hours = String(now.getHours()).padStart(2, '0');
      var minutes = String(now.getMinutes()).padStart(2, '0');
      var time = document.createElement('time');
      time.className = 'play-time';
      time.setAttribute('datetime', now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') +
        '-' + String(now.getDate()).padStart(2, '0') + 'T' + hours + ':' + minutes);
      time.innerHTML = '<span class="sr-only">时间 </span>' + hours + ':' + minutes;
      return time;
    }

    function push(role, text, options) {
      var wasNearBottom = isNearBottom();
      var li = document.createElement('li');
      li.className = 'play-msg play-msg--' + role;
      li.setAttribute('aria-label', role === 'me' ? '我方指令' : role === 'bot' ? '星甲回复' : '系统提示');

      if (role === 'sys') {
        var sysBody = document.createElement('span');
        sysBody.className = 'play-msg-body';
        if (options && options.error) {
          li.classList.add('play-msg--error');
          var icon = document.createElement('span');
          icon.innerHTML = ICON_WARN;
          sysBody.appendChild(icon.firstChild);
          var label = document.createElement('span');
          label.textContent = text;
          sysBody.appendChild(label);
          if (options.retry) {
            var retry = document.createElement('button');
            retry.type = 'button';
            retry.className = 'play-retry';
            retry.textContent = '重试';
            retry.setAttribute('aria-label', '重试发送：' + firstLine(lastPayload ? lastPayload.text : '', 20));
            retry.addEventListener('click', function () {
              if (li.parentNode) li.parentNode.removeChild(li);
              focusTarget(input); // 按钮被移除，显式交还焦点，避免掉到 body
              var fresh = readState(); // 重试前再次校验 24h TTL
              var reused = Object.keys(fresh).length && lastPayload ? lastPayload.state : {};
              startSubmit(lastPayload ? lastPayload.text : '', reused);
            });
            sysBody.appendChild(retry);
          }
        } else {
          sysBody.textContent = text;
        }
        li.appendChild(sysBody);
      } else {
        li.appendChild(makeAvatar(role));
        var column = document.createElement('div');
        column.className = 'play-msg-col';
        var body = document.createElement('div');
        body.className = 'play-msg-body';
        if (role === 'bot') body.innerHTML = renderPlayReply(text);
        else body.textContent = text;
        column.appendChild(body);
        // QQ 客户端对 bot 消息自动附加「回复 / 复制」，首页内嵌体验同样适配
        if (role === 'bot') {
          var bar = document.createElement('div');
          bar.className = 'play-msg-actions';
          bar.innerHTML = '<button type="button" class="play-msg-act" data-act="reply">回复</button>' +
            '<span class="play-msg-act-sep">/</span>' +
            '<button type="button" class="play-msg-act" data-act="copy">复制</button>';
          column.appendChild(bar);
        }
        column.appendChild(makeTime());
        li.appendChild(column);
      }

      log.appendChild(li);
      afterAppend(wasNearBottom);
      return li;
    }

    function showTyping() {
      var wasNearBottom = isNearBottom();
      var li = document.createElement('li');
      li.className = 'play-typing';
      li.setAttribute('aria-hidden', 'true');
      li.innerHTML = '<span class="play-avatar play-avatar--bot">' + ICON_BOT +
        '</span><span class="play-typing-dots"><i></i><i></i><i></i></span>';
      log.appendChild(li);
      afterAppend(wasNearBottom);
      typingEl = li;
    }

    function removeTyping() {
      if (typingEl && typingEl.parentNode) typingEl.parentNode.removeChild(typingEl);
      typingEl = null;
    }

    function setVersion(value, online) {
      if (versionEl) versionEl.textContent = formatVersion(value);
      if (versionBadge) versionBadge.classList.toggle('is-offline', !online);
    }

    function restoreIdle() {
      busy = false;
      form.removeAttribute('aria-busy');
      if (sendBtn) sendBtn.disabled = false;
      if (sendLabel) sendLabel.textContent = '发送';
      input.readOnly = false;
      if (document.activeElement === sendBtn) focusTarget(input);
      updateFade();
    }

    function startSubmit(text, stateOverride) {
      if (busy || !text) return;
      var state = stateOverride !== undefined ? stateOverride : readState();
      var deviceId = '';
      var autoSync = true;
      try {
        deviceId = localStorage.getItem('xjyl_device_id_v1') || '';
        var raw = localStorage.getItem('xjyl_auto_sync_v1');
        autoSync = raw === null ? true : (JSON.parse(raw) !== false);
      } catch (_) { autoSync = true; } // 失效回退默认开
      lastPayload = { text: text, state: state, deviceId: deviceId, autoSync: autoSync };
      var mySession = sessionId;
      busy = true;
      focusAtSubmit = document.activeElement === input;
      focusMoved = false;
      scrolledUp = false;

      // SUBMIT
      push('me', text);
      input.value = '';
      form.setAttribute('aria-busy', 'true');
      announce('已发送：' + firstLine(text, 20) + '，等待回复。');

      // LOADING
      showTyping();
      if (sendBtn) sendBtn.disabled = true;
      if (sendLabel) sendLabel.textContent = '处理中';
      input.readOnly = true;
      announce('回复中。');

      fetch('/api/play', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(lastPayload)
      })
        .then(function (resp) {
          if (resp.status === 503) {
            return resp.json().catch(function () { return null; }).then(function (e) {
              if (e && e.updating) { var err = new Error('updating'); err.updating = true; throw err; }
              throw new Error('bad');
            });
          }
          return resp.ok ? resp.json() : Promise.reject(new Error('bad'));
        })
        .then(function (data) {
          if (mySession !== sessionId) return;
          removeTyping();
          if (data && data.state && typeof data.state === 'object') writeState(data.state);
          if (data && data.version) setVersion(data.version, true);
          if (data && data.blocked) {
            var blocked = data.reply || '体验受限，请稍后再试。';
            push('sys', blocked);
            announce('体验限制：' + firstLine(blocked, 40)); // blocked 中性呈现、不重试
          } else {
            var reply = data && data.reply ? data.reply : '暂时没有返回内容。';
            push('bot', reply);
            announce('已收到星甲回复：' + firstLine(reply, 40));
          }
          // 通知存档模块刷新「已用空间」
          try { document.dispatchEvent(new Event('xjyl:save-changed')); } catch (_) {}
          if (focusAtSubmit && !focusMoved && !scrolledUp) focusTarget(input);
        })
        .catch(function (e) {
          if (mySession !== sessionId) return;
          removeTyping();
          if (e && e.updating) {
            push('sys', '插件正在更新中，请稍后再试。');
            announce('插件正在更新中，请稍后再试。');
          } else {
            push('sys', '请求失败，请稍后再试。', { error: true, retry: true });
            announce('请求失败，请稍后再试。可点重试。');
          }
        })
        .then(function () {
          if (mySession !== sessionId) return;
          restoreIdle();
        });
    }

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      var text = (input.value || '').trim();
      if (!text || busy) return;
      startSubmit(text);
    });

    input.addEventListener('blur', function () { if (busy) focusMoved = true; });
    document.addEventListener('focusin', function (event) {
      if (busy && event.target !== input) focusMoved = true;
    });
    log.addEventListener('scroll', function () {
      updateFade();
      if (busy && !isNearBottom()) scrolledUp = true;
    }, { passive: true });
    window.addEventListener('resize', updateFade);

    // 软键盘遮挡兜底：输入区保持 static，只把输入框滚入可视范围
    if (window.visualViewport && window.visualViewport.addEventListener) {
      window.visualViewport.addEventListener('resize', function () {
        window.requestAnimationFrame(function () {
          if (document.activeElement !== input) return;
          try { input.scrollIntoView({ block: 'nearest' }); }
          catch (_) { input.scrollIntoView(); }
        });
      });
    }

    // 放大游玩：独立的「放大 / 退出放大」两个按钮，避免手机上放大后找不到还原入口
    var expandBtn = document.getElementById('play-expand');
    var closeBtn = document.getElementById('play-close');
    var card = log && log.closest ? log.closest('.play-card') : null;
    function setExpanded(on) {
      if (!card) return;
      card.classList.toggle('is-expanded', on);
      document.body.classList.toggle('play-expanded', on);
      if (expandBtn) expandBtn.hidden = on;
      if (closeBtn) closeBtn.hidden = !on;
      announce(on ? '已进入放大模式，点「退出放大」或按 Esc 返回。' : '已退出放大模式。');
      window.requestAnimationFrame(function () {
        log.scrollTop = log.scrollHeight;
        focusTarget(input);
      });
    }
    if (expandBtn) expandBtn.addEventListener('click', function () { setExpanded(true); });
    if (closeBtn) closeBtn.addEventListener('click', function () { setExpanded(false); });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && card && card.classList.contains('is-expanded')) setExpanded(false);
    });

    // QQ 指令按钮：点击后把指令填回输入框（贴近 QQ 内蓝色可点指令）
    log.addEventListener('click', function (event) {
      var target = event.target;
      if (!target || !target.closest) return;
      // bot 消息底部操作：回复 / 复制（QQ 专属能力适配）
      var act = target.closest('.play-msg-act');
      if (act) {
        var kind = act.getAttribute('data-act');
        var bodyEl = act.closest('.play-msg') && act.closest('.play-msg').querySelector('.play-msg-body');
        var text = bodyEl ? bodyEl.textContent : '';
        if (kind === 'copy') {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(function () { announce('已复制消息'); })
              .catch(function () { announce('复制失败，请长按选择'); });
          } else announce('请使用长按选择复制');
        } else if (kind === 'reply') {
          var first = (text.split(/\r?\n/).find(function (l) { return l.trim(); }) || '').trim().slice(0, 20);
          input.value = first ? '回复「' + first + '」：' : '';
          focusTarget(input);
          announce('已引用这条消息');
        }
        return;
      }
      var btn = target.closest('.qq-cmd');
      if (!btn || busy) return;
      var cmd = btn.getAttribute('data-cmd') || '';
      if (!cmd) return;
      input.value = cmd;
      focusTarget(input);
      announce('已填入指令：' + firstLine(cmd, 20));
    });

    // 初始化：恢复历史对话（本地优先，服务器兜底）
    var restored = readState();
    if (Object.keys(restored).length) push('sys', '已恢复上次的体验进度。');
    fetch('/api/play/info', { credentials: 'same-origin' })
      .then(function (resp) { return resp.ok ? resp.json() : null; })
      .then(function (info) {
        if (info && info.version) setVersion(info.version, true);
        else setVersion(FALLBACK_VERSION, false);
      })
      .catch(function () { setVersion(FALLBACK_VERSION, false); });
    updateFade();
  })();

  /* ----------------------------------------------------------
     9. #changelog 历史公告：骨架 / 搜索 / 展开全部 / Markdown
     ---------------------------------------------------------- */
  (function initChangelog() {
    var box = document.getElementById('changelog-list');
    if (!box) return;

    var toolbar = document.getElementById('log-toolbar');
    var search = document.getElementById('log-search');
    var bulkTop = document.getElementById('log-bulk');
    var bulkBottom = document.getElementById('log-bulk-bottom');
    var status = document.getElementById('log-status');

    var ICON_SEARCH = '<svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 4 4"/></svg>';
    var ICON_WARN = '<svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4 3.5 19h17L12 4Z"/><path d="M12 10v4.5"/><path d="M12 17.2h.01"/></svg>';
    var ICON_CHEVRON = '<svg class="log-chevron" aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>';

    var records = [];
    var groups = [];
    var listEl = null;
    var noResult = null;
    var statusTimer = null;
    var searchTimer = null;

    function announce(message) {
      if (!status) return;
      window.clearTimeout(statusTimer);
      status.textContent = '';
      statusTimer = window.setTimeout(function () { status.textContent = message; }, 30);
    }

    function announceAfterDebounce(message) {
      window.clearTimeout(searchTimer);
      searchTimer = window.setTimeout(function () { announce(message); }, 200);
    }

    function showState(kind, text) {
      box.innerHTML = '';
      records = [];
      groups = [];
      listEl = null;
      noResult = null;
      var state = document.createElement('div');
      state.className = 'log-state';
      state.innerHTML = (kind === 'search' ? ICON_SEARCH : ICON_WARN) + '<span>' + escapeHtml(text) + '</span>';
      box.appendChild(state);
      if (toolbar) toolbar.hidden = true;
      if (bulkBottom) bulkBottom.hidden = true;
    }

    function showSkeleton() {
      box.innerHTML = '';
      var skeleton = document.createElement('div');
      skeleton.className = 'log-skeleton';
      skeleton.setAttribute('aria-hidden', 'true');
      for (var i = 0; i < 5; i++) {
        var row = document.createElement('div');
        row.className = 'log-skeleton-row';
        row.innerHTML = '<span class="log-skeleton-bar log-skeleton-bar--sm"></span>' +
          '<span class="log-skeleton-bar log-skeleton-bar--md"></span>';
        skeleton.appendChild(row);
      }
      box.appendChild(skeleton);
    }

    function groupKey(version) {
      var match = normalizeVersion(version).match(/^(\d+\.\d+)/);
      return match ? match[1] + '.x' : '其他版本';
    }

    function visibleRecords() {
      return records.filter(function (record) { return !record.el.hidden; });
    }

    function syncBulkLabel() {
      var visible = visibleRecords();
      var allOpen = visible.length > 0 && visible.every(function (record) { return record.details.open; });
      var label = allOpen ? '收起全部' : '展开全部';
      if (bulkTop) bulkTop.querySelector('.log-bulk-text').textContent = label;
      if (bulkBottom) {
        bulkBottom.querySelector('.log-bulk-text').textContent = label;
        bulkBottom.hidden = !(allOpen && visible.length > 0);
      }
    }

    // 过滤只切 hidden，不重建 DOM、不改 details.open
    function applyFilter(shouldAnnounce) {
      var query = (search ? search.value : '').trim().toLowerCase();
      var queryVersion = query.replace(/^[vV]/, '');
      var visibleCount = 0;
      records.forEach(function (record) {
        var hit = !query ||
          record.version.toLowerCase().indexOf(queryVersion) !== -1 ||
          record.title.toLowerCase().indexOf(query) !== -1;
        record.el.hidden = !hit;
        if (hit) visibleCount++;
      });
      groups.forEach(function (group) {
        var anyVisible = group.items.some(function (record) { return !record.el.hidden; });
        group.wrapper.hidden = !anyVisible;
        group.el.hidden = !anyVisible;
      });
      if (noResult) noResult.hidden = visibleCount > 0;
      syncBulkLabel();
      if (shouldAnnounce) {
        announceAfterDebounce(visibleCount ? '找到 ' + visibleCount + ' 条公告' : '没有匹配的公告');
      }
    }

    function bulkToggle() {
      var visible = visibleRecords();
      if (!visible.length) return;
      var next = !visible.every(function (record) { return record.details.open; });
      if (box) {
        box.classList.add('bulk-toggle');
        visible.forEach(function (record) { record.details.open = next; });
        window.requestAnimationFrame(function () {
          window.requestAnimationFrame(function () { box.classList.remove('bulk-toggle'); });
        });
      } else {
        visible.forEach(function (record) { record.details.open = next; });
      }
      syncBulkLabel();
      announce(next ? '已展开全部 ' + visible.length + ' 条' : '已收起全部 ' + visible.length + ' 条');
    }

    function buildList(items, baseVersion) {
      box.innerHTML = '';
      records = [];
      groups = [];
      var list = document.createElement('ul');
      list.className = 'changelog-list-ul';
      var currentKey = null;
      var currentGroup = null;
      var marked = false;

      items.forEach(function (item) {
        var rawVersion = item && item.版本 ? item.版本 : '';
        var normalized = normalizeVersion(rawVersion);
        var key = groupKey(rawVersion);
        if (key !== currentKey) {
          currentKey = key;
          // ul 只允许 li 直系子节点；分组仍用普通 div 承载，外层 li 仅作结构容器
          var groupWrapper = document.createElement('li');
          groupWrapper.className = 'log-group-row';
          groupWrapper.setAttribute('role', 'presentation');
          var groupEl = document.createElement('div');
          groupEl.className = 'log-group';
          groupEl.innerHTML = '<span class="sr-only">版本分组 </span>' + escapeHtml(key);
          groupWrapper.appendChild(groupEl);
          list.appendChild(groupWrapper);
          currentGroup = { el: groupEl, wrapper: groupWrapper, items: [] };
          groups.push(currentGroup);
        }

        var title = item && item.标题 ? item.标题 : (normalized || '未命名版本');
        var isCurrent = false;
        if (!marked && versionParts(normalized) && compareVersion(normalized, baseVersion) === 0) {
          isCurrent = true;
          marked = true;
        }

        var entry = document.createElement('li');
        entry.className = 'log-entry';
        var details = document.createElement('details');
        details.className = 'log-item';
        if (isCurrent) details.classList.add('is-current');
        var summary = document.createElement('summary');
        summary.className = 'log-summary';
        summary.innerHTML = '<span class="log-badge">' +
          escapeHtml('v' + (normalized || FALLBACK_VERSION)) + '</span>' +
          (isCurrent ? '<span class="log-current">当前</span>' : '') +
          '<span class="log-title" role="heading" aria-level="3">' + escapeHtml(title) + '</span>' + ICON_CHEVRON;
        var body = document.createElement('div');
        body.className = 'log-body';
        body.innerHTML = renderLogBody(item && item.正文 ? item.正文 : '');
        details.appendChild(summary);
        details.appendChild(body);
        entry.appendChild(details);
        list.appendChild(entry);

        var record = { el: entry, details: details, version: normalized, title: String(title) };
        records.push(record);
        currentGroup.items.push(record);
        details.addEventListener('toggle', syncBulkLabel); // 单条点击与批量按钮同步
      });

      box.appendChild(list);
      listEl = list;
      noResult = document.createElement('div');
      noResult.className = 'log-state';
      noResult.hidden = true;
      noResult.innerHTML = ICON_SEARCH + '<span>没有匹配的版本</span>';
      box.appendChild(noResult);
      if (toolbar) toolbar.hidden = false;
      applyFilter(false);
      syncBulkLabel();
      announce('共 ' + records.length + ' 条历史公告');
    }

    if (search) {
      search.addEventListener('input', function () { applyFilter(true); });
      search.addEventListener('keydown', function (event) {
        if (event.key === 'Escape' && search.value) {
          event.preventDefault();
          search.value = '';
          applyFilter(true);
        }
      });
    }
    if (bulkTop) bulkTop.addEventListener('click', bulkToggle);
    if (bulkBottom) bulkBottom.addEventListener('click', bulkToggle);

    showSkeleton();
    Promise.all([
      fetch('/api/changelog', { credentials: 'same-origin' })
        .then(function (resp) { return resp.ok ? resp.json() : null; }),
      getLatestInfo() // 与下载区同一份 /api/latest，失败统一兜底 v3.3.24
    ])
      .then(function (results) {
        var data = results[0];
        var latest = results[1];
        if (!data || !Array.isArray(data.list)) throw new Error('bad');
        if (!data.list.length) {
          showState('search', '暂无历史公告。');
          announce('暂无历史公告');
          return;
        }
        buildList(data.list, latest && latest.version ? latest.version : FALLBACK_VERSION);
      })
      .catch(function () {
        showState('warn', '公告暂时无法加载，请稍后再试。');
      });
  })();

  /* ----------------------------------------------------------
     10. 授权编号：清单展示 + 编号校验（数据源 sandbox/LICENSE）
     ---------------------------------------------------------- */
  (function initLicense() {
    var statusEl = document.getElementById('license-status');
    var listEl = document.getElementById('license-list');
    var bodyEl = document.getElementById('license-list-body');
    var form = document.getElementById('license-verify-form');
    var codeEl = document.getElementById('license-code');
    var resultEl = document.getElementById('license-result');
    if (!form) return;

    fetch('/api/licenses', { credentials: 'same-origin' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) {
        if (!data) return;
        if (statusEl && data.status) statusEl.textContent = data.status;
        if (!bodyEl || !Array.isArray(data.list) || !data.list.length) return;
        bodyEl.textContent = '';
        data.list.forEach(function (item) {
          var tr = document.createElement('tr');
          var code = document.createElement('td');
          var strong = document.createElement('strong');
          strong.textContent = item.code;
          code.appendChild(strong);
          var holder = document.createElement('td');
          holder.textContent = item.holder;
          var repo = document.createElement('td');
          if (/^https?:\/\//i.test(item.repo)) {
            var a = document.createElement('a');
            a.href = item.repo;
            a.target = '_blank';
            a.rel = 'noopener noreferrer';
            a.textContent = item.repo;
            repo.appendChild(a);
          } else repo.textContent = item.repo;
          var date = document.createElement('td');
          date.textContent = item.date;
          tr.appendChild(code); tr.appendChild(holder); tr.appendChild(repo); tr.appendChild(date);
          bodyEl.appendChild(tr);
        });
        if (listEl) listEl.hidden = false;
      })
      .catch(function () { /* 静默降级：保留兜底文案 */ });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var code = (codeEl.value || '').trim();
      if (!code || !resultEl) return;
      // Phase 4 规范 §0.4：清除上一轮 transient 结果色，避免「校验中…」沿用旧色
      resultEl.classList.remove('is-ok', 'is-bad');
      resultEl.textContent = '校验中…';
      fetch('/api/licenses/verify?code=' + encodeURIComponent(code), { credentials: 'same-origin' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (data) {
          if (!data) { resultEl.textContent = '校验失败，请稍后重试'; return; }
          resultEl.textContent = data.authorized
            ? '✓ 有效授权：' + data.entry.holder
            : '✗ ' + (data.reason || '未授权');
          resultEl.classList.toggle('is-ok', !!data.authorized);
          resultEl.classList.toggle('is-bad', !data.authorized);
        })
        .catch(function () { resultEl.textContent = '校验失败，请稍后重试'; });
    });
  })();

  /* ----------------------------------------------------------
     11. 存档：设备码 + 48h 服务器备份（下载 / 上传 / 删除）
     浏览器 localStorage 机制不变，这里只增加可携带的服务器备份
     ---------------------------------------------------------- */
  (function initSave() {
    var codeEl = document.getElementById('save-device');
    var bar = document.getElementById('save-bar');
    if (!bar || !codeEl) return;

    var DEV_KEY = 'xjyl_device_id_v1';
    var STATUS_KEY = 'xjyl_play_state_v1';
    var SYNC_KEY = 'xjyl_auto_sync_v1';
    var statusEl = document.getElementById('save-status');
    var usageEl = document.getElementById('save-usage');
    var fileEl = document.getElementById('save-file');
    var deviceId = '';
    var LIMIT = 5 * 1024 * 1024;

    function fmtBytes(n) {
      if (n < 1024) return n + ' B';
      if (n < LIMIT) return (n / 1024).toFixed(1) + ' KB';
      return (n / LIMIT).toFixed(2) + ' MB';
    }

    // #save-status 状态语义（Phase 4 规范 §0.3）：只加 data-state，不改 id/class/文案/aria
    function announce(msg) {
      if (!statusEl) return;
      var state;
      if (msg.indexOf('已过期') !== -1) state = 'warn';
      else if (msg.indexOf('MB') !== -1) state = 'warn';
      else if (msg.indexOf('存档已下载') !== -1 || msg.indexOf('已上传并恢复') !== -1 ||
               msg.indexOf('同步已开启') !== -1 || msg.indexOf('已从服务器恢复') !== -1 ||
               msg.indexOf('已删除：') === 0) state = 'ok';
      else if (msg.indexOf('没有找到服务器存档') !== -1 || msg.indexOf('上传失败：') === 0 ||
               msg.indexOf('删除失败：') === 0 || msg.indexOf('范围无效') === 0) state = 'bad';
      else state = 'info';
      statusEl.textContent = msg;
      statusEl.setAttribute('data-state', state);
    }

    // 已用空间：服务器存档字节 + 上限，供用户判断是否需要删除部分数据
    function refreshUsage() {
      if (!usageEl) return Promise.resolve();
      return fetch('/api/play/save?deviceId=' + encodeURIComponent(deviceId), { credentials: 'same-origin' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (data) {
          if (!data || !data.ok) { usageEl.textContent = '服务器存档：0 B / 5 MB'; return; }
          var pct = Math.min(100, Math.round(data.bytes / LIMIT * 100));
          usageEl.textContent = '服务器存档：' + fmtBytes(data.bytes) + ' / 5 MB（' + pct + '%）' +
            (data.expired ? ' · 已过期，可上传恢复' : '');
        })
        .catch(function () { usageEl.textContent = '服务器存档：读取失败'; });
    }

    // 自动上传开关：本地持久；默认开；本地值失效（损坏/非布尔）回退默认开
    function readAutoSync() {
      try {
        var raw = localStorage.getItem(SYNC_KEY);
        if (raw === null) return true;
        var v = JSON.parse(raw);
        return typeof v === 'boolean' ? v : true;
      } catch (_) { return true; }
    }
    function writeAutoSync(on) {
      try { localStorage.setItem(SYNC_KEY, JSON.stringify(!!on)); } catch (_) {}
    }
    function paintSyncBtn(on) {
      var b = document.getElementById('save-sync');
      if (!b) return;
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.textContent = on ? '关闭同步' : '开启同步';
    }

    function getDeviceId() {
      try {
        var id = localStorage.getItem(DEV_KEY);
        if (id && /^[A-Za-z0-9_-]{8,64}$/.test(id)) return id;
        id = 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 14);
        localStorage.setItem(DEV_KEY, id);
        return id;
      } catch (_) {
        return 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 14);
      }
    }

    function currentState() {
      try {
        var o = JSON.parse(localStorage.getItem(STATUS_KEY) || 'null');
        return o && o.state && typeof o.state === 'object' ? o.state : {};
      } catch (_) { return {}; }
    }

    function readBlobAsText(file) {
      return new Promise(function (resolve, reject) {
        var reader = new FileReader();
        reader.onload = function () { resolve(String(reader.result || '')); };
        reader.onerror = reject;
        reader.readAsText(file);
      });
    }

    deviceId = getDeviceId();
    codeEl.textContent = deviceId;
    paintSyncBtn(readAutoSync());
    refreshUsage();
    document.addEventListener('xjyl:save-changed', function () {
      window.setTimeout(refreshUsage, 150); // 等服务端存档写完
    });

    // 同一设备码在另一台设备继续：自动从服务器下载存档并恢复本地缓存
    fetch('/api/play/save?deviceId=' + encodeURIComponent(deviceId), { credentials: 'same-origin' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) {
        if (data && data.ok && data.state) {
          try { localStorage.setItem(STATUS_KEY, JSON.stringify({ savedAt: Date.now(), state: data.state })); } catch (_) {}
          // 本地持久状态为准；服务器状态仅作首次参考
          if (localStorage.getItem(SYNC_KEY) === null && data.manualUpload) {
            writeAutoSync(!!data.autoSync);
          }
          paintSyncBtn(readAutoSync());
          if (!readAutoSync()) announce('已从服务器恢复存档；自动上传已关闭，需点「开启同步」才会写回');
          document.dispatchEvent(new Event('xjyl:save-restored'));
        }
      })
      .catch(function () {});

    // 同步开关：手动上传的存档需手动开启后，聊天进度才写回服务器
    var syncBtn = document.getElementById('save-sync');
    if (syncBtn) {
      syncBtn.addEventListener('click', function () {
        var turningOn = syncBtn.getAttribute('aria-pressed') !== 'true';
        writeAutoSync(turningOn); // 本地持久，立即生效
        paintSyncBtn(turningOn);
        announce(turningOn ? '同步已开启，聊天进度将写回服务器' : '同步已关闭');
        fetch('/api/play/save/sync', {
          method: 'POST', credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ deviceId: deviceId, enabled: turningOn })
        }).catch(function () {});
      });
    }

    // 下载：把服务器存档保存到本地文件（便于缓存失效后重新上传）
    document.getElementById('save-download').addEventListener('click', function () {
      fetch('/api/play/export', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ v: 1, deviceId: deviceId, sessions: [], state: currentState() })
      })
        .then(function (r) { return r.ok ? r.json() : Promise.reject(new Error('fail')); })
        .then(function (envelope) {
          var blob = new Blob([JSON.stringify(envelope)], { type: 'application/json' });
          var url = URL.createObjectURL(blob);
          var a = document.createElement('a');
          a.href = url;
          a.download = 'xjyl-save-' + deviceId + '.json';
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          URL.revokeObjectURL(url);
          announce('加密存档已下载，可在其他设备导入');
        })
        .catch(function () { announce('导出失败，请稍后再试'); });
    });

    // 上传：从本地 JSON 恢复（缓存失效后也能继续体验）
    document.getElementById('save-upload').addEventListener('click', function () { fileEl.click(); });
    fileEl.addEventListener('change', function () {
      var file = fileEl.files && fileEl.files[0];
      if (!file) return;
      readBlobAsText(file).then(function (text) {
        return fetch('/api/play/import', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: text
        });
      })
        .then(function (r) { return r.ok ? r.json() : r.json().then(function (e) { throw new Error(e.error || '导入失败'); }); })
        .then(function (data) {
          var state = data.state || {};
          // 同步写回浏览器缓存，保持原有游玩机制
          try { localStorage.setItem(STATUS_KEY, JSON.stringify({ savedAt: Date.now(), state: state })); } catch (_) {}
          // 上传自定义文件 → 自动关闭自动上传，需用户手动重开（本地 + 服务端）
          writeAutoSync(false);
          paintSyncBtn(false);
          fetch('/api/play/save/sync', {
            method: 'POST', credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ deviceId: deviceId, enabled: false })
          }).catch(function () {});
          announce('加密存档已导入并恢复；自动上传已关闭，需点「开启同步」重开');
          refreshUsage();
        })
        .catch(function (e) { announce('导入失败：' + (e.message || '文件校验未通过')); })
        .then(function () { fileEl.value = ''; });
    });

    // 删除：弹窗选择删除范围（全部 / 金币 / 背包 / 股票 / 聊天记录）
    document.getElementById('save-delete').addEventListener('click', function () {
      var scope = window.prompt('输入要删除的范围：all（全部）/ coins（金币）/ bag（背包）/ stocks（股票）/ chat（聊天记录）', 'all');
      if (!scope) return;
      if (!/^(all|coins|bag|stocks|chat)$/.test(scope)) { announce('范围无效'); return; }
      if (!window.confirm('确认删除服务器存档中的「' + scope + '」？')) return;
      fetch('/api/play/save?deviceId=' + encodeURIComponent(deviceId) + '&scope=' + scope,
        { method: 'DELETE', credentials: 'same-origin' })
        .then(function (r) { return r.ok ? r.json() : r.json().then(function (e) { throw new Error(e.error || '删除失败'); }); })
        .then(function (data) { announce('已删除：' + scope + '（' + (data.removed ? data.removed.length : 'all') + ' 项）'); refreshUsage(); })
        .catch(function (e) { announce('删除失败：' + (e.message || '未知错误')); });
    });
  })();
})();
