import * as ReactModule from "react";

const React = ReactModule && typeof ReactModule.createElement === "function" ? ReactModule : ReactModule.default || ReactModule;
const h = React.createElement;
const { useState, useEffect, useMemo, useRef, useCallback } = React;

const STYLE_ID = "xjyl-admin-style";
const DEFAULT_API_BASE = "/api/Plugin/ext/GF-plugin-xjyl";

const CSS = `.xjyl-admin{--ink:#0b1220;--text:#0f172a;--heading:#1e293b;--muted:#64748b;--accent:#0f766e;--accent2:#0d9488;--soft:rgba(15,118,110,.12);--ok:#059669;--warn:#b45309;--fail:#dc2626;--card:rgba(255,255,255,.52);--mono:ui-monospace,Consolas,"Courier New",monospace;box-sizing:border-box;display:flex;height:100%;min-height:640px;overflow:hidden;color:var(--text);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei",system-ui,sans-serif;font-size:14px;line-height:1.5;background:radial-gradient(900px 520px at 6% -8%,rgba(45,212,191,.26),transparent 55%),radial-gradient(760px 460px at 98% 2%,rgba(56,189,248,.18),transparent 52%),radial-gradient(620px 420px at 72% 112%,rgba(165,243,252,.2),transparent 50%),linear-gradient(155deg,#e0f2fe,#ecfeff 42%,#e0f7f4)}
.xjyl-admin *,.xjyl-admin *::before,.xjyl-admin *::after{box-sizing:border-box}
.xjyl-admin ::-webkit-scrollbar{width:8px;height:8px}
.xjyl-admin ::-webkit-scrollbar-thumb{background:rgba(100,116,139,.28);border-radius:99px}
.xjyl-admin ::-webkit-scrollbar-track{background:transparent}
.xjyl-admin button{font-family:inherit}
.xjl-side{width:214px;flex:0 0 214px;display:flex;flex-direction:column;gap:2px;padding:16px 12px;overflow:auto;background:rgba(255,255,255,.34);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);border-right:1px solid rgba(255,255,255,.5)}
.xjl-brand{display:flex;flex-direction:column;gap:2px;padding:4px 10px 16px}
.xjl-brand .xjl-mark{font-size:1.3rem;font-weight:800;line-height:1.1;background:linear-gradient(120deg,#0f766e 10%,#0d9488,#38bdf8);-webkit-background-clip:text;background-clip:text;color:transparent}
.xjl-brand small{font-size:10px;font-weight:600;letter-spacing:.12em;text-transform:uppercase;color:rgba(71,85,105,.65)}
.xjl-nav{display:flex;flex-direction:column;gap:2px}
.xjl-nav-group{margin:10px 10px 2px;padding:2px 4px;font-size:10px;font-weight:800;letter-spacing:.12em;color:rgba(71,85,105,.62);border-bottom:1px solid rgba(148,163,184,.28)}
.xjl-nav-ico{flex:0 0 18px;width:18px;text-align:center;font-size:14px;line-height:1;opacity:.85}
.xjl-nav-item{display:flex;align-items:center;gap:8px;width:100%;padding:9px 12px;border-radius:11px;border:1px solid transparent;background:transparent;color:rgba(51,65,85,.9);font-size:13px;font-weight:600;text-align:left;cursor:pointer;transition:background .18s,color .18s,border-color .18s}
.xjl-nav-item:hover{background:rgba(255,255,255,.55);color:#0f172a}
.xjl-nav-item.active{background:rgba(20,184,166,.18);border-color:rgba(45,212,191,.45);color:#0f766e;box-shadow:0 4px 14px rgba(20,184,166,.14)}
.xjl-side-foot{margin-top:auto;padding:10px 10px 2px;font-size:10.5px;line-height:1.5;color:rgba(100,116,139,.85);word-break:break-all}
.xjl-main{flex:1;min-width:0;overflow:auto;padding:18px 20px 28px}
.xjl-page-title{margin:0;font-size:1.32rem;font-weight:800;color:var(--heading);letter-spacing:-.01em}
.xjl-page-sub{margin:3px 0 14px;font-size:12.5px;color:var(--muted)}
.xjl-toolbar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:12px;padding:10px;border-radius:14px;background:rgba(255,255,255,.4);border:1px solid rgba(255,255,255,.6);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);box-shadow:0 6px 18px rgba(148,163,184,.14)}
.xjl-field{display:inline-flex;align-items:center;gap:6px;font-size:12.5px;font-weight:600;color:#334155;background:rgba(255,255,255,.58);border:1px solid rgba(255,255,255,.8);border-radius:10px;padding:4px 9px}
.xjl-input,.xjl-select{border:1px solid rgba(148,163,184,.35);background:#fff;border-radius:9px;padding:7px 9px;font:inherit;font-size:13px;color:var(--text);outline:none;min-width:0;transition:border-color .15s,box-shadow .15s}
.xjl-input:focus,.xjl-select:focus{border-color:#2dd4bf;box-shadow:0 0 0 3px rgba(45,212,191,.18)}
.xjl-input::placeholder{color:#94a3b8}
textarea.xjl-input{resize:vertical;line-height:1.55;width:100%}
.xjl-btn{font:inherit;font-size:13px;font-weight:600;border-radius:10px;padding:8px 12px;cursor:pointer;border:1px solid rgba(148,163,184,.28);background:rgba(255,255,255,.72);color:#334155;transition:background .16s,border-color .16s,transform .12s,opacity .16s;white-space:nowrap}
.xjl-btn:hover{background:#fff}
.xjl-btn:active{transform:translateY(1px)}
.xjl-btn:disabled{opacity:.55;cursor:not-allowed;transform:none}
.xjl-btn.xjl-primary{background:linear-gradient(135deg,#0f766e,#0d9488);color:#fff;border-color:transparent;box-shadow:0 6px 16px rgba(15,118,110,.26)}
.xjl-btn.xjl-primary:hover{filter:brightness(1.06)}
.xjl-btn.xjl-ghost{background:transparent;border-color:rgba(15,118,110,.35);color:#0f766e}
.xjl-btn.xjl-ghost:hover{background:rgba(15,118,110,.09)}
.xjl-btn.xjl-danger{background:rgba(220,38,38,.1);border-color:rgba(220,38,38,.3);color:#b91c1c}
.xjl-btn.xjl-danger:hover{background:rgba(220,38,38,.18)}
.xjl-btn.xjl-sm{padding:5px 9px;font-size:12px;border-radius:8px}
.xjl-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(168px,1fr));gap:12px;margin-bottom:14px}
.xjl-stat{display:flex;flex-direction:column;gap:3px;padding:14px 16px;border-radius:15px;background:rgba(255,255,255,.56);border:1px solid rgba(255,255,255,.62);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);box-shadow:0 10px 26px rgba(148,163,184,.16);transition:transform .2s,box-shadow .2s}
.xjl-stat:hover{transform:translateY(-2px);box-shadow:0 14px 30px rgba(148,163,184,.22)}
.xjl-stat .xjl-stat-label{font-size:12.5px;font-weight:600;color:#475569}
.xjl-stat .xjl-stat-value{font-size:1.45rem;font-weight:800;color:#0d9488;font-variant-numeric:tabular-nums;line-height:1.2}
.xjl-stat .xjl-stat-hint{font-size:11.5px;color:#94a3b8}
.xjl-card,.xjl-detail,.xjl-players>*{min-width:0}
.xjl-card{padding:14px;border-radius:16px;background:rgba(255,255,255,.54);border:1px solid rgba(255,255,255,.62);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);box-shadow:0 10px 26px rgba(148,163,184,.16)}
.xjl-main > section > .xjl-card + .xjl-card{margin-top:12px}
.xjl-card h3{margin:0 0 10px;font-size:13.5px;font-weight:800;color:#1e293b;display:flex;align-items:center;gap:8px}
.xjl-grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:12px;align-items:start}
.xjl-chart{display:grid;grid-template-columns:42px minmax(0,1fr);gap:8px;padding:10px 8px 4px;border-radius:12px;background:rgba(15,23,42,.035);border:1px solid rgba(255,255,255,.5)}
.xjl-chart-y{display:flex;flex-direction:column;justify-content:space-between;align-items:flex-end;height:180px;font-size:11px;color:#94a3b8;font-variant-numeric:tabular-nums}
.xjl-chart-plot{height:180px;border-left:1px solid rgba(15,23,42,.1);border-bottom:1px solid rgba(15,23,42,.1);overflow:hidden}
.xjl-chart-plot svg{display:block;width:100%;height:180px}
.xjl-chart-x{grid-column:2;display:grid;grid-template-columns:repeat(24,minmax(0,1fr));font-size:10.5px;color:#94a3b8}
.xjl-chart-x span{text-align:center}
.xjl-players{display:grid;grid-template-columns:minmax(0,1fr);gap:12px;align-items:start}
.xjl-table-wrap{overflow:auto;border-radius:12px;border:1px solid rgba(255,255,255,.55);background:rgba(255,255,255,.44);max-height:100%}
/* 3.3.36 表格→卡片响应式：桌面只显示表格，≤860px 只显示卡片列表（仿仪表盘单列卡片流） */
.xjl-cardlist{display:none;flex-direction:column;gap:10px}
.xjl-cardlist-item{padding:12px 14px;border-radius:14px;border:1px solid rgba(255,255,255,.6);background:rgba(255,255,255,.5);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);box-shadow:0 6px 18px rgba(148,163,184,.14)}
.xjl-cardlist-title{display:flex;align-items:center;gap:9px;margin-bottom:10px;padding-bottom:8px;border-bottom:1px solid rgba(148,163,184,.2)}
.xjl-cardlist-title strong{font-size:14px;color:#1e293b;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.xjl-cardlist-no{flex:0 0 auto;min-width:30px;height:30px;border-radius:9px;display:inline-flex;align-items:center;justify-content:center;background:rgba(20,184,166,.16);color:#0f766e;font-size:12px;font-weight:800;font-family:var(--mono)}
.xjl-cardlist-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px}
.xjl-cardlist-cell{display:flex;flex-direction:column;gap:3px;padding:8px 10px;border-radius:10px;background:rgba(255,255,255,.45)}
.xjl-cardlist-k{font-size:11px;color:#64748b}
.xjl-cardlist-v{font-size:14px;font-weight:700;color:#0f766e;font-variant-numeric:tabular-nums;word-break:break-word;overflow-wrap:anywhere}
.xjl-cardlist-item.top3{border-color:rgba(45,212,191,.55);background:rgba(20,184,166,.1)}
.xjl-cardlist-item.top3 .xjl-cardlist-no{background:#0f766e;color:#fff}
.xjl-table{width:100%;border-collapse:collapse;font-size:13px}
.xjl-table.min{min-width:660px}
.xjl-table.wide{min-width:1180px}
.xjl-table th{position:sticky;top:0;z-index:1;text-align:left;padding:9px 10px;font-size:11.5px;font-weight:700;color:#64748b;letter-spacing:.03em;background:rgba(255,255,255,.92);border-bottom:1px solid rgba(148,163,184,.22);white-space:nowrap}
.xjl-table td{padding:8px 10px;border-bottom:1px solid rgba(148,163,184,.14);color:#1e293b;vertical-align:middle;white-space:nowrap}
.xjl-table tbody tr:last-child td{border-bottom:0}
.xjl-table tbody tr:hover{background:rgba(255,255,255,.6)}
.xjl-table tbody tr.active{background:rgba(13,148,136,.1);box-shadow:inset 3px 0 #0d9488}
.xjl-table td.xjl-num{text-align:right;font-variant-numeric:tabular-nums;font-family:var(--mono);font-size:12.5px}
.xjl-table td.xjl-wrap{white-space:normal;min-width:240px;overflow-wrap:anywhere}
.xjl-table tbody tr.clickable{cursor:pointer}
.xjl-mono{font-family:var(--mono);font-size:11.5px;color:#64748b}
.xjl-badge{display:inline-flex;align-items:center;padding:2px 8px;border-radius:999px;font-size:11.5px;font-weight:700;background:rgba(15,118,110,.12);color:#0f766e;white-space:nowrap}
.xjl-badge.ok{background:rgba(5,150,105,.13);color:#047857}
.xjl-badge.fail{background:rgba(220,38,38,.12);color:#b91c1c}
.xjl-badge.warn{background:rgba(180,83,9,.13);color:#b45309}
.xjl-badge.plain{background:rgba(100,116,139,.13);color:#475569}
.xjl-detail{display:flex;flex-direction:column;gap:12px;min-width:0}
.xjl-detail-head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px}
.xjl-detail-name{font-size:1.05rem;font-weight:800;color:#1e293b;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.xjl-detail-sub{margin-top:3px;font-size:11.5px;color:#64748b;word-break:break-all}
.xjl-attr-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(112px,1fr));gap:8px}
.xjl-attr{padding:8px 10px;border-radius:10px;background:rgba(255,255,255,.6);border:1px solid rgba(255,255,255,.75);min-width:0}
.xjl-attr .k{font-size:11px;color:#64748b;font-weight:600}
.xjl-attr .v{font-size:14px;font-weight:700;color:#0f172a;font-variant-numeric:tabular-nums;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.xjl-items{display:flex;flex-wrap:wrap;gap:6px;max-height:190px;overflow:auto;padding:2px}
.xjl-item{display:inline-flex;align-items:center;gap:6px;padding:3px 9px;border-radius:8px;font-size:12px;background:rgba(255,255,255,.62);border:1px solid rgba(148,163,184,.22);color:#475569}
.xjl-item b{font-family:var(--mono);font-weight:700;color:#0f766e}
.xjl-item.zero{opacity:.42}
.xjl-item.has{border-color:rgba(45,212,191,.5);background:rgba(204,251,241,.7)}
.xjl-form-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:10px}
.xjl-hint{font-size:11.5px;color:#94a3b8;margin-top:6px;line-height:1.5}
.xjl-err{margin-top:10px;font-size:12.5px;font-weight:600;color:#b91c1c}
.xjl-empty{padding:26px 16px;text-align:center;font-size:12.5px;color:#94a3b8;border:1px dashed rgba(148,163,184,.4);border-radius:12px;background:rgba(255,255,255,.26)}
.xjl-loading{display:flex;align-items:center;gap:8px;padding:22px 12px;justify-content:center;font-size:12.5px;color:#64748b}
.xjl-spin{width:14px;height:14px;border-radius:50%;border:2px solid rgba(13,148,136,.25);border-top-color:#0d9488;animation:xjl-spin .7s linear infinite}
@keyframes xjl-spin{to{transform:rotate(360deg)}}
.xjl-list{display:flex;flex-direction:column;gap:6px;max-height:320px;overflow:auto}
.xjl-log-row{padding:8px 10px;border-radius:10px;background:rgba(255,255,255,.7);border:1px solid rgba(148,163,184,.18)}
.xjl-log-top{display:flex;gap:8px;align-items:baseline;flex-wrap:wrap;font-size:11.5px;color:#94a3b8}
.xjl-log-who{font-weight:700;color:#0f766e}
.xjl-log-text{margin-top:2px;font-size:12.5px;color:#334155;overflow-wrap:anywhere}
.xjl-owner-row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px;border-radius:11px;background:rgba(255,255,255,.72);border:1px solid rgba(148,163,184,.2)}
.xjl-owner-id{font-family:var(--mono);font-size:12.5px;color:#334155;word-break:break-all;min-width:0}
.xjl-switch-row{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:11px 13px;border-radius:12px;background:rgba(255,255,255,.5);border:1px solid rgba(255,255,255,.7);margin-top:8px}
.xjl-switch-row .k{font-size:13px;font-weight:700;color:#1e293b}
.xjl-switch-row .d{margin-top:2px;font-size:11.5px;color:#94a3b8}
.xjl-switch{position:relative;width:44px;height:25px;flex:0 0 auto;border-radius:999px;border:0;cursor:pointer;background:#cbd5e1;transition:background .2s}
.xjl-switch.on{background:#0d9488}
.xjl-switch::after{content:"";position:absolute;top:3px;left:3px;width:19px;height:19px;border-radius:50%;background:#fff;box-shadow:0 2px 5px rgba(15,23,42,.2);transition:transform .2s}
.xjl-switch.on::after{transform:translateX(19px)}
.xjl-modal-mask{position:fixed;inset:0;z-index:70;display:flex;align-items:center;justify-content:center;padding:18px;background:rgba(15,23,42,.34);backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px)}
.xjl-modal{width:min(400px,100%);border-radius:16px;padding:18px;background:rgba(255,255,255,.94);border:1px solid rgba(255,255,255,.9);box-shadow:0 24px 60px rgba(15,23,42,.24)}
.xjl-modal h4{margin:0 0 8px;font-size:15px;font-weight:800;color:#0f172a}
.xjl-modal p{margin:0;font-size:13px;line-height:1.6;color:#475569;overflow-wrap:anywhere;white-space:pre-line}
.xjl-modal-actions{display:flex;gap:8px;justify-content:flex-end;margin-top:16px}
.xjl-toast{position:fixed;left:50%;top:20px;z-index:90;transform:translate(-50%,-10px);max-width:min(88vw,340px);padding:10px 16px;border-radius:12px;font-size:13px;font-weight:600;color:#fff;text-align:center;background:rgba(11,18,32,.9);border:1px solid rgba(255,255,255,.14);box-shadow:0 12px 30px rgba(15,23,42,.3);opacity:0;pointer-events:none;transition:opacity .2s,transform .2s;backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px)}
.xjl-toast.show{opacity:1;transform:translate(-50%,0)}
.xjl-seg{display:inline-flex;flex-wrap:wrap;border:1px solid rgba(255,255,255,.8);border-radius:10px;overflow:hidden;background:rgba(255,255,255,.55)}
.xjl-seg button{border:0;background:transparent;padding:7px 11px;font-size:12.5px;font-weight:600;color:#475569;cursor:pointer;transition:background .15s,color .15s}
.xjl-seg button:hover{background:rgba(255,255,255,.7)}
.xjl-seg button.active{background:rgba(13,148,136,.18);color:#0f766e}
.xjl-kv{display:flex;flex-direction:column;gap:6px;font-size:12.5px;color:#475569}
.xjl-kv div{display:flex;gap:8px;justify-content:space-between;border-bottom:1px dashed rgba(148,163,184,.25);padding-bottom:5px;overflow-wrap:anywhere}
.xjl-kv div:last-child{border-bottom:0}
.xjl-kv b{font-weight:700;color:#1e293b;font-family:var(--mono);font-size:11.5px;text-align:right}
.xjl-idgrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(238px,1fr));gap:8px}
.xjl-idrow{display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:10px;background:rgba(255,255,255,.62);border:1px solid rgba(255,255,255,.8);min-width:0}
.xjl-idrow .k{flex:0 0 auto;font-size:11.5px;font-weight:700;color:#64748b}
.xjl-idrow .v{flex:1 1 auto;min-width:0;font-size:12.5px;font-weight:700;color:#0f172a;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.xjl-idrow .v.xjl-mono{font-family:var(--mono);font-size:11.5px;font-weight:600;color:#475569}
.xjl-copy{flex:0 0 auto;border:1px solid rgba(15,118,110,.28);background:rgba(15,118,110,.08);color:#0f766e;border-radius:7px;padding:2px 7px;font-size:11px;font-weight:700;font-family:inherit;cursor:pointer;transition:background .15s}
.xjl-copy:hover{background:rgba(15,118,110,.16)}
.xjl-block{margin-top:12px;padding-top:10px;border-top:1px dashed rgba(148,163,184,.32)}
.xjl-block-title{display:flex;align-items:center;gap:8px;margin-bottom:7px;font-size:12.5px;font-weight:800;color:#334155}
.xjl-block-title .xjl-hint{margin:0;font-weight:600}
.xjl-mult{display:flex;flex-wrap:wrap;align-items:flex-end;gap:18px;padding:16px 18px;border-radius:15px;background:rgba(255,255,255,.5);border:1px solid rgba(255,255,255,.72)}
.xjl-mult-big{display:flex;align-items:baseline;gap:4px;font-size:2.9rem;font-weight:800;line-height:1;color:#0d9488;font-variant-numeric:tabular-nums;letter-spacing:-.02em}
.xjl-mult-big.off{color:#94a3b8}
.xjl-mult-big small{font-size:.95rem;font-weight:700;color:#94a3b8;letter-spacing:0}
.xjl-mult-slider{flex:1 1 260px;min-width:180px;display:flex;flex-direction:column;gap:6px}
.xjl-slider{width:100%;height:6px;accent-color:#0d9488;cursor:pointer;margin:0}
.xjl-mult-marks{display:flex;justify-content:space-between;font-size:10.5px;color:#94a3b8;font-variant-numeric:tabular-nums}
.xjl-title-effects{display:flex;flex-wrap:wrap;gap:5px}
.xjl-tfx{display:inline-flex;align-items:center;gap:4px;padding:1px 7px;border-radius:7px;background:rgba(15,118,110,.09);color:#0f766e;font-size:11.5px;font-weight:700;font-family:var(--mono)}
.xjl-title-name{font-weight:800;color:#1e293b}
.xjl-title-list{display:flex;flex-wrap:wrap;gap:6px}
.xjl-entry-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px 10px}
.xjl-entry{display:flex;align-items:baseline;justify-content:space-between;gap:8px;padding:5px 9px;border-radius:9px;background:rgba(255,255,255,.6);border:1px solid rgba(255,255,255,.75);min-width:0}
.xjl-entry .k{font-size:11.5px;font-weight:600;color:#64748b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.xjl-entry .v{font-size:13px;font-weight:800;color:#0f172a;font-variant-numeric:tabular-nums;white-space:nowrap}
.xjl-entry.pct .v{color:#0d9488}
.xjl-entry.zero{opacity:.62}
.xjl-entry .soon{display:inline-flex;align-items:center;padding:1px 8px;border-radius:999px;background:rgba(100,116,139,.14);color:#94a3b8;font-size:10.5px;font-weight:700;white-space:nowrap}
.xjl-entry-badges{display:flex;flex-wrap:wrap;gap:4px}
.xjl-ebadge{display:inline-flex;align-items:center;gap:4px;padding:1px 7px;border-radius:7px;background:rgba(15,118,110,.09);color:#0f766e;font-size:11px;font-weight:600;font-family:var(--mono)}
.xjl-ebadge b{font-weight:800}
.xjl-auth-shell{position:fixed;inset:0;z-index:80;display:flex;align-items:center;justify-content:center;padding:18px;background:radial-gradient(900px 520px at 6% -8%,rgba(45,212,191,.26),transparent 55%),radial-gradient(760px 460px at 98% 2%,rgba(56,189,248,.18),transparent 52%),linear-gradient(155deg,#e0f2fe,#ecfeff 42%,#e0f7f4)}
.xjl-auth-card{width:min(400px,100%);border-radius:18px;padding:24px;background:rgba(255,255,255,.94);border:1px solid rgba(255,255,255,.9);box-shadow:0 24px 60px rgba(15,23,42,.22);display:flex;flex-direction:column;gap:10px}
.xjl-auth-brand{display:flex;flex-direction:column;gap:2px;margin-bottom:2px}
.xjl-auth-brand .xjl-mark{font-size:1.45rem;font-weight:800;line-height:1.1;background:linear-gradient(120deg,#0f766e 10%,#0d9488,#38bdf8);-webkit-background-clip:text;background-clip:text;color:transparent}
.xjl-auth-brand small{font-size:10px;font-weight:600;letter-spacing:.12em;text-transform:uppercase;color:rgba(71,85,105,.65)}
.xjl-auth-card label{display:flex;flex-direction:column;gap:5px;font-size:12.5px;font-weight:700;color:#475569}
.xjl-auth-card .xjl-hint{margin-top:0}
.xjl-check{display:flex;flex-wrap:wrap;gap:6px;margin-top:2px}
.xjl-check span{display:inline-flex;align-items:center;gap:4px;padding:2px 9px;border-radius:999px;font-size:11.5px;font-weight:700;background:rgba(220,38,38,.1);color:#b91c1c}
.xjl-check span.ok{background:rgba(5,150,105,.13);color:#047857}
.xjl-acct{margin-top:10px;padding-top:10px;border-top:1px dashed rgba(148,163,184,.32);display:flex;flex-direction:column;gap:4px}
.xjl-acct-title{font-size:10.5px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:rgba(100,116,139,.8);padding:0 12px 2px}
/* 3.3.28 聊天消息气泡 UI（参照 kzt 插件 im-* 风格，仅聊天展示，无 md 渲染） */
.xjl-im-list{display:flex;flex-direction:column;gap:6px;max-height:55vh;overflow:auto}
.xjl-im-session{display:flex;align-items:center;gap:9px;width:100%;padding:10px;border-radius:12px;border:1px solid rgba(255,255,255,.45);background:rgba(255,255,255,.3);cursor:pointer;text-align:left;font:inherit;transition:background .18s,border-color .18s}
.xjl-im-session:hover{background:rgba(255,255,255,.5)}
.xjl-im-session.active{background:rgba(20,184,166,.16);border-color:rgba(45,212,191,.45)}
.xjl-im-session-ico{flex:0 0 36px;width:36px;height:36px;border-radius:11px;display:flex;align-items:center;justify-content:center;background:rgba(20,184,166,.15);font-size:17px}
.xjl-im-session-body{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.xjl-im-session-title{font-size:13px;font-weight:700;color:#1e293b;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.xjl-im-session-meta{font-size:11px;color:#94a3b8;display:flex;gap:6px;align-items:center}
.xjl-im-type{font-size:10px;font-weight:800;padding:1px 7px;border-radius:999px}
.xjl-im-type.group{background:rgba(186,230,253,.75);color:#0369a1}
.xjl-im-type.private{background:rgba(254,205,211,.75);color:#be123c}
.xjl-im-msgs{flex:1;min-height:0;max-height:46vh;overflow:auto;padding:14px;display:flex;flex-direction:column;gap:12px;border-radius:12px;border:1px solid rgba(148,163,184,.2);background:rgba(255,255,255,.34)}
.xjl-im-msg{display:flex;align-items:flex-start;gap:8px;max-width:82%;align-self:flex-start}
.xjl-im-msg.out{flex-direction:row-reverse;align-self:flex-end}
.xjl-im-av{flex:0 0 32px;width:32px;height:32px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:700;color:#0f766e;background:rgba(20,184,166,.2);border:1px solid rgba(255,255,255,.5)}
.xjl-im-msg.out .xjl-im-av{background:rgba(13,148,136,.85);color:#fff}
.xjl-im-msg-body{min-width:0;display:flex;flex-direction:column;gap:3px}
.xjl-im-msg.out .xjl-im-msg-body{align-items:flex-end}
.xjl-im-head{display:flex;gap:8px;align-items:baseline;font-size:11px;color:#64748b}
.xjl-im-name{font-weight:700;color:#475569}
.xjl-im-bubble{display:inline-block;max-width:100%;padding:9px 12px;border-radius:12px;border-top-left-radius:3px;background:rgba(255,255,255,.62);border:1px solid rgba(255,255,255,.55);font-size:13px;line-height:1.55;color:#1e293b;white-space:pre-wrap;word-break:break-word;overflow-wrap:anywhere;box-shadow:0 3px 10px rgba(148,163,184,.14)}
.xjl-im-msg.out .xjl-im-bubble{border-top-left-radius:12px;border-top-right-radius:3px;background:rgba(13,148,136,.9);border-color:rgba(255,255,255,.25);color:#fff;box-shadow:0 6px 16px rgba(13,148,136,.24)}
.xjl-im-recall{border:0;background:transparent;color:#94a3b8;font-size:11px;cursor:pointer;padding:0}
.xjl-im-recall:hover{color:#dc2626}
@media (max-width:860px){.xjl-im-list{max-height:30vh}.xjl-im-msgs{max-height:40vh}.xjl-im-msg{max-width:92%}}
@media (min-width:1180px){.xjl-players{grid-template-columns:minmax(0,1.45fr) minmax(340px,1fr)}}
@media (max-width:860px){.xjyl-admin{flex-direction:column;height:auto;min-height:0;overflow:visible}.xjl-side{width:100%;flex:0 0 auto;flex-direction:row;align-items:center;gap:8px;padding:8px 10px;overflow:visible;border-right:0;border-bottom:1px solid rgba(255,255,255,.55);position:sticky;top:0;z-index:20}.xjl-brand{padding:0 4px;flex:0 0 auto}.xjl-brand .xjl-mark{font-size:1.05rem}.xjl-brand small{display:none}.xjl-nav{flex-direction:row;flex:1;overflow-x:auto;gap:6px;padding-bottom:2px}.xjl-nav-item{padding:7px 11px;white-space:nowrap;flex:0 0 auto}.xjl-side-foot{display:none}.xjl-main{padding:12px 12px 24px;overflow:visible}.xjl-stats{grid-template-columns:repeat(2,minmax(0,1fr))}.xjl-page-title{font-size:1.15rem}.xjl-table.min,.xjl-table.wide{min-width:560px}.xjl-table-view{display:none}.xjl-cardlist{display:flex}.xjl-chart{grid-template-columns:34px minmax(0,1fr)}.xjl-entry-grid{grid-template-columns:minmax(0,1fr)}}
/* 3.1.17：手机端增强（重写）—— 显式铺满视口宽度，禁止任何层级把页面缩成一条。
 * 3.1.16 的写法用 html,body{overflow-x:hidden} 会破坏 sticky，且没显式 width:100%，
 * 在某些 WebView / devtools 设备模拟下 .xjyl-admin 只按内容收缩成窄条并居中。 */
/* 3.3.35：触摸设备增强（手机横屏 / 平板 601-1024px）——
 * 该区间多为触屏操作，补齐 WCAG AA 44px 触摸目标与 16px 输入字号（防 iOS Safari 自动放大）。
 * 原规则只在 ≤600px 生效，导致 768/844/1024px 横竖屏按钮仍 auto 高、13px 字。 */
@media (min-width:601px) and (max-width:1024px){
  .xjl-btn,.xjl-nav-item,button,select{min-height:44px}
  input,select,textarea{font-size:16px;max-width:100%;box-sizing:border-box}
  .xjl-btn,.xjl-nav-item{font-size:14px}
  .xjl-table.min,.xjl-table.wide{min-width:0;max-width:100%}
}
@media (max-width:600px){
  /* 3.4.1：不再修改宿主 html/body/#app —— 全局选择器会破坏宿主滚动容器（导致整页无法滑动） */
  .xjyl-admin{width:100%;max-width:100%;-webkit-text-size-adjust:100%}
  .xjyl-admin{display:block;width:100%;max-width:100%;height:auto;min-height:100vh;overflow:visible}
  /* 3.3.25 手机布局修复：父容器 display:block 后，侧栏必须显式改回纵向堆叠。
   * 旧代码在 860px 断点把侧栏设为 row，600px 只改 width 没重置方向，
   * 导致品牌/分组标题/账号区被挤成竖条、导航项 width:100% 撑成整行。 */
  .xjl-side{position:sticky;top:0;z-index:30;display:flex;flex-direction:column;align-items:stretch;gap:6px;width:100%;max-width:100%;flex:0 0 auto;box-sizing:border-box;padding:8px 10px;overflow:visible;border-right:0;border-bottom:1px solid rgba(255,255,255,.6)}
  .xjl-brand{flex-direction:row;align-items:center;gap:8px;padding:2px 4px}
  .xjl-brand .xjl-mark{font-size:1.05rem;white-space:nowrap}
  .xjl-brand small{display:none}
  /* 导航：单层横向滚动，分组标题隐藏（手机上按域分组会占空间），导航项不换行不占满整行 */
  .xjl-nav{flex-direction:row;flex-wrap:nowrap;overflow-x:auto;overflow-y:hidden;gap:6px;padding-bottom:4px;-webkit-overflow-scrolling:touch;scrollbar-width:none}
  .xjl-nav::-webkit-scrollbar{display:none}
  .xjl-nav-group{display:none}
  .xjl-nav-item{flex:0 0 auto;width:auto;white-space:nowrap;padding:8px 12px}
  /* 账号区：顶部横排，不占主内容宽度 */
  .xjl-acct{margin-top:0;padding-top:0;border-top:0;flex-direction:row;align-items:center;gap:6px;flex-wrap:wrap}
  .xjl-acct-title{display:none}
  .xjl-side-foot{display:none}
  .xjl-main{display:block;width:100%;max-width:100%;box-sizing:border-box;padding:10px 10px 84px;overflow:visible}
  .xjl-main>section{width:100%;max-width:100%;box-sizing:border-box}
  .xjl-stats{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
  .xjl-stat{padding:12px 10px}
  .xjl-stat b{font-size:1.15rem}
  .xjl-page-title{font-size:1.05rem;line-height:1.35}
  .xjl-page-sub{font-size:12px;line-height:1.5}
  /* 表格：外层容器横向滑动，表格保留可读宽度，绝不把整页撑宽 */
  .xjl-table.min,.xjl-table.wide{min-width:0;width:100%;display:block;overflow-x:auto;-webkit-overflow-scrolling:touch}
  .xjl-table table{min-width:520px}
  [class*="table-wrap"],.xjl-tablebox,.xjl-toolbar{overflow-x:auto;-webkit-overflow-scrolling:touch;max-width:100%;width:100%;box-sizing:border-box}
  /* 按钮 / 输入：触摸目标不小于 40px，字号不小于 14px 防 iOS 自动放大 */
  .xjl-btn,.xjl-nav-item,button,select,input,textarea{min-height:40px;font-size:14px}
  .xjl-nav-item{padding:9px 12px}
  input,select,textarea{max-width:100%;box-sizing:border-box}
  .xjl-field,.xjl-toolbar label{max-width:100%;box-sizing:border-box}
  .xjl-chart{grid-template-columns:1fr;gap:6px}
  .xjl-players{grid-template-columns:1fr;display:block}
  .xjl-players>*{width:100%;max-width:100%;box-sizing:border-box;margin-bottom:10px}
  .xjl-entry-grid{grid-template-columns:1fr}
  /* 弹窗 / 浮层：手机上占满宽度 */
  .xjl-modal,.xjl-dialog,.xjl-panel{max-width:100vw;width:100%;box-sizing:border-box}
  .xjl-card,.xjl-panel,.xjl-stat{word-break:break-word;overflow-wrap:anywhere;max-width:100%;box-sizing:border-box}
}
/* ============ 3.3.38 仿 kzt/wenda 手机排版：≤820px 侧栏隐藏 + 底部 TabBar ============
 * 旧方案在 860px 把侧栏改成顶部横条，手机上「总览」竖排、账号挤右上（用户截图）。
 * 现改为：≤820px 完全隐藏侧栏，主内容铺满视口，底部固定 5 tab + 「更多」抽屉。
 * 断点：>820 桌面侧栏；≤820 手机/平板竖屏 tabbar；≤600 卡片表单/16px 输入。
 */
.xjl-tabbar{display:none}
.xjl-more-mask{display:none}
@media(max-width:820px){
  .xjyl-admin{flex-direction:column;height:auto;min-height:100vh;max-height:none;overflow:visible}
  .xjl-side{display:none}
  .xjl-main{width:100%;max-width:100%;box-sizing:border-box;overflow:visible;padding:14px 12px calc(var(--mobile-nav-h,4.25rem) + env(safe-area-inset-bottom,0px) + 1.75rem)}
  .xjl-main>section{width:100%;max-width:100%;box-sizing:border-box}
  .xjl-page-title{font-size:1.2rem}
  .xjl-tabbar{position:fixed;left:1rem;right:1rem;bottom:calc(.75rem + env(safe-area-inset-bottom,0px));z-index:40;display:flex;border-radius:1.25rem;padding:.45rem;gap:.25rem;justify-content:space-around;background:#ffffff47;backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px);border:1px solid rgba(255,255,255,.42);box-shadow:0 16px 40px #0f172a29}
  .xjl-tab{flex:1;min-width:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;border:1px solid transparent;background:transparent;border-radius:.9rem;padding:.6rem .25rem;min-height:44px;font:inherit;font-size:10px;font-weight:600;color:#64748b;cursor:pointer}
  .xjl-tab.active{color:#0f766e;background:#14b8a633;border-color:#2dd4bf66}
  .xjl-tab-ico{font-size:15px;line-height:1}
  .xjl-more-mask{position:fixed;inset:0;z-index:60;display:flex;align-items:flex-end;justify-content:center;padding:16px;background:#0f172a47;backdrop-filter:blur(4px)}
  .xjl-more-panel{width:min(460px,100%);max-height:76vh;overflow:auto;padding:18px;border-radius:18px;border:1px solid rgba(255,255,255,.45);background:#ffffffd1;backdrop-filter:blur(18px);box-shadow:0 18px 40px #0f172a2e;margin-bottom:calc(4.5rem + env(safe-area-inset-bottom,0px))}
  .xjl-more-panel h3{margin:0 0 12px;font-size:15px;color:#0f172a}
  .xjl-more-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(88px,1fr));gap:8px}
  .xjl-more-item{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;min-height:62px;padding:8px 4px;border:1px solid rgba(148,163,184,.3);border-radius:12px;background:#ffffff73;color:#334155;font:inherit;font-size:11px;font-weight:600;cursor:pointer}
  .xjl-more-item.active{color:#0f766e;background:#14b8a61f;border-color:#2dd4bf73}
  .xjl-input,.xjl-select,input,select,textarea{font-size:16px;min-height:44px;padding:9px 10px;max-width:100%;box-sizing:border-box}
  .xjl-btn{min-height:44px;padding:10px 14px}
  .xjl-stats{grid-template-columns:repeat(2,minmax(0,1fr))}
  .xjl-cardlist{display:flex}
  .xjl-table-view{display:none}
  /* 3.3.39：双栏容器在手机上强制单列（覆盖组件内联 gridTemplateColumns），防止玩家管理等页在手机上不可见 */
  .xjl-players{display:block!important;grid-template-columns:1fr!important;min-height:0!important}
  .xjl-players>*{width:100%!important;max-width:100%!important;box-sizing:border-box;margin-bottom:10px}
  .xjl-grid2{display:block!important}
  .xjl-grid2>*{width:100%!important;max-width:100%!important;box-sizing:border-box;margin-bottom:10px}
}
@media(max-height:520px) and (max-width:820px){
  .xjl-tabbar{padding:.25rem;bottom:.35rem}
  .xjl-tab{padding:.35rem .2rem;min-height:38px}
}
@media(max-width:600px){
  .xjl-stats{grid-template-columns:minmax(0,1fr)}
  .xjl-tabbar{left:.5rem;right:.5rem}
}
/* ============================================================
 * 3.3.40 响应式总控（统一收口，覆盖上方所有分散断点的冲突规则）
 * 保留青绿玻璃风格，只修结构：任何元素不得撑破视口；文本任意处换行；
 * 输入/图表/表格/弹窗全部限宽；侧栏与 TabBar 互斥。
 * 放在最后 = 最高优先级，避免多断点互相打架（此前溢出的根因）。
 * ============================================================ */
@media (max-width:820px){
  /* 3.4.1：只约束插件自身容器，不碰宿主 html/body/#app（否则整页无法滚动） */
  .xjyl-admin{max-width:100%;width:100%;overflow-x:clip}
  /* 所有元素不得超出容器 */
  .xjyl-admin *,.xjyl-admin *::before,.xjyl-admin *::after{max-width:100%;box-sizing:border-box}
  .xjl-main{width:100%;max-width:100%;overflow-x:clip;padding-left:12px;padding-right:12px}
  .xjl-main>section,.xjl-card,.xjl-panel,.xjl-stat{max-width:100%;width:100%;box-sizing:border-box}
  /* 长文本任意处换行，杜绝撑破 */
  .xjl-hint,.xjl-kv b,.xjl-log,.xjl-wrap,.xjl-im-msg,.xjl-im-msg-body,.xjl-card p,.xjl-card h3{overflow-wrap:anywhere;word-break:break-word}
  /* 输入类覆盖内联写死宽度 */
  input,select,textarea,.xjl-input,.xjl-select{width:100%!important;max-width:100%;min-width:0;box-sizing:border-box;font-size:16px}
  .xjl-toolbar input,.xjl-toolbar select,.xjl-form-row input,.xjl-form-row select{width:auto!important;flex:1 1 120px;min-width:0}
  /* 图表 / SVG / 图片限宽 */
  svg,img,canvas{max-width:100%;height:auto}
  .xjl-chart{width:100%;max-width:100%;grid-template-columns:32px minmax(0,1fr)}
  .xjl-chart-plot{overflow:hidden;max-width:100%}
  /* 表格外层横滑，内层卡片；任何表格不撑破 */
  .xjl-table-wrap{max-width:100%;width:100%;overflow-x:auto;display:block}
  .xjl-table-view{display:none!important}
  .xjl-cardlist{display:flex!important}
  /* 弹窗 / 浮层限宽 */
  .xjl-modal,.xjl-dialog,.xjl-panel,.xjl-more-panel{max-width:100vw!important;width:calc(100vw - 24px)!important;box-sizing:border-box}
  /* Badge/按钮组允许换行，不撑破 */
  .xjl-badge,.xjl-btn{max-width:100%}
  .xjl-toolbar,.xjl-form-row{flex-wrap:wrap;max-width:100%}
}
@media (max-width:600px){
  .xjl-stats{grid-template-columns:minmax(0,1fr)}
  .xjl-main{padding-left:10px;padding-right:10px}
  .xjl-tabbar{left:.5rem;right:.5rem}
}
`;

function injectStyle() {
  if (typeof document === "undefined") return;
  if (document.getElementById(STYLE_ID)) return;
  const el = document.createElement("style");
  el.id = STYLE_ID;
  el.textContent = CSS;
  document.head.appendChild(el);
}

function fmt(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return "—";
  return n.toLocaleString("zh-CN");
}

function shortId(v) {
  const s = String(v || "");
  if (!s) return "—";
  return s.length <= 16 ? s : s.slice(0, 8) + "…" + s.slice(-6);
}

function pad2(n) {
  return String(n).padStart(2, "0");
}

function todayStr() {
  const d = new Date();
  return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
}

const RARITY_TONE = {
  普通: ["rgba(100,116,139,.14)", "#475569"],
  精良: ["rgba(5,150,105,.14)", "#047857"],
  优秀: ["rgba(13,148,136,.14)", "#0f766e"],
  稀有: ["rgba(37,99,235,.14)", "#1d4ed8"],
  史诗: ["rgba(147,51,234,.14)", "#7e22ce"],
  传说: ["rgba(234,88,12,.15)", "#c2410c"],
  神话: ["rgba(220,38,38,.15)", "#b91c1c"]
};

function rarityTone(rarity) {
  return RARITY_TONE[String(rarity || "").trim()] || ["rgba(100,116,139,.13)", "#475569"];
}

function RarityBadge({ rarity }) {
  const tone = rarityTone(rarity);
  return h("span", { className: "xjl-badge", style: { background: tone[0], color: tone[1] } }, rarity || "—");
}

// 2.8.0：后端把「火力」并入「攻击力」、「耐久 / 耐久上限」改名为「血量 / 血量上限」
// 旧字段名仍作为别名返回，前端一律按新名展示；下拉里两者同时出现时只保留「攻击力」
const FIELD_RENAME = { 火力: "攻击力", 耐久: "血量", 耐久上限: "血量上限" };

function normalizeFields(list) {
  const src = Array.isArray(list) ? list : [];
  const out = [];
  const seen = {};
  for (let i = 0; i < src.length; i++) {
    const raw = String(src[i] === undefined || src[i] === null ? "" : src[i]).trim();
    if (!raw) continue;
    const name = FIELD_RENAME[raw] || raw;
    if (seen[name]) continue;
    seen[name] = true;
    out.push(name);
  }
  return out;
}

// 属性网格：[显示名, 玩家对象上的候选键…]（候选键按顺序取值，兼容后端改名过渡期）
const ATTR_DEFS = [
  ["编号", "编号"],
  ["昵称", "昵称"],
  ["等级", "等级"],
  ["经验", "经验"],
  ["星羽", "星羽"],
  ["存款", "存款"],
  ["星核", "星核"],
  ["贡献", "贡献"],
  ["攻击力", "攻击力", "攻击"],
  ["血量", "血量"],
  ["血量上限", "血量上限"],
  ["暴击", "暴击"],
  ["闪避", "闪避"],
  ["转生", "转生"],
  ["强化", "强化"],
  ["战力", "战力"],
  ["军衔", "军衔"],
  ["联盟", "联盟"],
  ["等级上限", "等级上限"],
  ["可强化", "可强化"]
];

// 战斗词条：前 4 条是数值型（不带 %），后 12 条是百分比型（两位小数）
const ENTRY_DEFS = [
  { 键: "攻击力", 类型: "数值" },
  { 键: "防御力", 类型: "数值" },
  { 键: "生命", 类型: "数值" },
  { 键: "血量", 类型: "数值" },
  { 键: "闪避率", 类型: "百分比" },
  { 键: "真伤概率", 类型: "百分比" },
  { 键: "吸血", 类型: "百分比" },
  { 键: "精准打击", 类型: "百分比" },
  { 键: "复活率", 类型: "百分比" },
  { 键: "重伤", 类型: "百分比" },
  { 键: "追击率", 类型: "百分比" },
  { 键: "追击伤害", 类型: "百分比" },
  { 键: "抗暴率", 类型: "百分比" },
  { 键: "闪击率", 类型: "百分比" },
  { 键: "反击率", 类型: "百分比" },
  { 键: "反击伤害", 类型: "百分比" },
  { 键: "反伤率", 类型: "百分比" },
  { 键: "狂暴真伤", 类型: "百分比" },
  { 键: "真实暴击", 类型: "百分比" }
];

// 数值型词条在「词条」对象缺失该键时，退回玩家对象上的最终属性
const ENTRY_ALIAS = { 攻击力: "攻击", 防御力: "防御", 生命: "血量上限", 血量: "血量" };

// 3.0.0 起词条已全面开放，后端全量下发，无「敬请期待」锁定词条。

function entryValue(player, key) {
  const p = player || {};
  const bag = p.词条 && typeof p.词条 === "object" ? p.词条 : null;
  if (bag) {
    const n = Number(bag[key]);
    if (Number.isFinite(n)) return n;
  }
  const alias = ENTRY_ALIAS[key];
  if (alias) {
    const v = Number(p[alias]);
    if (Number.isFinite(v)) return v;
  }
  return 0;
}

function entryText(value, type) {
  const n = Number(value);
  if (!Number.isFinite(n)) return type === "百分比" ? "0.00%" : "0";
  return type === "百分比" ? n.toFixed(2) + "%" : fmt(Math.round(n));
}

function hasEntries(player) {
  const bag = player && player.词条;
  return !!(bag && typeof bag === "object");
}

function EntryPanel({ player }) {
  if (!hasEntries(player)) return null;
  const bag = player.词条 && typeof player.词条 === "object" ? player.词条 : {};
  return h(
    "div",
    { className: "xjl-card" },
    h("h3", null, "战斗词条", h("span", { className: "xjl-badge plain" }, ENTRY_DEFS.length + " 项")),
    h(
      "div",
      { className: "xjl-entry-grid" },
      ENTRY_DEFS.map((it) => {
        const raw = Number(bag[it.键]);
        const hasBag = Number.isFinite(raw);
        const v = hasBag ? raw : entryValue(player, it.键);
        const text = entryText(v, it.类型);
        const cls = "xjl-entry" + (it.类型 === "百分比" ? " pct" : "") + (hasBag && Number(v) > 0 ? "" : " zero");
        return h(
          "div",
          { className: cls, key: it.键, title: it.键 + "：" + text },
          h("span", { className: "k" }, it.键),
          h("span", { className: "v" }, text)
        );
      })
    ),
    h("p", { className: "xjl-hint" }, "来源为装备 / 称号 / 星灵，由系统自动汇总；百分比条按各自上限裁剪，网页端只读。")
  );
}

// 系统称号：后端改造中（可多个、带加成、自动发放），字段缺失时整块不显示
function systemTitlesOf(player) {
  const arr = player && player.系统称号;
  if (!Array.isArray(arr)) return null;
  const out = [];
  for (let i = 0; i < arr.length; i++) {
    const it = arr[i];
    if (it === undefined || it === null || it === "") continue;
    if (typeof it === "object") {
      const name = String(it.名 || it.称号 || it.名称 || "").trim();
      if (name) out.push({ 名: name, 稀有度: String(it.稀有度 || "").trim() });
    } else {
      const name = String(it).trim();
      if (name) out.push({ 名: name, 稀有度: "" });
    }
  }
  return out.length ? out : null;
}

function titleTone(rarity) {
  const r = String(rarity || "").trim();
  return r ? rarityTone(r) : null;
}

function TitleChips({ items }) {
  const list = Array.isArray(items) ? items : [];
  if (!list.length) return null;
  return h(
    "div",
    { className: "xjl-title-list" },
    list.map((t, i) => {
      const tone = titleTone(t && t.稀有度);
      return h(
        "span",
        { className: "xjl-badge", key: "t" + i, title: t && t.名 ? t.名 : "", style: tone ? { background: tone[0], color: tone[1] } : undefined },
        (t && t.名) || "—"
      );
    })
  );
}

function effectParts(effect) {
  const src = effect || {};
  const order = ["攻", "防", "血", "经验", "星羽", "掉落"];
  const keys = order.filter((k) => src[k] !== undefined && src[k] !== null).concat(Object.keys(src).filter((k) => order.indexOf(k) < 0));
  const out = [];
  for (const k of keys) {
    const v = Number(src[k]);
    if (!Number.isFinite(v) || v === 0) continue;
    out.push([k, (v > 0 ? "+" : "") + fmt(v)]);
  }
  return out;
}

function EffectTags({ effect }) {
  const parts = effectParts(effect);
  if (!parts.length) return h("span", { className: "xjl-hint", style: { margin: 0 } }, "无加成");
  return h(
    "div",
    { className: "xjl-title-effects" },
    parts.map((p) => h("span", { className: "xjl-tfx", key: p[0] }, p[0], p[1]))
  );
}

function copyText(text) {
  const s = String(text == null ? "" : text);
  if (!s) return Promise.reject(new Error("没有可复制的内容"));
  if (typeof navigator !== "undefined" && navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    return navigator.clipboard.writeText(s).catch(() => execCopy(s));
  }
  return execCopy(s);
}

function execCopy(s) {
  return new Promise((resolve, reject) => {
    try {
      const ta = document.createElement("textarea");
      ta.value = s;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.top = "-1000px";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand && document.execCommand("copy");
      document.body.removeChild(ta);
      if (ok) resolve();
      else reject(new Error("复制失败，请手动选择"));
    } catch (e) {
      reject(e);
    }
  });
}

function CopyBtn({ text, label, toast }) {
  return h(
    "button",
    {
      type: "button",
      className: "xjl-copy",
      title: String(text || ""),
      onClick: () => {
        copyText(text)
          .then(() => toast && toast("已复制到剪贴板"))
          .catch((e) => toast && toast(e && e.message ? e.message : String(e)));
      }
    },
    label || "复制"
  );
}

function useTitles(api) {
  const [titles, setTitles] = useState([]);
  const [err, setErr] = useState("");
  useEffect(() => {
    let alive = true;
    api
      .get("/titles")
      .then((d) => {
        if (!alive) return;
        setTitles(d && Array.isArray(d.list) ? d.list : []);
        setErr("");
      })
      .catch((e) => {
        if (!alive) return;
        setTitles([]);
        setErr(e && e.message ? e.message : String(e));
      });
    return () => {
      alive = false;
    };
  }, [api]);
  return [titles, err];
}

// ====================== 登录认证（与后端契约的对齐点集中在这组常量） ======================
// 契约假设：
// - POST {base}/login   body {password} → 200 返回 {token, 过期时间}（允许外包 {code:0,data} 壳）
//   401 = 密码错误（响应体可带剩余尝试次数）；423 = IP 被锁（响应体带剩余锁定时间）
// - POST {base}/password body {旧密码, 新密码} → 200 改密成功；400 = 复杂度不足（message 带原因）
// - 登录后所有请求自动带 Authorization: Bearer <token>（AUTH_HEADER / AUTH_PREFIX 一处改）
// - 401 → 清 token 回登录页；423 → 提示「IP 已被锁定至 HH:mm」
// - 初始密码 12345678，登录成功后强制改密；连续错 3 次锁 24h（后端实现，前端只做提示）
const AUTH_KEY = "xjyl-admin-auth";
const AUTH_HEADER = "Authorization"; // token 请求头名
const AUTH_PREFIX = "Bearer "; // token 前缀
const INITIAL_PASSWORD = "12345678"; // 初始密码，用于「需改密」兜底判断
const LOGIN_PATH = "/login";
const PASSWORD_PATH = "/password";

function readAuth() {
  try {
    const raw = localStorage.getItem(AUTH_KEY);
    if (!raw) return null;
    const obj = JSON.parse(raw);
    if (!obj || !obj.token) return null;
    const exp = Number(obj.expiresAt);
    if (Number.isFinite(exp) && exp > 0 && Date.now() >= exp) return null; // 本地已过期
    return obj;
  } catch (e) {
    return null;
  }
}

function writeAuth(token, expiresAt) {
  try {
    localStorage.setItem(AUTH_KEY, JSON.stringify({ token: String(token), expiresAt: Number(expiresAt) || 0, savedAt: Date.now() }));
  } catch (e) {}
}

function clearAuth() {
  try {
    localStorage.removeItem(AUTH_KEY);
  } catch (e) {}
}

// 401 时由请求层广播「登录态丢失」，Admin 监听后自动回到登录页
function notifyAuthLost() {
  try {
    if (typeof window !== "undefined" && typeof window.dispatchEvent === "function" && typeof CustomEvent === "function") {
      window.dispatchEvent(new CustomEvent("xjyl-admin-auth-lost"));
    }
  } catch (e) {}
}

function fmtHHmm(d) {
  return pad2(d.getHours()) + ":" + pad2(d.getMinutes());
}

// 423 锁定提示：兼容响应体里的 锁定至/lockedUntil（字符串）或 剩余锁定时间/剩余/retryAfter/remaining（毫秒或秒）
function describeLock(body) {
  const b = body && typeof body === "object" ? body : {};
  const base = String(b.message || b.msg || b.error || "").trim();
  let until = "";
  const fixed = b.锁定至 || b.lockedUntil || b.unlockAt;
  if (typeof fixed === "string" && fixed) {
    until = fixed;
  } else {
    const n = Number(b.剩余锁定时间 || b.剩余时间 || b.剩余 || b.retryAfter || b.remainingMs || b.remaining);
    if (Number.isFinite(n) && n > 0) until = fmtHHmm(new Date(Date.now() + (n > 1e6 ? n : n * 1000)));
  }
  const suffix = until ? "IP 已被锁定至 " + until : "IP 已被锁定，请联系管理员在插件配置中解锁";
  return base ? base + (until ? "（至 " + until + "）" : "") : suffix;
}

// 密码复杂度：大写 + 小写 + 数字 + 特殊符号 + ≥8 位（逐项打勾用）
const PWD_RULES = [
  ["大写字母", (s) => /[A-Z]/.test(s)],
  ["小写字母", (s) => /[a-z]/.test(s)],
  ["数字", (s) => /[0-9]/.test(s)],
  ["特殊符号", (s) => /[^A-Za-z0-9]/.test(s)],
  ["至少 8 位", (s) => s.length >= 8]
];

function pwdIssues(s) {
  const v = String(s || "");
  return PWD_RULES.filter((r) => !r[1](v)).map((r) => r[0]);
}

// 过期时间兼容：毫秒/秒时间戳或 ISO 字符串；解析失败按 0（由后端 401 兜底）
function parseExpiry(v) {
  if (v === undefined || v === null || v === "") return 0;
  const n = Number(v);
  if (Number.isFinite(n) && n > 0) return n < 1e12 ? n * 1000 : n;
  if (typeof v === "string") {
    const t = Date.parse(v);
    if (Number.isFinite(t)) return t;
  }
  return 0;
}

function parseAuthResponse(body) {
  const b = body && typeof body === "object" ? body : {};
  const data = b.data && typeof b.data === "object" ? b.data : b; // 兼容 {code:0,data} 外壳
  const token = data.token || data.Token || data.access_token;
  if (!token) return null;
  const exp = parseExpiry(data.过期时间 !== undefined ? data.过期时间 : data.expiresAt !== undefined ? data.expiresAt : data.expireAt);
  return { token: String(token), expiresAt: exp, needChange: !!(data.需改密 || data.needChange || data.needChangePassword) };
}

async function postAuthJson(apiBase, getFetch, path, payload, token) {
  const f = getFetch();
  if (typeof f !== "function") throw new Error("当前环境缺少 fetch 能力");
  const url = String(apiBase || "").replace(/\/+$/, "") + path;
  const headers = { "Content-Type": "application/json" };
  if (token) headers[AUTH_HEADER] = AUTH_PREFIX + token;
  let res;
  try {
    res = await f(url, { method: "POST", credentials: "include", headers: headers, body: JSON.stringify(payload || {}) });
  } catch (e) {
    throw new Error("后端未就绪，请稍后再试");
  }
  const text = await res.text().catch(() => "");
  let body = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch (e) {
      body = null;
    }
  }
  return { res: res, body: body };
}

// 登录：区分「密码错误（剩余 N 次）」「IP 已锁定」「后端未就绪」
async function requestLogin(apiBase, getFetch, password) {
  const r = await postAuthJson(apiBase, getFetch, LOGIN_PATH, { password: String(password || "") });
  if (r.res.status === 401) {
    const b = r.body || {};
    const left = Number(b.剩余次数 || b.remaining || b.attemptsLeft || b.attempts);
    throw new Error(Number.isFinite(left) && left > 0 ? "密码错误（剩余 " + left + " 次尝试）" : "密码错误");
  }
  if (r.res.status === 423) throw new Error(describeLock(r.body));
  if (r.res.status === 400) throw new Error((r.body && (r.body.message || r.body.msg)) || "请求格式有误");
  if (!r.res.ok) throw new Error((r.body && (r.body.message || r.body.msg || r.body.error)) || "登录失败（HTTP " + r.res.status + "）");
  const parsed = parseAuthResponse(r.body);
  if (!parsed) throw new Error("后端未就绪（响应缺少 token）");
  return parsed;
}

// 修改密码：400 时透出后端给出的具体原因；401 视为会话过期回登录页
async function requestChangePassword(apiBase, getFetch, oldPwd, newPwd) {
  const auth = readAuth();
  const r = await postAuthJson(apiBase, getFetch, PASSWORD_PATH, { 旧密码: String(oldPwd || ""), 新密码: String(newPwd || "") }, auth ? auth.token : "");
  if (r.res.status === 401) {
    clearAuth();
    notifyAuthLost();
    throw new Error("登录已过期，请重新登录后再修改密码");
  }
  if (r.res.status === 400) throw new Error((r.body && (r.body.message || r.body.msg || r.body.error)) || "新密码复杂度不足");
  if (r.res.status === 423) throw new Error(describeLock(r.body));
  if (!r.res.ok) throw new Error((r.body && (r.body.message || r.body.msg || r.body.error)) || "修改密码失败（HTTP " + r.res.status + "）");
  const b = r.body && typeof r.body === "object" ? r.body : {};
  if (b.code !== undefined && b.code !== 0) throw new Error(b.message || "修改密码失败");
  return true;
}

function makeApi(apiBase, getFetch) {
  const base = String(apiBase || "").replace(/\/+$/, "");

  async function run(url, init) {
    const f = getFetch();
    if (typeof f !== "function") throw new Error("当前环境缺少 fetch 能力");
    // 已登录时所有请求自动附带 token
    const auth = readAuth();
    if (auth && auth.token) {
      const headers = Object.assign({}, init && init.headers ? init.headers : {});
      headers[AUTH_HEADER] = AUTH_PREFIX + auth.token;
      init = Object.assign({}, init, { headers: headers });
    }
    let res;
    try {
      res = await f(url, init);
    } catch (e) {
      throw new Error("网络请求失败：" + (e && e.message ? e.message : String(e)));
    }
    const text = await res.text().catch(() => "");
    let body = null;
    if (text) {
      try {
        body = JSON.parse(text);
      } catch (e) {
        body = null;
      }
    }
    if (res.status === 401) {
      clearAuth();
      notifyAuthLost();
      throw new Error("登录已过期，请重新登录");
    }
    if (res.status === 423) throw new Error(describeLock(body));
    if (!res.ok) {
      const msg = body && (body.message || body.msg || body.error);
      throw new Error(msg ? String(msg) : "HTTP " + res.status);
    }
    if (body === null) throw new Error("服务端返回了非 JSON 内容");
    if (body.code !== 0) throw new Error(body.message || "请求失败（code " + body.code + "）");
    return body.data;
  }

  return {
    get(path, query) {
      const sp = new URLSearchParams();
      if (query) {
        for (const k of Object.keys(query)) {
          const v = query[k];
          if (v !== undefined && v !== null && v !== "") sp.set(k, String(v));
        }
      }
      const qs = sp.toString();
      return run(base + path + (qs ? "?" + qs : ""), { method: "GET", credentials: "include" });
    },
    post(path, body) {
      return run(base + path, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body || {})
      });
    }
  };
}

function useElementWidth() {
  const ref = useRef(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const read = () => setWidth(Math.max(320, Math.round(el.clientWidth || 320)));
    read();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", read);
      return () => window.removeEventListener("resize", read);
    }
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}

function HourChart({ hours }) {
  const [plotRef, width] = useElementWidth();
  const data = useMemo(() => {
    const arr = (Array.isArray(hours) ? hours : []).map((x) => Number(x) || 0);
    while (arr.length < 24) arr.push(0);
    return arr.slice(0, 24);
  }, [hours]);
  const max = Math.max(1, ...data);
  const chartH = 180;
  const padY = 10;
  const plotW = Math.max(1, width - 2);
  const plotH = chartH - padY * 2;
  const pts = data.map((v, i) => [(i / 23) * plotW, padY + (1 - v / max) * plotH]);
  const line = pts.map((p, i) => (i === 0 ? "M" : "L") + p[0].toFixed(1) + "," + p[1].toFixed(1)).join(" ");
  const area = line + " L" + plotW.toFixed(1) + "," + (padY + plotH).toFixed(1) + " L0," + (padY + plotH).toFixed(1) + " Z";
  const gridY = [0, 0.5, 1].map((f) => (padY + (1 - f) * plotH).toFixed(1));

  return h(
    "div",
    { className: "xjl-chart" },
    h(
      "div",
      { className: "xjl-chart-y" },
      [max, Math.round(max / 2), 0].map((v, i) => h("span", { key: i }, fmt(v)))
    ),
    h(
      "div",
      { className: "xjl-chart-plot", ref: plotRef },
      width
        ? h(
            "svg",
            { viewBox: "0 0 " + width + " " + chartH, width: width, height: chartH, role: "img", "aria-label": "24 小时消息分布" },
            gridY.map((y, i) =>
              h("line", { key: "g" + i, x1: 0, y1: y, x2: plotW, y2: y, stroke: "rgba(100,116,139,.22)", strokeWidth: 1, strokeDasharray: "4 4" })
            ),
            h("path", { d: area, fill: "rgba(13,148,136,.16)" }),
            h("path", { d: line, fill: "none", stroke: "#0d9488", strokeWidth: 2.4, strokeLinejoin: "round", strokeLinecap: "round" }),
            pts.map((p, i) =>
              i % 3 === 0 ? h("circle", { key: "p" + i, cx: p[0].toFixed(1), cy: p[1].toFixed(1), r: 2.6, fill: "#0f766e", opacity: 0.85 }) : null
            )
          )
        : null
    ),
    h(
      "div",
      { className: "xjl-chart-x" },
      Array.from({ length: 24 }, (_, i) => h("span", { key: i }, i % 3 === 0 ? i + "h" : ""))
    )
  );
}

function PageHead({ title, sub }) {
  return h(
    "div",
    null,
    h("h1", { className: "xjl-page-title" }, title),
    sub ? h("p", { className: "xjl-page-sub" }, sub) : null
  );
}

function Stat({ label, value, hint }) {
  return h(
    "div",
    { className: "xjl-stat" },
    h("span", { className: "xjl-stat-label" }, label),
    h("span", { className: "xjl-stat-value" }, value),
    hint ? h("span", { className: "xjl-stat-hint" }, hint) : null
  );
}

function Loading({ text }) {
  return h("div", { className: "xjl-loading" }, h("span", { className: "xjl-spin" }), text || "加载中…");
}

function Empty({ text }) {
  return h("div", { className: "xjl-empty" }, text || "暂无数据");
}

function ErrLine({ text }) {
  return text ? h("div", { className: "xjl-err" }, text) : null;
}

function Confirm({ open, title, message, confirmText, onCancel, onConfirm, busy }) {
  if (!open) return null;
  return h(
    "div",
    { className: "xjl-modal-mask", onClick: busy ? undefined : onCancel },
    h(
      "div",
      { className: "xjl-modal", onClick: (e) => e.stopPropagation() },
      h("h4", null, title || "请确认"),
      h("p", null, message || ""),
      h(
        "div",
        { className: "xjl-modal-actions" },
        h("button", { type: "button", className: "xjl-btn", onClick: onCancel, disabled: !!busy }, "取消"),
        h(
          "button",
          { type: "button", className: "xjl-btn xjl-danger", onClick: onConfirm, disabled: !!busy },
          busy ? "处理中…" : confirmText || "确认"
        )
      )
    )
  );
}

function Overview({ api, toast }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setBusy(true);
    setErr("");
    api
      .get("/dashboard")
      .then((d) => setData(d || {}))
      .catch((e) => {
        const msg = e && e.message ? e.message : String(e);
        setErr(msg);
        toast(msg);
      })
      .finally(() => setBusy(false));
  }, [api, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const sum = (data && data.汇总) || {};
  const hours = (data && data.小时) || [];

  return h(
    "section",
    null,
    h(PageHead, { title: "概览", sub: "玩家数据与今日活跃一览" }),
    data
      ? h(
          "div",
          { className: "xjl-stats" },
          h(Stat, { label: "玩家数", value: fmt(sum.玩家数), hint: "已建档玩家" }),
          h(Stat, { label: "星羽总额", value: fmt(sum.星羽), hint: "全服持有星羽" }),
          h(Stat, { label: "存款总额", value: fmt(sum.存款), hint: "全服银行存款" }),
          h(Stat, { label: "星核总额", value: fmt(sum.星核) }),
          h(Stat, { label: "封禁数", value: fmt(sum.封禁), hint: "当前封禁玩家" }),
          h(Stat, { label: "今日经验", value: fmt(sum.今日经验), hint: "全服今日获得" })
        )
      : busy
        ? h(Loading, null)
        : h(Empty, { text: "暂无概览数据" }),
    h(ErrLine, { text: err }),
    data
      ? h(
          "div",
          { className: "xjl-card", style: { marginTop: 12 } },
          h("h3", null, "今日消息时段分布"),
          h(HourChart, { hours: hours })
        )
      : h(Loading, null),
    h(
      "div",
      { className: "xjl-grid2", style: { marginTop: 12 } },
      h(
        "div",
        { className: "xjl-stats", style: { marginBottom: 0 } },
        h(Stat, { label: "今日消息", value: fmt(data && data.今日消息) }),
        h(Stat, { label: "今日活跃", value: fmt(data && data.今日活跃), hint: "个用户" }),
        h(Stat, { label: "今日群数", value: fmt(data && data.今日群数), hint: "个群" })
      ),
      h(
        "div",
        { className: "xjl-card", style: { boxShadow: "none", background: "rgba(255,255,255,.42)" } },
        h("h3", null, "运行信息"),
        h(
          "div",
          { className: "xjl-kv" },
          h("div", null, h("span", null, "日期"), h("b", null, (data && data.日期) || todayStr())),
          h("div", null, h("span", null, "版本"), h("b", null, (data && data.版本) || "—")),
          h("div", null, h("span", null, "日志目录"), h("b", null, (data && data.日志目录) || "—"))
        )
      )
    ),
    h(
      "div",
      { className: "xjl-toolbar", style: { marginTop: 12, marginBottom: 0 } },
      h("span", { className: "xjl-hint", style: { margin: 0 } }, "数据来自插件实时统计，可随时刷新"),
      h("button", { type: "button", className: "xjl-btn xjl-ghost xjl-sm", onClick: load, disabled: busy }, busy ? "刷新中…" : "刷新")
    )
  );
}


// 3.4.0 拆分：core 导出（供 pages / remote 复用）
export { ATTR_DEFS, CSS, Confirm, CopyBtn, DEFAULT_API_BASE, EffectTags, Empty, EntryPanel, ErrLine, HourChart, INITIAL_PASSWORD, Loading, Overview, PWD_RULES, PageHead, RarityBadge, Stat, TitleChips, clearAuth, fmt, injectStyle, makeApi, normalizeFields, pwdIssues, rarityTone, readAuth, requestChangePassword, requestLogin, shortId, systemTitlesOf, useTitles, writeAuth };
