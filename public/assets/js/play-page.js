/* ============================================================
   星甲娱乐 · 独立在线体验页（play.html）
   ------------------------------------------------------------
   与首页体验区共用后端接口和 localStorage key（同一设备进度互通），
   但 DOM id / class 独立（pp-*），不依赖 main.js，互不干扰。
   CSP：无内联脚本，全部同源 fetch。
   ============================================================ */
(function () {
  'use strict';

  var KEY = 'xjyl_play_state_v1';
  var DEV_KEY = 'xjyl_device_id_v1';
  var SYNC_KEY = 'xjyl_auto_sync_v1';
  var CHAT_SYNC_KEY = 'xjyl_chat_sync_v1'; // 聊天记录云端保存独立开关（默认关，占额外空间）
  var CHAT_STATE_KEY = 'xjyl/聊天记录.json';
  var SESS_KEY = 'xjyl_pp_sessions_v1';
  var ACTIVE_KEY = 'xjyl_pp_active_v1';
  var MAX_TABS = 1; // 单对话模式：体验页只保留一个对话，不再支持多对话
  var LIMIT = 5 * 1024 * 1024; // 上下文上限 5MB（服务端同步）

  var form = document.getElementById('pp-form');
  if (!form) return;
  var input = document.getElementById('pp-input');
  var sendBtn = document.getElementById('pp-send');
  var log = document.getElementById('pp-log');
  var statusEl = document.getElementById('pp-status');
  var saveStatus = document.getElementById('pp-save-status');
  var usageEl = document.getElementById('pp-usage');
  var codeEl = document.getElementById('pp-device');
  var fileEl = document.getElementById('pp-file');
  var syncBtn = document.getElementById('pp-sync');
  var versionEl = document.getElementById('pp-version');
  // 统一更新所有版本展示位（顶栏 + 右侧信息栏等）
  function setPlayVersion(v) {
    var text = 'v' + v;
    var els = document.querySelectorAll('[data-play-version], #pp-version');
    for (var i = 0; i < els.length; i++) els[i].textContent = text;
  }
  var deviceId = '';
  var busy = false;
  var statusTimer = null;
  var sessions = [];
  var activeId = '';

  /* ---------- 工具 ---------- */
  function escapeHtml(text) {
    return String(text == null ? '' : text).replace(/[&<>"']/g, function (ch) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch];
    });
  }
  function firstLine(text, max) {
    var s = String(text == null ? '' : text).trim().split(/\r?\n/)[0] || '';
    return s.length > max ? s.slice(0, max) + '…' : s;
  }
  function announce(message) {
    if (!statusEl) return;
    window.clearTimeout(statusTimer);
    statusEl.textContent = '';
    statusTimer = window.setTimeout(function () { statusEl.textContent = message; }, 30);
  }
  function saveAnnounce(msg) {
    if (!saveStatus) return;
    var state;
    if (msg.indexOf('已过期') !== -1 || msg.indexOf('MB') !== -1) state = 'warn';
    else if (msg.indexOf('存档已下载') !== -1 || msg.indexOf('已上传并恢复') !== -1 ||
             msg.indexOf('同步已开启') !== -1 || msg.indexOf('已从服务器恢复') !== -1 ||
             msg.indexOf('已删除：') === 0) state = 'ok';
    else if (msg.indexOf('没有找到服务器存档') !== -1 || msg.indexOf('上传失败：') === 0 ||
             msg.indexOf('删除失败：') === 0 || msg.indexOf('范围无效') === 0) state = 'bad';
    else state = 'info';
    saveStatus.textContent = msg;
    saveStatus.setAttribute('data-state', state);
  }
  function fmtBytes(n) {
    if (n < 1024) return n + ' B';
    if (n < LIMIT) return (n / 1024).toFixed(1) + ' KB';
    return (n / LIMIT).toFixed(2) + ' MB';
  }

  /* ---------- 本地状态（永久） ---------- */
  function current() {
    for (var i = 0; i < sessions.length; i++) if (sessions[i].id === activeId) return sessions[i];
    return null;
  }
  // 安全序列化：兼容旧设备码存档（可能含循环引用/异常字段），避免 JSON.stringify 抛错
  function safeStringify(obj) {
    var seen = [];
    try {
      return JSON.stringify(obj, function (k, v) {
        if (v && typeof v === 'object') {
          if (seen.indexOf(v) !== -1) return undefined; // 断开循环引用
          seen.push(v);
        }
        return v;
      });
    } catch (_) {
      // 极端情况：退化为只保留最小结构，保证不崩
      return JSON.stringify({ sessions: [] });
    }
  }
  // 10 个对话合计不得超过 5MB；超限时裁掉最旧会话的消息，不破坏当前游戏数据
  function persistSessions() {
    var payload = safeStringify(sessions);
    if (payload.length * 2 > LIMIT) {
      for (var i = 0; i < sessions.length && payload.length * 2 > LIMIT; i++) {
        var s = sessions[i];
        if (s === current()) continue; // 当前对话优先保留
        if (s.messages && s.messages.length > 10) {
          s.messages = s.messages.slice(-10);
          payload = safeStringify(sessions);
        }
      }
    }
    try { localStorage.setItem(SESS_KEY, payload); }
    catch (_) {
      // 仍超限时只保留当前对话的精简记录，绝不静默丢失玩法数据
      var keep = current();
      if (keep) {
        try { localStorage.setItem(SESS_KEY, JSON.stringify([keep])); }
        catch (__) {}
      }
      sessions = keep ? [keep] : sessions;
      activeId = keep ? keep.id : activeId;
    }
  }
  function persistActive() {
    try { localStorage.setItem(ACTIVE_KEY, activeId); } catch (_) {}
  }
  // 每个对话独立持有 state 与 messages；兼容旧的单对话存档
  function readState() {
    var s = current();
    if (s) return s.state || {};
    try {
      var o = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (o && o.state && typeof o.savedAt === 'number') return o.state;
    } catch (_) {}
    return {};
  }
  function writeState(state) {
    var s = current();
    if (s) { s.state = state; persistSessions(); return; }
    try { localStorage.setItem(KEY, safeStringify({ savedAt: Date.now(), state: state })); } catch (_) {}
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
  function readChatSync() {
    try {
      var raw = localStorage.getItem(CHAT_SYNC_KEY);
      if (raw === null) return false; // 默认关
      var v = JSON.parse(raw);
      return v === true;
    } catch (_) { return false; }
  }
  function writeChatSync(on) {
    try { localStorage.setItem(CHAT_SYNC_KEY, JSON.stringify(!!on)); } catch (_) {}
  }
  // 把当前对话记录写入云端存档（独立开关开启时才写；占用额外空间）
  function syncChatToCloud() {
    if (!readChatSync()) return;
    var st = readState();
    var store = st[CHAT_STATE_KEY] && typeof st[CHAT_STATE_KEY] === 'object' ? st[CHAT_STATE_KEY] : {};
    // 只存聊天相关字段，绝不把带 state 的 session 对象塞进去（会造成 state→sessions→state 循环引用）
    store[deviceId] = sessions.map(function (s) {
      return { id: s.id, name: s.name, messages: s.messages || [] };
    });
    st[CHAT_STATE_KEY] = store;
    writeState(st);
    fetch('/api/play/save', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: safeStringify({ deviceId: deviceId, state: st })
    }).catch(function () {});
  }
  function paintSyncBtn(on) {
    if (!syncBtn) return;
    syncBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    syncBtn.textContent = on ? '关闭同步' : '开启同步';
  }

  /* ---------- QQ 风格 Markdown 渲染（与首页一致） ---------- */
  function renderInline(escaped, store) {
    var s = escaped;
    function decodeAttr(v) {
      var x = String(v).replace(/&quot;/g, '"').replace(/&#39;/g, "'")
        .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
      if (/%[0-9A-Fa-f]{2}/.test(x)) { try { x = decodeURIComponent(x); } catch (_) {} }
      return x;
    }
    function hold(html) {
      var key = 'PH' + store.length;
      store.push(html);
      return '\u0000' + key + '\u0000';
    }
    // @玩家：QQ 专属 mark，体验页保持只读文本（不做成按钮）
    s = s.replace(/&lt;@[A-Za-z0-9_-]{6,64}&gt;/g, function () {
      return hold('<span class="pp-at">@玩家</span>');
    });
    s = s.replace(/&lt;qqbot-cmd-input\b([\s\S]*?)\/&gt;/g, function (all, attrs) {
      var tm = attrs.match(/text=&quot;([\s\S]*?)&quot;/) || attrs.match(/text="([^"]*)"/);
      var sm = attrs.match(/show=&quot;([\s\S]*?)&quot;/) || attrs.match(/show="([^"]*)"/);
      if (!tm) return all;
      var cmd = decodeAttr(tm[1]);
      var label = sm ? decodeAttr(sm[1]) : cmd;
      return hold('<button type="button" class="pp-cmd" data-cmd="' + escapeHtml(cmd) + '">' +
        escapeHtml(label) + '</button>');
    });
    s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/gi, function (all, label, url) {
      return hold('<a href="' + url + '" target="_blank" rel="noopener noreferrer">' +
        label + '<span class="sr-only">（在新窗口打开）</span></a>');
    });
    s = s.replace(/(https?:\/\/[^\s<]+)/gi, function (all, url) {
      return hold('<a href="' + url + '" target="_blank" rel="noopener noreferrer">' + url + '</a>');
    });
    s = s.replace(/\*\*([^*\u0000]+)\*\*/g, '<strong>$1</strong>')
         .replace(/`([^`\u0000]+)`/g, '<code>$1</code>');
    return s;
  }
  function renderReply(md) {
    var store = [];
    var lines = escapeHtml(md).split(/\r?\n/);
    var out = '';
    var quoteOpen = false, paraOpen = false, listKind = null;
    function closeQuote() { if (quoteOpen) { out += '</div>'; quoteOpen = false; } }
    function closePara() { if (paraOpen) { out += '</p>'; paraOpen = false; } }
    function closeList() { if (listKind) { out += '</' + listKind + '>'; listKind = null; } }
    lines.forEach(function (line) {
      var qm = line.match(/^\s*&gt;\s?(.*)$/);
      if (qm) {
        closePara(); closeList();
        if (!quoteOpen) { out += '<div class="pp-quote">'; quoteOpen = true; }
        else out += '<br>';
        out += renderInline(qm[1], store);
        return;
      }
      closeQuote();
      var hm = line.match(/^\s*###\s+(.+)$/);
      if (hm) { closePara(); closeList(); out += '<div class="pp-h">' + renderInline(hm[1], store) + '</div>'; return; }
      var lm = line.match(/^\s*\d+\.\s+(.+)$/), kind = lm ? 'ol' : null;
      if (!lm) { lm = line.match(/^\s*[-*]\s+(.+)$/); if (lm) kind = 'ul'; }
      if (lm) {
        closePara();
        if (listKind !== kind) { closeList(); out += '<' + kind + '>'; listKind = kind; }
        out += '<li>' + renderInline(lm[1], store) + '</li>';
        return;
      }
      closeList();
      if (!line.trim()) { closePara(); return; }
      if (!paraOpen) { out += '<p>'; paraOpen = true; out += renderInline(line, store); }
      else out += '<br>' + renderInline(line, store);
    });
    closeQuote(); closeList(); closePara();
    return out.replace(/\u0000(PH\d+)\u0000/g, function (all, key) {
      return store[parseInt(key.slice(2), 10)] || '';
    });
  }

  /* ---------- 消息渲染 ---------- */
  var ICON_USER = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="9" r="3"/><path d="M6.5 18.5c1-2.6 3-3.8 5.5-3.8s4.5 1.2 5.5 3.8"/></svg>';
  var ICON_BOT = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 18 6v4.6c0 3.6-2.5 6.1-6 7.9-3.5-1.8-6-4.3-6-7.9V6l6-3Z"/><path d="m12 8.2.9 2.5 2.5.9-2.5.9-.9 2.5-.9-2.5-2.5-.9 2.5-.9.9-2.5Z"/></svg>';
  // QQ 键盘按钮（keyboard）→ 精简结构 [[{l:文本,d:数据,t:类型,i:id,s:样式}]]
  function normKb(keyboard) {
    var rows = keyboard && keyboard.content && keyboard.content.rows;
    if (!Array.isArray(rows)) return null;
    var out = [];
    rows.forEach(function (r) {
      if (!r || !Array.isArray(r.buttons)) return;
      var btns = [];
      r.buttons.forEach(function (b) {
        if (!b) return;
        var rd = b.render_data || {};
        var ac = b.action || {};
        var label = String(rd.label || '');
        if (!label) return;
        btns.push({ l: label, d: String(ac.data || ''), t: Number(ac.type) === 1 ? 1 : 2, i: String(b.id || ''), s: Number(rd.style) || 0 });
      });
      if (btns.length) out.push(btns);
    });
    return out.length ? out : null;
  }

  function buildKbEl(rows) {
    var wrap = document.createElement('div');
    wrap.className = 'pp-kb';
    rows.forEach(function (row) {
      var rowEl = document.createElement('div');
      rowEl.className = 'pp-kb-row';
      row.forEach(function (b) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'pp-kb-btn' + (b.t === 1 || b.s === 1 ? ' is-primary' : '');
        btn.textContent = b.l;
        btn.setAttribute('data-kb-d', b.d || '');
        btn.setAttribute('data-kb-t', String(b.t || 2));
        btn.setAttribute('data-kb-i', b.i || '');
        rowEl.appendChild(btn);
      });
      wrap.appendChild(rowEl);
    });
    return wrap;
  }

  function push(role, text, noStore, kb) {
    var s = current();
    if (s && !noStore) {
      if (!s.messages) s.messages = [];
      var msg = { role: role, text: text };
      if (kb) { var kbn = Array.isArray(kb) ? kb : normKb(kb); if (kbn) msg.kb = kbn; }
      s.messages.push(msg);
      if (s.messages.length > 400) s.messages = s.messages.slice(-400); // 控制体积
      persistSessions();
      syncChatToCloud();
      if (shownCount > 0) shownCount++; // 分页模式下同步计数
    }
    var nearBottom = log.scrollHeight - log.scrollTop - log.clientHeight <= 32;
    var li = document.createElement('li');
    li.className = 'pp-msg pp-msg--' + (role === 'me' ? 'me' : role === 'bot' ? 'bot' : 'sys');
    var av = document.createElement('span');
    av.className = 'pp-avatar';
    av.setAttribute('aria-hidden', 'true');
    av.innerHTML = role === 'bot' ? ICON_BOT : ICON_USER;
    var bubble = document.createElement('div');
    bubble.className = 'pp-bubble';
    if (role === 'bot') bubble.innerHTML = renderReply(text);
    else bubble.textContent = text;
    if (role !== 'sys') li.appendChild(av);
    li.appendChild(bubble);
    // QQ 专属：bot 消息下方的操作栏（复制 / 回复 / 赞），QQ 客户端自带、插件回复里没有，这里适配
    if (role === 'bot') {
      var kbRows = kb ? (Array.isArray(kb) ? kb : normKb(kb)) : null;
      if (kbRows && kbRows.length) li.appendChild(buildKbEl(kbRows));
      var bar = document.createElement('div');
      bar.className = 'pp-msg-actions';
      // QQ 客户端对 bot 消息自动附加「回复 / 复制」，这里按同样的位置与文案适配
      bar.innerHTML =
        '<button type="button" class="pp-msg-act" data-act="reply">回复</button>' +
        '<span class="pp-msg-act-sep">/</span>' +
        '<button type="button" class="pp-msg-act" data-act="copy">复制</button>';
      li.appendChild(bar);
    }
    log.appendChild(li);
    if (nearBottom) log.scrollTop = log.scrollHeight;
  }
  function showTyping() {
    var li = document.createElement('li');
    li.className = 'pp-typing';
    li.innerHTML = '<i></i><i></i><i></i>';
    log.appendChild(li);
    log.scrollTop = log.scrollHeight;
    return li;
  }

  /* ---------- 多对话管理 ---------- */
  function nextChatNumber() {
    var max = 0;
    sessions.forEach(function (s) {
      var m = String(s.name || '').match(/^群聊\s*(\d+)$/);
      if (m) max = Math.max(max, parseInt(m[1], 10) || 0);
    });
    return max + 1; // 取历史最大号+1，避免关闭中间对话后重名
  }
  function makeSession(name) {
    return {
      id: 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
      name: name || ('群聊 ' + nextChatNumber()),
      state: {},
      messages: []
    };
  }
  function loadSessions() {
    try {
      var arr = JSON.parse(localStorage.getItem(SESS_KEY) || '[]');
      if (Array.isArray(arr)) {
        var valid = arr.filter(function (s) { return s && s.id && s.messages; });
        if (valid.length > 1) {
          // 单对话迁移：把旧的多对话消息按时间合并到一个对话，避免历史丢失
          var merged = valid[0];
          var all = [];
          valid.forEach(function (s) { all = all.concat(s.messages || []); });
          merged.messages = all.slice(-400);
          sessions = [merged];
        } else sessions = valid.slice(0, MAX_TABS);
      }
    } catch (_) { sessions = []; }
    try { activeId = localStorage.getItem(ACTIVE_KEY) || ''; } catch (_) {}
    if (!sessions.length) {
      // 仅在首次（无任何会话记录）迁移旧单对话存档；关闭全部后重建不再回滚
      var fresh = localStorage.getItem(SESS_KEY) === null;
      var first = makeSession('群聊 1');
      if (fresh) {
        try {
          var old = JSON.parse(localStorage.getItem(KEY) || 'null');
          if (old && old.state) {
            first.state = old.state;
            first.messages = [{ role: 'sys', text: '已从旧体验记录迁移。' }];
          }
        } catch (_) {}
      }
      sessions.push(first);
    }
    if (!current()) activeId = sessions[0].id;
  }
  function renderTabs() {
    var box = document.getElementById('pp-tabs');
    if (!box) return;
    box.textContent = '';
    sessions.forEach(function (s) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pp-tab';
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', s.id === activeId ? 'true' : 'false');
      var name = document.createElement('span');
      name.className = 'pp-tab-name';
      name.textContent = s.name;
      btn.appendChild(name);
      var close = document.createElement('span');
      close.className = 'pp-tab-close';
      close.setAttribute('role', 'button');
      close.setAttribute('aria-label', '关闭对话 ' + s.name);
      close.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12"/><path d="M18 6 6 18"/></svg>';
      close.addEventListener('click', function (e) {
        e.stopPropagation();
        closeSession(s.id);
      });
      btn.appendChild(close);
      btn.addEventListener('click', function () { switchSession(s.id); });
      box.appendChild(btn);
    });
    var hint = document.getElementById('pp-hint');
    if (hint) hint.textContent = sessions.length + '/' + MAX_TABS + ' 个对话 · 指令请带「星甲」前缀';
  }
  // 长对话分页：默认只渲染最新 50 条，向上加载更早的
  var PAGE_SIZE = 50;
  var shownCount = 0;
  function renderMessages() {
    log.textContent = '';
    shownCount = 0;
    var s = current();
    var msgs = s && s.messages ? s.messages : [];
    if (!msgs.length) {
      push('sys', '输入「星甲菜单」开始体验，点回复里的蓝色按钮也能直接发指令。', true);
      shownCount = msgs.length;
      return;
    }
    shownCount = Math.min(PAGE_SIZE, msgs.length);
    msgs.slice(-shownCount).forEach(function (m) { push(m.role, m.text, true, m.kb); });
    if (msgs.length > shownCount) addLoadOlderBtn(msgs.length - shownCount);
    log.scrollTop = log.scrollHeight;
  }
  function addLoadOlderBtn(remaining) {
    var li = document.createElement('li');
    li.className = 'pp-load-older';
    li.innerHTML = '<button type="button" class="pp-load-older-btn">↑ 加载更早的消息（' + remaining + ' 条）</button>';
    var btn = li.querySelector('button');
    btn.addEventListener('click', function () {
      var s = current();
      var msgs = s && s.messages ? s.messages : [];
      var target = Math.min(shownCount + PAGE_SIZE, msgs.length);
      var older = msgs.slice(msgs.length - target, msgs.length - shownCount);
      var oldHeight = log.scrollHeight;
      var frag = document.createDocumentFragment();
      older.forEach(function (m) {
        // 构造与 push 一致的消息节点，插到顶部
        var li2 = document.createElement('li');
        li2.className = 'pp-msg pp-msg--' + (m.role === 'me' ? 'me' : m.role === 'bot' ? 'bot' : 'sys');
        var b = document.createElement('div');
        b.className = 'pp-bubble';
        if (m.role === 'bot') b.innerHTML = renderReply(m.text);
        else b.textContent = m.text;
        li2.appendChild(b);
        if (m.role === 'bot' && m.kb && m.kb.length) li2.appendChild(buildKbEl(m.kb));
        frag.appendChild(li2);
      });
      li.parentNode.insertBefore(frag, li);
      shownCount = target;
      var remaining2 = msgs.length - shownCount;
      if (remaining2 > 0) btn.textContent = '↑ 加载更早的消息（' + remaining2 + ' 条）';
      else if (li.parentNode) li.parentNode.removeChild(li);
      log.scrollTop += log.scrollHeight - oldHeight; // 保持视口位置
    });
    if (log.firstChild) log.insertBefore(li, log.firstChild);
  }
  function switchSession(id) {
    if (busy || id === activeId) return;
    activeId = id;
    persistActive();
    renderTabs();
    renderMessages();
    // 服务器存档跟随当前对话（消息记录只存本地，不上传）
    var s = current();
    if (s && s.state && Object.keys(s.state).length && readAutoSync()) {
      fetch('/api/play/save', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: safeStringify({ deviceId: deviceId, state: s.state })
      })
        .then(function (r) { return r.ok ? r.json() : r.json().then(function (e) { throw new Error(e.error || '存档失败'); }); })
        .then(function () { refreshUsage(); })
        .catch(function (e) { saveAnnounce('存档同步失败：' + (e.message || '请删除部分数据')); });
    }
  }
  function closeSession(id) {
    if (busy) return;
    var idx = -1;
    for (var i = 0; i < sessions.length; i++) if (sessions[i].id === id) idx = i;
    if (idx < 0) return;
    sessions.splice(idx, 1);
    if (!sessions.length) sessions.push(makeSession('群聊 1'));
    // 删除后归位：剩余对话重新编号为 群聊 1..N，避免 1,4,5... 的空洞
    sessions.forEach(function (s, i) { s.name = '群聊 ' + (i + 1); });
    if (activeId === id) activeId = sessions[Math.min(idx, sessions.length - 1)].id;
    persistSessions(); persistActive();
    renderTabs(); renderMessages();
  }
  function newSession() {
    if (busy) return;
    if (MAX_TABS === 1) {
      // 单对话模式：如需清空历史，请用数据控制台的删除功能
      saveAnnounce('当前为单对话模式，不再支持新建多个对话');
      return;
    }
    if (sessions.length >= MAX_TABS) {
      saveAnnounce('最多同时打开 ' + MAX_TABS + ' 个对话，请先关闭一个再新建');
      return;
    }
    var s = makeSession(); // 自动取不重复的群聊号
    sessions.push(s);
    activeId = s.id;
    persistSessions(); persistActive();
    renderTabs(); renderMessages();
    saveAnnounce('已新建「' + s.name + '」');
    input.focus();
  }

  /* ---------- 存档接口 ---------- */
  var expiryAt = 0; // 存档过期时间戳（最后互动 + 72h），由服务端下发
  function fmtRemain(ms) {
    if (ms <= 0) return '0秒';
    var s = Math.floor(ms / 1000);
    var d = Math.floor(s / 86400); s -= d * 86400;
    var h = Math.floor(s / 3600); s -= h * 3600;
    var m = Math.floor(s / 60); s -= m * 60;
    return (d > 0 ? d + '天' : '') + (d > 0 || h > 0 ? h + '时' : '') + m + '分' + s + '秒';
  }
  function paintExpire() {
    var el = document.getElementById('pp-usage-expire');
    if (!el) return;
    if (!expiryAt) { el.textContent = ''; return; }
    var left = expiryAt - Date.now();
    el.textContent = left > 0 ? ('存档于 ' + fmtRemain(left) + ' 后过期') : '存档已过期';
  }
  function refreshUsage() {
    if (!usageEl) return;
    // peek=1：只看用量/过期时间，不续期（避免 15s 自动刷新把 72h 存档永久续命）
    fetch('/api/play/save?deviceId=' + encodeURIComponent(deviceId) + '&peek=1&t=' + Date.now(),
      { credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) {
        if (!data || !data.ok) { usageEl.textContent = '服务器存档：0 B / 5 MB'; expiryAt = 0; return; }
        var total = Number(data.bytes) || 0;
        var dBytes = Number(data.dataBytes) || 0;
        var cBytes = Number(data.chatBytes) || 0;
        expiryAt = Number(data.expiresAt) || 0;
        var pct = Math.min(100, Math.round(total / LIMIT * 100));
        usageEl.innerHTML = '服务器存档：' + fmtBytes(total) + ' / 5 MB（' + pct + '%）' +
          '<span class="pp-usage-detail">数据 ' + fmtBytes(dBytes) + ' · 聊天 ' + fmtBytes(cBytes) + '</span>' +
          '<span class="pp-usage-detail" id="pp-usage-expire"></span>';
        paintExpire();
      })
      .catch(function () { usageEl.textContent = '服务器存档：读取失败'; });
  }
  // 每秒刷新过期倒计时（本地计算，不发请求）
  window.setInterval(paintExpire, 1000);

  deviceId = getDeviceId();
  codeEl.textContent = deviceId;
  loadSessions();
  renderTabs();
  renderMessages();
  paintSyncBtn(readAutoSync());
  refreshUsage();
  // 用量随聊天持续增长：定时 + 切回页面时刷新，避免显示陈旧数字
  window.setInterval(refreshUsage, 15000);
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) refreshUsage();
  });
  var newBtn = document.getElementById('pp-new');
  if (newBtn) newBtn.addEventListener('click', newSession);

  // 同设备码跨设备恢复：服务器存档写回本地
  fetch('/api/play/save?deviceId=' + encodeURIComponent(deviceId), { credentials: 'same-origin' })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (data) {
      if (data && data.ok && data.state) {
        writeState(data.state);
        // 聊天记录云端恢复（需开关开启）
        var chatStore = data.state[CHAT_STATE_KEY];
        if (readChatSync() && chatStore && Array.isArray(chatStore[deviceId]) && chatStore[deviceId].length) {
          sessions = chatStore[deviceId].slice(0, MAX_TABS);
          if (!current()) activeId = sessions[0].id;
          persistSessions(); renderTabs(); renderMessages();
        }
        if (localStorage.getItem(SYNC_KEY) === null && data.manualUpload) writeAutoSync(!!data.autoSync);
        paintSyncBtn(readAutoSync());
        if (!readAutoSync()) saveAnnounce('已从服务器恢复存档；自动上传已关闭');
      }
    })
    .catch(function () {});

  // 版本
  fetch('/api/play/info', { credentials: 'same-origin' })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (info) {
      if (info && info.version) setPlayVersion(info.version);
    })
    .catch(function () {});

  /* ---------- 发送 ---------- */
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var text = (input.value || '').trim();
    if (!text || busy) return;
    var state = readState();
    push('me', text);
    input.value = '';
    busy = true;
    sendBtn.disabled = true;
    sendBtn.textContent = '处理中';
    var typing = showTyping();
    announce('已发送：' + firstLine(text, 20));

    fetch('/api/play', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: safeStringify({ text: text, state: state, deviceId: deviceId, autoSync: readAutoSync() })
    })
      .then(function (resp) {
        if (resp.status === 503) {
          return resp.json().catch(function () { return null; }).then(function (err) {
            if (err && err.updating) { var x = new Error('updating'); x.updating = true; throw x; }
            throw new Error('bad');
          });
        }
        return resp.ok ? resp.json() : Promise.reject(new Error('bad'));
      })
      .then(function (data) {
        if (typing.parentNode) typing.parentNode.removeChild(typing);
        if (data && data.state) writeState(data.state);
        if (data && data.version) setPlayVersion(data.version);
        if (data && data.blocked) push('sys', data.reply || '体验受限');
        else push('bot', data && data.reply ? data.reply : '暂时没有返回内容。', false, data && data.keyboard);
        announce('已收到星甲回复：' + firstLine(data && data.reply ? data.reply : '', 30));
        refreshUsage();
      })
      .catch(function (err) {
        if (typing.parentNode) typing.parentNode.removeChild(typing);
        push('sys', err && err.updating ? '插件正在更新中，请稍后再试。' : '请求失败，请稍后再试。');
      })
      .then(function () {
        busy = false;
        sendBtn.disabled = false;
        sendBtn.textContent = '发送';
        input.focus();
      });
  });

  // 回复里的指令按钮：点击回填
  log.addEventListener('click', function (e) {
    var act = e.target && e.target.closest ? e.target.closest('.pp-msg-act') : null;
    if (act) {
      var kind = act.getAttribute('data-act');
      var bubble = act.closest('.pp-msg') && act.closest('.pp-msg').querySelector('.pp-bubble');
      var text = bubble ? bubble.textContent : '';
      if (kind === 'copy') {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(function () { announce('已复制消息'); })
            .catch(function () { announce('复制失败，请长按选择'); });
        } else announce('请使用长按选择复制');
      } else if (kind === 'reply') {
        // QQ 的「回复」：把该条消息要点引用到输入框，方便接着发指令
        var first = (text.split(/\r?\n/).find(function (l) { return l.trim(); }) || '').trim().slice(0, 20);
        input.value = first ? '回复「' + first + '」：' : '';
        input.focus();
        announce('已引用这条消息');
      }
      return;
    }
    var kbBtn = e.target && e.target.closest ? e.target.closest('.pp-kb-btn') : null;
    if (kbBtn) {
      if (busy) return;
      var kt = Number(kbBtn.getAttribute('data-kb-t') || 2);
      var kd = kbBtn.getAttribute('data-kb-d') || '';
      var ki = kbBtn.getAttribute('data-kb-i') || '';
      if (kt === 2) {
        input.value = kd;
        input.focus();
        announce('已填入指令：' + firstLine(kd, 20));
      } else {
        sendAction(kd, ki);
      }
      return;
    }
    var btn = e.target && e.target.closest ? e.target.closest('.pp-cmd') : null;
    if (!btn || busy) return;
    input.value = btn.getAttribute('data-cmd') || '';
    input.focus();
    announce('已填入指令：' + firstLine(input.value, 20));
  });

  // QQ 回调按钮（type=1）：走 INTERACTION_CREATE 模拟，结果作为新消息
  function sendAction(data, id) {
    if (busy) return;
    busy = true; sendBtn.disabled = true; sendBtn.textContent = '处理中';
    var state = readState();
    var typing = showTyping();
    fetch('/api/play/action', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: safeStringify({ data: data, id: id, state: state, deviceId: deviceId, autoSync: readAutoSync() })
    })
      .then(function (r) { return r.ok ? r.json() : Promise.reject(new Error('bad')); })
      .then(function (d) {
        if (typing.parentNode) typing.parentNode.removeChild(typing);
        if (d && d.state) writeState(d.state);
        if (d && d.version) setPlayVersion(d.version);
        push('bot', d && d.reply ? d.reply : '没有返回内容。', false, d && d.keyboard);
        refreshUsage();
      })
      .catch(function () {
        if (typing.parentNode) typing.parentNode.removeChild(typing);
        push('sys', '按钮操作失败，请稍后再试。');
      })
      .then(function () {
        busy = false; sendBtn.disabled = false; sendBtn.textContent = '发送';
      });
  }

  /* ---------- 存档按钮 ---------- */
  document.getElementById('pp-download').addEventListener('click', function () {
    // 玩法存档：只导出玩法数据 + 对话结构，聊天记录走独立的「导出聊天记录」
    var st = Object.assign({}, readState());
    delete st['xjyl/聊天记录.json'];
    var lightSessions = sessions.map(function (s) { return { id: s.id, name: s.name }; });
    fetch('/api/play/export', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: safeStringify({ v: 1, deviceId: deviceId, sessions: lightSessions, state: st })
    })
      .then(function (r) { return r.ok ? r.json() : Promise.reject(new Error('fail')); })
      .then(function (envelope) {
        var blob = new Blob([JSON.stringify(envelope)], { type: 'application/json' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = 'xjyl-save-' + deviceId + '.json';
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        URL.revokeObjectURL(url);
        saveAnnounce('加密存档已下载，可在其他设备导入');
      })
      .catch(function () { saveAnnounce('导出失败，请稍后再试'); });
  });

  document.getElementById('pp-upload').addEventListener('click', function () { fileEl.click(); });
  fileEl.addEventListener('change', function () {
    var file = fileEl.files && fileEl.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var envelope;
      try { envelope = JSON.parse(String(reader.result || '')); }
      catch (_) { saveAnnounce('导入失败：文件不是有效的 JSON'); fileEl.value = ''; return; }
      // 交给服务端解密 + 结构校验，前端不接触密钥
      fetch('/api/play/import', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(envelope)
      })
        .then(function (r) { return r.ok ? r.json() : r.json().then(function (e) { throw new Error(e.error || '导入失败'); }); })
        .then(function (data) {
          if (data.sessions && data.sessions.length) {
            sessions = data.sessions.slice(0, MAX_TABS);
            activeId = sessions[0].id;
            persistSessions(); persistActive();
            renderTabs(); renderMessages();
          }
          if (data.state) writeState(data.state);
          writeAutoSync(false);
          paintSyncBtn(false);
          fetch('/api/play/save/sync', {
            method: 'POST', credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ deviceId: deviceId, enabled: false })
          }).catch(function () {});
          saveAnnounce('加密存档已导入，' + sessions.length + ' 个对话已恢复；自动上传已关闭');
          refreshUsage();
        })
        .catch(function (e) { saveAnnounce('导入失败：' + (e.message || '文件校验未通过')); })
        .then(function () { fileEl.value = ''; });
    };
    reader.onerror = function () { saveAnnounce('上传失败：文件读取失败'); fileEl.value = ''; };
    reader.readAsText(file);
  });

  if (syncBtn) {
    syncBtn.addEventListener('click', function () {
      var on = syncBtn.getAttribute('aria-pressed') !== 'true';
      writeAutoSync(on);
      paintSyncBtn(on);
      saveAnnounce(on ? '同步已开启，聊天进度将写回服务器' : '同步已关闭');
      fetch('/api/play/save/sync', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId: deviceId, enabled: on })
      }).catch(function () {});
    });
  }

  /* ---------- 聊天记录：云端开关 + 加密导入导出 ---------- */
  (function initChatCloud() {
    var syncBtn = document.getElementById('pp-chat-sync');
    var exportBtn = document.getElementById('pp-chat-export');
    var importBtn = document.getElementById('pp-chat-import');
    var chatFile = document.getElementById('pp-chat-file');
    if (!syncBtn) return;
    function paint() {
      var on = readChatSync();
      syncBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
      syncBtn.textContent = '聊天云存：' + (on ? '开' : '关');
    }
    paint();
    syncBtn.addEventListener('click', function () {
      var on = !readChatSync();
      writeChatSync(on); paint();
      if (on) syncChatToCloud();
      saveAnnounce('聊天记录云端保存已' + (on ? '开启（占用额外空间）' : '关闭'));
    });
    exportBtn.addEventListener('click', function () {
      fetch('/api/play/export', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: safeStringify({ v: 2, type: 'chat', deviceId: deviceId, sessions: sessions, state: {} })
      })
        .then(function (r) { return r.ok ? r.json() : Promise.reject(new Error('fail')); })
        .then(function (env) {
          var a = document.createElement('a');
          a.href = URL.createObjectURL(new Blob([JSON.stringify(env)], { type: 'application/json' }));
          a.download = 'xjyl-chat-' + deviceId + '.json';
          document.body.appendChild(a); a.click(); document.body.removeChild(a);
          saveAnnounce('加密聊天记录已导出（' + sessions.length + ' 个对话）');
        })
        .catch(function () { saveAnnounce('导出聊天记录失败'); });
    });
    importBtn.addEventListener('click', function () { chatFile.click(); });
    chatFile.addEventListener('change', function () {
      var f = chatFile.files && chatFile.files[0];
      if (!f) return;
      var reader = new FileReader();
      reader.onload = function () {
        var env;
        try { env = JSON.parse(String(reader.result || '')); }
        catch (_) { saveAnnounce('导入失败：不是有效 JSON'); chatFile.value = ''; return; }
        fetch('/api/play/import', {
          method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(env)
        })
          .then(function (r) { return r.ok ? r.json() : r.json().then(function (e) { throw new Error(e.error || '导入失败'); }); })
          .then(function (data) {
            if (data.sessions && data.sessions.length) {
              sessions = data.sessions.slice(0, MAX_TABS);
              activeId = sessions[0].id;
              persistSessions(); persistActive(); renderTabs(); renderMessages();
              syncChatToCloud();
            }
            saveAnnounce('加密聊天记录已导入（' + sessions.length + ' 个对话）');
          })
          .catch(function (e) { saveAnnounce('导入失败：' + (e.message || '校验未通过')); })
          .then(function () { chatFile.value = ''; });
      };
      reader.readAsText(f);
    });
  })();

  document.getElementById('pp-delete').addEventListener('click', function () {
    var scope = window.prompt('输入要删除的范围：all（全部）/ coins（金币）/ bag（背包）/ stocks（股票）/ chat（聊天记录）', 'all');
    if (!scope) return;
    if (!/^(all|coins|bag|stocks|chat)$/.test(scope)) { saveAnnounce('范围无效'); return; }
    if (!window.confirm('确认删除服务器存档中的「' + scope + '」？')) return;
    fetch('/api/play/save?deviceId=' + encodeURIComponent(deviceId) + '&scope=' + scope, { method: 'DELETE', credentials: 'same-origin' })
      .then(function (r) { return r.ok ? r.json() : r.json().then(function (e) { throw new Error(e.error || '删除失败'); }); })
      .then(function (data) { saveAnnounce('已删除：' + scope + '（' + (data.removed ? data.removed.length : 'all') + ' 项）'); refreshUsage(); })
      .catch(function (e) { saveAnnounce('删除失败：' + (e.message || '未知错误')); });
  });

  /* ---------- QQ 风格：全屏折叠 + 快捷命令（≤50，云端按设备码保存） ---------- */
  (function initQQExtras() {
    var QUICK_KEY = 'xjyl_pp_quick_v1';
    var QUICK_MAX = 50;
    var page = document.body;
    var quickBox = document.getElementById('qq-quick');
    var quickList = document.getElementById('qq-quick-list');
    var input = document.getElementById('pp-input');
    if (!page || !quickBox || !quickList || !input) return;

    // 全屏切换
    var fullBtn = document.getElementById('qq-full');
    if (fullBtn) fullBtn.addEventListener('click', function () {
      var on = page.classList.toggle('pp-fullscreen');
      fullBtn.setAttribute('aria-label', on ? '退出全屏' : '切换全屏体验');
      fullBtn.title = on ? '退出全屏' : '全屏体验';
      fullBtn.querySelector('span').textContent = on ? '退出' : '全屏';
    });

    // 快捷命令：本地 + 云端（与玩法数据同存 state.json 的 xjyl/快捷命令.json 键）
    var QUICK_STATE_KEY = 'xjyl/快捷命令.json';
    var quicks = [];
    try {
      var raw = JSON.parse(localStorage.getItem(QUICK_KEY) || '[]');
      if (Array.isArray(raw)) quicks = raw.filter(function (x) { return typeof x === 'string'; }).slice(0, QUICK_MAX);
    } catch (_) {}

    var addBtn = document.getElementById('qq-quick-add');
    var closeBtn = document.getElementById('qq-quick-close');
    var qmsg = document.getElementById('qq-quick-msg');
    var qmsgTimer = 0;

    function persistLocal() { try { localStorage.setItem(QUICK_KEY, JSON.stringify(quicks)); } catch (_) {} }
    // 只提交快捷命令列表：服务端合并写入同一份 state.json，不覆盖玩法数据、不改上传/同步标记
    function persistCloud() {
      var st = readState();
      st[QUICK_STATE_KEY] = { [deviceId]: quicks.slice() };
      writeState(st);
      fetch('/api/play/save/quick', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: safeStringify({ deviceId: deviceId, quicks: quicks.slice() })
      }).then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) { if (d && d.ok) refreshUsage(); })
        .catch(function () {});
    }
    function quickMsg(text, state) {
      saveAnnounce(text);
      if (!qmsg) return;
      window.clearTimeout(qmsgTimer);
      qmsg.textContent = text || '';
      if (text) {
        qmsg.setAttribute('data-state', state || 'info');
        qmsgTimer = window.setTimeout(function () {
          qmsg.textContent = '';
          qmsg.removeAttribute('data-state');
        }, 4000);
      } else qmsg.removeAttribute('data-state');
    }
    function syncQuickAdd() {
      if (!addBtn) return;
      var full = quicks.length >= QUICK_MAX;
      addBtn.disabled = full;
      addBtn.title = full ? '快捷命令已达上限（' + QUICK_MAX + ' 个）' : '把输入框里的指令存为快捷命令';
    }
    function renderQuick() {
      quickList.textContent = '';
      quicks.forEach(function (cmd, i) {
        var item = document.createElement('span');
        item.className = 'qq-quick-item';
        var chip = document.createElement('button');
        chip.type = 'button'; chip.className = 'qq-quick-chip'; chip.textContent = cmd;
        chip.title = '点击填入输入框：' + cmd;
        chip.setAttribute('aria-label', '填入快捷命令：' + cmd);
        chip.addEventListener('click', function () {
          input.value = cmd; input.focus();
          quickMsg('已填入快捷命令：' + cmd, 'ok');
        });
        var del = document.createElement('button');
        del.type = 'button'; del.className = 'qq-quick-del'; del.textContent = '✕';
        del.title = '删除快捷命令';
        del.setAttribute('aria-label', '删除快捷命令：' + cmd);
        del.addEventListener('click', function (e) {
          e.stopPropagation();
          quicks.splice(i, 1); persistLocal(); persistCloud(); renderQuick();
          quickMsg('已删除快捷命令：' + cmd, 'ok');
        });
        item.appendChild(chip);
        item.appendChild(del);
        quickList.appendChild(item);
      });
      var tip = document.getElementById('qq-quick-tip');
      if (tip) tip.textContent = quicks.length + '/' + QUICK_MAX + ' 个 · 点击即填入输入框 · 支持云端保存（按设备码）';
      syncQuickAdd();
    }
    function addQuick() {
      var v = String(input.value || '').trim();
      if (!v) { quickMsg('请先在输入框输入命令', 'bad'); input.focus(); return; }
      if (quicks.indexOf(v) > -1) { quickMsg('该命令已存在：' + v, 'warn'); return; }
      if (quicks.length >= QUICK_MAX) { quickMsg('快捷命令最多 ' + QUICK_MAX + ' 个', 'warn'); return; }
      quicks.push(v); persistLocal(); persistCloud(); renderQuick();
      quickMsg('已添加快捷命令：' + v, 'ok');
      input.focus();
    }

    var toggleBtn = document.getElementById('qq-quick-toggle');
    if (toggleBtn) toggleBtn.addEventListener('click', function () {
      if (quickBox.hasAttribute('hidden')) { quickBox.removeAttribute('hidden'); renderQuick(); }
      else quickBox.setAttribute('hidden', '');
    });
    if (addBtn) addBtn.addEventListener('click', addQuick);
    if (closeBtn) closeBtn.addEventListener('click', function () { quickBox.setAttribute('hidden', ''); if (toggleBtn) toggleBtn.focus(); });

    // 云端恢复：合并本地与云端（去重、限 50）
    fetch('/api/play/save?deviceId=' + encodeURIComponent(deviceId) + '&peek=1&t=' + Date.now(),
      { credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) {
        var cloud = data && data.ok && data.state && data.state[QUICK_STATE_KEY];
        if (!cloud || typeof cloud !== 'object') return;
        var list = cloud[deviceId];
        if (!Array.isArray(list)) return;
        list.forEach(function (c) { if (typeof c === 'string' && quicks.indexOf(c) === -1 && quicks.length < QUICK_MAX) quicks.push(c); });
        persistLocal(); renderQuick();
      }).catch(function () {});
    renderQuick();
  })();
})();
