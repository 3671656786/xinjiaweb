// lib/content/changelog/v3415.mjs —— 3.4.15 更新公告
export const 日志3415 = [
  {
    版本: "3.4.15",
    标题: "3.4.15 · 运势 md 图片优先用 URL.json 图源",
    正文: [
      "按用户反馈调整今日运势的 md 嵌图图源优先级：优先 `URL.json` 里的公网图（实测 HEAD 200 可达，访问比 GitHub 方便），GitHub raw 作后备；两者都不可达时回退富媒体方案，内容不丢。"
    ].join("\n")
  }
];
