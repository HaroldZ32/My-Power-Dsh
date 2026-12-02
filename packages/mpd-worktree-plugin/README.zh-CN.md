# mpd-worktree-plugin

**中文** | [English](./README.md)

为 team 与 cellwork 的写入型 agent 提供「每位成员一个」git worktree。每个有写权限的成员都可以拥有
自己的 worktree 与分支，并作为子会话的**有效工作目录**（effective cwd）下发，于是成员可以并行写入而
不必共享 `.git/HEAD`。由 captain 手工把他们的分支合并进 wave 分支。

本包实现的冻结契约是 `.mpd/plans/agent-worktrees.md` §3 Lane A；它遵守的仓库级规则见
[AGENTS.md](../../AGENTS.md) §5（git 模型）与 §6（插件编写）。

## 工具

| 工具 | 作用 |
|---|---|
| `mpd_worktree_create { name, teamId?, member?, base?, branch?, repo? }` | 在 `<worktree dir>/<name>` 创建新分支（默认 `agent/<name>`）的 worktree，起点是主 checkout 的 HEAD，并记录到索引。已存在的路径、已注册的名字、已存在的分支都会被拒绝。 |
| `mpd_worktree_list {}` | 把每条记录与 `git worktree list --porcelain` 合并：`name, path, branch, repo, exists, dirty, ahead, behind, merged`。 |
| `mpd_worktree_status { name }` | 单个 worktree 的同一条记录。未知名字是结构化拒绝，并列出已知名字。 |
| `mpd_worktree_merge { name, into?, force? }` | 用 `git merge --no-ff` 把分支合并进主 checkout 的当前分支。冲突时执行 abort 并返回 `{ merged: false, conflicts }`，不改变任何东西。 |
| `mpd_worktree_remove { name, force? }` | 删除工作树及其分支。已自动回收的记录仅会尝试删除保留的分支；Git 会拒绝删除仍被检出的分支。 |
| `mpd_worktree_adopt { key, path, branch }` | 经操作者明确确认后，为一条旧版团队工作树记录登记当前的 Git 身份，供日后自动回收。 |

`merged` 表示该分支是主 checkout 当前分支的祖先。`ahead`/`behind` 来自
`git rev-list --left-right --count <branch>...<main>`。

## 服务

除工具外，本行还发布 cordis 服务 `mpdWorktree` —— team-core 与 cellwork 两个 lane 唯一允许调用的
接口：

- `createForMember(exec, { teamId, member }) -> { path, branch } | undefined` —— 按
  `{teamId, member}` 幂等；worktree 落在 `<worktree dir>/<teamId>/<member slug>`，分支为
  `agent/<teamId>/<member slug>`。
- `cwdForMember(exec, { teamId, member }) -> string | undefined` —— compaction reseed 使用的只读查询。
- `retireTeamWorktrees(request)` —— 团队生命周期的可选回调。该回调检查成员索引和 Git 登记，通过非强制
  Git 移除回收符合条件的工作树，并保留分支。

服务会自行处理失败。创建无法提供工作树时，成员使用共享 checkout，日志只记录一次原因。执行器或 Git 状态无法
确认时，回收会推迟。用户操作流程和保留规则见 [Agent 工作树](../../docs/worktree.zh-CN.md)。

## 配置

`cordis.patch.yml` 中的行配置（挂载行自带 `config: {}`）：

```yaml
- id: mpd-worktree
  name: '@mpd-dsh/mpd/packages/mpd-worktree-plugin/dist/index.js'
  config:
    enabled: true                      # 默认 true；false 时不注册工具也不提供服务
    dir: .mpd/worktrees                # 相对工作区根目录（默认值）
    repo: .                            # 仓库；默认工作区根目录（若它是 git 仓库）
    base: main                         # 新分支的起点；默认主 checkout 的 HEAD
    branchPrefix: "agent/"             # 默认值
    protectedBranches: ["master", "dev"]  # 创建拒绝该分支名；删除/合并拒绝记录中的分支；合并目标需 force: true
    max: 32                            # 同时 ACTIVE 的 worktree 上限
```

当组合中存在 `mpd-config-plugin` 时，同一组叶子也可以在 workspace 的 `.mpd/mpd.jsonc` 的
`worktree` 段里设置（`worktree.enabled`、`worktree.dir` 等），文件按 key 覆盖行配置。缺少该服务时，
本行是**仅行配置**（row-config-only）——它不会自己读取 `mpd.jsonc`。

## 状态

持久状态在 `<workspace>/.mpd/worktrees/index.json`，版本 1：

```json
{ "version": 1, "worktrees": [
  { "key": "plan-abc/Senior Engineer", "name": "plan-abc/senior-engineer",
    "teamId": "plan-abc", "member": "Senior Engineer", "repo": "/abs/repo",
    "path": "/abs/ws/.mpd/worktrees/plan-abc/senior-engineer",
    "branch": "agent/plan-abc/senior-engineer", "base": "main",
    "createdAt": "2026-11-12T00:00:00.000Z", "status": "active" }
] }
```

团队成员 `key` 为 `<teamId>/<member>`，其余为 `manual/<name>`。`status` 是 `active`、`merged` 或
`removed`。写入通过同目录临时文件和 `rename` 原子完成。“列表”和“状态”可以把无法读取的索引视为空索引，
也可以仅显示有效记录。创建、重新附接、合并、删除、认领旧记录和自动回收都要求现有索引为完整的版本 1。索引无法读取、
版本不受支持或记录格式错误时，操作会停止并保留原文件。首次创建工作树会初始化缺失的索引，自动回收遇到缺失的索引会跳过。

## 保证

- **D1 —— 状态保持共享。** 子会话的状态根是父工作区（`session.header.cwd` 被复制且不可变），只有
  **有效目录**移动。因此 team 记录、邮件与 verify loop 仍留在 `<parent workspace>/.mpd`。本包从不
  改变状态根。
- **D2 —— worktree 必须位于工作区内部。** 默认是 `<workspace>/.mpd/worktrees/<teamId>/<member>`；
  解析后的路径若离开工作区根目录，就以 D2 的理由拒绝。工作区之外的 worktree 在 `workspace-write`
  下对成员不可写；要开启需要 host 级的 `sandbox-policy.additionalWritableRoots` 行，那由部署方决定，
  不在本包范围内。
- **D3 —— 每位成员一个 worktree**，分支 `agent/<teamId>/<memberSlug>`，创建时基于主 checkout 的
  当前 HEAD。
- **D5 —— 每个 worktree 一个 git 写入者。** 成员只能在自己的 worktree（独立 HEAD）里执行 git 写入；
  主 checkout 与所有合并只归 captain。
- **受保护分支。** `mpd_worktree_merge` 拒绝把 `protectedBranches` 中的分支当作目标，除非
  `force: true`（默认 `["master","dev"]`），于是成员分支不会意外落到发布线上。在任一操作使用记录中的
  分支之前，`mpd_worktree_remove` 与 `mpd_worktree_merge` 都会用 git 为该 worktree 报告的符号分支
  （`git symbolic-ref --quiet HEAD`，去掉 `refs/heads/` 前缀）重新校验它，并对两种操作都拒绝
  `protectedBranches` 中的分支，即使 `force: true`。worktree 目录已消失时无法回答 HEAD：删除会剪除
  陈旧记录而不做实时比较（分支已不存在时 `branchDeleted: false`），合并仍然拒绝。创建在
  `git worktree add` 之前就应用同一列表：`mpd_worktree_create` 与成员服务的 reattach 恢复都会以
  `protected-branch` 拒绝 `protectedBranches` 中的分支名，并且只接受短分支名（`refs/...` 写法会以
  `invalid-branch` 拒绝，且发生在任何分支、HEAD、工作树或索引变更之前），因此工作树不可能建在
  受保护分支上、再被上述复检卡死。
- **冲突中止。** 冲突的合并会执行 `git merge --abort`，返回冲突路径，且不改变任何东西 —— HEAD 不动、
  没有进行中的合并、没有冲突标记。

## 手工合并流程

1. 成员创建或获得自己的 worktree，并在 `agent/<teamId>/<memberSlug>` 上提交。
2. captain 先查看（`mpd_worktree_status`），然后合并：`mpd_worktree_merge { name }` —— 目标是主
   checkout 的**当前**分支。
3. wave 落地后 captain 移除 worktree：`mpd_worktree_remove { name }`（记录保留为 `removed` 墓碑）。

没有自动合并队列，也没有合并后的自动 gate 运行。

## 自动回收团队工作树

团队正常结束后，或随后进行顶层操作时，MPD 可在执行器关闭并确认持有对应会话的写入租约后，回收已停用成员的干净工作树。
Git 会保留分支。未合并提交、本地更改、无法识别或普通忽略的数据、Git 锁和归属不明的工作树都会保留。
Cellwork 的规划、执行和嵌套团队工作树保留供手动处理，因为成员换绑后，旧会话可能仍被原执行器持有。
当前会话的租约只能证明当前会话的归属。只要成员记录中仍有 `handoff`，即使团队已结束，压缩或重启会话后的
工作树也可能继续保留。请确认旧会话已关闭，并检查工作树及其分支后再使用 `mpd_worktree_remove { name }`。

新分配记录确切的 Git 管理目录路径和随机标记。若版本 1 记录缺少标记，MPD 会保留现有工作树和 Git 注册信息。
仅凭路径、分支和创建时间无法区分原来的工作树与后来放到同一路径的工作树。

需要让确属团队的旧工作树参与自动回收时，请先用 `mpd_worktree_status { name }` 和 Git 核对原工作树仍在原路径、
原分支上，再从原工作区由操作者明确确认并调用 `mpd_worktree_adopt { key, path, branch }`。`key` 使用团队 ID 和成员
显示名的原始拼写，例如 `plan-abc/Senior Engineer`。`path` 必须为记录中的完整绝对路径，`branch` 必须为确切的短
分支名。工具核对两个方向的 Git 指针，仅为当前工作树记录身份。工作树、分支及现有改动会保留，自动回收仍需满足其余
条件。如果工作树已缺失或无法确认归属，请先检查 Git 的注册信息；认领要求原工作树仍存在。

MPD 先记录私有暂存路径，再移动工作树。后续操作先回滚可验证的暂存记录，再根据当前策略决定是否重新回收。
如果清理已移除原有工作树的暂存目录，而 Git 注册仍存在，MPD 可从未变更的原始 Git 索引恢复跟踪文件。
若无法验证，MPD 会保留暂存记录供检查。CodeGraph 清理接受已识别的数据库和生成文件，包括未修改且由 Git 跟踪的生成版 `.gitignore`。
中断后，只有同时匹配日志令牌与缓存目录身份，MPD 才会释放自己的锁。
初始化程序的锁和归属不明的旧暂存目录会保留供检查。保留的工作树仍可通过 `mpd_worktree_remove` 手动处理。

如果同步运行的 Git 子进程在持有私有 `tracked.index.lock` 时被终止，MPD 会在同一次操作中核对暂存目录、工作树、
Git 注册信息和原索引的校验和，随后才可释放该锁。MPD 使用原索引恢复缺失的跟踪文件，之后可再次尝试回收。

如果 MPD 在确认 Git 子进程退出前停止，恢复时会报告保留的工作树及尚未处理的私有锁路径。清理前，请停止 MPD，
并确认所有能够访问暂存目录的主机上，可能使用该目录的 Git 进程都已退出。核对报告所指的锁文件位于 MPD 工作树
索引记录的私有暂存目录内，是硬链接计数为 1 的普通文件。用报告中的绝对路径运行
`unlink -- '/absolute/reported/stage/tracked.index.lock'`，然后在 MPD 顶层会话中重试。任一检查无法确认时，
请保留暂存目录。该命令仅适用于私有锁。Git 管理目录中的 `index.lock` 仍会阻止恢复，需按 Git 的正常流程处理。

## 独立开发副本

任务需要独立的 Git 存储或引用时，可使用 `mpd_worktree_copy`。默认仍使用关联 worktree。副本流程依赖原生
项目身份、团队任务板和验证账本。宿主缺少原生身份能力时，副本操作会被拒绝，关联 worktree 工具仍可使用。

1. 被分配任务的成员调用 `request`，提供 `taskId`、`source: "."`、已提交的完整 `base` SHA、小写
   `destination` 名称、从任务写入范围中选取的 `scope`、`reason`、`setup` 和 `estimatedBytes`。
   估算值是 Git 对象、工作树、临时包以及配置和构建产物所需的峰值字节数。在 `setup` 中列出需要的未提交
   或未跟踪输入。在申请分配前，将另行授权的输入纳入单独准备的已提交基线。
2. 通过团队邮件将公开工具结果返回的请求 `id` 发给 captain。Captain 可以用该 `id` 调用 `list` 查看请求，
   再用它调用 `approve` 或 `decline`，可附加 `reason`。批准绑定当前任务认领、原始成员会话、完整基线、范围、目标位置
   和估算值，并为项目预留容量，直至分配、拒绝或过期。待分配的批准在请求提交 24 小时后过期。
3. 原始成员用该 `id` 调用 `create`。副本位于 `.mpd/copies/checkouts/<destination>`，起始分支为
   `development`。将返回的路径显式用作工作目录。项目身份、成员身份和原始会话继续有效。Git 将指定的已提交
   对象及其可达历史取入独立对象库，不带远程配置、硬链接或 alternates。未提交工作、运行时 `.mpd` 状态以及
   未跟踪的密钥和缓存保留在源目录。成员在副本内提交和合并。
4. 成员在关闭写入任务前用 `id` 和完整 `commit` SHA 调用 `submit`。工具根据批准的范围检查候选提交历史。
   Captain 为该任务开启委派验证循环，将返回的 `writerSession` 用作 `writer_id`。独立验证者在自己的验证
   checkout 检查准确的候选提交，记录成功的 gate 证据和 `PASS` 到项目账本，并在判定的 `notes` 中加入
   `git-copy:<id>:<commit>`。该备注是验证者对所检查提交的声明。工具核对记录中的绑定和 gate 结果，无法观测
   验证者的 checkout 或读取顺序。
5. Captain 切换到正常的非保护集成分支，用 `id`、`into` 分支名和 `verification` 记录 ID 调用 `integrate`。
   即使成员分支在提交候选后继续前进，合并也使用已提交的候选对象。发生冲突时 Git 会中止合并，保留成员副本
   及其引用。Captain 接着按仓库原有的集成分支和 PR 流程工作。
6. 集成成功且任务关闭后，captain 使用 `id` 调用 `dispose`。工具确认已记录的分支仍包含候选提交，同时保留
   有修改的 checkout、已忽略的构建文件、未集成的分支头和 reflog 提交，以及没有持久对应物的本地引用。
   清理记录包含副本实际占用字节数，以及清理前后的文件系统可用字节数。

使用同一项目副本账本的进程会在同一文件系统上依次预留容量。预留基于估算和文件系统可用空间，后续构建与其他
应用均不受文件系统配额约束。若预备操作中断，无法确认状态的 Git 数据会保留。残留的 `.mpd/copies/lock`
会阻止进一步变更。移除锁前请确认持有锁的进程已结束，并检查请求记录和预备目录。工具根据 DSH 调用者身份鉴权，
并检查规范路径和文件系统身份。对其他操作系统进程修改同一文件的防护取决于工作区的文件系统权限。

## 已声明的边界

- official-executor 回退路径无法设置子会话 cwd（契约 D7）；这样的成员运行在共享 checkout 中，日志会
  说明这一点。
- 成员仍运行在父工作区的 sandbox 边界内；见上文 D2。
- 工作树所用的**仓库**必须位于工作区根目录处或其之下：插件会规范化该仓库的 git 顶层目录，对落在工作区根
  目录之外的仓库以 `repo-outside-workspace` 拒绝。因此，本身是更大 git 仓库子目录的工作区会被拒绝；仓库
  位于工作区根目录或嵌套其下则受支持。
- 未追踪外部/SDK subagent provider；只声明原生进程内（native in-process）后端。
- `.mpd/mpd.jsonc` 的 `worktree.*` 覆盖依赖已组合的 `mpdConfig` 服务；单独运行时本行只读行配置。

## 构建 / 测试

在仓库根目录用**固定的**工具链构建（PATH 上的 `bun` 是已测量的陷阱；见 AGENTS.md §6）：

```sh
.toolchain/node_modules/.bin/bun build packages/mpd-worktree-plugin/src/index.ts \
  --target node --format esm --outfile packages/mpd-worktree-plugin/dist/index.js
bun test packages/mpd-worktree-plugin
```

测试套件用一个**真实的**临时 git 仓库驱动工具所注册的同一批操作：创建、list/status 字段、重复创建
拒绝、越界路径拒绝、合并成功、冲突中止且主 checkout 干净、受保护分支、带/不带 `force` 的移除、索引
持久化与损坏读容忍，以及永不抛出的成员服务。
