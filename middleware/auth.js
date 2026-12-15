// middleware/auth.js
// 管理面板鉴权：基于 session 的 isAdmin 标记
'use strict';

function isAdmin(req, res, next) {
  if (req.session && req.session.isAdmin) return next();
  res.status(401).json({ success: false, message: '需要管理员登录' });
}

module.exports = { isAdmin };
