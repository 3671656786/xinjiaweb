import * as ReactModule from "react";

const React = ReactModule && typeof ReactModule.createElement === "function" ? ReactModule : ReactModule.default || ReactModule;
const h = React.createElement;
const { useState, useEffect, useMemo, useRef, useCallback } = React;

// 3.4.0 模块化装配层：功能实现见 ./ui/core.js 与 ./ui/pages.js
import { ATTR_DEFS, CSS, Confirm, CopyBtn, DEFAULT_API_BASE, EffectTags, Empty, EntryPanel, ErrLine, HourChart, INITIAL_PASSWORD, Loading, Overview, PWD_RULES, PageHead, RarityBadge, Stat, TitleChips, clearAuth, fmt, injectStyle, makeApi, normalizeFields, pwdIssues, rarityTone, readAuth, requestChangePassword, requestLogin, shortId, systemTitlesOf, useTitles, writeAuth } from "./ui/core.js?v=1795943400000";
import { CommandPalette } from "./ui/cmdpalette.js?v=1795943400000";
import { LAYOUT_CSS } from "./ui/layout.js?v=3480";
import { ActivityPanel, ChangePasswordView, CommandsPanel, Dungeons, EconomyPanel, FarmPanel, LoginView, Logs, MessagesPanel, Multiplier, Owners, Players, PluginUpdate, Rankings, Settings, SystemPanel } from "./ui/pages.js?v=1795943400000";

export default function Admin(props) {
  const safeProps = props || {};
  const apiBase = safeProps.apiBase ? String(safeProps.apiBase) : DEFAULT_API_BASE;

  const externalFetch = typeof safeProps.fetch === "function" ? safeProps.fetch : null;
  const fetchRef = useRef(externalFetch);
  fetchRef.current = externalFetch;

  const getFetch = useCallback(() => {
    if (typeof fetchRef.current === "function") return fetchRef.current;
    if (typeof window !== "undefined" && typeof window.fetch === "function") return window.fetch.bind(window);
    return null;
  }, []);

  const api = useMemo(() => makeApi(apiBase, getFetch), [apiBase, getFetch]);

  const [view, setView] = useState("overview");
  const [toastText, setToastText] = useState("");
  const [meta, setMeta] = useState(null);
  const toastTimer = useRef(0);

  // —— 登录门状态 ——
  const [authed, setAuthed] = useState(() => !!readAuth());
  const [forceChange, setForceChange] = useState(false);
  const [showChange, setShowChange] = useState(false);
  const [showMore, setShowMore] = useState(false);   // 3.3.38：手机底部 tabbar「更多」抽屉
  const [cmdOpen, setCmdOpen] = useState(false);     // 3.4.0：命令面板

  useEffect(() => {
    injectStyle();
    // 3.4.8：统一响应式布局系统，独立 style 标签注入，确保层叠在原 CSS 之后
    if (typeof document !== "undefined" && !document.getElementById("xjyl-layout-style")) {
      const el = document.createElement("style");
      el.id = "xjyl-layout-style";
      el.textContent = LAYOUT_CSS;
      (document.head || document.body).appendChild(el);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, []);

  const toast = useCallback((msg) => {
    setToastText(String(msg || ""));
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastText(""), 2800);
  }, []);

  // 请求层遇到 401 时广播，自动回到登录页
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.addEventListener !== "function") return undefined;
    const onLost = () => {
      setAuthed(false);
      setForceChange(false);
      setShowChange(false);
    };
    window.addEventListener("xjyl-admin-auth-lost", onLost);
    return () => window.removeEventListener("xjyl-admin-auth-lost", onLost);
  }, []);

  // 3.4.0：Ctrl+K / ⌘K 打开命令面板
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.addEventListener !== "function") return undefined;
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && String(e.key || "").toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!authed) return undefined;
    let alive = true;
    api
      .get("/meta")
      .then((d) => {
        if (alive) setMeta(d || null);
      })
      .catch(() => {
        if (alive) setMeta(null);
      });
    return () => {
      alive = false;
    };
  }, [api, authed]);

  const onLogin = useCallback((needChange) => {
    setForceChange(!!needChange);
    setShowChange(false);
    setAuthed(true);
  }, []);

  const logout = useCallback(() => {
    clearAuth();
    setAuthed(false);
    setForceChange(false);
    setShowChange(false);
    setView("overview");
    setMeta(null);
  }, []);

  // 3.3.20：侧栏按域分组 + 图标（null 项为分组标题）
  const ico = (s) => h("span", { className: "xjl-nav-ico", "aria-hidden": "true" }, s);
  const nav = [
    [null, "总览"],
    ["overview", "概览", "◫"],
    ["activity", "活跃统计", "◈"],
    [null, "玩家域"],
    ["players", "玩家管理", "☻"],
    ["rankings", "排行榜", "♕"],
    [null, "玩法域"],
    ["dungeons", "副本数据", "⚔"],
    ["farm", "农场总览", "❀"],
    ["economy", "玩法配置", "⚙"],
    ["messages", "会话消息", "✉"],
    [null, "系统域"],
    ["server", "全服倍率", "◉"],
    ["system", "系统管理", "✚"],
    ["owners", "主人管理", "♛"],
    ["logs", "日志与公告", "▤"],
    ["commands", "指令一览", "≡"],
    ["pluginupdate", "更新插件", "⇧"],
    [null, "其他"],
    ["settings", "设置", "⚒"]
  ];

  let body = null;
  if (view === "overview") body = h(Overview, { api: api, toast: toast });
  else if (view === "players") body = h(Players, { api: api, meta: meta, toast: toast });
  else if (view === "rankings") body = h(Rankings, { api: api, toast: toast });
  else if (view === "dungeons") body = h(Dungeons, { api: api, toast: toast });
  else if (view === "server") body = h(Multiplier, { api: api, toast: toast });
  else if (view === "economy") body = h(EconomyPanel, { api: api, toast: toast });
  else if (view === "activity") body = h(ActivityPanel, { api: api, toast: toast });
  else if (view === "farm") body = h(FarmPanel, { api: api, toast: toast });
  else if (view === "owners") body = h(Owners, { api: api, meta: meta, toast: toast });
  else if (view === "logs") body = h(Logs, { api: api, toast: toast });
  else if (view === "messages") body = h(MessagesPanel, { api: api, toast: toast });
  else if (view === "system") body = h(SystemPanel, { api: api, toast: toast });
  else if (view === "commands") body = h(CommandsPanel, { api: api });
  else if (view === "pluginupdate") body = h(PluginUpdate, { api: api, toast: toast });
  else body = h(Settings, { api: api, toast: toast });

  // 未登录：只渲染登录页
  if (!authed) {
    return h(
      "div",
      { className: "xjyl-admin" },
      h(LoginView, { apiBase: apiBase, getFetch: getFetch, onLogin: onLogin }),
      h("div", { className: "xjl-toast" + (toastText ? " show" : "") }, toastText)
    );
  }

  // 用初始密码登录后强制改密，改完才能进控制台
  if (forceChange) {
    return h(
      "div",
      { className: "xjyl-admin" },
      h(
        "div",
        { className: "xjl-auth-shell" },
        h(ChangePasswordView, {
          apiBase: apiBase,
          getFetch: getFetch,
          forced: true,
          onDone: () => {
            setForceChange(false);
            toast("密码已修改，请牢记新密码");
          },
          onCancel: null
        })
      ),
      h("div", { className: "xjl-toast" + (toastText ? " show" : "") }, toastText)
    );
  }

  return h(
    "div",
    { className: "xjyl-admin" },
    h(
      "aside",
      { className: "xjl-side" },
      h("div", { className: "xjl-brand" }, h("span", { className: "xjl-mark" }, "星甲娱乐"), h("small", null, "player console")),
      h(
        "div",
        { className: "xjl-nav" },
        nav.map((item, i) =>
          item[0] === null
            ? h("div", { key: "g" + i, className: "xjl-nav-group" }, item[1])
            : h(
                "button",
                {
                  key: item[0],
                  type: "button",
                  className: "xjl-nav-item" + (view === item[0] ? " active" : ""),
                  onClick: () => setView(item[0])
                },
                item[2] ? ico(item[2]) : null,
                h("span", null, item[1])
              )
        )
      ),
      h(
        "div",
        { className: "xjl-acct" },
        h("div", { className: "xjl-acct-title" }, "账号"),
        h("button", { type: "button", className: "xjl-nav-item", onClick: () => setShowChange(true) }, "修改密码"),
        h("button", { type: "button", className: "xjl-nav-item", onClick: logout }, "退出登录")
      ),
      h("div", { className: "xjl-side-foot" }, "接口：" + (apiBase || "同源根"))
    ),
    /* 3.4.0：命令面板入口（桌面显示按钮，手机用「更多」里的入口） */
    h("button", { type: "button", className: "xjl-cmdbtn", style: { position: "absolute", top: 10, right: 12, zIndex: 15 }, onClick: () => setCmdOpen(true), title: "快速跳转（Ctrl+K）" }, "⌕ 搜索", h("kbd", null, "Ctrl K")),
    h(CommandPalette, { items: nav.filter((x) => x[0]), open: cmdOpen && authed, onPick: (k) => setView(k), onClose: () => setCmdOpen(false) }),
    h("main", { className: "xjl-main" }, body),
    /* 3.3.38：仿 kzt/wenda 的手机底部 tabbar —— ≤820px 侧栏隐藏，改由此导航 */
    h(
      "nav",
      { className: "xjl-tabbar", "aria-label": "主导航" },
      [["overview", "概览", "◫"], ["players", "玩家", "☻"], ["rankings", "排行", "♕"], ["system", "系统", "✚"]].map(([k, label, icon]) =>
        h("button", { key: k, type: "button", className: "xjl-tab" + (view === k ? " active" : ""), onClick: () => { setView(k); setShowMore(false); } },
          h("span", { className: "xjl-tab-ico" }, icon), h("span", null, label))
      ),
      h("button", { type: "button", className: "xjl-tab" + (showMore ? " active" : ""), onClick: () => setShowMore((v) => !v) },
        h("span", { className: "xjl-tab-ico" }, "⋯"), h("span", null, "更多"))
    ),
    showMore
      ? h("div", { className: "xjl-more-mask", onClick: () => setShowMore(false) },
          h("div", { className: "xjl-more-panel", onClick: (e) => e.stopPropagation() },
            h("h3", null, "全部功能"),
            h("div", { className: "xjl-more-grid" },
              nav.filter((x) => x[0]).map(([k, label, icon]) =>
                h("button", { key: k, type: "button", className: "xjl-more-item" + (view === k ? " active" : ""), onClick: () => { setView(k); setShowMore(false); } },
                  h("span", { className: "xjl-tab-ico" }, icon || "·"), h("span", null, label))
              )
            ),
            h("button", { type: "button", className: "xjl-btn", style: { width: "100%", marginTop: 12 }, onClick: () => { setShowMore(false); setCmdOpen(true); } }, "⌕ 搜索功能"),
            h("button", { type: "button", className: "xjl-btn xjl-ghost", style: { width: "100%", marginTop: 8 }, onClick: () => setShowMore(false) }, "关闭")
          )
        )
      : null,
    h("div", { className: "xjl-toast" + (toastText ? " show" : "") }, toastText),
    showChange
      ? h(
          "div",
          {
            className: "xjl-modal-mask",
            onClick: (e) => {
              if (e.target === e.currentTarget) setShowChange(false);
            }
          },
          h(
            "div",
            {
              onClick: (e) => e.stopPropagation(),
              style: { display: "flex", width: "min(400px,100%)" }
            },
            h(ChangePasswordView, {
              apiBase: apiBase,
              getFetch: getFetch,
              forced: false,
              onDone: () => {
                setShowChange(false);
                toast("密码已修改，请牢记新密码");
              },
              onCancel: () => setShowChange(false)
            })
          )
        )
      : null
  );
}
