// lib/content/changelog/v356rc6.mjs —— 3.5.6-rc.6 预发布公告
export const 日志356rc6 = [
  {
    版本: "3.5.6-rc.6",
    类型: "预发布",
    发布日期: "2026-12-17",
    标题: "3.5.6-rc.6 · 预发布 · 修复 Linux 下检测不到宿主 sharp 依赖",
    说明: "宿主依赖页显示 sharp 已就绪，星甲图片渲染面板却显示未检测到——检测路径差了两层。",
    新增: [],
    "优化": [],
    "调整": [],
    "修复": [
      "修复 Linux 下检测不到宿主 sharp 的问题：宿主把 sharp 装在 `<数据根>/data/runtime-deps/node_modules`，旧实现只找 `<ctx.dataPath>/runtime-deps`（差两层），且 ESM 裸导入从插件模块位置查找，跨系统都容易落空。改为照宿主 sharp-loader 的做法：从 dataPath 反推候选目录（共享依赖目录 / 数据根 / 插件根 / 项目根预置）+ `createRequire` 逐个实测加载，失败自动试下一个并优雅降级为纯文本。",
      "修复图片渲染面板 libvips 版本一直显示「-」：实际版本挂在 `mod.versions.vips`（实测 8.18.7），旧代码读 `mod.lib.vips.versions.vips` 取不到。"
    ],
    升级清单: [
      "这是预发布版本，含未完全验证的新功能，安装需每次确认风险。",
      "本版只改依赖检测与版本读取，图片功能本身未变；检测成功后仍由宿主提供 sharp 原生模块。",
      "正式版发布时间由维护者决定。"
    ]
  }
];
