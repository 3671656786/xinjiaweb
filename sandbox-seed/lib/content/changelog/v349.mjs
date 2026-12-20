// lib/content/changelog/v349.mjs —— 3.4.9 更新公告
export const 日志349 = [
  {
    版本: "3.4.9",
    标题: "3.4.9 · 修复手机端无法滚动（wenda 同款代码打架）",
    正文: [
      "根因：3.4.8 的统一布局系统在手机主内容上写了 overflow:visible + overflow-x:clip，浏览器会把 overflow-y 计算成 auto，在宿主 console-shell 的 flex 滚动容器里形成嵌套滚动，导致页面看起来滚不动。",
      "修复：严格照搬 wenda 插件已验证方案——桌面保持外壳 height:100%+overflow:hidden、主内容 overflow:auto 独立滚动；手机（≤820）改为外壳 height:auto+overflow:visible、主内容纯 overflow:visible，滚动完全交给宿主容器，不再创建嵌套滚动层。",
      "验证：按宿主真实结构（html/body/#root 高度锁定 + 内部 flex 滚动容器）在 390×844 与 892×392 两种视口实测，滚动容器 scrollTop 均可正常变化、内容完整撑开。"
    ].join("\n")
  }
];
