// lib/content/changelog/v3411.mjs —— 3.4.11 更新公告
export const 日志3411 = [
  {
    版本: "3.4.11",
    标题: "3.4.11 · 彻底修复控制台滑不动 + 小屋面板加存作物入口",
    正文: [
      "真正根因：宿主 PluginHostPage 用 h-full + overflow:hidden 包裹插件页面，它自己不滚动；之前 v3.4.9 把手机端改成 height:auto + overflow:visible 依赖宿主滚动，在插件页里完全失效。",
      "修复：手机端同样改为内部滚动——根容器 height:100% + overflow:hidden，主内容 flex:1 + min-height:0 + overflow-y:auto。用宿主真实容器结构在 390×844 / 892×392 / 1440×900 实测，scrollTop 均可正常变化（修复前手机端 mainScrolled=0，修复后=300）。",
      "宠物小屋面板新增「🌾 农田作物 → 小屋（存粮自动喂）」分区：显示背包作物、一键存全部、各作物存1蓝链，并加「⚡存作物」按钮；库存显示也已包含存进来的作物。"
    ].join("\n")
  }
];
