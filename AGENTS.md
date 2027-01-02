# AGENTS.md — my-power-dsh Repository Manual

These rules bind every harness. Only instructions naming MPD tools, the `mpd` preset or DSH state
depend on that environment.

- Start changes from `dev` on `feature/<slug>` or `fix/<slug>`. One Git writer per worktree. Open a bilingual PR
  to `dev`. Request GitHub Copilot review and wait for it before merging (§5).
- Delegate by workload. Freeze acceptance criteria before work. A different agent verifies against
  the contract and docs. Commit redacted evidence from the applicable §4 gates with the change.
- Isolate `HOME`, `DSH_HOME` and workspace in QA. Never touch the real `~/.dsh` or expose secrets (§7, §10).
- Write agent instructions, code comments, QA scripts and logs in English. Update human docs in
  English and Simplified Chinese together.

## Reference Index (on-demand)

Read only the relevant section of [manual details](agent-references/manual-details.md) for each task.
It follows the same §1–§13 numbering and carries binding details. Use
[the index](agent-references/index.md) for specialist references. Current rules take precedence
over historical snapshots. Locate sections with `rg -n "^## " agent-references/manual-details.md`.
Read [context discipline](agent-references/context-discipline.md)
when starting a wave or editing this manual.

## 1. Overview & Provenance

`@mpd-dsh/mpd` is a DeepSeek Harness (DSH) plugin bundle. Its only preset, `mpd`, tries
`AGENT.md`, then `AGENTS.md`, then `CLAUDE.md`. Keep this filename. Use the `mpd` prefix
for our components.
See `agent-references/overview-and-provenance.md` for origins and §9 for asset integrity.

Choose a route before consulting, including when scope grows. For shared work, several owners
or a build/test handoff, reuse or stage a team, add members and owner-bound tasks, approve,
dispatch and confirm delivery. Report planning or activation failures and serial limits.
Use a fresh one-shot consult for each isolated question. The mpd team record is authoritative.
See `agent-references/supervision.md` for staging, re-team, async consults and watchdogs.

## 2. Principles

1. Make conventions explicit and executable for an agent starting cold.
2. Deliver functionality as Cordis plugins mounted only through the package and profile (§8).
3. Require independent QA evidence on disk (§5 rule 4).
4. Isolate every QA boot (§7).
5. Fingerprint shipped assets. Keep upstream identity as provenance.
6. Make minimal changes. Avoid speculative refactoring.
7. Preserve older hosts. Probe new capabilities, document fallbacks and test compatibility.
   Never raise the install floor to adopt an optional feature. Claim only tested support.

## 3. Repository Layout

See `agent-references/repository-layout.md` and the relevant `packages/<pkg>/README.md`.
Keep English-only agent material in `agent-references/`, outside `docs/`. Pair human Markdown
with `*.zh-CN.md` in the same commit. Directly under each title link to the other language with
`[中文](./<name>.zh-CN.md)` or `[English](./<name>.md)`. For discovery and exemptions see
the language policy in `agent-references/manual-details.md`. The two anticipatory paths
are `docs/adder4.md` and `docs/cnt8.md`.

**MOVE-FIRST.** Measure with `wc -c AGENTS.md` before and after. Move comparable or longer detail
to a reference before adding text. Keep a definition and exact pointer, §1–§13, gate commands
and triggers. Leave at least 2 KiB below the 65,536-byte injection limit in `presets/mpd.patch.yml`.
Shorter readers can truncate earlier.

## 4. Gates (binding)

Run from the root. Apply every matching row. **R** marks gates also required on every release (§11).
Use `agent-references/verification-flow.md` for order, evidence, tool access and Docker rules.
Read §4 of `agent-references/manual-details.md` for gate limits, negative controls and exit codes.

| Change or question | Command |
|---|---|
| `AGENTS.md` | `node scripts/verify-manual-paths.ts` and `bun run verify:docs` |
| Human docs, extensions or templates · R | `bun run verify:docs` |
| Source · R | `bun run verify:comments` |
| Manifest, patch, row, layout or version · R | `bun run verify:manifest` |
| Baseline or asset · R | `node scripts/verify-vendor.ts` |
| `packages/*/src` or `dist` · R | `node scripts/verify-dist-fresh.ts` |
| Pack or post-pack writer · R | `node scripts/verify-pack-closure.ts` (completeness and byte identity only, T-91) |
| Plugin · R | `.toolchain/node_modules/.bin/bun test` and `bun run typecheck` |
| Plugin or QA script · R | `bun run test:qa` |
| Runtime behaviour | `bun skills/dsh-qa/scripts/<case>.ts` |
| Bundle patch, preset, overlay or row | `bun run verify:rows` and `node skills/dsh-qa/scripts/preset-conformance.ts --self-test` |
| Patch, preset, overlay, row or tool schema (real mount) | `bun skills/dsh-qa/scripts/bundle-lifecycle.ts` and `node skills/dsh-qa/scripts/preset-conformance.ts` |
| Bundle patch or installer | `node scripts/install-profile.ts --dry-run` |
| Bundle patch row · R | `node scripts/verify-no-host-override.ts` |
| Row or preset composition only | `node scripts/dump-config.ts --profile <p>` |
| Extension API, manifest or CLI | `bun scripts/mpd-ext.ts --self-test` and `bun scripts/mpd-ext.ts validate extensions/mpd-ext-example` (broken control must exit 1) |
| dshGo manifest, static view, host half or before npm pack · R | `node scripts/verify-dshgo-standard.ts` (missing kit exits 3) |
| Every change covered by §5 rule 4 and every release | `mpd_verify_evidence {kind:"gate"}`, `mpd_verify_record` and `node skills/dsh-qa/scripts/verify-law.ts` |
| Install or mount path including `files`, `dsh.*`, patch rows and `docker/**` · R | `bun run verify:docker` **last**. Require userSurface (14b) in every mode. SKIP never passes. |

For patch/preset edits and releases run the static aggregate. Check that the prefixed
`dsh --version` matches `host-base` in `dsh-distribution.json`. Refresh the prefix if needed.
List members with `node scripts/verify-gates.ts --list`.

```sh
PATH="$PWD/.qa-tmp/dsh-022/bin:$PATH" MPD_DSHGO_KIT="$PWD/.mpd/tmp-dshgo/kit" bun run verify:gates
```

## 5. Git Model (dev/release/defect separation)

Use kebab-case branches from `dev`, one defect per fix. Cite the defect and reproduce before fixing.
Tag `backup/<branch>-<sha>` before history writes. Only the top-level captain writes Git in the
main checkout and merges member branches. Members may write Git only in their own worktrees
(`agent/<team>/<member>`). Never rebase published branches. Attribute by task, content and reflog order.

Commit atomic changes as `<type>(<scope>): <summary>` (feat/fix/docs/test/chore/release).
Push the branch and open a PR to `dev`. In both `## English` and `## 简体中文`, English first,
give changes, evidence paths, observed gate results and limits. Request GitHub Copilot review,
wait for completion and reconcile every inline finding. CodeRabbit is optional. Track rounds
per bot (three maximum without user approval). See `agent-references/git-model.md` §5.
Merge with `--no-ff` and a descriptive message only after passing gates and committing evidence.
Never commit directly to `dev` or `master`. Never push directly to `master`.
Only release merges reach `master` through §11.

**Captain’s standing rules**

1. Keep one team per wave. Archive it immediately after merge.
2. Delegate by workload even outside teams. Use Junior Engineer for mechanical edits, Senior
   Engineer or Deep Worker for bounded work, Researcher or Explorer for evidence, Reviewer for
   verdicts. Reserve contracts, plans, rosters, watchdog holds, main Git writes and integration
   for the captain. Top-level `mpd` delegates source reconnaissance and gate execution.
3. Separate requirement, work and review tasks. Declare `blocked_by` (empty for roots) or
   `independent: true`. Order overlapping writes by dependency. For repairs set `kind=repair`,
   `sourceTaskId` and `coverageOf`. Only verification records take `sourceFindingIds`.
4. Direct edits are available. Have a different agent run gates and record the verdict from
   frozen requirements and docs **before reading implementation**. Only a recorded FAIL permits
   implementation diagnosis. Return failures for repair. PASS needs docs and gate evidence.
   Verification tools validate records. Unproven read order stays UNVERIFIED.
5. Use the mpd board and dispatch to declared owners. Only explicit roster mode allows fallback.
   Claim ready tasks only. Owners complete or fail them. See `agent-references/git-model.md`.

## 6. Plugin Authoring Guide

For plugin APIs see `agent-references/plugin-authoring.md`. For host contacts see
`agent-references/seam-adapters.md`. Route harness access exclusively through `mpd-dsh-adapter` and TUI
access through `mpd-tui-adapter`. Bind and probe each seam separately. Degrade missing seams
to absent. R5 keeps diagnostics off the terminal. Never target host row IDs or choose the user's default preset.

Resolve state per call via `dsh.workspaceRoot(exec)` under the calling workspace's `.mpd/`.
Use `dsh.workspaceRootsAll()` for agentless views. Respect explicit overrides. Never cache roots,
change cwd or set `DSH_WORKSPACE_ROOT` from a row. Exceptions include workmates and `.codegraph/`.

Write only erasable TypeScript. Use explicit `.ts` relative imports, `import type` and `.cts` for
CommonJS. Never use `tsconfig` path aliases. Package src uses extensionless imports. Document the
contract or reason for each declaration including locals. Type every named function's parameters
and return. Reuse interfaces, narrow `unknown` and justify unavoidable casts. Rebuild each entry
and every affected dependent from the root.

```sh
.toolchain/node_modules/.bin/bun build packages/<pkg>/src/index.ts --target node --format esm --outfile packages/<pkg>/dist/index.js
```

## 7. QA Discipline (mirrors upstream, adapted)

Follow `agent-references/qa-discipline.md`. Use temporary `DSH_HOME`, sandbox `HOME` and an explicit
sandbox workspace for every spawn. Assert session isolation. Copy credentials once and include
`settings.yaml` when present for live cases. Never duplicate bundle rows in overlays.

Prove behaviour with a real mount, registration or tool result. Decode session logs frame by
frame and check calls plus non-error results. Model prose and config dumps cannot prove a load.
Register new cases in `skills/dsh-qa/SKILL.md`, provide `--self-test` and run the real case.
Compare settled hashes before and after verification. Direct long-lived DSH stdio to files.
Commit compact redacted `evidence/<domain>/<slug>/<timestamp>/{result.json,output.log}`.
Cite artifact paths and preserve quoted bytes (T-90). At planning time assign generated dist,
pack, lock and plan paths to integration (T-88).

## 8. Installer & Profiles

Use only `dsh.bundle.patch` (`cordis.patch.yml`, `presets/mpd.patch.yml`) through the profile loader.
Never edit DSH sources, hand-write profiles or copy rows, skills or presets into the home.
Keep dependencies build-script-free. See `agent-references/installer-and-profiles.md`.

Install with `dsh plugin --profile web add @mpd-dsh/mpd@0.22.1` once published, or
`dsh plugin --profile web add .` from a checkout. Rebuild changed dist and restart DSH.
Remove with `dsh plugin --profile web remove @mpd-dsh/mpd`. Retain user and workspace data.
Use `node scripts/pack-mpd.ts` for distribution only.

## 9. Vendor & Baseline

Change baselines deliberately on a branch with evidence. Verify local fingerprints offline.
Never chase or audit upstream. Replace whole skill directories with provenance links.
One writer handles all `skills/**` edits per wave. The captain runs
`node scripts/repin-vendor.ts --write --i-know-this-is-the-captains-step` once and commits
`VENDOR_LOCK.json` with the edits that invalidate its treeSha. Run `bun run verify:vendor`.

## 10. Security & Privacy

Copy credentials only into ephemeral QA sandboxes. Never log, echo or commit secrets.
See `LICENSE.md` (MIT) and `LICENSE-NOTICES.md` for third-party terms.

## 11. Release Process

1. From dev run `git checkout -b release/vX.Y.Z`. Limit changes to version and docs. Update
   `package.json`, `dsh-plugin.json`, `dsh-distribution.json`, changelog, README versions,
   publication statements and §8 together.
2. Run the full §4 sweep including the separate host override check, §9 pairing check and
   real `dual-track-smoke` and `mcp-call` cases.
   Run Docker last in this order and cite all three stamps.
   - `node scripts/docker-e2e.ts --mode source --require-docker --live`
   - `node scripts/docker-e2e.ts --mode oneclick --require-docker --live`
   - `node scripts/docker-acceptance.ts` without credentials
3. Merge `--no-ff` to master with `release: vX.Y.Z …` and create annotated tag `vX.Y.Z`.
4. Push master and tag, create the GitHub Release and announce.
5. Tag push stages npm publication. Only a human runs `npm stage approve <stage-id>`. See `agent-references/installer-and-profiles.md`.

## 12. Troubleshooting (known)

Check `agent-references/troubleshooting.md` for boot, gate, tool or team failures before fixing.

## 13. Glossary

See `agent-references/glossary.md` for details. Address the eleven roster templates by name.
Keep internal IDs private. Each agent has its own route. Team-model slots only group bulk edits.
A workmate keeps a durable record under `~/.mpd/workmate/`. Never force weak matches or reuse
a one-shot session. Delete by archiving unless purge is explicitly confirmed.
The verifier's envelope describes expected access. A seat records assignment and cannot
prove blindness.
