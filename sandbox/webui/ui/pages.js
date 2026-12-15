// 3.4.0 拆分：页面组件层（原 remote.js 1099-3987 行，函数体未改动）
import { ATTR_DEFS, CSS, Confirm, CopyBtn, DEFAULT_API_BASE, EffectTags, Empty, EntryPanel, ErrLine, HourChart, INITIAL_PASSWORD, Loading, Overview, PWD_RULES, PageHead, RarityBadge, Stat, TitleChips, clearAuth, fmt, injectStyle, makeApi, normalizeFields, pwdIssues, rarityTone, readAuth, requestChangePassword, requestLogin, shortId, systemTitlesOf, useTitles, writeAuth } from "./core.js?v=1795943400000";
import * as ReactModule from "react";
const React = ReactModule && typeof ReactModule.createElement === "function" ? ReactModule : ReactModule.default || ReactModule;
const h = React.createElement;
const { useState, useEffect, useMemo, useRef, useCallback } = React;

function PlayerDetail({ api, id, fields, items, titles, toast, onChanged, onRefresh, onSelectId, onClose }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [field, setField] = useState(fields.indexOf("等级") >= 0 ? "等级" : fields[0] || "等级");
  const [value, setValue] = useState("");
  const [item, setItem] = useState(items[0] || "");
  const [count, setCount] = useState("1");
  const [busy, setBusy] = useState("");
  const [askReset, setAskReset] = useState(false);
  const [askUnbind, setAskUnbind] = useState(false);
  const [askTransfer, setAskTransfer] = useState(false);
  const [numInput, setNumInput] = useState("");
  const [titleInput, setTitleInput] = useState("");
  const [openidInput, setOpenidInput] = useState("");
  const [targetOpenid, setTargetOpenid] = useState("");
  const [acctErr, setAcctErr] = useState("");

  const load = useCallback(
    (quiet) => {
      if (!quiet) setLoading(true);
      setErr("");
      return api
        .get("/player", { id: id })
        .then((d) => setData(d || null))
        .catch((e) => setErr(e && e.message ? e.message : String(e)))
        .finally(() => setLoading(false));
    },
    [api, id]
  );

  useEffect(() => {
    load(false);
  }, [load]);

  const player = data && data.玩家 ? data.玩家 : null;

  useEffect(() => {
    if (!player) return;
    const v = player[field];
    setValue(v === undefined || v === null ? "" : String(v));
  }, [field, data]);

  const openid = player ? String(player.openid || player.id || "") : "";
  const playerNumber = player && player.编号 !== undefined && player.编号 !== null ? String(player.编号) : "";
  // 账号类接口按契约使用「当前玩家编号」定位（后端 byGid 同时支持编号与 openid），无编号时退回 id
  const acctId = playerNumber || id;
  const unbound = !!(player && player.已解绑);
  // 定制称号：主人发放的自由文本（无加成，每人 1 个）
  const customTitle = player ? String(player.称号 || "") : "";
  // 系统称号：系统自动发放（可多个、带加成），只读
  const sysTitles = systemTitlesOf(player);
  const curTitle = useMemo(() => {
    const name = customTitle;
    if (!name) return null;
    return (titles || []).filter((t) => t && String(t.名) === name)[0] || { 名: name, 稀有度: "" };
  }, [customTitle, titles]);

  useEffect(() => {
    setNumInput(playerNumber);
    setOpenidInput(openid);
  }, [playerNumber, openid]);

  useEffect(() => {
    setTitleInput(customTitle);
  }, [customTitle]);

  const save = () => {
    if (!player) return;
    const num = Number(value);
    if (value === "" || !Number.isFinite(num)) {
      toast("请输入数字");
      return;
    }
    const v = Math.floor(num);
    setBusy("field");
    api
      .post("/player/update", { id: id, field: field, value: v })
      .then((d) => {
        const up = d && d.玩家;
        if (up) {
          setData((prev) => (prev ? Object.assign({}, prev, { 玩家: up }) : prev));
          onChanged(up);
        }
        toast("已设置 " + field + " = " + fmt(v));
        load(true);
      })
      .catch((e) => toast(e && e.message ? e.message : String(e)))
      .finally(() => setBusy(""));
  };

  const give = (sign) => {
    const n = Number(count);
    if (!Number.isInteger(n) || n <= 0) {
      toast("数量必须是正整数");
      return;
    }
    if (!item) {
      toast("请选择道具");
      return;
    }
    setBusy("item");
    api
      .post("/player/items", { id: id, item: item, count: sign * n })
      .then((d) => {
        if (d && d.道具) setData((prev) => (prev ? Object.assign({}, prev, { 道具: d.道具 }) : prev));
        toast((sign > 0 ? "已发放 " : "已扣除 ") + item + " × " + fmt(n));
        load(true);
      })
      .catch((e) => toast(e && e.message ? e.message : String(e)))
      .finally(() => setBusy(""));
  };

  const toggleBan = () => {
    if (!player) return;
    const banned = !player.封禁;
    setBusy("ban");
    api
      .post("/player/ban", { id: id, banned: banned })
      .then((d) => {
        const up = d && d.玩家;
        if (up) {
          setData((prev) => (prev ? Object.assign({}, prev, { 玩家: up }) : prev));
          onChanged(up);
        }
        toast(banned ? "已封禁该玩家" : "已解除封禁");
        load(true);
      })
      .catch((e) => toast(e && e.message ? e.message : String(e)))
      .finally(() => setBusy(""));
  };

  const doReset = () => {
    setBusy("reset");
    api
      .post("/player/reset", { id: id })
      .then((d) => {
        const up = d && d.玩家;
        if (up) {
          setData((prev) => (prev ? Object.assign({}, prev, { 玩家: up }) : prev));
          onChanged(up);
        }
        setAskReset(false);
        toast("玩家数据已重置");
        load(true);
      })
      .catch((e) => {
        setAskReset(false);
        toast(e && e.message ? e.message : String(e));
      })
      .finally(() => setBusy(""));
  };

  const applyPlayer = (up) => {
    if (!up) return;
    setData((prev) => (prev ? Object.assign({}, prev, { 玩家: up }) : prev));
    if (onChanged) onChanged(up);
    const nextId = String(up.id || "");
    if (nextId && nextId !== String(id) && typeof onSelectId === "function") {
      onSelectId(nextId);
      return;
    }
    load(true);
    if (typeof onRefresh === "function") onRefresh();
  };

  const act = (path, body, key, okText, done) => {
    setBusy(key);
    setAcctErr("");
    api
      .post(path, body)
      .then((d) => {
        const up = d && d.玩家;
        applyPlayer(up);
        if (typeof done === "function") done();
        toast(okText);
      })
      .catch((e) => {
        const m = e && e.message ? e.message : String(e);
        setAcctErr(m);
        toast(m);
        if (typeof done === "function") done();
      })
      .finally(() => setBusy(""));
  };

  const saveNumber = () => {
    if (!player) return;
    const raw = String(numInput || "").trim();
    if (!/^\d+$/.test(raw)) {
      const m = "新编号必须是 1 ~ 999999999 的整数";
      setAcctErr(m);
      toast(m);
      return;
    }
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 1 || n > 999999999) {
      const m = "新编号超出范围，只能是 1 ~ 999999999";
      setAcctErr(m);
      toast(m);
      return;
    }
    if (playerNumber && String(n) === playerNumber) {
      toast("编号未变化");
      return;
    }
    act("/player/number", { id: acctId, number: String(n) }, "number", "编号已改为 #" + n + "（不能与其他玩家重复）");
  };

  const saveTitle = () => {
    if (!player) return;
    const pick = String(titleInput || "").trim();
    if (!pick) {
      const m = "请输入要发放的定制称号";
      setAcctErr(m);
      toast(m);
      return;
    }
    act("/player/title", { id: acctId, title: pick }, "title", "已发放定制称号「" + pick + "」");
  };

  const clearTitle = () => {
    if (!player) return;
    act("/player/title", { id: acctId, title: "" }, "title", "已清除该玩家的定制称号");
  };

  const doUnbind = () => {
    act("/player/unbind", { id: acctId }, "unbind", "已解绑该账号，旧号数据保留", () => setAskUnbind(false));
  };

  const doRebind = () => {
    const next = String(openidInput || "").trim();
    if (!next) {
      const m = "请输入要改绑的 openid";
      setAcctErr(m);
      toast(m);
      return;
    }
    if (next === openid) {
      toast("openid 未变化");
      return;
    }
    act("/player/rebind", { id: acctId, openid: next }, "rebind", "已改绑到新的 openid");
  };

  const doTransfer = () => {
    const next = String(targetOpenid || "").trim();
    if (!next) {
      const m = "请输入接收数据的 openid";
      setAcctErr(m);
      toast(m);
      return;
    }
    act("/player/transfer", { id: acctId, openid: next }, "transfer", "旧号数据已转移给目标 openid", () => setAskTransfer(false));
  };

  if (loading && !data) {
    return h("div", { className: "xjl-card" }, h(Loading, { text: "读取玩家详情…" }));
  }
  if (!player) {
    return h(
      "div",
      { className: "xjl-card" },
      h(ErrLine, { text: err || "找不到该玩家" }),
      h("button", { type: "button", className: "xjl-btn xjl-ghost xjl-sm", onClick: () => load(false) }, "重试")
    );
  }

  const bag = (data && data.道具) || {};
  const logs = (data && data.最近管理) || [];

  return h(
    "div",
    { className: "xjl-detail" },
    h(
      "div",
      { className: "xjl-card" },
      h(
        "div",
        { className: "xjl-detail-head" },
        h(
          "div",
          null,
          h(
            "div",
            { className: "xjl-detail-name" },
            player.昵称 || "未命名",
            player.封禁 ? h("span", { className: "xjl-badge fail" }, "已封禁") : h("span", { className: "xjl-badge ok" }, "正常"),
            unbound ? h("span", { className: "xjl-badge warn" }, "已解绑") : null,
            curTitle ? h(RarityBadge, { rarity: curTitle.稀有度 }) : null,
            player.称号 ? h("span", { className: "xjl-badge plain" }, player.称号) : null,
            player.军衔 ? h("span", { className: "xjl-badge plain" }, player.军衔) : null,
            player.联盟 ? h("span", { className: "xjl-badge" }, player.联盟) : null
          ),
          h("div", { className: "xjl-detail-sub", title: openid }, "openid：" + (openid || "—"))
        ),
        h("button", { type: "button", className: "xjl-btn xjl-sm", onClick: onClose }, "关闭")
      ),
      h(
        "div",
        { className: "xjl-attr-grid", style: { marginTop: 12 } },
        ATTR_DEFS.map((def) => {
          const label = def[0];
          let v;
          for (let i = 1; i < def.length; i++) {
            const raw = player[def[i]];
            if (raw !== undefined && raw !== null) {
              v = raw;
              break;
            }
          }
          const isNum = typeof v === "number";
          return h(
            "div",
            { className: "xjl-attr", key: label },
            h("div", { className: "k" }, label),
            h("div", { className: "v", title: String(v === undefined || v === null ? "—" : v) }, isNum ? fmt(v) : v === undefined || v === null || v === "" ? "—" : String(v))
          );
        })
      )
    ),
    h(EntryPanel, { player: player }),
    h(
      "div",
      { className: "xjl-card" },
      h(
        "h3",
        null,
        "账号与身份",
        unbound ? h("span", { className: "xjl-badge warn" }, "已解绑") : h("span", { className: "xjl-badge ok" }, "已绑定")
      ),
      h(
        "div",
        { className: "xjl-idgrid" },
        h(
          "div",
          { className: "xjl-idrow" },
          h("span", { className: "k" }, "玩家编号"),
          h("span", { className: "v", title: playerNumber }, playerNumber ? "#" + playerNumber : "—"),
          playerNumber ? h(CopyBtn, { text: playerNumber, toast: toast }) : null
        ),
        h(
          "div",
          { className: "xjl-idrow" },
          h("span", { className: "k" }, "openid"),
          h("span", { className: "v xjl-mono", title: openid }, openid ? shortId(openid) : "—"),
          openid ? h(CopyBtn, { text: openid, toast: toast }) : null
        ),
        h(
          "div",
          { className: "xjl-idrow" },
          h("span", { className: "k" }, "定制称号"),
          h(
            "span",
            { className: "v", style: { display: "flex", alignItems: "center", gap: 6 } },
            curTitle ? h(RarityBadge, { rarity: curTitle.稀有度 }) : null,
            customTitle || "无定制称号"
          )
        ),
        sysTitles
          ? h(
              "div",
              { className: "xjl-idrow" },
              h("span", { className: "k" }, "系统称号"),
              h(
                "span",
                { className: "v", style: { display: "block", whiteSpace: "normal" } },
                h(TitleChips, { items: sysTitles })
              )
            )
          : null,
        h(
          "div",
          { className: "xjl-idrow" },
          h("span", { className: "k" }, "绑定状态"),
          h("span", { className: "v" }, unbound ? "已解绑 · 旧号数据保留" : "已绑定当前 openid")
        )
      ),
      h(
        "div",
        { className: "xjl-block" },
        h("div", { className: "xjl-block-title" }, "修改编号", h("span", { className: "xjl-hint" }, "1 ~ 999999999，不能与其他玩家重复")),
        h(
          "div",
          { className: "xjl-form-row", style: { marginTop: 0 } },
          h(
            "label",
            { className: "xjl-field" },
            "新编号",
            h("input", {
              className: "xjl-input",
              style: { width: 150 },
              inputMode: "numeric",
              maxLength: 9,
              value: numInput,
              placeholder: "如 10086",
              onChange: (e) => setNumInput(String(e.target.value || "").replace(/[^\d]/g, "")),
              onKeyDown: (e) => {
                if (e.key === "Enter") saveNumber();
              }
            })
          ),
          h("button", { type: "button", className: "xjl-btn xjl-primary", onClick: saveNumber, disabled: busy === "number" }, busy === "number" ? "保存中…" : "保存编号")
        )
      ),
      h(
        "div",
        { className: "xjl-block" },
        h(
          "div",
          { className: "xjl-block-title" },
          "定制称号",
          h("span", { className: "xjl-hint" }, "主人发放 · 无加成 · 每人 1 个")
        ),
        h(
          "div",
          { className: "xjl-form-row", style: { marginTop: 0 } },
          h(
            "label",
            { className: "xjl-field", style: { flex: "1 1 240px" } },
            "称号内容",
            h("input", {
              className: "xjl-input",
              style: { flex: 1, minWidth: 0 },
              value: titleInput,
              maxLength: 24,
              placeholder: "输入任意称号文字",
              onChange: (e) => setTitleInput(e.target.value),
              onKeyDown: (e) => {
                if (e.key === "Enter") saveTitle();
              }
            })
          ),
          h("button", { type: "button", className: "xjl-btn xjl-primary", onClick: saveTitle, disabled: busy === "title" }, busy === "title" ? "保存中…" : "保存"),
          h("button", { type: "button", className: "xjl-btn", onClick: clearTitle, disabled: busy === "title" || !customTitle }, "清除")
        ),
        h("p", { className: "xjl-hint" }, "定制称号是自由文本，不再受称号表限制（称号一览仅作效果参考）；与系统称号共存，互不覆盖。")
      ),
      sysTitles
        ? h(
            "div",
            { className: "xjl-block" },
            h(
              "div",
              { className: "xjl-block-title" },
              "系统称号",
              h("span", { className: "xjl-badge plain" }, sysTitles.length + " 个"),
              h("span", { className: "xjl-hint" }, "只读")
            ),
            h(TitleChips, { items: sysTitles }),
            h("p", { className: "xjl-hint" }, "系统称号带战斗加成，由系统按条件自动发放，网页端不提供编辑入口。")
          )
        : null,
      h(
        "div",
        { className: "xjl-block" },
        h("div", { className: "xjl-block-title" }, "改绑 openid", h("span", { className: "xjl-hint" }, "把该编号的数据改绑到新的 openid")),
        h(
          "div",
          { className: "xjl-form-row", style: { marginTop: 0 } },
          h(
            "label",
            { className: "xjl-field", style: { flex: "1 1 240px" } },
            "openid",
            h("input", {
              className: "xjl-input",
              style: { flex: 1, minWidth: 0 },
              value: openidInput,
              placeholder: "粘贴新的完整 openid",
              onChange: (e) => setOpenidInput(e.target.value),
              onKeyDown: (e) => {
                if (e.key === "Enter") doRebind();
              }
            })
          ),
          h("button", { type: "button", className: "xjl-btn xjl-primary", onClick: doRebind, disabled: busy === "rebind" }, busy === "rebind" ? "改绑中…" : "保存改绑")
        ),
        h("p", { className: "xjl-hint" }, "目标 openid 已有其他账号时会失败，请先解绑目标账号再改绑。")
      ),
      h(
        "div",
        { className: "xjl-block" },
        h(
          "div",
          { className: "xjl-block-title" },
          "转移旧号数据",
          unbound ? h("span", { className: "xjl-badge warn" }, "可转移") : h("span", { className: "xjl-badge plain" }, "需先解绑")
        ),
        h(
          "div",
          { className: "xjl-form-row", style: { marginTop: 0 } },
          h(
            "label",
            { className: "xjl-field", style: { flex: "1 1 240px" } },
            "目标 openid",
            h("input", {
              className: "xjl-input",
              style: { flex: 1, minWidth: 0 },
              value: targetOpenid,
              placeholder: "接收数据的 openid",
              disabled: !unbound,
              onChange: (e) => setTargetOpenid(e.target.value),
              onKeyDown: (e) => {
                if (e.key === "Enter" && unbound) setAskTransfer(true);
              }
            })
          ),
          h(
            "button",
            { type: "button", className: "xjl-btn xjl-ghost", onClick: () => setAskTransfer(true), disabled: !unbound || busy === "transfer" },
            busy === "transfer" ? "转移中…" : "转移数据"
          )
        ),
        h(
          "p",
          { className: "xjl-hint" },
          unbound
            ? "把该旧号的数据整份复制给目标 openid；目标若已有账号会失败，需先解绑目标账号。"
            : "只有「已解绑」的旧号才能转移数据，请先解绑当前账号。"
        )
      ),
      h(
        "div",
        { className: "xjl-block" },
        h("div", { className: "xjl-block-title" }, "解绑账号", h("span", { className: "xjl-badge fail" }, "危险操作")),
        h(
          "div",
          { className: "xjl-form-row", style: { marginTop: 0 } },
          h(
            "button",
            { type: "button", className: "xjl-btn xjl-danger", onClick: () => setAskUnbind(true), disabled: unbound || busy === "unbind" },
            unbound ? "当前已解绑" : busy === "unbind" ? "解绑中…" : "解绑账号"
          )
        ),
        h("p", { className: "xjl-hint" }, "解绑后该用户可用原 openid 开新号；旧号数据保留，可在此查看、改绑或转移给别的 openid。")
      ),
      h(ErrLine, { text: acctErr })
    ),
    h(
      "div",
      { className: "xjl-card" },
      h("h3", null, "编辑属性"),
      h(
        "div",
        { className: "xjl-form-row", style: { marginTop: 0 } },
        h(
          "label",
          { className: "xjl-field" },
          "字段",
          h(
            "select",
            { className: "xjl-select", value: field, onChange: (e) => setField(e.target.value) },
            fields.map((f) => h("option", { key: f, value: f }, f))
          )
        ),
        h(
          "label",
          { className: "xjl-field" },
          "数值",
          h("input", {
            className: "xjl-input",
            type: "number",
            step: "1",
            style: { width: 130 },
            value: value,
            placeholder: "未记录",
            onChange: (e) => setValue(e.target.value),
            onKeyDown: (e) => {
              if (e.key === "Enter") save();
            }
          })
        ),
        h("button", { type: "button", className: "xjl-btn xjl-primary", onClick: save, disabled: busy === "field" }, busy === "field" ? "保存中…" : "保存")
      ),
      h("p", { className: "xjl-hint" }, "可编辑字段由插件定义（共 " + fields.length + " 项）；部分字段未在玩家对象中返回，显示为「—」仍可直接赋值。")
    ),
    h(
      "div",
      { className: "xjl-card" },
      h("h3", null, "背包道具"),
      h(
        "div",
        { className: "xjl-items" },
        Object.keys(bag).length === 0
          ? h("span", { className: "xjl-hint", style: { margin: 0 } }, "暂无道具数据")
          : Object.keys(bag)
              .sort((a, b) => Number(bag[b]) - Number(bag[a]))
              .map((name) =>
                h(
                  "span",
                  { className: "xjl-item" + (Number(bag[name]) > 0 ? " has" : " zero"), key: name, title: name },
                  name,
                  h("b", null, fmt(bag[name]))
                )
              )
      ),
      h(
        "div",
        { className: "xjl-form-row" },
        h(
          "label",
          { className: "xjl-field" },
          "道具",
          items.length
            ? h(
                "select",
                { className: "xjl-select", value: item, onChange: (e) => setItem(e.target.value) },
                items.map((it) => h("option", { key: it, value: it }, it))
              )
            : h("input", {
                className: "xjl-input",
                style: { width: 130 },
                value: item,
                placeholder: "道具名",
                onChange: (e) => setItem(e.target.value)
              })
        ),
        h(
          "label",
          { className: "xjl-field" },
          "数量",
          h("input", {
            className: "xjl-input",
            type: "number",
            step: "1",
            min: "1",
            style: { width: 96 },
            value: count,
            onChange: (e) => setCount(e.target.value)
          })
        ),
        h("button", { type: "button", className: "xjl-btn xjl-primary", onClick: () => give(1), disabled: busy === "item" }, "发放"),
        h("button", { type: "button", className: "xjl-btn xjl-danger", onClick: () => give(-1), disabled: busy === "item" }, "扣除")
      ),
      h("p", { className: "xjl-hint" }, "数量为正整数；「扣除」会按负数调用接口，余额不足时的表现由插件规则决定。")
    ),
    h(
      "div",
      { className: "xjl-card" },
      h(
        "div",
        { className: "xjl-detail-head", style: { marginBottom: 8 } },
        h("h3", { style: { margin: 0 } }, "最近管理记录"),
        h(
          "div",
          { style: { display: "flex", gap: 8 } },
          h(
            "button",
            { type: "button", className: "xjl-btn xjl-sm " + (player.封禁 ? "xjl-primary" : "xjl-danger"), onClick: toggleBan, disabled: busy === "ban" },
            busy === "ban" ? "处理中…" : player.封禁 ? "解除封禁" : "封禁玩家"
          ),
          h("button", { type: "button", className: "xjl-btn xjl-sm xjl-danger", onClick: () => setAskReset(true), disabled: busy === "reset" }, "重置玩家")
        )
      ),
      logs.length
        ? h(
            "div",
            { className: "xjl-list" },
            logs.map((lg, i) =>
              h(
                "div",
                { className: "xjl-log-row", key: i },
                h(
                  "div",
                  { className: "xjl-log-top" },
                  h("span", null, lg.时间 || "—"),
                  h("span", { className: "xjl-log-who" }, lg.操作者 || "系统")
                ),
                h("div", { className: "xjl-log-text" }, lg.内容 || "")
              )
            )
          )
        : h(Empty, { text: "暂无管理记录" })
    ),
    h(Confirm, {
      open: askReset,
      title: "重置玩家数据",
      message: "将把「" + (player.昵称 || player.编号) + "」的全部可编辑属性恢复为初始值，背包道具不受影响。此操作不可撤销，确认继续？",
      confirmText: "确认重置",
      busy: busy === "reset",
      onCancel: () => setAskReset(false),
      onConfirm: doReset
    }),
    h(Confirm, {
      open: askUnbind,
      title: "解绑账号",
      message:
        "即将解绑「" + (player.昵称 || "未命名") + "（#" + (playerNumber || "—") + "）」。\n\n" +
        "解绑后该用户可用原 openid 开新号；旧号数据保留，可在此查看、改绑或转移给别的 openid。\n" +
        "此操作会立即生效，确认继续？",
      confirmText: "确认解绑",
      busy: busy === "unbind",
      onCancel: () => setAskUnbind(false),
      onConfirm: doUnbind
    }),
    h(Confirm, {
      open: askTransfer,
      title: "转移旧号数据",
      message:
        "将把旧号「" + (player.昵称 || "未命名") + "（#" + (playerNumber || "—") + "）」的数据整份复制给 openid：" +
        (targetOpenid || "（未填写）") +
        "。\n若目标已有账号会失败，需先解绑目标账号。确认继续？",
      confirmText: "确认转移",
      busy: busy === "transfer",
      onCancel: () => setAskTransfer(false),
      onConfirm: doTransfer
    })
  );
}

function Players({ api, meta, toast }) {
  const rawFields = meta && Array.isArray(meta.字段) && meta.字段.length ? meta.字段 : ["等级", "经验", "星羽", "存款", "星核", "贡献", "攻击力", "血量", "血量上限", "暴击", "闪避", "转生", "强化"];
  const fields = useMemo(() => normalizeFields(rawFields), [rawFields]);
  const items = meta && Array.isArray(meta.道具) ? meta.道具 : [];
  const [titles] = useTitles(api);

  const [q, setQ] = useState("");
  const [sort, setSort] = useState("战力");
  const [list, setList] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [sel, setSel] = useState(null);
  const [page, setPage] = useState(1);          // 3.3.20：本地分页
  const 每页 = 50;

  const load = useCallback(
    (kw, st, quiet) => {
      if (!quiet) setLoading(true);
      setErr("");
      return api
        .get("/players", { q: kw, sort: st, limit: 1000 })
        .then((d) => {
          setList((d && d.list) || []);
          setTotal(Number(d && d.total) || 0);
          setPage(1);
        })
        .catch((e) => setErr(e && e.message ? e.message : String(e)))
        .finally(() => setLoading(false));
    },
    [api]
  );

  useEffect(() => {
    const t = setTimeout(() => {
      load(q, sort, false);
    }, q ? 320 : 0);
    return () => clearTimeout(t);
  }, [q, sort, load]);

  const patch = useCallback((updated) => {
    if (!updated) return;
    setList((prev) => prev.map((x) => (x.id === updated.id ? Object.assign({}, x, updated) : x)));
  }, []);

  const refresh = useCallback(() => {
    load(q, sort, true);
  }, [load, q, sort]);

  const selectId = useCallback((nextId) => {
    setSel(nextId || null);
    load(q, sort, true);
  }, [load, q, sort]);

  const rarityOf = useMemo(() => {
    const map = {};
    (titles || []).forEach((t) => {
      if (t && t.名) map[String(t.名)] = String(t.稀有度 || "");
    });
    return map;
  }, [titles]);

  const sortOptions = ["战力", "等级", "星羽", "星核", "存款", "贡献", "经验", "转生", "强化"];

  return h(
    "section",
    null,
    h(PageHead, { title: "玩家管理", sub: "搜索玩家后可修改属性、发放道具、管理编号称号与账号绑定、封禁或重置" }),
    h(
      "div",
      { className: "xjl-toolbar" },
      h(
        "label",
        { className: "xjl-field", style: { flex: "1 1 220px", minWidth: 180, maxWidth: 420 } },
        "搜索",
        h("input", {
          className: "xjl-input",
          style: { flex: 1, minWidth: 0 },
          value: q,
          placeholder: "昵称 / 编号 / openid",
          onChange: (e) => setQ(e.target.value)
        })
      ),
      h(
        "label",
        { className: "xjl-field" },
        "排序",
        h(
          "select",
          { className: "xjl-select", value: sort, onChange: (e) => setSort(e.target.value) },
          sortOptions.map((s) => h("option", { key: s, value: s }, s))
        )
      ),
      h("span", { className: "xjl-hint", style: { margin: 0 } }, "共 " + fmt(total) + " 位" + (total > list.length ? "（最多载入 " + fmt(list.length) + " 位）" : "")),
      h("button", { type: "button", className: "xjl-btn xjl-ghost xjl-sm", onClick: () => load(q, sort, false), disabled: loading }, loading ? "加载中…" : "刷新")
    ),
    h(
      "div",
      { className: "xjl-players" },
      h(
        "div",
        { className: "xjl-card", style: { padding: 10 } },
        loading && list.length === 0
          ? h(Loading, null)
          : list.length === 0
            ? h(Empty, { text: q ? "没有匹配的玩家" : "暂无玩家数据" })
            : responsiveTable(
h(
                  "table",
                  { className: "xjl-table min" },
                  h(
                    "thead",
                    null,
                    h(
                      "tr",
                      null,
                      ["编号", "昵称", "等级", "战力", "星羽", "存款", "星核", "称号", "状态"].map((c, i) =>
                        h("th", { key: c, style: i >= 2 && i <= 6 ? { textAlign: "right" } : undefined }, c)
                      )
                    )
                  ),
                  h(
                    "tbody",
                    null,
                    list.slice((page - 1) * 每页, page * 每页).map((p) => {
                      const sys = systemTitlesOf(p) || [];
                      return h(
                        "tr",
                        {
                          key: p.id,
                          className: "clickable" + (sel === p.id ? " active" : ""),
                          onClick: () => setSel(p.id)
                        },
                        h("td", { className: "xjl-num" }, p.编号 === undefined ? "—" : p.编号),
                        h(
                          "td",
                          { title: String(p.id || "") },
                          h(
                            "div",
                            { style: { display: "flex", flexDirection: "column", lineHeight: 1.25 } },
                            h("span", null, p.昵称 || "未命名"),
                            h("span", { className: "xjl-mono" }, shortId(p.id))
                          )
                        ),
                        h("td", { className: "xjl-num" }, fmt(p.等级)),
                        h("td", { className: "xjl-num" }, fmt(p.战力)),
                        h("td", { className: "xjl-num" }, fmt(p.星羽)),
                        h("td", { className: "xjl-num" }, fmt(p.存款)),
                        h("td", { className: "xjl-num" }, fmt(p.星核)),
                        h(
                          "td",
                          null,
                          h(
                            "span",
                            { style: { display: "inline-flex", gap: 5, flexWrap: "wrap", alignItems: "center" } },
                            p.称号
                              ? h(
                                  "span",
                                  {
                                    className: "xjl-badge",
                                    style: (() => {
                                      const tone = rarityTone(rarityOf[p.称号]);
                                      return { background: tone[0], color: tone[1] };
                                    })()
                                  },
                                  p.称号
                                )
                              : null,
                            sys.map((t, i) =>
                              h(
                                "span",
                                {
                                  className: "xjl-badge plain",
                                  key: "s" + i,
                                  title: "系统称号：" + t.名,
                                  style: t.稀有度 ? (() => {
                                    const tone = rarityTone(t.稀有度);
                                    return { background: tone[0], color: tone[1] };
                                  })() : undefined
                                },
                                t.名
                              )
                            ),
                            !p.称号 && !sys.length ? h("span", { className: "xjl-mono" }, "—") : null
                          )
                        ),
                        h(
                          "td",
                          null,
                          h(
                            "span",
                            { style: { display: "inline-flex", gap: 5, flexWrap: "wrap" } },
                            p.封禁 ? h("span", { className: "xjl-badge fail" }, "封禁") : null,
                            p.已解绑 ? h("span", { className: "xjl-badge warn" }, "已解绑") : null,
                            !p.封禁 && !p.已解绑 ? h("span", { className: "xjl-badge ok" }, "正常") : null
                          )
                        )
                      );
                    })
                  )
                ), {  }),
        // 3.3.20：分页条（每页 50 位）
        list.length > 每页
          ? h(
              "div",
              { className: "xjl-pager", style: { display: "flex", alignItems: "center", gap: 8, justifyContent: "center", padding: "10px 0 2px", flexWrap: "wrap" } },
              h("button", { type: "button", className: "xjl-btn xjl-sm", disabled: page <= 1, onClick: () => setPage((p) => Math.max(1, p - 1)) }, "上一页"),
              h("span", { className: "xjl-hint" }, "第 " + page + " / " + Math.max(1, Math.ceil(list.length / 每页)) + " 页"),
              h("button", { type: "button", className: "xjl-btn xjl-sm", disabled: page >= Math.ceil(list.length / 每页), onClick: () => setPage((p) => Math.min(Math.ceil(list.length / 每页), p + 1)) }, "下一页")
            )
          : null,
        h(ErrLine, { text: err })
      ),
      sel
        ? h(PlayerDetail, {
            key: sel,
            api: api,
            id: sel,
            fields: fields,
            items: items,
            titles: titles,
            toast: toast,
            onChanged: patch,
            onRefresh: refresh,
            onSelectId: selectId,
            onClose: () => setSel(null)
          })
        : h(
            "div",
            { className: "xjl-card" },
            h("h3", null, "玩家详情"),
            h(Empty, { text: "点击左侧任意玩家查看属性、背包与管理记录" })
          )
    )
  );
}

function Rankings({ api, toast }) {
  const [sort, setSort] = useState("战力");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const opts = ["战力", "等级", "星羽", "星核", "今日经验", "转生"];

  const load = useCallback(() => {
    setLoading(true);
    setErr("");
    api
      .get("/rankings", { sort: sort, limit: 50 })
      .then((d) => setData(d || null))
      .catch((e) => {
        const msg = e && e.message ? e.message : String(e);
        setErr(msg);
        toast(msg);
      })
      .finally(() => setLoading(false));
  }, [api, sort, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const list = (data && data.list) || [];
  const cols = ["等级", "战力", "星羽", "星核", "存款", "今日经验", "转生"];

  return h(
    "section",
    null,
    h(PageHead, { title: "排行榜", sub: "按不同指标查看全服前 50 名" }),
    h(
      "div",
      { className: "xjl-toolbar" },
      h(
        "div",
        { className: "xjl-seg" },
        opts.map((o) =>
          h("button", { key: o, type: "button", className: sort === o ? "active" : "", onClick: () => setSort(o) }, o)
        )
      ),
      h("button", { type: "button", className: "xjl-btn xjl-ghost xjl-sm", onClick: load, disabled: loading }, loading ? "加载中…" : "刷新")
    ),
    h(
      "div",
      { className: "xjl-card", style: { padding: 10 } },
      loading && list.length === 0
        ? h(Loading, null)
        : list.length === 0
          ? h(Empty, { text: "暂无排行数据" })
          : h(
              "div",
              null,
              /* 3.3.36：桌面表格 + 手机/平板卡片（仿仪表盘单列卡片流，防止排行榜窄屏挤压） */
              h(
                "div",
                { className: "xjl-table-wrap xjl-table-view", style: { maxHeight: "68vh" } },
                h(
                  "table",
                  { className: "xjl-table min" },
                  h(
                    "thead",
                    null,
                    h(
                      "tr",
                      null,
                      h("th", { style: { width: 56 } }, "排名"),
                      h("th", null, "昵称"),
                      h("th", null, "编号"),
                      cols.map((c) =>
                        h("th", { key: c, style: { textAlign: "right" } }, c)
                      )
                    )
                  ),
                  h(
                    "tbody",
                    null,
                    list.map((p, i) =>
                      h(
                        "tr",
                        { key: p.id || i },
                        h("td", { className: "xjl-num", style: { color: i < 3 ? "#0f766e" : undefined, fontWeight: i < 3 ? 700 : 400 } }, i + 1),
                        h("td", { title: String(p.id || "") }, p.昵称 || "未命名"),
                        h("td", { className: "xjl-mono" }, p.编号 === undefined ? "—" : p.编号),
                        cols.map((c) =>
                          h("td", { key: c, className: "xjl-num", style: c === sort ? { color: "#0f766e", fontWeight: 700 } : undefined }, fmt(p[c]))
                        )
                      )
                    )
                  )
                )
              ),
              h(
                "div",
                { className: "xjl-cardlist" },
                list.map((p, i) =>
                  h(
                    "div",
                    { className: "xjl-cardlist-item" + (i < 3 ? " top3" : ""), key: p.id || i },
                    h("div", { className: "xjl-cardlist-title" },
                      h("span", { className: "xjl-cardlist-no" }, "#" + (i + 1)),
                      h("strong", null, p.昵称 || "未命名")),
                    h("div", { className: "xjl-cardlist-grid" },
                      h("div", { className: "xjl-cardlist-cell" }, h("span", { className: "xjl-cardlist-k" }, "编号"), h("span", { className: "xjl-cardlist-v" }, p.编号 === undefined ? "—" : p.编号)),
                      cols.map((c) =>
                        h("div", { className: "xjl-cardlist-cell", key: c }, h("span", { className: "xjl-cardlist-k" }, c), h("span", { className: "xjl-cardlist-v" }, fmt(p[c])))
                      )
                    )
                  )
                )
              )
            ),
      h(ErrLine, { text: err })
    )
  );
}

// BOSS / 玩家词条徽章：数值型键不带 %，其余按百分比两位小数；字段缺失时不渲染
const ENTRY_NUMERIC = { 攻击力: 1, 防御力: 1, 生命: 1, 血量: 1 };

function entryBadges(bag) {
  if (!bag || typeof bag !== "object") return null;
  const keys = Object.keys(bag).filter((k) => bag[k] !== undefined && bag[k] !== null && bag[k] !== "");
  if (!keys.length) return null;
  return h(
    "div",
    { className: "xjl-entry-badges" },
    keys.map((k) => {
      const n = Number(bag[k]);
      const text = Number.isFinite(n) ? (ENTRY_NUMERIC[k] ? fmt(Math.round(n)) : n.toFixed(2) + "%") : String(bag[k]);
      return h("span", { className: "xjl-ebadge", key: k, title: k + "：" + text }, k, h("b", null, text));
    })
  );
}

function Dungeons({ api, toast }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");

  const load = useCallback(() => {
    setLoading(true);
    setErr("");
    api
      .get("/dungeons")
      .then((d) => setData(d || null))
      .catch((e) => {
        const msg = e && e.message ? e.message : String(e);
        setErr(msg);
        toast(msg);
      })
      .finally(() => setLoading(false));
  }, [api, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const list = (data && data.list) || [];
  const normal = list.filter((d) => Number(d.编号) < 200);
  const boss = list.filter((d) => Number(d.编号) >= 200);
  const cols = ["编号", "名称", "等级", "战力", "血量", "伤害", "防御", "暴击率", "暴伤", "技能伤害", "冷却", "需币", "需花", "经验", "星羽", "星核", "掉率", "专属武器", "专属护甲"];
  const bossCols = cols.concat(["词条"]);
  const isTextCol = (c) => c === "名称" || c === "专属武器" || c === "专属护甲" || c === "词条";

  const table = (rows, title, hint, useCols) => {
    const theCols = useCols || cols;
    return h(
      "div",
      { className: "xjl-card", style: { padding: 10 } },
      h("h3", { style: { padding: "4px 4px 0" } }, title, h("span", { className: "xjl-badge plain" }, rows.length + " 项")),
      hint ? h("p", { className: "xjl-hint", style: { margin: "0 4px 8px" } }, hint) : null,
      rows.length === 0
        ? h(Empty, { text: "暂无数据" })
        : responsiveTable(
h(
              "table",
              { className: "xjl-table wide" },
              h(
                "thead",
                null,
                h(
                  "tr",
                  null,
                  theCols.map((c) => h("th", { key: c, style: isTextCol(c) ? undefined : { textAlign: "right" } }, c))
                )
              ),
              h(
                "tbody",
                null,
                rows.map((d) =>
                  h(
                    "tr",
                    { key: d.编号 },
                    theCols.map((c) => {
                      if (c === "词条") {
                        const badges = entryBadges(d.词条);
                        return h("td", { key: c }, badges || h("span", { className: "xjl-mono" }, "—"));
                      }
                      const v = d[c];
                      const text = isTextCol(c) ? (v === "" || v === undefined || v === null ? "—" : String(v)) : fmt(v);
                      return h("td", { key: c, className: isTextCol(c) ? undefined : "xjl-num" }, text);
                    })
                  )
                )
              )
            ), {  })
    );
  };

  return h(
    "section",
    null,
    h(PageHead, { title: "副本数据", sub: "副本与 BOSS 配置、掉落与冷却" }),
    h(
      "div",
      { className: "xjl-toolbar" },
      h("span", { className: "xjl-hint", style: { margin: 0 } }, "数据为插件内置配置，仅供查阅"),
      h("button", { type: "button", className: "xjl-btn xjl-ghost xjl-sm", onClick: load, disabled: loading }, loading ? "加载中…" : "刷新")
    ),
    loading && list.length === 0 ? h(Loading, null) : null,
    h(ErrLine, { text: err }),
    data && data.保底
      ? h(
          "div",
          { className: "xjl-stats" },
          h(Stat, { label: "普通 BOSS 保底", value: fmt(data.保底.普通次数), hint: "次数 · 爆率 " + String(data.保底.普通爆率) }),
          h(Stat, { label: "传说 BOSS 保底", value: fmt(data.保底.传说次数), hint: "次数 · 爆率 " + String(data.保底.传说爆率) })
        )
      : null,
    list.length ? table(normal, "副本", "编号小于 200 的普通副本") : null,
    list.length ? table(boss, "BOSS", "编号 200 及以上的 BOSS 副本；词条按段位由简单到难，后端未下发时该列显示 —", bossCols) : null
  );
}

function TitlesPanel({ titles, err }) {
  const list = Array.isArray(titles) ? titles : [];
  return h(
    "div",
    { className: "xjl-card", style: { padding: 10 } },
    h("h3", { style: { padding: "4px 4px 0" } }, "称号一览", h("span", { className: "xjl-badge plain" }, list.length + " 个")),
    h("p", { className: "xjl-hint", style: { margin: "0 4px 8px" } }, "系统称号由系统自动发放（只读）；主人的「定制称号」在玩家详情「账号与身份」里自由填写。稀有度仅用于展示。"),
    err ? h(ErrLine, { text: err }) : null,
    list.length === 0
      ? h(Empty, { text: "暂无称号数据" })
      : responsiveTable(
h(
            "table",
            { className: "xjl-table min" },
            h(
              "thead",
              null,
              h(
                "tr",
                null,
                h("th", { style: { width: 120 } }, "称号"),
                h("th", { style: { width: 92 } }, "稀有度"),
                h("th", null, "效果"),
                h("th", null, "说明")
              )
            ),
            h(
              "tbody",
              null,
              list.map((t, i) =>
                h(
                  "tr",
                  { key: String(t.名 || "t") + i },
                  h("td", null, h("span", { className: "xjl-title-name" }, String(t.名 || "—"))),
                  h("td", null, h(RarityBadge, { rarity: t.稀有度 })),
                  h("td", null, h(EffectTags, { effect: t.效果 })),
                  h("td", { className: "xjl-wrap", style: { color: "#64748b" } }, String(t.说明 || "—"))
                )
              )
            )
          ), {  })
  );
}

function Multiplier({ api, toast }) {
  const [data, setData] = useState(null);
  const [val, setVal] = useState(1);
  const [text, setText] = useState("1.0");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [ask, setAsk] = useState(false);
  const [titles, titleErr] = useTitles(api);

  const load = useCallback(() => {
    setLoading(true);
    setErr("");
    api
      .get("/server")
      .then((d) => {
        const raw = Number(d && d.倍率);
        const n = Number.isFinite(raw) && raw > 0 ? Math.round(raw * 10) / 10 : 1;
        setData(d || null);
        setVal(n);
        setText(n.toFixed(1));
      })
      .catch((e) => {
        const m = e && e.message ? e.message : String(e);
        setErr(m);
        toast(m);
      })
      .finally(() => setLoading(false));
  }, [api, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const setNum = (v) => {
    let n = Number(v);
    if (!Number.isFinite(n)) return;
    n = Math.round(n * 10) / 10;
    if (n < 1) n = 1;
    if (n > 2) n = 2;
    setVal(n);
    setText(n.toFixed(1));
  };

  const typeNum = (s) => {
    setText(s);
    const n = Number(s);
    if (s !== "" && Number.isFinite(n) && n >= 1 && n <= 2) setVal(Math.round(n * 10) / 10);
  };

  const commitNum = () => {
    const n = Number(text);
    if (!Number.isFinite(n)) {
      setText(val.toFixed(1));
      return;
    }
    setNum(n);
  };

  const save = () => {
    const v = Math.round(Number(val) * 10) / 10;
    const valid = Number.isFinite(v) && (v === 1 || (v >= 1.1 && v <= 2));
    if (!valid) {
      const m = "倍率只能是 1.0（关闭）或 1.1 ~ 2.0";
      setErr(m);
      toast(m);
      return;
    }
    setBusy(true);
    setAsk(false);
    api
      .post("/server/multiplier", { 倍率: v })
      .then((d) => {
        const raw = Number(d && d.倍率);
        const n = Number.isFinite(raw) ? Math.round(raw * 10) / 10 : v;
        setData((prev) => Object.assign({}, prev || {}, { 倍率: n, 倍率生效时间: (d && d.倍率生效时间) || new Date().toLocaleString("zh-CN") }));
        setVal(n);
        setText(n.toFixed(1));
        toast(n > 1 ? "全服倍率已设为 ×" + n.toFixed(1) + "，将于结算时生效" : "已关闭全服奖励加成");
        load();
      })
      .catch((e) => toast(e && e.message ? e.message : String(e)))
      .finally(() => setBusy(false));
  };

  const quick = [1, 1.2, 1.5, 2];
  const active = !!(data && Number(data.倍率) > 1);
  const applyAt = (data && data.倍率生效时间) || "未记录";
  const note = (data && data.倍率说明) || "作用于所有玩家的副本 / BOSS / 天下楼结算奖励（经验、星羽、金币、星核、掉落数量）。";

  return h(
    "section",
    null,
    h(PageHead, { title: "全服倍率", sub: "统一调整全服结算奖励倍率，保存后于下一次结算生效" }),
    h(
      "div",
      { className: "xjl-toolbar" },
      h("span", { className: "xjl-hint", style: { margin: 0 } }, "范围 1.0（关闭）~ 2.0，步进 0.1"),
      h("button", { type: "button", className: "xjl-btn xjl-ghost xjl-sm", onClick: load, disabled: loading || busy }, loading ? "加载中…" : "刷新")
    ),
    loading && !data ? h(Loading, null) : null,
    h(ErrLine, { text: err }),
    h(
      "div",
      { className: "xjl-card" },
      h("h3", null, "当前倍率", active ? h("span", { className: "xjl-badge ok" }, "生效中") : h("span", { className: "xjl-badge plain" }, "未开启")),
      h(
        "div",
        { className: "xjl-mult" },
        h(
          "div",
          { className: "xjl-mult-big" + (val > 1 ? "" : " off") },
          "×" + val.toFixed(1),
          h("small", null, val > 1 ? "全服奖励" : "无加成")
        ),
        h(
          "div",
          { className: "xjl-mult-slider" },
          h("input", {
            type: "range",
            className: "xjl-slider",
            min: 1,
            max: 2,
            step: 0.1,
            value: val,
            "aria-label": "全服倍率",
            onChange: (e) => setNum(e.target.value)
          }),
          h(
            "div",
            { className: "xjl-mult-marks" },
            h("span", null, "×1.0"),
            h("span", null, "×1.5"),
            h("span", null, "×2.0")
          )
        ),
        h(
          "label",
          { className: "xjl-field" },
          "倍率",
          h("input", {
            className: "xjl-input",
            type: "number",
            step: "0.1",
            min: "1",
            max: "2",
            style: { width: 88 },
            value: text,
            onChange: (e) => typeNum(e.target.value),
            onBlur: commitNum
          })
        )
      ),
      h(
        "div",
        { className: "xjl-form-row" },
        h(
          "div",
          { className: "xjl-seg" },
          quick.map((q) =>
            h(
              "button",
              {
                key: q,
                type: "button",
                className: Math.abs(val - q) < 0.001 ? "active" : "",
                onClick: () => setNum(q)
              },
              "×" + q.toFixed(1)
            )
          )
        ),
        h(
          "button",
          { type: "button", className: "xjl-btn xjl-primary", onClick: () => setAsk(true), disabled: busy || !data },
          busy ? "保存中…" : "保存倍率"
        )
      ),
      h("p", { className: "xjl-hint" }, note),
      h("p", { className: "xjl-hint" }, "上次生效时间：" + applyAt)
    ),
    h(
      "div",
      { className: "xjl-stats", style: { marginTop: 12 } },
      h(Stat, { label: "当前倍率", value: "×" + val.toFixed(1), hint: val > 1 ? "结算奖励已加成" : "未开启加成" }),
      h(Stat, { label: "作用范围", value: "全服", hint: "副本 / BOSS / 天下楼" }),
      h(Stat, { label: "生效时机", value: "结算时", hint: "保存后下一次结算生效" })
    ),
    h(TitlesPanel, { titles: titles, err: titleErr }),
    h(Confirm, {
      open: ask,
      title: "确认修改全服倍率",
      message:
        (val > 1
          ? "全服奖励 ×" + val.toFixed(1) + " 将于结算时生效。"
          : "保存后关闭全服奖励加成（×1.0）。") +
        "\n作用于所有玩家的副本 / BOSS / 天下楼结算奖励（经验、星羽、金币、星核、掉落数量）。",
      confirmText: "确认保存",
      busy: busy,
      onCancel: () => setAsk(false),
      onConfirm: save
    })
  );
}

function Owners({ api, meta, toast }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState("");
  const [askRemove, setAskRemove] = useState("");

  const load = useCallback(() => {
    setLoading(true);
    setErr("");
    api
      .get("/owners")
      .then((d) => setData(d || null))
      .catch((e) => setErr(e && e.message ? e.message : String(e)))
      .finally(() => setLoading(false));
  }, [api]);

  useEffect(() => {
    load();
  }, [load]);

  const act = (id, action) => {
    const target = String(id || "").trim();
    if (!target) {
      toast("请输入 openid");
      return;
    }
    setBusy(action + ":" + target);
    api
      .post("/owners", { id: target, action: action })
      .then((d) => {
        if (d) setData({ 最高权限者: d.最高权限者, 主人: d.主人 || [] });
        setAskRemove("");
        if (action === "add") setInput("");
        toast(action === "add" ? "已添加主人" : "已移除主人");
      })
      .catch((e) => {
        setAskRemove("");
        toast(e && e.message ? e.message : String(e));
      })
      .finally(() => setBusy(""));
  };

  const high = (data && data.最高权限者) || (meta && meta.最高权限者) || "";
  const owners = (data && data.主人) || [];

  return h(
    "section",
    null,
    h(PageHead, { title: "主人管理", sub: "最高权限者与主人名单，可增删普通主人" }),
    h(
      "div",
      { className: "xjl-grid2" },
      h(
        "div",
        { className: "xjl-card" },
        h("h3", null, "最高权限者"),
        h(
          "div",
          { className: "xjl-owner-row" },
          h("span", { className: "xjl-owner-id", title: high }, high || "未配置"),
          h("span", { className: "xjl-badge" }, "不可移除")
        ),
        h("p", { className: "xjl-hint" }, "最高权限者由插件配置决定，网页端仅展示，不能在此增删。")
      ),
      h(
        "div",
        { className: "xjl-card" },
        h("h3", null, "主人列表", h("span", { className: "xjl-badge plain" }, owners.length + " 位")),
        h(
          "div",
          { className: "xjl-form-row", style: { marginTop: 0, marginBottom: 10 } },
          h(
            "label",
            { className: "xjl-field", style: { flex: "1 1 240px" } },
            "openid",
            h("input", {
              className: "xjl-input",
              style: { flex: 1, minWidth: 0 },
              value: input,
              placeholder: "粘贴完整 openid",
              onChange: (e) => setInput(e.target.value),
              onKeyDown: (e) => {
                if (e.key === "Enter") act(input, "add");
              }
            })
          ),
          h("button", { type: "button", className: "xjl-btn xjl-primary", onClick: () => act(input, "add"), disabled: busy.indexOf("add") === 0 }, "添加主人")
        ),
        loading && !data
          ? h(Loading, null)
          : owners.length === 0
            ? h(Empty, { text: "暂无其他主人" })
            : h(
                "div",
                { className: "xjl-list" },
                owners.map((id) =>
                  h(
                    "div",
                    { className: "xjl-owner-row", key: id },
                    h("span", { className: "xjl-owner-id", title: id }, id),
                    h(
                      "button",
                      { type: "button", className: "xjl-btn xjl-sm xjl-danger", onClick: () => setAskRemove(id), disabled: busy === "remove:" + id },
                      "移除"
                    )
                  )
                )
              ),
        h(ErrLine, { text: err })
      )
    ),
    h(Confirm, {
      open: !!askRemove,
      title: "移除主人",
      message: "确认将 openid " + askRemove + " 从主人名单中移除？移除后该用户将失去管理权限。",
      confirmText: "确认移除",
      busy: busy === "remove:" + askRemove,
      onCancel: () => setAskRemove(""),
      onConfirm: () => act(askRemove, "remove")
    })
  );
}

function Logs({ api, toast }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  // 2.9.3：常驻公告（每条回复「响应用时」下方的灰字，留空关闭）
  const [sticky, setSticky] = useState("");
  const [stickyBusy, setStickyBusy] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    setErr("");
    api
      .get("/logs")
      .then((d) => setData(d || null))
      .catch((e) => setErr(e && e.message ? e.message : String(e)))
      .finally(() => setLoading(false));
    api
      .get("/config")
      .then((d) => setSticky(String((d && d.配置 && d.配置["常驻公告"]) || "")))
      .catch(() => { /* 读不到就保持原值 */ });
  }, [api]);

  useEffect(() => {
    load();
  }, [load]);

  const stickyLines = (() => {
    const s = String(sticky || "").replace(/\r\n?/g, "\n").trim();
    return s ? s.split("\n").length : 0;
  })();

  const saveSticky = () => {
    const s = String(sticky || "").replace(/\r\n?/g, "\n");
    if (stickyLines > 5) {
      toast("常驻公告最多 5 行（当前 " + stickyLines + " 行）");
      return;
    }
    setStickyBusy(true);
    api
      .post("/announce/sticky", { 文本: s })
      .then((d) => {
        setSticky(String((d && d.常驻公告) || ""));
        toast(s.trim() ? "常驻公告已保存" : "常驻公告已关闭");
      })
      .catch((e) => toast(e && e.message ? e.message : String(e)))
      .finally(() => setStickyBusy(false));
  };

  const publish = () => {
    const s = String(text || "").trim();
    if (!s) {
      toast("公告内容不能为空");
      return;
    }
    setBusy(true);
    api
      .post("/announce", { text: s })
      .then((d) => {
        setData((prev) => (prev ? Object.assign({}, prev, { 公告: d && d.公告 ? d.公告 : prev.公告 }) : prev));
        setText("");
        toast("公告已发布");
        load();
      })
      .catch((e) => toast(e && e.message ? e.message : String(e)))
      .finally(() => setBusy(false));
  };

  const logs = (data && data.日志) || [];
  const notices = (data && data.公告) || [];

  return h(
    "section",
    null,
    h(PageHead, { title: "日志与公告", sub: "最近 50 条管理日志与全服公告" }),
    h(
      "div",
      { className: "xjl-grid2" },
      h(
        "div",
        { className: "xjl-card", style: { padding: 10 } },
        h("h3", { style: { padding: "4px 4px 0" } }, "管理日志", h("span", { className: "xjl-badge plain" }, logs.length + " 条")),
        loading && !data
          ? h(Loading, null)
          : logs.length === 0
            ? h(Empty, { text: "暂无管理日志" })
            : responsiveTable(
h(
                  "table",
                  { className: "xjl-table min" },
                  h("thead", null, h("tr", null, h("th", { style: { width: 132 } }, "时间"), h("th", { style: { width: 88 } }, "操作者"), h("th", null, "内容"))),
                  h(
                    "tbody",
                    null,
                    logs.map((lg, i) =>
                      h(
                        "tr",
                        { key: i },
                        h("td", { className: "xjl-mono" }, lg.时间 || "—"),
                        h("td", null, lg.操作者 || "系统"),
                        h("td", { className: "xjl-wrap" }, lg.内容 || "")
                      )
                    )
                  )
                ), {  }),
        h(ErrLine, { text: err })
      ),
      h(
        "div",
        { className: "xjl-card" },
        h("h3", null, "发布公告"),
        h("textarea", {
          className: "xjl-input",
          rows: 5,
          value: text,
          placeholder: "输入要推送给全服玩家的公告内容",
          onChange: (e) => setText(e.target.value)
        }),
        h(
          "div",
          { className: "xjl-form-row" },
          h("button", { type: "button", className: "xjl-btn xjl-primary", onClick: publish, disabled: busy }, busy ? "发布中…" : "发布公告"),
          h("button", { type: "button", className: "xjl-btn", onClick: () => setText(""), disabled: busy || !text }, "清空")
        ),
        h("h3", { style: { marginTop: 16 } }, "历史公告", h("span", { className: "xjl-badge plain" }, notices.length + " 条")),
        notices.length === 0
          ? h(Empty, { text: "暂无公告" })
          : h(
              "div",
              { className: "xjl-list", style: { maxHeight: 300 } },
              notices.map((n, i) =>
                h(
                  "div",
                  { className: "xjl-log-row", key: i },
                  h("div", { className: "xjl-log-top" }, h("span", null, n.时间 || "—")),
                  h("div", { className: "xjl-log-text" }, n.内容 || "")
                )
              )
            )
      ),
      h(
        "div",
        { className: "xjl-card" },
        h("h3", null, "常驻公告", h("span", { className: "xjl-badge plain" }, stickyLines + "/5 行")),
        h("p", { className: "xjl-hint", style: { margin: "0 4px 8px" } },
          "以灰色字显示在每条回复的「响应用时」下方。支持换行，最多 5 行（超出不保存），留空即关闭。"),
        h("textarea", {
          className: "xjl-input",
          rows: 5,
          value: sticky,
          placeholder: "例如：\n加群 123456789 领福利\n每晚 8 点开团本\n（留空 = 关闭常驻公告）",
          onChange: (e) => setSticky(e.target.value)
        }),
        h(
          "div",
          { className: "xjl-form-row" },
          h("button", { type: "button", className: "xjl-btn xjl-primary", onClick: saveSticky, disabled: stickyBusy }, stickyBusy ? "保存中…" : "保存常驻公告"),
          h("button", { type: "button", className: "xjl-btn", onClick: () => setSticky(""), disabled: stickyBusy || !sticky }, "清空（关闭）"),
          h("span", { className: "xjl-hint" }, sticky.trim() ? "当前已开启" : "当前已关闭（留空即关闭）")
        )
      )
    )
  );
}

function Settings({ api, toast }) {
  const [conf, setConf] = useState(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  // 3.1.8：GitHub API 令牌 —— 输入值单独存，不回显已保存的明文
  const [令牌输入, set令牌输入] = useState("");
  const [令牌可见, set令牌可见] = useState(false);
  const [令牌状态, set令牌状态] = useState({ 已设置: false, 展示: "" });
  const [令牌busy, set令牌busy] = useState(false);
  const [令牌结果, set令牌结果] = useState("");
  const [sharp, setSharp] = useState(null);   // 3.3.39：只读检测宿主 sharp

  const load = useCallback(() => {
    setLoading(true);
    setErr("");
    api
      .get("/config")
      .then((d) => {
        setConf((d && d.配置) || {});
        set令牌状态({
          已设置: !!(d && d.GitHub令牌已设置),
          展示: String((d && d.GitHub令牌展示) || "")
        });
      })
      .catch((e) => setErr(e && e.message ? e.message : String(e)))
      .finally(() => setLoading(false));
  }, [api]);

  useEffect(() => {
    load();
  }, [load]);

  // 3.3.39：只读检测宿主 sharp 是否可用
  useEffect(() => {
    api.get("/sharp").then((d) => setSharp(d || null)).catch(() => setSharp(null));
  }, [api]);

  const set = (k, v) => setConf((prev) => Object.assign({}, prev || {}, { [k]: v }));

  const save = () => {
    if (!conf) return;
    setBusy(true);
    api
      .post("/config", {
        图片渲染: !!conf.图片渲染,
        渲染模式: String(conf.渲染模式 || ""),
        调试: !!conf.调试,
        备注: String(conf.备注 || "")
      })
      .then((d) => {
        if (d && d.配置) setConf(d.配置);
        toast("配置已保存");
      })
      .catch((e) => toast(e && e.message ? e.message : String(e)))
      .finally(() => setBusy(false));
  };

  // 保存令牌（空 = 清除）
  const saveToken = () => {
    const v = String(令牌输入 || "").trim();
    if (v && !/^gh[pousr]_[A-Za-z0-9]{20,}$/.test(v)) {
      set令牌结果("❌ 格式不对：GitHub 令牌应以 ghp_ 或 github_pat_ 开头");
      return;
    }
    set令牌busy(true);
    set令牌结果("");
    api
      .post("/config", { GitHub令牌: v })
      .then((d) => {
        const 展示 = d && d.GitHub令牌已设置
          ? String(d.GitHub令牌展示 || "")
          : (v ? v.slice(0, 4) + "…" + v.slice(-4) : "");
        set令牌状态({ 已设置: !!(d && d.GitHub令牌已设置) || !!v, 展示: 展示 });
        set令牌输入("");
        set令牌可见(false);
        set令牌结果(v ? "✅ 已保存，额度提升到 5000 次/小时" : "🧹 已清除令牌，回到匿名 60 次/小时");
        toast(v ? "Token 已保存" : "Token 已清除");
      })
      .catch((e) => set令牌结果("❌ 保存失败：" + (e && e.message ? e.message : String(e))))
      .finally(() => set令牌busy(false));
  };

  const modes = ["markdown", "text", "image"];

  return h(
    "section",
    null,
    h(PageHead, { title: "设置", sub: "图片渲染与调试开关" }),
    loading && !conf
      ? h(Loading, null)
      : h(
          "div",
          { className: "xjl-grid2" },
          h(
            "div",
            { className: "xjl-card" },
            h("h3", null, "插件配置"),
            h(
              "div",
              { className: "xjl-switch-row", style: { marginTop: 0 } },
              h("div", null, h("div", { className: "k" }, "图片渲染"), h("div", { className: "d" }, "关闭后部分功能只返回纯文本")),
              h("button", {
                type: "button",
                className: "xjl-switch" + (conf && conf.图片渲染 ? " on" : ""),
                onClick: () => set("图片渲染", !(conf && conf.图片渲染)),
                "aria-label": "切换图片渲染"
              })
            ),
            h(
              "div",
              { className: "xjl-switch-row" },
              h("div", null, h("div", { className: "k" }, "调试模式"), h("div", { className: "d" }, "输出更详细的运行日志")),
              h("button", {
                type: "button",
                className: "xjl-switch" + (conf && conf.调试 ? " on" : ""),
                onClick: () => set("调试", !(conf && conf.调试)),
                "aria-label": "切换调试模式"
              })
            ),
            h(
              "div",
              { className: "xjl-switch-row", style: { alignItems: "flex-start" } },
              h("div", null, h("div", { className: "k" }, "渲染模式"), h("div", { className: "d" }, "控制消息内容的解析方式")),
              h(
                "select",
                {
                  className: "xjl-select",
                  value: (conf && conf.渲染模式) || "markdown",
                  onChange: (e) => set("渲染模式", e.target.value)
                },
                modes
                  .concat(conf && conf.渲染模式 && modes.indexOf(conf.渲染模式) < 0 ? [conf.渲染模式] : [])
                  .map((m) => h("option", { key: m, value: m }, m))
              )
            ),
            h("h3", { style: { marginTop: 16 } }, "备注"),
            h("textarea", {
              className: "xjl-input",
              rows: 4,
              value: (conf && conf.备注) || "",
              placeholder: "给其他管理员的备注信息",
              onChange: (e) => set("备注", e.target.value)
            }),
            h(
              "div",
              { className: "xjl-form-row" },
              h("button", { type: "button", className: "xjl-btn xjl-primary", onClick: save, disabled: busy }, busy ? "保存中…" : "保存配置"),
              h("button", { type: "button", className: "xjl-btn", onClick: load, disabled: busy }, "重新读取")
            ),
            h(ErrLine, { text: err }),
            // ---- 3.1.8：GitHub API Token ----
            h("h3", { style: { marginTop: 18 } }, "GitHub API Token"),
            h(
              "div",
              { style: { display: "flex", gap: 8, alignItems: "center" } },
              h("input", {
                className: "xjl-input",
                type: 令牌可见 ? "text" : "password",
                placeholder: 令牌状态.已设置 ? "已保存 " + 令牌状态.展示 + "（留空不动，输入新的可替换）" : "ghp_… 粘贴你的 GitHub Token",
                value: 令牌输入,
                onChange: (e) => set令牌输入(e.target.value),
                style: { flex: 1, minWidth: 0 }
              }),
              h(
                "button",
                {
                  type: "button",
                  className: "xjl-btn xjl-ghost xjl-sm",
                  title: 令牌可见 ? "隐藏" : "显示",
                  onClick: () => set令牌可见(!令牌可见)
                },
                令牌可见 ? "隐藏" : "显示"
              ),
              h(
                "button",
                { type: "button", className: "xjl-btn xjl-primary", onClick: saveToken, disabled: 令牌busy },
                令牌busy ? "保存中…" : "保存"
              ),
              令牌状态.已设置
                ? h(
                    "button",
                    { type: "button", className: "xjl-btn xjl-ghost xjl-sm", onClick: () => { set令牌输入(""); saveToken(); }, disabled: 令牌busy },
                    "清除"
                  )
                : null
            ),
            h(
              "p",
              { className: "xjl-hint", style: { marginTop: 8 } },
              "去 ",
              h("a", { href: "https://github.com/settings/tokens", target: "_blank", rel: "noreferrer" }, "github.com/settings/tokens"),
              " 新建 Token（需 public_repo / Read-only 权限）。",
              h("br"),
              "不填时匿名额度 60 次/小时；填了提升到 5000 次/小时。令牌只存本机、只用于查版本。"
            ),
            令牌结果 ? h("p", { className: "xjl-hint", style: { marginTop: 6 } }, 令牌结果) : null
          ),
          h(
            "div",
            { className: "xjl-card" },
            h("h3", null, "图片渲染（宿主 sharp）"),
            h(
              "div",
              { className: "xjl-kv" },
              h("div", null, h("span", null, "检测状态"), h("b", null, sharp === null ? "检测中…" : (sharp.可用 ? "✅ 宿主已提供" : "⚠️ 未检测到"))),
              h("div", null, h("span", null, "版本"), h("b", null, (sharp && sharp.版本) || "—"))
            ),
            h(
              "p",
              { className: "xjl-hint", style: { marginTop: 8 } },
              sharp && sharp.可用
                ? "宿主 sharp 可用，图片渲染正常。插件不再单独安装 sharp。"
                : "图片渲染依赖宿主自带的 sharp。未检测到时会自动降级为纯文本输出；请在宿主（机器兔控制台）的插件运行环境 / 依赖管理中安装 sharp 后刷新本页。"
            )
          )
        )
  );
}

// ====================== 登录门与改密界面 ======================
function PasswordChecklist({ value }) {
  const v = String(value || "");
  return h(
    "div",
    { className: "xjl-check" },
    PWD_RULES.map((r) => {
      const ok = r[1](v);
      return h("span", { key: r[0], className: ok ? "ok" : "" }, (ok ? "✓" : "○") + " " + r[0]);
    })
  );
}

function LoginView({ apiBase, getFetch, onLogin }) {
  const [pwd, setPwd] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const submit = () => {
    if (busy) return;
    const p = String(pwd || "");
    if (!p) {
      setErr("请输入密码");
      return;
    }
    setBusy(true);
    setErr("");
    requestLogin(apiBase, getFetch, p)
      .then((r) => {
        writeAuth(r.token, r.expiresAt);
        // 后端给了「需改密」标志就按它来；没给则按「当前密码等于初始密码」兜底
        onLogin(!!(r.needChange || p === INITIAL_PASSWORD));
      })
      .catch((e) => setErr(e && e.message ? e.message : "后端未就绪，请稍后再试"))
      .finally(() => setBusy(false));
  };

  return h(
    "div",
    { className: "xjl-auth-shell" },
    h(
      "form",
      {
        className: "xjl-auth-card",
        onSubmit: (e) => {
          e.preventDefault();
          submit();
        }
      },
      h("div", { className: "xjl-auth-brand" }, h("span", { className: "xjl-mark" }, "星甲娱乐"), h("small", null, "player console · 登录")),
      h(
        "label",
        null,
        "管理密码",
        h("input", {
          className: "xjl-input",
          type: "password",
          autoComplete: "current-password",
          value: pwd,
          autoFocus: true,
          placeholder: "请输入控制台密码",
          disabled: busy,
          onChange: (e) => setPwd(e.target.value)
        })
      ),
      h("div", { style: { margin: "-4px 0 10px", color: "#f59e0b", fontSize: "12px" } }, "初始密码：12345678（登录后请立即修改）"),
      h("button", { type: "submit", className: "xjl-btn xjl-primary", disabled: busy }, busy ? "登录中…" : "登录"),
      h(ErrLine, { text: err }),
      h("p", { className: "xjl-hint" }, "初始密码 12345678，首次登录后必须修改；连续输错 3 次会锁定当前 IP 24 小时。")
    )
  );
}

function ChangePasswordView({ apiBase, getFetch, forced, onDone, onCancel }) {
  const [oldPwd, setOld] = useState(forced ? INITIAL_PASSWORD : "");
  const [pwd, setPwd] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const issues = pwdIssues(pwd);
  const same = pwd.length > 0 && pwd === confirm;
  const canSubmit = !busy && issues.length === 0 && same && String(oldPwd).length > 0;

  const submit = () => {
    if (!canSubmit) return;
    setBusy(true);
    setErr("");
    requestChangePassword(apiBase, getFetch, oldPwd, pwd)
      .then(() => onDone())
      .catch((e) => setErr(e && e.message ? e.message : "修改失败，请稍后再试"))
      .finally(() => setBusy(false));
  };

  return h(
    "form",
    {
      className: "xjl-auth-card",
      onSubmit: (e) => {
        e.preventDefault();
        submit();
      }
    },
    h("div", { className: "xjl-auth-brand" }, h("span", { className: "xjl-mark" }, "修改密码"), h("small", null, forced ? "首次登录必须修改密码" : "change password")),
    h(
      "label",
      null,
      "旧密码",
      h("input", {
        className: "xjl-input",
        type: "password",
        autoComplete: "current-password",
        value: oldPwd,
        autoFocus: true,
        disabled: busy,
        onChange: (e) => setOld(e.target.value)
      })
    ),
    h(
      "label",
      null,
      "新密码",
      h("input", {
        className: "xjl-input",
        type: "password",
        autoComplete: "new-password",
        value: pwd,
        disabled: busy,
        onChange: (e) => setPwd(e.target.value)
      })
    ),
    h(PasswordChecklist, { value: pwd }),
    h(
      "label",
      null,
      "确认新密码",
      h("input", {
        className: "xjl-input",
        type: "password",
        autoComplete: "new-password",
        value: confirm,
        disabled: busy,
        onChange: (e) => setConfirm(e.target.value)
      })
    ),
    confirm && !same ? h(ErrLine, { text: "两次输入的密码不一致" }) : null,
    h(ErrLine, { text: err }),
    h(
      "div",
      { style: { display: "flex", gap: 8, justifyContent: "flex-end" } },
      forced
        ? null
        : h(
            "button",
            {
              type: "button",
              className: "xjl-btn",
              onClick: onCancel,
              disabled: busy
            },
            "取消"
          ),
      h("button", { type: "submit", className: "xjl-btn xjl-primary", disabled: !canSubmit }, busy ? "提交中…" : "确认修改")
    ),
    forced ? h("p", { className: "xjl-hint" }, "当前仍在使用初始密码，修改完成前无法进入控制台。") : null
  );
}

// ====================== 扩展面板（后端字段缺失时自动隐藏对应内容） ======================
function kvRowsFrom(obj, skip) {
  const src = obj && typeof obj === "object" ? obj : {};
  const out = [];
  for (const k of Object.keys(src)) {
    if (skip && skip.indexOf(k) >= 0) continue;
    const v = src[k];
    if (v === undefined || v === null || typeof v === "object") continue;
    out.push([k, typeof v === "number" ? fmt(v) : String(v)]);
  }
  return out;
}

function kvCard(title, rows, badge) {
  if (!rows || !rows.length) return null;
  return h(
    "div",
    { className: "xjl-card" },
    h("h3", null, title, badge ? h("span", { className: "xjl-badge warn" }, badge) : null),
    h("div", { className: "xjl-kv" }, rows.map((r, i) => h("div", { key: r[0] + i }, h("span", null, r[0]), h("b", null, r[1]))))
  );
}

// 通用表格：列名取自前几行数据的键并集；对象值显示 —；cap 控制行数上限
/* 3.3.37 通用响应式表格：把已有的 table 虚拟节点自动派生一份卡片视图。
 * 不改动各表格的业务 JSX —— 读取 thead 列名 + tbody 每行 td 的内容（保留原有
 * React 节点/徽章/按钮），生成「仿仪表盘」的单列卡片流。桌面显示表格、≤860px 显示卡片。
 * @param tableVNode h("table",...) 生成的虚拟节点
 * @param opts { titleCol: 列名 -> 作为卡片标题; maxHeight: 表格高度 }
 */
function responsiveTable(tableVNode, opts) {
  const o = opts || {};
  // 3.4.1：React 元素的子节点在 props.children，不在 element.children！
  // 之前读 vnode.children 永远为空 → 所有表格的卡片视图全空（玩家/排行/日志等手机端空白）。
  // 同时 map() 会产生嵌套数组，需要递归扁平化。
  const kidsOf = (vnode) => flat(vnode && vnode.props && vnode.props.children);
  // 3.5.4：单子节点必须是 [arr] 而不是 [] —— React 里 h("th",null,"股票") / h("td",null,值)
  // 的 props.children 是**单个** string/vnode（不是数组）。旧写法把它们全丢掉 →
  // 手机卡片列名退化成「列N」、值全空（桌面表格不受影响，因为不走这段派生逻辑）。
  const flat = (arr) => (Array.isArray(arr) ? arr : [arr]).reduce((out, x) => {
    if (Array.isArray(x)) out.push(...flat(x));
    else if (x !== null && x !== undefined && x !== false) out.push(x);
    return out;
  }, []);
  const kids = kidsOf(tableVNode);
  const thead = kids.find((x) => x && x.type === "thead");
  const tbody = kids.find((x) => x && x.type === "tbody");
  const headRow = thead && kidsOf(thead)[0];
  const cols = flat(headRow && headRow.props && headRow.props.children).map((th, i) => {
    const c = flat(th && th.props && th.props.children).find((x) => typeof x === "string");
    return c || "列" + (i + 1);
  });
  const rows = kidsOf(tbody).filter((x) => x && x.type === "tr");
  // 标题列优先级：显式指定 > 常见名称列 > 第2列 > 第1列
  const 名称列 = ["昵称", "称号", "股票", "名称", "名", "玩家", "角色", "用户"];
  let titleIdx = cols.indexOf(o.titleCol) >= 0 ? cols.indexOf(o.titleCol) : -1;
  if (titleIdx < 0) {
    for (const n of 名称列) { const k = cols.indexOf(n); if (k >= 0) { titleIdx = k; break; } }
  }
  if (titleIdx < 0) titleIdx = Math.min(1, Math.max(0, cols.length - 1));
  return h(
    "div",
    null,
    h("div", { className: "xjl-table-wrap xjl-table-view", style: { maxHeight: o.maxHeight || "62vh" } }, tableVNode),
    h(
      "div",
      { className: "xjl-cardlist" },
      rows.map((tr, i) => {
        const tds = kidsOf(tr).filter((x) => x && x.type === "td");
        const title = tds[titleIdx] && kidsOf(tds[titleIdx]).length ? kidsOf(tds[titleIdx]) : "#" + (i + 1);
        return h(
          "div",
          { className: "xjl-cardlist-item" + (i < 3 ? " top3" : ""), key: tr.key || i },
          h("div", { className: "xjl-cardlist-title" },
            h("span", { className: "xjl-cardlist-no" }, "#" + (i + 1)),
            h("strong", null, title)),
          h(
            "div",
            { className: "xjl-cardlist-grid" },
            tds.map((td, j) =>
              j === titleIdx ? null : h(
                "div", { className: "xjl-cardlist-cell", key: j },
                h("span", { className: "xjl-cardlist-k" }, cols[j] || "列" + (j + 1)),
                h("span", { className: "xjl-cardlist-v" }, kidsOf(td))
              )
            ).filter(Boolean)
          )
        );
      })
    )
  );
}

function genericTable(rows, cap) {
  const list = (Array.isArray(rows) ? rows : []).slice(0, cap || 20);
  if (!list.length) return h(Empty, { text: "暂无数据" });
  const cols = [];
  const seen = {};
  for (const row of list.slice(0, 5)) {
    for (const k of Object.keys(row || {})) {
      if (!seen[k]) {
        seen[k] = true;
        cols.push(k);
      }
    }
  }
  const isText = (k) => k === "昵称" || k === "名称" || k === "openid" || k === "id";
  const 文本 = (v) => v === undefined || v === null || v === "" || typeof v === "object"
    ? "—" : typeof v === "number" ? fmt(v) : String(v);
  // 3.3.36：同一份数据渲染两套视图——桌面表格、手机/平板卡片（仿仪表盘单列卡片流）。
  // CSS 按断点切换显示，避免表格在窄屏被压成难以阅读的细列。
  return h(
    "div",
    null,
    h(
      "div",
      { className: "xjl-table-wrap xjl-table-view" },
      h(
        "table",
        { className: "xjl-table min" },
        h("thead", null, h("tr", null, cols.map((c) => h("th", { key: c, style: isText(c) ? undefined : { textAlign: "right" } }, c)))),
        h(
          "tbody",
          null,
          list.map((row, i) =>
            h(
              "tr",
              { key: i },
              cols.map((c) => h("td", { key: c, className: isText(c) ? undefined : "xjl-num" }, 文本(row ? row[c] : undefined)))
            )
          )
        )
      )
    ),
    h(
      "div",
      { className: "xjl-cardlist" },
      list.map((row, i) =>
        h(
          "div",
          { className: "xjl-cardlist-item", key: i },
          h("div", { className: "xjl-cardlist-title" }, h("span", { className: "xjl-cardlist-no" }, "#" + (i + 1)),
            h("strong", null, 文本(row && (row.昵称 || row.名称 || row.玩家 || row.id)))),
          h(
            "div",
            { className: "xjl-cardlist-grid" },
            cols.filter((c) => !(c === "昵称" || c === "名称")).map((c) =>
              h("div", { className: "xjl-cardlist-cell", key: c },
                h("span", { className: "xjl-cardlist-k" }, c),
                h("span", { className: "xjl-cardlist-v" }, 文本(row ? row[c] : undefined)))
            )
          )
        )
      )
    )
  );
}

// 玩法配置：GET /economy 返回什么展示什么（倍率 / 赌场赢输上限 / 农场参数…缺字段隐藏）
function EconomyPanel({ api }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  // 3.5.4：赌场每日赢/输上限可查看并修改（0 = 次日恢复每日随机值）
  const [赌场草, set赌场草] = useState(null);
  const [保存中, set保存中] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    setErr("");
    api
      .get("/economy")
      .then((d) => setData(d || null))
      .catch((e) => {
        setData(null);
        setErr(e && e.message ? e.message : String(e));
      })
      .finally(() => setLoading(false));
  }, [api]);

  useEffect(() => {
    load();
  }, [load]);

  // 3.5.4：保存赌场当日赢/输上限（0 = 恢复每日随机值）
  const 保存赌场 = () => {
    const d = 赌场草 || {};
    const 赢 = Math.max(0, Math.floor(Number(d.赢) || 0));
    const 输 = Math.max(0, Math.floor(Number(d.输) || 0));
    set保存中(true); setErr("");
    api.post("/config", { "赌场今日赢上限": 赢, "赌场今日输上限": 输 })
      .then(() => { setErr("赌场上限已保存（0 = 次日恢复随机）"); set赌场草(null); load(); })
      .catch((e) => setErr(e && e.message ? e.message : String(e)))
      .finally(() => set保存中(false));
  };

  const casino = data && typeof data.赌场 === "object" ? data.赌场 : null;
  const farm = data && typeof data.农场 === "object" ? data.农场 : null;
  const topRows = data ? kvRowsFrom(data, ["赌场", "农场"]) : [];
  const casinoRows = casino ? kvRowsFrom(casino) : [];
  const farmRows = farm ? kvRowsFrom(farm) : [];
  const hasAny = !!(topRows.length || casinoRows.length || farmRows.length);

  return h(
    "section",
    null,
    h(PageHead, { title: "玩法配置", sub: "全服倍率、赌场与农场参数（只读，具体上限由插件配置解锁）" }),
    h(
      "div",
      { className: "xjl-toolbar" },
      h("span", { className: "xjl-hint", style: { margin: 0 } }, "后端下发什么就展示什么，未下发的项自动隐藏"),
      h("button", { type: "button", className: "xjl-btn xjl-ghost xjl-sm", onClick: load, disabled: loading }, loading ? "加载中…" : "刷新")
    ),
    loading && !data ? h(Loading, null) : null,
    h(ErrLine, { text: err }),
    !loading && !hasAny ? h(Empty, { text: "后端暂未提供 /economy 接口，内容自动隐藏" }) : null,
    hasAny
      ? h(
          "div",
          { className: "xjl-grid2" },
          kvCard("通用参数", topRows),
          casinoRows.length ? h("div", { className: "xjl-card" },
            h("h3", null, "赌场", h("span", { className: "xjl-badge warn" }, "可修改")),
            h("div", { className: "xjl-kv" }, casinoRows.map((r, i) => h("div", { key: r[0] + i }, h("span", null, r[0]), h("b", null, r[1])))),
            h("div", { style: { marginTop: 10, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" } },
              h("span", { className: "xjl-hint", style: { margin: 0 } }, "今日赢上限"),
              h("input", { className: "xjl-input", type: "number", min: 0, style: { width: 120 },
                value: 赌场草 && 赌场草.赢 !== undefined ? 赌场草.赢 : (casino && casino.今日赢 !== undefined ? casino.今日赢 : 0),
                onChange: (e) => set赌场草(Object.assign({}, 赌场草 || {}, { 赢: e.target.value })) }),
              h("span", { className: "xjl-hint", style: { margin: 0 } }, "今日输上限"),
              h("input", { className: "xjl-input", type: "number", min: 0, style: { width: 120 },
                value: 赌场草 && 赌场草.输 !== undefined ? 赌场草.输 : (casino && casino.今日输 !== undefined ? casino.今日输 : 0),
                onChange: (e) => set赌场草(Object.assign({}, 赌场草 || {}, { 输: e.target.value })) }),
              h("button", { type: "button", className: "xjl-btn xjl-sm", onClick: 保存赌场, disabled: 保存中 }, 保存中 ? "保存中…" : "保存上限")
            ),
            h("p", { className: "xjl-hint", style: { marginTop: 8 } }, "0 = 使用每日随机值；设置当天生效，次日自动恢复随机。")
          ) : null,
          farmRows.length ? kvCard("农场参数", farmRows) : null
        )
      : null
  );
}

// 活跃统计：GET /activity（最近 24h），小时曲线 / 汇总数字 / 用户列表，缺啥隐藏
function ActivityPanel({ api }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");

  const load = useCallback(() => {
    setLoading(true);
    setErr("");
    api
      .get("/activity")
      .then((d) => setData(d || null))
      .catch((e) => {
        setData(null);
        setErr(e && e.message ? e.message : String(e));
      })
      .finally(() => setLoading(false));
  }, [api]);

  useEffect(() => {
    load();
  }, [load]);

  const hours = data && Array.isArray(data.小时) ? data.小时 : null;
  const stats = data ? kvRowsFrom(data, ["小时", "列表", "list", "用户", "users"]) : [];
  const list = data
    ? Array.isArray(data.列表)
      ? data.列表
      : Array.isArray(data.list)
        ? data.list
        : Array.isArray(data.用户)
          ? data.用户
          : []
    : [];

  return h(
    "section",
    null,
    h(PageHead, { title: "活跃统计", sub: "最近 24 小时全服活跃（后端未就绪时自动隐藏内容）" }),
    h(
      "div",
      { className: "xjl-toolbar" },
      h("span", { className: "xjl-hint", style: { margin: 0 } }, "仅统计最近 24 小时"),
      h("button", { type: "button", className: "xjl-btn xjl-ghost xjl-sm", onClick: load, disabled: loading }, loading ? "加载中…" : "刷新")
    ),
    loading && !data ? h(Loading, null) : null,
    h(ErrLine, { text: err }),
    stats.length
      ? h(
          "div",
          { className: "xjl-stats" },
          stats.slice(0, 8).map((r, i) => h(Stat, { key: r[0] + i, label: r[0], value: r[1] }))
        )
      : null,
    hours ? h("div", { className: "xjl-card", style: { marginTop: 12 } }, h("h3", null, "24 小时消息分布"), h(HourChart, { hours: hours })) : null,
    list.length
      ? h(
          "div",
          { className: "xjl-card", style: { padding: 10, marginTop: 12 } },
          h("h3", { style: { padding: "4px 4px 0" } }, "活跃用户", h("span", { className: "xjl-badge plain" }, list.length + " 条")),
          genericTable(list, 50)
        )
      : null,
    !loading && !stats.length && !hours && !list.length ? h(Empty, { text: "后端暂未提供 /activity 接口，内容自动隐藏" }) : null
  );
}

// 农场总览：GET /farm Top20 表格
function FarmPanel({ api }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");

  const load = useCallback(() => {
    setLoading(true);
    setErr("");
    api
      .get("/farm")
      .then((d) => setData(d || null))
      .catch((e) => {
        setData(null);
        setErr(e && e.message ? e.message : String(e));
      })
      .finally(() => setLoading(false));
  }, [api]);

  useEffect(() => {
    load();
  }, [load]);

  const list = data
    ? Array.isArray(data)
      ? data
      : Array.isArray(data.榜单)
        ? data.榜单
        : Array.isArray(data.list)
          ? data.list
          : Array.isArray(data.玩家)
            ? data.玩家
            : []
    : [];

  return h(
    "section",
    null,
    h(PageHead, { title: "农场总览", sub: "农场数据 Top 20（后端未就绪时自动隐藏内容）" }),
    h(
      "div",
      { className: "xjl-toolbar" },
      h("span", { className: "xjl-hint", style: { margin: 0 } }, "仅展示前 20 名"),
      h("button", { type: "button", className: "xjl-btn xjl-ghost xjl-sm", onClick: load, disabled: loading }, loading ? "加载中…" : "刷新")
    ),
    loading && !data ? h(Loading, null) : null,
    h(ErrLine, { text: err }),
    list.length
      ? h(
          "div",
          { className: "xjl-card", style: { padding: 10 } },
          h("h3", { style: { padding: "4px 4px 0" } }, "农场排行", h("span", { className: "xjl-badge plain" }, Math.min(list.length, 20) + " 名")),
          genericTable(list, 20)
        )
      : !loading
        ? h(Empty, { text: "后端暂未提供 /farm 接口，内容自动隐藏" })
        : null
  );
}

/* ============================================================
 * 3.3.20 控制台升级：会话消息（/chats /msgs /send /recall）
 * ============================================================ */
function MessagesPanel({ api, toast }) {
  const [dates, setDates] = useState([]);
  const [date, setDate] = useState("");
  const [chats, setChats] = useState([]);
  const [scope, setScope] = useState("group");
  const [chatId, setChatId] = useState("");
  const [msgs, setMsgs] = useState([]);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");

  const loadDates = useCallback(() => {
    api.get("/msg-dates").then((d) => {
      const arr = (d && d.日期表) || [];
      setDates(arr);
      setDate((cur) => cur || (arr[0] || ""));
    }).catch((e) => setErr(e && e.message ? e.message : String(e)));
  }, [api]);

  const loadChats = useCallback((d) => {
    if (!d) return;
    setLoading(true); setErr("");
    api.get("/chats", { date: d, limit: 100 }).then((r) => {
      setChats((r && r.list) || []);
    }).catch((e) => setErr(e && e.message ? e.message : String(e))).finally(() => setLoading(false));
  }, [api]);

  useEffect(() => { loadDates(); }, [loadDates]);
  useEffect(() => { if (date) loadChats(date); }, [date, loadChats]);

  const loadMsgs = (sid) => {
    setChatId(sid); setErr("");
    api.get("/msgs", { date: date, scope: scope, id: sid, limit: 200 }).then((r) => {
      setMsgs((r && r.list) || []);
    }).catch((e) => setErr(e && e.message ? e.message : String(e)));
  };

  const send = () => {
    if (!chatId || !text.trim()) { toast && toast("请选会话并填内容"); return; }
    setErr("");
    api.post("/send", { scope: scope, id: chatId, text: text.trim() }).then(() => {
      setText(""); toast && toast("已发送");
      setTimeout(() => loadMsgs(chatId), 500);
    }).catch((e) => setErr(e && e.message ? e.message : String(e)));
  };

  const recall = (mid) => {
    if (!chatId || !mid) return;
    if (typeof window !== "undefined" && !window.confirm("确认撤回这条消息？")) return;
    setErr("");
    api.post("/recall", { scope: scope, id: chatId, mid: mid }).then(() => {
      toast && toast("已撤回"); loadMsgs(chatId);
    }).catch((e) => setErr(e && e.message ? e.message : String(e)));
  };

  return h("div", null,
    h("div", { className: "xjl-card", style: { padding: 14, marginBottom: 12 } },
      h("div", { className: "xjl-section-title", style: { marginBottom: 10 } }, "▍会话查询"),
      h("div", { style: { display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" } },
        h("span", { className: "xjl-hint" }, "日期"),
        h("select", { className: "xjl-select", value: date, onChange: (e) => { setDate(e.target.value); setChatId(""); setMsgs([]); } },
          (dates.length ? dates : [date].filter(Boolean)).map((d) => h("option", { key: d, value: d }, d))
        ),
        h("button", { type: "button", className: "xjl-btn xjl-sm", onClick: () => { loadDates(); if (date) loadChats(date); } }, "刷新")
      )
    ),
    h("div", { className: "xjl-players", style: { gridTemplateColumns: "minmax(0,1fr) minmax(0,1.2fr)" } },
      h("div", { className: "xjl-card", style: { padding: 12 } },
        h("div", { className: "xjl-section-title", style: { marginBottom: 8 } }, "▍会话列表（" + chats.length + "）"),
        loading ? h(Loading, null) : chats.length === 0 ? h(Empty, { text: "该日期暂无会话记录" }) :
          h("div", { className: "xjl-im-list" },
            chats.map((c, i) => {
              const sc = c.scope || (c.群 ? "group" : "c2c");
              const id = c.id || c.openid || c.群 || c.用户 || "";
              const nm = c.名 || c.昵称 || c.群名 || (sc === "group" ? "群聊" : "私聊");
              const active = chatId === id && scope === sc;
              return h("button", {
                key: i, type: "button",
                className: "xjl-im-session" + (active ? " active" : ""),
                onClick: () => { setScope(sc); loadMsgs(id); }
              },
                h("span", { className: "xjl-im-session-ico" }, sc === "group" ? "👥" : "💬"),
                h("span", { className: "xjl-im-session-body" },
                  h("span", { className: "xjl-im-session-title" }, nm),
                  h("span", { className: "xjl-im-session-meta" },
                    h("span", { className: "xjl-im-type " + sc }, sc === "group" ? "群聊" : "私聊"),
                    h("span", null, shortId(id)),
                    c.条数 !== undefined ? h("span", null, c.条数 + " 条") : null
                  )
                )
              );
            })
          )
      ),
      h("div", { className: "xjl-card", style: { padding: 12, display: "flex", flexDirection: "column", minHeight: 320 } },
        h("div", { className: "xjl-section-title", style: { marginBottom: 8 } }, "▍消息记录" + (chatId ? "（" + (scope === "group" ? "群" : "私聊") + " " + shortId(chatId) + "）" : "")),
        h("div", { className: "xjl-im-msgs" },
          !chatId ? h(Empty, { text: "请先选择左侧会话" }) : msgs.length === 0 ? h(Empty, { text: "该会话暂无消息" }) :
            msgs.map((m, i) => {
              const out = m.方向 === "out" || m.自己 || m.out;
              const nm = m.用户 || m.昵称 || m.发送者 || (out ? "机器人" : "用户");
              const ts = Number(m.时间) || 0;
              const tm = ts ? new Date(ts).toLocaleString("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }) : (m.时间文本 || "");
              const mid = m.消息id || m.mid || m.id;
              return h("div", { key: i, className: "xjl-im-msg" + (out ? " out" : "") },
                h("div", { className: "xjl-im-av" }, String(nm).slice(0, 1)),
                h("div", { className: "xjl-im-msg-body" },
                  h("div", { className: "xjl-im-head" },
                    h("span", { className: "xjl-im-name" }, nm),
                    tm ? h("span", null, tm) : null
                  ),
                  h("div", { className: "xjl-im-bubble" }, m.内容 || m.content || m.text || ""),
                  mid ? h("button", { type: "button", className: "xjl-im-recall", onClick: () => recall(mid) }, "撤回") : null
                )
              );
            })
        ),
        h("div", { style: { display: "flex", gap: 8, marginTop: 10, alignItems: "center", flexWrap: "wrap" } },
          h("input", { className: "xjl-input", style: { flex: 1, minWidth: 160 }, value: text, onChange: (e) => setText(e.target.value), placeholder: chatId ? "输入要发送的内容…" : "请先选择会话", disabled: !chatId, onKeyDown: (e) => { if (e.key === "Enter") send(); } }),
          h("button", { type: "button", className: "xjl-btn xjl-primary", onClick: send, disabled: !chatId || !text.trim() }, "发送")
        )
      )
    ),
    h(ErrLine, { text: err })
  );
}

/* ============================================================
 * 3.3.20 控制台升级：系统管理（细分倍率/批量发奖/资金/股票/清理/开关）
 * ============================================================ */
function SystemPanel({ api, toast }) {
  const [rates, setRates] = useState(null);
  const [fund, setFund] = useState(null);
  const [stocks, setStocks] = useState([]);
  const [feature, setFeature] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  // 批量发奖表单
  const [筛, set筛] = useState("全部");
  const [发星羽, set发星羽] = useState("");
  const [发道具, set发道具] = useState("");
  const [发数量, set发数量] = useState("1");
  // 资金调整
  const [资金额, set资金额] = useState("");
  // 倍率草稿
  const [率草, set率草] = useState({});
  // 股票草稿
  const [股草, set股草] = useState({});

  const load = useCallback(() => {
    setErr("");
    api.get("/server/rates").then((d) => { setRates(d); const m = (d && d.倍率) || {}; set率草({ ...m }); })
      .catch((e) => setErr(e && e.message ? e.message : String(e)));
    api.get("/economy").then((d) => setFund(d)).catch(() => {});
    api.get("/stocks").then((d) => setStocks((d && d.股票) || [])).catch(() => {});
    api.post("/server/feature", {}).then((d) => setFeature(d)).catch(() => {});
  }, [api]);
  useEffect(() => { load(); }, [load]);

  const saveRates = () => {
    setBusy(true); setErr("");
    api.post("/server/rates", 率草).then((d) => { toast && toast(d && d.双倍活动 ? "已开启双倍活动" : "倍率已保存"); load(); })
      .catch((e) => setErr(e && e.message ? e.message : String(e))).finally(() => setBusy(false));
  };
  const grant = () => {
    if (!发星羽 && !发道具) { toast && toast("星羽和道具至少填一项"); return; }
    setBusy(true); setErr("");
    api.post("/players/grant-bulk", { 筛选: 筛, 星羽: Number(发星羽) || 0, 道具: 发道具, 数量: Number(发数量) || 1 })
      .then((d) => { toast && toast("已发放给 " + (d && d.人数 || 0) + " 人"); set发星羽(""); set发道具(""); })
      .catch((e) => setErr(e && e.message ? e.message : String(e))).finally(() => setBusy(false));
  };
  const adjustFund = () => {
    const v = Number(资金额); if (!v) { toast && toast("请输入非零金额"); return; }
    if (typeof window !== "undefined" && !window.confirm("确认" + (v > 0 ? "增加" : "扣除") + "世界资金 " + fmt(Math.abs(v)) + "？")) return;
    setBusy(true); setErr("");
    api.post("/economy/fund", { 金额: v }).then(() => { toast && toast("已调整"); set资金额(""); load(); })
      .catch((e) => setErr(e && e.message ? e.message : String(e))).finally(() => setBusy(false));
  };
  const saveStock = (it) => {
    const d = 股草[it.代码] || {};
    setBusy(true); setErr("");
    api.post("/stocks/bounds", { 股: it.代码, 上限: d.上 === undefined ? it.上限 : Number(d.上) || 0, 下限: d.下 === undefined ? it.下限 : Number(d.下) || 0 })
      .then(() => { toast && toast(it.名 + " 限额已保存"); load(); })
      .catch((e) => setErr(e && e.message ? e.message : String(e))).finally(() => setBusy(false));
  };
  const toggleFeature = () => {
    const 现在 = !!(feature && feature.开关 && feature.开关["赌场"]);
    setBusy(true); setErr("");
    api.post("/server/feature", { 功能: "赌场", 开: !现在 })
      .then(() => { toast && toast("赌场已" + (!现在 ? "开启" : "关闭")); load(); })
      .catch((e) => setErr(e && e.message ? e.message : String(e))).finally(() => setBusy(false));
  };
  const cleanup = (域) => {
    if (typeof window !== "undefined" && !window.confirm("确认清理" + 域 + "？此操作不可撤销。")) return;
    setBusy(true); setErr("");
    api.post("/system/cleanup", { 域: 域 }).then(() => { toast && toast("已清理 " + 域); })
      .catch((e) => setErr(e && e.message ? e.message : String(e))).finally(() => setBusy(false));
  };

  return h("div", null,
    h("div", { className: "xjl-card", style: { padding: 14, marginBottom: 12 } },
      h("div", { className: "xjl-section-title", style: { marginBottom: 10 } }, "▍细分倍率（实际生效 = 称号 × 全服 × 细分）"),
      rates && rates.倍率 ? h("div", { style: { display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(150px,1fr))", gap: 8 } },
        Object.keys(rates.倍率).map((k) => h("label", { key: k, className: "xjl-field" },
          k,
          h("input", { className: "xjl-input", type: "number", step: "0.1", min: "0.5", max: "5", style: { width: 70, marginLeft: 6 }, value: 率草[k] === undefined ? rates.倍率[k] : 率草[k], onChange: (e) => set率草(Object.assign({}, 率草, { [k]: e.target.value })) })
        ))
      ) : h(Loading, null),
      h("div", { style: { display: "flex", gap: 8, marginTop: 10, alignItems: "center", flexWrap: "wrap" } },
        h("button", { type: "button", className: "xjl-btn xjl-primary", onClick: saveRates, disabled: busy || !rates }, "保存倍率"),
        h("button", { type: "button", className: "xjl-btn", onClick: () => { const all = {}; Object.keys(rates ? rates.倍率 : {}).forEach((k) => all[k] = 2); set率草(all); }, disabled: !rates }, "填入双倍"),
        h("span", { className: "xjl-hint" }, rates && rates.说明 ? rates.说明 : "")
      )
    ),
    h("div", { className: "xjl-card", style: { padding: 14, marginBottom: 12 } },
      h("div", { className: "xjl-section-title", style: { marginBottom: 10 } }, "▍批量发奖励"),
      h("div", { style: { display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" } },
        h("span", { className: "xjl-hint" }, "筛选"),
        h("select", { className: "xjl-select", value: 筛, onChange: (e) => set筛(e.target.value) },
          ["全部", "等级:10", "信用:50"].map((s) => h("option", { key: s, value: s }, s))
        ),
        h("input", { className: "xjl-input", style: { width: 110 }, value: 发星羽, onChange: (e) => set发星羽(e.target.value), placeholder: "星羽数量" }),
        h("input", { className: "xjl-input", style: { width: 120 }, value: 发道具, onChange: (e) => set发道具(e.target.value), placeholder: "道具名（可选）" }),
        h("input", { className: "xjl-input", style: { width: 60 }, value: 发数量, onChange: (e) => set发数量(e.target.value), placeholder: "数量" }),
        h("button", { type: "button", className: "xjl-btn xjl-danger", onClick: grant, disabled: busy }, "发放")
      ),
      h("div", { className: "xjl-hint", style: { marginTop: 6 } }, "筛选支持：全部 / 等级:10（≥10级）/ 信用:50（≥50分）")
    ),
    h("div", { className: "xjl-card", style: { padding: 14, marginBottom: 12 } },
      h("div", { className: "xjl-section-title", style: { marginBottom: 10 } }, "▍世界资金 / 全服开关"),
      h("div", { style: { display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" } },
        h("span", { className: "xjl-hint" }, "当前：" + fmt(fund && (fund.世界资金 !== undefined ? fund.世界资金 : fund.worldFund) || 0)),
        h("input", { className: "xjl-input", style: { width: 130 }, value: 资金额, onChange: (e) => set资金额(e.target.value), placeholder: "±金额" }),
        h("button", { type: "button", className: "xjl-btn", onClick: adjustFund, disabled: busy }, "调整"),
        h("span", { style: { width: 16 } }),
        h("span", { className: "xjl-hint" }, "赌场：" + ((feature && feature.开关 && feature.开关["赌场"]) ? "开" : "关")),
        h("button", { type: "button", className: "xjl-btn", onClick: toggleFeature, disabled: busy }, "切换")
      )
    ),
    h("div", { className: "xjl-card", style: { padding: 14, marginBottom: 12 } },
      h("div", { className: "xjl-section-title", style: { marginBottom: 10 } }, "▍股票上下限（0 = 不设限）"),
      stocks.length === 0 ? h(Empty, { text: "暂无股票数据" }) :
        responsiveTable(
h("table", { className: "xjl-table min" },
            h("thead", null, h("tr", null, ["股票", "现价", "上限", "下限", ""].map((c) => h("th", { key: c, style: c === "现价" ? { width: 84, textAlign: "center" } : undefined }, c)))),
            h("tbody", null, stocks.map((it) => h("tr", { key: it.代码 },
              h("td", null, it.名 + "（" + it.代码 + "）" + (it.停牌中 ? " ⏸" : "")),
              h("td", { className: "xjl-num", style: { textAlign: "center", width: 84 } }, fmt(it.价)),
              h("td", null, h("input", { className: "xjl-input", type: "number", style: { width: 80 }, value: (股草[it.代码] && 股草[it.代码].上 !== undefined) ? 股草[it.代码].上 : it.上限, onChange: (e) => set股草(Object.assign({}, 股草, { [it.代码]: Object.assign({}, 股草[it.代码], { 上: e.target.value }) })) })),
              h("td", null, h("input", { className: "xjl-input", type: "number", style: { width: 80 }, value: (股草[it.代码] && 股草[it.代码].下 !== undefined) ? 股草[it.代码].下 : it.下限, onChange: (e) => set股草(Object.assign({}, 股草, { [it.代码]: Object.assign({}, 股草[it.代码], { 下: e.target.value }) })) })),
              h("td", null, h("button", { type: "button", className: "xjl-btn xjl-sm", onClick: () => saveStock(it), disabled: busy }, "保存"))
            )))
          ), { titleCol: "股票" })
    ),
    h("div", { className: "xjl-card", style: { padding: 14, marginBottom: 12 } },
      h("div", { className: "xjl-section-title", style: { marginBottom: 10 } }, "▍数据清理 / 依赖"),
      h("div", { style: { display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" } },
        ["会话", "PVP", "旧基金"].map((d) => h("button", { key: d, type: "button", className: "xjl-btn xjl-danger xjl-sm", onClick: () => cleanup(d), disabled: busy }, "清理" + d)),
        h("span", { style: { width: 16 } }),
        h("span", { className: "xjl-hint" }, "图片渲染依赖宿主自带 sharp，检测状态见「设置」页；如需安装请到宿主插件运行环境处理")
      )
    ),
    h(ErrLine, { text: err })
  );
}

/* ============================================================
 * 3.3.20 控制台升级：指令一览（/commands）
 * ============================================================ */
function CommandsPanel({ api }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    api.get("/commands").then(setData).catch((e) => setErr(e && e.message ? e.message : String(e)));
  }, [api]);
  if (err) return h(ErrLine, { text: err });
  if (!data) return h(Loading, null);
  const 组 = (data && data.分组) || [];
  const 统 = data && data.统计 || {};
  return h("div", null,
    h("div", { className: "xjl-card", style: { padding: 14, marginBottom: 12 } },
      h("div", { className: "xjl-section-title" }, "▍指令一览（共 " + (统.条目数 || 0) + " 条 / " + (统.分组数 || 0) + " 组）"),
      h("div", { className: "xjl-hint" }, data.说明 || "与游戏内「星甲完整指令菜单」一致")
    ),
    组.map((g, i) => h("div", { key: i, className: "xjl-card", style: { padding: 12, marginBottom: 10 } },
      h("div", { className: "xjl-section-title", style: { marginBottom: 8 } }, g.组),
      // 3.5.4：指令名可能很长（如「星甲设置星羽#编号#数值」），行内 flex + code 不收缩
      //   会把说明 span 挤成单字竖排。改为每项独立成块：指令名独占一行（可换行），说明下一行。
      h("div", { style: { display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(230px,1fr))", gap: 8 } },
        (g.条 || []).map((x, j) => h("div", {
          key: j,
          style: { minWidth: 0, padding: "7px 9px", borderRadius: 8, border: "1px solid rgba(148,163,184,.18)", background: "rgba(255,255,255,.45)", display: "flex", flexDirection: "column", gap: 3 }
        },
          h("code", { className: "xjl-mono", style: { color: "#0f766e", fontWeight: 700, fontSize: 12, lineHeight: 1.45, wordBreak: "break-all", whiteSpace: "normal" } }, x[0]),
          h("span", { className: "xjl-hint", style: { lineHeight: 1.5, wordBreak: "break-word", whiteSpace: "normal" } }, x[1])
        ))
      )
    ))
  );
}

/* ============================================================
 * 3.3.27 插件在线更新（官方签名验证 + 风险确认）
 * 与聊天端「星甲更新插件」共用同一套后端核心：
 *   GET  /update/status  → 当前版本 / 缓存的版本与签名 / 下载源
 *   POST /update/check   → 真查 GitHub（含 commit 验签）
 *   POST /update/source  → 保存下载源偏好
 *   POST /update/install → 签名门禁；无签名需 acceptRisk=true（409 先提示）
 * ============================================================ */
function PluginUpdate({ api, toast }) {
  const [info, setInfo] = useState(null);
  const [target, setTarget] = useState("");
  const [busy, setBusy] = useState(false);
  const [安装中, set安装中] = useState(false);   // 3.3.34：仅安装时轮询进度
  const [err, setErr] = useState("");
  const [风险, set风险] = useState(null);   // 409 回来的风险确认文案
  const [数据消息, set数据消息] = useState("");   // 3.5.0：数据包更新结果
  const [通道, set通道] = useState("stable");   // 3.5.3：stable / prerelease
  // 3.5.4：用页面内自定义确认框替代 window.confirm（内嵌浏览器里原生弹窗定位异常）
  const [确认框, set确认框] = useState(null);   // { 标题, 内容, 确认文字, 回调, 取消回调 }

  const load = useCallback(() => {
    setErr("");
    api.get("/update/status").then(setInfo).catch((e) => setErr(e && e.message ? e.message : String(e)));
  }, [api]);
  useEffect(() => { load(); }, [load]);

  // 3.3.34：安装进行中时高频轮询进度（重载前能实时看到阶段推进）
  useEffect(() => {
    if (!安装中) return undefined;
    const 拉 = () => api.get("/update/status").then(setInfo).catch(() => {});
    拉();
    const id = setInterval(拉, 600);
    return () => clearInterval(id);
  }, [安装中, api]);

  const check = (用通道) => {
    const ch = 用通道 || 通道;
    setBusy(true); setErr("");
    api.post("/update/check", { 版本: target.trim(), 通道: ch }).then((d) => {
      setInfo((p) => Object.assign({}, p || {}, d));
      toast && toast(d.有更新 ? "发现新版本 v" + d.最新版本 : "已是最新版本");
    }).catch((e) => setErr(e && e.message ? e.message : String(e))).finally(() => setBusy(false));
  };

  const saveSource = (源) => {
    setBusy(true); setErr("");
    api.post("/update/source", { 源: 源 }).then(() => {
      setInfo((p) => Object.assign({}, p || {}, { 源: 源 }));
      toast && toast("下载源已切换");
    }).catch((e) => setErr(e && e.message ? e.message : String(e))).finally(() => setBusy(false));
  };

  const install = (acceptRisk, acceptPre) => {
    setBusy(true); set安装中(true); setErr(""); set风险(null);
    // 3.5.3：预发布确认后会递归重试；用标志防止本次 .finally() 误关掉重试的进度条
    let 已转交重试 = false;
    // 3.5.3：优先用手动指定版本，否则用「检查更新」得到的版本（预发布通道需传 rc 版本号）
    const 目标 = target.trim() || (info && info.最新版本) || "";
    api.post("/update/install", { 版本: 目标, acceptRisk: !!acceptRisk, acceptPrerelease: !!acceptPre }).then((d) => {
      toast && toast("更新完成，已装到 v" + d.新版本 + "，正在重载…");
      setInfo((p) => Object.assign({}, p || {}, { 当前版本: d.新版本, 最新版本: d.新版本, 有更新: false, 签名: d.签名 || (p && p.签名) }));
    }).catch((e) => {
      const m = e && e.message ? e.message : String(e);
      // 3.5.0：预发布版本 —— 每次都要弹确认（不缓存），确认后带 acceptPrerelease 重试
      if (/预发布/.test(m)) {
        set安装中(false); setBusy(false);
        set确认框({
          标题: "⚠️ 预发布确认",
          内容: m + "\n\n这是预发布版本，含未完全验证的新功能，可能不稳定。确认安装吗？",
          确认文字: "确认安装",
          回调: () => { set确认框(null); set安装中(true); setBusy(true); install(acceptRisk, true); },
          取消回调: () => { set确认框(null); setErr("已取消预发布版本安装"); }
        });
        return;
      }
      // 服务端用 409 + 需要风险确认 标记「无签名，等用户确认」
      if (/风险|签名/.test(m)) set风险(m);
      else setErr(m);
    }).finally(() => { if (!已转交重试) { setBusy(false); set安装中(false); } });
  };

  // 3.5.0：单独更新数据包（只补缺失，不覆盖用户自定义）
  const 更新数据 = (acceptPre, 已确认) => {
    // 3.5.3：预发布确认后递归重试；防止本次 .finally() 误关重试的进度条
    let 已转交重试 = false;
    // 3.5.3：二次确认（预发布重试时 acceptPre=true，不再重复弹普通确认）
    if (!已确认 && !acceptPre) {
      set确认框({
        标题: "🗂️ 数据包更新确认",
        内容: "只补缺失文件，你改过的 data 不会被覆盖。数据包约 23MB，网络差时下载较慢。",
        确认文字: "确认更新",
        回调: () => { set确认框(null); 更新数据(acceptPre, true); },
        取消回调: () => { set确认框(null); set数据消息("已取消数据包更新"); }
      });
      return;
    }
    setBusy(true); set安装中(true); setErr(""); set数据消息("");
    // 3.5.3：必须把当前通道检查到的版本传给后端，否则后端走 latest（正式版），预发布通道会装错包
    const 数据包目标 = (info && info.最新版本) || "";
    api.post("/update/data", { 版本: 数据包目标, acceptPrerelease: !!acceptPre }).then((d) => {
      const 跳 = d.跳过 > 0 ? "（跳过 " + d.跳过 + " 个已存在文件）" : "";
      set数据消息("数据包已更新到 v" + d.版本 + "：写入 " + d.写入 + " 个文件" + 跳);
      toast && toast("数据包更新完成");
    }).catch((e) => {
      const m = e && e.message ? e.message : String(e);
      if (/预发布/.test(m)) {
        set确认框({
          标题: "⚠️ 预发布数据包确认",
          内容: m + "\n\n这是预发布数据包，可能不稳定。确认安装吗？",
          确认文字: "确认安装",
          回调: () => { set确认框(null); 已转交重试 = true; 更新数据(true, true); },
          取消回调: () => { set确认框(null); set数据消息("已取消预发布数据包安装"); }
        });
        return;
      } else setErr(m);
    }).finally(() => { if (!已转交重试) { setBusy(false); set安装中(false); } });
  };

  const 进度 = (info && info.进度) || null;
  const 进度值 = 进度 ? Math.max(0, Math.min(100, Number(进度.进度) || 0)) : 0;
  const 签名 = info && info.签名;
  const 签名通过 = !!(签名 && 签名.官方已验证);
  const 有更新 = !!(info && info.有更新);
  const 源列表 = (info && info.源列表) || [];
  const 源名 = 源列表.find((x) => x.键 === (info && info.源)) || {};

  return h("div", null,
    h(PageHead, { title: "插件自动更新", sub: "从 GitHub Release 检测新版本 · 校验官方签名 · 自动备份旧版本后覆盖安装。失败可自动回滚。" }),
    h(
      "div",
      { className: "xjl-card", style: { padding: 14 } },
      h("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" } },
        h("h3", { style: { margin: 0 } }, "插件自动更新"),
        (() => {
          const 是预发布 = !!(info && info.预发布);
          const 文字 = !有更新 ? "已是最新" : (是预发布 ? "🟠 预发布可用" : "发现新版本");
          const 类 = 是预发布 ? "warn" : (有更新 ? "warn" : "ok");
          const 自定 = 是预发布 && 有更新
            ? { background: "rgba(245,158,11,.16)", color: "#92400e", border: "1px solid rgba(245,158,11,.45)" }
            : null;
          return h("span", { className: "xjl-badge " + 类, style: 自定 }, 文字);
        })()
      ),
      h("div", { className: "xjl-hint", style: { marginTop: 8 } },
        "从 GitHub Release 检测新版本；下载前校验包内容，安装前自动备份，覆盖安装到插件目录。失败可手动回滚，运行数据不会丢失。"
      ),
      h(
        "div",
        { style: { display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 10, marginTop: 12 } },
        h("div", { className: "xjl-stat" }, h("span", null, "当前版本"), h("b", { style: { fontVariantNumeric: "tabular-nums", wordBreak: "break-all" } }, "v" + ((info && info.当前版本) || "—"))),
        h("div", { className: "xjl-stat" }, h("span", null, "最新版本"), h("b", { style: { fontVariantNumeric: "tabular-nums", wordBreak: "break-all" } }, "v" + ((info && info.最新版本) || "—"))),
        h("div", { className: "xjl-stat" }, h("span", null, "下载源"), h("b", null, 源名.名 || (info && info.源) || "—")),
        h("div", { className: "xjl-stat" }, h("span", null, "数据包"),
          h("b", null, (info && info.有数据包)
            ? ((info.数据包当前版本
                ? "v" + info.数据包当前版本 + (info.数据包最新版本 && info.数据包最新版本 !== info.数据包当前版本 ? " → v" + info.数据包最新版本 : "")
                : "未记录" + (info.数据包最新版本 ? "（最新 v" + info.数据包最新版本 + "）" : "")))
            : (info && info.最新版本 ? "无数据包" : "点检查更新"))),
        h("div", { className: "xjl-stat" }, h("span", null, "通道"), h("b", null, (info && info.预发布) ? "预发布" : "正式版"))
      ),
      // 3.5.4：预发布提示条 —— 结构化两行，去掉 markdown 星号（前端不解析），统一色彩与间距
      (info && info.预发布)
        ? h("div", {
            style: {
              marginTop: 12, padding: "12px 14px", borderRadius: 10,
              background: "rgba(245,158,11,.10)", border: "1px solid rgba(245,158,11,.35)",
              display: "flex", gap: 10, alignItems: "flex-start", flexWrap: "wrap"
            }
          },
            h("span", { style: { fontSize: 18, lineHeight: 1.3 } }, "🟠"),
            h("div", { style: { flex: "1 1 260px", minWidth: 0 } },
              h("div", { style: { fontWeight: 700, color: "#92400e", marginBottom: 4 } }, "预发布版本"),
              h("div", { style: { color: "#78350f", lineHeight: 1.6, fontSize: 13 } },
                "含未完全验证的新功能，安装时会再次确认风险；正式版发布后可直接自动升级。"
              )
            )
          )
        : null,
      // 签名状态：绿标 = 官方已验证；红标 = 未验证（仍可装，但需显式承担风险）
      签名
        ? h("div", { style: { marginTop: 12, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" } },
            h("span", { className: "xjl-badge " + (签名通过 ? "ok" : "fail") }, 签名通过 ? "官方签名已验证" : "签名未验证"),
            h("span", { className: "xjl-hint" }, 签名.原因)
          )
        : null,
      // 风险框：服务端 409 后弹出，必须显式确认才继续
      风险
        ? h("div", { className: "xjl-risk-box", style: { marginTop: 12, padding: 12, borderRadius: 10, border: "1.5px solid #dc2626", background: "rgba(254,226,226,.7)", color: "#991b1b" } },
            h("strong", null, "⚠️ 官方签名验证未通过"),
            h("p", { style: { margin: "6px 0", color: "#7f1d1d" } }, 风险),
            h("div", { style: { display: "flex", gap: 8, flexWrap: "wrap" } },
              h("button", { type: "button", className: "xjl-btn", onClick: () => set风险(null) }, "取消安装"),
              h("button", { type: "button", className: "xjl-btn xjl-danger", onClick: () => install(true) }, "我已了解风险，继续安装")
            )
          )
        : null,
      h(ErrLine, { text: err }),
      /* 3.3.34：安装中显示实时进度条（阶段 + 百分比 + 说明） */
      安装中 && 进度
        ? h("div", {
            style: {
              marginTop: 12, padding: "12px 14px", borderRadius: 12,
              background: "rgba(255,255,255,.86)", border: "1px solid rgba(15,118,110,.28)",
              position: "relative", zIndex: 1
            }
          },
            h("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8, marginBottom: 8 } },
              h("strong", { style: { color: "#0f766e" } }, 进度.阶段 || "准备中"),
              h("span", { className: "xjl-mono", style: { color: "#0d9488", fontWeight: 800 } }, 进度值 + "%")
            ),
            h("div", {
              role: "progressbar", "aria-valuenow": 进度值, "aria-valuemin": 0, "aria-valuemax": 100,
              style: { height: 12, borderRadius: 99, background: "rgba(148,163,184,.25)", overflow: "hidden" }
            },
              h("div", { style: { height: "100%", width: 进度值 + "%", borderRadius: 99, background: "linear-gradient(90deg,#0f766e,#2dd4bf)", transition: "width .4s ease" } })
            ),
            // 3.5.4：说明独占一行、加浅底色，避免与浮动 toast 视觉重叠
            h("div", {
              style: {
                marginTop: 8, padding: "4px 8px", borderRadius: 6,
                background: "rgba(15,118,110,.06)", color: "#0f766e", fontSize: 12, lineHeight: 1.5
              }
            }, 进度.说明 || "正在处理…")
          )
        : busy ? h("div", { className: "xjl-hint", style: { marginTop: 8 } }, "处理中，请稍候…") : null,
      h(
        "div",
        { style: { display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginTop: 14 } },
        // 3.5.3：更新通道（切换即重新检查）；用箭头函数，避免把事件对象当成通道参数
        h("select", { className: "xjl-select", value: 通道, onChange: (e) => { const v = e.target.value; set通道(v); check(v); }, disabled: busy },
          h("option", { value: "stable" }, "正式版通道"),
          h("option", { value: "prerelease" }, "预发布通道" + (info && info.预发布最新版本 ? "（v" + info.预发布最新版本 + "）" : ""))
        ),
        h("button", { type: "button", className: "xjl-btn", onClick: () => check(), disabled: busy }, busy ? "请稍候…" : "检查更新"),
        h(
          "select",
          { className: "xjl-select", value: (info && info.源) || "", onChange: (e) => saveSource(e.target.value), disabled: busy },
          (源列表.length ? 源列表 : [{ 键: "ghproxy", 名: "gh-proxy.com 加速" }]).map((x) =>
            h("option", { key: x.键, value: x.键 }, x.名)
          )
        ),
        h("input", { className: "xjl-input", type: "text", style: { width: 170 }, value: target, onChange: (e) => setTarget(e.target.value), placeholder: "指定版本（留空=最新）", disabled: busy }),
        h("button", { type: "button", className: "xjl-btn xjl-primary", onClick: () => install(false), disabled: busy || !(有更新 || /^\d+\.\d+\.\d+/.test(target.trim())) }, busy ? "处理中…" : "下载并安装"),
        h("button", { type: "button", className: "xjl-btn", onClick: () => 更新数据(false, false), disabled: busy }, "更新数据包")
      ),
      // 3.5.0：数据包更新结果提示（只补缺失，不动用户已改内容）
      数据消息 ? h("div", { className: "xjl-hint", style: { marginTop: 8, color: "#0f766e" } }, "🗂️ " + 数据消息) : null,
      h("div", { className: "xjl-hint", style: { marginTop: 10 } },
        "发布页：",
        h("a", { href: (info && info.发布页) || "https://github.com/3671656786/GF-plugin-xjyl/releases", target: "_blank", rel: "noopener noreferrer" },
          (info && info.发布页) || "https://github.com/3671656786/GF-plugin-xjyl/releases")
      ),
      // 3.5.4：页面内确认框（替代 window.confirm，避免内嵌浏览器定位异常）
      h(Confirm, {
        open: !!确认框,
        title: 确认框 && 确认框.标题,
        message: 确认框 && 确认框.内容,
        confirmText: 确认框 && 确认框.确认文字,
        onCancel: () => { if (确认框 && 确认框.取消回调) 确认框.取消回调(); else set确认框(null); },
        onConfirm: () => { if (确认框 && 确认框.回调) 确认框.回调(); else set确认框(null); }
      })
    )
  );
}



export { ActivityPanel, ChangePasswordView, CommandsPanel, Dungeons, EconomyPanel, FarmPanel, LoginView, Logs, MessagesPanel, Multiplier, Owners, Players, PluginUpdate, Rankings, Settings, SystemPanel };
