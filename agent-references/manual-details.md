# Repository manual details

Use the same section number here as in `AGENTS.md`. Read only the sections relevant to your task.
Follow the root manual for gate commands, triggers and standing rules. Some linked files preserve
older manuals verbatim. Use their measurements and background with the updates here.

## Language policy

`bun run verify:docs` runs `scripts/verify-docs-parity.ts` (see also its `--self-test` negative
control). It covers the root README, `packages/*/README.md`, every Markdown file under `docs/`,
and READMEs at any depth under `extensions/` and `templates/`. A `<!-- docs-parity: doc -->` marker
declares a document even among assets. Keep English-only agent material outside these bands in
`agent-references/`, which the gate skips (T-28).

- Each pair needs matching heading levels, real Chinese content and reciprocal links immediately
  below the title, `[中文](./<name>.zh-CN.md)` and `[English](./<name>.md)`. A Chinese-only file
  or a non-exempt package without a README fails.
- Resolve `./` and `../` from the linking file, `/` from the repo root. Strip fragments. Directories
  count. Ignore external URLs, local anchors and code spans. Missing targets fail except for
  verbatim provenance (EXEMPT) and packed copies without a root `AGENTS.md` (NOTE, T-75).
- Use `<!-- docs-parity: exempt <reason> -->` in an individually exempt file (T-30). The gate reports
  the reason. Process exemptions include QA/golden references, `docs/plan-*.md`, `docs/decisions.md`
  and prior reports in `docs/` named `bline-report.md`, `omo-parity-gap.md`, `review-p0-p3.md`,
  `track-a-report.md`, `ulw-deepseek-optimization.md` and `tui-edition-report.md`. The gate reports
  `docs/adder4.md` and `docs/cnt8.md` separately as anticipatory paths.

## 1. Overview & Provenance

`code-yeongyu/oh-my-openagent` at `8c57e46` (v5.0.0-beta.20) supplied roster names and stable IDs,
model-chain vocabulary and a capability baseline. Treat `docs/feature-audit.md` as an engineering
reference. The bundle owns the DSH plumbing, plugins, preset and QA. The MIT skills came from
`lazycodex` and the eleven personas from permissively licensed public prompts. See
[overview and provenance](./overview-and-provenance.md) for the licence history and naming.

Use `mpd` for packages, plugin IDs, tools (`mpd_*`), preset, environment (`MPD_DSH_*`) and state
(`.mpd`). Preserve host API names, adopted plugin IDs and tool names (including `context7` and
`grep_app`), and the upstream keys `MPD_AST_GREP_SG_PATH` and `MPD_CODEGRAPH_BIN`.

- **Team state.** `mpd-team-core-plugin` owns roster, board, DAG and `kind/attempt/round/verdict`
  in `.mpd/team/teams/<id>.json`, exposed via `mpdTeams` and `/plugins/mpd-team/state`. The adapter's
  `TeamExecutor` defaults to native `startActivation` on 0.2.1+ and used `startContinuable` below it.
  Official `dsh.team*` calls are a fallback. Only the official executor composition may fall back to
  `dsh.teamLiveTeams()` for team compact, TUI state and watchdog reads. Host installations supply
  the official packages and mount the rows from 0.2.2-rc.2. Guarded legacy rows use the host's
  experimental packages on older hosts (`docs/compatibility.md` §2.1). The old vendored body was
  retired on 2026-09-27 and removed on 2026-10-07 along with its tools and `mpd-delta` registry.
  `packages/mpd-schemastery` remains local code.
- **Routing.** See [supervision](./supervision.md) for consults, recovery and watchdog timing.
  `team:`, `!team` or a `team.sensitivity` signal (`easy` default, `normal`, `strict`) can stage an
  inert plan under `[AgentTeams] Session-start team rule`. Approval activates it and may anchor a
  goal and seed `todo_write`. `team.gate` defaults to `mechanical`. In `advisory` the captain stages
  the plan. `off` disables automatic routing. A missed signal leaves the captain responsible.
  Automatic closure gets one attempt per clean terminal team per process. A failed task requires
  repair. With no active team, `[AgentTeams] Re-team rule` can stage a shell after four completed
  consults or redirect overlapping public role/workmate calls before another child starts
  (`team.reteam.afterConsults`, `team.reteam.enabled` defaults to true).
- **Goals.** Use `mpd_goal_status`, `mpd_goal_anchor`, `mpd_goal_finish` and `goal.*` auto-anchor.
  Mutate goals via harness tools only, never `ctx.goals`. Keep the goal armed at `max-rounds`.
  `/autoproject` submits its activation directive as the invoking agent's next user turn.
- **Project instructions.** Every `mpd` session must use `dsh-agent-instructions` to try `AGENT.md`,
  then `AGENTS.md`, then `CLAUDE.md`. In a project-like directory with no instructions, top-level
  `mpd-project-init` creates a generic English `AGENT.md` once (`wx`, `.mpd/project-init.json`,
  one log line) for the next session. Skip HOME, `/`, non-projects and any case-insensitive
  `AGENT*` or `CLAUDE.md` match.

## 2. Principles

For §2 rule 7, test both the new capability and the documented fallback on the older supported host.
An install-time refusal breaks compatibility. Limit support claims to tested cases.

## 3. Repository Layout

Use the [repository map](./repository-layout.md) to locate an owner, then read the package README
for its contract. [Context discipline](./context-discipline.md) covers MOVE-FIRST, measurements,
session handoff and persona text pins. The historical target was 65,024 B. Keep the larger margin in §3 of the root manual.
The loader silently truncates at `agent-instructions.config.maxBytes` in `presets/mpd.patch.yml`.

## 4. Gates (binding)

See [verification flow](./verification-flow.md) for order, pack comparisons, evidence retention,
the captain's tool pack and Docker flags. Interpret the current gate table as follows.

- `mpd_verify_evidence {kind:"gate"}` accepts `gates`, `tests`, `typecheck`, `docs`, `manifest`,
  `comments`, `rows`, `vendor`, `dist` and `pack`. `mpd_verify_record` rejects PASS without cited
  documents and gate evidence, forged IDs and self-verification. The five tools validate records.
  The boot falsifier `node skills/dsh-qa/scripts/verify-law.ts` reports `verifyGate=absent reason=…`
  for the withdrawn hook. Its `--self-test` runs offline.
- Dist freshness rebuilds source entries deterministically. Check unmatched outputs under
  NOT COVERED. Pack closure certifies completeness and byte identity where sources stayed unchanged.
  Check freshness separately (T-91). Use `--pack-stamp <t>` to re-anchor, `--self-test` for fixtures.
- `node scripts/verify-plugin-manifest.ts --pack` forbids `cordis` by name in every dependency field
  including optional ones, and forbids script names `preinstall`, `install`, `postinstall`, `prepare`.
  All three versions must match (§11), patch files exist and row modules resolve. The `files` list
  and `npm pack --dry-run` must include all runtime paths and exclude `evidence/`.
  `node scripts/verify-comment-coverage.ts` checks declarations and named functions via the TS AST.
- DSH-Go runs MANIFEST, VIEW, COMPAT, HOST and CROSS-CHECK. Exit 0 means legal, 1 violations,
  2 cannot run and 3 NOT-PASSED (including missing checker in `MPD_DSHGO_KIT`). COMPAT checks
  §2 rule 7. The recorded `--self-test` had 46 arms. No-host-override rejects vacuous success and
  tests six arms plus a live seed. Extension validation must exit 0 on the example and 1 with
  per-item errors on a broken fixture.
- Manual paths (T-66) checks literal code-span paths rooted at an existing repo entry. Other tokens,
  including package-relative paths, get separate counts. Zero auditable subjects fails.
- Run real cases with Bun when imports reach extensionless package sources (e.g. `team-dispatch-guard`).
  Node also works for cases without source imports. The dump-config wrapper prints the
  composition-only banner and propagates the child exit (T-31). For mounts, bundle lifecycle
  exercises host rows and preset conformance tests the installed schemas with a negative control.
- `node scripts/docker-e2e.ts` checks installation and mounting on Ubuntu 24.04. Without a daemon
  or with rootful Docker it skips by default (exit 0). Use `--allow-rootful-docker` to opt in to
  rootful operation. With `--require-docker` a skip exits 3. Every mode must run the 14b
  `userSurface.*` checks. Missing them exits 3.

## 5. Git Model (dev/release/defect separation)

[Git model](./git-model.md) covers writer isolation, owner-only terminal verbs, refused official
authoring calls and Copilot review. The captain is the top-level session (depth zero, no parent).
A member's own worktree uses `agent/<team>/<member>`. In the shared checkout a delegated Git writer
requires freezing all other writers first. Read-only `status/log/diff/show/grep` remain open.
Attribute shared commits by ownership, content and reflog order. The shared author field cannot
distinguish writers.

- Use a Junior Engineer for mechanical changes, Senior Engineer or Deep Worker for independent work,
  Researcher or Explorer for evidence and Reviewer for verdicts. Reserve main-checkout Git work,
  contract changes, plans, rosters, watchdog release and final integration for the captain.
- On the board use `kind=repair`, `sourceTaskId` and `coverageOf` (user clause). Keep `sourceFindingIds`
  in `.mpd/verify/repairs/<id>.json` only. Give overlapping write scopes a dependency path or
  separate the scopes before approval. Claim and dispatch use the same readiness test.
- The top-level `mpd` investigation and delegation guards leave direct writes available.
  See `captain.investigation` and `delegation.gate`. Use `mpd_role_spawn`, `mpd_workmate_*` or
  Agent Teams for delegated work. `captain.shell` and `verify.evidenceBy` default to independent
  verification. No write loop needs
  arming. Record the verdict before reading implementation. Only recorded FAIL allows diagnostic
  reads and sends work back for repair. Neither tools nor seats observe read order. An unproven
  basis remains UNVERIFIED.

## 6. Plugin Authoring Guide

Use [plugin authoring](./plugin-authoring.md) for signatures, workspace overrides and TypeScript
rules, and [seam adapters](./seam-adapters.md) before touching a host seam, log sink or MCP stdio.
The historical adopted-plugin residuals and bypass inventory ended with the vendored body.

- Structure a plugin as `src/index.ts` (`name`, `inject`, `apply`), built `dist/index.js`, README pair
  and optional `package.json` named `@mpd-dsh/<name>`. Prefer zero runtime dependencies.
  Only the harness adapter may access `ctx.tools`, `ctx.subagents`, `ctx.skills`, `ctx.agentPresets`,
  `ctx.commands` or `ctx.llm` directly.
  Use `resolveDshAdapter(ctx)` for mounted `mpdDsh` or a private adapter in tests and
  `createLazyDshAdapter(ctx, { label })` for providers that may activate late.
- Only the TUI adapter may name `ctx.tui*` or its commands/settings services. Use
  `resolveTuiAdapter(ctx)` or `createLazyTuiAdapter(ctx, { label })`, one deferred
  `ctx.inject([id], …)` per seam and `ctx.get(id, false)` to probe. Missing seams degrade to
  `absent`. Keep the dashboard `useStdin` file-URL import of `<root>/lib/types/ui.js` in this
  adapter only. Arm it only without `tuiPanels`. With the panel seam, Ctrl+A belongs to the host
  and `alt+a` or `/mpd panel` opens the merged view. See `no-direct-tui-access`, `no-terminal-writes`
  and the WEB-plane residual. Keep default preset selection with the user (`docs/preset-default.md`,
  `node scripts/set-default-preset.ts`).
- Resolve workspace state per call. Explicit overrides win. Otherwise `dsh.workspaceRoot(exec)`
  uses session header cwd, then `DSH_WORKSPACE_ROOT`, then `process.cwd()`. For agentless reads,
  `dsh.workspaceRootsAll()` returns live session roots or `[]` without a registry. Never cache the
  root globally, change cwd or set that environment key from a row. Keep the codegraph index in
  workspace `.codegraph/` and the cross-project workmate library in `~/.mpd/workmate/`.
- Node skips type stripping under `node_modules`. The recorded JS inventory was 34 dist files,
  two browser bundles and 22 vendored skill files. Build each entry from the repo root with the
  pinned binary. T16 measured 24/30 stale outputs under Bun 1.4.2 and 30/30 fresh under pinned
  1.4.0. Follow `package.json`'s `buildToolchain` for the current pin. Rebuild all adapter consumers
  because Bun inlines imports. QA uses `devPatch()` in `skills/dsh-qa/scripts/preset-register.ts`.
  Duplicating a bundle row in an overlay causes an entry ID collision.

## 7. QA Discipline (mirrors upstream, adapted)

[QA discipline](./qa-discipline.md) covers sandbox helpers, provider `settings.yaml`, session-log
frame decoding, durable anchors (T-90), settled hashes and file-backed stdio. New cases need a
`skills/dsh-qa/SKILL.md` table row, script, `--self-test`, real run and evidence directory.

Declare generated paths in the integration task's `inScope` at creation (T-88), including
`packages/*/dist/**`, `dist/mpd-package/**`, `VENDOR_LOCK.json` and `.mpd/plans/**` as relevant.
Individual lanes must not claim `dist/**`. The official plane treats overlap as advisory. The
mpd board rejects overlapping scopes without a dependency path. Preset conformance uses installed
schemastery `Config` and checks `mpd` against `standard` on a real mount.

## 8. Installer & Profiles

See [installer and profiles](./installer-and-profiles.md) for reconciliation and package layout.
Use the release pin in the root manual. Unversioned `@mpd-dsh/mpd` follows npm `latest`.

- `dsh plugin --profile web add github:HaroldZ32/My-Power-Dsh` takes the default branch.
  For dev append `#dev`. The bare-machine proof uses
  `node scripts/docker-e2e.ts --mode oneclick --spec github:HaroldZ32/My-Power-Dsh`.
  From a checkout run `cd <repo> && dsh plugin --profile web add .`. Rebuild touched dist files
  and restart dsh for a linked checkout. `dsh plugin --profile web remove @mpd-dsh/mpd` retains
  user data under `~/.mpd/**` and workspace `.mpd/` by policy (`docs/tui.md` §2.1).
- Keep dependencies free of build scripts. pnpm 11 can raise `ERR_PNPM_IGNORED_BUILDS` and
  `dsh plugin add` has no approval channel. `dsh-better-sidebar` is an optional peer
  (`>=0.28.0 <0.29.0`) and development pin 0.28.0. The old `node-pty` postinstall disappeared
  in 0.24.1. Version 0.28.0 has no install script and its DSH peer `^0.2.1-rc.1` excludes DSH 0.3.
  It injects webServer, sessions, connection and tools and contributes primary tabs and
  `bottomOnly` twins (`<id>:bottom`). Absence disables the row and falls back to the official
  right sidebar. Use `package.json` for the current list.
- `node scripts/pack-mpd.ts` (`npm run pack`) refreshes the release artifact for
  `dsh plugin --profile web add dist/mpd-package`. Legacy dev/QA uses
  `node scripts/install-profile.ts --yes [--profile mpd|mpd-headless] [--dsh-home X]`
  (defaults to `--dry-run`) only against isolated QA homes during tests.

## 9. Vendor & Baseline

`VENDOR_LOCK.json` records historical stats and checks shipped `fileCount` with `sha256` for a
file or `treeSha` over sorted relative paths and file hashes for a directory. Since wave B2, MCP
servers use local code or declared npm dependencies with thin launchers. Refresh skills by whole
directories with provenance links. `node scripts/repin-vendor.ts` defaults to dry-run, `--check`
asserts and `--write` requires `--i-know-this-is-the-captains-step` for the repository lock.

## 10. Security & Privacy

For redacted proof and bulk artifact handling see [evidence retention](./verification-flow.md#evidence-retention-for-new-runs).
`LICENSE.md` covers the bundle (MIT, copyright 2026 HaroldZ32). See `LICENSE-NOTICES.md` for third parties.

## 11. Release Process

Run no-host-override separately from the aggregate. Cite all three Docker stamps. The credential-free
acceptance run covers an empty model catalog and uses `--no-browser`. A browser-enabled run leaves
`ui.replyRendered` as a declared bound and exits 3 under the required-arm check. Live runs without
a key exit 3 before building. See [verification flow](./verification-flow.md) and
[publishing to npm](./installer-and-profiles.md#publishing-to-npm-the-staged-lane) for staging and approval.

## 12. Troubleshooting (known)

See [troubleshooting](./troubleshooting.md) and its final quick index for harness-owned frictions
T-21, T-23, T-24, T-26, T-43, T-54, T-55, T-92 and T-93. The original §12 move was hash-verified
under `evidence/gates/agents-budget/`.

## 13. Glossary

See [glossary](./glossary.md) for the names of the eleven templates, per-agent route migration,
workmate mutations, verifier's envelope and historical 0.1.7 preset change. Use these current rules.

- `mpd_roles_list`, `mpd_role_spawn` and `mpd_role_persona` address agents by name. Reject internal
  IDs as inputs and never expose them in output, renders, web routes or GUIs. Keep the roles and
  workmate read-only deny lists identical (`roles.test.ts`). The current ten names are `write`,
  `edit`, `mpd_hashline_edit`, `bash`, `mcp__ast_grep__rewrite`, `mcp__ast_grep__scan`,
  `mcp__lsp__rename_symbol`, `mcp__lsp__rename_symbol_strict`, `mpd_role_spawn_async` and
  `mpd_role_consult`. Never add `str_replace_editor` or `apply_patch` or filter via `dsh.hasTool`.
  `restrictToolsTolerant` logs and retries once after harness validation.
- Persist `agentRoutes.<Agent>.{provider,model,reasoningEffort?,fallbacks?}` without schema
  `.default()`. Use `TEAM_MODEL_SLOT_GROUPS` only for confirmed bulk overwrites in `/mpd-model`.
  Follow the glossary's v2 migration rules, including the `.mpd/model-config-seed.json` marker.
  Never rewrite `teamModels` or re-seed a deleted block after v2. Single-call base agents without a
  route fail with `AGENT_UNCONFIGURED` before writing or spawning. Extensions keep their own chains.
  Reads display `<unconfigured>`. Match teammates by role, description head, then full name. An
  unmatched member inherits the staging route with one log line. The roster provider serves only
  the refused `spawn_teammate` path.
- A workmate keeps its capped persona, memory and note card across one-shot activations. Use
  `mpd_workmate_match` without forcing weak matches. Key by directory name, treat `meta.name` as a
  mirror and keep `baseId` private. Archive on delete. Purge only with `purge: true` and
  `confirm === name`. Refuse either mutation while the workmate is in use.
