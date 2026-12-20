// lib/game/image-switch.mjs —— 3.5.4：群级「图片功能」开关（默认关）
// 仅群主 / 管理员 / 主人可设；按群 openid 隔离。之后新增的图片功能界面统一读这个开关。
import { S, ds, dset } from "./../core/base.mjs?v=v1797591139340";
import { reply, row, btn } from "./../core/qq.mjs?v=v1797591139340";
import { isGm } from "./../core/util.mjs?v=v1797591139340";
import { isOwner } from "./../admin/admin.mjs?v=v1797591139340";

const 档 = "游戏数据/设置/图片功能.json";   // key = 群openid → "1"/"0"

export function 图片功能开(ctx, 群) {
  const g = S(群);
  if (!g) return false;                       // 私聊 / 无群号 → 默认关
  return String(ds(ctx, 档, g, "")) === "1";  // 默认关
}

export function 设图片功能(ctx, 群, 开) {
  const g = S(群);
  if (!g) return false;
  dset(ctx, 档, g, 开 ? "1" : "0");
  return true;
}

// 命令：开=true 开启，false 关闭
export async function 图片开关命令(ctx, t, ev, 开) {
  const g = S(t && t.group_openid);
  if (!g) { await reply(ctx, t, "图片功能只能在群聊里设置。", { 标题: "🖼️ 图片功能" }); return; }
  const 有权 = (() => { try { return isGm(ev) || isOwner(ctx, ev); } catch (e) { return false; } })();
  if (!有权) {
    await reply(ctx, t, "只有**群主 / 管理员 / 主人**可以设置本群图片功能。", { 标题: "🖼️ 权限不足" });
    return;
  }
  设图片功能(ctx, g, 开);
  const 另一词 = 开 ? "星甲关闭图片功能" : "星甲开启图片功能";
  await reply(ctx, t, [
    "## 🖼️ 本群图片功能已" + (开 ? "开启" : "关闭"),
    "",
    "> " + (开
      ? "运行状态等界面将尝试用 **Sharp** 渲染成图片发送；宿主未安装 Sharp 时自动退回文字。"
      : "所有界面恢复为纯文字发送。"),
    "> 设置只对**本群**生效，默认关闭。",
    "",
    "> 恢复：`" + 另一词 + "`"
  ].join("\n"), {
    标题: "🖼️ 图片功能" + (开 ? "开启" : "关闭"),
    行组: [row(btn("if1", 开 ? "关闭图片功能" : "开启图片功能", 开 ? "关闭图片功能" : "开启图片功能"), btn("if2", "菜单", "星甲菜单"))]
  });
}
