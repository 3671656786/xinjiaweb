/**
 * 星甲娱乐官网 · 存档导出文件的服务端固定加密方案
 * -------------------------------------------------------------
 * 目标：
 *  · 下载到本地的 JSON 用 AES-256-GCM 加密，密钥只在服务端
 *  · 用户改文件后导入 → GCM 认证失败 → 服务端拒绝，无法注入
 *  · 同一文件跨设备下载/导入都能由服务端解出（固定密钥，与设备无关）
 *
 * 密钥来源优先级：环境变量 XJYL_SAVE_KEY > .env > 内置固定值
 * 内置固定值保证「干净包」解压后即可跨设备互通；生产建议用环境变量覆盖。
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const MAGIC = 'XJYLENC1';
let cachedKey = null;

function loadKey() {
  if (cachedKey) return cachedKey;
  let raw = process.env.XJYL_SAVE_KEY || '';
  if (!raw) {
    try {
      const envFile = path.join(process.cwd(), '.env');
      for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
        const m = line.match(/^\s*XJYL_SAVE_KEY\s*=\s*(.*?)\s*$/);
        if (m) { raw = m[1]; break; }
      }
    } catch (_) {}
  }
  if (!raw) raw = 'xjyl-official-site-fixed-save-key-v1'; // 固定值：跨设备一致
  cachedKey = crypto.createHash('sha256').update(raw).digest(); // 32 bytes
  return cachedKey;
}

/** 加密：返回 { format, v, iv, tag, data }，前端只做透传 */
export function encryptPayload(obj) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', loadKey(), iv);
  const plain = Buffer.from(JSON.stringify(obj), 'utf8');
  const data = Buffer.concat([cipher.update(plain), cipher.final()]);
  // kind 仅作外层标识方便区分两类文件；真正类型以加密内容里的 type 为准（防篡改）
  const kind = obj && obj.type === 'chat' ? 'chat' : 'save';
  return {
    format: MAGIC,
    v: 1,
    kind,
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    data: data.toString('base64')
  };
}

/**
 * 解密：任何字节被改动都会抛错，服务端据此拒绝导入。
 * 解开后再做结构白名单校验，杜绝注入。
 */
export function decryptPayload(envelope) {
  if (!envelope || typeof envelope !== 'object') throw new Error('文件格式不正确');
  if (envelope.format !== MAGIC || envelope.v !== 1) throw new Error('不是有效的星甲加密存档');
  const iv = Buffer.from(String(envelope.iv || ''), 'base64');
  const tag = Buffer.from(String(envelope.tag || ''), 'base64');
  const data = Buffer.from(String(envelope.data || ''), 'base64');
  if (iv.length !== 12 || tag.length !== 16 || !data.length) throw new Error('存档校验失败');
  const decipher = crypto.createDecipheriv('aes-256-gcm', loadKey(), iv);
  decipher.setAuthTag(tag);
  const plain = Buffer.concat([decipher.update(data), decipher.final()]); // 篡改会抛错
  const obj = JSON.parse(plain.toString('utf8'));
  const out = sanitize(obj);
  // 类型以加密内容为准（信封 kind 可被用户改动，不可信）；旧文件无 type → 自动识别为存档
  out.kind = obj && obj.type === 'chat' ? 'chat' : 'save';
  return out;
}

/** 结构白名单：只保留合法字段，丢弃任何额外属性 */
function sanitize(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new Error('存档内容无效');
  const out = { sessions: [], state: {} };
  if (Array.isArray(obj.sessions)) {
    for (const s of obj.sessions.slice(0, 10)) {
      if (!s || typeof s !== 'object') continue;
      const id = String(s.id || '');
      if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) continue;
      const msgs = Array.isArray(s.messages) ? s.messages.slice(-400) : [];
      out.sessions.push({
        id,
        name: String(s.name || '群聊').slice(0, 40),
        state: (s.state && typeof s.state === 'object' && !Array.isArray(s.state)) ? s.state : {},
        messages: msgs
          .filter((m) => m && (m.role === 'me' || m.role === 'bot' || m.role === 'sys'))
          .map((m) => ({ role: m.role, text: String(m.text || '').slice(0, 20000) }))
      });
    }
  }
  if (obj.state && typeof obj.state === 'object' && !Array.isArray(obj.state)) out.state = obj.state;
  return out;
}
