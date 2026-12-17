// lib/content/changelog/v355rc3.mjs —— 3.5.5-rc.3 预发布公告
export const 日志355rc3 = [
  {
    版本: "3.5.5-rc.3",
    标题: "3.5.5-rc.3 · 预发布 · 系统修复入群审批板块的多个远古 bug：事件字段读取、审批权限、",
    类型: "预发布",
    发布日期: "2026-12-12",
    说明: "系统修复入群审批板块的多个远古 bug：事件字段读取、审批权限、回复文案 NaN。",
    "优化": [
      "入群申请记录兼容官方 payload.d 结构（GROUP_JOIN_REQUEST 字段在 payload.d 内），同时保留宿主扁平化顶层结构的兼容。"
    ],
    "调整": [],
    "修复": [
      "**修复入群审批完全不可用**：3.3.41 权限收紧后，`可审批入群` 把 openid 字符串传给需要事件对象的 `isGm(event)` / `isOwner(ctx,event)`，导致群主 / 管理员 / 主人全部被权限拦截。现在 router 传入 `ses.event`，权限判断恢复正常。",
      "修复同意 / 拒绝入群回复中出现 `NaN同意`（数组第二项开头多写了一个一元 `+` 号，把「已」转成 NaN）。",
      "官方字段核对（bot.qq.com）：入群审批请求体字段为 `op` / `join_request_id` / `reject_reason` / `add_to_member_blacklist`，与现有实现一致；`GROUP_JOIN_REQUEST` 事件字段为 join_request_id / member_openid / username / verify_info.verify_message。"
    ],
    升级清单: [
      "这是预发布版本，含未完全验证的新功能，安装需每次确认风险。",
      "升级后在群里发 `星甲入群申请列表`，群主 / 管理员应能点按钮同意 / 拒绝，回复不再出现 NaN。",
      "机器人需为该群管理员才能收到入群申请事件、执行审批（官方要求）。",
      "正式版发布时间由维护者决定。"
    ]
  }
];
