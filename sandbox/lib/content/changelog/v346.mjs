// lib/content/changelog/v346.mjs —— 3.4.6 更新公告
export const 日志346 = [
  {
    版本: "3.4.6",
    标题: "3.4.6 · 修复解析报错「预检体积 is not defined」",
    正文: [
      "3.4.5 发布时 parseCmd.mjs 的 import 行缺少「预检体积 / 上传体积上限」两个符号，导致解析直接报错「处理出错：预检体积 is not defined」。本版补齐 import。",
      "发布流程新增 esbuild 打包校验：对 lib/media/parseCmd.mjs 做 bundle，任何未定义符号/丢失 import 都会在发布前被拦下，避免同类问题再次上线。"
    ].join("\n")
  }
];
