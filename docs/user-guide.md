# User Guide

**English** | [中文](user-guide.zh-CN.md)

Everything you need to install the my-power-dsh bundle and use it day to day, in workflow order.
For the short version, see the [README](../README.md); for how it works inside, see the
[detailed design document](design.md).

## 1. Install

### One command, from the checkout

For Web or core use without the TUI, this checkout supports DSH `0.3.0-rc.3` and `0.3.0-rc.4`, tagged `latest` and `next` on npm as of 18 December 2026. With [TUI `0.21.3`](./tui.md), pin DSH `0.3.0-rc.2`. See the [compatibility matrix](./compatibility.md) for older versions.

```bash
cd <repo> && dsh plugin --profile web add .        # Web GUI
cd <repo> && dsh plugin --profile dsh-tui add .    # terminal UI (DSH-TUI)
```

The repository root **is** the bundle package (`@mpd-dsh/mpd`): `dsh.bundle.patch`, `dsh.client`
and the `exports` map live in its manifest, so this one command installs every plugin row, the
`mpd` preset, the whole skill corpus and the extension root. Nothing else to run, no pack step,
no copy step. Restart `dsh`, then start a session on the **MPD (Main Working Agent)** preset.

The bundle declares **four** runtime dependencies: the four entries in `package.json`'s
`dependencies`: the three official Agent Teams packages that provide team mode
(`@deepseek-ai/dsh-experimental-agent-team`, its `-tool-agent-team` and `-client-ui-agent-team`
siblings) plus `@dsh-std/sdk` (`0.1.1-rc.2`), the scoped helpers for DSH Standard facet activation
modules, resolved by the package manager like any other declared dependency and not vendored.
**`dsh-better-sidebar`**, the community sidebar bundle that hosts
the Workmates tab, is deliberately **not** one of them: it is an optional peer (plus a
`devDependency`) the bundle never installs, and its absence is a normal composition, not a broken
install (§8). A checkout install reads this repository,
so materialize the repository's dependencies first:

```bash
cd <repo> && bun install          # required once: materializes the declared runtime dependencies
```

If `node-gyp` is unavailable,
`bun add dsh-better-sidebar@0.28.0 --ignore-scripts` installs the optional sidebar peer without build
scripts, only the sidebar's terminal panel degrades. (The transitive `node-pty` this flag was needed
for is gone since `0.24.1`, measured 2026-10-02; `0.28.0` ships no install script either, measured
2026-10-21.) `dsh-better-sidebar@0.28.0` requires harness **DSH 0.2.1-rc.1 or newer**. Every supported DSH version meets that requirement. For packed installs, pnpm installs the declared dependencies automatically (see *Packed package* below).

`--profile` is **required on every `dsh plugin` command**, including `--help` and `remove`:
without it the CLI stops with `error: required option '--profile <name>' not specified`. The
profile names are the ones you actually run: `web` for the Web GUI and `dsh-tui` for the
terminal UI (`headless` for a scripted run).

### DSH-TUI profile (`dsh-tui`)

```bash
cd <repo> && dsh plugin --profile dsh-tui add .
```

The same bundle installs into the terminal UI as the **THIRD patch layer**, on top of the TUI
package: after the install `dsh.profile.bundles` is
`["@deepseek-ai/dsh-base", "@deepseek-harness-tui/dsh-tui", "@mpd-dsh/mpd"]`, and
`node scripts/dump-config.ts --profile dsh-tui` (the repo wrapper, which prints the
composition-only warning in its own output) shows our rows in a layer of their own
(`# == @deepseek-harness-tui/dsh-tui, patched by @mpd-dsh/mpd`). `mpd` is **available** after that
install but is **not** the session default: the deployment default stays the host's, and choosing
`mpd` is yours to make through the documented channels (see §7 and
[preset-default.md](preset-default.md)). Start the TUI with the `dsh-tui` launcher (alias `dst`):

```bash
dsh-tui            # boot in the current directory
dsh-tui --resume   # continue the previous session (-c is the shorthand)
dsh-tui --help     # update | doctor | version | help; other arguments pass through to `dsh --profile dsh-tui`
```

`dsh-tui` requires a real terminal: with piped output it refuses to boot with
`Error: dsh-tui requires an interactive terminal (stdout must be a TTY).` The edition's surfaces,
its NOT-CLAIMED list and its verification record are in
[tui.md](./tui.md) (see §2 for the layer stack) and §7 below.

### Packed package (release / publishing)

```bash
node scripts/pack-mpd.ts                          # -> dist/mpd-package/ (relocatable)
dsh plugin --profile web add dist/mpd-package
dsh plugin --profile dsh-tui add dist/mpd-package
# or from any published location
dsh plugin --profile web add <path-or-name-of-@mpd-dsh/mpd>
```

`pack-mpd` exists for DISTRIBUTION: it assembles a self-contained `@mpd-dsh/mpd` (built plugin
dists + the skill corpus and the preset patch + the scaffold
`templates/` + the `docs/` set with its EN / `zh-CN` pairs + the on-demand `agent-references/`
(the troubleshooting table, the verification flow and the seam contracts) + the combined web client +
the packed-form patch) that does not depend on a checkout. Since the 2026-09-17 packaging change the
artifact is **author-facing** too: the extension CLI, the scaffold template and the guides all
travel inside the package, so an installed bundle answers
`bun node_modules/@mpd-dsh/mpd/scripts/mpd-ext.ts validate <dir>` and its `docs/` is readable in
place. Use it when publishing, shipping a tarball, or testing relocation; a local install never
needs it. What the artifact must carry is not left to trust: `node scripts/verify-pack-closure.ts`
fails loudly when a declared asset is absent, when `docs/`+`templates/` differ from the source file
for file, or when the packed manifest's `files` list disagrees with what is on disk.

### Uninstall (one command, no residue)

```bash
dsh plugin --profile web remove @mpd-dsh/mpd
dsh plugin --profile dsh-tui remove @mpd-dsh/mpd
```

The bundle installs as ONE unit and uninstalls as ONE unit, skills included: the plugin rows come
from the bundle patch, the `mpd` preset is declared by the `preset-mpd` row in
`presets/mpd.patch.yml` (shipped ADDITIVELY: the bundle id-targets no host row, so the deployment
default stays the host's, §7) and the skill
corpus from `<bundle>/skills` (the `mpd-bootstrap` row
registers a `ctx.skills` provider). Nothing is copied into `$DSH_HOME`, so removal takes the
rows, the preset and the skills with it: the stock preset roster returns and `$DSH_HOME/skills`
stays as it was. What deliberately survives is YOUR data: the
workmate library (`~/.mpd/workmate`) and each workspace's `.mpd/` state.

Upgrading from a bundle `<= 0.2.6` (which copied presets + skills into `$DSH_HOME`): the first
boot of `>= 0.3.0` removes those stamped copies itself. Unstamped copies left by the legacy
`scripts/install-profile.ts` flow are not touched: delete them by hand if you used that flow.

### Legacy installer (dev/QA only)

```bash
node scripts/install-profile.ts --yes [--profile mpd|mpd-headless] [--dsh-home X] [--skip-toolchain]
node scripts/install-profile.ts            # --dry-run prints the plan, writes nothing
```

Never run the legacy installer against the real home from a QA context (`--dsh-home` exists for
isolated QA). The supported user path is `dsh plugin add`.

## 2. The `mpd` preset

The only shipped preset is **MPD (Main Working Agent)**. Its conventions:

- **Every project instruction file**: at session start the agent MUST attempt to read `AGENT.md`
  (falling back to `AGENTS.md`, then `CLAUDE.md`): the preset configures
  `dsh-agent-instructions` with those candidate names.
- **New-project bootstrap**: on a TOP-LEVEL session in a project-like directory that carries no
  `AGENT.md`/`AGENTS.md`/`CLAUDE.md` (case-insensitive), the `mpd-project-init` host row writes one
  generic English `AGENT.md` (with an obvious provenance comment and no invented facts) plus a
  `<ws>/.mpd/project-init.json` marker and one line in `<ws>/.mpd/logs/mpd-project-init.log`. It writes
  with `wx`, so it never overwrites, and it stays silent in HOME or `/`, in a non-project directory,
  and once its marker exists. The file it writes is injected from the NEXT session.
- **Native tool presentation**: the harness's own tools (bash/read/edit/…) are exposed directly.
- The preset persona explains the specialists, team mode and the workmate library (see below), so
  the agent routes correctly without extra setup.

## 3. Tools, by job

| You want to… | Tools | Notes |
|---|---|---|
| Explore a codebase | `mcp__ast_grep__*` (structural search/rewrite), `mcp__lsp__*` (cclsp: definitions, references, implementation, diagnostics, hover, workspace symbols, call hierarchy, rename), `mcp__codegraph__*` (project graph) | MCP tool servers; their tools appear as `mcp__<server>__<tool>`. Two more families are **not available by default**: `mcp__git__*` (a git toolbox, 28 tools) and `mcp__shell__*` (`run_process`, raw shell). Both rows ship `disabled: true`, so no such tool appears in a normal session: enable the one you want by flipping that row's `disabled:` to `false` in `cordis.patch.yml` and reinstalling the bundle. |
| Edit safely | the write guard and output truncation (no configuration needed), `mpd_hashline_read/edit/format/restore`, `mpd_comment_check` | hash-anchored edits reject a stale anchor instead of writing to the wrong line |
| Drive long work | `mpd_autoproject` (tier `light` or `heavy`: plan gate, execution rounds, verification gate) or its `/autoproject <objective>` command, `mpd_boulder_start/status/complete/task_timer/plan_progress/plans` | the command injects the autoproject activation directive: the run executes autonomously and stops for a human only at its three decision points, and stages its own team when the work warrants one; `mpd_boulder_*` tracks progress of a plan markdown file across sessions |
| Keep a long run going across turns | `mpd_goal_status`, `mpd_goal_anchor`, `mpd_goal_finish` and the host's `/goal` command | See §13.10 for the direct-human authorization rule and how to confirm that the session has a persisted goal. |
| Reuse a local project team | `agent_teams_plan`, `/cellwork`, `mpd_memory_read`, `mpd_worktree_copy` | [§13.12](#1312-the-local-project-team) follows the same roster through a new assignment, private and shared memory, and an optional independent Git copy. |
| Keep memory | `mpd_memory_write/read/reflect/reflect_complete/status`, `mpd_memory_save/recall` | the VCS-backed store can be git or svn; `mpd_memory_save/recall` is the simple key/value layer |
| Consult a specialist | `mpd_roles_list`, `mpd_role_spawn`, `mpd_role_persona` | ONE-SHOT single-call consult subagents (the activation is disposed after the report: ask a new question with a new spawn); read-only roles are denied write tools |
| Keep an evolving agent | `mpd_workmate_list/init/spawn/reflect/match/rename/delete` | see §5 |
| Run a team | `agent_teams_plan` (stage a plan, extend it, approve it), `agent_teams_task` (claim / complete / fail the board), `agent_teams_dispatch`, `send_message`, `list_agents`, `wait_agent`, `interrupt_agent` + the **Team** view, the bundle's Web team surface (`/plugins/mpd-team/state`); the **Agent Teams** panel in the conversation header is the harness's own, separate and read-only projection | see §6 and §8 |
| Configure the bundle | `.mpd/mpd.jsonc`, `mpd_config_get`, `mpd_config_reload` | see §9 |
| Extend the bundle | `mpd_ext_list`, `mpd_ext_show`, `mpd_flow_list`, `mpd_flow_show` | see §10 |
| Resolve a model route | `mpd_modelchain_resolve` | resolves the provider/model a specialist would use |
| Inspect retired teams | `mpd_team_compact_run`, `mpd_team_compact_status` | compaction audit for finished teams |

Every family above has a literal, copy-pasteable call in §13, and the slash commands are listed in
full in §12.

## 4. Specialists (the roster)

The roster's 11 specialists are specialist subagents, **not presets**. Address each by NAME (any
case, space or hyphen spelling: `Architect`, `deep worker`, `plan-reviewer`):

| Name | Discipline |
|---|---|
| Architect | architecture review, deep debugging, self-review: read-only |
| Researcher | evidence-based code / open-source search: read-only |
| Planner | produces plans, never implements: read-only |
| Deep Worker | executes a goal end-to-end |
| Senior Engineer | primary implementation and verification |
| Lead | orchestration and delegation |
| Explorer | read-only codebase search |
| Reviewer | correctness and risk findings, no fixes |
| Plan Reviewer | checks a plan is executable, rejects only true blockers: read-only |
| Vision Analyst | reads screenshots and diagrams: read-only |
| Junior Engineer | small, well-scoped mechanical changes |

Use them as single-call consults:

- `mpd_roles_list`: list the roster.
- `mpd_role_spawn { role, task, context? }`: run a ONE-SHOT single-call consult: one bounded
  delegation, one report; the child keeps the role's persona and model route and is labelled with the
  role's name, and the adapter disposes the activation once the report settles, so the consult is NOT
  reused: ask a new question with a NEW spawn (the harness catalog is append-only, so a settled child
  may still list as `inactive`, but the contract is one-shot). Read-only roles are mechanically denied
  the write tools.
- `mpd_role_persona { role }`: fetch the full persona text (e.g. to pass to a spawn surface that
  takes persona as text).

Size the spawn to the work: a small mechanical change goes to a **Junior Engineer**, a bounded
independent piece to a **Senior Engineer** or a **Deep Worker**, an evidence question to a
**Researcher** or an **Explorer**, and a verdict to a **Reviewer**. Ask each spawn for ONE
deliverable (a specialist returns a result, not a reasoning trace) and promote what you reuse
into a workmate (§5).

## 5. Workmate library (durable, evolving specialists)

The roster is **base templates only**. When you will reuse a specialist across sessions,
instantiate it as a *workmate*: a durable copy under `~/.mpd/workmate/` (your HOME,
cross-project) with an independent name.

```text
mpd_workmate_init   { base: <functional name>, name?: <independent name>, note? }
  → creates ~/.mpd/workmate/<name>/{meta.json, persona.md, memory.md, note.md}
```

`base` is the specialist's **functional name** (`Deep Worker`, not a roster id: ids are internal
and are refused). Omit `name` and the instance is auto-named from that functional name
(`Deep Worker` → `deep-worker-1`). `meta.json` records the internal `baseId` as provenance, but no
tool output, route or GUI ever exposes it.

| Tool | Use |
|---|---|
| `mpd_workmate_list` | list instances (name, baseName, uses, updatedAt, note) |
| `mpd_workmate_spawn { name, task, context? }` | ONE-SHOT single-call consult: the workmate runs one bounded delegation with its evolved persona + independent memory + note on its own model route, and the activation is disposed once the report settles (durable continuity lives in the workmate RECORD, not the child session); it is instructed to call `mpd_workmate_reflect` before its final report |
| `mpd_workmate_reflect { name, task, outcome, persona_delta?, note? }` | self-evolve after work: bounded memory append (oldest evicted), persona revision merge, note regenerate, `uses++` |
| `mpd_workmate_match { task }` | rank notes against a task; below threshold → `matched: false` and the suggestion is to **initialize a NEW workmate**: never force a weak match |
| `mpd_workmate_rename { name, new_name }` | rename an instance (moves its evolved identity) |
| `mpd_workmate_delete { name, purge?, confirm? }` | delete an instance: archive-first; permanent only with `purge: true` + `confirm: <name>` |

Size caps keep injected context bounded: persona ≤ 8 KiB, memory ≤ 8 KiB, note ≤ 1.5 KiB.

Workmates are your agents' *evolving memory*: after each task the workmate itself summarizes (via
the spawn instruction or the team-member persona), so future sessions start from where it left
off.

### Renaming and deleting a workmate

**Names are ASCII-only** (`[a-z0-9_-]`, lower-case). `Alice`, a CJK name, `a/b` or `..` is refused
up front with `400 invalid-name`: nothing on disk is touched. Unicode names are a known
follow-up, not a bug.

**Rename** (`mpd_workmate_rename { name, new_name }`) MOVES the workmate instead of rebuilding it:
the directory key, `meta.json`, the library index, the note's self-reference and its
previous-name history (`renamedFrom`) all move together, while persona, memory, use count and
creation date are preserved byte-for-byte. Renaming onto an existing name is refused
(`409 collision`), and so is renaming to the current name.

**Delete** (`mpd_workmate_delete { name }`) is **archive-first**: the instance moves to
`~/.mpd/workmate/.archive/<name>-<stamp>/`, disappears from `list` and `match` immediately, and
can be brought back by hand:

```bash
mv ~/.mpd/workmate/.archive/<name>-<stamp> ~/.mpd/workmate/<name>
```

Only the explicit purge destroys anything: `mpd_workmate_delete { name, purge: true,
confirm: "<name>" }`, the exact name is required, and without it the call is refused and nothing
is removed. There is no in-product restore button: archive-first is deliberately one-way in the
UI, and recovery is the `mv` above.

**Both mutations are refused while the workmate is in use**, by an in-flight
`mpd_workmate_spawn`, or by a LEGACY team record (a non-archived record under `.mpd/team/` names it;
a team run on the official plugin keeps no such record). The refusal is
`409 in-use` and names the blocking team ids and members, so it is actionable: finish the running
spawn (or clear those legacy records), then repeat the mutation. The same gate covers the rename
*target*, so renaming a workmate **to** a name that is recorded as in use is refused the same way.

## 6. Team mode

The **mpd team record** stores the roster, board and tasks in `.mpd/team/teams/<id>.json` and serves
it through `mpdTeams`. MPD uses its native executor by default. DSH supplies the official team
service, tools and Web roster/board panel. Starting with 0.2.2-rc.2, the host mounts its own rows.
On older supported hosts the bundle's guarded `mpd-agent-team`, `mpd-tool-agent-team` and
`mpd-ui-agent-team` rows resolve experimental packages from the host installation. The guards
also disable the two legacy execution rows in TUI compositions, where the host refuses the
service's root-bound projection. See [compatibility §2.1](./compatibility.md). The five
official authoring verbs: `spawn_teammate`, `team_task_create`, `team_task_list`, `team_task_get`,
`team_task_update`: are **REFUSED at the tool boundary**, so the plan below is the only door. The
closure stops at the TOOL boundary: a ROW that calls the team SERVICE directly (the official-executor
fallback) is not a tool call and is NOT gated, that is the one declared bound. Your session agent is
the **Lead** (the captain): it stages the plan, spawns named teammates, opens tasks on the mpd board
and integrates the results.

Assess the planned owners, dependencies and integration before the first consult. Use a team for
substantial work with several owners, shared implementation or a build/test handoff. For example,
a follow-up like “一起解决掉吧” can ask for the repair of a whole preceding audit. Its scope comes
from the conversation. Use a one-shot consult for an isolated question or bounded task.

Check the board first. Use a suitable live team, or reuse or stage a plan, add members and tasks
with declared owners and dependencies, and approve it. Dispatch to the declared owners and confirm
member activation and delivery. If the team surface is unavailable or activation fails, report the
concrete blocker. Bounded serial consults can cover part of the work when feasible. Report any
remaining ownership or verification gaps.

```text
agent_teams_plan { action }                                                # Lead only: create | add_member | create_task | edit | approve | delete | status
agent_teams_plan { action: "add_member", member } / { action: "create_task", task }   # Lead only; each task declares blocked_by or independent
agent_teams_plan { action: "status" }                                      # the plan and every task on the board
agent_teams_task { task_id, action, expected_revision? }                   # the board: claim | contract | depend | release | complete | fail
agent_teams_dispatch { action: "run", limit?, dry_run? }                  # pair ready tasks with idle members
send_message { agent_id, message } / list_agents { } / wait_agent { timeout_ms }
interrupt_agent { agent_id }                                              # Lead only
```

- **Staging is a plan you approve, and it runs on OUR plane.** With `team.gate: "mechanical"` (the
  default), the session-start complexity gate stages an **approvable plan shell** through the
  `agent_teams_plan` tool, 0 members, 0 tasks, and INERT: nothing is spawned. The captain extends it
  (`add_member` / `create_task`) and approves it with `agent_teams_plan {action:"approve"}`, which is
  what spawns the members and posts the tasks; `action:"status"` reads the plan back and
  `action:"delete"` archives it. That plan plane is OURS (`mpd-team-core`) and the mpd RECORD is the
  only board: `agent_teams_task` drives it and `agent_teams_plan {action:"status"}` reads it back. The
  five official authoring verbs: `spawn_teammate`, `team_task_create`, `team_task_list`,
  `team_task_get`, `team_task_update`: are REFUSED at the tool boundary, so the plan above is the only
  door. Under `team.gate: "advisory"`, the notice leaves staging to the captain. With
  `team.gate: "off"`, automatic routing is disabled. An unmounted plan tool prevents staging.
  A missed signal leaves the captain's assessment of the work in force.
- **Sensitivity selects the thresholds.** `team.sensitivity` in `mpd.jsonc` is `easy` (the DEFAULT) |
  `normal` | `strict`, and an unknown or missing value resolves to `easy`. `easy` keeps the
  workspace-scale signal F and fires early; `normal` reproduces the pre-2026-10-22 five-signal
  behaviour exactly, and `strict` tightens every threshold:

  | Sensitivity | B distinct deliverable verbs | C lines / verbs / clauses (2-of-3) | E Han chars / verbs | F workspace scale |
  |---|---|---|---|---|
  | `easy` (default) | ≥ 2 | ≥ 2 / ≥ 2 / ≥ 2 | ≥ 24 / ≥ 2 | on |
  | `normal` | ≥ 4 | ≥ 3 / ≥ 3 / ≥ 3 | ≥ 60 / ≥ 2 | off |
  | `strict` | ≥ 6 | ≥ 4 / ≥ 4 / ≥ 4 (3-of-3) | ≥ 80 / ≥ 3 | off |

  Signal F is a bounded root `readdir` (never recursive): a project manifest **and** a project
  directory **and** at least 8 visible entries. The session gate uses F under `easy` on the first
  turn only. A large workspace can therefore trigger on an opening `hello`. Later local requests
  need another signal to trigger.
- **A follow-up can revisit the plan.** A later human request to repair the whole preceding set, such
  as “fix all of these” or “一起解决掉吧”, can trigger once per wave after two completed consult calls
  or when the gate recorded a staged plan. This narrow rule is separate from the sensitivity verbs
  and from the captain's assessment of the broader conversation.
- **The mechanical gate also limits overlapping consults.** With the plan, board and dispatch tools
  present and no live team, the default `team.reteam.afterConsults` of 4 defers an eligible captain's
  fourth overlapping public role or workmate call with `TEAM_FIRST`. The response can point to an
  inert plan shell for review and approval. If plan inspection or staging fails, let outstanding
  consults settle and retry one bounded call at a time. If a Team tool is absent, consults use their
  ordinary supervisor. `team.reteam.enabled: false` disables both the concurrent check and the
  completed-call staging trigger.
- **One approval starts three mechanisms.** On the `agent_teams_plan` approve SUCCESS path, after the
  team is activated, the same approval attempts to anchor a persisted goal (objective = the plan
  description, falling back to the plan NAME when the description is empty, source `team`) and seeds
  `todo_write` with one pending item per plan task (a whole-list
  replace; no reseed when the plan has no tasks). Both effects are non-fatal: a failure logs one line
  and never fails the approval, and there are no new knobs.
- **The captain's reconnaissance and delegation guards are ON (restored 2026-10-20).** On the `mpd`
  preset's **top-level** session, `captain.investigation` (default `deny`) refuses `read` / `grep` /
  `glob` on SOURCE paths (the documentation band stays readable) and `delegation.gate` (default
  `deny`) refuses the harness's generic spawn tools `subagent`, `subagent_fork` and `workflow`, naming
  the sanctioned routes (`mpd_role_spawn`, the workmate library, Agent Teams). The delegation gate is
  **preset-scoped**: a top-level session of another preset, the deployment default `cordis` included:
  is released, while the `mpd` captain and every member/child session stay covered whatever preset they
  run. `write` / `edit` / `bash` are NOT gated, and the verification law's write guard (`verify.mode`)
  stays withdrawn: the captain writes code, a different agent records the verdict. Both knobs live under
  the `mpd` settings namespace (§9); `captain.investigation` takes `deny` | `allow`, `delegation.gate`
  takes `deny` | `captain` (the top-level session only) | `allow`.
- **The board's compare-and-set is asymmetric.** `release` and `complete`/`fail` honour
  `expected_revision`: a stale value is refused with both revisions and no write; `claim`, `contract`
  and `depend` do not read it, so `claim` always freezes a new attempt from its own read.
- **`write_scopes` never authorize a write, and UNORDERED overlap is REFUSED on the record plane.**
  On the mpd RECORD plane `agent_teams_plan {action:"approve"}` REFUSES two tasks whose declared scopes
  overlap with no dependency path between them, naming the pair and the two remedies: add the edge, or
  make the scopes disjoint; on the OFFICIAL plane overlap is advisory, not a lock. `claim` never
  authorizes a write, and bash/formatters/codegen bypass every check (the declared bound) so the Lead
  coordinates ownership and reviews the final diff.
- **Messages are durable.** `send_message` answers `accepted` (delivered now) or `queued` (stored and
  waiting), and a queued message must never be resent. `list_agents` reports each member's `agent_id` and
  availability (`inactive` means no turn is executing, not that the work is done); `wait_agent` answers
  `noProgress` immediately when no other member is running or provisioning.
- **Read-only members stay read-only.** Architect, Researcher, Planner, Explorer, Plan Reviewer and
  Vision Analyst are denied the eight write tools: on the `mpd_role_spawn` path through `toolFilter.deny`, and
  on the team path through a tool guard in `mpd-roles-plugin` keyed on team membership, because the
  team's spawn seam takes no per-teammate tool filter. Workers (Senior Engineer, Junior
  Engineer, Deep Worker, Lead, Reviewer) implement and verify.
- **The unit of model configuration is the AGENT: there is no persisted slot.** Each of the eleven
  roster members has its own route, `agentRoutes.<Agent>`: its `provider` + `model`, an optional
  `reasoningEffort`, and an optional `fallbacks` chain of its own. Routes are set and cleared
  individually, and **no default layer exists**: an agent the workspace never configured has NO route.
  The four groups survive only as a **bulk-edit shortcut**: `/mpd-model` lets you pick a group and write
  every member in it at once, after a confirmation panel that lists the affected agents and their
  current routes, and that convenience stores nothing of its own: it just writes the members' own
  entries. An unconfigured or malformed agent route REFUSES a SINGLE-CALL spawn (`mpd_role_spawn` /
  `mpd_workmate_spawn`) with ONE structured `AGENT_UNCONFIGURED` error naming the agent, the missing
  leaves and both recovery paths (`/mpd-model`, or `agentRoutes.<Agent>` in `.mpd/mpd.jsonc`): nothing
  is written and no child is started. An EXTENSION-contributed role is `unrouted` instead and still
  spawns, keeping its own chain; only a base roster agent is refused. The chain is consumed ONCE before
  the spawn: the first route the
  model catalog POSITIVELY lists wins (a route nobody listed is not thereby unavailable), and the
  winner's effort is adapted. The agent routes apply to those single-call consults AND to team members:
  the team executor resolves a member's route by identity precedence **`role` → the HEAD of
  `description` → the whole `name`**. A member it cannot match, or one with no usable route, INHERITS
  the staging session's route (the captain's in a top-level spawn, the Lead's in a team-lead spawn) with
  ONE log line and NO throw: a route never leaves a team half-built. The legacy `teamModels` block is
  migrated ONCE, then ignored and never rewritten (see §9). `mpd-roster-provider` serves only the
  official `spawn_teammate` path, which the team-door guard refuses, so it routes nothing in a default
  composition.
- **Workmate-backed members are a prompt, not an injection.** Nothing carries a workmate's persona
  into a teammate automatically any more: initialize or pick the workmate
  (`mpd_workmate_init` / `mpd_workmate_match`), read what it should carry, and put that text into the
  `agent_teams_plan {action:"add_member"}` prompt; record the outcome afterwards with `mpd_workmate_reflect` (§5).
- **Extension roles are not team members**: an extension can contribute a role usable by
  `mpd_role_spawn` / `mpd_role_persona`, but the teammate roster is the roster the captain spawns by
  name, so extension roles never become teammates on their own (see §10).

### The call shapes

```text
# create a teammate and its lane on the plan
agent_teams_plan { "action": "add_member", "member": { "name": "senior-1", "description": "Owns the README pair", "prompt": "<persona + task>" } }
agent_teams_plan { "action": "create_task", "task": { "subject": "Rewrite the install chapter", "description": "…", "blocked_by": [], "write_scopes": ["README.md"] } }

# work the board (any member)
agent_teams_plan { "action": "status" }
agent_teams_task { "task_id": "T3", "action": "claim" }
agent_teams_task { "task_id": "T3", "action": "complete", "expected_revision": 3 }
agent_teams_dispatch { "action": "run" }

# coordinate
list_agents { }
send_message { "agent_id": "senior-1", "message": "Land the README edit before the guide." }
wait_agent { "timeout_ms": 60000 }
interrupt_agent { "agent_id": "senior-1" }     # Lead only: stop the turn, keep the inbox
```

§13.1 is the literal walkthrough: creating members and tasks, driving the board, reassigning,
finishing a wave. The `session-watchdog-*` tools are a separate, internal stall-detection layer (see
§12 and [`tui.md`](tui.md)).

For very large work, [`cellwork.md`](cellwork.md) documents the command-triggered **cell-work mode**:
a planner settles the requirements with you, a splitter prices every task against the executing
model's own window, and the captain only dispatches, relays and records.

## 7. DSH-TUI edition (the terminal UI)

The same bundle runs as a **TUI edition** under the host's `dsh-tui` profile: the profile's own
terminal UI hosts TUI-native surfaces for what the web GUI renders as tabs. The edition is documented
in depth in [`tui.md`](tui.md); this chapter is the day-to-day summary.

```sh
dsh plugin --profile dsh-tui add /path/to/my-power-dsh
```

That ONE command is the whole install (plugin code, the bundle-level `dsh-plugin.json`, the skills
corpus, the MCP rows). There is no per-package `dsh plugin add`, and the TUI package ships no
`cordis.patch.yml` of its own: the bundle patch owns the single `mpd-tui` row, because a second mount
would duplicate a loader entry id, which the loader rejects outright. After that install
`dsh.profile.bundles` is `["@deepseek-ai/dsh-base", "@deepseek-harness-tui/dsh-tui", "@mpd-dsh/mpd"]`:
this bundle is the **third** patch layer, and `mpd` is **available** as a preset but is **not** the
default: the deployment default stays the host's until you choose `mpd` (the TUI's `/preset mpd`, the
Web Settings `selectedDefault`, or `node scripts/set-default-preset.ts --yes`: see
[preset-default.md](preset-default.md)). The host needs a real terminal: `dsh-tui` refuses to start
when stdout is not a TTY
(`dsh-tui requires an interactive terminal (stdout must be a TTY)`), so it is never driven through a
pipe.

### 7.1 TUI-native surfaces and their web counterparts

| Web surface | TUI equivalent |
|---|---|
| **Team** view: the bundle's own sidebar page, served from `/plugins/mpd-team/state`; the official **Agent Teams** panel in the conversation header is a separate, read-only projection and has no TUI counterpart | the `tuiPanels` sidebar page (`MPD`, opened with `alt+a` / `/mpd panel`): the `tuiScenes` full-screen board plus the keyed `tuiStatus` line remain the fallback |
| Workmates sidebar tab | the `tuiPanels` `workmate` page, plus the `/mpd` command tree (`tuiCommandTrees`) and `tuiDialogs` |
| Settings → MPD section | the `/settings` section (`tuiSettingsSections`) |
| — | `tuiShortcuts` keyboard shortcuts |

These are **equivalents, not parity**: each surface is rebuilt on the host's own TUI seams, and two
seams are deliberately not claimed: the host offers no prompt slot (`tuiPrompt` is host-unavailable)
and it projects no transcript row for the bundle's renderer event, so neither a prompt slot nor a
transcript line is claimed. The full list is §10 NOT-CLAIMED of [`tui.md`](tui.md).

### 7.1.1 The sidebar panel: attention badge, auto-open, and a host that owns the list

- **The attention badge is published from the plugin, not from the page.** The panel carries a badge
  through `tuiPanels.badge` counting the **displayed** team's watchdog holds. It is set from the row's
  apply path because dsh-tui mounts a plugin panel only while it is the active page: a page-side badge
  could only decorate the page you are already looking at. The first publish after arming includes the
  empty case, which is what clears a stale badge from an earlier run.
- **`panelAutoOpen` (the `mpd-tui` row's knob, default `true`)** opens the MPD page **at most once per
  process**, on the NOT-LIVE → LIVE edge of a team: booting into a workspace that already has a team
  never steals the sidebar, and the one-shot latch is shared across panel-seam re-binds, so a re-bind
  cannot open it a second time. A host refusal (dsh-tui rate-limits `open()` per plugin) is retried on
  the next team state change; a host that exposes no badge member at all is never retried. The
  `panel` and `workmate` row knobs switch the two pages off independently.
- **On dsh-tui ≥ 0.16.1 the deployment is stateless.** That host OWNS the sidebar enable list: its
  registry enables a panel on registration, removes it on dispose and unions the registered ids back on
  every apply, so the bundle's enable keeper goes **read-only**: it cancels its ladder, installs no
  feed and no belt, and skips even the stale-default migration. On 0.15.x the keeper joins the host's
  self-heal and keeps exactly one write (the stale-default migration); below 0.15 it is feed-first as
  before. `/mpd status` reports the deployment: the host-assigned panel ids, the seam state and the
  keeper's verdict.

### 7.2 The `/settings` screen and the `mpd.jsonc` bridge

The TUI `/settings` form saves to the host's `mpd-config` entry document. These settings apply across
all workspaces as top-layer overrides. This includes the TUI model route fields and the routes saved by
`/mpd-model`. The Web card uses the same entry document for general settings such as `team.stateDir`
and `boulder.dir`.

To edit a workspace's model routes in **Settings → MPD** on the Web, select one of its live sessions
first. The card reads the workspace's effective models and saves changes to the agent's provider, model,
and reasoning effort in `<workspace>/.mpd/mpd.jsonc`. Clearing a field restores its inherited value.
An unknown session produces a visible error, and an unscoped read on a host with multiple live roots
asks you to select a session. An active profile-wide override still takes precedence, and a conflicting
workspace edit reports the overridden field. The older settings namespace write-back is dormant on the
pinned host.

Two things to know before you rely on it:

- **A save lands in the running process.** The config service re-resolves on every settings save and on
  a watched edit of `<workspace>/.mpd/mpd.jsonc`, and the model-config knobs (`modelchain.*`,
  `agentRoutes.*`) are resolved per use, so a saved change reaches the next `mpd_config_get`,
  `mpd_modelchain_resolve` or spawn with **no restart** (`mpd_config_reload` forces a re-read). The other knobs still follow the mount-time capture, §9.1 states it per knob.
- **The legacy namespace write-back has two named skip cases (dormant on this harness).** That path
  carries no workspace identity, so its write target is the live session workspaces at the moment of
  the save: with **no** live session the save is stored in the host settings document and reported as
  `no-live-session`; with **more than one** live workspace it is refused as `ambiguous-multi-root` and
  every candidate is named. In both cases **no file is changed** and the value is **not lost**: it
  lives in the settings document and the config layer applies it to every workspace immediately; only
  the file write waits for exactly one live session. An ENTRY save never reaches this code.

A duplicated key in `mpd.jsonc` is edited at its **last** occurrence (the one `JSON.parse` reads) and
the diagnostic names every occurrence line; a duplicated intermediate object is refused as
`ambiguous-intermediate` with the file byte-untouched (§6.5 of [`tui.md`](tui.md)).

### 7.3 The `/mpd` command and the status line

`/mpd` is the TUI command tree over the same state the sidebar tabs showed: a bare `/mpd` opens the
picker, `/mpd <value>` goes direct, and `/mpd status` prints the summary. The **status line**
(`tuiStatus`) is a keyed single line above the prompt reporting the bundle's live state: team,
boulder/plan and the workmate library: read from the `.mpd` state of the session's workspace. It is
display-only; the interactive half lives in the board scene, the dialogs and the shortcuts.

For the admission and distribution artifacts, the per-package compatibility ledger, the version
strings, the state scopes and the explicit NOT-CLAIMED list, read [`tui.md`](tui.md).

## 8. Web GUI

- **Team** (the team surface this bundle drives, and the authoritative one): the bundle's own sidebar
  page (tab id `mpd-team`, title **Team**) reads `<workspace>/.mpd/team/teams/<id>.json` through the
  bundle's `/plugins/mpd-team/state` route, so it renders the mpd RECORD: the team's identity and
  phase, the roster with model routes and per-member task counts, the board's task DAG (§8.1) and the
  staged plan before an approval. It never reads the official service's projection, and the TUI
  renders the same record (§7.1). It registers in whichever sidebar host the composition provides
  (below).
- **Agent Teams** (a different, read-only surface: the harness's own, not the team surface): the
  official client plugin adds an **Agent Teams** action to the conversation header. The host mounts
  `ui-agent-team` from DSH 0.2.2-rc.2. The guarded bundle row `mpd-ui-agent-team` handles older hosts. It
  reads the Lead session's `agentTeam` projection from the shared session store: the OFFICIAL
  service's projection, not the mpd record, so updates appear while the panel stays open.
  It lists the roster (durable names and phases: `running`, `inactive`, `provisioning`, `failed`) and
  the shared task board (task identity, owner, blockers, readiness, advisory write scopes and overlap
  warnings, that is the OFFICIAL plane's reading, where overlap is advisory, while the mpd RECORD
  board the Team page renders REFUSES unordered overlap, §6), and it navigates into a teammate's
  conversation. It is **read-only**: the panel cannot
  spawn, rename, delete or interrupt a teammate and offers no task-mutation control: those belong to
  the tools in §6. Peer messages are not shown; the panel shows roster and tasks only. If the plugin
  was enabled in an already-open conversation, reload the page once to receive the projection. The
  official panel is a Web surface.
- **Workmates sidebar tab**: the workmate library is contributed as a tab to **DSH-better-sidebar**
  (the community sidebar bundle, an optional peer mounted when it is present), so it lives where that
  sidebar's own pages do: tab strip, `+` menu, and the sidebar's own enable/disable switch. The page
  lists `~/.mpd/workmate/` instances (base, uses, updated,
  note), filters them, opens one for its persona/memory/note, and initializes a new one from a
  roster-backed **base picker** (no id typing) plus an optional name and note. It also **renames**
  and **deletes** the selected instance: the delete flow is explicit (a confirmation step, then
  archive, then a further step that requires typing the exact name for a permanent purge), and
  both operations are localized zh/en. It reads and posts to the host routes
  `GET /plugins/mpd-workmate/{list,roster,get}` and
  `POST /plugins/mpd-workmate/{init,rename,delete}`. The sidebar **tab-strip label** itself stays
  the English `Workmates` (a documented deferral: the strip label is resolved where no localized
  translator is in scope); the page body follows your language.
- **Where the workmate page lives**: it is a sidebar page. The community host is an **optional peer**
  the bundle never installs: the `mpd-better-sidebar` row mounts `dsh-better-sidebar` where it is
  resolvable and disables itself otherwise, so nothing is owed as a second install step: without that
  host the SAME page registers into the HARNESS's own right sidebar and stays reachable, and with no
  sidebar seam at all the mpd panels report themselves once, by name. Team work still runs through the
  `agent_teams_*` board on the mpd record (§6), and the workmate library is still fully usable through
  the `mpd_workmate_*` tools.
- **Two sidebar surfaces when the community host is present (0.28)**: every mpd page: the Team view,
  the Workmates library and the AgentTeams watchdog: is registered **twice** against
  `dsh-better-sidebar`: the primary tab (`mpd-team`, `mpd-workmate`, `mpd-agent-teams`) and a
  **bottom-workbench twin** (`mpd-team:bottom`, `mpd-workmate:bottom`,
  `mpd-agent-teams:bottom`). The twin carries the same body, title, icon and order and is marked
  `bottomOnly`, so it appears in the plugin's own bottom workbench and nowhere else; the primary tabs
  stay in the sidebar strip. Twins are idempotent per id and are registered **only** when the
  community host exists: a profile without it gets the official right-sidebar fallback instead, whose
  tabs keep the same title, guide and description as the primaries. Nothing here changes the
  `mpd_*` tools or the routes the pages read.

### 8.1 The Team view's task DAG

The Team view's graph is laid out by the ranks the team state serves: one column per rank, in rank
order, with every column's stack centred on the graph's horizontal midline, so a short column sits
level with a long one. An edge that skips ranks does not cross a node card: it leaves through a band
above or below the graph, mirrored about the midline, and rejoins its target. Connector runs get
separate lanes, so two edges do not share a straight segment. The graph is recomputed when tasks or
ranks change, and nodes animate to their new positions.

Only a **completed → running** edge is animated: a small arrow moves along it while its dashes flow,
so direction through the board reads at a glance. Every other edge is static; the graph as a whole
does not animate.

Node cards use a frosted-glass surface over the page background. A **running** node breathes with a
glow on the card's edge, while the card's text and border stay stable so labels remain readable.
With `prefers-reduced-motion` set, the breathing is turned off.

Hovering a node opens a small rounded, semi-transparent white card with black text beside the
cursor. It shows the task's status, owner, elapsed time, a truncated task line and a progress bar.
Clicking a node pins it, and the next hover shows the card opaque; the card closes on mouse leave.
The existing click-to-pin detail panel below the graph is unchanged.

The two values on that card have deliberate bounds. Elapsed time comes from the task's `startedAt`
and `finishedAt` stamps (a running task counts up to now); a task recorded before those stamps
existed shows a dash instead of a guessed duration. The progress bar is coarse and status-derived:
completed 100, running 50, claimed 10, pending/failed/cancelled 0, not a measured share of work.

This wave does not add zoom, pan or a minimap, and the layout is computed by the bundle itself
rather than by a graph-layout library.

## 9. Configuration (`mpd.jsonc`)

`mpd-config` merges the project layer `.mpd/mpd.jsonc` over the user layer `$DSH_HOME/mpd.jsonc`
(per key, project wins). Query the resolved values with `mpd_config_get` and re-read them with
`mpd_config_reload`. Keys consulted by plugins:

| Key | Consumer | Meaning |
|---|---|---|
| `memory.vcs` | mpd-memory | `git` / `svn` / `both` |
| `memory.dir`, `memory.agentSlug`, `memory.reflectionEvery` | mpd-memory | memory root, agent slug, reflection cadence |
| `boulder.dir` | mpd-autoproject | boulder ledger location |
| `hashline.*` | mpd-hashline | guard flag, diff cap, registry file |
| `commentChecker.*` | mpd-comment-checker | autoCheck, binary, timeouts |
| `autoproject.*` | mpd-autoproject | rounds, plan/state dirs, provider/model routes |
| `goal.enabled`, `goal.autoAnchor`, `goal.autoRounds` | mpd-goal | the persisted-goal bridge: master switch, whether long runs anchor a goal by themselves, and the round cap an auto-anchored goal is created with (defaults `true` / `true` / `32`). See §13.10 |
| `extensions.enable`, `extensions.disable` | mpd-ext | per-id enable/disable lists for extensions (process-level: see §10) |
| `extensions.mcp.*` | mpd-ext | MCP bridge defaults: `enabled`, `connectTimeoutMs`, `toolCallTimeoutMs` |
| `modelchain.*` | mpd-modelchain | provider/model chains per roster role |
| `team.stateDir` | the mpd plugins that read legacy team records (watchdog web routes, compaction, the TUI team scene, the workmate in-use check) | where those records live (defaults to `.mpd/team`). The official team plugin does not read it |
| `agentRoutes.<Agent>.*` | mpd-roles / mpd-workmate (single-call consult paths `mpd_role_spawn`, `mpd_workmate_spawn`), mpd-dsh-adapter (native team executor: every team member), mpd-roster-provider (official-executor fallback only) (via mpd-config) | the per-AGENT model routes: the unit of model configuration: each of the eleven roster members (`Architect`, `Researcher`, `Planner`, `Deep Worker`, `Senior Engineer`, `Lead`, `Explorer`, `Reviewer`, `Plan Reviewer`, `Vision Analyst`, `Junior Engineer`) has its own `{provider?, model?, reasoningEffort?, fallbacks?: [{provider, model, reasoningEffort?}, …]}`, and every leaf is optional. **There is no persisted slot and no built-in default layer**: an agent the workspace never configured has NO route, and every single-call spawn it would route is REFUSED with ONE structured `AGENT_UNCONFIGURED` error naming the agent, the missing leaves (`agentRoutes.<Agent>.provider`, `.model`), and both recovery paths (`/mpd-model`, or `agentRoutes.<Agent>` in `.mpd/mpd.jsonc`): nothing is written and no child is started. The four groups are ONLY the `/mpd-model` bulk-edit shortcut: a group write overwrites every member's own entry, after a confirmation panel listing the affected agents and their current routes. The agent's own fallback chain is consumed ONCE before the spawn: the first route the live catalog POSITIVELY lists wins ("not listed" is not "unavailable"; with no positive listing the primary stands), the winner then passes the reasoning-effort adaptation, and a malformed entry is dropped with one log line: never fatal. A team member's route is resolved by identity precedence `role` → the HEAD of its `description` → its whole `name`; a member it cannot match, or one with no usable route, INHERITS the staging session's route with one log line and no throw (§6). An effort is never silently clamped; the ONE exception is a model whose catalog entry declares NO reasoning efforts at all: it is sent none, so the spawn still runs. **The legacy `teamModels` block is migrated ONCE, then IGNORED and never rewritten** (`<ws>/.mpd/model-config-seed.json` must record `{"version": 2}`; initialization also runs when an older or unparsable marker is present, so a v0.15.x workspace is migrated once instead of stranded; with no declared `teamModels` the eleven entries are seeded once from the configured providers: the `deepseek-flash` family, `max` for the slot-1 group and `high` for the rest), and a v2 marker means a deleted `agentRoutes` block is never re-seeded. Edited in **Settings → MPD** and the TUI `/settings` section, which show ONE row per agent under the four group headings (grouping is display-only) and write `agentRoutes.<Agent>.<leaf>` |

`mpd-codegraph` is deliberately absent from this table: it takes `autoInit`, `initTimeoutMs`,
`cooldownMs` and `binary` from its **bundle-patch row** options (read at apply time), and no plugin
reads a `codegraph.*` key through `mpd.jsonc`. Its row ships `autoInit: true` and
`initTimeoutMs: 60000` in `cordis.patch.yml`.

### 9.1 When a saved knob takes effect

This is the part users get wrong, so it is stated per knob. The general rule: a consumer reads its
configuration through the `mpdConfig` service when it **mounts** (`apply()`), so for most knobs a value
that changed: hand-edited in `.mpd/mpd.jsonc` or `$DSH_HOME/mpd.jsonc`, or saved through
**Settings → MPD** / the TUI `/settings` screen: changes plugin **behaviour** after a **`dsh`
restart**. The model-config knobs are the exception.

Three things do not wait for that restart, and all are useful:

- **The model-config knobs are live-refreshed in-process.** The config service re-resolves on every
  settings save and on a watched edit of `<workspace>/.mpd/mpd.jsonc`, and the model routes
  (`modelchain.*`, `agentRoutes.*`) are read per use, so the next
  `mpd_modelchain_resolve` call or the next single-call consult / workmate spawn / teammate start carries the
  new route with no restart. `mpd_config_reload` remains the manual fallback when you want to force a
  re-read.
- **The read-back is always immediate.** `mpd_config_get` and `mpd_config_reload` re-read the layers
  on every call and report the new resolved value right away. That is how you verify an edit landed,
  even while an already-mounted consumer still holds its captured value.
- **`watchdog.*` is re-read live from the FILE: a FORM save does not reach it.** The watchdog
  re-resolves its knobs at mount, on a `settings/document-updated` for the **legacy `mpd` NAMESPACE**
  (the namespace model is RETIRED on the harness this bundle pins, so that event never fires here), and
  once per tick. What reaches it live is a `<workspace>/.mpd/mpd.jsonc` edit: the row parses that file
  itself on every resolution and applies the layer that moved, in THIS process, with no restart. A save
  through `/settings` or the Web card goes to the `mpd-config` ENTRY document, which this row does not
  read, so those knobs keep their old values; edit the file, or change the `mpd-team-watchdog` row
  config (a boot). `session-watchdog-status` prints the per-knob LIVE vs FILE value with its
  `restartRequired` flag.

| Knob | Who reads it | Read when | Takes effect |
|---|---|---|---|
| `hashline.*` | mpd-hashline | at mount | after a `dsh` restart |
| `commentChecker.*` | mpd-comment-checker | at mount | after a restart |
| `autoproject.*` | mpd-autoproject | at mount | after a restart |
| `goal.*` | mpd-goal | at mount | after a restart |
| `memory.*` | mpd-memory | at mount | after a restart |
| `boulder.dir` | mpd-autoproject | at mount | after a restart |
| `modelchain.*` | mpd-modelchain | per call, from the live service | live: no restart: every `mpd_modelchain_resolve` re-reads the overlay, so a settings save or a file edit changes the next resolution; `mpd_config_reload` forces a re-read |
| `extensions.enable` / `.disable` / `.mcp.*` | mpd-ext | when the plugin starts (process-level) | after a restart |
| `team.stateDir` | the mpd plugins that read legacy team records, through the live service | per call | right after the service re-reads the file (`mpd_config_reload`, or any settings save). These are LEGACY records: the official team plugin keeps its roster, mailbox and board in the Lead's session log, not here |
| `agentRoutes.<Agent>.*` | mpd-roles / mpd-workmate (single-call consult paths `mpd_role_spawn`, `mpd_workmate_spawn`), mpd-dsh-adapter (native team executor: every team member), and mpd-roster-provider (official-executor fallback only) | at spawn, from the live service | live: no restart: a settings save or a hand edit of `<workspace>/.mpd/mpd.jsonc` is re-read in-process, so the NEXT spawn carries it; `mpd_config_reload` forces a re-read. ONE route per AGENT with no default layer: an unconfigured or malformed agent route REFUSES a single-call spawn with `AGENT_UNCONFIGURED` (nothing written, no child started), while a team member never fails on its route, and the agent's own `fallbacks` chain is consumed once before the spawn. A team member's route is resolved by `role` → the HEAD of its `description` → its whole `name`; an UNMATCHED member, or one with no usable route, INHERITS the staging session's route with one log line and no throw. The four groups are only the bulk-edit shortcut: a group write changes every member's own entry, after confirmation |
| `watchdog.*` | mpd-team-watchdog | at mount, on a `settings/document-updated` for the legacy `mpd` NAMESPACE (retired here), and every tick: the row also parses `<workspace>/.mpd/mpd.jsonc` itself | live for a FILE edit: no restart; a FORM save (`/settings`, Web card) does NOT reach these knobs on this harness (the row does not read the `mpd-config` entry). The force keys: `forceAfterMs` (default `900000`; how long a member may produce NO observable activity before the force supervisor acts — it is SILENCE, not task age, and `0` disables the rule), `graceMs` (default `90000`; the handoff window between the one directive and the kill) and `maxTaskAgeMs` (default `0` = never; the only age path, opt-in, and turning it on reintroduces the 2026-11-06 failure mode). All three are rendered in `/settings` and the TUI |
| `consult.forceAfterMs` | mpd-roles (the one-shot consult deadman) | at every deadman arm, through the live `mpd-config` service | live: a `<workspace>/.mpd/mpd.jsonc` edit reaches the NEXT arm with no restart. Falls back to `watchdog.forceAfterMs`, then `900000`; a declared `0` disables the deadman. An open `bash` is exempt at any age; any other open tool younger than `watchdog.toolInFlightMaxMs` is activity |

`mpd-codegraph`'s knobs are the exception that proves the rule: they are patch-row options
(`autoInit`, `initTimeoutMs`, `cooldownMs`, `binary`), so they change only by editing the row and
reinstalling.

## 10. Extensions, from your side

The extension interface lets a package (or a plain directory) add skills, flows, MCP servers
and specialist roles to your DSH setup without touching the bundle. The full contract for authors
is in [extensions.md](extensions.md); this section is what a *user* needs.

**Where extensions are discovered** (an extension is a directory containing `mpd-ext.json`):

| Root | When | May contribute |
|---|---|---|
| `<workspace>/.mpd/extensions/` | re-read per call, from the calling session's workspace | skills + flows only |
| `~/.mpd/extensions/` | discovered when the plugin starts | skills, flows, MCP servers, roles |
| `<bundle>/extensions/` | discovered when the plugin starts | skills, flows, MCP servers, roles |

**Adding one.** Drop the directory in the right root (host-wide if it needs MCP servers or roles;
per-workspace if it only adds skills and flows), then restart `dsh`. There is no reload tool: a
restart is the honest reload.

**Turning one on or off.** An extension's own manifest has `"enabled": true|false`; the shipped
reference extension is disabled by default. You can also override it without editing the
manifest, in `.mpd/mpd.jsonc`:

```jsonc
{
  "extensions": {
    "enable": ["my-runtime-ext"],
    "disable": ["noisy-ext"],
    "mcp": { "enabled": true, "connectTimeoutMs": 10000, "toolCallTimeoutMs": 60000 }
  }
}
```

`disable` wins over `enable`, which wins over the manifest's own `enabled`.

**Checking what loaded.** `mpd_ext_list` shows every known extension with its plane, effective
enabled state, contribution counts, per-item errors and (per extension) which of its claimed skill
names the harness catalog really serves; `mpd_ext_show { id }` shows one extension
in full, including that serving check, each MCP server's exact state (`connected`, `unavailable`,
`failed`, `disabled`) and the tools it published. (`mpd_ext_show` redacts the MCP `env` values an
author declared: the keys stay visible, the secrets do not reach your session log.) `mpd_flow_list` / `mpd_flow_show` inspect contributed
flows. Validate a directory before trusting it:

```bash
bun scripts/mpd-ext.ts validate <dir>     # exit 1 + one line per problem
bun scripts/mpd-ext.ts scaffold my-ext --dir /tmp   # start from a working skeleton
```

**The honest limits.**

- **Per-session extensions add skills and flows only.** Tool and provider registration is
  process-global, so a workspace-level manifest that declares `mcp` or `roles` is rejected per
  item with a stated reason: it never half-loads.
- **There is no reload.** Editing an extension's manifest or assets takes effect on the next
  `dsh` start; `mpd_ext_list` has no reload counterpart by design.
- **Extension roles are not team members.** They are usable through `mpd_role_spawn` /
  `mpd_role_persona` and as workmate base templates, but the teammate roster is fixed: a teammate
  exists only when the captain adds it by name to an approved plan.
- **`extensions.*` configuration is process-level**, read when the plugin starts: it is not
  scoped per session.
- **A fourth-party MCP server is a child process.** It never inherits credential-shaped variables
  from your host environment; declare what it needs in the manifest's `env`.

## 11. Troubleshooting quick map

- `mpd_role_spawn` reports an unknown role → roles answer to their NAMES (`Architect`,
  `Deep Worker`, `plan reviewer`: any case/space/hyphen spelling); run `mpd_roles_list`.
- `mpd_workmate_*` says "mpdRoles service unavailable" → the `mpd-roles` row is not mounted
  (reinstall the bundle).
- A workmate rename/delete is **refused because it is in use** → an `mpd_workmate_spawn` is still
  running, or a LEGACY (pre-0.1.7) non-archived team record under `.mpd/team/` names it. The refusal
  lists the blocking teams; let running spawns finish (or clear the legacy records) and repeat.
- A workmate was deleted by accident → its default delete only ARCHIVED it: move
  `~/.mpd/workmate/.archive/<name>-<stamp>` back to `~/.mpd/workmate/<name>`. There is no
  in-product restore, and a `purge` (run with `confirm: <name>`) is unrecoverable.
- A workmate name is rejected (`400 invalid-name`) → names are ASCII-only, lower-case
  `[a-z0-9_-]`: uppercase, spaces, punctuation, `/` and CJK names are refused before anything is
  touched.
- **An extension does not appear in `mpd_ext_list`** → check the directory really contains
  `mpd-ext.json`, that it sits directly under one of the three roots, and that `dsh` was
  restarted. A rejected manifest is reported by `mpd_ext_list` with its per-item reason.
- **An extension's MCP tools are missing** → `mpd_ext_show { id }` reports the server's state:
  `unavailable`/`failed` carry the child's stderr tail and the reason; `disabled` means the
  extension is off or `extensions.mcp.enabled` is false. A tool whose **arguments** cannot be
  projected onto the harness subset is skipped loudly (it appears as a recorded error), not
  silently; a foreign `outputSchema` costs the tool only its `structuredContent`: the tool still
  registers, with the reason recorded. A skill that is claimed but not served is reported as
  `notServed` (`served` means the harness catalog really resolves the name to that extension).
- **A project-level extension's `mcp`/`roles` items were rejected** → expected: only host-wide
  roots (`~/.mpd/extensions/`, `<bundle>/extensions/`) may contribute tools and providers. Move
  the directory, or drop the unsupported kinds from the manifest.
- Workmates tab missing from the sidebar → rebuild the shipped client
  (`node scripts/build-mpd-client.ts`, then reload) and confirm the profile has a sidebar host.
  That host is an **optional peer** the bundle never installs; without it the mpd pages register into
  the harness's own right sidebar, and with no sidebar seam at all they report themselves once, by
  name. If you want the community host, run `bun install` in the checkout (or
  `bun add dsh-better-sidebar@0.28.0 --ignore-scripts`) and reinstall the bundle. A profile whose
  `dsh-better-sidebar` is older than `0.28.0` is **outside** the supported peer range
  (`>=0.28.0 <0.29.0`): the row restates 0.28's `["webServer","sessions","connection","tools"]` inject
  list, and the bottom-workbench twins need 0.28's `bottomOnly` descriptor field.
- If the Agent Teams panel is missing from the conversation header, check the host's `ui-agent-team`
  row (`mpd-ui-agent-team` on older hosts) and reload the page. It needs an official Agent Teams
  session projection to show.
- Client surface missing entirely in the GUI → the `mpd-web-compat` self-row must exist and the
  bundle must be reinstalled (`dsh plugin --profile <p> add <repo-or-package>`).
- `MISSING_CREDENTIAL` → the provider route needs a key in your DSH credentials; keys are never
  configured by this bundle.
- AGENT.md not injected → the session runs a non-`mpd` preset; switch presets.
- **No `mpd` session can be created and the error says `agent-preset/invalid … $.prefix missing
  required value`** → the installed harness changed the `dsh-persona` contract (it takes `prefix`,
  not the retired `text`) and refuses to mount the whole preset. Update the bundle (`git pull`,
  then `dsh plugin --profile <p> add <repo>`): this is a harness-version compatibility fix, not a
  configuration problem on your side.
- **`mcp__git__*` / `mcp__shell__*` tools are missing** → expected, not a fault: the `mcp-git` and
  `mcp-shell` rows both ship `disabled: true`. Use the harness's own `bash` tool and its git commands,
  or enable the row you want (`disabled: false`) and reinstall the bundle. The `mcp-git` row also needs
  `git` on `PATH`.
- **`mpd_comment_check` reports the binary is missing** → it is the opt-in detector: install
  `@code-yeongyu/comment-checker` into `.toolchain` (`--with-comment-checker`), or set
  `MPD_DSH_COMMENT_CHECKER_BIN` to an absolute path.
- **CodeGraph tools answer nothing** → run `/mpd-codegraph` to build `.codegraph/codegraph.db`, and
  install `@colbymchenry/codegraph` or set `MPD_DSH_CODEGRAPH_BIN` (its primary spelling
  `MPD_CODEGRAPH_BIN` is read first).
- **A knob you saved does not apply** → the model-config knobs (`modelchain.*`, `agentRoutes.*`)
  are live-refreshed: re-read with `mpd_config_get` / `mpd_modelchain_resolve`, or force
  it with `mpd_config_reload`. Every other knob is captured at mount, so restart the session, and
  `mpd_config_get` proving the new value is NOT proof that a mount-captured plugin acts on it (§9.1
  lists which knobs are live instead).
- **A document link 404s after an upgrade** → the design document was RENAMED in this release (it used
  to be `architecture.md`, and `docs/design.zh-CN.md` is the Chinese twin of the current name), so an
  older copy of these docs points at a file that no longer exists. Reinstall the bundle (`git pull`,
  then `dsh plugin --profile <p> add <repo>`) to pick up the repointed pair.

## 12. Command reference

Every slash command a session can use, with where each one works. The table carries two classes: the
**six commands this bundle contributes** (`mpd-autoproject` registers `/autoproject`,
`mpd-codegraph` registers `/mpd-codegraph`, `mpd-tui` registers `/mpd` and the model pick-list
`/mpd-model`, the team row registers `/agent-teams`, and `mpd-cellwork` registers `/cellwork`), and
the **two HOST-provided commands the
bundle only documents**, `/settings`, the
host's TUI settings screen (whose MPD section the bundle extends), and `/goal`, the host goal command
the `mpd` preset mounts. Nothing else exists, in particular **there is no `/roster` command** (the
roster is reached with the `mpd_roles_list` tool).

| Command | What it does | Where |
|---|---|---|
| `/autoproject <objective>` | starts the autoproject loop on the objective: the same engine as `mpd_autoproject`, and it submits the autoproject activation directive as your own next turn | Web + TUI |
| `/cellwork <objective>` | starts the dispatch-only cell-work mode: the command writes one cell record and submits the activation directive as your own next turn: the mode, its tools and its bounds are in [`cellwork.md`](cellwork.md) | Web + TUI |
| `/mpd-codegraph` | resolves the codegraph binary and initialises/refreshes the project index under `.codegraph/` | shared command plane: agent registry + **TUI palette measured**; Web unmeasured |
| `/agent-teams <what the team is for>` | the team row registers exactly ONE command: it stages a required-approval plan from the text (nobody is spawned until you approve it) and prints usage when called without arguments | Web + TUI |
| `/mpd` | the TUI command tree over bundle state: a bare `/mpd` opens the picker, `/mpd <value>` goes direct, `/mpd status` prints the summary | **TUI only**: under Web the registration is refused and nothing is exposed |
| `/mpd-model` | opens the host's pick-list model menu: walks group → scope (the whole group, or one agent) → provider → model → reasoning effort and writes `agentRoutes.<Agent>.<leaf>` into the same config entry `/settings` edits; a whole-group write first shows a confirmation panel naming every affected agent and its current route, an individual write names its target, a clear branch removes exactly one entry, and a cancel at any panel writes nothing: a composition with no dialogs seam says so instead of opening a menu | **TUI only** |
| `/settings` | the host's settings screen; the MPD section edits your `mpd.jsonc` | **TUI only** |
| `/goal` | the host's goal command, mounted by the `mpd` preset (the Web overlay disables the host's own `tool-goal` / `command-goal` rows, so the preset carries both) | Web + TUI |

The objective is free text after the command name. A bare `/autoproject` with no objective prints usage and
starts nothing; on surfaces without command adjudication (a headless run) the same text is submitted
as a directive instead.

**What the `Where` column is measured against (0.16.2).** The only live witness this release carries is
the harness's own `commands` registry (read for the `mpd` session's agent) together with the **TUI**
command palette: the QA case asserts `userSurface.command.<name>` against both, and every palette row
it saw is captured in `evidence/gates/user-surface/2026-10-28T09-57-41Z-codegraph-d1/`
(`result.json`, `palette/`). **No** Web client was booted in this release, so the `Web` in a cell names
the SHARED command plane both surfaces read (it is **unmeasured here, not verified**) while the `TUI`
half is what the case actually observed. `/mpd-codegraph` is the row this release repaired and
re-measured: before the fix it reached NEITHER surface, because the row applied in the loader's first
concurrent pass, before the command registry existed, and its one registration was dropped without an
error; it is now listed by the registry and drawn in the palette.

## 13. Recipes: literal calls

Each block below is literally what you or your agent type; tool arguments are JSON, and the tool names
are stable. This is the "how do I call this" section: when you want a specific behaviour, ask for the
exact call.

### 13.1 Teams

```text
# (a) staging the plan: the gate already staged the shell, the captain extends it and approves it
agent_teams_plan { "action": "create", "name": "docs-wave", "description": "Rewrite the install chapter", "approval": "required" }
agent_teams_plan { "action": "add_member", "member": { "name": "senior-1", "description": "Owns the README pair", "prompt": "<mpd_role_persona text>" } }
agent_teams_plan { "action": "create_task", "task": { "subject": "Rewrite the install chapter", "description": "Cover both profiles and the packed package.", "blocked_by": [], "write_scopes": ["README.md"] } }
agent_teams_plan { "action": "create_task", "task": { "subject": "Verify the README pair", "description": "Run the docs gate and report the raw output.", "blocked_by": ["<root task>"], "write_scopes": [] } }
agent_teams_plan { "action": "status" }
agent_teams_plan { "action": "approve" }                              # ← THIS is what spawns the members and posts the tasks

# (b) creating the team: extend the plan, one member per teammate and one task per lane
agent_teams_plan { "action": "add_member", "member": { "name": "senior-1", "description": "Owns the README pair", "prompt": "<mpd_role_persona text> + Rewrite the install chapter. A user can install from a checkout in one command; verify with bun run verify:docs." } }
agent_teams_plan { "action": "create_task", "task": { "subject": "Rewrite the install chapter", "description": "Cover both profiles and the packed package.", "blocked_by": [], "write_scopes": ["README.md"] } }
agent_teams_plan { "action": "create_task", "task": { "subject": "Verify the README pair", "description": "Run the docs gate and report the raw output.", "blocked_by": ["<root task>"], "write_scopes": [] } }
agent_teams_plan { "action": "approve" }                              # ← THIS is what spawns the members and posts the tasks

# (c) working the board (compare-and-set: release / complete / fail re-read before the update)
agent_teams_plan { "action": "status" }                                // → the board, with revisions
agent_teams_task { "task_id": "T1", "action": "claim" }
agent_teams_task { "task_id": "T1", "action": "complete", "expected_revision": 2 }

# (d) driving a running team
list_agents {}
send_message { "agent_id": "senior-1", "message": "Land the README edit before the guide." }
agent_teams_dispatch { "action": "run" }
agent_teams_control { "action": "wake", "wake": { "action": "arm", "task_ids": ["T2"], "mode": "all" } }
# A waiting registration lets the captain end its turn. Read the task result when woken.
# With an active GOAL, a nonblocking arm still allows independent goal rounds.
# To stay in the current turn until the event, use this alternative instead of arming:
# agent_teams_control { "action": "wake", "wake": { "action": "wait", "task_ids": ["T2"], "mode": "all" } }
# To stop a worker explicitly: interrupt_agent { "agent_id": "senior-1" }

# (e) finishing a wave
mpd_team_compact_run {}
mpd_team_compact_status {}
```

Team names are permanent and are never reused. Every `create_task` answers the dependency question:
`blocked_by: []` is a genuine root, `blocked_by: ["<root task>"]` depends on it, and `independent: true`
is the other spelling, and on the mpd record plane `agent_teams_plan {action:"approve"}` REFUSES two
tasks whose write scopes overlap with no dependency path between them. Every task a session authors
through these tools lives on that mpd record, so overlap is REFUSED there rather than merely advisory.
The closure stops at the TOOL boundary: a ROW that calls the team SERVICE directly (the official-executor
fallback) is not a tool call and is NOT gated, that is the one declared bound. A task update
based on an outdated `revision` is rejected, that
rejection is the mechanism that stops a reassigned task from
accepting a late result. No teammate exists before the plan that names it is APPROVED, and the
quality discipline is whatever the captain puts in the task description.

### 13.2 The autoproject loop and its gates

```text
mpd_autoproject { "objective": "Make every link in the doc pair resolve" }
mpd_autoproject { "objective": "Rewrite the install chapter", "tier": "heavy", "strictReview": true, "maxRounds": 4 }
/autoproject Make every documented command resolve to a real registration
```

`mpd_autoproject` runs the optional adversarial hyperplan wave, the plan gate when a plan file is
used, and execution rounds driven per criterion (PIN → RED → GREEN → SURFACE → CLEAN). The light
tier uses a plan when you pass `plan: true`. The heavy tier always uses one. Both tiers require a
recorded verification PASS and final quality gate approval to finish. State, ledger and the escalation artifact live under `.mpd/autoproject/<runId>/`.

**The run is autonomous but BOUNDED.** It stops for a human at exactly three decision points: the
over-limit escalation fired while `autoproject.escalate.mode` is `ask`; a credential, a secret or an
external capability is absent; or the next write would leave the declared scope. Nothing else stops it.
It reports `complete` only after a verification PASS is RECORDED through the `mpd_verify_*` plane
(`strictReview` is accepted for compatibility; the gate runs regardless), every round child is a roster
consult through `mpd_role_spawn`, and the boulder ledger (`.mpd/boulder.json`, the six `mpd_boulder_*`
tool names unchanged, registered by the autoproject package) is the in-flight truth.

**Over-limit escalation is the ONE independent decision**, taken by the engine at the round boundary:
`S2 ∨ S3 ∨ count(S1,S4,S6,S7) ≥ 2`, where S1 = criteria over `autoproject.escalate.criteriaMax` (12),
S2 = the run hit `maxRounds`, S3 = two fruitless discovery waves, S4 = ledger over `ledgerBytesMax`,
S6 = distinct scope trees over `scopePathsMax` (20), S7 = two same-criterion verify FAILs. **S5 is
retired** (`tasksMax` still parses, but no signal reads it). `autoproject.escalate.mode` (`off` / `ask` / `auto`) decides only what
happens next, the artifact is `.mpd/autoproject/<runId>/escalation.json`, and the hand-off to cell mode is
`cellwork_open` when that tool exists (otherwise the run returns the `/cellwork <objective>` instruction).

### 13.3 Specialists (single-call consults)

```text
mpd_roles_list {}
mpd_role_spawn { "role": "Reviewer", "task": "Review docs/user-guide.md against its contract; report findings only.", "context": "The contract requires a literal invocation for every tool family." }
mpd_role_persona { "role": "Architect" }
```

`role` answers to the functional NAME (`Architect`, `deep worker`, `plan-reviewer`). A read-only role
is spawned with a deny filter over exactly `write`, `edit`, `mpd_hashline_edit`, `bash`,
`mcp__ast_grep__rewrite`, `mcp__ast_grep__scan`, `mcp__lsp__rename_symbol` and
`mcp__lsp__rename_symbol_strict`: the discipline is mechanical,
not advisory.

### 13.4 The workmate library

```text
mpd_workmate_match { "task": "review a bilingual doc pair for parity" }
mpd_workmate_init { "base": "Reviewer", "name": "doc-reviewer", "note": "bilingual doc parity reviews" }
mpd_workmate_spawn { "name": "doc-reviewer", "task": "Review the guide pair.", "context": "EN and zh-CN must match section for section." }
mpd_workmate_reflect { "name": "doc-reviewer", "task": "guide review", "outcome": "2 dead links found; parity OK" }
mpd_workmate_list {}
mpd_workmate_rename { "name": "doc-reviewer", "new_name": "docs-reviewer" }
mpd_workmate_delete { "name": "docs-reviewer" }                       # archive-first
mpd_workmate_delete { "name": "docs-reviewer", "purge": true, "confirm": "docs-reviewer" }
```

`base` is the functional name; `name` is optional (auto-derived from it). A weak `mpd_workmate_match`
means initialize a NEW workmate: never force the match. Both mutations are refused while the workmate
is in use by an in-flight spawn (or by a legacy team record).

### 13.5 Hash-anchored edits

```text
mpd_hashline_read { "path": "docs/user-guide.md" }        # prints one LINE#HASH|content line per source line
mpd_hashline_edit { "path": "docs/user-guide.md", "edits": [ { "op": "replace", "pos": "7#ab12", "lines": "…" }, { "op": "replace", "pos": "9#cd34", "end": "11#ef56", "lines": ["…", "…"] }, { "op": "append", "pos": "20#0a1b", "lines": "…" } ] }
mpd_hashline_format { "path": "docs/user-guide.md" }      # register the file for the discipline
mpd_hashline_restore { "path": "docs/user-guide.md" }     # unregister it (the file itself is untouched)
```

The anchors come from `mpd_hashline_read` and are the only thing `mpd_hashline_edit` accepts: if the
file moved since that read, the edit is REFUSED with remapped refs instead of landing on the wrong
line. `pos`/`end` are `LINE#HASH`; `lines` is a string or an array of strings.

### 13.6 The boulder ledger

```text
mpd_boulder_plans {}
mpd_boulder_start { "planPath": ".mpd/plans/docs-wave.md" }
mpd_boulder_task_timer { "workId": "<work id>", "taskKey": "1", "action": "start", "taskTitle": "Rewrite the README" }
mpd_boulder_plan_progress { "planPath": ".mpd/plans/docs-wave.md" }
mpd_boulder_status {}
mpd_boulder_complete { "workId": "<work id>" }
```

A boulder binds a session to a plan markdown file so long work survives a restart; `workId` defaults
to the active work, and `taskKey` is the plan's own checklist id (`1`, `F1`, …). `action` is `start`
or `end`.

### 13.7 Memory

```text
mpd_memory_save { "key": "docs-wave-branch", "value": "feature/docs-wave" }
mpd_memory_recall { "key": "docs-wave-branch" }
mpd_memory_write { "title": "Doc wave decisions", "content": "The design document is the architecture chapter now", "kind": "note", "tags": ["docs"] }
mpd_memory_read { "query": "doc wave", "limit": 5 }
mpd_memory_status {}
mpd_memory_reflect {}
mpd_memory_reflect_complete { "title": "Doc wave", "content": "…" }
```

`mpd_memory_write` / `mpd_memory_read` are the VCS-backed store (`memory.vcs` in §9);
`mpd_memory_save` / `mpd_memory_recall` are the simple key/value layer. `mpd_memory_status` prints the
counters, and a pending reflection is closed with `mpd_memory_reflect_complete`.

### 13.8 Extensions

```text
mpd_ext_list {}
mpd_ext_show { "id": "mpd-ext-example" }
mpd_flow_list {}
mpd_flow_show { "id": "<flow id>" }
```

```bash
bun scripts/mpd-ext.ts validate extensions/mpd-ext-example    # exit 1 + one line per problem
bun scripts/mpd-ext.ts list
bun scripts/mpd-ext.ts scaffold my-ext --dir /tmp --with-mcp
```

### 13.9 The team loop (Lead and member)

```text
# Lead (the session agent)
agent_teams_plan { "action": "status" }                          # the planned members and the active board, with revisions
agent_teams_dispatch { "action": "run" }                          # pair ready tasks with idle members
send_message { "agent_id": "junior-1", "message": "T5 needs the design-doc link target." }
list_agents {}                                                   # agent ids + availability
wait_agent { "timeout_ms": 60000 }                               # next roster/message/task edge
interrupt_agent { "agent_id": "junior-1" }                       # stop the current turn, keep the inbox

# member
agent_teams_task { "task_id": "T5", "action": "claim" }
agent_teams_task { "task_id": "T5", "action": "complete", "expected_revision": 5, "note": "…progress + evidence…" }
send_message { "agent_id": "lead", "message": "T5 done: `bun run verify:docs` passes." }
```

Only `release` and `complete`/`fail` carry the `expected_revision` the caller read, and a stale one is
refused with a typed error, so a reassigned task cannot silently accept a late result; `claim`,
`contract` and `depend` take no revision. `approve` REFUSES two staged tasks whose declared write
scopes overlap with no dependency path between them: add the edge, or make the scopes disjoint.
Overlap is advisory on the OFFICIAL plane only. `write_scopes` never authorize a write, while
bash/formatters/codegen bypass the check, so report what you changed in the task description (or a
message) rather than relying on the scope list. A result is not accepted because a teammate says so:
the Lead waits for the team (`wait_agent`, then re-read) and verifies the diff before answering.

### 13.10 The persisted goal (continuous execution)

A long objective outlives one turn. The harness's **goal** is how that is expressed durably: it
lives in the session log, survives a restart, and its round driver keeps the session working in
automatic continuation rounds until the goal is completed (or blocked, or its round cap runs out).
The bundle adds the plugin side of that: the `mpd-goal` row.

```text
# read the goal of the current session (works with no driver running)
mpd_goal_status {}

# anchor one for a long objective: what an unfinished-goal check, a create and the
# ownership sidecar amount to. An unfinished goal already current is KEPT, never replaced.
mpd_goal_anchor { "objective": "ship the cordis-dev skill and its evidence", "maxRounds": 24 }

# close it when the objective is actually achieved
mpd_goal_finish { "outcome": "complete" }
```

With `goal.autoAnchor` on by default, planned Autoproject (`tier: "heavy"` or `plan: true`) and
plan-bound `mpd_boulder_start` attempt to anchor a goal. Team-plan approval also attempts to anchor a
goal when it creates the board and seeds the todo list (§6). The harness authorizes the creation on a
direct human turn in the top-level session.

`/autoproject <objective>` submits an activation directive on the invoking session. DSH 0.2.2-rc.5 can
refuse GOAL creation on that submitted turn while Autoproject still finishes and records verification.
Call `mpd_goal_status {}` to check whether a goal exists and what phase it is in. For a run that needs
persistence, send a plain chat message in the top-level MPD session asking it to call
`mpd_autoproject` with your objective and `plan: true`. Alternatively, use the host's `/goal` command
to manage a goal yourself.

When a run has anchored its own goal, its terminal result determines the transition.

- `complete` → the goal is completed and the anchor record is dropped;
- `blocked` → a blocked transition is attempted, and the harness may refuse it before its
  consecutive-round threshold (the refusal is logged, never fatal);
- `max-rounds` → the goal **stays armed on purpose**: the in-turn engine stopped, and the round
  driver carries the objective on in the next turns.

Ownership is recorded per session in `<workspace>/.mpd/goal/anchors.json`, so a run only ever
finishes a goal it anchored: a goal you created with `/goal` or `create_goal` is left alone.

Two boundaries worth knowing: the harness's own rules still apply, creating, editing, pausing and
resuming a goal need a **direct human turn** on the top-level agent, so an agent cannot invent work
for itself and then continue it unattended; and `goal.*` is read when the row mounts, so a change to
`.mpd/mpd.jsonc` takes effect after a `dsh` restart (§9.1).

### 13.11 MCP code intelligence

```text
# Structural search — syntax shape, not text
mcp__ast_grep__search { "pattern": "useEffect($$$)", "language": "tsx", "paths": ["src"] }
mcp__ast_grep__rewrite { "pattern": "console.log($A)", "rewrite": "logger.info($A)", "language": "typescript", "paths": ["src"], "apply": false }

# Language-server intelligence
mcp__lsp__get_diagnostics { "filePath": "packages/mpd-roles-plugin/src/index.ts" }
mcp__lsp__find_references { "filePath": "packages/mpd-roles-plugin/src/index.ts", "line": 42, "character": 9 }
mcp__lsp__rename_symbol { "filePath": "packages/mpd-roles-plugin/src/index.ts", "line": 42, "character": 9, "newName": "resolvedConfig" }

# Project graph — ask a question, get the relevant symbols plus the call path
mcp__codegraph__codegraph_explore { "query": "how does a task get claimed and updated?" }

# Remote servers: library docs and GitHub code search
mcp__context7__resolve-library-id { "libraryName": "zod", "query": "schema parsing" }
mcp__grep_app__searchGitHub { "query": "registerTool({", "language": ["TypeScript"] }
```

`mcp__lsp__rename_symbol` (and its `rename_symbol_strict` twin) and `mcp__ast_grep__rewrite` /
`mcp__ast_grep__scan` **write files**: run the
rewrites with `apply: false` first, read the diff, then apply. The `mcp-git` / `mcp-shell` rows ship
disabled (§3). The two remote rows (`context7`, `grep_app`) are public HTTP services
and need network access; the three local servers need their binary (§11).

### 13.12 The local project team

Open the MPD preset in the project directory and ask for ordinary work in chat. For a small solo run
that needs structured verification, use [Autoproject](#132-the-autoproject-loop-and-its-gates).
When work needs named owners, start with `/agent-teams <objective>` and approve the staged plan as
in [§13.1](#131-teams), or use `/cellwork <objective>` for that workflow's requirements and dispatch
steps. [Cellwork guide](./cellwork.md)

The first required Team plan approval can establish the fixed roster. A cold Cellwork run can start
with temporary seats and an empty fixed roster. After a Team or Cellwork run has been admitted, the
recorded project captain can read and extend the roster through these calls.

```text
agent_teams_plan { "action": "roster" }
agent_teams_plan { "action": "roster", "member": { "name": "build-writer", "role": "Senior Engineer" } }
```

The declaration uses the configured role route unless the captain provides `member.route`. A retry
keeps the same member ID and pinned route. On later boards, use the declared name to reuse the
identity without repeating a Workmate pin. Planning seats and one-shot helpers are scoped to the
run. In established Cellwork projects use compatible fixed owners. Work queues when compatible
fixed members are busy. A requirements update reuses an open splitter ticket or gives the same
splitter one replacement. The captain dispatches it, then activates the new accepted split.

Assign named owners and write paths on the board. The original writer owns delivery and a separate
session verifies it. A fixed Cellwork writer with a current writable assignment can call
`cellwork_delegate` with `tasks[].scope.read` or `tasks[].scope.write` for exact paths in the assigned
checkout. Helper writes stay within the parent task's write scope. Omit `scope` for a text-only
helper. The original writer collects the result and keeps the task.

An assigned fixed writer can use `agent_teams_task { "action": "progress", "task_id": "T3", "expected_revision": 4, "content": "read archive/messages.csv" }`
with the current task revision and an authorized target. An unperformed declared operation can
receive one continuation in the original turn when the native host can admit it. Use `wait <reason>`
for a real dependency or approval wait. At the hard context limit, the task stays open while the
host attempts bounded maintenance.

Linked worktrees of the same project share the project record, and file operations use the actual
checkout. An unrelated clone starts with its own identity. The project admits one active primary
Team or Cellwork run at a time. Continue on the existing board when another checkout reports a busy
run. A clean Cellwork stop lets a later objective in the same project retire the completed board.

The captain can register `wake.arm` for selected board rows and end the turn. An active goal may
still run independent rounds while that notification is armed. Use `wake.wait` to stay in the
current turn until its board condition resolves. [Team wake examples](#131-teams)

Use the board for task status and evidence. Captains and members with an authenticated project seat
use their own private `workspace` memory across authorized checkouts. Publish only
project facts that teammates need to reuse in `shared` memory. Read facts by exact key, and check
`revision` and `appliesTo` before relying on them. [Memory scopes and examples](../packages/mpd-memory-plugin/README.md#memory-scopes)

On a host that supplies native project context, the model receives a `[mpd project context]` block
with the current goal and board dependencies. The captain sees project and interface summaries. An assigned worker may also
see an excerpt from a file in their own write scope. Put exact memory references on separate lines in
the task description, for example `Context private: build-check` and
`Context shared: {"key":"api","revision":2,"appliesTo":"v2"}`. The current view has a size bound, and
the host can retain earlier views in conversation history.

A linked worktree is the default for a writer. Use an independent Git copy when the task needs its
own Git object store or branch refs. The assigned member requests it with the full committed base,
board scope and an estimate in bytes. Use the public reply's `id` throughout. The captain can inspect
the request with `mpd_worktree_copy { "action": "list", "id": "<request id>" }` and approve it with
`mpd_worktree_copy { "action": "approve", "id": "<request id>" }`. Use `decline` to reject the request.
A member's list shows their own requests.

After approval, the original member calls `create`, uses the returned `path` as the working
directory, and calls `submit` with the full candidate SHA. A separate verifier records a PASS for
that SHA. The captain then integrates it on the checked-out integration branch. Dispose of the copy
only after successful integration and task closure. Unmerged work, private refs and dirty files can
block disposal. [Copy request, verification and disposal calls](../packages/mpd-worktree-plugin/README.md#independent-development-copies)

## 14. Where these capabilities come from

The attribution facts a user needs, so it is clear which parts are this project's work and which are
other people's. The authoritative record, with the full licence texts, is
[`LICENSE-NOTICES.md`](../LICENSE-NOTICES.md).

| What you use | Where it comes from | Licence / version | Recorded in |
|---|---|---|---|
| The official team service, `send_message`, `list_agents`, `wait_agent`, `interrupt_agent` and Web panel | DSH supplies the packages. Its host layers mount them from 0.2.2-rc.2. The bundle's guarded legacy rows mount the experimental generation on older hosts. | MIT (harness package set) | [Compatibility §2.1](./compatibility.md) |
| The relocated `schemastery` validator, its `cosmokit` dependency and the DSH framework modules the test suite drives | upstream `schemastery` / `cosmokit` / `cordis` by Shigma, and the `@deepseek-ai/dsh-*` modules from the DeepSeek Harness | MIT: `Copyright (c) 2021-present Shigma` and `Copyright (c) 2026 DeepSeek`, reproduced in full in `packages/mpd-schemastery/LICENSE` | `LICENSE-NOTICES.md` §*schemastery* |
| The AgentTeams sidebar client bundle | the built browser client of **dsh-agent-teams** (<https://github.com/NanmiCoder/dsh-agent-teams>), embedded verbatim into the shipped `client.js` | MIT; the upstream build carries no copyright line | `LICENSE-NOTICES.md` §*adopted* |
| The eleven roster persona texts | permissively licensed public agent prompts (one Apache-2.0, the rest MIT); Vision Analyst and Junior Engineer are written here | MIT: this repository's own work | `LICENSE-NOTICES.md` §*Roster persona texts*; `packages/mpd-roles-plugin/personas/ATTRIBUTION.md` |
| The served skill corpus (19 skills, incl. the repo's own `dsh-qa` and `cordis-dev`) | the 16 ported skills are re-sourced from **lazycodex** (the same author's MIT re-license of the oh-my-openagent corpus); `cordis-dev` is written here, adapting the DeepSeek Harness's 创造模式 preset skills (`@deepseek-ai/dsh-agent-preset`, MIT) | MIT: `Copyright (c) 2026 Yeongyu Kim` for the re-sourced corpus; the referenced harness material is MIT and not redistributed | `VENDOR_LOCK.json` `assets.skills`; `LICENSE-NOTICES.md` |
| `mcp__lsp__*` | **cclsp**, a declared npm dependency | MIT; `Copyright (c) 2025 ktnyt` | `LICENSE-NOTICES.md`; `packages/mpd-mcp-lsp/` |
| `mcp__git__*` | **@cyanheads/git-mcp-server**, a declared npm dependency | Apache-2.0, Casey Hand | `LICENSE-NOTICES.md`; `packages/mpd-mcp-gitbash/` |
| `mcp__shell__*` | **mcp-server-commands**, a declared npm dependency | MIT; no copyright line in the package's `LICENSE` | `LICENSE-NOTICES.md`; `packages/mpd-mcp-gitbash/` |
| `mcp__codegraph__*` and the `mpd-codegraph` row | **codegraph** by Yeongyu Kim: the optional dependency `@colbymchenry/codegraph`, whose prebuilt server ships here | MIT; the vendored server's `LICENSE` is `Copyright (c) 2026 Yeongyu Kim` | `packages/mpd-mcp-codegraph/LICENSE` + `NOTICE`; `LICENSE-NOTICES.md` §*Vendored prebuilt server* |
| `mpd_comment_check` | **comment-checker** by code-yeongyu (`@code-yeongyu/comment-checker`) | MIT; **not** redistributed: installed on demand into `.toolchain` (`--with-comment-checker`) | `LICENSE-NOTICES.md`; `MPD_DSH_COMMENT_CHECKER_BIN` |
| The DSH-STD protocol family: `@dsh-std/sdk`, the one DSH-STD **dependency** of this bundle (the adapter is an optional self-install, below) | **dsh-std** (https://github.com/T-Auto/dsh-std): a declared npm dependency, never a vendored body | MIT: `Copyright (c) 2026 DSH Standard contributors`; resolved at install time, not redistributed | `package.json` `dependencies`; `LICENSE-NOTICES.md` |
| The plugin system, the tool / skill / preset / agent seams, the model providers, the Web shell | DeepSeek Harness: the **`@deepseek-ai/*`** packages | MIT; `Copyright (c) 2026 DeepSeek`; referenced as dependencies only | `LICENSE-NOTICES.md` |
| The Agent Teams Web panel | the host's `@deepseek-ai/dsh-client-ui-agent-team` client plugin, named `@deepseek-ai/dsh-experimental-client-ui-agent-team` on older hosts | MIT (harness package set) | §8 above |
| The Workmates sidebar tab | hosted by the community bundle **`dsh-better-sidebar`**, an **optional peer** of this bundle (+ a `devDependency`): the bundle never installs it, and the guarded `mpd-better-sidebar` row mounts it when it is resolvable | MIT; `Copyright (c) 2026 dsh-external` | §8 above; `package.json` `peerDependencies` / `peerDependenciesMeta`; patch row `mpd-better-sidebar` |
| The DSH plumbing (adapter, runtime plugins, `mpd` preset, combined web client), the TUI edition, the QA suite, the documentation, the extension interface | written here | MIT | `README.md` (Acknowledgements); `LICENSE.md` |

Two consequences worth carrying away: a component keeps its **own** licence even inside this bundle
(the adopted client bundle and the relocated schemastery validator are MIT, as is this repository), and
nothing here
configures your provider credentials: a `MISSING_CREDENTIAL` error belongs to your DSH credential
store, not to these docs.

### 14.1 The optional DSH-STD adapter (a self-install, not part of this bundle)

`@dsh-std/adapter-dsh` is the DSH-STD family's own adapter plugin. It is **not** a dependency of this
bundle and carries **no** row in `cordis.patch.yml`, so this bundle never mounts it. A profile owner
who wants it installs it into their own profile:

```bash
# On the dsh 0.2.2-rc.5 baseline, grant the exact-version exemption first:
dsh plugin --profile web allow-version @dsh-std/adapter-dsh@0.1.1-rc.2 --dsh-version 0.2.2-rc.5 --accept-risk
# Then the adapter's own designed one-command install:
dsh plugin --profile web add @dsh-std/adapter-dsh
```

This bundle does not ship it because the adapter's peers pin the `@deepseek-ai/dsh-*` `0.1.2-alpha` host
line while this example uses dsh `0.2.2-rc.5`, so the exemption is the profile owner's explicit
risk decision about their own profile, and shipping it is not a neutral alternative either: the
plugin manager checks compatibility twice at install time, with a preflight over the explicitly named
install specs before `pnpm` runs, then a post-install pass over the profile's installed direct
dependencies plus the component manifests the changed bundle's patch rows name: never a recursive
scan of the transitive closure. A measured v1 variant of this change (the adapter declared as a
dependency and named by a patch row) was caught by that second pass: `dsh plugin add` hard-rejected
and rolled back the whole bundle install.

## 15. New and changed surfaces (the autoproject refactor)

Compact reference for the behaviour this wave introduced. Anything not stated here keeps its old
meaning.

### 15.1 Team plane: owner-only dispatch and the new verbs

`agent_teams_dispatch` pairs a READY task with its DECLARED owner. A busy, absent, fenced or failed owner
is REPORTED and the row stays pending: it is never substituted. `mode: "roster"` is the explicit escape
hatch that restores the positional fallback, and `reassign` hands named rows to another member (it claims
the row for that member on the board, journals `task-reassigned`, then delivers). `reassign`,
`mode: "roster"` and fencing are Lead-only.

`agent_teams_task {action:"context"}` answers the caller's own occupancy and seat state (never guessing a
window: `provenance` says whether it was `observed`, `no-window` or `unavailable`), and
`{action:"handoff"}` validates a seven-section handoff document and marks the member handoff-ready.
`agent_teams_control {action:"fence"|"unfence", member}` stops NEW dispatch to one member while keeping its
rows; only the Lead may call it. **Combination semantic worth knowing:** `release` CLEARS the owner, so
"release then dispatch" must go through `reassign` (or `mode:"roster"`), that is a property of the two
verbs, not a defect.

### 15.2 Cellwork and the team plane

`cellwork_open {objective, mandate?}` is the programmatic entry the autoproject escalation uses. It refuses
a caller that is not the captain, an already-active cell, and a `mandate` whose
`.mpd/autoproject/<runId>/escalation.json` is not on disk. `/cellwork` is a thin handler over the SAME
path, so the command and the tool cannot diverge. A tool has no `invocation.submit`, so the tool path
returns the directive instead of submitting it, that bound is real and stated rather than hidden.

The cell-MODE engines (requirements, split, activate, recon, budget) still live in the cellwork package.
The TEAM-level work does not: `cellwork_dispatch`, `cellwork_context`, `cellwork_subteam` and the handoff
path now read or write the TEAM record through the `mpdTeams` / `mpdTeamActions` services (owner-only
dispatch, context occupancy and depth budget included), with no cross-package import.

### 15.3 Workmate auto-binding, optimization and persona overrides

With Workmate binding enabled, Team approval first checks the fixed member's existing binding or an
explicit `workmate:` pin. A first binding can reuse a compatible, available Workmate at a match score
of at least 0.35. A miss leaves a plain seat. To add a persistent Workmate to the HOME library,
initialize it explicitly with `mpd_workmate_init`.

`mpd_workmate_optimize {dryRun?, confirm?, pairs?, mergeThreshold?}` and `/workmate-optimize` merge
workmates that are the same specialty grown apart: dry-run by default, mergeable only when both share the
same base, equal `readonly`, neither archived, both idle, and the note score ≥ 0.6 or tag Jaccard ≥ 0.5.
The merged-away source is ARCHIVED, never purged. `mpd_workmate_persona_set` writes a versioned persona
override fenced by a `baseRevision` compare-and-set; a workmate whose base persona moved ahead reports
`defaultUpdated` (with `baseDriftLines`) instead of silently going stale.

### 15.4 Global memory

`mpd_memory_write` / `read` / `status` take `scope: "workspace"` (the default, no existing call changes
meaning) or `"global"`, which reads and writes the shared store at `~/.mpd/memory` (`memory.globalDir`
overrides the root). `mpd_memory_read` is paginated (`offset`, `limit`, `next_offset`).

ONE archive hook in the memory row listens for `mpd_boulder_complete`, `cellwork_stop` and
`agent_teams_plan {action:"delete"}`, builds a DETERMINISTIC digest (no model call) and writes one
`kind:"fact"`, `scope:"global"` entry per project key; a second event with the same key OVERWRITES the
entry and journals `superseded`. Global writes go through the SHARED HOME guard: a write is REFUSED when
its root is not inside the sandbox `$HOME` of an isolated boot (`DSH_HOME` set), and `memory.globalDir` is
contained by the same rule.

### 15.5 Admission strength and the review-bot round cap

The complexity gate now reports WHO admitted the work rather than only whether it is big enough:
`explicit` (a consumed `team:` / `!team` marker, or a human turn naming the automation), `inferred` (a
human turn that matched at least one complexity signal), `ignore` (model-authored text, or a human turn
with no signal). The staging predicate is unchanged (`explicitFlag || signals ≥ 1`) so a rung only
describes the producer; `ignore` is reachable only for a caller that passes producer text.

Each automated reviewer (CodeRabbit today, any future bot) gets at most THREE review rounds on one pull
request. A fourth round needs the user's explicit decision and is recorded in the PR.

## 16. The DSH Go app (the native surface)

If you use the DSH Go app (1.0.9 or newer), the bundle now has a real surface there instead of tool text
only. Nothing here needs configuration: it lights up when the app's local-engine bridge is bound, and it
stays completely silent otherwise.

### 16.1 What you get

- **Two panels.** *MPD Workbench* opens three tabs: Overview (team counters, completion, the first
  alert, ready rows), Ask (the first parked question, its options and a free-text answer) and Library
  (the workmate list plus your latest memory entries, read-only). *Team Board* opens three more: Board
  (tap a row to open it, with a per-member bar chart, a fold-away layered dependency graph — folded
  only when the board is big — and the roster underneath), Detail
  (the selected task's owner, dependencies and verdict) and Watch (what the watchdog is running, whether
  the team is held, and the last incidents). Three tabs is a measured limit, not a style choice: a
  phone-width strip wraps a fourth one onto a second row however short its label is. The graph prints one
  monospace line per task — `L2 T4 Ship it <-T2` — so you can see what blocks what without opening rows.
  Both panels sit in the session tabs, the features list and the chat panel.
- **A composer strip.** One line above the composer: `3 ready · 1 active`, or `3 就绪 · 1 进行` when your
  app speaks Chinese, with `❓` when a question waits for you and a warning colour when a plan waits for
  approval. Tapping it opens the workbench panel.
- **Composer and message actions.** *Dispatch* runs one dispatch pass. *Board* opens the team panel.
  *Save memory* writes one memory entry from the reply you long-pressed. *Copy reply* puts that reply on
  the clipboard.
- **Tool cards.** Ask for the team board, the roster, the workmate library, memory, a verification record
  or the watchdog status and the result arrives as a designed card: a title, the numbers as tiles, and
  one table at most: instead of a wall of text. The plain-text form is still what a copy or a log shows.
- **The app's theme, both modes.** The panels use the app's own material and accent, so light and dark
  both follow the theme you picked. There is no colour, radius or gradient in the bundle's views: those
  belong to the app, and the design lint refuses one.

### 16.2 Things worth knowing

- **Local engine only.** Panels, the strip and the menu actions need the app's local engine; a relay or
  SSH host shows tool cards instead. Tool cards are the relay-safe half and always work.
- **Older apps fall back.** Below DSH Go 1.0.9 the same tree is downgraded to the v1 components: tabs
  become titled sections, tiles become a list, badges become words, so the meaning survives without the
  styling.
- **A tap needs a live conversation.** With no session attached the tap answers a short toast instead of
  queueing anything. **The panel never changes a task's state or a team's pause**: a tap carries no agent
  identity, so settling a row stays with the member that owns it (`agent_teams_task`) and pausing a team
  stays with the captain's watchdog tools. The Detail and Watchdog tabs say so instead of showing an
  action that cannot work.
- **Three seconds, then it defers.** The app runs an effect only if it arrives within three seconds of
  your tap; a slower service is acknowledged immediately and its result lands moments later.
