// lib/content/changelog/format.mjs —— 3.5.0：更新公告 Markdown 渲染（仿宿主 tc-404/kakake 模板）
// 纯函数、零依赖：插件内查看公告、发布脚本生成 GitHub Release 正文，都调这里，保证两处一致。
//
// 新结构（3.5.0 起）：
//   { 版本, 类型: "正式版"|"预发布", 发布日期, 合并来源: ["rc.1","rc.2"] | "rc.1、rc.2",
//     新增: [], 优化: [], 调整: [], 修复: [], 升级清单: [], 说明: "" }
// 旧结构（3.4.x 及以前）：{ 版本, 标题, 正文: [] } —— 自动降级为简单渲染，不改历史文件。

const 仓库 = "3671656786/GF-plugin-xjyl";

// shields.io 静态徽章（带 - / _ 等特殊字符需 URL 编码：- → --，空格 → _）
function 徽章(label, message, color) {
  const enc = (s) => String(s).replace(/-/g, "--").replace(/_/g, "__").replace(/ /g, "_");
  return "![" + label + "](https://img.shields.io/badge/" + enc(label) + "-" + enc(message) + "-" + color + "?style=flat-square)";
}

function 是否预发布(条目) {
  const 类型 = String(条目["类型"] || "");
  if (类型.indexOf("预发布") >= 0) return true;
  if (类型.indexOf("正式") >= 0) return false;
  return /-/.test(String(条目["版本"] || ""));   // 版本号带 -rc 也算
}

function 合并来源文本(条目) {
  const 源 = 条目["合并来源"];
  if (Array.isArray(源)) return 源.join("、");
  return String(源 || "");
}

function 分区(标题, 列表) {
  const arr = Array.isArray(列表) ? 列表.filter((x) => String(x || "").trim()) : [];
  if (!arr.length) return "";
  const 行 = arr.map((x) => {
    const t = String(x);
    // 已带 "- " 前缀的原样保留，否则补上
    return /^\s*[-*]\s+/.test(t) ? t : "- " + t;
  });
  return [
    "<details>",
    "<summary><b>" + 标题 + "（" + arr.length + "）</b></summary>",
    "",
    行.join("\n"),
    "",
    "</details>",
    ""
  ].join("\n");
}

/** 渲染新格式公告（3.5.0+） */
export function 渲染新公告(条目, 选项) {
  const 版本 = String(条目["版本"] || "");
  const 预发布 = 是否预发布(条目);
  const 类型 = String(条目["类型"] || (预发布 ? "预发布" : "正式版"));
  const 日期 = String(条目["发布日期"] || "");
  const 来源 = 合并来源文本(条目);
  const 行 = [];

  const 带徽章 = !(选项 && 选项.徽章 === false);   // 聊天端用精简模式（徽章图在 QQ 里不显示）
  行.push("# 星甲娱乐 v" + 版本 + " 更新公告", "");
  if (带徽章) {
    行.push(徽章("version", 版本, 预发布 ? "f59e0b" : "2dd4bf"));
    行.push(徽章("channel", 预发布 ? "prerelease" : "stable", 预发布 ? "f59e0b" : "green"));
    if (来源) 行.push(徽章("merged", 来源.replace(/、/g, "-"), "blue"));
    行.push("");
  } else {
    行.push("> 类型：**" + 类型 + "**" + (日期 ? " · 发布日期 " + 日期 : "") + (来源 ? " · 合并 " + 来源 : ""), "");
  }

  行.push("| 项 | 内容 |", "| --- | --- |");
  行.push("| 版本 | " + 版本 + " |");
  if (日期) 行.push("| 发布日期 | " + 日期 + " |");
  行.push("| 类型 | " + 类型 + " |");
  if (来源) 行.push("| 合并来源 | " + 来源 + " |");
  行.push("");

  if (String(条目["说明"] || "").trim()) {
    行.push(String(条目["说明"]).trim(), "");
  }

  for (const [标题, 键] of [["新增", "新增"], ["优化", "优化"], ["调整", "调整"], ["修复", "修复"]]) {
    const 块 = 分区(标题, 条目[键]);
    if (块) 行.push(块);
  }

  const 清单 = Array.isArray(条目["升级清单"]) ? 条目["升级清单"].filter((x) => String(x || "").trim()) : [];
  if (清单.length) {
    行.push("## 升级清单", "");
    for (const x of 清单) {
      const t = String(x);
      行.push(/^- \[[ x]\]/.test(t) ? t : "- [ ] " + t);
    }
    行.push("");
  }

  if (预发布) {
    行.push("---", "");
    行.push("> ⚠️ **这是预发布版本**，含未完全验证的新功能。安装需每次确认风险；正式版发布后可升级到正式版。");
    行.push("");
  }

  return 行.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

/** 渲染旧格式公告（3.4.x 及以前，保持原样，不改历史） */
export function 渲染旧公告(条目) {
  const 版本 = String(条目["版本"] || "");
  const 标题 = String(条目["标题"] || ("v" + 版本));
  const 正文 = Array.isArray(条目["正文"]) ? 条目["正文"] : (条目["正文"] ? [String(条目["正文"])] : []);
  return ("## " + 标题 + "\n\n" + 正文.join("\n\n")).trim() + "\n";
}

/** 统一入口：自动识别新旧结构 */
export function 渲染公告(条目, 选项) {
  if (!条目 || typeof 条目 !== "object") return "";
  // 有 新增/优化/调整/修复/升级清单 任一 → 新格式
  const 新键 = ["新增", "优化", "调整", "修复", "升级清单", "类型", "发布日期", "合并来源"];
  if (新键.some((k) => 条目[k] !== undefined)) return 渲染新公告(条目, 选项);
  return 渲染旧公告(条目);
}
