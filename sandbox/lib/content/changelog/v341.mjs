// lib/content/changelog/v341.mjs —— 3.4.1 更新公告
export const 日志341 = [
  {
    版本: "3.4.1",
    标题: "3.4.1 · 修复手机端无法滑动与列表空白",
    正文: [
      "修复手机端所有页面无法滑动：插件注入的 CSS 越界修改了宿主根元素（html/body/#app 的 overflow 与 height），破坏整页滚动容器。现已全部限定到插件自身容器，不再污染宿主。",
      "修复玩家管理 / 排行榜 / 日志等所有表格页手机端列表空白：表格转卡片时读错了 React 元素结构（子节点在 props.children，不是 element.children），导致一行都取不到。现改为正确读取并递归扁平化。",
      "底部 TabBar 遮挡：overflow-x 由 hidden 改为 clip，避免创建局部滚动容器；配合既有底部留白，滚到底时最后一张卡片不再被遮住。",
      "系统排查：确认无其它同类 vnode.children 误用、无其它宿主全局 CSS 污染；守卫已加入这两类回归检查，并用真实 React 构建验证卡片渲染。"
    ].join("\n")
  }
];
