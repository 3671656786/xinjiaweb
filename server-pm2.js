// server-pm2.js —— PM2 专用启动入口（跨平台）
// PM2 fork 模式下 require.main 判断会失效，这里直接拉起 server.js。
'use strict';
require('./server.js');
