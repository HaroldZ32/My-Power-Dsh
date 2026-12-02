# Agent 工作树

**中文** | [English](./worktree.md)

团队或 cellwork 成员是独立会话，但默认和队长共用同一份 checkout。两个有写权限的成员就会争抢同一个
`.git/HEAD`，一个座位里误跑一次 `reset`，就会把别的座位脚下的分支一起挪走。工作树特性给每个有写权限的成员
一份自己的 git 工作树与自己的分支，并把它作为子会话的**有效**工作目录（`cwd`）下发，于是成员可以并行编辑、
并行提交，队长按任务顺序把它们的分支合并进波次分支。

## 概念

- 工作树是**同一仓库**的第二份 checkout，有自己的 `HEAD`。成员工作树位于
  `<workspace>/.mpd/worktrees/<teamId>/<memberSlug>`，分支为 `agent/<teamId>/<memberSlug>`，以创建时主
  checkout 的 `HEAD` 为基点。
- 移动的只有**有效**工作目录，状态根不动（见下文 D1）：team 记录、邮件、验证循环与 journal 都留在父
  workspace，每个成员读到的看板和队长是同一块。
- 工作树属于**成员**而不是任务：同一个座位在它经手的多个任务之间复用同一份工作树。只读座位（Explorer、
  Researcher 以及分析席）永远没有工作树——它们不能写，给 checkout 只是开销。
- 创建发生在成员拉起/激活时，经由 `mpdWorktree` 服务的 `createForMember` 自动完成；手动 `mpd_worktree_*`
  工具操作同一份索引，用于手工开场、合并或清理。

## 保证

### 状态留在父 workspace

D1：子会话的 `session.header.cwd` 从父会话复制且不可变；拉起时传入 `cwd` 只移动有效工作目录。因此子会话的
状态根——以及沙箱边界——仍然是父 workspace。由此可得：`.mpd/team/`、cell 邮件、验证记录与 journal 都共享在
`<workspace>/.mpd` 下，绝不会被复制进工作树；成员对看板的改动队长立即可见。

### 工作树位于 workspace 根目录之内

D2：工作树**必须**位于父 workspace 根目录之内——默认
`<workspace>/.mpd/worktrees/<teamId>/<memberSlug>`。创建时会解析路径，目标落在根目录之外则按 D2 理由拒绝；
插件绝不会注册这样的路径。

### 根目录之外的工作树对成员只读

成员运行在 `workspace-write` 沙箱下，围栏就是父 workspace，并且会重新规范化路径（符号链接式的授权也会被
拒绝）。因此检出在根目录之外的工作树对成员是**不可写**的，即使路径被交给它也一样：实际上就是只读。要放行
必须由**宿主**层添加 `sandbox-policy.additionalWritableRoots` 行，那属于部署方，本 bundle 不负责。

## 成员工作流

1. **创建**——拉起成员时（或按需调用 `mpd_worktree_create`）为它创建工作树与分支，两者都登记在
   `<workspace>/.mpd/worktrees/index.json`。
2. **cwd**——拉起请求把工作树路径作为成员的有效工作目录下发。压缩/重启（reseed）会重新下发同一路径，因此
   被重启的座位仍留在自己的工作树里。
3. **工作与提交**——成员编辑、跑自己的门禁，并在 `agent/<teamId>/<memberSlug>` 上提交。它拥有那个 `HEAD`，
   绝不在主 checkout 里提交。
4. **合并**——评审结论落地后，队长用 `mpd_worktree_merge` 把成员分支合并进波次分支（默认目标：主 checkout
   的当前分支）。
5. **回收**——团队结束、执行器释放成员后，MPD 会回收符合条件的成员工作树，并保留分支。使用
   `mpd_worktree_remove` 可以显式移除工作树及其分支。

**合并是手工的、由队长驱动。** 没有合并队列，合并后也不会自动跑门禁：合并顺序由队长决定，合并由队长执行，
并在合并后的 tip 上重跑波次门禁。`mpd_worktree_merge` 会拒绝处于 detached 或有被跟踪改动的脏主 checkout，
拒绝受保护分支（`master`、`dev`）除非 `force: true`；发生冲突时执行 `git merge --abort`，报告冲突文件并且
不做任何改动。在任一操作使用记录中的分支之前，`mpd_worktree_remove` 与 `mpd_worktree_merge` 都会用 git
为该 worktree 报告的符号分支（`git symbolic-ref --quiet HEAD`，去掉 `refs/heads/` 前缀）重新校验它，
并对两种操作都拒绝 `protectedBranches` 中的分支，即使 `force: true`。worktree 目录已消失时无法回答 HEAD：
`mpd_worktree_remove` 会剪除陈旧记录而不做实时比较（分支已不存在时 `branchDeleted: false`），
`mpd_worktree_merge` 仍然拒绝。创建在 `git worktree add` 之前就应用同一列表：`mpd_worktree_create` 与成员服务的
reattach 恢复都会以 `protected-branch` 拒绝 `protectedBranches` 中的分支名，并且只接受短分支名
（`refs/...` 写法会以 `invalid-branch` 拒绝，且发生在任何分支、HEAD、工作树或索引变更之前），因此工作树
不可能建在受保护分支上、再被上述复检卡死。

## 工具

| 工具 | 作用 |
|---|---|
| `mpd_worktree_create { name, teamId?, member?, base?, branch?, repo? }` | 创建工作树与分支；`slug` 必须匹配 `[a-z0-9][a-z0-9._-]{0,79}`，路径必须在 workspace 根目录之内，路径不得已存在、名字不得已注册；返回 `{ name, path, branch, base, repo }` |
| `mpd_worktree_list {}` | 把 `git worktree list --porcelain` 与索引合并；每条报告 `{ name, path, branch, repo, exists, dirty, ahead, behind, merged }` |
| `mpd_worktree_status { name }` | 单个条目的同一份记录；未知名字是结构化错误 |
| `mpd_worktree_merge { name, into?, force? }` | 把成员分支 `git merge --no-ff` 进 `into`（默认主 checkout 的当前分支）；拒绝上述条件；成功则把条目标为已合并并返回 commit，冲突则中止并返回 `{ merged: false, conflicts: [...] }` |
| `mpd_worktree_remove { name, force? }` | 删除工作树和分支。有改动或未合并的工作树需要 `force`；已自动回收的记录只会尝试删除保留的分支。 |
| `mpd_worktree_adopt { key, path, branch }` | 操作者核对并明确确认旧工作树后，为该工作树登记当前 Git 身份，供日后自动回收。 |

分支默认是 `<branchPrefix><slug>`（`branchPrefix` 默认 `agent/`）。经由服务创建的成员使用 D3 形状
`agent/<teamId>/<memberSlug>`；`base` 默认主 checkout 的当前 `HEAD`（分离头时用 SHA）。

## 配置

这些旋钮是 `cordis.patch.yml` 中 `mpd-worktree` 挂载行的 row config：

| 键 | 默认值 | 含义 |
|---|---|---|
| `enabled` | `true` | 总开关；`false` 时所有成员都在共享 checkout 中拉起 |
| `dir` | `<workspace>/.mpd/worktrees` | 工作树根目录 |
| `repo` | workspace 根目录（当它是 git 仓库时） | 创建工作树所用的仓库 |
| `base` | 主 checkout 的 `HEAD` | 新工作树的基点 ref/分支 |
| `branchPrefix` | `"agent/"` | 默认分支名的前缀 |
| `protectedBranches` | `["master","dev"]` | 创建拒绝该分支名；删除/合并拒绝记录中的分支（即使 `force: true`）；合并目标除非 `force: true` 否则拒绝 |
| `max` | `32` | 已登记工作树的上限 |

## 降级规则

默认开启，降级绝不失败。如果 workspace（或配置的 `repo`）不是 git 仓库、创建失败、或插件被禁用，成员就在
**不带** `cwd` 的情况下拉起——与今天的共享 checkout 行为完全一致——并通过 adapter 的行日志记**一行**。降级
拉起不是错误，也绝不阻塞看板。

官方执行器回退是一条已声明的边界：官方 `teams.spawnTeammate` 路径带不了 `cwd`，因此该成员在共享 checkout
中运行并记一行日志。只读成员同理，它们按设计被跳过。

## 声明边界

- 合并是手工的、由队长驱动；没有自动合并队列，合并后也不会自动跑门禁。
- 在宿主添加 `additionalWritableRoots` 条目之前，workspace 根目录之外的工作树对成员只读；本 bundle 不提供
  这样的条目。
- 工作树所用的仓库必须位于 workspace 根目录处或其之下：插件会规范化该仓库的 git 顶层目录，对落在 workspace
  根目录之外的仓库以 `repo-outside-workspace` 拒绝。因此，本身是更大 git 仓库子目录的 workspace 会被拒绝；
  仓库位于 workspace 根目录或嵌套其下则受支持。
- 官方执行器回退带不了 `cwd`，因此这样的成员在共享 checkout 中运行。
- 手动结束和自动结束团队使用相同的回收检查。团队必须已经归档，且 MPD 能够确认成员的执行器和工作树已不再
  使用。后续顶层会话回合或团队审批会重试旧运行或清理中断留下的条目。每轮最多检查索引中的八棵工作树，重启后
  也会接着轮转检查。Cellwork 规划、执行和嵌套团队的工作树会保留，因为当前会话的租约无法确认前任成员的会话
  已关闭。成员记录中仍有 `handoff` 时也会保留工作树。确认旧会话已关闭，并检查工作树和分支后，可用
  `mpd_worktree_remove { name }` 手动处理。缺少分配标记的旧记录需要操作者明确认领。
  [插件说明](../packages/mpd-worktree-plugin/README.zh-CN.md#自动回收团队工作树) 提供认领步骤和中断恢复办法。
- 回收会保留分支的最新提交、手工创建的工作树和项目持有的 checkout。有已跟踪文件改动、未合并提交、用户文件
  （包括被忽略的文件）、未知 CodeGraph 条目、锁或 Git 状态不匹配的工作树都会保留。可回收的缓存包括已确认
  完成的 CodeGraph 数据库、生成的忽略文件和 MPD 初始化冷却标记。数据库附属文件和守护进程文件会保留。
  保留原因写入索引，发生变化时会在工作树插件日志中汇总。清理期间新出现的文件也会保留工作树。如果恢复需要
  人工处理，保留原因会注明暂存路径。
- 自动回收需要实时 agent 列表、有效工作目录和成员现有会话日志的独占写入锁。宿主无法提供这些检查时会推迟
  回收，手工工具仍可使用。
- 只覆盖原生进程内 subagent 后端。外部/SDK 的 subagent provider 未被追踪，也不作承诺。
