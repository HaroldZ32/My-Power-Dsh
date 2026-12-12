# mpd-workmate-plugin

**中文** | [English](./README.md)

位于用户 HOME（`~/.mpd/workmate`）的持久、不断演化的 agent 库。

专家名册（roster）中的专家（`mpd-roles-plugin`）**只是 BASE 模板**。一个 *workmate*（工作伙伴）是带独立名称的实例化副本，它：

- **初始化**自基础专家（base specialist）（`mpd_workmate_init`），将基础 persona 复制到 `~/.mpd/workmate/<name>/`（基础对象保持原样）；
- **在每次工作会话后自总结**（`mpd_workmate_reflect`）：追加一条有界的内存条目（超出上限时逐出最旧的条目），合并一个可选的 persona 修订，并重新生成一张简短的 note 卡片——所有文件都**受大小上限约束**（persona ≤ 8 KiB、memory ≤ 8 KiB、note ≤ 1.5 KiB），以保持生成的上下文有界；
- 通过 **note 匹配**（`mpd_workmate_match`）**复用**：如果最佳 note 分数低于阈值，它会报告 `matched: false`，此时应初始化一个新的 workmate，而不是强行使用弱匹配；
- **重命名**（`mpd_workmate_rename`）时是**搬移**其已经演化的身份，而不是重新实例化；**删除**（`mpd_workmate_delete`）默认**先归档**——移出库到 `~/.mpd/workmate/.archive/`，在那里它对 `list`/`match` 不可见但仍可恢复。彻底移除需要显式的 `purge`。

## 库布局

```
~/.mpd/workmate/
  index.json                    # fast library index
  <name>/
    meta.json                   # name, baseId + baseName（内部溯源）, provider/model（仅来源记录——永不作为路由）, readonly, uses, lastTask, renamedFrom
    persona.md                  # evolving persona (seeded from base)
    memory.md                   # independent memory (append + evict)
    note.md                     # short searchable note card
  .archive/
    <name>-<stamp>/             # 已归档（已删除）的实例：不在库中，但可恢复
```

## 命名规则（仅 ASCII）

一个 workmate 名称被接受，当且仅当它**已经是自己 sanitize 之后的形式**且非空：仅 ASCII、小写、`[a-z0-9_-]`。`Alice`、CJK 名称、`a/b`、`..` 与 `.archive` 都会在**任何文件系统调用之前**以 `400 invalid-name` 拒绝，因此库根目录永远不会被当作一个实例寻址。Unicode/CJK workmate 名称是刻意延后的（作为列出的后续项，而不是缺陷）。实例键**就是目录名**；`meta.name` 只是一个显示镜像，会在下一次写入时被修复——这正是"重命名被中断也无害"的原因。

库根目录刻意放在用户的 HOME（跨项目），这是对工作区作用域状态规则（AGENTS.md §6）的、经用户批准的例外。QA 以 `HOME=<sandbox>` 启动，因此测试绝不会触碰真实 home。

## base 解析与自动命名（仅按功能名）

`mpd_workmate_init` 的 `base` 是专家的**功能名** —— 即 `mpd_roles_list` /
`mpd_role_persona` 使用的名称，例如 `Deep Worker`。匹配对大小写/空白/分隔符不敏感
（`Deep Worker`、`deep worker`、`deep-worker`、`DEEP WORKER` 是同一个 base），未知键会被
拒绝，并给出**只列名称**的消息（列出所有有效名称）。名册 **id**（`hephaestus`、
`sisyphus-junior` …）属于内部溯源，**不是** base 键：它会像其他未知键一样被拒绝，且拒绝消息
刻意不回显被拒的键。

省略 `name` 时，实例名由功能名派生：`Deep Worker` 初始化为 `deep-worker-1`，对同一 base 再次
初始化则得到 `deep-worker-2`（计数器会跳过库中已被占用的名称）。

**`baseId` 属于内部信息，永不对外暴露。** 它保留在 `meta.json`（以及库索引）中，作为既有实例的
溯源 —— 不做也不需要迁移 —— 而所有公开投影都会剥离它：`mpd_workmate_list` /
`mpd_workmate_match` 的载荷与 schema、`mpdWorkmate` 服务的 `list` / `get` / `read`、
`GET /plugins/mpd-workmate/{list,roster,get}` 的响应体（`/roster` 路由还会去掉名册 `id`）
以及 Workmates 侧边栏 Tab。因此消费方只能通过功能名得知 base。

## 工具

| Tool | Purpose |
|---|---|
| `mpd_workmate_list` | list instances (name, baseName, uses, updatedAt, note summary) |
| `mpd_workmate_init` | instantiate a base specialist into an independently-named workmate |
| `mpd_workmate_spawn` | 一次性（ONE-SHOT）单次咨询：以 workmate 的人设 + 记忆 + 说明卡执行一次有界委派，走 base **自己的 `agentRoutes` 条目**（见 *模型路由*；路由未配置或格式错误时会以 `AGENT_UNCONFIGURED` **拒绝**，扩展 base 属于 `unrouted` 并照常 spawn，且 `meta.provider/model` 永不决定路由；只读 base 会禁止写入类工具）；在支持 `startActivation` 的宿主上，报告落定后 activation 即被释放；旧版 `start` 回退路径不提供 activation，持久连续性保存在 workmate **记录**中，而不是子会话 |
| `mpd_workmate_reflect` | self-evolve after work: memory append/evict, persona revision merge, note regen |
| `mpd_workmate_match` | rank notes against a task; below threshold → suggest a new init |
| `mpd_workmate_rename { name, new_name }` | 重命名实例：搬移目录键 + 元数据 + 索引键 + note 自引用（见下文） |
| `mpd_workmate_delete { name, purge?, confirm? }` | 删除实例：默认先归档；`purge: true` + `confirm: <name>` 才彻底移除 |

同时提供 `mpdWorkmate` 服务（`list` / `get` / `read` / `rename` / `delete`）。
`list` / `get` / `read` 直接由磁盘派生，因此**下一次调用**就会反映变更（无缓存）：重命名后
`get(oldKey)` 为 `null`、`get(newKey)` 为完整详情。`renamedFrom` 携带先前的键，并且**仅作信息
展示**——它从不用于解析名称，因此之后用旧键调用会以 `no workmate named "<oldKey>"` 失败且没有任何
副作用，而不会静默复活旧目录。

## 模型路由（agent 自己的路由是唯一来源）

spawn 的路由来自 base **自己的 `agentRoutes` 条目**，别无他处（契约 `.mpd/plans/agent-routes-per-agent.md`）：
不存在持久化的槽位，四个 `/mpd-model` 分组只是批量编辑快捷方式，会写入每个成员自己的条目。

- `mpd_workmate_spawn` 每次 spawn 都读取 `mpdConfig.agentRouteOf(baseName)`，因此两次 spawn 之间
  保存的改动，会由**第二次** spawn 携带。路由就是该条目的 `provider` + `model`（外加可选的
  `reasoningEffort`），而该条目自己的 `fallbacks` 链在 spawn 前只消费一次（目录正面列出的第一条候选
  胜出），随后胜出者的推理强度再经过模型能力适配。
- **`meta.provider` / `meta.model` 只是来源记录（PROVENANCE）。** 它们记录实例诞生时的路由，
  **永不**决定 spawn。也不存在默认层：`roles.data.ts` 里随包发布的链不是任何 spawn 可以运行的路由。
- **未配置或格式错误的路由会拒绝 spawn**，给出一个结构化的 `AGENT_UNCONFIGURED` 失败，点名该 agent、
  缺失的叶子（`agentRoutes.<Agent>.provider`、`.model`）与两条修复路径（`/mpd-model`，以及
  `.mpd/mpd.jsonc` 里的 `agentRoutes.<Agent>`）—— 不写入任何内容，也不启动子会话（`spawnAgent` 根本
  不会被触达）。
- **扩展 base**（由扩展贡献的 role）属于 `unrouted`、**不是**拒绝：它使用**它自己声明的**路由 —— 即其
  扩展声明的 provider/model —— 若扩展没有声明，则以 `no route configured for <base>` 失败。
  `mpd_workmate_init` 会把那条路由作为来源记录保存下来。

## 重命名与删除

**重命名**（`mpd_workmate_rename { name, new_name }` → `{ ok, name, from, renamedFrom }`）
搬移整个已演化的身份，绝不重新实例化：目录键、`meta.name`、`index.json` 键、`note.md`
自引用与 `renamedFrom`（先前名称，去重、上限 10）一起搬移。`persona.md` 与 `memory.md` 的字节、
大小上限、`uses`、`lastTask` 与 `createdAt` 都**逐字节保留**，只有
`updatedAt` 改变；`note.md` **仅**在前缀为 `<baseName>-based workmate "<oldKey>".`（即 `autoNote`
写出的确切文本）时被改写——自定义 note 的字节保持不动。归档的团队记录属于历史，刻意**不**重写。
拒绝情形：`new_name` 非法或含非
ASCII → `400 invalid-name`；重命名到同一个键（仅大小写不同的重命名会 sanitize 成同一个键）
→ `400 invalid-name`；目标已存在 → `409 collision`；该 workmate 正在被使用 → `409 in-use`。

**删除**（`mpd_workmate_delete { name, purge?, confirm? }`）默认**先归档**：实例被移入
`~/.mpd/workmate/.archive/<name>-<compactUtcStamp>/`，并立即从 `list` / `match` / 服务中消失。
点号开头的归档目录不是一个可寻址实例，因此永远不会被列出、匹配或修改。`purge: true` 才真正
移除，并且额外要求 `confirm` 等于确切名称——否则调用以 `400 confirm-required` 被拒绝，什么
都不会被销毁。返回结果：归档为 `{ ok: true, name, archived: "<path>", purged: false }`，
彻底删除为 `{ ok: true, name, archived: null, purged: true }`（工具、服务与 HTTP 响应体三者
形状一致）。两条路径都会删除索引键，不会改变任何其他 workmate 的字节，失败的删除也绝不会
留下一个被部分移除的实例。

**先归档在产品内是单向的**：没有任何工具、路由或 GUI 能恢复已归档实例。恢复方式是把目录手动
搬回库中：

```bash
mv ~/.mpd/workmate/.archive/<name>-<stamp> ~/.mpd/workmate/<name>
```

之后该实例会重新出现在列表并可被寻址（目录名即键）。

### 正在被使用时拒绝

两种变更在该 workmate **正在被使用时都会被拒绝**，且不做任何改动：`409 in-use`，并带一个
`blocking` 列表，逐一列出阻塞的团队 id + 成员。"正在被使用"指二者之一：本进程内有一个正在
进行的 `mpd_workmate_spawn`，或者某个团队的成员列表包含它。扫描会同时读取工作区可能持有的
两种记录布局：mpd 自有的 `<workspace>/.mpd/team/teams/<teamId>.json`（权威记录），以及已退役
的旧版 `<workspace>/.mpd/team/<teamId>/team.json`。团队一旦结束就不再阻塞（mpd 自有记录看
`endedAt`；已归档的旧版团队没有 `team.json`），而 mpd 自有记录中状态为 `inactive` 或 `failed`
的成员已经落定，同样不再阻塞。解除阻塞要等运行中的 spawn 结束，**并且**归档（或退休）那些团队，
然后重试变更。注意其必然结果：若某个团队记录的成员名等于某个 roster 角色名，就会阻塞与之相同
的键——因此只要这类记录存在，把任何东西重命名为 `architect` 都会被拒绝。

### HTTP 路由（web profile）

`POST /plugins/mpd-workmate/rename`（`{ name, new_name }`）与
`POST /plugins/mpd-workmate/delete`（`{ name, purge?, confirm? }`），外加既有的
`GET /list`、`GET /roster`、`GET /get?name=` 与 `POST /init`。每个响应都带
`content-type: application/json; charset=utf-8` 与 `cache-control: no-store`：

| 情形 | 状态 | 响应体 |
|---|---|---|
| 重命名成功 | 200 | `{ ok: true, name: <newKey>, from: <oldKey>, renamedFrom }` |
| 归档式删除成功 | 200 | `{ ok: true, name, archived: "<path>", purged: false }` |
| 彻底删除成功 | 200 | `{ ok: true, name, archived: null, purged: true }` |
| 动词错误 | 405 | `allow: POST` 头，空响应体 |
| JSON 请求体非法 | 400 | `{ error }` |
| 名称非法 / 含非 ASCII / 为空 | 400 | `{ error, reason: "invalid-name" }` |
| 未知 workmate（重复删除亦然） | 404 | `{ error, reason: "unknown" }` |
| 重命名目标已存在 | 409 | `{ error, reason: "collision" }` |
| 因正在被使用而拒绝 | 409 | `{ error, reason: "in-use", blocking: [{ teamId, member }] }` |
| 彻底删除未带 `confirm === name` | 400 | `{ error, reason: "confirm-required" }` |

重复删除刻意返回 `404`，而不是幂等的 `200`。路由注册保持惰性（需要 `webServer`），因此
headless profile 只有工具、没有路由。错误响应体永远不会泄漏绝对 `$HOME` 路径。

## GUI（Workmates 侧边栏 Tab）

Workmates Tab 暴露这两种操作：一个**预填当前键**的重命名字段，以及一个显式的两步删除——第一次
点击只打开确认步骤，归档步骤说明这是先归档且可恢复，彻底删除步骤说明它不可撤销并要求输入确切
名称。重命名成功后会重新选中新键；删除会离开详情面板且绝不重新读取已失效的键。页面主体完全
本地化（zh/en），每种拒绝原因都从词典渲染。侧边栏**标签栏文字**仍是硬编码英文 `Workmates`
——这是有记录的延后项（它在 Tab 注册时解析，那里没有本地化的翻译函数可用，与相邻的 AgentTeams
Tab 完全一致），而不是疏漏。

## 团队集成（dsh-agent-teams）

**该 persona 注入钩子自 2026-09-27 起就已缺席 —— 这是时间先后，不是因果关系。** 该钩子曾是打在
**被采纳的** `agent-teams` 主体的 `memberPersona()` 上的补丁：名称匹配某个 workmate 实例的成员，
其系统提示中会注入该 workmate 的 persona + memory，并在每项任务结束时注入一条
`mpd_workmate_reflect` 指令——“captain 检查 note，委托给以 workmate 命名的成员”。该主体于
**2026-09-27** 从组合中退役 —— 此后 `cordis.patch.yml` 与 `presets/mpd.patch.yml` 中没有任何 loader
行指向它，只剩一条注释 —— 而**未被挂载的模块什么也注入不了**，因此**该自动注入从那天起就不可能再
触发**。`de-vendor-and-verify-law` 波次随后**删除**了该主体
（`packages/mpd-agent-teams-plugin/**`，768 个文件），这只是移除了死代码，**没有改变任何运行时行为**：
如今团队内的 workmate 复用 —— 与退役以来完全一样 —— 是 captain 的显式动作
（`mpd_workmate_match` → 委托 → 成员汇报、captain 调 `mpd_workmate_reflect`），而不是运行时拼接进
提示词。要恢复它，属于**官方**团队通路（`mpd-roster-provider-plugin` —— 它已经会为描述中指名 roster
成员的队友做路由）的工作，已记录为后续事项，本波次不实现。`mpd` preset 和 roster profile 中的 captain 指南要求：在委托前先查询 `mpd_workmate_match`；弱匹配 → 初始化一个新的 workmate。

## 构建 / 测试

```bash
bun build packages/mpd-workmate-plugin/src/index.ts --target node --format esm --outfile packages/mpd-workmate-plugin/dist/index.js
bun test packages/mpd-workmate-plugin   # 离线生命周期测试（沙箱 HOME），含重命名/删除
```

任何内嵌只读 deny 列表的 `dist/index.js` 都必须在同一次改动中重新构建：仓库运行的是 `dist`，
不是 `src`。


## 团队自动绑定、优化与 persona 覆盖（波次 W3-C / W4）

**团队批准时的自动绑定。** 已暂存计划被批准时，每个成员按**确定性**规则绑定：显式给出名字 → 绑定或
**拒绝**；否则 `mpd_workmate_match`（得分 ≥ 0.35 且该名字在团队内空闲）→ **复用**；否则在
`workmates.autoInit`（默认 `true`）且库小于 `workmates.max`（默认每工作区 12）时 → **初始化**；否则该成员
保持普通成员，原因 `cap`。成员行会记录走的是哪条分支（`workmateMode`）以及原因（`workmateReason`）。

**`mpd_workmate_optimize {dryRun?, confirm?, pairs?, mergeThreshold?}` 与 `/workmate-optimize`** 合并
「同一专长、各自跑偏」的 workmate：默认 **dry-run**；仅当同一 base、`readonly` 相等、都不在归档、都空闲，
且 note 得分 ≥ 0.6 或 tag Jaccard ≥ 0.5 时才可合并。被合并掉的源会**归档**到
`.archive/<name>-merged-<target>-<ts>/`，绝不 purge。

**`mpd_workmate_persona_set`** 写入带版本的 persona 覆盖：`personaRevision` 递增、`personaHash` 记录字节、
`baseRevision` 是对 base 模板的 CAS 围栏。当 base persona 已经前进时，该 workmate 会报 `defaultUpdated`
与 `baseDriftLines`，而不是静默过期。

**归属：** `meta.workspaces` 记录一个实例的按工作区归属（有上限），因此共享库能看出是哪些工作区在用它。

## dsh-Go 工具卡片

`mpd_workmate_list` 与 `mpd_workmate_match` 还会通过 `output.presentationMeta` 发布原生 **dsh-Go 工具卡片**：
每张卡片都是一棵 v1 视图树（`stack` 标题 → `row` 指标 → `table`），不带数据绑定、不带按钮，并在发布前
按应用的 8 KiB / 40 节点 / 深度 6 工具卡片预算测量。构建失败的卡片返回 `{}`，应用于是回退到通用工具行。
文本 `render` 与输出 schema 均未改动。

## consult 工具的拒绝面（2026-11-05）

只读拒绝清单现为 **十一个**名字（含 DSH 0.3.0 默认启用的 `apply_patch`、`mpd_role_spawn_async` 与 `mpd_role_consult`），叶子清单在两个
spawn 工具之外也包含这两个名字。后果：只读 workmate 既不能启动后台 consult、不能取消另一个
consult，也不能再次委派。阻塞式的 `mpd_workmate_spawn` 本身不变 —— 它骑在同一条异步 spawn 接缝
上，并保持原有报告形状。
