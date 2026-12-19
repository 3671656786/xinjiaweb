// lib/game/switches.mjs —— 3.4.13 全局 / 群级开关
// 统一放这里，避免散落在 router 里。所有开关均"读不到 = 默认值"，不写文件也能正确工作。
import { S, dget, dset } from "./../core/base.mjs?v=v1797591139340";

const 档 = "游戏数据/设置/全局开关.json";   // key → "开"/"关"
const 群档 = "游戏数据/设置/未知提示群开关.json"; // key=群openid → "开"/"关"（未设=跟随全局）

// 默认值必须是 boolean —— 传字符串 "关" 会 truthy，导致"默认关"变成开（踩过坑）
function 读(ctx, rel, key, 默认布尔) {
  const v = dget(ctx, rel, S(key), "");
  if (v === undefined || v === null || String(v) === "") return 默认布尔;
  return String(v) === "开";
}

/* 强制绑定：默认关（3.5.7-rc.2 起，未绑定用户也能直接用玩法；主人可全局开/关）
 * 3.4.13~3.5.6 默认开；本版改为默认关。老数据若已显式存过「开」仍保持开，只影响未设置的新装。 */
export function 强制绑定开(ctx) { return 读(ctx, 档, "强制绑定", false); }
export function 设强制绑定(ctx, 开) { dset(ctx, 档, "强制绑定", 开 ? "开" : "关"); }
export function 强制绑定状态(ctx) { return 强制绑定开(ctx) ? "开" : "关"; }

/* 未知操作提示：
 * - 全局默认关（静默忽略未知按钮，不刷屏）
 * - 群级优先：群里显式设过就用群级，未设则跟随全局
 * 这样主人可全局开，群主也可在本群单独开/关。 */
export function 未知提示全局开(ctx) { return 读(ctx, 档, "未知提示", false); }
export function 设未知提示全局(ctx, 开) { dset(ctx, 档, "未知提示", 开 ? "开" : "关"); }

export function 未知提示群设(ctx, 群) {
  const v = dget(ctx, 群档, S(群), "");
  return v === "开" || v === "关" ? v : "";   // "" = 未设置，跟随全局
}
export function 设未知提示群(ctx, 群, 开) { dset(ctx, 群档, S(群), 开 ? "开" : "关"); }
export function 清未知提示群(ctx, 群) { dset(ctx, 群档, S(群), ""); }

export function 未知提示开(ctx, 群) {
  const 群设 = 未知提示群设(ctx, 群);
  if (群设) return 群设 === "开";
  return 未知提示全局开(ctx);
}
