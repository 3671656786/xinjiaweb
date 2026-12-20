// webui/ui/cmdpalette.js —— 3.4.0 新增：全局命令面板（Ctrl+K / ⌘K 快速跳转）
// 纯新增组件，不改动任何既有页面。样式独立注入，避免与 core.css 耦合。
import * as ReactModule from "react";

const React = ReactModule && typeof ReactModule.createElement === "function" ? ReactModule : ReactModule.default || ReactModule;
const h = React.createElement;
const { useState, useEffect, useRef } = React;

const STYLE_ID = "xjyl-cmdpalette-style";
const CSS = `
.xjl-cmdbtn{display:inline-flex;align-items:center;gap:6px;padding:6px 10px;border-radius:9px;border:1px solid rgba(148,163,184,.3);background:rgba(255,255,255,.6);color:#475569;font:inherit;font-size:12px;font-weight:600;cursor:pointer;white-space:nowrap}
.xjl-cmdbtn:hover{background:rgba(255,255,255,.9);color:#0f766e}
.xjl-cmdbtn kbd{font:inherit;font-size:10px;padding:1px 5px;border-radius:5px;background:rgba(15,118,110,.1);color:#0f766e;border:1px solid rgba(15,118,110,.18)}
.xjl-cmdmask{position:fixed;inset:0;z-index:70;display:flex;align-items:flex-start;justify-content:center;padding:12vh 16px 16px;background:rgba(15,23,42,.42);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px)}
.xjl-cmdbox{width:min(560px,100%);max-width:100%;box-sizing:border-box;overflow:hidden;border-radius:16px;border:1px solid rgba(255,255,255,.55);background:rgba(255,255,255,.92);backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px);box-shadow:0 24px 60px rgba(15,23,42,.28)}
.xjl-cmdinput{width:100%;box-sizing:border-box;padding:14px 16px;border:0;border-bottom:1px solid rgba(148,163,184,.22);background:transparent;color:#0f172a;font:inherit;font-size:16px;outline:none}
.xjl-cmdinput::placeholder{color:#94a3b8}
.xjl-cmdlist{max-height:min(52vh,420px);overflow:auto;padding:8px;margin:0;list-style:none}
.xjl-cmditem{display:flex;align-items:center;gap:10px;width:100%;padding:10px 12px;border:0;border-radius:10px;background:transparent;color:#1e293b;font:inherit;font-size:13px;text-align:left;cursor:pointer}
.xjl-cmditem:hover,.xjl-cmditem.active{background:rgba(20,184,166,.14);color:#0f766e}
.xjl-cmditem .xjl-cmd-ico{flex:0 0 22px;text-align:center;font-size:15px;color:#0f766e}
.xjl-cmdempty{padding:24px;text-align:center;color:#64748b;font-size:13px}
.xjl-cmdhint{padding:8px 14px;border-top:1px solid rgba(148,163,184,.18);color:#94a3b8;font-size:11px;text-align:center}
@media(max-width:600px){
  .xjl-cmdmask{padding:8vh 10px 10px}
  .xjl-cmditem{min-height:44px}
  .xjl-cmdbtn{padding:8px 10px;min-height:44px}
}
`;

function injectCmdStyle() {
  if (typeof document === "undefined" || document.getElementById(STYLE_ID)) return;
  const el = document.createElement("style");
  el.id = STYLE_ID;
  el.textContent = CSS;
  (document.head || document.body).appendChild(el);
}

/* 命令面板：items = [[key, label, icon], ...]；onPick(key) */
export function CommandPalette({ items, onPick, open, onClose }) {
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef(null);

  useEffect(() => { injectCmdStyle(); }, []);
  useEffect(() => {
    if (!open) { setQ(""); setActive(0); return; }
    const t = setTimeout(() => inputRef.current && inputRef.current.focus(), 0);
    return () => clearTimeout(t);
  }, [open]);

  if (!open) return null;
  const kw = String(q || "").trim().toLowerCase();
  const list = (items || []).filter((x) => x && x[0] && (!kw || String(x[1]).toLowerCase().indexOf(kw) >= 0 || String(x[0]).toLowerCase().indexOf(kw) >= 0));
  const pick = (k) => { if (typeof onPick === "function") onPick(k); if (typeof onClose === "function") onClose(); };
  const onKey = (e) => {
    if (e.key === "Escape") { e.preventDefault(); onClose && onClose(); return; }
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => Math.min(i + 1, Math.max(0, list.length - 1))); return; }
    if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); return; }
    if (e.key === "Enter" && list[active]) { e.preventDefault(); pick(list[active][0]); }
  };

  return h(
    "div",
    { className: "xjl-cmdmask", onClick: () => onClose && onClose() },
    h(
      "div",
      { className: "xjl-cmdbox", onClick: (e) => e.stopPropagation() },
      h("input", {
        ref: inputRef,
        className: "xjl-cmdinput",
        value: q,
        placeholder: "搜索功能…（如：玩家、排行、日志）",
        onChange: (e) => { setQ(e.target.value); setActive(0); },
        onKeyDown: onKey
      }),
      list.length
        ? h("ul", { className: "xjl-cmdlist" }, list.map((it, i) =>
            h("li", { key: it[0] },
              h("button", {
                type: "button",
                className: "xjl-cmditem" + (i === active ? " active" : ""),
                onMouseEnter: () => setActive(i),
                onClick: () => pick(it[0])
              },
                h("span", { className: "xjl-cmd-ico" }, it[2] || "·"),
                h("span", null, it[1])
              )
            )
          ))
        : h("div", { className: "xjl-cmdempty" }, "没有匹配的功能"),
      h("div", { className: "xjl-cmdhint" }, "↑↓ 选择 · Enter 打开 · Esc 关闭")
    )
  );
}

export default CommandPalette;
