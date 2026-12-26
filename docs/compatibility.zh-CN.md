# 兼容性

[English](./compatibility.md) | **中文**

本页的**兼容性矩阵**涵盖当前 MPD 源码支持的三个平台，列出各平台保证的能力以及旧宿主上会降级或**不可用**的功能。每一行都能追溯到一次门禁运行、一次在隔离 `DSH_HOME` 里的挂载启动，或旁边点名的上游包
源码——绝不能追溯到真机，因为本仓库里没有 Flutter 宿主，也没有手机。

## 1. 怎么读这一页

三个平面各自独立移动，bundle 也按各自的规则分别适配：

| 平面 | 最低支持 | 当前目标 | 该声明在哪里被断言 |
|---|---|---|---|
| DSH 核心（`@deepseek-ai/dsh`） | `0.2.1-rc.5` | `0.3.0-rc.5` | `package.json` 的 `engines.dsh`、`dsh-distribution.json` 的 `host-base`、隔离挂载启动、`preset-conformance` |
| DSH-TUI（`@deepseek-harness-tui/dsh-tui`） | `0.18.0` | `0.21.4` | 两个清单的 `compat.hosts`、`dsh-distribution.json` 的 `host-tui`、`verify:tui-admission`、宿主自己的协商 |
| DSH-Go（`dsh-Go`，协议 v1） | 视图 v1，永远 | 在应用能接受的范围内用视图 v2 | `dshGo` 清单、`verify:dshgo` |

三个词各只有一个含义。**保证**意味着本仓库里有检查真正演练过它。**降级**意味着在缺少该能力的宿主上，
有写明的兜底接手。**不可用**意味着该能力在那台宿主上就是不存在，本页不会假装它存在。

MPD 0.22.1 默认搭配 **DSH 0.3.0-rc.5** 和 **DSH-TUI 0.21.4**。DSH 0.3 需要 Node.js `^24.22.3 || >=26.13.1`。
[DSH-TUI 0.21.4](https://github.com/ccch1mneyyy/dsh-TUI/releases/tag/v0.21.4) 的 DSH 对等依赖新增了 `0.3.0-rc.3`、`0.3.0-rc.4` 和 `0.3.0-rc.5`。按以上版本安装无需豁免。

如果保留 TUI `0.21.3`，请搭配 DSH `0.3.0-rc.2`，这是它声明支持的最高 DSH 版本。Web 和无界面模式仍支持 DSH `0.3.0-rc.3` 和 `0.3.0-rc.4`。

旧版组合仍可使用，包括 DSH `0.3.0-rc.1` 搭配 TUI `0.21.1` 或 `0.21.2`、DSH `0.3.0-alpha.1` 搭配 TUI `0.21.0`，以及 DSH `0.2.2-rc.5` 搭配 TUI `0.20.2`。

**历史记录（TUI 0.21.0）。** 在一次性 rootless 容器中，为临时 profile 授予精确版本豁免后，TUI `0.21.0` 能在 DSH `0.3.0-rc.1` 上启动。实测可见 MPD 状态栏和 `/mpd team` 的空团队页面。版本豁免需要 profile 所有者自行接受崩溃或数据丢失的风险，MPD 不会自动授权。常规安装建议使用上方的默认组合。测试记录见仓库中的 `evidence/dsh-030rc1-tui-021/install/20261212T163450Z/result.json`。

## 2. DSH 核心从 `0.2.1-rc.5` 到 `0.3.0-rc.5`

`engines.dsh` 包含 `0.3.0-alpha.1` 及 `0.3.0-rc.1` 至 `0.3.0-rc.5` 的所有候选版本。预设会探测 `tool-document` 和 `tool-cordis`，并在旧宿主上保留 `tool-office`。适配器会识别根工具注册表，在新旧两代注册表上均采用批量执行。

DSH `0.2.2-rc.5`、`0.2.2-rc.3`、`0.2.2-rc.2`、`0.2.2-rc.1` 与 `0.2.1-rc.5`
继续保持接纳。**`0.2.2-rc.4` 被 `engines.dsh` 范围接纳，但本发布既没有单独声明、也没有单独测量它**：
它由范围接纳，从不单独成行。rc.2 → rc.3 这一跳是**纯打包**（波次契约 §3 F1–F5）：宿主自己的层仍在相同行号声明
`agent-team` / `tool-agent-team` / `ui-agent-team`，`ctx.agentTeams` 仍是那六个成员的任务看板服务，
`standard` preset 逐行完全一致，被探针检查的接缝无一变化，rc.3 团队包的 `src/` 树与 rc.2 副本对比也完全
相同；唯一的新包是 `@deepseek-ai/dsh-deepseek-chat-import`（没有工具、不碰团队平面），而 `engines.dsh`
本来就接纳它。
下表仍是两列，因为它比较的是**旧宿主**；rc.3 的门禁臂由本波测量（契约 §D6），记录文本存放在
`evidence/verify-022rc3/`，而完整挂载中的逐行激活测量属于本波的挂载车道，不在本页。

**rc.3 → rc.5 这一跳是纯打包 / 纯兼容，它带来恰好两处本 bundle 不消费的 API 可见变更**（波次契约 §3
F5/F6）。整个 `@deepseek-ai/*` 闭包按 patch 级同步前进；每一个第三方 pin（`@deepseek-ai/cordis ~4.1.0`、
`cordis-plugin-loader ~1.1.0`、`schemastery ~3.19.0`、`commander ^15`、`js-yaml ^4.3.2`、
`node-addon-require-builtin ^0.1.9`）在 rc.3/rc.4/rc.5 之间逐字节相同，`engines.node` 保持 `>=24.9.0`，
因此没有 loader / patch 方言变化、没有增删改任何 Cordis 服务 id、没有 `standard` preset 行变化、没有
agent-preset schema 变化、也没有团队服务配置或工具变化。两处例外是：

- **`CONTENT_REFUSED`（rc.4，`dsh-llm`）。** 为 DeepSeek 的 `refusal` 停止原因新增的完成码，此前它表现为
  `MALFORMED_RESPONSE`。**本 bundle 不消费它：** 我们从不读取完成码 / 停止码。`CONTENT_REFUSED`、
  `finishCode`、`finish_code`、`finishReason` 与 `finish_reason` 在 `packages/**`、`scripts/**`、
  `skills/**`、`presets/**`、`templates/**`、`extensions/**` 与 `cordis.patch.yml` 中**零出现**；本 bundle
  唯一携带的 `stopReason` 是 SUBAGENT-SPAWN 的结果字段，按自由字符串归一，没有 `switch`、没有枚举、
  也不对未知值抛错。
- **`searchProvider` 基础默认值被移除（rc.5，`dsh-base`）。** `dsh-base` 的 `cordis.patch.yml` 删掉了
  `searchProvider` 那一行；`dsh-web` 改为按请求路由选择提供方，`WebSearchRequest` 新增宿主内部的
  `llmProvider`。**本 bundle 不消费它：** `searchProvider`、`search_provider`、`WebSearchRequest`、
  `llmProvider`、`ctx.web` 与 `web.search` 在发布源码中**零出现**（这些词只出现在 `evidence/**` 里对
  **宿主自己**各行的记录中）。本 bundle 唯一的 web 行是 `tool-web`，`config: {fetch: true,
  searchTimeoutMs: 60000}`，没有 provider 叶子；也没有任何 bundle patch 行打开 `web:` 配置块。

有一个后果值得记录而不是修复：`docker/lib/live-verdict.ts` 把 `live.<plane>.noMalformedToolJson` 判在
`MALFORMED_RESPONSE` 这一 turn-error 前缀上，而 `CONTENT_REFUSED` 的 turn 不匹配该前缀——于是**rc.4 之前
针对 DeepSeek 拒绝的假红消失了**，并且没有任何断言被削弱，因为该臂的另一个合取项（畸形工具块数为零）
才是真正的测量。`live.<plane>.noErrorTurns` 仍然会在被拒绝的 turn 上失败，这是诚实的：那一 turn 确实
没有把活干完。注意：rc.4 由对整跳的这次审计覆盖，而不是由它自己的挂载覆盖——没有单独跑过 rc.4 的
挂载（契约 §6）。

| | `0.2.1-rc.5` | `0.2.2-rc.1` |
|---|---|---|
| 安装 | 保证——`dsh plugin --profile w add <repo root>`，退出 0 | 保证——同一条命令，退出 0 |
| 挂载与启动 | 保证——`bundle-lifecycle` PASS，所有启动检查为真，无 home 副本，卸载干净 | 保证——`bundle-lifecycle` PASS，同样的检查 |
| `mpd` preset 创建 | 保证 | 保证——在当前树上实测的行对齐：`0.2.2-rc.1` 上 `mpd` preset 挂载 **29 个声明中的 28 个活跃行**，已发布的 `standard` preset 为 **28 中的 27**，`tool-office` 记为**守卫式 NOTE** 且 `problems: []`；`0.2.2-rc.2` 上是精确的 **28/29 对 28/29**，没有缺失、多余或有问题的行；自测的**六条**负向对照全部按预期变红。守卫式多余行归为 NOTE 的规则是**已声明的门禁语义变更**、正接受独立评审，不是本页背书的既成事实。 |
| 模型路由（`agentOptions`） | 有效 | 有效——见下文 |
| 经适配器的工具调用 | 有效 | 在下面的批量 API 修复**之后**有效 |
| `list_agents` | **不可用**——已声明的能力减值 | 可用——根插件自己注册它 |

**这条安装保证依托什么。** 上面两行都是两台宿主（`0.2.2-rc.2` 与 `0.2.2-rc.1`）上**实测的退出 0**，
前提是 harness 安装与 profile 都位于**本 checkout 之外**。这个前提很要紧：如果 QA 沙箱落在仓库**内部**，
`createRequire` 会沿着目录向上走进 checkout 自己的 `node_modules`，而那里同时存在两代团队包，于是
harness 的插件兼容门禁会拒绝本 bundle，在任何一台宿主上都报 "installation rejected"。那次拒绝是
**锚点**的性质，不是 bundle 的——已作为边界测量并记录。实测安装：rc.1 退出 0、rc.2 退出 0（T8 的
干净锚点运行，记录为 `.qa-tmp/r3/t11/install-dsh-022.log` 与 `install-dsh-022rc2.log`）；污染锚点的拒绝
记录见验证者的 `evidence/verify-022rc2/2026-11-14T03-02-10Z/logs/`。

**上游改了什么。** `0.2.2-rc.1` 把 cordis 移到 `~4.1.0`、loader/include 移到 `~1.1.0`、timer 移到
`~1.2.0`、schemastery 移到 `~3.19.0`、cosmokit 移到 `~1.9.0`，并给 CLI 增加了
`engines.node >= 24.9.0`。它发布说明里那四条头条破坏性变更（没有 `agent/request` 监听器、没有
`tools.resolve`、没有 `executable` 工具属性、没有 Session Projection 注册）都不触碰本树：一次盘点确认
这些一个都没用到。

**有一处破坏性变更不在那份清单里，是一次挂载发现的。** `ToolsService.execute` 从单个
`ToolExecutionInput` 改成了批量形状——`ToolBatchInput { calls: [{ type: 'tool-call', id, name,
arguments: <raw JSON string> }], … }`，返回 `ToolBatchResult`。我们的盘点（搜的是 `tools.resolve` 与
`executable`）漏掉了它；`bundle-lifecycle` 挂载以
`ADAPTER_TOOL_CALL=fail:Tool batch execution failed` 抓到了它。适配器被修成发送批量形状（现在两台宿主
都通过同一次挂载），而这个发现留在记录里：发布说明不是一份完整的破坏性变更清单。

**模型路由通过 `agentOptions` 仍然有效——但只在本次波次真正演练过的那一个点上。** 在 `0.2.2-rc.1` 上，
一次 CONSULT spawn 的请求 `agentOptions` 仍然选择模型，证据是子会话自己的请求头：子会话跑的是
`agentRoutes."Junior Engineer"` 配置的模型，而父会话跑的是另一个。这是**一个**点，不是四个。
`TeamExecutor.spawn`、`resolveRunRoute` 与 roster provider 的 `applyRoute` 共用同一个接缝，但本次波次
没有单独演练其中任何一个：它们仍是**已声明的边界**，不是已证明的结果。证据是一次真实运行，而不是读代码。

**旧宿主上已声明的能力减值：`list_agents`。** `0.2.2-rc.1` 从
`@deepseek-ai/dsh-tool-subagent-control` 移除了 `./list-agents` 子路径导出（根插件现在自己注册
`list_agents`，已发布的 `standard` preset 也删掉了那一行）。模块路径已无法解析的行不可能保留，因此
`presets/mpd.patch.yml` **删除**了它的 `tool-subagent-list-agents` 行。实测后果：在 `0.2.2-rc.1` 上
`mpd` preset 挂载 29 个声明中的 28 个活跃行，而 `standard` 为 28 中的 27，`tool-office` 记为**守卫式 NOTE**（`problems: []`），自测的六条负向对照全部按预期变红；在 `0.2.1-rc.5` 上同一个比较会
报告*“the mpd preset does not mount active row(s) the installed standard preset mounts:
tool-subagent-list-agents”*。

**旧宿主上的用户仍然拥有一个可用的 bundle，只是少了一项能力。** 它仍然能安装、挂载、运行——
`bundle-lifecycle` 在 `0.2.1-rc.5` 上退出 0，所有启动检查为真，没有残留——但 `list_agents` 在那台
harness 上不再由本 bundle 的 preset 提供。这就是本次发布的已声明能力减值，而不是“没有影响”。

**为什么条件行不是解法。** loader 在尊重 `disabled` **之前**就解析行的模块路径，因此保留该行会让
`0.2.2-rc.1` 上的启动失败；在这一点上，不存在一个能横跨两台宿主的单一 preset。删掉它是艰难的选择，不是
偷懒。同一波还从已发布的 preset 镜像了另一处行守卫：`tool-plugin-manager` 的 `disabled` 改为
`!ctx.get('profileContext')`——在 `0.2.2-rc.1` 上它是激活的，而在 `0.2.1-rc.5` 上因为那台 harness 没有
`profileContext` 服务，表达式求值为 disabled，旧宿主保持原来的行为。

### 2.1 `0.2.2-rc.2`：团队平面归宿主所有，旧代由三行承载（0.19.0）

`0.2.2-rc.2` 把三个团队包改名为 `@deepseek-ai/dsh-agent-team`、`@deepseek-ai/dsh-tool-agent-team` 与
`@deepseek-ai/dsh-client-ui-agent-team`，并且会在激活时对 rc.1 行携带的配置键**抛错**（服务行上的
`maxMembers` / `maxMessageBytes` / `disposalTimeoutMs`，工具行上的 `interrupt` / `freshProvider` /
`forkProvider`）。

**在 `0.2.2-rc.2` 上，本 bundle 一行团队行都不挂。** 那一代宿主自己的层已经声明了这个平面：
`dsh-base/cordis.patch.yml` 携带 `- id: agent-team`（`@deepseek-ai/dsh-agent-team`，配置
`{maxTasks: 256}`）与 `- id: tool-agent-team`（`@deepseek-ai/dsh-tool-agent-team`），`dsh-web-app`
携带 `- id: ui-agent-team`（`@deepseek-ai/dsh-client-ui-agent-team`），三者都未禁用。此时再挂一行
bundle 行就是**重复注册**——实测启动报 `service "agentTeams" has been registered at <TeamService>` 与
`prompt section "team:policy" is already registered`，且有两个条目未激活。因此三个 `-rc2` 行是**删除**
而不是禁用，`package.json` 也不再声明任何团队包。

**在 `0.2.2-rc.1` 上，本 bundle 的三行就是那个平面**（`mpd-agent-team`、`mpd-tool-agent-team`、
`mpd-ui-agent-team`，配置与已发布版本一致），因为该宿主的 `dsh-base` 不声明任何团队行。它们的包由
**宿主安装自身的嵌套副本**提供：空 profile 配 rc.1 宿主能正常 import
`@deepseek-ai/dsh-experimental-agent-team`，而同一个空 profile 配 rc.2 宿主则报
`Cannot find package '@deepseek-ai/dsh-experimental-agent-team'`。因此本 bundle 不内置该包。

判定由一个 guard 完成，而且它是**组合**而非重写：
`（已发布的 dsh-tui 条款，与 HEAD 逐字节相同） || （代际 + 可解析性条款）`。TUI 那一半保持原有姿态
（只作用于第 1-2 行，那里抛错即保持启用）；另一半从 `process.argv[1]` 之上最近的
`@deepseek-ai/dsh/package.json`（取 realpath）判定代际，仅当它不可读时才用 `createRequire` 查
`baseUrl`，最后问该行的包能否从 profile 的 `node_modules` 或本次 dsh 安装解析到。不可读或有歧义时
禁用这些行并向 `<root>/.mpd/logs/mpd-patch-guards.log` 写**一行**，同时尊重
`MPD_DSH_TEAM_ROWS=old|new|off`；抛错即保守禁用。**旧有正文没有被重写**：安装器自测用 sha256 钉住
已发布的 TUI 条款；若将来某台宿主不再携带该包，guard 会**禁用并记日志**，而不是静默丢掉这个平面。

**预设里也随之移动了一行。** rc.2 的 `standard` preset 挂载 `tool-office`
（`@deepseek-ai/dsh-tool-office`，来自 rc.2 的 office kit）；rc.1 的既不声明该行、也不存在该包。
`mpd` preset 以**挂载守卫**声明 `tool-office`，因此该行在 rc.2 上**启用**、在 rc.1 上**禁用**。门禁现在
把**带守卫**的多余行归为 NOTE，把无守卫的多余行仍判 FAIL；那是已声明的门禁语义变更、正接受独立评审，
不是本页背书的既成事实。

**`tool-office` 因宿主而异——两种表述不得混为一谈。** 在 `0.2.2-rc.3` 上这条守卫行是 **ACTIVE**：该宿主的
`dsh-web-app` 仍然声明 `@deepseek-ai/dsh-tool-office@0.2.2-rc.3`，`standard` preset 仍然挂载它，包也能解析，
因此该行启用。在 `0.2.2-rc.1`——以及 `0.2.1-rc.5`——上它仍是**守卫式 NOTE**：那里没有这个包，该行禁用。
`0.2.2-rc.3` 也保持 rc.2 的团队平面姿态不变：宿主自己声明全部三个团队行，因此本 bundle 一个都不声明
（波次契约 §3 F1/F2）。该行的 `0.2.2-rc.5` 坐标**没有被本发布单独测量**：被测量的是 `dsh-web-app` 的 lib
与 patch 相对 rc.3 逐字节相同（F5），因此本段所依托的声明没有改变——本页不声称在 rc.5 上重新挂载过该行。

**适配器的规则也随之改变——存在不等于可服务。** `0.2.2-rc.2` 保留的 `ctx.agentTeams` 是**只含任务看板**
的服务（`isEnabled`、`setEnabled`、`createTask`、`getTask`、`listTasks`、`updateTask`）；
`membership`、`tryMembership`、`listMembers`、`spawnTeammate`、`sendMessage`、`interrupt` 与
`waitForChange` 都已移除，工具插件只注册四个工具而不是九个。因此适配器改为探测**可执行性**——
`spawnTeammate`、`sendMessage`、`interrupt`、`waitForChange` 必须都是函数——而不是存在性；官方服务
无法执行时，它记一行日志并回落到 native 执行器，同时在 `teamExecutorNative` 旁报告新的
`teamExecutorOfficial` 能力标志。`TEAM_TASK_METHODS` 与任务看板路径保持不变。

**激活规格现在两种形状都发送。** `0.2.2-rc.2` 把 `SubagentActivationSpec` 拍平了——request 字段从
`spec.request.*` 移到 `spec.*`——而 `0.2.2-rc.1` 仍读取嵌套的 `request` 镜像。本 bundle 现在两种形状都填，
因此两代宿主都能解析该规格；这一改动已在已安装的 `0.2.2-rc.1` 与 `0.2.2-rc.3` 运行时以及发布用 Docker
实机车道上验证。

**边界。** 以上记录的是 patch、preset 与适配器**实际做什么**；重复注册是**实测的启动失败**，而完整
挂载中的逐行激活测量属于本波自己的挂载车道（`evidence/` 下），不在本页。

## 3. DSH-TUI 宿主从 `0.18.0` 到 `0.21.4`

`dsh-plugin.json` 与 `packages/mpd-tui-plugin/dsh-plugin.json` 都声明
`compat.hosts: ["@deepseek-harness-tui/dsh-tui@0.18.0", "@deepseek-harness-tui/dsh-tui@0.19.0",
"@deepseek-harness-tui/dsh-tui@0.20.0", "@deepseek-harness-tui/dsh-tui@0.20.1",
"@deepseek-harness-tui/dsh-tui@0.20.2", "@deepseek-harness-tui/dsh-tui@0.21.0",
"@deepseek-harness-tui/dsh-tui@0.21.1", "@deepseek-harness-tui/dsh-tui@0.21.2",
"@deepseek-harness-tui/dsh-tui@0.21.3", "@deepseek-harness-tui/dsh-tui@0.21.4"]`，而
`dsh-distribution.json` 的 `host-tui` 引用写的是 `0.21.4`。`verify:tui-admission` 断言这份已发布的
波段，而不再只是相信字段。

TUI 0.21.0 至 0.21.4 将 JavaScript 放在 `lib/bundle`，将类型声明放在 `lib/types`。MPD 可以定位打包入口和带源码标记的分块，同时保留对 0.20.2 及更早版本独立 JavaScript 文件的支持。

**`0.20.2` 相对 `0.20.1` 是仅坐标的移动**（波次契约 §3 F7–F9）：它存在的目的正是抬高已声明的 harness
上限。每一条 `@deepseek-ai/dsh-*` peer `||` 链都追加 `|| 0.2.2-rc.4 || 0.2.2-rc.5`，精确钉定的
`dsh-web` / `dsh-web-deepseek-api` 从 `0.2.2-rc.3` 移到 `0.2.2-rc.5`；`engines.node`（`^22.19 || >=24`）、
19 个 `exports` 键、`bin`、`imports` 与 `files` 均未变。接缝也无变化：`lib/types/api.d.ts` 与
`lib/types/panels.d.ts` 在 `0.20.1`/`0.20.2` 之间**逐字节相同**；`tuiPanels` 存在
（`lib/types/dsh-adapter/panels.d.ts`，`name="dsh-tui-panels"`，`TUI_PANEL_API_VERSION = 1`）；
`lib/types/ui.js` 的 dashboard 接触点仍在同一路径解析；`cordis.patch.yml` 长度相同（24,831 字符）、
首尾一致。本 bundle 的 15 个 `tui*` 接缝无需改动。**配对律：**harness rc.4/rc.5 跑在 TUI `0.20.1` 上
超出该 TUI 发布声明的 peer 契约，会产生启动漂移警告，因此两个 pin **必须一起移动**——不存在可接受的
部分移动。有一处差异仍声明为**未证实**：宿主的 `lib/types/dsh-adapter/index.d.ts` 恰好增长 +277 字节、
首尾相同；它至多是增量（`Config` 是该插件仅可选的输入面），本发布不依赖它。

**`0.20.1` 相对 `0.20.0` 是仅坐标的移动**（波次契约 §3 F7/F8/F10：每一条
`@deepseek-ai/dsh-*` peer 范围都追加 harness `0.2.2-rc.3` 而**下限不变**，patch 文件零增量，本 bundle
用到的 15 个 `tui*` 接缝都在相同的 file:line，唯一的内容变化是启动器 feed 版本 `0.20.0` → `0.20.1`）。
本 bundle **声明**支持的宿主集合是**写死的数据**，不是被发现的事实：
`specs/tui-hosts.json` 点名这五台宿主，门禁的 COMPAT 车道有五条臂——四条在每次静态运行中都无需宿主即可
跑，另有一条只有在能发现宿主时才跑：

- `COMPAT.band:<label>`——每份清单的 `compat.hosts` 都是非空的 `@scope/name@x.y.z` 坐标数组（每份清单一条臂）。
- `COMPAT.band-parity`——两份清单声明**相同**的波段，因此这一对不会各自漂移。
- `COMPAT.distribution-ref`——`dsh-distribution.json` 的 `host-tui` 引用位于该波段**之内**。
- `COMPAT.declared-hosts`——`specs/tui-hosts.json` 里点名的**每一台**宿主都位于每份清单的波段**之内**。
  这条臂读的是写死的数据，从不查询被发现的宿主；因此从任一清单删掉一台已声明的宿主，即便 CI 只安装了
  另一台宿主，门禁也会变红：这份缺失藏不到“这台机器恰好装了哪台宿主”后面。
- `COMPAT.host-version`——**被发现**宿主的精确版本位于波段之内。发现不到宿主时，这条臂报告
  `BOUND — NOT CHECKED — <reason>`，而不是悄悄通过；`--static-only` 按构造总是这样报告，并且它自身
  退出 3，因为静态运行绝不是准入裁决。

“已声明集合”这条臂与“被发现宿主”这条臂回答的是两个不同的问题，谁也替代不了谁：前者证明**声明**覆盖
两台宿主，后者证明**这台机器**上的宿主是声明所接纳的。两者都不是对**两台**宿主的一次实时准入。本次发布的
门禁运行发现的宿主是 `0.18.0`，所以 `COMPAT.host-version` 针对 `0.18.0` 通过，整次运行报告
**PASS——49 条臂通过，1 条允许偏差、5 条边界**（这是**本地**产物树上的运行，它发现的环境宿主是 0.18.0；同一提交上的 CI 装的是 0.19.0，报的是 48 条臂 / 1 条偏差 / 6 条边界——同一道门，两种宿主条件）。`0.19.0` 的结果是下面那份更早的实测：

- 宿主自己的准入链针对 **`0.19.0`** 跑过：`validateHost: ok`，两份清单都协商为 `compatible`（那次更早的
  运行报告 43 条臂，在本波加入五条 COMPAT 臂之前）。
- `0.18.0` 的结果作为更早的实测继续成立：两份清单都答 `validatePlugin: ok` 与 `negotiate: compatible`。

**准入指南与准入链在两个 tag 上是逐字节相同的**，所以第二个结果不是抽样巧合：指南的 blob 在两个 tag 上
都是 `6b9dfd3…`（99,723 B），`permissions-0.1.json` 注册表都是 `f36cb6e…`，十一个准入决策源文件全部
未变。`0.19.0` 自身只改了 DSH peer 范围（增加了 `0.2.2-rc.1`，同时保留 `0.2.1-rc.5`）、`/update`
编排、一条 subagent 通道通知，以及一次第一方 feed 重钉。没有准入返工要做，我们也没有编造任何返工。

在旧 TUI 宿主上会降级什么：**本 bundle 声明的东西里没有**。七个运行时绑定界面与可选的
`DecisionEvents` 契约行为完全相同；该契约本来就声明为可选并带写明兜底，且没有请求任何拦截权限。

## 4. DSH-Go：视图 v1 永远在，视图 v2 按需选用

原生界面是唯一一个“旧”指的是旧**应用**而非旧 harness 的平面：

- **保证：** 每个面板都在 `dsh-go/views/` 下指名一份手写静态视图，而它们都是视图 **v1**——任何协议 1
  应用都能画的形状。
- **降级：** 面板运行时构建的树是 v2，适配器的 `adaptView` 会为无法接受 v2 的应用重写它们（标签页变成
  带标题的分节堆叠，grid 变成列表，badge 变成文本，`divider`/`spacer` 消失，`style`/`accent` 被剥离，
  metric 的标签与数值保留）。
- **不可用：** 在只支持 v1 的应用上使用 v2 独占的视觉语言——这是刻意的，而且同一棵树是**降级后**提供，
  而不是被扣下。
- **完全没有桥：** 什么也不注册，只打一行 `dshGo=absent`，零定时器、零轮询。

细节、七个插槽、按语言的上限与门禁见 [`dsh-go-standard.zh-CN.md`](dsh-go-standard.zh-CN.md)。

## 5. 展示元数据：图标、`meta` 包装与 `meta.detail`

`0.2.2-rc.1` 改变了 WEB 插件管理器界面：会话列表会渲染插件图标，插件管理页获得了富文本详情和更好的
布局/导航行为，并且——引用发布说明原文——*“Stop reading separate package.json files for subpath plugins;
display text and icons must use the corresponding subpath exports.”*

**图标契约没有变。** 图标是 `package.json` 的顶层字段 `DshPackageManifest.icon?: string`：*“SVG, PNG,
JPEG, or WebP file relative to this manifest's directory, at most 256 KiB and contained there after realpath
resolution.”* 这段措辞在 `0.2.1-rc.5` 与 `0.2.2-rc.1` 上完全相同，它是可选的，并在整个波段内保持稳定。
本仓库本来就声明了 `"icon": "./icon.svg"`，通过 `files` 发布该文件，并导出 `"./package.json"`、
`"./icon.svg"`、`"./locale/*.json"`——所以它早已合规，无需改动。

**本波修掉了一个真实且既有的缺口，这是一个好发现，而不是升级引入的缺陷。** 我们的 `locale/*.json`
是**扁平**的（`{title, description}`），而宿主读的是 `{"meta": {title, description}}`。两个文件现在都
带 `meta` 包装。有了包装，宿主还接受 `meta.detail`——一个指向 markdown 文档的路径，会被渲染成插件的
富文本详情页。本 bundle 把 `locale/en.json` 指向 [`plugin-details.md`](plugin-details.md)，把 `locale/zh.json` 指向
[`plugin-details.zh-CN.md`](plugin-details.zh-CN.md)；这两个文件在同一波中创建，打包产物必须包含它们
（它们随 `files` 里的 `docs/**` 一起发布）。

本波并没有在插件管理器里真正渲染并验证过这些：它是由清单字段和发布文本陈述的，locale 形状则按宿主的
读取器核对。诚实的边界是：这个**页面**就是宿主渲染的 markdown 文件，它的内容就是
[`plugin-details.zh-CN.md`](plugin-details.zh-CN.md) 里面向用户的摘要。

## 6. 已声明的边界

- **没有真机，没有 Flutter 宿主。** DSH-Go 半边是针对已发布标准、钉住的规范数据和服务替身证明的；像素
  由读者自己核对。
- **是挂载，不是每一条路径。** `bundle-lifecycle` 在两台 harness 上证明了安装、组合、启动、工具调用、
  preset 与卸载；Docker 真机车道是**最后**一步，没有 rootless 守护进程时可以跳过——而跳过永远不是通过。
- **`0.2.1-rc.5` 是在挂载层面证明的**，并带有上面那一项已声明的能力减值。我们不声称 `0.2.2-rc.1` 的
  每一种行为在它上面都存在。
- **`0.2.2-rc.4` 只被范围接纳，从未单独测量。** rc.3 → rc.5 这一跳被当作一次打包变更审计（F5/F6）；
  rc.4 是它那两处 API 可见变更所属的中间版本，本页报告它们是因为目标版本携带它们，而不是因为跑过
  rc.4 的挂载。
- **官方 DSH-Go 检查器没有 vendor**；没有 `MPD_DSHGO_KIT` 时该车道是 NOT-PASSED（退出 3），这是已声明
  的边界，不是绿。
- **未完成的 GitHub Copilot 评审或跳过的门禁均不能算作通过。** CodeRabbit 评审可选，不阻塞合并。发布记录列出实际执行的检查。

## 7. 细节在哪里

[`../CHANGELOG.md`](../CHANGELOG.md) 记录了 `0.22.1` 的变更。DSH 0.3.0-rc.5 与 TUI 0.21.4 的宿主验证记录位于 `evidence/dsh-030rc5-tui-0214/`。修复 TypeScript 对等依赖后，依赖检查和诊断功能的验证记录位于 `evidence/cclsp-typescript-peer/profiles/`。

MPD 0.22.0 搭配 DSH 0.3.0-alpha.1 与 TUI 0.21.0 的验证记录位于 `evidence/dsh-030rc1-tui-021/`。早期版本的测量记录见
`evidence/upstream/0.2.2/2026-11-07T05-45Z/` 下的实测证据包（挂载、路由、行对齐、`0.19.0` 协商探针与
批量 API 发现）以及旁边的门禁记录。DSH-Go 标准见
[`dsh-go-standard.zh-CN.md`](dsh-go-standard.zh-CN.md)；TUI 车道见 [`tui.zh-CN.md`](tui.zh-CN.md) 与
[`tui-admission.zh-CN.md`](tui-admission.zh-CN.md)；约束性规则见 [`../AGENTS.md`](../AGENTS.md) §2 与 §4。
