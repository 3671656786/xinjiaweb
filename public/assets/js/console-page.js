/* 星甲娱乐 · 个人数据控制台
   按设备码隔离，与体验页/自动上传共用同一 key 和后端接口，不碰其他用户数据。 */
(function () {
  'use strict';
  var DEV_KEY = 'xjyl_device_id_v1';
  var STATUS_KEY = 'xjyl_play_state_v1';
  var SYNC_KEY = 'xjyl_auto_sync_v1';
  var LIMIT = 5 * 1024 * 1024;
  var deviceId = '';
  var playerKey = '6E0B188704AC0611617425B687DB9034'; // 兜底：与沙箱体验者 openid 一致
  var devEl = document.getElementById('cc-device');
  var statusEl = document.getElementById('cc-status');
  var usageEl = document.getElementById('cc-usage');
  var fileEl = document.getElementById('cc-file');
  var syncBtn = document.getElementById('cc-sync');
  if (!devEl) return;

  function notice(msg, state) {
    statusEl.textContent = msg;
    statusEl.setAttribute('data-state', state || 'info');
  }
  function getDeviceId() {
    try {
      var id = localStorage.getItem(DEV_KEY);
      if (id && /^[A-Za-z0-9_-]{8,64}$/.test(id)) return id;
      id = 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 14);
      localStorage.setItem(DEV_KEY, id);
      return id;
    } catch (_) { return 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 14); }
  }
  function readAutoSync() {
    try {
      var raw = localStorage.getItem(SYNC_KEY);
      if (raw === null) return true;
      var v = JSON.parse(raw);
      return typeof v === 'boolean' ? v : true;
    } catch (_) { return true; }
  }
  function writeAutoSync(on) { try { localStorage.setItem(SYNC_KEY, JSON.stringify(!!on)); } catch (_) {} }
  function localState() {
    try {
      var o = JSON.parse(localStorage.getItem(STATUS_KEY) || 'null');
      return o && o.state && typeof o.state === 'object' ? o.state : {};
    } catch (_) { return {}; }
  }
  function writeLocal(state) {
    try { localStorage.setItem(STATUS_KEY, JSON.stringify({ savedAt: Date.now(), state: state })); } catch (_) {}
  }
  function fmt(n) {
    if (n < 1024) return n + ' B';
    if (n < LIMIT) return (n / 1024).toFixed(1) + ' KB';
    return (n / LIMIT).toFixed(2) + ' MB';
  }
  function paintSync(on) {
    syncBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    syncBtn.textContent = '自动上传：' + (on ? '开' : '关');
  }
  // 数值在 state 里的路径（严格对应插件 core/util.mjs 的「数据路径表」）
  // 对应插件 admin.mjs 字段表（16 个主字段，路径取 core/util.mjs 的 P 表）
  var FIELDS = {
    gold: ['tc/游戏数据/星舰数据/金币.json'],
    feather: ['tc/游戏数据/星舰数据/星羽.json'],
    core: ['tc/游戏数据/星舰数据/星核.json'],
    deposit: ['tc/游戏数据/星舰数据/存款-星羽.json'],
    contribute: ['tc/游戏数据/星舰数据/联盟贡献.json'],
    hp: ['tc/游戏数据/星舰数据/血量.json'],
    hpMax: ['tc/游戏数据/星舰数据/血量上限.json'],
    atk: ['tc/游戏数据/星舰数据/攻击力.json'],
    def: ['tc/游戏数据/星舰数据/防御力.json'],
    crit: ['tc/游戏数据/星舰数据/暴击率.json'],
    critDmg: ['tc/游戏数据/星舰数据/暴击伤害.json'],
    dodge: ['tc/游戏数据/星舰数据/闪避.json'],
    trueDmg: ['tc/游戏数据/星舰数据/真伤概率.json'],
    level: ['tc/游戏数据/星舰数据/等级.json'],
    exp: ['tc/游戏数据/星舰数据/经验.json'],
    rebirth: ['tc/游戏数据/星舰数据/转生次数.json']
  };
  function readNumber(state, key) {
    var paths = FIELDS[key];
    for (var i = 0; i < paths.length; i++) {
      var o = state[paths[i]];
      if (!o || typeof o !== 'object') continue;
      var u = Object.keys(o)[0];
      if (u && typeof o[u] === 'number') return o[u];
    }
    return 0;
  }
  function fillForm(state) {
    Object.keys(FIELDS).forEach(function (k) {
      var el = document.getElementById('cc-' + k);
      if (el) el.value = readNumber(state, k);
    });
  }
  function applyForm(state) {
    // 与在线体验使用同一玩家 key（体验者 openid），否则体验页读不到控制台写入的数值
    var u = playerKey;
    Object.keys(FIELDS).forEach(function (k) {
      var el = document.getElementById('cc-' + k);
      if (!el) return;
      var path = FIELDS[k][0];
      var o = state[path] && typeof state[path] === 'object' ? state[path] : {};
      o[u] = Math.max(0, Number(el.value) || 0);
      state[path] = o;
    });
    // 标记已开号，避免体验页首次发指令触发「自动开号」用默认值覆盖控制台写入的数值
    state['tc/游戏数据/是否开号.json'] = Object.assign(
      {}, state['tc/游戏数据/是否开号.json'], { [u]: '已' });
    return state;
  }
  function loadCloud() {
    return fetch('/api/play/save?deviceId=' + encodeURIComponent(deviceId) + '&peek=1&t=' + Date.now(),
      { credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; });
  }
  function refreshUsage() {
    loadCloud().then(function (data) {
      if (data && data.ok) {
        var total = Number(data.bytes) || 0;
        var dBytes = Number(data.dataBytes) || 0;
        var cBytes = Number(data.chatBytes) || 0;
        usageEl.innerHTML = '已用 ' + fmt(total) + ' / 5 MB' +
          '<span class="pp-usage-detail">总 ' + fmt(total) + ' · 数据 ' + fmt(dBytes) + ' · 聊天 ' + fmt(cBytes) + '</span>';
        fillForm(data.state);
      } else usageEl.textContent = '无云端存档';
    }).catch(function () { usageEl.textContent = '读取失败'; });
  }

  deviceId = getDeviceId();
  fetch('/api/play/info', { credentials: 'same-origin' })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (info) { if (info && info.playerKey) playerKey = info.playerKey; })
    .catch(function () {});
  devEl.textContent = deviceId;
  paintSync(readAutoSync());
  fillForm(localState());
  refreshUsage();

  // 用量与云端存档会随独立体验页聊天持续增长：定时 + 切回页面时自动刷新，避免显示陈旧数字
  window.setInterval(refreshUsage, 15000);
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) refreshUsage();
  });

  // 自动上传开关：与体验页共用本地持久状态
  syncBtn.addEventListener('click', function () {
    var on = !readAutoSync();
    writeAutoSync(on); paintSync(on);
    fetch('/api/play/save/sync', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId: deviceId, enabled: on })
    }).catch(function () {});
    notice('自动上传已' + (on ? '开启' : '关闭') + '（仅影响当前设备码）', 'ok');
  });

  document.getElementById('cc-refresh').addEventListener('click', function () {
    refreshUsage();
    notice('已刷新当前设备码的数据', 'ok');
  });

  // 保存：只写当前设备码
  // 聊天云存开关（与独立体验页共用 localStorage key）
  (function initChatSync() {
    var btn = document.getElementById('cc-chat-sync');
    if (!btn) return;
    var KEY = 'xjyl_chat_sync_v1';
    function read() { try { return JSON.parse(localStorage.getItem(KEY) || 'false') === true; } catch (_) { return false; } }
    function paint(on) { btn.setAttribute('aria-pressed', on ? 'true' : 'false'); btn.textContent = '聊天云存：' + (on ? '开' : '关'); }
    paint(read());
    btn.addEventListener('click', function () {
      var on = !read();
      try { localStorage.setItem(KEY, JSON.stringify(on)); } catch (_) {}
      paint(on);
      notice('聊天记录云端保存已' + (on ? '开启（占用额外空间）' : '关闭'), 'ok');
    });
  })();

  document.getElementById('cc-save').addEventListener('click', function () {
    var state = applyForm(localState());
    fetch('/api/play/save', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId: deviceId, state: state })
    })
      .then(function (r) { return r.ok ? r.json() : r.json().then(function (e) { throw new Error(e.error || '保存失败'); }); })
      .then(function () { writeLocal(state); refreshUsage(); notice('已保存到当前设备码的云端与本地', 'ok'); })
      .catch(function (e) { notice('保存失败：' + (e.message || '请稍后重试'), 'bad'); });
  });

  document.getElementById('cc-download').addEventListener('click', function () {
    fetch('/api/play/export', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ v: 1, deviceId: deviceId, sessions: [], state: localState() })
    })
      .then(function (r) { return r.ok ? r.json() : Promise.reject(new Error('fail')); })
      .then(function (env) {
        var a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([JSON.stringify(env)], { type: 'application/json' }));
        a.download = 'xjyl-save-' + deviceId + '.json';
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        notice('加密存档已下载', 'ok');
      })
      .catch(function () { notice('导出失败', 'bad'); });
  });

  document.getElementById('cc-import').addEventListener('click', function () { fileEl.click(); });
  fileEl.addEventListener('change', function () {
    var f = fileEl.files && fileEl.files[0];
    if (!f) return;
    var reader = new FileReader();
    reader.onload = function () {
      var env;
      try { env = JSON.parse(String(reader.result || '')); }
      catch (_) { notice('导入失败：不是有效 JSON', 'bad'); fileEl.value = ''; return; }
      fetch('/api/play/import', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(env)
      })
        .then(function (r) { return r.ok ? r.json() : r.json().then(function (e) { throw new Error(e.error || '导入失败'); }); })
        .then(function (data) {
          var state = data.state || {};
          writeLocal(state);
          return fetch('/api/play/save', {
            method: 'POST', credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ deviceId: deviceId, state: state })
          });
        })
        .then(function () { refreshUsage(); notice('加密存档已导入到当前设备码', 'ok'); })
        .catch(function (e) { notice('导入失败：' + (e.message || '校验未通过'), 'bad'); })
        .then(function () { fileEl.value = ''; });
    };
    reader.readAsText(f);
  });

  // 删除：按当前设备码
  function del(scope, label) {
    if (!window.confirm('确认删除当前设备码的「' + label + '」？')) return;
    fetch('/api/play/save?deviceId=' + encodeURIComponent(deviceId) + '&scope=' + scope, { method: 'DELETE', credentials: 'same-origin' })
      .then(function (r) { return r.ok ? r.json() : r.json().then(function (e) { throw new Error(e.error || '删除失败'); }); })
      .then(function () { refreshUsage(); notice('已删除：' + label, 'ok'); })
      .catch(function (e) { notice('删除失败：' + e.message, 'bad'); });
  }
  document.getElementById('cc-del-coins').addEventListener('click', function () { del('coins', '金币'); });
  document.getElementById('cc-del-bag').addEventListener('click', function () { del('bag', '背包'); });
  document.getElementById('cc-del-stocks').addEventListener('click', function () { del('stocks', '股票'); });
  document.getElementById('cc-del-all').addEventListener('click', function () { del('all', '全部数据'); });
})();
