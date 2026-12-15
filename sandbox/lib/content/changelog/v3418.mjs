// lib/content/changelog/v3418.mjs —— 3.4.18 更新公告
export const 日志3418 = [
  {
    版本: "3.4.18",
    标题: "3.4.18 · 今日运势重设计：仿 fortune 体验 + 文案160条 + 25张图",
    正文: [
      "仿 GF-plugin-fortune 重做今日运势：文案合并为 160 条（100 条经典签文 + 60 条趣味科普），图片换成 fortune 的 25 张（含 jpg），按 fortune 风格排版：标题 / 星级 / 引用签语 / 趣味解读 / 科普尾巴。",
      "图片改用官方素材上传（/v2/media-images/prepare+complete → qqbot-media://），真正嵌在 md 消息里；新增「换一个」（强制重抽）与「获取原图」（无缩放卡片图片消息）按钮。",
      "保留降级链：sharp/素材上传失败时依次退回 md 公网图、富媒体图、纯文字，内容不丢。"
    ].join("\n")
  }
];
