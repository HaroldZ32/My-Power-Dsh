# mpd-worktree-plugin

**English** | [中文](./README.zh-CN.md)

Per-member git worktrees for team and cellwork write agents. Every write-capable member can get its
own worktree and branch, forwarded as the child session's EFFECTIVE working directory, so members
write in parallel without sharing `.git/HEAD`. The captain merges their branches into the wave branch
by hand.

The frozen contract this package implements is `.mpd/plans/agent-worktrees.md` §3 Lane A. The
repository-wide rules it obeys are in [AGENTS.md](../../AGENTS.md) §5 (git model) and §6 (plugin
authoring).

## Tools

| Tool | What it does |
|---|---|
| `mpd_worktree_create { name, teamId?, member?, base?, branch?, repo? }` | Creates `<worktree dir>/<name>` on a new branch (`agent/<name>` by default) from the main checkout's HEAD, and records it. Refuses an existing path, an already-registered name and an existing branch. |
| `mpd_worktree_list {}` | Every live record joined with `git worktree list --porcelain`: `name, path, branch, repo, exists, dirty, ahead, behind, merged`. |
| `mpd_worktree_status { name }` | The same record for ONE worktree. An unknown name is a structured refusal listing the known names. |
| `mpd_worktree_merge { name, into?, force? }` | `git merge --no-ff` of the branch into the main checkout's current branch. A conflict aborts and returns `{ merged: false, conflicts }`, changing nothing. |
| `mpd_worktree_remove { name, force? }` | Removes the worktree and its branch. For an automatically retired record it only attempts to delete the retained branch. Git refuses to delete a checked-out branch. |
| `mpd_worktree_adopt { key, path, branch }` | Records the current Git identity of one legacy team worktree after explicit operator confirmation for later automatic retirement. |

`merged` means the branch is an ancestor of the main checkout's current branch. `ahead`/`behind`
come from `git rev-list --left-right --count <branch>...<main>`.

## Service

Besides the tools, the row publishes the cordis service `mpdWorktree` — the ONLY surface the
team-core and cellwork lanes may call:

- `createForMember(exec, { teamId, member }) -> { path, branch } | undefined` — idempotent per
  `{teamId, member}`; places the worktree at `<worktree dir>/<teamId>/<member slug>` on
  `agent/<teamId>/<member slug>`.
- `cwdForMember(exec, { teamId, member }) -> string | undefined` — the read-only lookup a compaction
  reseed uses.
- `retireTeamWorktrees(request)` — the optional team-lifecycle callback. It checks the member index
  and Git registration, retires eligible checkouts with non-forced Git removal, and keeps the branch.

The service contains failures. When creation cannot provide a worktree, the member uses the shared
checkout and the reason is logged once. Retirement defers when executor or Git state is uncertain.
See the user workflow and retention rules in [Agent worktrees](../../docs/worktree.md).

## Config

Row config in `cordis.patch.yml` (the mounted row ships `config: {}`):

```yaml
- id: mpd-worktree
  name: '@mpd-dsh/mpd/packages/mpd-worktree-plugin/dist/index.js'
  config:
    enabled: true                      # default true; false registers no tools and no service
    dir: .mpd/worktrees                # relative to the workspace root (the default)
    repo: .                            # repository; default the workspace root if it is a git repo
    base: main                         # base ref for new branches; default the main checkout's HEAD
    branchPrefix: "agent/"             # default
    protectedBranches: ["master", "dev"]  # creation refuses the name; recorded branches remove/merge refuse; merge targets need force: true
    max: 32                            # cap on simultaneously ACTIVE worktrees
```

When `mpd-config-plugin` is composed, the same leaves may be set in the workspace's `.mpd/mpd.jsonc`
under a `worktree` section (`worktree.enabled`, `worktree.dir`, …); the file wins per key. Without
that service the row is **row-config-only** — it does not read `mpd.jsonc` on its own.

## State

The durable state is `<workspace>/.mpd/worktrees/index.json`, version 1:

```json
{ "version": 1, "worktrees": [
  { "key": "plan-abc/Senior Engineer", "name": "plan-abc/senior-engineer",
    "teamId": "plan-abc", "member": "Senior Engineer", "repo": "/abs/repo",
    "path": "/abs/ws/.mpd/worktrees/plan-abc/senior-engineer",
    "branch": "agent/plan-abc/senior-engineer", "base": "main",
    "createdAt": "2026-11-12T00:00:00.000Z", "status": "active" }
] }
```

`key` is `<teamId>/<member>` for a team member and `manual/<name>` otherwise. `status` is `active`,
`merged` or `removed`. Writes use a sibling temporary file and atomic `rename`. List and status can
show an empty index when the file is unreadable or omit invalid records. Create, reattach, merge,
remove, adoption and automatic retirement require a complete version-1 index when the file exists.
An unreadable file, unsupported version or malformed row blocks mutation and leaves the index bytes
intact. The first create initializes an absent index. Automatic retirement skips an absent index.

## Guarantees

- **D1 — state stays shared.** A child's state root is the parent's workspace (`session.header.cwd`
  is copied and immutable); only the EFFECTIVE directory moves. Team records, mail and verify loops
  therefore stay under `<parent workspace>/.mpd`. This package never changes a state root.
- **D2 — the worktree lives INSIDE the workspace.** The default is
  `<workspace>/.mpd/worktrees/<teamId>/<member>`, and a create whose resolved path leaves the
  workspace root is refused with the D2 reason. An outside-root worktree would be unwritable by the
  member under `workspace-write`; opening one needs a host-level
  `sandbox-policy.additionalWritableRoots` row, which is deployment-owned and out of scope here.
- **D3 — one worktree per MEMBER**, branch `agent/<teamId>/<memberSlug>`, based on the main
  checkout's current HEAD at creation time.
- **D5 — one git writer PER WORKTREE.** A member may run git writes only inside its own worktree (a
  separate HEAD); the captain alone writes the main checkout and merges.
- **Protected branches.** `mpd_worktree_merge` refuses a target listed in `protectedBranches` unless
  `force: true` (default `["master","dev"]`), so a member branch cannot land on a release line by
  accident. Before either operation uses the recorded branch, `mpd_worktree_remove` and
  `mpd_worktree_merge` revalidate it against the symbolic branch git reports for that worktree
  (`git symbolic-ref --quiet HEAD`, stripped of the `refs/heads/` prefix) and refuse a
  `protectedBranches` entry for BOTH operations, even with `force: true`. A vanished worktree directory
  cannot answer for HEAD: remove prunes the stale record without a live comparison (`branchDeleted:
  false` when the branch is already gone), while merge still refuses. Creation applies the same list
  before any `git worktree add`: `mpd_worktree_create` and the member-service reattach recovery refuse
  a `protectedBranches` name with `protected-branch`, and take a SHORT branch name only (a `refs/...`
  spelling is refused with `invalid-branch` before any branch, HEAD, worktree or index mutation), so a
  worktree can never be created on a protected branch and then stranded by that revalidation.
- **Conflict abort.** A conflicting merge runs `git merge --abort`, returns the conflicted paths and
  changes nothing — HEAD unmoved, no merge in progress, no conflict markers.

## Manual merge workflow

1. A member creates or receives its worktree and commits on `agent/<teamId>/<memberSlug>`.
2. The captain checks the worktree (`mpd_worktree_status`), then merges:
   `mpd_worktree_merge { name }` — the target is the main checkout's CURRENT branch.
3. The captain removes the worktree when the wave lands: `mpd_worktree_remove { name }` (the record
   is kept as a `removed` tombstone).

There is NO automatic merge queue and NO automatic gate run after a merge.

## Automatic retirement of team worktrees

A normal team end and later top-level use can reclaim an inactive MPD member's clean worktree after
teardown and an exact session write-lease check. Git keeps the branch. MPD retains worktrees with
unmerged commits, local changes, unknown or ordinary ignored data, Git locks, or uncertain ownership.
Cellwork planning, execution and nested boards remain available for manual cleanup because an earlier
seat holder may still own its session after a handle change. A current handle's lease cannot settle
that earlier session's ownership. A persisted `handoff` also keeps the member ineligible even after
the team ends, so a compacted or reseeded seat's checkout can remain. Confirm the old sessions have
closed and inspect the checkout and branch before using `mpd_worktree_remove { name }`.

New allocations record the exact Git admin path and a random marker. For a version-1 entry without
that proof, MPD retains the existing checkout and Git registration. A path, a branch and a recorded
creation time cannot distinguish the original checkout from a later replacement.

To make a genuine legacy checkout eligible, use `mpd_worktree_status { name }` and Git to confirm the
original checkout is still at its recorded path on its recorded branch. From the original workspace,
explicitly confirm the entry and call `mpd_worktree_adopt { key, path, branch }`. Use the original team
ID and member display name in `key`, for example `plan-abc/Senior Engineer`, the exact absolute path,
and the exact short branch name. The tool checks both Git pointer directions and records proof for
that checkout as it exists today. It preserves the checkout, branch and local work. Later retirement
still applies the ordinary safety checks. If the checkout is missing or you cannot confirm its
ownership, inspect the Git registration first. Adoption requires the original checkout to be present.

MPD journals the private staging path before moving anything. A later pass rolls back an authenticated
stage before applying current policy to a new retirement attempt. If cleanup removed the staging
directory of a formerly present checkout and Git still owns its registration, MPD can restore its
tracked files from the unchanged original Git index. If verification fails, MPD preserves the journal
for inspection. CodeGraph cleanup accepts the recognized database and producer files, including a
clean tracked producer `.gitignore`. It can release its own interrupted lock by
matching the journal token and cache directory identity. An initializer's lock and ambiguous older
stages remain for inspection. Manual `mpd_worktree_remove` remains available for retained checkouts.

If the synchronous Git child is killed while holding the private `tracked.index.lock`, MPD can
release that lock in the same attempt after checking the staging directory, checkout, Git
registration and the original index checksum. It restores missing tracked files from the original
index and can retry retirement on a later pass.

If MPD itself stops before obtaining proof that its Git child exited, recovery reports the retained
checkout and the unresolved private lock path. Before clearing that lock, stop MPD and confirm that
all Git processes that could use the stage have exited, on every host that can access it. Verify
that the reported lock is a regular file with a single link inside the exact private stage recorded
in the MPD worktree index. Then run `unlink -- '/absolute/reported/stage/tracked.index.lock'`, using
the reported path, and retry from a top-level MPD turn. Leave the stage in place if any of these
checks cannot be confirmed. This recovery command applies only to the private lock. A Git admin
`index.lock` still blocks recovery and must be resolved through Git's normal lock handling.

## Independent development copies

Use `mpd_worktree_copy` when the assigned work requires independent Git storage or refs. Linked
worktrees are the default. The copy workflow uses the native project identity, team board, and
verification ledger. A host without the native identity capability refuses the copy actions, and the
linked worktree tools remain available.

1. As the assigned member, send `request` with `taskId`, `source: "."`, the full committed `base`
   SHA, a lowercase `destination` name, `scope` drawn from the task's write scopes, `reason`, `setup`,
   and `estimatedBytes`. The estimate is peak bytes for Git objects, the working tree, temporary
   packs and setup/build output. Identify any needed dirty or untracked inputs in `setup`. Supply
   authorized inputs in a separately prepared committed base before requesting allocation.
2. Give the captain the request `id` from the public tool reply through team mail. The captain can
   use `list` with that `id` to inspect the request, then call `approve` or `decline` with the `id`
   and an optional `reason`. Approval binds the active task
   attempt, original member session, exact base, scope, destination and estimate. It reserves space
   in the project until allocated, declined or expired. A pending approval expires 24 hours after
   the request.
3. The original member calls `create` with the `id`. It gets a checkout under
   `.mpd/copies/checkouts/<destination>` on branch `development`. Use that path explicitly as your
   workdir. The project and member identities and the original session stay attached. Git fetches the
   exact committed base and its reachable history into its own object database, without a remote
   config, hardlinks, or alternates. Uncommitted work, runtime `.mpd` state, and untracked secrets and
   caches stay in the source. The member owns commits and local merges in the copy.
4. The member calls `submit` with the `id` and the full `commit` SHA before closing the write task.
   The tool checks the candidate history against the approved scope. The captain opens a delegated
   verification loop for that task with `writer_id` set to the returned `writerSession`. An independent
   verifier checks the exact candidate in its own verification checkout, records successful gate
   evidence and a `PASS` in the project ledger, and includes `git-copy:<id>:<commit>` in the verdict's
   `notes`. The note is the verifier's declaration about the checked commit. The tool validates the
   recorded binding and gate result. It has no observation of the verifier's checkout or read order.
5. The captain checks out the normal unprotected integration branch and calls `integrate` with the
   `id`, `into` branch name and `verification` record ID. The merge uses the submitted object even
   if the member branch has advanced. Git aborts on conflict and retains the member copy and its refs.
   The captain can continue the repository's ordinary integration branch and PR workflow.
6. After successful integration and task closure, the captain calls `dispose` with the `id`. The
   tool checks the recorded branch still contains the candidate and preserves a dirty checkout,
   ignored build files, unintegrated branch tips and reflog commits, and local refs without a durable
   counterpart. The disposed record reports measured copy bytes and before/after filesystem free bytes.

Reservations serialize across processes using the same project's copy ledger on one filesystem.
They are based on the supplied estimate and filesystem free space, with no filesystem quota for later
builds or other applications. An interrupted staging operation retains any ambiguous Git data. A
leftover `.mpd/copies/lock` blocks further mutations. Establish that the holding process is gone and
inspect the request and staging path before removing that lock. The tool authenticates DSH callers
and checks canonical paths and filesystem identity. Protection against other OS processes editing the
same files depends on the workspace's filesystem permissions.

## Bounds (declared)

- The official-executor fallback cannot set a child's cwd (contract D7); such a member runs in the
  shared checkout, and the log says so.
- Members still run inside the parent workspace's sandbox boundary; see D2 above.
- A worktree REPOSITORY must live at or under the workspace root: the plugin canonicalises the repo's
  git top level and refuses a repo outside the workspace root with `repo-outside-workspace`. A
  workspace that is itself a subdirectory of a larger git repository is therefore refused; a repo at
  the workspace root or nested under it is supported.
- External/SDK subagent providers were not traced; only the native in-process backend is claimed.
- The `.mpd/mpd.jsonc` `worktree.*` overlay requires the composed `mpdConfig` service; on its own the
  row reads its row config only.

## Build / test

Build from the repository root with the PINNED toolchain (a PATH `bun` is the measured trap; see
AGENTS.md §6):

```sh
.toolchain/node_modules/.bin/bun build packages/mpd-worktree-plugin/src/index.ts \
  --target node --format esm --outfile packages/mpd-worktree-plugin/dist/index.js
bun test packages/mpd-worktree-plugin
```

The suite drives a REAL temporary git repository through the same operations the tools register:
create, list/status fields, duplicate refusal, outside-root refusal, merge success, conflict abort
with a clean main checkout, protected branches, remove with and without `force`, index persistence
and corrupt-read tolerance, and the never-throwing member service.
