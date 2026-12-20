// lib/content/changelog/v3342.mjs —— 3.3.42 更新公告
export const 日志3342 = [
  {
    版本: "3.3.42",
    标题: "3.3.42 · 图文/多图作品解析兼容（快手/抖音/B站）",
    正文: [
      "修复图文、多图作品解析失败，**纯增量兼容，不影响现有视频解析**：",
      "· 抖音：图片字段兼容 url_list / urlList / url / image_url / display_image 等多种结构，作品字段兼容 images / image_list / pictures；图文作品不再被误判为「接口未返回」。",
      "· 快手：图集字段兼容 atlas.list / image_list / images 等；图集路径若已是完整 URL 直接使用，避免拼错 CDN。",
      "· B站：新增图文动态（opus）解析兜底——BV 视频路线失败且是 opus 链接时，走官方动态详情接口取图；原 BV 视频解析路径完全不变。",
      "回归验证：视频作品解析结果与旧版本完全一致（直链/图片/类型均相同），平台识别、插件初始化均通过。"
    ].join("\n")
  }
];
