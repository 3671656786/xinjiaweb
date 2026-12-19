/* 管理面板前端：登录 / 统计 / 文件大小 / 更新 / 插件版本 */
(function () {
  'use strict';
  var login = document.getElementById('pl-login');
  var shell = document.getElementById('pl-shell');
  var output = document.getElementById('pl-output');
  var timer = null;

  function fmt(n) {
    if (n == null) return '—';
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    if (n < 1024 * 1024 * 1024) return (n / 1024 / 1024).toFixed(2) + ' MB';
    return (n / 1024 / 1024 / 1024).toFixed(2) + ' GB';
  }
  function api(url, opts) {
    return fetch(url, Object.assign({ credentials: 'same-origin' }, opts || {}))
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok || j.success === false) throw new Error(j.message || ('HTTP ' + r.status));
        return j;
      }); });
  }
  function jsonPost(url, body) {
    return api(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  }
  function showShell() { login.hidden = true; shell.hidden = false; loadAll(); }
  function loadAll() { loadStats(); loadSizes(); loadDeviceSaves(); loadUpdateStatus(); }

  function loadDeviceSaves() {
    api('/api/admin/save-by-device').then(function (j) {
      var ul = document.getElementById('pl-device-list');
      ul.textContent = '';
      (j.list || []).forEach(function (x) {
        var li = document.createElement('li');
        var s = document.createElement('span'); s.textContent = x.deviceId;
        var b = document.createElement('b'); b.textContent = fmt(x.bytes) + ' / ' + x.files + ' 文件';
        li.appendChild(s); li.appendChild(b); ul.appendChild(li);
      });
      if (!(j.list || []).length) ul.innerHTML = '<li><span>暂无云端存档</span></li>';
    }).catch(function () {});
  }

  document.getElementById('pl-login-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var msg = document.getElementById('pl-login-msg');
    msg.textContent = '';
    jsonPost('/api/admin/login', { password: document.getElementById('pl-pwd').value })
      .then(function () { showShell(); })
      .catch(function (err) { msg.textContent = err.message || '登录失败'; });
  });
  document.getElementById('pl-logout').addEventListener('click', function () {
    jsonPost('/api/admin/logout').then(function () { shell.hidden = true; login.hidden = false; });
  });

  function loadStats() {
    api('/api/admin/stats').then(function (j) {
      document.getElementById('pl-visits').textContent = j.visits || 0;
      document.getElementById('pl-uniq').textContent = j.uniqueIps || 0;
      // 今日访问取自 range 统计（本地 00:00 边界），不再用旧的 days 字段
      document.getElementById('pl-today').textContent = (j.ranges && j.ranges.today) || 0;
      var ul = document.getElementById('pl-ip-list');
      ul.textContent = '';
      (j.topIps || []).forEach(function (x) {
        var li = document.createElement('li');
        var s = document.createElement('span'); s.textContent = x.ip;
        var b = document.createElement('b'); b.textContent = x.count + ' 次';
        li.appendChild(s); li.appendChild(b); ul.appendChild(li);
      });
      if (!(j.topIps || []).length) ul.innerHTML = '<li><span>暂无访问记录</span></li>';
    }).catch(function () {});
    api('/api/latest').then(function (j) {
      document.getElementById('pl-ver').textContent = j.version || '—';
    }).catch(function () {});
  }

  function loadSizes() {
    api('/api/admin/sizes').then(function (j) {
      var s = j.sizes || {};
      document.getElementById('pl-total-size').textContent = fmt(s.totalBytes);
      document.getElementById('pl-total-files').textContent = (s.totalFiles || 0) + ' 个文件';
      var ul = document.getElementById('pl-size-list');
      ul.textContent = '';
      Object.keys(s.items || {}).forEach(function (k) {
        var it = s.items[k];
        var li = document.createElement('li');
        var span = document.createElement('span'); span.textContent = k;
        var b = document.createElement('b'); b.textContent = fmt(it.bytes) + ' / ' + it.files + ' 文件';
        li.appendChild(span); li.appendChild(b); ul.appendChild(li);
      });
    }).catch(function () {});
  }
  document.getElementById('pl-size-refresh').addEventListener('click', loadSizes);
  document.getElementById('pl-device-refresh').addEventListener('click', loadDeviceSaves);

  var jobScope = ''; // 'plugin' = 插件更新；'' = 网站更新
  function pollJob() {
    api('/api/admin/update/status' + (jobScope ? '?scope=' + jobScope : '')).then(function (j) {
      var job = j.job;
      if (!job) { clearInterval(timer); timer = null; return; }
      output.textContent = (job.action || '') + (job.running ? '（进行中）' : '（完成，退出码 ' + job.exitCode + '）') + '\n\n' + (job.output || '');
      if (!job.running && timer) { clearInterval(timer); timer = null; loadUpdateStatus(); }
    }).catch(function () {});
  }
  function startPoll() { if (!timer) { timer = setInterval(pollJob, 1000); } }
  function loadUpdateStatus() {
    api('/api/admin/update/status').then(function (j) {
      if (j.config && j.config.source) document.getElementById('pl-source').value = j.config.source;
      if (j.job && j.job.running) { startPoll(); pollJob(); }
    }).catch(function () {});
  }

  function runAction(url, body) {
    jobScope = ''; // 网站更新
    output.textContent = '执行中…';
    jsonPost(url, body).then(function () { startPoll(); pollJob(); })
      .catch(function (e) { output.textContent = '失败：' + e.message; });
  }
  document.getElementById('pl-check').addEventListener('click', function () {
    jobScope = ''; // 网站更新
    output.textContent = '检查中…';
    api('/api/admin/update/check').then(function () { startPoll(); pollJob(); })
      .catch(function (e) { output.textContent = '失败：' + e.message; });
  });
  document.getElementById('pl-pull').addEventListener('click', function () { runAction('/api/admin/update/pull', { restart: false }); });
  document.getElementById('pl-fill').addEventListener('click', function () { runAction('/api/admin/update/fill'); });
  document.getElementById('pl-rollback').addEventListener('click', function () {
    if (!window.confirm('确认回滚到上次更新前的代码？')) return;
    runAction('/api/admin/update/rollback');
  });
  document.getElementById('pl-source').addEventListener('change', function (e) {
    jsonPost('/api/admin/update/source', { source: e.target.value })
      .then(function () { output.textContent = '更新源已切换为 ' + e.target.value; })
      .catch(function (err) { output.textContent = '切换失败：' + err.message; });
  });

  function loadPlugin() {
    var box = document.getElementById('pl-plugin');
    box.innerHTML = '<p class="pl-hint">拉取中…</p>';
    api('/api/admin/plugin-version').then(function (j) {
      var v = document.createElement('h3'); v.textContent = '最新版本 ' + (j.version || '—');
      var a = document.createElement('a'); a.href = j.htmlUrl || '#'; a.target = '_blank'; a.rel = 'noopener noreferrer';
      a.textContent = j.name || '查看 Release';
      var pre = document.createElement('pre'); pre.className = 'pl-output'; pre.textContent = j.notes || '（无公告内容）';
      box.textContent = ''; box.appendChild(v); box.appendChild(a); box.appendChild(pre);
    }).catch(function (e) { box.innerHTML = '<p class="pl-hint">拉取失败：' + e.message + '</p>'; });
  }
  document.getElementById('pl-restart').addEventListener('click', function () {
    if (!window.confirm('确定重启服务？\n\n· 约 5 秒内无法访问\n· 管理员登录态会保留（会话持久化）\n· 正在进行的上传/下载会中断')) return;
    var btn = this;
    btn.disabled = true; btn.textContent = '重启中…';
    jsonPost('/api/admin/restart').then(function (j) {
      output.textContent = j.message || '服务正在重启…';
      // 轮询等待恢复
      var tries = 0;
      var t = setInterval(function () {
        tries++;
        api('/api/admin/me').then(function () {
          clearInterval(t); btn.disabled = false; btn.textContent = '重启服务';
          output.textContent = '服务已恢复'; loadAll();
        }).catch(function () {
          if (tries > 30) { clearInterval(t); btn.disabled = false; btn.textContent = '重启服务'; output.textContent = '重启超时，请手动检查服务状态'; }
        });
      }, 2000);
    }).catch(function (e) { btn.disabled = false; btn.textContent = '重启服务'; output.textContent = '重启失败：' + e.message; });
  });
  document.getElementById('pl-plugin-refresh').addEventListener('click', loadPlugin);
  document.getElementById('pl-plugin-check').addEventListener('click', function () {
    output.textContent = '检查插件更新中…';
    jobScope = 'plugin';
    jsonPost('/api/admin/plugin-update/check').then(function () { startPoll(); pollJob(); })
      .catch(function (e) { output.textContent = '失败：' + e.message; });
  });
  document.getElementById('pl-plugin-pull').addEventListener('click', function () {
    if (!window.confirm('确认更新在线体验插件到最新版本（含 rc 预览版）？体验存档会保留。')) return;
    output.textContent = '更新体验插件中…';
    jobScope = 'plugin';
    jsonPost('/api/admin/plugin-update/pull').then(function () { startPoll(); pollJob(); })
      .catch(function (e) { output.textContent = '失败：' + e.message; });
  });

  // 已登录则直接进面板
  api('/api/admin/me').then(function (j) { if (j.isAdmin) showShell(); }).catch(function () {});
})();
