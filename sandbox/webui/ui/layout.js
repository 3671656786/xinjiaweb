// webui/ui/layout.js —— 3.4.8 统一响应式布局系统
// 设计原则（UI Designer handoff）：
//  1) 单一断点来源：桌面 ≥1181 / 平板 821–1180 / 手机 ≤820 / 窄屏 ≤600
//  2) 作用域隔离：所有选择器限定在 .xjyl-admin 内，绝不碰宿主 html/body/#app（否则整页无法滚动）
//  3) 内容铺满：任何断点下 .xjl-main 都 flex:1 铺满可用宽度，禁止限宽居中
//  4) 触控友好：≤1024 的触控区间按钮 ≥44px、输入 16px 防 iOS 缩放
//  5) 追加在原 CSS 之后注入，靠层叠覆盖旧的 9 个互相打架的断点块。
export const LAYOUT_CSS = `
/* ============ 基础：桌面优先（≥1181） ============
 * 3.4.9：照搬 wenda 已验证方案——桌面外壳 height:100%+overflow:hidden，
 * 主内容 .xjl-main{overflow:auto} 内部滚动，侧栏 sticky 独立滚动。
 * 手机断点（≤820）再改为外壳 height:auto+overflow:visible、main 也 visible，
 * 让宿主 console-shell 的滚动容器接管整页滚动（避免嵌套滚动 → "无法移动"）。 */
.xjyl-admin{display:flex;flex-direction:row;width:100%;max-width:100%;min-height:100%;height:100%;max-height:none;overflow:hidden}
.xjl-side{position:sticky;top:0;align-self:flex-start;width:214px;flex:0 0 214px;height:100dvh;display:flex;flex-direction:column;overflow-y:auto;overflow-x:hidden;box-sizing:border-box}
.xjl-main{flex:1 1 auto;width:auto;max-width:100%;min-width:0;overflow:auto}
.xjl-tabbar{display:none}

/* ============ 平板 821–1180：侧栏收窄，内容铺满 ============ */
@media (min-width:821px) and (max-width:1180px){
  .xjl-side{width:180px;flex-basis:180px;padding:12px 8px}
  .xjl-brand{padding:4px 8px 12px}
  .xjl-brand .xjl-mark{font-size:1.15rem}
  .xjl-nav-item{padding:9px 10px;font-size:12.5px}
  .xjl-main{padding:16px}
  .xjl-stats{grid-template-columns:repeat(2,minmax(0,1fr))}
  .xjl-players{grid-template-columns:1fr !important}
}

/* ============ 触控区间 ≤1024：44px 目标 + 16px 输入 ============ */
@media (max-width:1024px){
  .xjyl-admin button,.xjl-btn,.xjl-nav-item,.xjl-select,.xjl-tab{min-height:44px}
  .xjyl-admin input,.xjyl-admin select,.xjl-input,.xjl-select,.xjyl-admin textarea{font-size:16px}
  .xjyl-admin .xjl-input,.xjyl-admin .xjl-select{min-height:44px}
}

/* ============ 手机 ≤820：隐藏侧栏，底部 TabBar，内容铺满单列 ============ */
@media (max-width:820px){
  /* 3.4.11（真正根因）：宿主 PluginHostPage 的容器是 h-full + overflow:hidden，
   * 它自己不滚动！所以插件必须自己滚 —— 根容器锁 100%，主内容 overflow-y:auto。
   * 之前用 height:auto + overflow:visible 依赖宿主滚动 → 在插件页里完全滚不动。 */
  .xjyl-admin{display:flex;flex-direction:column;width:100%;max-width:100%;height:100%;min-height:0;overflow:hidden}
  /* 侧栏在手机端完全隐藏（导航交给底部 TabBar），彻底消除"竖条/错位"历史问题 */
  .xjl-side{display:none !important}
  /* 主内容：铺满、底部留白给 TabBar */
  /* 主内容自己滚动（宿主容器 overflow:hidden 不会替我们滚） */
  .xjl-main{display:block;width:100%;max-width:100%;min-width:0;box-sizing:border-box;flex:1 1 auto;min-height:0;
    padding:12px 12px calc(76px + env(safe-area-inset-bottom,0px));overflow-y:auto;overflow-x:hidden;-webkit-overflow-scrolling:touch;overscroll-behavior:contain}
  .xjl-main>section,.xjl-card,.xjl-panel,.xjl-stat,.xjl-table-wrap{width:100%;max-width:100%;box-sizing:border-box}
  /* 单列栅格 */
  .xjl-stats{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
  .xjl-players,.xjl-entry-grid,.xjl-chart{display:block;width:100%;max-width:100%}
  .xjl-players>*,.xjl-entry-grid>*{width:100%;max-width:100%;box-sizing:border-box;margin-bottom:10px}
  /* 表格：卡片流优先，表格可横滑不撑破 */
  .xjl-table-view{display:none !important}
  .xjl-cardlist{display:flex !important}
  .xjl-table-wrap{overflow-x:auto;-webkit-overflow-scrolling:touch}
  .xjl-table.min,.xjl-table.wide{min-width:0;max-width:100%}
  /* 文本任意处换行 */
  .xjl-card p,.xjl-card h3,.xjl-log,.xjl-kv b,.xjl-hint{overflow-wrap:anywhere;word-break:break-word}
  /* 弹窗限宽 */
  .xjl-modal,.xjl-dialog,.xjl-panel,.xjl-more-panel{max-width:100vw;width:calc(100vw - 24px);box-sizing:border-box}
  /* 底部 TabBar：固定、铺满、安全区 */
  .xjl-tabbar{position:fixed;left:10px;right:10px;bottom:calc(8px + env(safe-area-inset-bottom,0px));
    z-index:40;display:flex;box-sizing:border-box;max-width:calc(100vw - 20px);
    padding:5px;border-radius:16px;gap:2px;justify-content:space-around}
  .xjl-tab{flex:1 1 0;min-width:0;min-height:48px}
}

/* ============ 窄屏 ≤600：统计单列、TabBar 图标收紧 ============ */
@media (max-width:600px){
  .xjl-main{padding-left:10px;padding-right:10px}
  .xjl-stats{grid-template-columns:minmax(0,1fr)}
  .xjl-tabbar{left:6px;right:6px;bottom:calc(6px + env(safe-area-inset-bottom,0px));max-width:calc(100vw - 12px)}
  .xjl-tab{font-size:10px;padding:6px 2px}
  .xjl-page-title{font-size:1.1rem}
}

/* ============ 横屏矮屏：压缩 TabBar 高度 ============ */
@media (max-height:520px) and (max-width:820px){
  .xjl-main{padding-bottom:64px}
  .xjl-tab{min-height:40px}
}

/* ============ 命令面板限宽 ============ */
.xjl-cmdmask{box-sizing:border-box;max-width:100vw}
.xjl-cmdbox{max-width:100%;box-sizing:border-box}
`;
