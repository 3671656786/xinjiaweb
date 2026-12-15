// lib/content/changelog/v3416.mjs —— 3.4.16 更新公告
export const 日志3416 = [
  {
    版本: "3.4.16",
    标题: "3.4.16 · 修复未知提示开关 isGm is not defined",
    正文: [
      "修复：群主/管理员（非主人）在群里发 `星甲未知提示开/关/状态/跟随` 时报「isGm is not defined」——3.4.13 新增开关时用了 isGm(ev) 但 router 顶部漏了 import。主人因为 owner 短路没触发这个分支，所以只有群主/管理员会遇到。",
      "排查其它开关：isGm / isOwner 的其余使用点均为函数自身定义或同文件内调用；端到端实测 10 条开关指令（含精确复现的非主人群主场景）全部无异常。"
    ].join("\n")
  }
];
