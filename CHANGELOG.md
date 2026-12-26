# Changelog

Human-readable release notes for **my-power-dsh** (`@mpd-dsh/mpd`). Newest first, one section per
released version, the changes grouped by kind (`Added`, `Changed`, `Fixed`, `Removed`). This file is
English-only and is NOT part of the bilingual docs band (AGENTS.md Language policy polices `docs/**`,
`packages/*/README.md`, `extensions/**`, `templates/**` and the root `README`).

Further reading:

- [`README.md`](./README.md) — what the bundle is, and how to install it;
- [`CONTRIBUTING.md`](./CONTRIBUTING.md) — development setup, gates and the git model;
- [`docs/index.md`](./docs/index.md) — the documentation hub;
- [Releases](https://github.com/HaroldZ32/My-Power-Dsh/releases) — the annotated tags, newest first;
- [`VENDOR_LOCK.json`](./VENDOR_LOCK.json) — the pinned upstream baseline each release is measured
  against.

## 0.22.1

### Added

- Support DSH 0.3.0-rc.2 through 0.3.0-rc.5 and DSH-TUI 0.21.1 through 0.21.4 while retaining
  earlier host pairs. Use TUI 0.21.1 or 0.21.2 with DSH 0.3.0-rc.1 and TUI 0.21.3 with
  DSH 0.3.0-rc.2 (#128, #129, #130).

### Changed

- The default pair is DSH 0.3.0-rc.5 and DSH-TUI 0.21.4. TUI 0.21.4 also declares support
  for DSH 0.3.0-rc.3 and 0.3.0-rc.4. These combinations need no version exemption (#130).
- Release checks now run `pnpm peers check` in fresh Web and TUI profiles after installing
  the npm tarball (#131).

### Fixed

- Install `typescript@5.9.3` alongside `cclsp@0.7.0` in the optional toolchain. This satisfies
  the missing peer dependency that prevented TypeScript diagnostics from starting in projects
  without their own TypeScript installation (#131).

## 0.22.0

### Added

- Support DSH 0.3.0-alpha.1 with DSH-TUI 0.21.0 and DSH 0.3.0-rc.1 for Web. DSH 0.3 requires
  Node.js `^24.22.3 || >=26.13.1`. TUI 0.21.0 does not declare compatibility with the RC.
  The previous DSH 0.2.2-rc.5 and TUI 0.20.2 pair remains supported (#126).

### Changed

- Adapt tool execution, document tools, Web authorization and TUI panel registration to the new
  hosts. Read-only agents also deny `apply_patch` where the host provides it (#126).
- Reclaim idle team worktrees after a team ends, preserve checkouts needed by unfinished tasks
  and recover interrupted cleanup (#124).

### Fixed

- Wake parked team leads on member messages and dispatch newly ready tasks to their declared
  owners. Retry when activation capacity returns and avoid duplicate assignments (#125).
- Report Docker team tool counts only after the test session has restored Team mode (#126).

## 0.21.1

### Added

- A durable team per project keeps the team roster and task board available across sessions (#122).

### Changed

- GitHub Actions and local operators use `node scripts/docker-acceptance.ts` to exercise the
  checked-out candidate without credentials. The command requires Docker and checks the user surface
  with an empty model catalog. Skipping a required assertion fails the run.
- The release targets DeepSeek Harness `0.2.2-rc.5` and DSH-TUI `0.20.2`.

### Fixed

- Team activation and dispatch recover from interruptions. Approval and task release can be retried,
  and workspace state is preserved (#119).
- The release workflow installs the exact npm tarball in isolated Web and TUI profiles and checks
  its SHA-256 before staging it. The relocatable pack also excludes private references and runtime
  state (#119).

## 0.21.0 — packaging/compat hop: DSH 0.2.2-rc.5 and DSH-TUI 0.20.2 join the admitted band, with no plugin, patch-row or adapter change

**Added — two newly supported hosts, and a band that keeps every older host.** DeepSeek Harness
`0.2.2-rc.5` and DSH-TUI `0.20.2` are now the release's target pair. The harness band keeps
`0.2.2-rc.3`, `0.2.2-rc.2`, `0.2.2-rc.1` and `0.2.1-rc.5`; **`0.2.2-rc.4` is admitted by the
`engines.dsh` range but is not separately claimed or measured by this release.** The TUI band keeps
`0.18.0`, `0.19.0`, `0.20.0` and `0.20.1` beside the new `0.20.2`. The hop is packaging/compat-only:
the whole `@deepseek-ai/*` closure travels patch-level in lockstep, every third-party pin
(`@deepseek-ai/cordis ~4.1.0`, `cordis-plugin-loader ~1.1.0`, `schemastery ~3.19.0`, `commander ^15`,
`js-yaml ^4.3.2`, `node-addon-require-builtin ^0.1.9`) is byte-identical across rc.3/rc.4/rc.5, there is
no loader/patch-dialect change, no Cordis service id added, renamed or removed, no `standard`-preset row
change, no agent-preset schema change and no team-service config or tool change. `0.20.2` exists
precisely to raise the TUI release's declared harness ceiling: every `@deepseek-ai/dsh-*` peer
`||`-chain gains `|| 0.2.2-rc.4 || 0.2.2-rc.5`, the exactly-pinned `dsh-web` / `dsh-web-deepseek-api`
move `0.2.2-rc.3` → `0.2.2-rc.5`, `engines.node` (`^22.19 || >=24`), the 19 `exports` keys, `bin`,
`imports` and `files` are unchanged, `lib/types/api.d.ts` and `lib/types/panels.d.ts` are
BYTE-IDENTICAL across `0.20.1`/`0.20.2`, `tuiPanels` is present (`TUI_PANEL_API_VERSION = 1`), and
`cordis.patch.yml` is length-identical (24,831 chars) with identical head/tail. **The two pins must move
together:** harness rc.4/rc.5 running on TUI `0.20.1` is outside that release's declared peer contract
and produces a boot drift warning, so there is no admissible partial move.

**Changed — the pin pair and the three version carriers.** `dsh-distribution.json`'s `host-base`
component moves to `@deepseek-ai/dsh-base@0.2.2-rc.5`, and its `host-tui` ref moves to
`@deepseek-harness-tui/dsh-tui@0.20.2`. Behind them, in the same change: `docker/entrypoint.sh`'s
`DSH_VERSION` default, the compose and UI-stack defaults, `docker/tui-lane.sh`'s `TUI_VERSION`, and the
QA install pin at `skills/dsh-qa/scripts/tui-mount.ts`. `compat.hosts` in both manifests and
`specs/tui-hosts.json` now carry `0.18.0`, `0.19.0`, `0.20.0`, `0.20.1` and `0.20.2` as one identical
sorted set. The bundle version `0.21.0` lands in all THREE carriers `verify:manifest` coheres —
`package.json`, `dsh-plugin.json` and `dsh-distribution.json` (`distribution.version`). `engines.dsh`
does **not** move: `>=0.2.1-rc.5 <0.3.0-0` already admitted rc.5, and narrowing it would refuse an older
host at install time. `engines.node` stays `>=24.9.0`, the admitted harness band is now `0.2.2-rc.5`,
`0.2.2-rc.3`, `0.2.2-rc.2`, `0.2.2-rc.1` and `0.2.1-rc.5`, and the bundle still declares **no** team
package.

**Changed — the two upstream breaks are RECORDED as measured no-ops, not adapted.** A new host capability
is optional (AGENTS.md §2 rule 7), so neither is adopted: (1) rc.4's `dsh-llm` adds a `CONTENT_REFUSED`
finish code for DeepSeek's `refusal` stop reason, which previously surfaced as `MALFORMED_RESPONSE` —
`CONTENT_REFUSED`, `finishCode`, `finish_code`, `finishReason` and `finish_reason` have ZERO occurrences
in the shipped tree, and the only `stopReason` the bundle carries is the SUBAGENT-SPAWN result field,
normalized as a free string with no `switch`, no enum and no throw on an unknown value; (2) rc.5 deletes
the `searchProvider` line from `dsh-base`'s `cordis.patch.yml` and picks the provider per request route
instead, adding a host-internal `WebSearchRequest.llmProvider` — `searchProvider`, `search_provider`,
`WebSearchRequest`, `llmProvider`, `ctx.web` and `web.search` have ZERO occurrences in shipped source,
and the bundle's only web row is `tool-web` with `config: {fetch: true, searchTimeoutMs: 60000}` and no
provider leaf. One consequence is recorded rather than fixed: `docker/lib/live-verdict.ts` gates
`live.<plane>.noMalformedToolJson` on a `MALFORMED_RESPONSE` turn-error prefix, which a `CONTENT_REFUSED`
turn does not match, so a **pre-rc.4 false red on DeepSeek refusals disappears** while no assertion
weakens — that arm's other conjunct (zero malformed tool blocks) is the real measurement, and
`live.<plane>.noErrorTurns` still fails a refused turn.

**Changed — the docs state the five-host band in both languages.** `docs/compatibility.md`,
`docs/tui.md` (a new §11.17 amendment; §11.16 stays readable as history), `docs/tui-admission.md`,
`docs/index.md`, `docs/user-guide.md`, `docs/development.md`, the two `docker/README` files, both root
READMEs and `AGENTS.md` §4/§8 move their pin statements in the same change, each with its 简体中文 twin.
Every dated measured record and the upstream-adaptation history stay verbatim. The `tool-office`
statement stays HOST-SPECIFIC as measured on `0.2.2-rc.3` and is explicitly not re-measured on rc.5; the
rc.5 coordinate is not claimed.

**Changed — the QA harness measures the target, not an older prefix.** The pinned QA harness prefix
`.qa-tmp/dsh-022` was refreshed to `0.2.2-rc.5` (measured 2026-11-22: `.qa-tmp/dsh-022/bin/dsh
--version` prints `0.2.2-rc.5`), so a gate sweep run through the documented
`PATH="$PWD/.qa-tmp/dsh-022/bin:$PATH"` prefix measures the TARGET rather than an older release — the
documented prefix used to be OLDER than the ambient CLI, which is exactly how a wave "verifies" rc.1 and
claims rc.5. Install lanes export `XDG_RUNTIME_DIR="$REPO/.qa-tmp/xdg"` and record the cause (a previous
wave saw pnpm's store lock fail under the sandboxed `/run/user`), never implying a version defect.

**Fixed — the stale notes that were already wrong, unrelated to this hop.** The TUI panel-visibility test
claimed the admitted host was `0.17.0`, and the TUI adapter's own comment claimed the band was
"0.18.0 + 0.19.0"; both now state the five-host `0.18.0`–`0.20.2` band. The `presets/mpd.patch.yml`
comment that said the `web` service and its search provider stay in the host composition is corrected
too — after rc.5 the provider is a per-request route decision, not a composition value. The same class of
drift is corrected in `docs/development.md`, which still said the repository pinned harness `0.2.2-rc.1`
and that the ambient harness is `0.2.1-rc.5`; the ambient CLI is `0.2.2-rc.5` (measured 2026-11-22) and a
pinned prefix older than ambient now measures the wrong harness. (The adapter
comment lives in a file `bun build` inlines into every dependent package, so its dist fan-out was
rebuilt with the pinned toolchain rather than left stale.)

**Removed — nothing.** No row, seam, tool or configuration leaf is removed; the bundle's own web row
keeps its exact config.

**Declared bounds.** (1) `0.2.2-rc.4` is inside the `engines.dsh` range and was NOT separately mounted:
the rc.3 → rc.5 hop was audited as one packaging change, rc.4 is the intermediate release its two
API-visible changes belong to, and no rc.4 claim is made. (2) ONE host delta stays UNVERIFIED:
`lib/types/dsh-adapter/index.d.ts` grew exactly +277 bytes with identical head and tail; it is additive
at most and nothing in this release depends on it. (3) No live TTY capture of `0.20.2` is claimed by this
release — static admission plus the host's own negotiation is not a live TTY mount, and a lane that did
not run is never a pass. (4) `0.2.3-alpha.1` is out of scope: it carries the real migration hazard
(`fileAddressFor` relative addresses), and this release does not pre-adapt to it.

## 0.20.0 — packaging-only hop: DSH 0.2.2-rc.3 and DSH-TUI 0.20.1 join the admitted band, with no plugin, patch-row or adapter change

**Added — two newly supported hosts, on the same admission terms as the hosts already there.** DeepSeek
Harness `0.2.2-rc.3` and DSH-TUI `0.20.1` are now the release's target pair. The harness hop is
packaging-only: `dsh-base/cordis.patch.yml:366-372` still declares `agent-team`
(`@deepseek-ai/dsh-agent-team`, `config.maxTasks: 256`) and `tool-agent-team`,
`dsh-web-app/cordis.patch.yml:412-413` still declares `ui-agent-team`, none of the three disabled;
`ctx.agentTeams` is still the six-member task-board service and `tool-agent-team` still contributes the
four `team_task_*` tools; the `standard` preset is row-for-row identical to rc.2; no probed seam
changed; and the only new host package is `@deepseek-ai/dsh-deepseek-chat-import` (no tools, no team
plane). The TUI hop is coordinate-only: every `@deepseek-ai/dsh-*` peer range appends harness
`0.2.2-rc.3` with the FLOOR unchanged, `cordis.patch.yml` is delta-free (28 rows at identical lines),
all fifteen `tui*` seams the bundle uses sit at identical file:line, `lib/types/ui.js` and its
`useStdin` export are unchanged, and the only content change is the launcher feed version
`0.20.0` → `0.20.1`.

**Changed — the pin pair and the admitted band.** `dsh-distribution.json`'s `host-base` component moves
to `@deepseek-ai/dsh-base@0.2.2-rc.3` (with `docker/entrypoint.sh`'s `DSH_VERSION` default and the
Docker/QA defaults behind it), and its `host-tui` ref moves to
`@deepseek-harness-tui/dsh-tui@0.20.1`. `compat.hosts` in both manifests and `specs/tui-hosts.json`
now carry `0.18.0`, `0.19.0`, `0.20.0` and `0.20.1` as one identical sorted set. `engines.dsh` stays
`>=0.2.1-rc.5 <0.3.0-0` — unchanged because it already admitted rc.3 — and `engines.node` stays
`>=24.9.0`. The admitted harness band is now `0.2.2-rc.3`, `0.2.2-rc.2`, `0.2.2-rc.1` and
`0.2.1-rc.5`; the bundle still declares **no** team package.

**Changed — the docs state the four-host band in both languages, and keep `tool-office` host-specific.**
`docs/compatibility.md`, `docs/tui.md` (a new §11.16 amendment), `docs/tui-admission.md`,
`docs/index.md`, `docs/user-guide.md`, the two `docker/README` files, both root READMEs and `AGENTS.md`
§8 move their pin statements in the same change, each with its 简体中文 twin. The `tool-office`
statement is kept HOST-SPECIFIC: the guarded row is ACTIVE on `0.2.2-rc.3` (the host still mounts it as
a `standard` row and resolves `@deepseek-ai/dsh-tool-office@0.2.2-rc.3`), and it remains a GUARDED NOTE
on `0.2.2-rc.1` and `0.2.1-rc.5`. The two statements are not conflated anywhere.

**Fixed — the subagent activation spec is now sent in a shape both host generations accept.**
`0.2.2-rc.1` reads the nested `request` mirror and `0.2.2-rc.2`+ reads the flat fields, so raising a team
member, `mpd_role_spawn` / `_async`, `mpd_workmate_spawn` and the cellwork reseed work again on
`0.2.2-rc.2` / `0.2.2-rc.3` — found by the release gate's live Docker arm, which had never been green on
those pins because every prior Docker run was credential-free.

**Removed — nothing.**

**Declared bounds.** (1) `tuiMentions`, the ONE new host service in `0.20.1`
(`lib/types/dsh-adapter/mention-providers.d.ts:75`), is NOT adopted — a new host capability is
OPTIONAL, so the bundle's seam set stays at the fifteen it binds plus the phantom and no mention
support is claimed. (2) rc.3's plugin sources were not on disk when the hop was measured; the
packaging lane packed `@deepseek-ai/dsh-agent-team@0.2.2-rc.3` and
`@deepseek-ai/dsh-tool-agent-team@0.2.2-rc.3` from the registry and compared their `src/` trees with
the rc.2 copies — IDENTICAL (ten files in the service package, one in the tool package, an empty
`diff -rq`), the same six task-board members and the four `team_task_*` tools, so no adapter
absorption is needed. The wave's own `verify:gates` did negotiate `0.20.1` (`tui-admission` exit 0 —
49 arms passed, 1 allowed deviation, 5 bounds, both manifests `compatible`, the host discovered as
`dsh-tui 0.20.1`), but that arm is static admission plus
the host's own negotiation only, so a live TTY capture of `0.20.1` is NOT claimed: a lane that did not
run is never a pass.

## 0.19.0 — three-plane adaptation: DSH 0.2.2-rc.2, DSH-TUI 0.20.0, a host-owned team plane and a conservative generation guard

**Changed — the team mount moved to the host on the new generation, and its guard became a
composition.** `0.2.2-rc.2` renamed the three Agent Teams packages, made their plugins THROW at
activation on the config keys the rc.1 rows ship, and changed who owns the plane: its `dsh-base`
declares `agent-team` (`@deepseek-ai/dsh-agent-team`, config `{maxTasks: 256}`) and `tool-agent-team`,
and its `dsh-web-app` declares `ui-agent-team`. A bundle row beside them is a DUPLICATE registration —
measured: `service "agentTeams" has been registered at <TeamService>` and `prompt section "team:policy"
is already registered`, two entries failing to activate. The three `-rc2` rows were therefore deleted,
and the bundle ships the three legacy rows only (`mpd-agent-team`, `mpd-tool-agent-team`,
`mpd-ui-agent-team`, shipped configs unchanged), enabled on `0.2.2-rc.1` where the host declares none.
Their package is not declared either: it resolves from the host installation's own nested copy. The
guard is `(<the shipped dsh-tui clause, byte-identical to HEAD>) || (<generation + resolvability
clause>)`: the generation half reads the nearest `@deepseek-ai/dsh/package.json` above
`process.argv[1]` (realpath), consults `baseUrl` only when that is unreadable, then asks whether the
package resolves from the profile's `node_modules` or from this dsh installation. Unreadable or
ambiguous disables the rows and writes one line to `<root>/.mpd/logs/mpd-patch-guards.log`, honouring
`MPD_DSH_TEAM_ROWS=old|new|off`; a throw is the conservative disable, and a host that stops shipping
the package yields a disabled row PLUS a log line rather than a silently dropped plane.
`scripts/install-profile.ts` mirrors the same three rows and pins the shipped TUI clause by sha256.

**Added — `teamExecutorOfficial`.** The adapter now decides the official executor by EXECUTABILITY
(`spawnTeammate`, `sendMessage`, `interrupt`, `waitForChange` all functions) instead of presence, and
falls through to the native executor with one log line when the mounted official service cannot execute.
`capabilities()` reports `teamExecutorOfficial` beside `teamExecutorNative`; `TEAM_TASK_METHODS` and the
task-board paths are unchanged.

**Changed — the pin pair moved on all three planes.** `@deepseek-ai/dsh` `0.2.2-rc.1 → 0.2.2-rc.2`, and
this release declares **no** team package: on `0.2.2-rc.2` the host's own `dsh-base`/`dsh-web-app` layers
own the team plane, and on `0.2.2-rc.1` the legacy package resolves from the host installation itself. `@deepseek-harness-tui/dsh-tui`
`0.19.0 → 0.20.0`, which is additive over 0.19.0 (same 52 rows, same fifteen `tui*` services, identical
`lib/types/ui.js` with `useStdin` still exported). `compat.hosts` in both manifests and
`specs/tui-hosts.json` now carry `0.18.0`, `0.19.0` and `0.20.0` as one identical sorted set, and
`dsh-distribution.json`'s `host-tui` ref moves to `0.20.0`. **`engines.dsh` stays
`>=0.2.1-rc.5 <0.3.0-0`** (0.2.2-rc.1 and 0.2.1-rc.5 keep working) and `engines.node` stays
`>=24.9.0`. CI and every Docker lane pin rc.2; the rc.1 regression arm is preserved as a separate
pinned install under `.qa-tmp/`.

**Fixed — `0.2.2-rc.2` boot failures are structurally impossible on the legacy rows.** The renamed
plugins reject `maxMembers` / `maxMessageBytes` / `disposalTimeoutMs` and `interrupt` / `freshProvider` /
`forkProvider`; the generation guard keeps those keys on the disabled generation, so neither set is ever
activated on the host that cannot accept it. Four stale `engines.dsh` claims (`README.md`,
`README.zh-CN.md`, and the two `docs/tui.md` §11.13 rows) now state the shipped
`>=0.2.1-rc.5 <0.3.0-0`, and the `mpd-better-sidebar-host` pin statements name `0.2.2-rc.2`.

**Removed — nothing from this bundle.** The rc.2 generation drops the roster/mailbox/spawn half of
upstream's `ctx.agentTeams`; the mpd team keeps running on the NATIVE executor and needs nothing from
those rows, so no bundle capability is withdrawn.

**Declared bounds.** The wave's own gate run DID negotiate a 0.20.0 host (`tui-admission` exit 0:
49 arms passed, 1 allowed deviation, 5 bounds, both manifests `compatible`), but that arm is static
admission plus the host's own negotiation only — no live TTY capture of 0.20.0 is claimed here. The
generation guard is behavioural: its decisions are logged, and which generation a future host reports is
never provable by a static gate. The "installation rejected on both hosts" shape seen in earlier staging
was QA-ANCHOR contamination (a sandbox inside the checkout resolving both generations through
`createRequire`), not a bundle defect; with a clean anchor both hosts install exit 0.

## 0.18.1 — consults become DAG nodes, and the compaction reseed gets its root cause

**Added — a cell seat can dispatch consults.** `cellwork_delegate` lets a planner, a subcaptain or a
recorded member start 1..16 BACKGROUND consults in ONE call and return their `consultId`s at once;
`cellwork_consult` lists, waits for, collects or cancels the consults that seat started. The call is
ALL-OR-NOTHING (an unknown role, an empty field or more than 16 tasks refuses it and starts nothing), the
roles are ANY roster role including the writers, and work over the shared cap QUEUES rather than being
refused. The cell captain is refused by both verbs, and the `mpdConsults` service rides the roles row's
existing ONE supervisor, so a cell's consult has the same lifecycle and the same silence deadman as a
captain's.

**Changed — a consult is a DAG node on BOTH surfaces.** `GraphModel.consults` is a SIBLING collection,
persisted on the team record: a consult appears in the graph and on both renders, and never inside
`nodes` / `ranks` / `edges`, because it is not a scheduling unit. The key is OMITTED when a record has no
consults, so a record drawn before this release reads exactly as it did — the absence is the backward
guarantee.

**Fixed — the compaction reseed passed a string where the host requires `ContentBlock[]`.** This is the
root cause of the cell death that motivated the wave. `SubagentStartRequest.prompt` is `ContentBlock[]`
and the host appends its return guidance with `[...prompt, block]`, so a STRING prompt is spread into one
single-character block per character; the serializer then rejects the first bare string block
(`UNSUPPORTED_CONTENT`), the child dies before its first turn, and because the malformed message is
permanent history every later delivery re-fails identically. The reseed now hands the host a real
`ContentBlock[]`. Measured on the four reseeds of the VEdit incident.

**Fixed — the post-handoff barrier reopens the TEAM seat it used to leave closed.** The captain's
`unfence` and the barrier share ONE implementation, and that implementation now clears the plane half as
well: the answer reports it honestly as `unfenced`, `absent` (this composition exposes no seam, so no
reopen is claimed) or `refused`, and never reports a reopen it did not get.

**Fixed — a dead reseed is no longer recorded as success**, so a child that never came up surfaces as a
failure instead of a green row whose seat nothing can drive.

**Fixed — the forced unfence lever is bounded and fail-closed.** `unfence: [{member, force: true}]` is the
last resort for a seat the barrier can no longer run for, and it reopens a barrier-owned checkpoint ONLY
when the recorded session is not a live agent AND a written bound is reached — `barrierFailures` at
`compactionRetries`, or a `checkpointSince` older than `checkpointPendingMaxMs` (15 minutes), or the
dead-reseed shape. A bare `force` is never a licence: a live seat, a fresh window, zero failures and a
missing timestamp all write NOTHING.

**Fixed — `repin-vendor` derives single-file and count-only assets.** The re-pin script emitted a false
green for an asset recorded as a single file or as a count only. It now derives both shapes — `sha256`
over a single file's raw bytes, and a `fileCount` for a count-only entry — so count-only drift reddens
`--check` instead of printing a policy green.

**Declared bounds.** This is a version and documentation commit: no code, `dist` or behaviour change is
in it. No live-model end-to-end run of a whole cell is claimed for the two capabilities; the wave's
evidence is the barrier's own arms (including the `ContentBlock[]` reseed shape) and the gate suite.

## 0.18.0 — three-plane upstream adaptation: DSH 0.2.2-rc.1, DSH-TUI 0.19.0, a DSH-Go hard gate and a written backward-compatibility rule

**Changed — the bundle now targets the newest published upstream on three planes.** `@deepseek-ai/dsh`
`0.2.1-rc.5 → 0.2.2-rc.1` (cordis `~4.1.0`, loader/include `~1.1.0`, timer `~1.2.0`, schemastery
`~3.19.0`, cosmokit `~1.9.0`; `engines.node >= 24.9.0`), `@deepseek-harness-tui/dsh-tui`
`0.18.0 → 0.19.0`, and the DSH-Go native-plugin standard at `ccch1mneyyy/dsh-Go@d5ad25c5`. `engines.dsh`
spans `>=0.2.1-rc.2 <0.3.0-0`, and `compat.hosts` lists BOTH TUI hosts, so the older hosts stay
installable.

**Added — the DSH-Go conformance gate is a STANDING gate.** `scripts/verify-dshgo-standard.ts` encodes the
published standard from pinned spec data (`specs/dsh-go/`): the seven slots and their caps, the per-locale
text limits, the view budgets, the `ctx.inject(['dshGo'], …)` binding, the static-view compatibility rule
and the official cross-check. Five lanes — MANIFEST / VIEW / COMPAT / HOST / CROSS-CHECK — with exit 0
legal, 1 violations, 2 cannot-run and 3 NOT-PASSED; `--self-test` is 44 arms. It is the ELEVENTH member of
`bun run verify:gates`, and `publish.yml` runs it before `npm pack` / `npm stage publish`. Without
`MPD_DSHGO_KIT` the cross-check lane reports NOT-PASSED (exit 3), never a green. The shipped manifest and
both static views were already conformant — the work was PROVING it: 0 errors and 0 notes on MANIFEST,
VIEW, COMPAT and HOST.

**Fixed — the adapter now speaks the batch tool API.** Harness `0.2.2` changed `ToolsService.execute` from a
single `ToolExecutionInput` to `ToolBatchInput { calls: [{ type: 'tool-call', id, name, arguments }] }`
returning `ToolBatchResult`. The release notes do not list it and our inventory missed it; a mount caught it
(`ADAPTER_TOOL_CALL=fail:Tool batch execution failed`) and the adapter was repaired to send the batch shape.

**Fixed — `locale/*.json` now uses the host's `meta` wrapper.** The plugin manager reads
`{"meta": {title, description}}`; ours were flat `{title, description}`. Both files now carry the wrapper and
`meta.detail`, which points the plugin's rich-text detail page at `docs/plugin-details.md` /
`docs/plugin-details.zh-CN.md`. The top-level `package.json` `icon` contract was already satisfied
(`"icon": "./icon.svg"`, shipped through `files` and exported) and did not change at `0.2.2-rc.1`.

**Removed — the `tool-subagent-list-agents` preset row.** `0.2.2-rc.1` removed the `./list-agents` subpath
export from `@deepseek-ai/dsh-tool-subagent-control`; the root plugin now registers `list_agents` itself and
the shipped `standard` preset dropped the row. A row whose module path no longer resolves cannot be kept, so
the row was deleted; `tool-plugin-manager`'s guard was mirrored from the shipped preset.

**Declared bounds / capability changes.** On `0.2.1-rc.5` the bundle still INSTALLS, MOUNTS and RUNS
(`bundle-lifecycle` exit 0, every boot check true, no residue), but `list_agents` is not mounted: one
capability is gone on the older host because upstream removed the seam it needed on the newer one. That is
the declared capability delta of this release — not "no impact". Also declared: `agentOptions` on the spawn
request still selects the model on `0.2.2` (proven by the child session's own request header); `engines.dsh`
is a published claim and not an admission input; there is no Flutter host in this repository, so the DSH-Go
half is proven against the standard, the pinned spec data and service doubles — not on a device; the official
DSH-Go checker is not vendored, so without a checkout its lane is NOT-PASSED; and a skipped Docker lane is
never a pass.

**Documentation.** New bilingual pages: [`docs/dsh-go-standard.md`](./docs/dsh-go-standard.md) (the
standard, its gate and its bounds), [`docs/compatibility.md`](./docs/compatibility.md) (the three-plane
matrix and the display-metadata contract) and [`docs/plugin-details.md`](./docs/plugin-details.md) (the
plugin-manager detail page). `AGENTS.md` gains two binding rules: backward compatibility is a hard
requirement of any upstream adaptation, and the DSH-Go conformance gate is a standing gate.

## 0.17.5 — the panel-hygiene wave: burn-after-use rows, the scroll engine, a watchdog scene, and the dsh-TUI admission gate

**Added — the dsh-TUI admission rules are a HARD GATE.** `scripts/verify-tui-admission.ts` is the tenth
member of `bun run verify:gates`. It fails every mechanically checkable item (manifest `$schema` and
version, identity parity, the facet entry resolving, contract fallbacks, unused permissions, credential
and stdout scans, the R5 roots re-checked), and it runs the INSTALLED host's own chain —
`parseManifest` → `loadSpecData` → `createContractIndex` → `validatePlugin` → `projectManifest` →
`negotiate` — against BOTH manifests, which must answer `compatible`. **A missing host is exit 3, never a
green skip**: the gate prints every discovery candidate and the remedy and refuses to call itself passed.
`--self-test` is host-free and carries a spawned negative control whose broken fixture must exit non-zero
with its rules red. CI provides the host by installing it into a private prefix on `$RUNNER_TEMP`, with
the version READ from `dsh-distribution.json`'s own coordinate.

**Added — the watchdog page has a full-screen twin.** `mpd-tui-watchdog` renders the SAME body the panel
renders (one `watchdogBodyRows` builder, one ack path), with vertical scrolling, `esc`/`q`, `a` to
acknowledge and `r` to refresh. The page's own `⤢` opens it, `/mpd watchdog` opens it, and the command
line now names the scene instead of reporting a panel absence — `PanelRoute` carries an optional
`sceneOpened` for that.

**Added — a second click on a DAG node opens the agent page.** The host has no double-click event at all,
so the gesture is synthesized: a second click on the SAME node within 350 ms undoes the focus toggle and
opens MPD's subagent page for that node's `agentId`. No host-internal contact was added; the host's own
Agent View is not reachable from a plugin and the documentation says so.

**Changed — subagent rows burn after use.** The row list is the host's append-only child catalog, so the
filter is a draw-time PROJECTION, never a deletion: a terminal row stops being drawn 60 s after its end
instant, and a row naming a member of an ENDED team of this session stops at once. Live rows are never
hidden. One new `subagent-rows.ts` is the single row builder both the sidebar and the full-screen scene
consume.

**Changed — rows are compact.** The `mode` field is gone from the render and times are relative
(`<1s`/`Ns`/`Nm`/`Nh`/`Nd`), so a row fits a narrow sidebar.

**Changed — the DAG node click TOGGLES focus.** Clicking an already-focused node unfocuses it; blank
clicks and `Esc` still clear.

**Changed — the team scene scrolls visibly and animates while running.** A visible vertical rail is drawn
in the gutter, the body below the pinned head is windowed (the merged board scene, which had no scroll at
all, gained the same), and running markers animate on the scene's own clock with the frame loop paused
while idle.

**Fixed — the watchdog page's scrollbar broke the page.** Two measured defects: the interior was laid out
one cell wider than the frame because the rail's cell was never subtracted (the host then wrapped the row
band — the "content jumps left" report), and the window budget forgot the frame's two border rows, so a
full window drew one line too many and the host clipped the footer together with its position token.

**Fixed — the workmate page rendered an EMPTY body once scrolled.** It sliced its own window and handed a
one-element array to a helper that sliced again, so any non-zero offset produced nothing while the footer
still printed a position. It also laid out one cell too wide and never swallowed its wheel event.

**Fixed — a scrollbar drag jumped instead of moving.** The rail mapped the pointer's ABSOLUTE position, so
grabbing the thumb anywhere but its centre teleported the view. It now commits the pointer's DELTA,
anchored at the press origin derived from the drag event's `startRow`/`row` pair, because the host fires
`dragstart` on the FIRST motion.

**Fixed — three defects the automated review found in the wave itself.** An ended team's age was measured
from an animation clock that only advances while a task runs, so it froze between polls; a single
non-finite incident timestamp made every acknowledgement a no-op; and a panel test's settled fixture could
burn through the grace window before it rendered on a slow machine.

## 0.17.4 — the supervision wave: re-team after an ended team, parallel one-shot consults, and a 15-minute force supervisor

**Fixed — a session can build the next team again.** `readLeadingTeam` treated a team record as
"leading" from `leadSessionId` plus a non-empty member list and never read `endedAt` or the board's
terminality, while settlement never re-armed and no mid-session volume trigger existed. "Leading" is now
ended-aware: an explicit end, or a CLEAN-TERMINAL board (at least one task, every task
completed/cancelled, none failed) which the gate ends itself through `agent_teams_control end`. A
`failed` task blocks BOTH the auto-end and any re-team and asks for a `kind=repair` row, so a wave whose
verification failed is never closed silently. With no live team and `team.reteam.afterConsults` (default
4) completed consults by this agent, the gate stages one empty plan shell under
`[AgentTeams] Re-team rule`, once per record in `.mpd/session-gate/<sessionId>.json`.

**Added — one-shot consults run in parallel, and every consult has a 15-minute deadman.** The adapter
gains `spawnAgentAsync` (it returns a handle without awaiting the report and disposes the activation on
settle), while `spawnAgent` stays the blocking projection with an unchanged `{output, structured,
stopReason}` shape. `mpd_role_spawn_async` and `mpd_role_consult` (list / wait ≤ 60 s / collect / cancel)
let several consults overlap, with `MPD_DSH_CONSULT_MAX` (default 8) queueing over the cap. Every consult
— blocking or async — carries a 15-minute deadman: an OPEN `bash` call exempts it with no age bound and
is recorded as a `consult-long-bash` line; otherwise the supervisor writes
`.mpd/handoff/consult-<id>-<UTC>.md`, interrupts the child and answers `status:"interrupted"`. The
roster supervisor is the ONE deadline owner for a roster consult: autoproject's `slotBoundMs` defers to
it instead of racing it, and an interrupted consult becomes a `SlotKill` row rather than a silent null.

**Added — the team watchdog can force a wedged member.** A task owner now resolves by NAME **and**
`executorRef`/session id — the mismatch that degraded the engine to `PREDICATE FALLBACK (§4)`
report-only — the projection carries `startedAt`, and a `wedged` decision fires at `forceAfterMs`
(default 900 000, live-read, 0 disables). The force action runs through `mpdTeamActions` with the lead's
authority and only after the caller is proven to BE the lead: write the handoff, interrupt that member
only, requeue the task with the attempt bumped, split it (one unowned row per declared write scope, a
`[split]` continuation otherwise), message the captain and journal `wedged-force`. An in-flight `bash`
call is the only exemption and is recorded; the captain is never a target, and a cell seat is a target
through its team member identity while team-core never writes the cell record.

**Docs and QA.** Eight package README pairs, `docs/design` and `docs/cellwork` (both languages),
`agent-references/supervision.md` (new, registered in the on-demand index) and the manual's §1/§13
wording; the read-only deny list is now TEN names and the leaf list FOUR, with
`skills/dsh-qa/scripts/readonly-deny.ts` pinning the shipped shape and the skills corpus re-pinned once
in the same commit.

## 0.17.3 — the `ulw-*` skills become `autoproject-*`, cellwork adopts live members, and the compaction barrier holds on dsh-tui 0.18.0

**Changed — the `ulw-*` skills are gone.** `skills/ulw-plan`, `skills/ulw-execute` and `skills/ulw-research`
ship as `autoproject-plan`, `autoproject-execute` and `autoproject-research`, directory and frontmatter
`name` both, with every cross-reference inside the corpus, the runtime surfaces those skills own, the stale
`mpd-ulw` spellings and the `LICENSE-NOTICES.md` entry moved with them, and the skills corpus re-pinned
once. The three workflows do what they did before; what changed is the name they answer to, so an
invocation, a note or a habit that still spells `ulw-*` reaches nothing.

**Fixed — a member the live team record knows is a member of its cell, and a give-up fence can be lifted.**
Adoption reached the cell record only along the path a member had already walked, so a teammate known to
the LIVE team record but never mirrored could fall out of seat resolution and become unreachable; the
seat-resolution path now mirrors it, and the guard's own lookup stays read-only. `cellwork_dispatch` gains
`unfence: [names]`, which clears a GIVE-UP fence on the CELL row and reopens the TEAM seat through the
plane seam, while a bare team checkpoint stays barrier-owned — a checkpoint is the compaction barrier's to
release, never a dispatch's. `cellwork_supervise` separates give-up from barrier-owned seats, so the list
it prints is the list you can act on, and member resolution is exact-first: a CJK name can no longer
resolve to a different member.

**Fixed — the compaction fence holds in the dsh-tui 0.18.0 composition.** Three real cellwork runs were
still fenced after 0.17.2 shipped its barrier fix, with `no-engine; the reseed failed: … exact live parent
agent`, because the barrier asked a door that answers nothing in this composition and forwarded a parent it
had never proved. dsh-tui 0.18.0 disables the host's root compaction row and this bundle mounts compaction
inside a preset realm, so the engine is resolved through `ctx.agentPresets.serviceFor(agent, "compaction")`
with `agent.ctx.get("compaction")` as the second door, and the reseed parent is proven by a new
`liveAgentExact` identity seam whose pre-spawn assertion answers the distinct `reseed-parent-unavailable`
instead of letting the host throw UNAUTHORIZED. A member that reaches its context checkpoint compacts in
place again instead of leaving the team.

## 0.17.2 — the follow-up wave and the team-end verb

**0.17.1's npm stage was never approved, and this release supersedes it.** Nothing was ever public under
0.17.1 and `latest` never moved, so 0.17.2 carries that release's code plus the follow-up wave below; the
0.17.1 section stays as the record of what that tag contained.

**Fixed — the `tui-admission` grant arms are two-sided again (H1).** Both the static arms and the live
lane demanded states only a DECLARING manifest can produce, while the shipped manifest declares
`"permissions": []` by decision — so `--static-only` was red by construction and the live lane failed on
`arm3`/`arm5`. The static arms now negotiate a `structuredClone(manifest)` carrying ONE
`session.input.intercept` row and assert none → `waiting_authorization`, granted → `compatible`,
wrong-scope → `waiting_authorization`, while the shipped manifest stays permission-less; N1's tautological
scope check became a real write→read-back round trip, and N2's writer control checks the ROW, not just
that it is an array. The LIVE lane is re-specified to the same contract: the shipped posture asserts
`compatible` with NO grants file and NO grants hint, the admission-loader line is read from the SHIPPED
boot, the attribution clause is gated by `attributionArmsApplicable(rows)` and recorded as the string
`"inapplicable"` — never a folded `true` — when nothing is declared, and the real three-way grant
discriminator runs on the CLONE. It drives THREE boots, one per grants-file state. The
registration/attribution gap measured 2026-10-14 stays UNMEASURED by this lane and is stated as a bound,
not claimed.

**Fixed — `dual-track-smoke`'s deepseek track boots.** The overlay id-targeted `agent-default-model` with
`provider: deepseek`, but `@deepseek-ai/dsh-base` mounts the `llm-pi-ai` row with no config, so it composed
dormant, never called `registerAdapter`, and the boot died `NO_ADAPTER: no adapter registered for provider
"deepseek"` (exit 1) before any credential was consulted — a QA-CASE bug, not a product defect. The case
now stages the ruling's `llm-pi-ai` block (the provider's apiKey env plus the `deepseek-v4-flash` model)
into the sandbox `settings.yaml`, APPENDED after the copied one so no other provider is replaced, and reads
its verdict from the HARNESS session log (`tool/call` paired with a non-error `tool/result`) instead of a
stdout regex — which is what makes the pass real: the printed workspace is the sandbox. Both tracks PASS.

**Added — `agent_teams_control {action:"end"}`: the team-close verb.** Before it, NO supported call could
end a LIVE team: `agent_teams_plan {action:"delete"}` archives a STAGED plan and ends nothing once a team
exists, `halt` is a pause, `mpd_team_compact_run` is audit-only, and `reapReapedTeams` skips live teams by
design — the only close was a hand edit of `phase`/`endedAt`. `end` (Lead only) stamps `phase: "ended"`,
`endedAt` and `archivedReason` on the mpd record THROUGH THE STORE (`endTeamRecord`, which calls
`writeTeam`), so the team stops resolving for every seat — dispatch, claim and mailbox writes can no longer
reach it — while the record itself stays on disk as history. A repeated `end` is a reported no-op
(`changed: false`) that keeps the first ending's instant and reason.

**Fixed — identity plane: a RESUMED member is a member (A1/HIGH).** `team-store.ts#memberIdentityOf` is
the ONE narrowing every Lead check uses: the session's own id (a member's `name`/`executorRef`), then a
recorded ANCESTOR (a resumed session whose parent is the member's old session), then the persona TITLE —
matched against the seat's ROLE first and then its STORED name, with the LONGEST match winning, so a
`Plan Reviewer` title names the Plan Reviewer instead of colliding with `Reviewer`. A genuine equal-length
tie names a member but picks no seat, so it can borrow no Lead ancestry and cannot act as one seat.

**Fixed — the two CodeRabbit round-1 findings.** `endTeam` persists the terminal record before appending
its `team-ended` journal row, and the append was unguarded: a disk failure escaped to the outer catch,
reported the ending as a FAILURE although the record was already `ended`, and a retry then answered
`changed:false` so the missing row could never be written. The append is now contained (its failure goes
to the row's diagnostic sink) and the ending is reported as what it is. The captain identity is also
checked BEFORE the title arm, so a recorded Lead persona that happens to contain a roster role can never be
addressed by a member id; a FORKED Lead's new session id is recorded only when the churn heal runs, and the
heal SKIPS any session the identity plane names as a member — so a fork whose title names a seat is NEVER
healed on that record and stays identified as that seat, fail-closed (the stated bound).

**Tests — seven reviewer Nits pinned by arms, none weakened.** Lane A's arms now discriminate what the old
ones could not: the LIVE handle's engine WINS over a registry that answers a DIFFERENT engine, the first
attempt is driven BEFORE any delay is scheduled (an ORDER probe that sees any positive timer, replacing the
`< 500 ms` duration bound), the `cellwork_split` DESCRIPTION states its warnings rule (black-box, from the
captured definition), and the promoted path asserts `interrupts.length === 0`. Lane B pins the resolver's
inclusive 0..1000 ceiling (`1000` honoured, `1001` → the shipped default `8`). Each new or extended arm
reddens under its own defect; the historical red-first log is NOT rewritten and its duplicated hash is
recorded instead of healed.

**Changed — `verify-pack-closure` byte-checks the root files the pack really copies.** The `ROOT_FILES`
anchor in `scripts/pack-mpd.ts` now lists `AGENTS.md`, `PLAN.md`, `VENDOR_LOCK.json`, `cordis.patch.yml`,
`dsh-distribution.json`, `dsh-plugin.json` and `icon.svg`, so the closure gate compares their bytes instead
of only noting them. No other packaging behaviour changed.

## 0.17.1 — DSH Go native parity and the cellwork checkpoint fence

**Fixed — the checkpoint fence (the interruption).** A member that reached its context checkpoint was
fenced with `no-engine; the reseed failed: subagent creation requires the exact live parent agent`.
The `agent/turn-stopping` listener detached the barrier with `void`, the compaction engine was resolved
by session id only after the member's Agent had left the live registry, and the reseed then asked the
host to create a child under that dead member — which the host refuses (`agents.get(parent.id) ===
parent`). The barrier now returns a promise the host's serial dispatch awaits, resolves the engine from
the LIVE member handle (`compactionEngineForLiveAgent`, reading the handle's own `compaction` service)
before any sleep, and compacts IN PLACE; the reseed remains the fallback and parents the replacement
under a live parent (the member's `parentSession`, then the cell captain), with the distinct
`reseed-parent-unavailable` when neither is live. `promoted | reseeded | refused` is unchanged.

**Fixed — the mail bound is configurable, disclosed and recoverable.** `cellwork_send` and
`agent_teams_mail` share `mail.maxUndelivered` (default 8, `0` disables it); the refusal names the key,
the recipient, the count and the bound, plus the two recovery paths (acknowledge the inbox, or reassign
the rows). Both tool descriptions disclose the bound and that the two tools share it.

**Fixed — no silent empty write scopes.** `agent_teams_plan create_task` warns when a
work/repair/integration row declares no write scope; `cellwork_split` gains a NON-FATAL warnings
channel (the split stays accepted); and the frozen contract states the recovery — ask the captain for a
scope extension before the first write.

**Changed — the re-split activation says what it does.** `cellwork_activate` reports how many tasks
were kept, that their frozen contracts are NOT rewritten, and that ready rows were dispatched
owner-only; the stage-4 loop exception is named.

**Tests.** New arms for the live-handle engine, the reseed parent order, the split warnings, the
activation notice and the mail bound. No test was weakened: the superseded exact-string assertions are
named in the wave evidence (`evidence/cellwork/vedit-p0/`).

**Added — the native surface grew up (protocol 1, view v2).** The `dshGo` manifest now contributes **two
panels** (`mpd`, the workbench; `mpd-team`, the team board — both in `session.tab`, `features` and
`chat.panel`), one **composer strip** (`mpd-status`), two composer actions and two message actions — each PANEL
with its own hand-written static v1 fallback under `dsh-go/views/`. Both panels are built with a new PURE
view kit in the adapter (`packages/mpd-dsh-adapter-plugin/src/dshgo-view.ts`): typed component builders,
the app's three budgets, `adaptView` for older apps, `lintDesign` for the visual rules, and `toolCard()`
for cards. The panels follow the app's theme — one `tinted` hero per tab, metric tiles inside a grid,
statuses that always carry a word, designed empty states, at most one primary action — write no colour,
radius, gradient or size of their own, and downgrade to v1 on an app below 1.0.9.

**Added — tool cards.** The team, roster, workmate, memory, verification, boulder and watchdog tools now
carry an `output.presentationMeta` card: a v1 view with a title, metrics and at most one table, no data
bindings and no buttons, inside the 8 KiB / 40-node / depth-6 tool-card budget. A failed build returns
`{}` and the app draws its generic row; each tool's `render` is untouched. Tool cards ride the ordinary
tool result, so a **relay or SSH host renders them too** — they are the relay-safe half of this surface.

**Added — three more adapter seams.** `dshGoOn`, `dshGoStrip` and `dshGoCaps` join
`dshGoPresent` / `dshGoPanel` / `dshGoRefresh`, so an action handler, a strip data function and a
capability read never name `ctx.dshGo` outside the adapter. `spec.view` now accepts a
`(scope, caps)` function — async included — which is what lets a panel's tabs adapt per app.

**Changed — the app's 3-second rule replaced the 4-second timeout.** The app runs an effect only if it
reaches it within three seconds of the tap, so the panel's in-handler 4-second timeout is gone: a handler
waits at most two seconds and then answers the protocol's **deferred** shape
`{ pending: { label, timeoutMs }, result }`, whose result may take up to 60 s.

**Added — the DSH Go gate.** `node scripts/verify-dshgo-views.ts` (with `--self-test`) validates the
manifest and the declared static views: `v === 1`, the id pattern and uniqueness across slots, the
per-slot counts, the 16 KiB manifest budget, and every declared view (present, parsable, ≤ 32 KiB, inside
the panel budget, no v2-only component). It lints the DECLARED views only — the live v2 trees are covered
by each package's unit tests.

## 0.17.0 — 2026-11-02 — a drive surface: team actions over HTTP, a question relay, and a DSH Go panel

Four waves since 0.16.4 — the mailbox, the host pair, the Workbench page, and the drive surface. The
headline is that the bundle can now be moved by something that is **not a model turn**: a script, a
panel, a phone. Each surface below says what it can and cannot do.

**Added — a drive surface (the wave's centre).** Three seams that share one property: nothing in them
needs a live tool call. (1) The team action plane — `approve` and dispatch's pass were inline bodies
inside the two `agent_teams_*` tool handlers; they are now exec-free functions published as
`mpdTeamActions` and reachable over `POST /plugins/mpd-team/approve` and
`POST /plugins/mpd-team/dispatch`. A caller with no live agent is refused **before the first write**, and
an in-process in-flight slot per session refuses a second concurrent caller instead of queueing it (the
slot is process-local — two dsh processes are still not coordinated). (2) A question relay —
`ask_user_question` reaches the harness's `user-questions` waterfall, which a phone cannot answer; the
`mpd-roles` row now registers one more answerer that calls `next()` **first** and only parks what nobody
claimed, with a 15 s attach window and a 120 s expiry that re-throws the **original** error. Answers match
option labels, never indices, and a batch must cover the whole parked request. (3) A DSH Go native panel —
a protocol-1 `dshGo` manifest with one panel (`mpd`), a static fallback view, and a live host half that
pushes a 0.5 Hz narrowed snapshot and drives approve / dispatch / one-tap answers. Five adapter seams
(`askUserQuestion`, `onUserQuestionRequest`, `dshGoPresent`, `dshGoPanel`, `dshGoRefresh`) carry all of it.

**Added — the Workbench page.** A whole-page `conversation.view` island (id `mpd-workbench`) plus the
team watchdog's two fenced pause/resume routes, so the same registration serves the desktop tab strip and
a web-only host.

**Added — one agent-to-agent mailbox.** A single mailbox plane with question/answer envelopes, broadcast
and a permit-bounded wait, a durable captain address, and workable ownership of the wait target.

**Changed — the host pair moves to DSH `0.2.1-rc.5` and DSH-TUI `0.18.0`.** The two pins must travel
together: `dsh-tui@0.17.0`'s peer OR-lists stop at harness `0.2.1-rc.3`, so an rc.5 harness with a 0.17.0
host is refused by `dsh plugin --profile dsh-tui add`. An rc.5-pinned bundle was also proven to mount,
boot, serve and uninstall on an **rc.4** host, which is the DSH Go phone case.

**Fixed — the release packer could not pack a directory.** `cpAssets` passed every `files` entry to
`cpSync` without `recursive`, so no directory entry could ever ship — adding the DSH Go view directory
exposed it. `writeManifest` also rebuilt the packed manifest from a literal and silently dropped the new
root `dshGo` block (measured `undefined` in the artifact). `packages/mpd-mail-protocol`'s committed dist
had no packer table entry at all, so the closure gate had been red on `dev` since `41c5706f`; it joined
`INLINED_PKGS`, which adds that one path to the artifact. The closure gate now requires the manifest's
declared view file **by name in both trees**, requires the **packed** manifest to carry `dshGo`, and
reddens naming the file it cannot find (38/38 self-test arms).

**Fixed — a boot probe teardown race.** The QA lifecycle case SIGTERM'd on HTTP 200 while the roles-probe
verdict landed ~751 ms later, disposing services mid-assert; teardown now waits for the verdict.

**Bounds.** No Flutter / DSH Go app exists in this repository, so the native half is proven against the
upstream protocol schemas, the view budgets, the manifest gate and service doubles — a device install is
the reader's check, and DSH Go's own slots are local-engine only (its relay blocks `/dsh-go/*`). HTTP route
guards beyond the host fence are unit-proven against a server double, exactly as the watchdog's routes
are. A panel tap from a stale view can still settle the newer question after a second view build,
because a tap carries no view identity — declared as a follow-up, together with the panel's deliberate
one-item / four-button answer limit.

## 0.16.4 — 2026-10-31 — cell-work repairs from two live VEdit sessions, project-declared gates, and a named verify writer

Two cell-work sessions in a real project (`VEdit`, running the published 0.16.3 file set) produced a
defect list, and this wave closes every item on it. The frozen contract is
`.mpd/plans/cellwork-vedit-wave.md`; every lane is judged by a DIFFERENT reviewer working from that
contract and the repository documentation — never from the implementation — and the verdicts are
recorded on the board.

**Fixed — a failed activation resumes, and one pass journals ONE snapshot.** `cellwork_activate`
journals ONE compact `cell-activation-progress` row per artifact as it is created and writes the full
accumulated partial ONCE, and only when a pass FAILS; a retry after that failure converges: members
reconcile by name, recorded board ids are reused, a verify loop is opened for every code task that has
none, and `activatedRevision` is set only after a successful dispatch. A newer accepted revision
supersedes an older in-flight partial; a lower one is refused. Every row of a pass carries the same
non-decreasing instant (the VEdit journal had 119 full snapshots, ~40 % of a 490 KB file, with the final
row stamped EARLIER than the rows above it). Declared bound: a process that DIES mid-pass leaves no
partial at all, so a board task or verify loop created by the dead pass is not found and the retry
creates it AGAIN — detectable, not deletable (the team plane has no cancel verb); members are the
exception, because they reconcile by name against the live roster. An end-to-end test fails activation at
EACH of the five stages and asserts convergence with no duplicate member, task or loop.

**Added — a split task may declare its `member` (one spelling).** Absent, the member name IS the owner
role (unchanged). Present, the board member is that name while `ownerRole` is still validated against
the roster, several tasks may share one member and several members may share one owner role — the
parallelism the old one-member-per-role rule silently removed. The seat's identity is a normalisation
shared by activation, validation and dispatch: letters and digits of ANY script are kept, case is
folded, and each run of other characters becomes one `-` — so `"Seat A"`/`"seat-a"` are one seat and
`"工程师甲"`/`"工程师乙"` are two, which means a member name may be Chinese or any other script.
`member-invalid` refuses a name whose identity is EMPTY (a punctuation-only `---`), a name longer than
64 characters, or one carrying a control character or a path separator; `member-role-conflict` refuses
two tasks that resolve to the SAME seat under different owner roles; `self-review` compares that same
identity when both sides declare one. Activation raises ONE member per distinct `member`, and every
frozen contract names both the owner role and the member.

**Fixed — a refused split leaves its findings, and a `###` subheading belongs to its parent.** Every
refused submission is persisted at `split/<revision>.refused.json` with its full finding list (beside,
never on top of, an accepted record), and the `split-refused` journal row carries the findings instead
of counts. The requirements validator now ends a section body at the next heading of the SAME or a
HIGHER level, so a legitimate `###` subsection no longer truncates it; a whitespace-only body is still
refused as missing or empty.

**Added — `cellwork_dispatch {reassign}` and FENCED members.** A member is fenced when its recorded
`mode` is `checkpoint`, when a handoff still waits for the compaction barrier, or when the barrier gave
up (`fenced: true` + `fencedReason`, journaled as `checkpoint-unrecoverable`). A fenced member is never
messaged; the pass reports the skip and leaves the row pending. `reassign` is the repair: each row is
claimed on the board for the target, journaled as `task-reassigned`, then delivered, BEFORE the pass —
and every outcome is reported, never thrown. A target that FAILED to start or is still PROVISIONING is
refused (a row claimed for it would never be picked up), and the delivery handle is the freshest
NON-BLANK one, so an empty recorded `executorRef` falls through to the live roster's handle. A second
`cellwork_handoff` is refused while the first waits for the barrier (the three-handoffs-in-seven-minutes
livelock). `cellwork_supervise` lists every fenced member with the open rows it still owns. Two bounds:
after a reassignment the target owns an in-flight row, so the SAME pass reports its other ready rows
BUSY (one task per member per pass); and the generic `agent_teams_dispatch` falls back to roster order
when the declared owner is busy — during this wave it handed a REVIEW task to its own writer (released
immediately, no verdict recorded), which is why cell dispatch stays owner-only and never substitutes.

**Fixed — the cell record reconciles with the live roster, and the split ticket is found by id.**
`cellwork_status` reports `memberDivergence` (`missingFromCell`, `missingFromTeam`, `inSync`,
report-only) and the recorded split-ticket board id (`splitTaskId`). Staging records that id and looks
the ticket up by it first, by owner second, so a requirements bump marks the split stale and
re-dispatches the SAME row instead of a minted duplicate; a missing or ownerless ticket is a hard error
naming the repair, and staging repairs a lost owner itself by claiming the row for `cell-splitter`.
The id is RECORDED even when that repair is refused (the journal carries `ownerRepairError` beside it),
so the id-first lookup keeps working. A requirements `update` reuses ONE live split row — the recorded
id, then any live row owned by `cell-splitter` — writes the id it used back to the cell record
(the field is `splitTaskId`, reported as `recordedSplitTaskId`), and appends a replacement only when the recorded row is terminal and no live
row exists.

**Changed — the cell mail log format (ONE-WAY), and an unknown recipient is REFUSED.** A `send` row now
always carries `wakeSent: false`, and the wake-up outcome is a separate `wake` record (`t:"wake"`,
`sent`, `reason?`, `at`) appended AFTER it, so "durable first, wake second" is observable instead of
inferred. This build folds an older log correctly (a pre-`wake` row keeps its own `wakeSent`); a reader
from a PREVIOUS build reads a new row as "not woken" — stated rather than hidden. A `cellwork_send` to a
name that is neither `captain` nor a member of the target cell is REFUSED with that cell's member list
instead of falling back to the caller's own inbox.

**Added — the verify loop names its writer, and a project may declare its gates.** `mpd_verify_open`
accepts `writer_id` (the member's agent identity — its session id, trimmed to 1..200 characters) and
`writer_reason` (also 1..200, e.g. `member: <name>`); both are refused in one sentence with
`writer:"self"`. Activation passes the owning member's session id, so `mpd_verify_record`'s same-agent
refusal compares real agent keys instead of the `delegate:pending` placeholder (a string comparison:
meaningful, never unforgeable). A workspace-root `mpd-gates.json` may add or override gate ids for
`mpd_verify_evidence`: `argv` (1..32 non-empty strings of at most 4096 characters) is spawned with
`shell:false` in the workspace, and an optional `cmd` label of at most 4096 characters defaults to
`argv.join(" ")`. Precedence is PER ID: the project file supplies the ids it declares, and every id it
does not declare keeps its frozen entry (with no file at all, every id does). A malformed file refuses
the CALL with one sentence naming the file and the problem — even for a frozen id — and never falls
back. The evidence log's one-line header now names the label, the PROGRAM and the argv that really ran,
and its sha256 covers that header, so a label can no longer certify a command that never executed; a
gate whose program cannot start appends `[spawn-error] <cause>` to the log and the tail (exit `-1`, or
`124` on a timeout), and a newline, a U+2028 line separator or a DEL character inside `cmd` or an `argv`
element is ESCAPED into the one-line header so it can never forge a log line. A loop FREEZES the
workspace file's identity at open (`present` + sha256, or `absent`; the observer's arm path does the
same): a gate run bound to that loop is refused with ONE `gate-freeze:` sentence and NO evidence when
the file changed, was deleted, or newly appeared under an `absent` freeze, and a loop carrying NO
snapshot (opened by an older build) refuses too — its repair is a NEW loop, and the observer's re-arm
ADOPTS a freeze into such a loop. Every GATE evidence row declares `gateFreeze`: `"frozen"` when it was
bound to a loop carrying a snapshot, `"unfrozen"` only when it was bound to NO known loop (such evidence
can never be cited for a real loop); a probe row carries no gate freeze.

**Fixed — the captain reads project instruction files anywhere, and a consult is a LEAF.** The `mpd`
top-level session may now read any `AGENT.md`/`AGENTS.md`/`CLAUDE.md` by basename at any depth, inside
the workspace or outside its root (a sibling project's instruction file is the motivating read); at the
root only `README.md`, `README.zh-CN.md`, `CHANGELOG.md` and `LICENSE*.md` are admitted (there is no
`README*` glob), and the refusal text advertises the true band. A path is judged by its SPELLING
(symlinks are never resolved) and a `..` segment is admitted ONLY for the three instruction basenames.
The CELL PLANNER keeps the same band and is refused `read`/`grep`/`glob` on a source path; its refusal
and its prompt both name the two delegated routes. `mpd_role_spawn` / `mpd_workmate_spawn` now deny BOTH
spawn tools in the child's own scope, so a consult can never delegate again — read-only or not — and a
caller already at delegation depth 2 or deeper is REFUSED outright (do the work, or hand the question
up). Depth 0 and 1 stay open: the cell planner at depth 1 keeps its route and its consult lands at depth
2 as a leaf, while `cellwork_recon` is exempt because its own depth is bounded by `cellwork.depthMax`.
Both spawn tools still forward an explicit `maxDepth` (caller depth + 1) and read the session header
identically. A cellwork VERIFIER seat is refused both spawn tools as well: the verdict is its own work,
and a FAIL is the channel back to the writer.

**Fixed — `agent_teams_mail`'s undelivered bound is PER TEAM, and an acknowledgement releases a slot.**
The bound counted workspace-wide by member id, so a retired team's backlog (ids restart at `M1`) blocked
a fresh team's mail, and `summary` disagreed with it; and only a transport delivery could free a slot,
which a stalled member never produces. The send bound, `summary`'s `undelivered` column and the `unread`
branch now share ONE outstanding predicate (neither delivered nor acknowledged) scoped to the team's own
rows; an ack frees exactly one slot per acked row, an unstamped legacy row counts for nobody, and a
retired team's rows count for nobody. `unread` with no member named resolves the CALLER's own member id,
so a self-read cannot answer with somebody else's queue.

**Docs.** The bilingual pairs move in this change: `docs/cellwork{,.zh-CN}.md` and the
`mpd-cellwork-plugin` / `mpd-verify-plugin` / `mpd-roles-plugin` / `mpd-team-core-plugin` README pairs.
The cell doc states the bounds a reader would otherwise get wrong (the one-way mail format, the
post-reassignment BUSY report, the instruction-file `..` hop, the crash window that makes the resume
non-transactional, and the generic-dispatch hazard with its mitigation). This changelog is English-only
by policy, like every release section before it.

**Verification.** Recorded for the wave: reviewers approved lanes B (C1 validation/C9/C10) on 12
probes, D (C2 server/C3) on 18 probes and E (C4/C5) on 9 probes; per-package suites reported cellwork
172 pass / 0 fail, verify 82/0, roles 191/0, team-core 407/0, workmate 62/0 (914 pass, 0 fail);
`bun run typecheck` exit 0; `verify:comments` PASS (501 files); `verify-dist-fresh` 34/34 fresh; and
`verify:rows` / `verify:manifest` / `verify-no-host-override` PASS. `bun run verify:docs` passed with
pairs=52 / failed=0 / violations=0 / dead=0, and the last independent sweep re-ran
`preset-conformance` on the final bytes (real mount, `agentPreset=mpd`). The package suites stay offline
(no harness, no network); the live VEdit sessions that produced the defect list ran the published 0.16.3
file set.



## 0.16.3 — 2026-10-30 — a taskless teammate can no longer touch a tool, and a failed cell activation resumes

**An approved team plan spawns every member, and a member with no board task could still work.**
Before this release such a member could read source, run commands, write files or send mail; on
2026-10-30 one workspace burned four of those turns (one wrote four cellwork doc twins ahead of a
blocked row, one ran a seam probe, two drafted or pre-read a contract). The fix is at the tool
boundary: a per-agent `agent/pre-step` registration re-evaluates both ways on every step and marks a
session with no open board task, and a process-wide `tools.guard` denies **every** tool for a marked
session with one directive. Assignment, claim and a terminal team clear the mark as optimisations —
the re-evaluation is the guarantee. The only exemption is an explicitly registered control seat
(`registerControlSeat`); a `cell-*` name prefix is **not** exempt. A live QA case drives a real
isolated boot with a model stub through the real `agent_teams_plan` tool and asserts an ERROR tool
result carrying the denial text and exactly one idle directive. Bounds, stated in the pull request: a
member is still spawned by `approve` (the guard makes that turn zero-tool, not zero-cost), and the
mark is process-local.

**A failed cell activation no longer wedges the cell.** `cellwork_activate` now persists an
incremental activation checkpoint, and a retry of the SAME accepted revision resumes it: members
reconcile by name, recorded board ids are reused, a verify loop is opened for every code task missing
one, and `activatedRevision` is set only after a successful dispatch. The fabricated
`cellwork:<cellId>` verify producer is gone — the loop is opened as the captain's live session and the
cell id survives only as data on the contract. `cellwork_supervise` is lossless (optional keys are
omitted, never `undefined`). Three review findings were repaired too: a pre-upgrade cell whose frozen
contract already names a loop is skipped, a strictly greater accepted revision supersedes an older
in-flight activation, and `reused` is declared on the tool's output schema.

**A release-lane false red, fixed at the read.** The Docker browser lane asserted
`ui.mpdSettingsSection` on the first 4000 characters of the page body. In team mode the prompt alone is
2070 characters plus ~23 tool calls, so the settings card fell outside the slice and the row failed
2/2 while the failing runs' own screenshots showed the card rendered. The row now reads the settings
dialog itself (no slice) with the predicate unchanged, and a permanent negative control against a host
section proves the assertion can still fail honestly. Measured on the real lane: team mode exit 0,
`total=259 passed=220 failed=0`.

**The GitHub Release page is a release step now.** §11 step 4 names it, and the long form — the
`--verify-tag` create command, neither draft nor prerelease, bilingual notes, the backfill rule and the
npm stage caveat — lives in `agent-references/installer-and-profiles.md`. The gap was measurable:
`v0.16.0` and `v0.16.1` shipped with tags and no Release page, so `Latest` still read `v0.15.5` two
releases later. The manual got 4 bytes smaller.

**Verification.** The release sweep is recorded in the pull request: the nine-member static aggregate,
the packed-artifact closure, the Docker install-and-mount lanes (both modes) and the credential-free
regression arm. Where a lane was skipped, the pull request and the Release page state it — a skip is
never counted as a pass.

## 0.16.2 — 2026-10-28 — `/mpd-codegraph` is reachable again, and the packed `files` list stops repeating a patch layer

**A command that was documented but did not exist.** `/mpd-codegraph` was published as working on
"Web + TUI" while two independent measurements showed it reached **neither** surface: the row was
mounted and its index init ran, but it declared `inject = []`, so cordis applied it in the loader's
first concurrent pass while the `commands` row had no provider fibre yet. The adapter's
`registerCommand` reads that service strictly and returns a **silent no-op** when it is absent, and
nothing retried — a boot-order race with a permanent consequence. Declaring the seam through the
adapter's own constant (`dshSeamInject(DSH_SEAM_COMMANDS)`, the idiom `mpd-cellwork` and
`mpd-team-core` already use) removes the race: `userSurface.command.mpd-codegraph` now passes with
`registry=true` and a palette row, and the observed command count moves 33 → 34.

**The defect could not redden the gate.** `NON_GATING_COMMANDS` carried exactly one exemption —
`mpd-codegraph` — so the QA corpus recorded the loss as a FINDING instead of a failure and a release
could ship over it. The exemption is gone. A deliberately-broken composition (the same pack with the
pre-fix plugin build) now fails on that one assertion and nothing else, and the same pre-fix
composition under the old case had read `ok: true`.

**The one-click lane served no codegraph tools at all.** `@colbymchenry/codegraph@1.5.0` publishes a
thin `npm-shim.js` plus a per-platform **optional** dependency, and npm counts an unfetchable optional
package as success. When the mirror missed the platform bundle, our resolver accepted the shim on
**existence alone** and pinned `MPD_CODEGRAPH_BIN`; the server honours an environment pin
unconditionally, so the bundled → provisioned → PATH → download chain was bypassed and the server
answered no MCP frames: zero tools, which is one defect, not two. The resolver now probes acceptance the
way the shim itself does — anchored on the shim's **real path**, never on `.bin`, and requiring both the
runtime and the app entry on Windows — and **skips** an unusable candidate so the next tier answers. A
false reject is the dangerous direction (it silently discards a healthy candidate), so both directions
are exercised, including a real unhoisted install with a symlinked `.bin`.

**Two QA defects, fixed rather than excused.** `codegraph-smoke` asserted the apply-time marker against
the boot STDOUT after that marker had moved into a log sink, so its criterion was met while it exited 1;
it reads the sink now and still fails when the marker is absent. And `docs/user-guide.md`, `docs/tui.md`,
`docs/design.md`, `docs/feature-audit.md` and `docs/upstream-parity-ledger.md` — with their `zh-CN`
twins — no longer take an apply-time log line as proof of reachability: they state what was measured and
mark the Web plane **unmeasured**.

**The packed `files` list no longer repeats a patch layer.** 0.16.1 shipped 26 entries with
`cordis.patch.yml` at two indices: the patch targets and the root `files` allowlist both name it, and
nothing required the two derivations to be disjoint. `verify:manifest` and the closure gate both read
only SET semantics, so neither could see the repeat. The packer now de-duplicates order-preservingly —
25 entries, zero duplicates, no admission lost or added, and no tarball content moved.

Verified by a full static gate sweep plus two **independent** verifications recorded before either
implementer's reasoning was read; the Docker one-click lane exercises the resolver code on the release
sweep. Known bounds are stated in the pull request, not smoothed here: the Web plane is unmeasured, and
one follow-up is filed rather than absorbed — the adapter's silent no-op in `registerCommand` is the
general defect, and fixing it would change the contract for every contributed command.

## 0.16.1 — 2026-10-27 — the packed artifact's root assets

The relocatable `dist/mpd-package` was assembled from a hand-kept list of eight prose docs while
`package.json.files` also declares `dsh-plugin.json`, `icon.svg` and `locale/*.json`; every gate agreed
with its own declaration and only a REAL install saw the hole (the Docker one-click lane's
`requiredPaths`). `scripts/pack-mpd.ts` now DERIVES the copy list from `files`, FAILS the pack when a
declared root entry is missing, and writes the packed manifest's `files` from the same table. Docker:
the local artifact passes `oneclick.requiredPaths`, and the same tree through the git dependency shape
runs 76 passed / 0 failed with `install.profileDep=true`, `MCP_TOOLS 3/3` and the lsp bootstrap
servers > 0. One known cosmetic follow-up: the packed `files` list carries a duplicate
`cordis.patch.yml` entry (0.16.2).

## 0.16.0 — 2026-10-26 — model routing returns to the per-agent unit, cell-work mode joins the bundle, and the nested-DAG wave

**Closed in this release.** The web nested-DAG frame ships (D4): a `.mpd-dag-group` channel plus a
recursive in-box layout planned at absolute canvas coordinates, a per-frame overlap audit union,
box→box edges terminated on the frame border, and the BUILT `client.js` carrying it while the flat path
stays byte-identical by construction. The agent-slot hygiene fix lands with it: a failed member raise no
longer leaks a roster row or an activation slot, and every surface (plan status, `/state`, the workspace
count, the graph model) excludes legacy failed rows. Two CodeRabbit web findings close the wave (a stale
`GraphGeometry.groups` contract comment and the mixed-height nested port parity, now rank-channel-snapped
with a falsifiable mixed-height arm). The harness cap on concurrent children (`maxActiveSubagents`,
default 8) is documented as a one-time user step for cells larger than the cap — the bundle cannot set
it, because a shipped patch row must never id-target a host-owned row.

A semantics **REVERSAL** of the 2026-10-23 slot-single-source wave. That wave made `teamModels.slot{1,2,3,4}`
the single persisted unit and deleted the per-agent layer. This wave restores the AGENT as the unit of model
configuration and demotes the groups to what they always were meant to be: a shortcut for editing several
agents at once.

**Changed — `agentRoutes.<Agent>` is the route, and no slot is persisted.** Every roster member has its OWN
entry (`{provider?, model?, reasoningEffort?, fallbacks?}`, keys resolved case- and separator-insensitively),
set and cleared individually, with ZERO `.default()` in the subtree (a schema default would beat the user's
file, because the row-knob layer merges last). `TEAM_MODEL_SLOT_GROUPS` survives **ONLY** as the
`/mpd-model` bulk-edit grouping: a group write overwrites every member's own entry after a confirmation panel
that lists the affected agents and their current routes, and stores nothing of its own. `mpd_role_spawn`,
`mpd_workmate_spawn`, the roster provider and the native team executor all read the member's own entry; the
team path keeps its identity precedence (`role` → the HEAD of `description` → the whole `name`) and still
INHERITS the staging session's route for an unmatched member with exactly one log line and no throw.

**Changed — the refusal is `AGENT_UNCONFIGURED`, replacing `SLOT_UNCONFIGURED`** in code, tests, QA scripts
and docs. The message names the agent, the missing leaves (`agentRoutes.<Agent>.provider`, `.model`) and both
recovery paths (`/mpd-model`, or `agentRoutes.<Agent>` in `.mpd/mpd.jsonc`), and states that nothing was
written and no child was started. `unrouted` is **NOT** a refusal: an extension-contributed role keeps its
own chain and still spawns, so only a base roster member can be refused.

**Changed — the migration marker is versioned.** The unit is migrated ONCE per workspace, then ignored:
`<ws>/.mpd/model-config-seed.json` now records `{"version": 2}`, and initialization runs while that marker is
absent, unparsable or below version 2 — because v0.15.4/v0.15.5 already shipped an unversioned marker, and a
presence-only rule would strand a returning workspace with eleven unconfigured agents and every single-call
spawn refused. `teamModels` stays DECLARED as a tolerated permissive legacy node (so an existing profile
patch or row config still validates and boots) and is read only by that migration and by `mpd_config_get`'s
raw pass-through — never for routing, and this bundle never writes it.

**Docs.** `AGENTS.md` §13, `agent-references/glossary.md`, `docs/user-guide{,.zh-CN}.md`,
`docs/tui{,.zh-CN}.md`, `docs/design{,.zh-CN}.md` and the `mpd-config` / `mpd-roles` / `mpd-workmate` /
`mpd-roster-provider` / `mpd-tui` / `mpd-bundle` README pairs now state the per-agent semantics in both
languages.

**Added — cell-work mode (`/cellwork`)**, a new host-plane package `packages/mpd-cellwork-plugin` and
its bundle row. The `/cellwork <objective>` command is the ONLY entry point: it writes one cell record
(`<ws>/.mpd/cellwork/cell-<UTC instant>/state.json`) and submits exactly one activation directive as
the invoking agent's own next turn, and nothing else in the bundle — no tool, no event, no preset flag
— can start the mode. The command-triggered mode runs four phases: a **planner** settles the
requirements with the user through mail → captain → `ask_user_question`; a **splitter** submits a task
graph that the PLUGIN validates and prices; `cellwork_activate` materialises an accepted split on the
live team record, writes one frozen acceptance contract per code task and opens one verify loop per
code task BEFORE the dispatch pass; and a requirements `update` bumps the revision, marks the split
stale and re-splits on the SAME team (removed work is `cancelled`, never deleted, and the team id and
cell id do not change).

The budget is measured, not guessed: every declared input path is `stat`-ed, its first 16 KiB sampled
for a CJK ratio and priced at the configurable ratios, and no task may estimate above **1/4 of the
window it will run against**. The window itself is READ — from the adapter's model catalog at split
time (`catalog`), from the host's observed token meter at runtime (`observed`), or from an operator
`windowOverride` (`override`) — and a route with no readable window makes its tasks `uncertified`
rather than silently budgeted. The 1/4 rule is a certified ESTIMATE with a declared **±25% English**
error bound and deliberately punitive CJK pricing, not a tokenizer measurement. Runtime checkpoints
use a different fraction: a member at **1/2 of its OBSERVED** window is checkpointed at the next step
boundary.

ONE `tools.guard` predicate carries the mode: the **captain** is limited to `cellwork_*` (except
`cellwork_handoff`), `agent_teams_*`, `ask_user_question`, `todo_write` and `mpd_memory_*`; a
**verifier** loses every write tool but keeps `read`/`grep`/`glob`, `bash` for gates and
`mpd_verify_*`; a member at its **checkpoint** keeps only `cellwork_handoff`/`cellwork_context`/
`cellwork_status`; a **subcaptain** is a mini-captain with no file-work tool at all. A session in no
cell is untouched. A checkpointed member writes a validated handoff, the plugin compacts it with a
real `AbortController` after a bounded idle barrier and journals the outcome (`null`, `busy` and
`error` are all classified, so a spent retry budget is never a silent no-op), then PROMOTES the same
session to subcaptain — or, when compaction finds no safe range, reseeds a fresh child from the
handoff. Depth is capped at three, and the nesting capability rides the adapter's direct start path
with an absolute `maxDepth`.

Cell mail is cell-aware: `cellwork_send` resolves a member name, `captain` or a recipient in another
sub-cell, appends the row to the TARGET cell's `mail.jsonl` (the recipient cell's file for a cross-cell
send) and records the send in the sender's journal under a `cell:<cellId>` stamp with
`toCell:<target>`; delivery is durable while the wake-up is best-effort — an UNDELIVERED row is
surfaced by `cellwork_supervise`, not only on the pending board. The cell record is versioned, written
through a temporary file plus a rename, refuses a corrupt or future-version state by absolute path,
and is archived (never deleted) by `cellwork_stop`. Every number is a `cellwork.<key>` knob, with
project file > row config > shipped default precedence.

Docs ship as a bilingual pair: `docs/cellwork.md` + `docs/cellwork.zh-CN.md` (switch link under the
title, identical heading tree) plus pointers from `docs/user-guide{,.zh-CN}.md` §6 and §12, and the
package README pair. **Declared bounds, stated in both languages:** the mount proof supplies the row
through a `--patch` overlay with an absolute module path because this machine resolves a stale
`@mpd-dsh/mpd` (the bundle wiring itself rests on `verify:rows`/`verify:manifest`); the Wave-5 re-pack
closed `verify-pack-closure` (622/622 files identical, 0 drift); mail wake-up and reseed are
best-effort; checkpoints require an OBSERVED window; the parent-team link is IMPLICIT (derived at
approval, not a knob); nested DAG groups ship for the shared model, the team projection, the TUI and
the web DAG (the `.mpd-dag-group` frame channel, a recursive in-box layout at absolute coordinates,
box→box edges terminated on the frame border, and a per-frame audit union; three declared bounds:
intra-frame cycles are not routed and are named in `nestedBackEdges`, nested columns are rank-packed
and top-aligned without barycentre relaxation, and the hover halo stays on the root frame's cards); no
live-LLM end-to-end cell run is claimed.

**Fixed — `mpd-team-compact` passes a real `AbortSignal` to `compactNow`.** The call passed
`undefined`, and `compactNow`'s first statement (`signal.throwIfAborted()`, outside its own try
block) turned that into a raw `TypeError` that escaped the engine's `ManualCompactionError`
classification; typecheck could not see it because the engine is cast. Each drive now carries its own
`AbortController` signal, an abort is classified as `cancelled`, and the six existing codes plus the
unclassified path are preserved.

**Fixed — the TUI panel-enablement arms are re-judged against the installed host 0.17.0.** Five
R13/R13b arms had drifted from the installed host: the mechanism a few of them named no longer
exists. The arms and their assertions are preserved, a re-judged title now states the current rule
and pins the removed mechanism as an explicit absence, and the package went from 39 pass / 5 fail to
44 pass / 0 fail.

**Evidence.** Wave 1 and Wave 2 records, the capability spike and the mount proof live under
`evidence/cellwork/` (`wave1/2026-10-26T08-22Z/`, `wave2/2026-10-26T09-52Z/`,
`capability-spike/2026-10-26T07-30-00Z/`, `mount-proof/2026-10-26T09-39-31Z/`), each with its
`result.json` and raw gate logs.

## v0.15.5 — the host pair moves to DeepSeek Harness 0.2.1-rc.3 + dsh-tui 0.17.0, and a README table says which pair each release was verified on

Patch release over v0.15.4. A pin-and-documents wave: **no plugin behaviour changed**. The bundle now
pins DeepSeek Harness **0.2.1-rc.3** and dsh-tui **0.17.0** — the pair whose declared peer bands admit
each other — and the README finally states that correspondence in one table, in both languages.

**Changed — the host pair is now 0.2.1-rc.3 + 0.17.0.** The three `@deepseek-ai/dsh-experimental-*`
dependencies (`agent-team`, `client-ui-agent-team`, `tool-agent-team`) move to `0.2.1-rc.3`, and
`bun.lock` is regenerated from the repo root with the pinned `bun@1.4.0`; `dsh-plugin.json`
`compat.hosts` and the `host-tui` ref in `dsh-distribution.json` move to `0.17.0`. The atomicity is the
point: 0.17.0's own peer ranges extend to `0.2.1-rc.3` (36 of its 39 `@deepseek-ai/dsh-*` peers append
it), while 0.16.1 never declared rc.3, so the two bumps cannot be split. **No compatibility fix was
owed**, and none was made: measured against the published artifacts, the rc.2→rc.3 umbrella is
byte-identical under `lib/` and the sampled `.js` files and `.d.ts` surfaces this bundle binds are
identical, while dsh-tui 0.17.0 keeps all fifteen `tui*` seam declarations and the
`registry-0.15.json` profile byte-identical. That is why `manifestVersion`/`$schema` stay `0.15` and
the adapter's version gates (`PANEL_CSV_HOST_OWNED_SINCE = "0.16.1"`,
`PANEL_CSV_SELF_HEAL_SINCE = "0.15.0"`) and their fixtures did NOT move: those record WHEN the host
changed behaviour, not which host is current.

**Added — the README version-correspondence table.** `README.md` and `README.zh-CN.md` both carry one
table right after Install: the release, the DeepSeek Harness it was built and verified against, and its
DSH-TUI row — six releases from 0.14.0 through 0.15.5. The five historical rows were read from their
release tags (`git show v<release>:package.json`, `dsh-plugin.json`'s `compat`,
`dsh-distribution.json`'s `host-tui`); the 0.15.5 row is read from THIS release's own files in the release
commit, because its tag is cut at release and does not exist yet — not inferred either way. The section
also says where the two pins live (`package.json` for the harness,
`dsh-plugin.json` `compat.hosts` + `dsh-distribution.json` for the TUI) and that a newer host is not
claimed until a release row names it.

**Changed — the Docker and QA carriers follow the pair.** Both Docker lanes, the UI stack, the four
`presets/mpd.patch.yml` comments, `docker/README.md` + zh-CN and the `skills/dsh-qa` TUI carriers (the
host-spec default and every `npm i -g …` remedy) now name `0.17.0` / `0.2.1-rc.3`, so a lane run
tomorrow installs the pair this release pins. Historical measurements — the 0.16.1 peer-band
statements, `docs/tui-dag-renderer.md`'s declaration reads, the `>= 0.16.1` range statements and every
dated 2026 measurement — are deliberately left as history.

**Changed — docs.** `AGENTS.md` §8, `docs/user-guide.md` + zh-CN, `docs/development.md` + zh-CN,
`docs/tui.md` + zh-CN (preamble, plus the new §11.10 amendment for this wave), and the two README
badges now name the new pair. `@dsh-std/sdk` stays at `0.1.1-rc.2`: it is a separate community line,
not part of this host pair.

**Fixed — stale prose the pin bump invalidated.** A comment-only pass over the claim sites this wave
falsified, so a reader is never told a version this release does not pin: the docblock above
`PANEL_CSV_HOST_OWNED_SINCE` in `packages/mpd-tui-adapter-plugin` now separates the two facts it had
merged — 0.16.1 is the release that INTRODUCED host ownership (a permanent gate floor, so the constant
never moves), while the ADMITTED host is declared in `dsh-plugin.json` `compat.hosts` (0.17.0 since this
release); `packages/mpd-tui-plugin/README.md` + zh-CN move their "adapted to" target to `0.17.0`; and
`packages/mpd-better-sidebar-host/README.md` + zh-CN move their current-pin literal to `0.2.1-rc.3`. The
module header of `packages/mpd-better-sidebar-host/src/index.ts` stops naming a pin literal in its
`connection` rationale and states the policy instead — the row mounts wherever the host's peer floor
(`0.2.1-rc.1+`) and this bundle's own pin both admit the installed harness — so a later bump cannot make
it false. No constant, fixture, test, exported symbol or behaviour moved, and
`node scripts/verify-dist-fresh.ts` proves the comment-only edits leave every committed `packages/*/dist`
byte-identical to a fresh build (33/33 targets fresh, each rebuilt twice).

## v0.15.4 — the dependency guard, one team door, and a corpus that names only mounted channels

Patch release over v0.15.2 (**v0.15.3 was skipped and never released**). Four waves: the board now
REFUSES work that would run in parallel without a declared dependency answer, the official team-authoring
verbs are closed at the tool boundary, a team member finally runs on its configured model slot, and the
served skill corpus stops teaching channels this preset does not mount.

**Added — the dependency guard (wave `task-dependency-guard`).** `agent_teams_task` and
`agent_teams_plan {action:"create_task"}` now REQUIRE an explicit dependency answer: `blocked_by: [...]`
(an empty array is the explicit ROOT) or `independent: true`. Omitting both is REFUSED with a message
naming the two spellings, so "the captain forgot `blocked_by`" can no longer quietly produce a parallel
task. `claim` refuses a task whose declared blockers are unsatisfied — the same readiness predicate
dispatch uses — while `complete`/`fail`/`release` stay open so a stranded row is always closable.
`approve` REFUSES two staged tasks whose declared write scopes overlap with no dependency path between
them, naming the pair, both scopes and both remedies (add the edge, or make the scopes disjoint); the
check runs ABOVE the `dry_run` return, so a dry run reports the same refusal. The board's terminal verbs
carry `expected_revision` as a compare-and-set, and `dispatch` honours a task's declared owner.

**Changed — ONE team door.** The five official authoring verbs (`spawn_teammate`, `team_task_create`,
`team_task_list`, `team_task_get`, `team_task_update`) are now REFUSED at the tool boundary for EVERY
agent, with no preset bypass: a session creates its team through `agent_teams_plan` and its tasks through
`create_task`, which is where the dependency answer and the scope check are enforced. `send_message`,
`list_agents`, `wait_agent` and `interrupt_agent` stay open for agent communication (they are base global
rows this preset mounts, and the harness tells every continuable child to call `send_message`). The
closure stops at the TOOL boundary and says so: a row that calls the official team SERVICE directly is
not gated.

**Fixed — a team member runs on its configured slot.** Before this release the ONLY path that applied a
`teamModels` slot to a team member was the official `spawn_teammate`, which the team door now refuses, so
every member of a default-composition team silently inherited the captain's route. Approval now resolves
each member's route by identity precedence — its `role`, else the HEAD of its `description`, else its
whole `name` — and passes it to the executor; a member the roster cannot match, or one whose slot is
unconfigured, INHERITS the staging session's route with ONE log line and no throw (only a single-call
spawn applier REFUSES an unusable slot, `SLOT_UNCONFIGURED`).

**Fixed — the served skill corpus names only mounted channels (wave `skills-dead-tokens`).** 71 delegation
instructions across 15 skills stopped describing the harness's generic spawn tools (`subagent`,
`subagent_type=`, `task(category=)`, the `oracle`/`librarian`/`momus`/`metis` agent words) and now name
`mpd_role_spawn` (ONE-SHOT consult), the workmate library, or the team plane; 36 dead tool names became
the mounted spellings (`todo_write`, `mcp__lsp__*`, `mcp__codegraph__*`, `job_*`), the capitalized
`Read`/`Write`/`Edit`/`Bash` class included; dangling skill pointers were repointed or removed; and three
capability statements the verifier proved FALSE were corrected — `Reviewer` is write-capable and
findings-only by DISCIPLINE (the mechanically read-only roles are Architect, Researcher, Planner,
Explorer, Plan Reviewer and Vision Analyst), `read_image` IS mounted for a vision consult (the spawn
carries no image ATTACHMENT, so the Lead passes absolute paths), and `mpd_role_spawn` has NO per-call
`model` override (the `teamModels` slot is the ONE route). Two honest limits are now stated in the corpus
rather than promised: no asynchronous background lanes with mid-flight steering, and no `subagent_fork`
equivalent.

**Documentation.** The write-scope rule is now described the same way everywhere — REFUSED on the mpd
record plane, advisory on the official plane — across `README{,.zh-CN}.md`,
`docs/{user-guide,design,extensions,extension-authoring-guide,index}{,.zh-CN}.md`, the package README
twins and `AGENTS.md` §5/§13; `scripts/docker-e2e.ts`'s header states the exit codes it actually returns.

**Evidence.** Every wave carries its records under `evidence/` — `fix-task-dependency-guard/` (gate logs
per round), `skills-dead-tokens/` (the hash-anchored corpus snapshots, the operative one measured on the
final tree). Independent verdict on the merged work: `rec-20261025T025911-298855` PASS (risk LOW) on loop
`loop-20261024T172051-b5375e`, after eight rounds that each found a real defect.

**Gates.** `verify:gates` 9/9 · vendor · dist freshness 33/33 · doc pairs 50 (0 dead links) · plugin
manifest · declaration comments · row parity · graph model · workflows · `bun test packages`
**2447 pass / 3 skip / 0 fail** · `test:qa` 51/51 · pack closure · `preset-conformance` (real mount) ·
`review-panel` (15 checks) · `no-host-override` · `manual-paths` · the Docker real-machine lane in both
required spellings (credential-free `--no-browser` and `--live`).

## v0.15.2 — team settlement, an authorized release, and a sidebar DAG that fits

Patch release over v0.15.1. Two merged waves: the team plane now settles its members and scopes its
dispatch ledger per team, and the TUI sidebar DAG no longer drops nodes or collapses on a wheel drag.

**Fixed — the team plane (wave `team-board-settlement`).** A member settles to `inactive` only when it
owns no open task: deterministically after `complete`/`fail`, and from a detached
`agent/turn-stopping` event keyed by `executorRef`. A dispatch claim raises a settled member back to
`running`, and a team whose tasks are all terminal reaches `phase: idle`. The dispatch ledger is
team-scoped (`teamId::taskId`), prunes a team's rows when its record reaches the terminal phase, and
drops legacy bare keys with a `forgotten` report. `release` now reopens the task row (`pending`, owner
and start clock cleared, CAS-bounded) and is authorized: only the team's Lead or the task's own owner
may release, and the check runs before the pairing is freed (CodeRabbit F1); a successful release
renders as a release rather than as a close (F2); and a settled member that claims its own task is
raised back to `running` (F3). A live headless boot observed approve → dispatch → complete →
`phase: idle`, member `inactive`, the composite ledger key and the team-sourced goal anchor.

**Fixed — the TUI sidebar DAG and the fullscreen graph (wave `tui-refresh`).** The sidebar picks boxes
only when the natural drawing fits BOTH axes (a three-sibling rank in a 26-cell interior falls back to
rail and still draws every node); the window budget is the real four-row chrome, so the last row is not
clipped and no box is drawn in half; the scrollbar cell is reserved, the title is drawn once, and the
footer keeps its position and `col n/m`. The fullscreen graph clamps its vertical offset in the render
loop, both hit tests, the wheel, `⇧↓/j`, `PgDn`, `End` and `Home`, so a wheel drag or End can no longer
empty it. The sidebar panel refreshes on the fixed 2 s cadence, and the panel frame swallows wheels on
its chrome instead of scrolling the chat.

**Changed — docs.** `docs/tui{,.zh-CN}.md` §3.5 and one `agent-references/troubleshooting.md` row
document `Ctrl+L` (the host repaint after cells are lost over SSH), `r`/`Home` (a collapsed fullscreen
graph), `DSH_TUI_DISABLE_MOUSE` as click/selection-only (mouse reporting and the wheel stay active), and
the tmux/TERM/locale/font recipe. `docs/design{,.zh-CN}.md`, `docs/feature-audit{,.zh-CN}.md` and the
team-core/workmate READMEs describe the authoritative record, the one-shot consult and the in-use gate
across both team-record layouts.

**Verification.** Full gate sweep at the release commit: `bun test packages` **2279 pass / 3 skip /
0 fail of 2282**, `bun run typecheck` clean, `bun run test:qa` PASS, `verify:gates` 9/9, `verify:docs`
PASS, `verify:rows` PASS, the preset-conformance self-test PASS, `verify-dist-fresh` 33/33 fresh,
pack-closure 612/612 identical, and `verify-no-host-override` PASS. The rootless real-machine Docker
lane (`--mode source --require-docker --live`) ran a real model turn on all three planes:
**117 passed / 0 failed / 5 declared NULL, exit 0**
(`evidence/docker/client-install/2026-10-22T12-40-53Z`; the NULL rows are the four `oneclick.*`
measurements that only the published-package lane grades, plus `ui.teamBoard`, which this run did not
request).

## v0.15.1 — reconcile the context-diet wave with the code, and fix the Docker release recipe

Patch release over v0.15.0. The context-diet wave shipped correct prompts but several wrong statements about what the code does. A full review of its 12 commits, plus a real-machine Docker run, found them; this release aligns every live statement with the code and fixes two release-process defects.

**Fixed — model routing (the statement was backwards).** An official `spawn_teammate` teammate runs on the route of the session that staged it — the captain's in a top-level spawn, the Lead's in a team-lead spawn — and `mpd-roster-provider-plugin` applies a roster member's `teamModels` slot ONLY when the teammate's `description` NAMES that member. `AGENTS.md` §13, `agent-references/glossary.md`, `docs/design` and `docs/user-guide` (English and 简体中文), the roster-provider/adapter/roles READMEs, the rendered roster-section text in `mpd-roles-plugin`, the adapter docblock and three skills (`review-work`, `ulw-execute`, `ulw-research`) said the opposite; all are corrected against `routeFor` / `applyRoute` (identity pass-through) and its tests.

**Fixed — the team record.** "NO mpd surface reads `dsh.teamLiveTeams()` any more" was false at three fallback call sites. The MPD team record is authoritative on every surface; the official call remains only the contained fallback for a composition that runs the official executor.

**Fixed — the verifier's envelope.** The `mpd_verify_*` descriptions, READMEs and code comments no longer claim the envelope is mechanically enforced or that blindness is "proven" by an observation log. Blindness is DECLARED, never observed (`verifyGate` is absent); an unproven basis is UNVERIFIED. The refusal rules that are true — no cited documents, forged evidence id, same-agent verifier — remain.

**Fixed — workmate injection.** Only the one-shot `mpd_workmate_spawn` carries the persona automatically; a TEAM member is given the persona by the caller in the staged prompt. Tool description, source comment and README pair agree.

**Fixed — the Docker release recipe could never pass as written.** `AGENTS.md` §11 documented credential-free commands that the driver turns into exit 3 by design (`ui.replyRendered` is a declared bound without `--live`). The recipe now runs both modes with `--live` and `DEEPSEEK_API_KEY` exported, states that `--live` without a key is a hard exit 3 BEFORE the build, and names `--no-browser` as the credential-free variant that is NOT release evidence. `docker/README(.zh-CN)` lists all three exit-3 causes and the declared-bound set; `agent-references/verification-flow.md` names the credential prerequisite behind the `ui.` required prefix.

**Changed — the facts the manual asserts.** `verify:gates` is documented with its nine members; the JavaScript inventory is re-measured at 57 files (33 `packages/*/dist/**` artifacts + 2 browser bundles + 22 vendored skill-corpus files), replacing the stale "32" and the deleted `mpd-agent-teams-plugin` path; the `node-pty` sentence states the measured 0.24.1 fact; the T-21…T-55 evidence bound is narrowed to what is actually pinned; the release sweep separates `verify-no-host-override` (every sweep) from `verify-manual-paths` (when `AGENTS.md` changed); the sweep command is `bun test packages`, because a repo-root `bun test` also scans the historical `evidence/**` fixtures.

**Fixed — hygiene.** `docker/ui/out/readme/` (14 duplicate capture PNGs) is gitignored; the PR template carries the `## English` / `## 简体中文` sections AGENTS §5 requires; the `.coderabbit.yaml` comment agrees with the binding CodeRabbit-completion merge gate without changing any setting.

**Verification.** An independent verifier failed the wave on three shipped-text defects, a repair lane fixed them, and a round-2 verdict passed every criterion (`evidence/verification/context-diet-reconcile/2026-10-21T02-50-59Z`, `…/2026-10-21T03-03-10Z`). The rootless real-machine Docker lane (`--mode source --require-docker --live`) ran a real model turn on all three planes: **117 passed / 0 failed / 5 declared NULL, exit 0** (`evidence/docker/client-install/2026-10-21T02-50-28Z`); the same lane caught a stale local pack (4 drifted files), which the branch re-packs and re-closes (609/609 identical). Released CHANGELOG entries (v0.10.0 / v0.11.0) keep their historical wording as history.

## v0.15.0 — the guard split: reconnaissance and delegation delegated again, a mechanical session gate, a stateless TUI panel, and the `cordis-dev` skill

Minor release over v0.14.0, and the one that finishes the 2026-10-17 guard ruling properly. That wave
restored the long persona prompt but withdrew all three mechanical guards with it; the measured
consequence was a captain that did every search itself while the roster and team surfaces went unused.
The 2026-10-20 ruling SPLITS the bundle: the two DECISIONAL guards come back, the session-start gate
ships `mechanical` again, and the verification law's write guard (`verify.mode`) STAYS withdrawn, so the
captain keeps writing code directly while a DIFFERENT agent records the verdict. The same release fixes
a seeded-fork qualification defect in that gate, hardens the investigation guard's error boundary, makes
the TUI sidebar deployment stateless on dsh-tui ≥ 0.16.1 with a panel attention badge, and teaches the
`cordis-dev` skill to load itself. Frozen contracts: `.mpd/plans/restore-guard-discipline.md` and
`.mpd/plans/release-v0.15.0.md`; evidence is under `evidence/roles/captain-scope/`,
`evidence/audit/v0.15.0-fixes/`, `evidence/tui/panel-deploy-stateless/` and
`evidence/release/v0.15.0/`.

**Changed — the guard split (user ruling 2026-10-20).**

- **The captain's investigation guard is back.** `installCaptainInvestigationGuard` refuses `read` /
  `grep` / `glob` on a SOURCE path for the `mpd` preset's top-level session; the documentation band stays
  readable, and the knob is `captain.investigation` (`deny` default | `allow`). Classification happens
  BEFORE the first tool call, and the persona now says so instead of leaving the rule to be discovered.
- **The delegation gate is back, and preset-scoped.** `installDelegationGate` refuses the harness's
  generic spawn tools `subagent`, `subagent_fork` and `workflow`, naming the sanctioned routes
  (`mpd_role_spawn`, the workmate library, Agent Teams); the knob is `delegation.gate` (`deny` default |
  `captain` | `allow`). `tools.guard` is process-wide, so the rule is scoped by what the `mpd` preset
  MEANS: a top-level session of another preset — the deployment default `cordis` included — is
  RELEASED, while the `mpd` captain and every member/child session stay bound whatever preset they run.
  The `mpd-roles` row's own `captain.investigation` / `delegation.gate` config values are honored again
  (a fallback bug had silently ignored them).
- **`team.gate` ships `mechanical` again.** `resolveGateMode(undefined)` answers `mechanical`, and the
  `mpd-roles` row's `gate: "off"` pin is removed so the code default governs. The boot line reads
  `captainInvestigation=deny delegationGate=deny … sessionGate=mechanical`, and the one withdrawn knob
  reports `verifyGate=absent reason=withdrawn:2026-10-17-user-ruling(verify.mode)` — never a mode.
- **Persona, written to avoid a wall.** The `mpd` preset opens with a READ DISCIPLINE block: classify the
  path before the first call, the documentation band is yours, source paths are delegated, do not spend
  a call checking whether the guard refuses, and never route around it with `bash cat`/`rg`. A new
  PROJECT SHAPE paragraph tells the captain to load `cordis-dev` before the first edit, gate run or
  diagnosis in a plugin-shaped workspace. Writes stay direct.
- **QA cases are re-purposed, not deleted.** `delegation-gate.ts` returns to the DENIAL assertions,
  `captain-full-tools.ts` is renamed and rewritten as `captain-scope.ts` (boot-line tokens, the shipped
  apply site, persona arms, the headless bound stated), and `session-start-team.ts` follows the
  mechanical default.

**Added — the TUI sidebar panel: attention badge, auto-open, stateless deployment.**

- `panel-attention.ts` publishes the panel's `tuiPanels.badge` and its one auto-open from APPLY, never
  from a page: dsh-tui mounts a plugin panel only while it is the active page, so a page-side badge could
  only decorate the page the user was already looking at. The surface arms through `whenBound("panels")`
  (a composition without the seam registers nothing) and is driven by the same `mpdTeams` feed the pages
  read. The badge counts only the DISPLAYED team's watchdog holds, and the first publish after arming
  includes the null case, which is what clears a stale badge.
- The auto-open fires at most ONCE per process, on the NOT-LIVE → LIVE edge of a team (booting into a
  workspace that already has a team opens nothing), retries a host refusal on the next state change,
  never retries a host that exposes no badge member, shares its one-shot latch across panel-seam
  re-binds, and is governed by the new `panelAutoOpen` row knob (default `true`).
- **On dsh-tui ≥ 0.16.1 the deployment is stateless.** `hostOwnsPanelCsv` gates a READ-ONLY stand-down:
  the ladder is cancelled, no feed and no belt are installed, and even the stale-default migration is
  skipped, because that host's registry enables a panel on registration, removes it on dispose and
  unions registered ids back on every apply. 0.15.x keeps the self-heal path with its ONE migration
  write; below 0.15 the feed-first keeper is unchanged, and both version floors share one comparison.
- `/mpd status` gained a panel-deployment line naming the host-assigned panel ids, the seam state and the
  keeper's verdict — the `<pluginId>` half of a panel id is the one fact no document can derive.

**Added — `cordis-dev` loads itself.**

- `skills/cordis-dev/SKILL.md` leads its front-matter description with the auto-load rule and the
  detection list, and a new "Load on detection" section states every signal (`cordis.patch.yml` or
  `presets/*.patch.yml`, a manifest carrying `dsh.bundle` / `dsh.client`, `dsh-plugin.json`, a
  `packages/*/src/index.ts` exporting `apply`, an `extensions/*` manifest, `mpd.jsonc` /
  `.mpd/plans/**`), the presence-only one-line check, and the NEGATIVE case (no signal means skip it and
  say so rather than applying bundle rules to a non-plugin project). Detection parses manifests for a
  real `dsh.bundle` / `dsh.client` entry, so a project that merely DEPENDS on a package named `dsh` no
  longer matches.

**Fixed — the session gate, the guards and the TUI badge (audit of dev @ 5a62e936).**

- `sessionQualifies` now composes `sessionRank`, so a seeded-fork top-level session receives the
  mechanical session-start gate and origin/depth children do not. The previous preset-name heuristic
  misclassified the fork (T-92); unit and QA contract arms cover all four cases.
- The captain-investigation guard passes a call through on an INTERNAL error with one warning instead of
  failing an unrelated tool call.
- The staging notice is self-consistent when staging returns no plan id: it now says the shell cannot be
  approved and tells the captain not to try, instead of contradicting itself. The QA case's plan-id
  parser accepts the current `plan-<17 digits>-<4-char tag>-<3-char counter>` format (it had parsed the
  previous 14-digit form and gone blind), and `session-gate.ts` emits a row warning when
  `staged && planId === ""`, so a staging call that produced no id cannot read as healthy.
- The Web DAG node legend draws the ASCII kind (`REQ|WRK|REV|FIX|INT`) under a zh-CN locale, satisfying
  the frozen `dag-edges-scroll` §F1; the task-detail body and title tooltips keep the localized kind and
  the verbatim subject. The zh-CN capture goes 17/18 → 18/18.

**Fixed — QA and evidence repairs from the same audit.**

- `bundle-lifecycle` pins `XDG_RUNTIME_DIR` and the npm caches inside its sandbox and repairs three stale
  assertions; the real lane is green again instead of passing on a stale fixture.
- The delegation-gate live arm proves `delegationGate=allow` on its released side and pins
  `agentPreset=none` in the row log, so a release cannot be confused with a missing guard.
- A `mechanical-default` side seeds NO `team.gate` and asserts `sessionGate=mechanical` plus the full
  staging contract (one notice naming a plan id, one staged slot, zero team records, `staged=1` with the
  same id), with the key's absence proved rather than assumed.
- The boulder claim cites current green evidence, and the Docker TUI lane pins `panelAutoOpen: false` in
  its profile's user layer so its pre-key control capture measures what it claims whatever the fixture
  timing.

**Changed — documentation and UI refresh.**

- The README pair carries the v0.15.0 badge and current-release line, and the capability list names
  `cordis-dev`; the user-guide pair documents the restored guards and the delegation gate's preset scope
  in §6, corrects "seven write tools" to **eight** (the canonical deny list includes `bash`), and §7 now
  names `tuiPanels` as the primary Agent Teams surface plus the attention badge, `panelAutoOpen` and the
  stateless ≥ 0.16.1 deployment.
- The `tui.md` pair's preamble target is REWRITTEN to dsh-tui **0.16.1** and points at §11.8 (the 0.14.0
  narrative is kept as history rather than bare-swapped), §11.8's "Was" cell is corrected, and both
  `packages/mpd-tui-plugin/README` halves read "adapted to 0.16.1".
- The design pair drops `mode: hard` from the `mpd-verify` config column — the guard is withdrawn and the
  key is diagnostic only — while every `mpd-tools` `writeGuard` mention stays (a different, still-shipping
  guard).
- The release also refreshes the documentation images and the three hand-authored SVGs; that capture
  work is owned by the UI-refresh lane and is recorded under `evidence/release/v0.15.0/ui-capture/`.

## v0.14.0 — DeepSeek Harness 0.2.1-rc.2 + dsh-tui 0.16.1, one shared plan→graph model, and a real-team acceptance lane

Minor release over v0.13.2, and a **BREAKING** one. The bundle now targets DeepSeek Harness
**0.2.1-rc.2** and dsh-tui **0.16.1**; the plan→graph model is computed once in the host plane and drawn
by both surfaces; and the 2026-10-10/11 guard ceremony is withdrawn, so the top-level agent holds its
tool pack directly again. A real two-member team now builds and tests a small project through the Web
composer and the TUI PTY in the Docker acceptance lane. Frozen contracts:
`.mpd/plans/harness-021-rollback.md` and `.mpd/plans/living-graph.md`; evidence is under
`evidence/harness-0.2.1/`, `evidence/living-graph/`, `evidence/docker/client-install/` and
`evidence/release/v0.14.0/`.

**Changed — the harness seam (0.2.1-rc.2).**

- The continuable spawn path is re-implemented on the 0.2.1 subagent seam (`startActivation` +
  `waitForChildren`); the removed `startContinuable` / `start` branches are gone, so a 0.2.1
  composition resolves a live member again instead of calling one the host REMOVED. The roster provider's
  advertised capability set is corrected to the four the 0.2.1 row really accepts (`agentOptions`,
  `agentPreset`, `outputSchema`, `depthLimit` — the retired `persona` / `toolFilter` are gone), and the dead `@deepseek-ai/dsh-invariants` pins under
  `packages/mpd-schemastery/harness/*/package.json` are dropped.

**Changed — preset / row parity.**

- The `mpd` preset follows the 0.2.1 `standard` row set: `time-context`, `tool-schedule` and the
  disabled `tool-plugin-manager` / `tool-plugin-market` are added, `tool-ralph` / `tool-subagent-codex` /
  `tool-subagent-claude-code` are retired, both `tool-subagent` rows drop `backgroundMode`,
  `mpd-agent-team` drops `maxPendingMessagesPerMember` (the key the 0.2.1 schema no longer declares), and the
  preset's persona prose is trimmed (below).

**Added — one shared plan→graph model (`packages/mpd-graph-core`).**

- `packages/mpd-graph-core` is the ONE implementation of the tolerant plan-markdown parser, the
  board+plan merge with its six-case report, the rank derivation moved VERBATIM out of the TUI, and one
  debounced watcher. It is a library — no cordis row, no patch entry, no dependency — and both planes
  inline it through `bun build`.
- The model is computed ONCE in the host plane: `mpd-team-core-plugin` resolves the plan with the
  core's own `resolvePlanFile`, calls `buildModel({ board, plan })`, caches per TEAM against the change
  feed's revision, and publishes the result on BOTH projections — the `mpdTeams` service
  (`graph(workspaceRoot, teamId?)`) and the `/plugins/mpd-team/state` payload (`model` +
  `tasks[].rank`, additive). The web client now derives NOTHING: its inline walk is deleted and it
  renders the served ranks, edges and ghosts, degrading to `depth` only when no model arrives. The TUI
  renders the same served model.
- Ghosts are real pictures: a node the plan declares and the board does not is drawn
  (`planned: true`, `visual: "planned"`) on both planes, and plan-only edges are drawn too. Plan-file
  edits now reach the existing change feed (`feed.notify(workspace)`), so one watcher and one channel
  refresh both surfaces instead of two independent rank derivations drifting apart.
- New gate `scripts/verify-graph-model.ts` (`bun run verify:graph`) with a hand-written oracle, a
  hard-coded golden fixture, `--fixture` / `--board --plan` / `--emit`, and a `--seed-wrong-edge`
  negative control that exits 1 naming the edge (`--self-test` 8/8). The TUI's DAG page names its rank
  provenance in three states: `derived (host)` · `served depth (host fallback)` · `local`.

**Added — a real-team acceptance lane (Web composer + TUI PTY).**

- `MPD_E2E_TEAM_PROJECT=1` makes a real two-member team build a small tested project through each
  UI's own input path: the browser lane types the prompt into the Web composer, the TUI lane types the
  same prompt into the tmux PTY. Each stages a two-member / two-task plan (T2 blocked by T1), approves,
  dispatches, waits, re-dispatches and closes both rows while the members write and test
  `team-project-web/` / `team-project-tui/`.
- `docker/lib/team-project-verdict.ts` reads the record by name + `--since` and requires every member
  raised, a resolvable dependency edge, completed tasks credited to team members, project files
  written during the step, and both the team's own test and a verifier-owned
  `sum(2, 3) === 5` assertion. It ships a 10-arm offline `--self-test`.
- `ui.teamBoard` binds to the id of the record THIS turn wrote, and the browser's live session is
  carried into the verdict. A team run must RECORD its 18 verdict rows (`missingOrNull`), so a verdict
  that never ran cannot pass by writing nothing; `--no-browser` is refused in team mode.

**Removed — the 2026-10-10/11 guard ceremony (user ruling 2026-10-17).**

- The top-level `mpd` agent holds its whole tool pack DIRECTLY again: `read`, `write`, `edit`,
  `bash`, `grep`, `glob` and `subagent` are callable with no loop armed, and steering comes from the
  persona prompt instead of hooks. The `mpd-roles` row no longer installs the captain-investigation
  guard, the delegation gate or the verification law's write guard; its boot line keeps one token per
  withdrawn capability and reports `absent` plus the reason and the knob
  (`verifyGate=absent reason=withdrawn:2026-10-17-user-ruling(verify.mode)`, likewise for
  `captain.investigation` and `delegation.gate`) — never a mode.
- The roster's read-only discipline (the eight-name deny list) and the `ask_user_question` boundary
  backstop REMAIN installed. The roster, team, verify, memory, boulder and ULW surfaces stay shipped and
  callable; they stop being mandatory.
- `team.gate` becomes OPT-IN: `resolveGateMode` now defaults to `off` (an absent key AND every unknown
  value), so the session-start gate stages nothing unless a config layer explicitly asks for
  `mechanical`.
- **Honest consequence, stated rather than implied:** removing `installVerifyGuard` also removed the
  mechanical single-git-writer denial for member sessions. That rule is PROSE from this wave on — its
  enforcement is the dispatch contract (members edit files and run gates, the captain commits) plus
  review. The `mpd_verify_*` tools and their record validator still ship and still refuse an unsupported
  PASS; the verifier seat's ENVELOPE is prose too, and the seat's blindness is no longer observed (the
  observation log was fed by the withdrawn hook).
- QA cases that asserted the old denials are RE-PURPOSED to assert the new behaviour with the reason
  written in them, never silently deleted: `skills/dsh-qa/scripts/verify-law.ts`,
  `skills/dsh-qa/scripts/delegation-gate.ts`, `skills/dsh-qa/scripts/session-start-team.ts`, the
  `mpd-ulw-plugin` gate arms, and the NEW `skills/dsh-qa/scripts/captain-full-tools.ts` (its boot-line
  arm is the discriminating evidence; its read/write/bash witness is labelled CORROBORATIVE because a
  one-shot headless boot composes no agent preset). Two stale probes were retired with their reasons on
  disk (`packages/mpd-roles-plugin/test/RETIRED-PROBES.md`,
  `packages/mpd-verify-plugin/qa/RETIRED.md`).

**Fixed — the DSH-TUI adapter declarations.**

- Six `Tui*Like` shapes now agree with the installed 0.15.0 `.d.ts` (`tuiToast`, `tuiThemes`,
  `tuiPluginStorage`, `tuiMessageObserver`, `tuiEffectLedger`, `tuiWorkspaces`), `closeScene(id)` no
  longer guards on a return value the 0.15.0 `close(): void` never produces, `probeBackendAdmission()` is
  a declared member, and `tuiPrompt` is marked PHANTOM by the adapter's `PHANTOM_SEAM_KEYS` table
  instead of reading as merely absent. The target then moved to dsh-tui **0.16.1** (the
  harness-0.2.1 release): a declaration-level comparison against 0.15.0 found nothing breaking for the
  adapter — the same fifteen `tui*` seams, the same six shapes, `close(): void` + `active.id`, the
  `tuiPanels` seam, and `tuiPrompt` still a phantom — so the pins were the whole change. The pins moved
  in eight files (both Docker lanes, the UI stack, `dsh-distribution.json`'s `host-tui` ref and
  `dsh-plugin.json`'s `compat.hosts`, stale at `0.10.1`).

**Fixed — the team plane and the live rows.**

- The team web routes resolve the workspace from the SESSION the request names (new adapter
  `workspaceRootForSession`, backed by the agent registry) instead of the dsh process cwd, which had
  made the panel render “No team in this workspace yet” beside a completed board.
- A task claimed under a member's EXECUTOR HANDLE is credited to that member in the core progress
  reader, the dispatch idle pool and the TUI projection, so a busy member no longer sits in the idle
  pool and member cards no longer read `0/0`.
- A nested failure line no longer ends the reply wait while the lead keeps working: team turns settle
  only on the final DONE (or a credential bound), with a tail capture for long transcripts. A headless
  live turn after `approve` is now bounded instead of hanging forever, and team mode keeps the headless
  arm on a single-tool probe.
- Docker live-row grading separates SKIPPED live rows from a refused run, scopes the credential-free
  WEB check to the non-live reason, and grades real WEB and TUI turns for prompt-variable failures.
- The packer ships `packages/mpd-graph-core/dist` (`INLINED_PKGS`), closing the pack-closure gap.

**Changed — docs.**

- AGENTS.md §5 rules 2/4/5 and `§13`'s verifier term describe the restored contract; the captain's
  reserved-set long form in `agent-references/verification-flow.md` is rewritten as "the captain's tool
  pack" with the withdrawn behaviour recorded as WITHDRAWN; the glossary's delegation-gate and
  verifier-envelope entries carry the same status; `seam-adapters.md` points at `PHANTOM_SEAM_KEYS`;
  `docs/feature-audit.md` (both languages) records that the host removed its `tool-ralph` row from the
  0.2.1 `standard` preset. The `dsh-liangshen` attribution sentences are GONE from both halves of every
  bilingual pair that carried them.
- The living-graph wave documents the shared model in `packages/mpd-graph-core/README.md` (EN +
  zh-CN); the team lane documents `MPD_E2E_TEAM_PROJECT`, its 18 verdict rows and the evidence paths
  in both `docker/README*.md`; and the TUI target, the seam inventory and the pin carriers are kept in
  `docs/tui.md` (EN + zh-CN).

## v0.13.2 — a patch: the npm trusted-publishing lane and the dsh-tui 0.15.0 sidebar migration re-arm

Patch release over v0.13.1: releases now stage to npm through trusted publishing, the stale-default
sidebar migration is re-armed on dsh-tui >= 0.15.0 with the CodeRabbit PR #44 repair round on top, and
the v0.13.0 / v0.13.1 release notes are recorded under `evidence/tui/dsh-tui-015/`.

**Added — CI / release automation.**

- **Releases stage to npm through trusted publishing.** `.github/workflows/publish.yml` (`228df957`)
  publishes `@mpd-dsh/mpd` releases from CI via OIDC trusted publishing instead of a long-lived token;
  the probe, spec census and gate sweep are recorded under `evidence/tui/dsh-tui-015/npm-publish/`.

**Changed — docs / evidence.**

- The published GitHub Release notes for v0.13.0 and v0.13.1 are recorded bilingual and evidence-linked
  (`evidence/tui/dsh-tui-015/RELEASE-v0.13.0.md` and `RELEASE-v0.13.1.md`) (`e7f04bc1`).

**Fixed — the TUI sidebar migration.**

- **The stale-default sidebar migration is re-armed on dsh-tui >= 0.15.0.** `47bd0c80` restores the
  migration that rewrites a stale persisted default on the 0.15.0 host, and `fa7e37ea` lands the
  CodeRabbit PR #44 repair round (five findings) on top; the migration suite
  `packages/mpd-tui-adapter-plugin/test/panel-enable-migration.test.ts` covers both.

## v0.13.1 — the review pass: team-plane authorization, docker lane honesty, and the QA install path

Patch release answering all fifteen CodeRabbit findings on the v0.13.0 PR (#42), blind-verified PASS at
the fix revision (`rec-20261015T071509-834da8`). Triage and lane reports:
`evidence/tui/dsh-tui-015/coderabbit/`.

**Fixed — security / authorization (four Major, CWE-862 / CWE-863 plus two integrity defects).**

- **The live append verbs now require Lead authorization.** `agent_teams_plan`'s `add_member` and
  `create_task` append to a LIVE approved record only for the team's Lead; a roster member's attempt is
  refused with a reason and leaves the record byte-unchanged (the review's literal
  `recordNamesLead(sessionId, …lineage)` patch would have stayed bypassable through the lineage shape —
  the shipped guard narrows the ancestry, and an arm proves that shape is refused).
- **Lineage no longer identifies a roster member.** A member whose `parentSession` is the Lead can no
  longer inherit the Lead's close override; a forked/resumed captain still heals, and a delegation child
  is still refused.
- **The mailbox summary is scoped by team identity.** `send` stamps the resolved `teamId` on each mail
  record and the summary filters on that stamp, instead of member ids/names that repeat across teams
  (every team mints `M1`, `M2`, …); unstamped legacy rows are excluded from `scope:"team"` and reported
  as a count.
- **The archive/reap rule is keyed by the record's own `planId`**, stamped at approval, instead of
  Lead + name — a discarded retry plan can no longer reap a LIVE team. Records that predate the field
  are never archive-reaped (stated migration rule).

**Fixed — the Docker lane's own honesty.**

- `BROWSER_INSTALL` is reset before the mirror retry, so a SUCCESSFUL retry is no longer reported as
  unavailable (the retry used to keep the first attempt's exit code).
- The reply verdict subtracts the pre-send capture, so a STALE failure panel can no longer bind a
  credential bound before the current turn renders; two self-test arms pin both directions.
- Step 01b's tarball probe falls back to the mirror's metadata AND tarball before settling, so a
  registry whose metadata answers while its tarballs blackhole no longer passes the probe and stalls
  the install.
- The owed-cases step's budget story is stated with the shipped numbers (warm-cache 70.8–113.1 s over
  three green runs, the case's 1800 s install budget, the runner's 2400 s per-case ceiling).

**Fixed — the QA lane's staged install.**

- The `mcp-call` case installs the staged pack NON-LINKED (`--install-links` plus `--legacy-peer-deps`,
  the peer semantics a real profile has): a linked `file:` dependency never materialized the pack's OWN
  closure, so the ast-grep launcher resolved neither `@ast-grep/cli` nor `cclsp`. Both arms now share
  one warm npm cache (measured 70.8–113.1 s, from 1037 s cold) and the lane passes.
- Six smaller findings in the TUI QA cases (stale headers, an unrestored negative control, a stale pane
  width, fresh-session preference, dependency version gating) are fixed.

**Reported, not fixed here — a host-side product finding.** Any profile whose `node_modules` carries a
second copy of the harness core is boot-fatal through a duplicate `send_message` tool registration,
because `@deepseek-ai/dsh-scope` keys scopes by a module-local `Symbol`. Reproduced with the stack at
`evidence/tui/dsh-tui-015/coderabbit/skills3/collision/`; the lane avoids it by keeping peer
auto-install off, which is what a real dsh profile does.

**Bounds.** The five NITs the verifying seat recorded (an evidence-prose miscount, two QA self-test
summary/arm-name clarity items, the `agent_teams_mail` tool description not yet naming the team scope,
and a coverage note on the boot-fatal peer configuration) are recorded as follow-up candidates rather
than edited after the verdict, so the verified revision is the merged revision.

## v0.13.0 — two host adaptations and a leaner captain: dsh-tui 0.15.0, live team surfaces, the MIT re-source, the win32 band, and the keeper that knows when to stand down

This entry covers the FULL delta since v0.12.0 (user-mandated): two DSH-TUI adaptation waves (0.14.0
then 0.15.0), the de-vendor/re-source chapter, the delegation and question-guard hardware, the win32
compatibility band, the live team surfaces, the model-route repairs, and this wave's three functional
clauses (the keeper re-spec, the decision-events grant flow, the 0-task DAG fix) plus the team
dispatch guards.

**Changed — the DSH-TUI edition moved two host releases, and both were carrier moves plus
user-visible repairs.**

- **Adapted to `@deepseek-harness-tui/dsh-tui` 0.14.0, then 0.15.0.** Both moves left the fifteen
  plugin-facing `ctx.tui*` seams untouched (0.14.0: byte-identical; 0.15.0: additive-only `.d.ts`
  declarations — `applyConfiguredSidePanelPanels`/`applySidePanelPanelsFromSettings` on `panels`,
  `probeBackendAdmission` on `plugin-host`), so neither needed an adapter seam change. 0.14.0 brought
  the eighth builtin panel (`btw`) and a carousel `PanelBar` that stopped painting icons; **0.15.0
  paints icons again** (an inactive tab draws `tab.icon ?? <title's first character> ?? '?'` plus the
  unread count — re-measured, see `docs/tui.md` §11.7). The version pin moved in every carrier both
  times (`docker/**`, `dsh-distribution.json`'s `host-tui` ref, the seven QA carriers, the remedy
  header, both `docker/README*`); `MPD_E2E_DSH_VERSION` never moved (the harness peer range is
  unchanged), and `dsh-plugin.json`'s `compat.hosts` keeps the 0.10.1 admission measurement.
- **The sidebar collapsed to TWO MPD pages** (0.14.0 wave, user clauses 「DAG页作为MPD面板」 and
  「把MPD与Workmate两个panel扔到侧边栏上去」): the rich `MPD` page (`❖`, the host's curated subagent
  rows above the DAG page's own frame) and `MPD workmate` (`⬢`); the standalone `dag` page's
  registration is gone with no route, picker entry or `⤢` left as a dead end, and the page's own `⤢`
  opens the RICH team scene. The two pages later gained **independent on/off switches** and then
  **`/settings` CHECKBOXES** bridged to `<workspace>/.mpd/mpd.jsonc`.
- **The enable-list keeper evolved twice.** The 0.14.0 wave made it FEED-FIRST (the host's own
  `subscribeSidePanelPanels` subscription repairs a config-mirror wipe as it happens; the bounded
  ladder survives as the degrade path; a provably-dead past id is pruned in a prune-only write before
  the stand-down). **This wave re-specs it onto the host's native self-heal (C2, user-mandated)**:
  from 0.15.0 the host itself unions registered ids back into the enable CSV and records explicit
  `/settings` removals session-wide, so the keeper now detects the host version through the adapter's
  `readHostPackageVersion` and on `>= 0.15.0` **stands down before any write path — no feed, no
  ladder, zero writes**, with one log line and an observe-only belt that watches the first host apply;
  an empty, unparseable or older version keeps the 0.14 behaviour byte-for-byte.
- **The recorded panel-id set carries PROVENANCE on both sides** (a unit-test run had poisoned it with
  impossible `act0:*` ids): the recorder refuses a record it cannot trace to an installed host package
  and a read-back, and `scripts/mpd-tui-panels.ts` refuses a provenance-less record by name, never
  drops the host's builtins, never guesses a residual, and restores only what the user asked for.
- **The corpus, the personas and the cores are OURS now (the MIT re-source + de-vendor waves).** The
  served skill corpus is re-sourced from the same author's `lazycodex` under MIT; the 11 roster
  personas are re-sourced from permissively licensed public agent prompts; the last vendored cores and
  MCP servers are replaced — `ast-grep` is our own MCP server, the language-server bootstrap for ~40
  languages is restored as our code, the remaining servers are declared npm dependencies behind thin
  launchers — and the vendored `agent-teams` body is deleted outright (harness 0.1.7's official Agent
  Teams plugin replaced it). The repository is **MIT** (`LICENSE.md`, `LICENSE-NOTICES.md` carries the
  per-component declarations), and `VENDOR_LOCK.json` now fingerprints the bytes this repository SHIPS
  (historical provenance recorded, never re-fetched).
- **The model-route plumbing.** The saved `teamModels` route reaches the one-shot spawn paths; **a
  model that declares no reasoning effort is sent none** instead of failing; the model config
  **live-refreshes in-process** and a per-agent route table (`agentRoutes`) landed with it.
- **A team with ZERO tasks renders as a team (C6, the user-reported defect).** `dagPageOf` used to
  discard a resolved team's identity the moment its board was empty, so a live six-member team painted
  one dim "no team" line; the MPD panel now draws the header facts, a one-line roster and the
  `agent_teams_plan` hint for every resolved team, session-scoped and workspace-fallback alike.

**Added.**

- **Live team surfaces.** `mpd-team-core` publishes team changes (subscribe + SSE); the Web team view
  follows the feed; the TUI draws **THIS session's** team live (session scoping with the three-state
  honesty rule — `no team in this session`, the marked `workspace-level` fallback — and the change
  feed as the re-render). The Docker lane accepts a caller-supplied live prompt, and a nightly
  key-less real-machine CI lane runs the acceptance grading.
- **Delegation became hardware.** A mechanical gate denies bare `subagent`/`subagent_fork`/`workflow`
  for the sessions a knob covers; the captain predicate recognises the SEEDED FORK (the user's own
  session is the captain, never a preset name); read-only spawns tolerate harness-rejected deny names
  (pruning exactly the names the harness reports unknown, one logged retry); and reconnaissance is
  DELEGATED from the captain (source reads are an Explorer/Researcher job).
- **The `ask_user_question` guard.** A pre-dispatch guard plus a prompt-construction rule plus an
  occurrence audit: every question item carries a non-empty id and a non-empty options array whose
  every entry carries a label — no free-text question reaches the panel.
- **Team dispatch guards (C7, this wave).** The team plane's dispatch pass refuses cross-team pairings
  and write-task-on-read-only-member pairings in the pure decision, and the refusal sentences are
  user-visible in the dispatch report (`refused a CROSS-TEAM pairing: …`, `was passed over by a
  dispatch guard (…)`) — a skipped task always carries its reason. Pinned by
  `packages/mpd-team-core-plugin/test/dispatch-guard.test.ts`.
- **The decision-events grant flow, documented and activatable (C3', this wave).** The four
  `session.*.intercept` declarations in `dsh-plugin.json` map one-to-one onto the host's
  `~/.dsh-tui/extension-grants.json` grant rows; `docs/tui.md` §11.7 documents how to grant, what it
  enables and the fail-closed posture (a malformed file reads as empty, a legacy bare-string rule
  never authorizes, admission re-reads per operation).
- **Restored capabilities that the vendored era lost**: the four-lane review panel skill
  (`review-work`), the hashline conservative fuzzy-repair pass (our own implementation), and the
  language-server bootstrap above.
- **Windows-first polish**: PowerShell twins for the `data-scientist` and `programming` skill scripts,
  a shell-portable `evidence:mount`, `tmpdir()` fixtures instead of hard-coded `/tmp` paths, and
  long-path-safe evidence naming.
- `@dsh-std/sdk` is a declared dependency (documented adapter-dsh self-install), and the distribution
  READMEs point at `dsh-distribution.json`.

**Fixed.**

- **The win32 band (19 arms, one production defect).** Every ESM import in the swept band hands the
  loader a file URL; the MCP launchers stop passing absolute Windows paths to `node`; the side-panel
  remedy runs on win32; doc-path spelling stays POSIX with backslashes preserved; checkout forces LF
  so the byte gates hold; the sidebar lane runs on Windows.
- **Sidebar defects**: the accumulating-legend defect (two React children shared one key, rendering
  one extra legend row per click — the key is the row's position now); the dots/scroll/panels
  lifecycle; the stale `sidePanel` pin heals and the MPD panel's sections are labelled; wheel
  direction has ONE normalisation point behind the `tui.wheelInvert` knob.
- **Captain scope**: the captain's behavioural rules are scoped to the `mpd` preset (a seeded fork
  with a different preset no longer inherits them by name), and the closed-hypothesis bullet respects
  the reconnaissance guard.
- **QA honesty**: the evidence reader decodes session-store v4 and honours `isError`; the model stub
  speaks DeepSeek Messages; the acceptance lane's rows became measurements with working negative
  controls, stages the pinned toolchain, and its registry selection actually takes effect.

**Removed.**

- The vendored `agent-teams` body (with its adapter facade, counted bypass inventory and `mpd-delta`
  registry), the vendored MCP servers, the SUL-annotated cores, and the pre-vendoring snapshot trees
  — nothing in the live tree reads, copies or fingerprints anything outside this repository.
- The **Security Policy** and every reference to it (the private-reporting guidance that points at
  GitHub's Security tab stays), and the tautological rank tests in the delegation-gate suite.

**Evidence.** This wave's host measurements are frozen at
[`evidence/tui/dsh-tui-015/host-diff/`](./evidence/tui/dsh-tui-015/host-diff/) (`FACTS.md` is the
committed record; the two npm tarballs it measures are third-party bytes and are NOT committed — its
header carries the download and unpack commands that reproduce `a/` (0.14.0) and `b/` (0.15.0) beside
it); the unit band at the docs revision reads 74 pass / 0 fail
(`packages/mpd-tui-adapter-plugin`) and 482 pass / 0 fail (`packages/mpd-tui-plugin`); the sandbox
lanes and the Docker dual-mode lane land under `evidence/tui/**` with the release sweep. Per-wave
records for the merged intermediate waves live under `evidence/**` where each PR cited them.

## v0.12.0 — the product page, and one bundle on two surfaces

### `README.md` becomes a product page, and the manual moves to the user guide

**Changed.**

- **The root README is rebuilt as a product page** in the shape the `dsh-tui` project's README uses:
  a language switch, three short paragraphs, a hero capture of the running product, `Features`,
  `Install`, `Quick start`, `Usage`, **`Status and known limitations`**, the documentation index, and
  the provenance/license sections. It was 68 524 B of manual; it is 18 429 B, and the long form lives
  where a long form belongs — [`docs/user-guide.md`](./docs/user-guide.md) (57 770 B, with its
  `zh-CN` twin), which already existed and is why **no `docs/manual.md` was created**: a second copy
  would have been a third overlapping document. `README.zh-CN.md` is the zh-CN twin and is updated
  in the SAME change, as the language policy requires.
- **No section of the old manual was lost.** Every `##`-level section of the pre-wave README maps to
  an existing home — a RETAINED section of the new page, or a named section of the user guide, the
  design document or the parity ledger. The per-section table is
  [`evidence/docs/readme-0.12.0/README-section-map.md`](./evidence/docs/readme-0.12.0/README-section-map.md),
  and the three pieces that existed nowhere else were given a home in this wave: the **MCP
  literal-call recipes** (user guide §13.11, new), the **two symptom rows** for a missing
  `comment-checker` binary and a silent CodeGraph (user guide §11), and the **roster sizing
  guidance** (user guide §4).
- **The dual-surface story is the spine of both files.** A `Web | TUI` comparison table sits in the
  top half of the page: one row per concrete surface — the team roster, the task graph, the watchdog
  banner, plan approval, the workmate library, the settings card, the terminal status line — with the
  Web column, the TUI column, and a parity column. **Every parity claim is one the existing ledger
  already records**, and the rows that are *not* at parity are the ledger's own open deviations,
  named in the table rather than smoothed over. [`docs/tui-parity.md`](./docs/tui-parity.md) stays
  the authority; the README now points at it in the sentence right under the table.
- Long-form content is reachable from the README through `docs/user-guide.md`, `docs/index.md`, the
  design document and the parity ledger; the sections the README used to carry that had no other home
  were moved into `docs/user-guide.md` rather than dropped (see *Content preservation* below).

**Added.**

- **A real screenshot set, captured on a real machine and cropped to THIS bundle's surfaces.** The
  README's images are produced by the Docker UI lane under [`docker/ui/`](./docker/ui/):
  - the **Web** tiles by headless Chromium driving the real app, captured as tight crops around the
    bundle's own Team view, settings card, preset card and plugin row rather than as full-window
    frames of the harness chrome;
  - the **DSH-TUI** tiles by rasterizing the **ANSI byte stream the real TUI emitted on a real PTY**
    (`tmux capture-pane -e`, which carries the TUI's own colours) at the character grid tmux computed
    — previously the TUI was only ever captured as plain text, and the repository shipped **zero**
    terminal images;
  - a paired **hero** composite showing the same bundle on both surfaces side by side;
  - both sets in **English and zh-CN**, so the Chinese README does not show an English app.
- **The images have a stated provenance**, not just a directory: see
  [`evidence/docs/readme-0.12.0/image-provenance.md`](./evidence/docs/readme-0.12.0/image-provenance.md).
  It records the exact method, the fixture that makes every surface render populated, and — stated
  rather than implied — that the terminal tiles' PAGE BACKGROUND is the lane's choice because the TUI
  deliberately never paints one; every foreground colour comes from the byte stream.
  It also records three dead ends a future lane must not re-pay for: this image's X server accepts a
  connection and never answers (`import`, `xwd` and `xdpyinfo` all return exit 124 with zero bytes);
  `xterm -sb 0` is invalid (`-sb` is a boolean, so the `0` becomes the shell argument); and
  `pkill -f <pattern>` self-matches the calling shell.
- `docker/ui/` gains the capture steps that produce the set, so the images are REPRODUCIBLE from the
  tree instead of being hand-taken artifacts. The lane stays an INSPECTION harness: it holds the two
  surfaces open and asserts nothing about the product.

**Fixed — a marker that was not unique to its surface.** The terminal capture gates every scene on a
marker read out of the live pane. The marker first chosen for the team scene — the fixture's team
name — is ALSO printed by the chat screen's keyed status line, so one capture fired on the chat
screen and produced an image of the wrong surface. The shipped tiles were each confirmed by looking
at them; the lesson (a readiness marker must be unique to the surface it gates) is recorded in the
lane's own comments so the next lane inherits it rather than rediscovering it.

**Fixed — a Docker-lane assertion that had been stale for four hours, found by this wave's release
sweep.** `node scripts/docker-e2e.ts --mode source --require-docker` failed 2 of its 94 assertions
(`tui.teamGraphContent` and the abort it caused). It is **not** this wave's doing: the same two arms
fail identically when the same lane is run against the PRE-wave commit, and the mechanism is that
commit `6fdfc012` (12:39 UTC) froze clause AC1 — every node reads `<marker> <id>` and nothing else,
with the subject moved into the pinned detail body — while the lane still asserted the OLD drawing
shape. The last green lane run was 10:58 UTC; nobody re-ran it in between. The arm is repaired to
assert what the contract now says, and strengthened while it was open: the expected ids are read out
of the RECORD the lane itself wrote rather than hard-coded, each id must appear as a NODE LABEL
(which a detail row cannot satisfy), and the record's own subject is asserted where AC1 moved it.
The differential experiment, and the two plausible environment hypotheses it falsifies, are recorded
in [`evidence/docker/lane-staleness/tui-teamGraphContent.md`](./evidence/docker/lane-staleness/tui-teamGraphContent.md).

**A second, WORSE defect found in the same file: an assertion that proved nothing.**
`tui.teamGraphDrawn` claimed to prove the DAG boxes were drawn, but it matched the square corners
`┌ ┐ └ ┘` — and the boxes have been ROUNDED (`╭ ╮ ╰ ╯`) since the same wave. Measured on the lane's
own pane: the square corners appear exactly ONCE each, on the scene FRAME, while the rounded ones
appear three times each, one set per box. So the arm passed on frame chrome and **stayed green with
every box deleted**. It now counts the rounded corners against the record's own task count. The
vacuity is demonstrated rather than asserted: on one pane with the `T2` box removed, the new arm
answers `false` (`corners=╭2 ╮2 ╰2 ╯2 tasksFromRecord=3`) while the OLD arm on that same pane still
answers `true` — and three further mutations (frame-only, a record with one more task than the pane
draws, a pane re-drawn with the pre-wave square corners) flip the new arm while leaving the old one
green. Both graph arms now read their expected values out of the record the lane writes, and both
report measured values (`corners=╭3 ╮3 ╰3 ╯3 tasksFromRecord=3`; `ids=T1,T2,T3 fromRecord=3
labelsExpected=3 missing=[none] pinnedFocus=T1 detail=[T1 · requirement · freeze the contract]`)
instead of the literal strings they used to carry.

**Removed.**

- **The five full-window `docs/assets/images/web-ui-*.png` captures are gone** (476 KB). The new set
  supersedes them: each of the five showed the harness chrome around the part that mattered, and the
  product page now shows the bundle's own surfaces, cropped. Nothing is lost — the raw full-window
  frames stay tracked under `docker/ui/out/shots/` and the deleted files remain in this file's own
  git history. `assets/images/` is a CURATED set documented by `docs/index.md`, so leaving five
  files no table described was rot rather than a safety net.

**Declared bounds (named, not silent).**

- The Web tiles are Chromium at a fixed viewport; a different browser size lays out differently. The
  terminal tiles are one terminal emulator's rendering of the same bytes. The claim is the **facts on
  screen**, not pixel identity — and the README says so in its own *Status and known limitations*.
- The three authored SVG diagrams (`architecture`, `ulw-loop`, `team-lifecycle`) no longer sit in the
  README; they remain in this repository, are still rendered by `docs/index.md`, and are linked from
  the README's documentation index through the documents that own them.

### The vendored `dsh-agent-teams` body is DELETED, and what still ships has moved

**Removed.**

- **`packages/mpd-agent-teams-plugin/**` — 768 files, `_deps/` included — is GONE.** The body had
  already been retired from the composition in 0.1.7 (no loader row mounted it); this wave removes the
  code. Nothing in the tree reads, imports, patches, fingerprints or copies it any more: the whole
  `_deps/` runtime closure, the `agent_teams_*` tools, the prebuilt client sources under `lib/client/`,
  the `self-fix-tests/` suite and the delta registry (`agent-references/agent-teams-deltas.md`) went
  with it, together with the three scripts that existed only to vendor, patch and reclaim it
  (`scripts/vendor-agent-teams.ts`, `scripts/patch-agent-teams-fixes.ts`,
  `scripts/patch-agent-teams-client.ts`, plus `scripts/reclaim-staged-teams.ts` and the ambient shim
  `scripts/lib/vendored-agent-teams.d.ts`).

**Added.**

- **`packages/mpd-schemastery/` — the mpd-owned home of the two pieces the shipped product still
  uses.** `lib/` carries the schemastery validator (the `Config` schema of four SHIPPED plugins), its
  `cosmokit` dependency and the type declarations — including the GLOBAL `Schemastery<T>` interface
  `export const Config: Schemastery<Config>` relies on, which is why the package ships a manifest with
  `exports.types`. `harness/` carries the six DSH framework modules (`cordis`, `dsh-tools`, `dsh-llm`,
  `dsh-session`, `dsh-scope`, `dsh-timeout`) that four TEST files drive directly — they need a real
  dispatcher and a real harness validator, not a double. The eight-file closure is self-contained: no
  network, no new npm dependency, and `cordis`-family `devDependencies` were refused because
  `verify-plugin-manifest` forbids them by name. Both upstream MIT notices are reproduced in
  `packages/mpd-schemastery/LICENSE`.
- **`packages/mpd-bundle-plugin/adopted/agent-teams-client.js`** — the adopted browser bundle (the
  0.1.14 build) and its source map, moved to the bundle package that embeds them. The committed
  `packages/mpd-bundle-plugin/client.js` was rebuilt from the new path and differs from the previous
  bytes by exactly one line and twelve bytes (the `sourceMappingURL` now names the relocated file).
- `docs/independence.md` §5, the pinned-debt entry, is **CLOSED** with the measurement that closed it.

**Changed.**

- The migrated surfaces were re-pointed in the same commit as the deletion: `tsconfig.json` (the
  adopted-suite `exclude` entries are gone), `bun.lock` (one workspace entry swapped),
  `scripts/{pack-mpd,verify-pack-closure,verify-dist-fresh,verify-docs-parity,verify-comment-coverage,install-profile,build-mpd-client}.ts`,
  `docker/**`, the cross-package coupling inventory, the no-terminal-writes band and the watchdog test
  suite.
- `package.json`'s description now reads *upstream reference … historical, no synchronisation owed*.

**Declared bounds (named, not silent).**

- The `verify-docs-parity` derived-value rule (delta range + region count) and its `EXEMPT_PROVENANCE`
  map are VACUOUS in the live tree — they are exercised only by the gate's own `--self-test` fixtures,
  and every run PRINTS that fact instead of passing silently.
- The `mpd-team-watchdog-plugin` fault-injection fixture
  (`test/fixtures/inject.ts`) was deleted with the body it drove; the QA cases reading it are retired by
  the wave's `skills/**` writer.
- The workmate persona-injection hook lived in the deleted body's `memberPersona()`; automatic
  injection into team members no longer fires (see `packages/mpd-workmate-plugin/README.md`).

### DSH-TUI 0.13.0: the sidebar panel seam, and a `Ctrl+A` that is now version-gated

**Changed.**

- **The DSH-TUI edition is adapted to `@deepseek-harness-tui/dsh-tui` 0.13.0, and the adapter adopted
  the release's new sidebar panel seam as the FIFTEENTH `tui*` seam.** 0.13.0 adds `ctx.tuiPanels` (host
  row `dsh-tui-panels`, export `@deepseek-harness-tui/dsh-tui/panels`) and renames the host's own
  `dsh-ecosystem-spec/` directory to `tui-profile/`; the move touched every carrier in one wave — the
  global package and the `dsh-tui` profile, the distribution pin (`dsh-distribution.json`'s `host-tui`
  ref is `pkg:npm/@deepseek-harness-tui/dsh-tui@0.13.0` now) and the QA host spec (`docker/tui-lane.sh`,
  `docker/entrypoint.sh`, `skills/dsh-qa/scripts/tui-mount.ts`'s `TUI_HOST_SPEC`,
  `skills/dsh-qa/scripts/install-dependencies.ts`'s remedy, all defaulting to `0.13.0`).
  `TUI_SEAMS.panels` is bound, probed and degraded like every other seam, and
  `packages/mpd-tui-plugin/src/panel.ts` registers ONE right-sidebar panel whose body is the MERGED view
  — the host's curated subagent snapshot rows first, then the MPD dependency DAG — under a FROZEN
  descriptor: slug `team`, title `MPD`, `minColumns` 32, `order` 10, and **no** `compact`, because
  0.13.0 validates and stores a descriptor's `compact` slot but does not mount its render slot, so
  declaring one would claim a surface that cannot render. The final panel id is DISCOVERED from the
  host's own `list()` read-back (measured `act1:team`), never composed. `alt+a` and the new `/mpd panel`
  subcommand route through `tuiPanels.open()` while the seam is bound and FALL BACK to the existing
  full-screen merged scene (`mpd-tui-subagents`) on any refusal — the one-open-per-plugin-per-5000 ms
  rate limit, an id the host no longer owns, or no live panel consumer — never a silent no-op. The
  legacy `Ctrl+A` host-input takeover is now VERSION-GATED: on a host that offers the panel seam it
  stays INERT and `Ctrl+A` keeps the host's own dashboard meaning, while a host WITHOUT the seam keeps
  the old arming rule (`tui.dashboardKey` on and the workspace team holding ≥1 task); `tui.dashboardKey`
  stays in the config schema and the `/settings` row, documented as meaningful on OLD hosts only.
  `docs/tui.md` and `docs/tui.zh-CN.md` carry all of it in both languages — including a new §11.3
  amendment, with the 0.12.0-era sentences kept readable as history rather than silently rewritten.
  Real-PTY evidence on 0.13.0: mount lane PASS (`evidence/tui/lanes/2026-10-06T10-27-42.389Z/`), the
  surfaces lane with 7 of its 8 surfaces rendered — status line, `/mpd` completion, the `/mpd workmates`
  command, the sidebar panel registration + open, the board scene, the `/settings` section with its
  disclosure, and the managed dialog — with its negative control red as required
  (`…/2026-10-06T10-27-53.571Z/`), and the `Ctrl+A` lane PASS (`…/2026-10-06T10-28-57.807Z/`); the full
  lane report is `evidence/tui/lane-repair/013-20261006T102742Z/TUI-013-LANE-REPORT.md`. **The bounds are
  stated, not glossed:** (a) the panel's BODY is not observable in a tmux pane capture on this host — a
  320×50 capture was byte-identical before and after a host-ACCEPTED open, so the lane proves
  registration + `open()` + the discovered id, NOT a render (recorded as `panelBodyBound`); (b)
  `tuiRenderers` is still MISSING — the surfaces lane exits 1 on that required surface — a pre-existing
  structural gap already declared in `evidence/tui/EVIDENCE-INDEX.md`, not caused by this wave; (c) no
  0.12.0 PTY arm was obtained in this wave (a clean 0.12.0 sandbox needs `dsh plugin add`, blocked here
  by the read-only pnpm store lock, and the fixture that exists is a mixed-version composition that
  never reaches a chat screen), so the old-host arming path rests on unit arms — `takeoverArmed` in
  `packages/mpd-tui-plugin/test/panel.test.ts` (16 pass / 0 fail on this revision) together with BOTH
  version-gate arms in `packages/mpd-tui-plugin/test/plugin.test.ts` ("the contact stays INERT" and
  "the contact arms", green in the canonical per-package run `bun test packages/mpd-tui-plugin` =
  220 pass / 0 fail; only the explicit FILE-filtered form cannot load them, on a pre-existing vendored
  `_deps` module-resolution error in the retired adopted plugin).

**Changed.**

- **The session-start complexity gate's contract is written down where the model reads it.** The gate
  has been MECHANICAL since the plan plane landed: a trigger STAGES an APPROVABLE PLAN SHELL through
  the `agent_teams_plan` tool (0 members, 0 tasks) and injects ONE notice naming the returned plan id —
  NOTHING is spawned and the plan is INERT until the captain extends it (`add_member` / `create_task`)
  and approves it — while `team.gate` in `mpd.jsonc` selects `mechanical` (the default) | `advisory` |
  `off`. The shipped `mpd` preset, `AGENTS.md` §1, the `mpd-roles-plugin` README pair and the
  `mpd_config_get` consumed-keys list all still described the retired advisory-only behaviour; they now
  state the mechanical contract, the advisory fallback (the ONE notice then says `NO team was staged`),
  and the notice marker `[AgentTeams] Session-start team rule`. The sentence that an explicit `team:` /
  `!team` request was merely "routed to team mode" is gone — such a request now stages the shell too
  (signal A) and has its marker CONSUMED from the goal text. A new drift guard in
  `packages/mpd-roles-plugin/test/team-plane.test.ts` pins that preset text, so the prompt and the
  implementation can no longer diverge silently.
- **Signal D reads an ACTIVE boulder, not a plan file.** The retired probe ("some `.mpd/plans/*.md`
  exists") measurably fired in EVERY session of this workspace, because one plan file outlives the work
  that produced it. D now means an ACTIVE boulder work for the workspace (`status: "active"` in
  `.mpd/boulder.json`), and a plan FILE alone is not a signal.

**Fixed.**

- **The TUI plan scene's approval path is documented as PRESENT again.** The pane has carried the
  typed-phrase gate since W6 — type the exact phrase the pane serves (`approve plan-…`) and press
  `Ctrl+X`, `Ctrl+D` twice within 10 s to discard, `Ctrl+R` to re-read — and it now really acts: the
  action is an `agent_teams_plan {action:"approve"|"delete"}` call carrying the LIVE agent resolved
  from the adapter's own registry (`liveAgent(sessionId)`, else a live entry whose own `session.id`
  matches, else the ONE live agent when the scene carries no id). A caller that cannot be resolved
  REFUSES before calling anything; the live hop on a real TUI host is not yet falsified.
  `packages/mpd-tui-plugin/README.md`, `docs/tui.md` and their `*.zh-CN.md` twins said the approval
  flow was gone; they now state what is true, refusal path included.
- **`docs/design.md` no longer counts `dsh-better-sidebar` among the bundle's runtime
  `dependencies`.** It is an optional peer (+ a `devDependency`) the bundle deliberately does not
  install, and its ABSENCE is a normal, intended composition. Without it the SAME two bodies register
  into the harness's own right sidebar (the Team tab — which lists the WORKSPACE's teams for a session
  that has none — and the Workmate library), and that is the surface which must work; the old text
  promised one warning and "no surface outside the sidebar".

### DSH-TUI 0.14.0: fifteen unchanged seams, an eight-builtin panel bar, and a sidebar that carries two MPD pages

**Changed.**

- **The DSH-TUI edition is adapted to `@deepseek-harness-tui/dsh-tui` 0.14.0, and the adaptation needed
  NO adapter code change for the seam surface.** MEASURED on the installed tree: the fifteen
  plugin-facing `ctx.tui*` seam modules and their declarations under the host's
  `lib/types/dsh-adapter/` (`panels`, `scenes`, `status`, `renderers`, `settings-sections`,
  `shortcuts`, `dialogs`, `command-trees`, `plugin-host`, `toast`, `themes`, `plugin-storage`,
  `message-observer`, `effect-ledger`, `workspaces`, each `.js` + `.d.ts`) are **byte-identical** to
  0.13.0, there is no sixteenth seam, and the harness `peerDependencies` lists still end at
  `0.2.0-rc.2` — so `MPD_E2E_DSH_VERSION` does not move. The release's OWN additions are named because
  a reader meets them on the host: the **Claude backend peer** (`@anthropic-ai/claude-agent-sdk`
  0.3.287, the one peer the release adds), the **`ws` runtime dependency** (`^8.21.3`, absent at
  0.13.0), an **eighth** builtin sidebar panel (`btw`) and the rewritten `PanelBar` below.
- **The host's default enable CSV grew from three builtins to eight, and the bundle's own test now
  pins the INVARIANT rather than a literal.** `DEFAULT_SIDE_PANEL_IDS` is
  `todo,jobs,agents,info,trajectory,workspace,btw,companion` on the installed 0.14.0
  (`lib/types/tuiDisplayPrefs.js`), where 0.13.0 carried `todo,jobs,agents`. The two arms that pinned
  the three-id literal — and therefore reddened when the HOST grew — now assert what the clause is
  for: nothing of ours appears in that default, and every id in it passes the host's own
  `SIDE_PANEL_ID_PATTERN`. The file's premise is that it re-judges itself when the installed host
  changes, so a new literal (old or new) would reintroduce the same defect. Measured on this revision:
  `bun test ./packages/mpd-tui-plugin ./packages/mpd-tui-adapter-plugin` = **469 pass / 0 fail**, and
  repo-wide the wave's verification record `rec-20261008T030715-f1a2ad` reads **1632 pass / 3 skip /
  2 fail** — the two reds are the declared environment defects, down from the contract's pre-wave
  1615 / 3 / 4.
- **`PanelBar` no longer paints a plugin's declared icon — a HOST fact, and the bundle's icon arm
  follows it.** `components/sidePanel/PanelBar.js` is a carousel on 0.14.0: the active tab's title is
  centred, every other tab is one `○` (`●` with a badge) dot placed by a computed pitch, and the file
  carries no `icon` reference at all (`grep -c icon …/PanelBar.js` = **0**). An `icon` is still
  REQUIRED by the host's validator and still declared by every MPD descriptor (an icon that is not
  exactly one cell is a refusal); it is simply no longer drawn. The collision set read from the host's
  own `builtinPanels.js` is now **eight** icons — `≡ ▸ ◆ ⓘ ∿ ⌗ ? ♥`, the new one being `?` for `btw`.
- **The `⤢` bound is re-measured on 0.14.0 and still holds.** `dsh-adapter/panels.js` still freezes a
  plugin definition to `{id, title, icon, order, minColumns, source, pluginId, mountPolicy, component,
  compact}` with **no `capabilities`**, while `components/sidePanel/SidePanelColumn.js`'s `canExpand`
  reads `activeEntry?.definition.capabilities?.fullscreen === true`, so the host's own `⤢` remains
  unreachable for a plugin panel and `capabilities` stays undeclared — a dead button is not shipped.
  MPD's own control is what opens its full-screen surface, and that surface carries the page's same
  rich appearance.
- **The 0.14.0 pin moved on every carrier that names the release, in one wave**: `docker/**` (both
  `MPD_E2E_TUI_VERSION` defaults in `docker-compose.yml`, the same key in `docker/ui/docker-compose.yml`,
  `docker/entrypoint.sh`'s `TUI_VERSION`, `docker/ui/entrypoint.sh`'s two `MPD_UI_TUI_VERSION` defaults,
  `docker/tui-lane.sh`'s `TUI_VERSION` and its `PREF_WRITER` probe string), the distribution
  descriptor's `host-tui` ref (`dsh-distribution.json` is
  `pkg:npm/@deepseek-harness-tui/dsh-tui@0.14.0` now) and the seven QA carriers under
  `skills/dsh-qa/scripts/**`. **Two carriers deliberately did NOT move**: `MPD_E2E_DSH_VERSION` keeps its
  `0.2.0-rc.2` default, because the harness peer range is unchanged; and `dsh-plugin.json`'s
  `compat.hosts` stays at `@deepseek-harness-tui/dsh-tui@0.10.1`, because that field records the
  **0.10.1 admission measurement** the bundle was admitted against — not the TUI edition it targets — so
  moving it would falsify a measurement instead of recording a target.
- **The sidebar carries TWO MPD pages — `MPD` and `MPD workmate` — because the rich DAG page and the
  plain merged page collapsed into one.** The user's clause 「将原先的MPD Panel和MPD DAG Panel合并，把MPD与
  Workmate两个panel扔到侧边栏上去」/「DAG页作为MPD面板」 is met by ONE surviving registration:
  `panel.ts`'s slot (slug `team`, title `MPD`, one-cell icon `❖`, `order` 10, `minColumns` 28, no
  `compact`) now RENDERS `panel-dag.ts`'s rich body — bordered frame, header + progress, legend,
  key-hint footer, click-to-pin detail body, three layouts, badge — with the host's curated subagent
  rows drawn ABOVE the drawing inside that same frame, and the separate plain merged renderer is deleted
  rather than kept beside it. The standalone `dag` registration is RETIRED (its `◈` icon is declared by
  nothing now). **No user-visible entry point became a dead end**, which is the clause's own test:
  `/mpd dag` re-aims onto the MPD panel's discovered id, `/mpd panel` / `/mpd subagents` / `alt+a`
  already routed through that slot, `/mpd workmate` keeps its page, and the adapter's recorded id set is
  DISCOVERED from what actually registered — two ids, never a composed three.
- **The full-screen MPD surface is as rich as the page it comes from** (user clause 「试着适配一下全屏
  按钮，还有全屏出来的MPD也要有这种富外观」). The page's own `⤢` opens the rich team scene
  (`mpd-tui-team` — frame, legend, focused-task detail pane, key hints) instead of the merged subagents
  scene, while the ROUTED fallback of `/mpd panel` and `alt+a` stays `mpd-tui-subagents`, the surface
  that carries the host's own rows. `registerPanelSurface` takes them as two separate options, because
  they answer two different questions.
- **The sidebar's enable-list keeper is FEED-FIRST, and the panel-id record now carries PROVENANCE.**
  The keeper installs the host's own `subscribeSidePanelPanels` subscription (released with the injected
  scope, degrades where the host has no such module), so a config re-apply that wipes the CSV is
  repaired as it happens instead of being lost when the bounded ladder ended — the durable form of
  「看起来侧边栏挂掉了」. The stand-down rule is unchanged: a list naming ANY of our ids means a
  configuration has taken a position on this bundle and the keeper stops for good, and our own write
  contains our ids, so it cannot loop. `.mpd/logs/mpd-tui-panels.json` is schema version 2 with
  `provenance {hostRoot, hostVersion, readBack, activation}`, and the recorder REFUSES to write a record
  it cannot trace to an installed host package and a host read-back — MEASURED because a unit test run
  had overwritten the real record with the impossible `act0:*` ids (the installed host's `pluginIdFor`
  fallback counter pre-increments, so the first bare activation is `act1`). **The READ side enforces the
  same proof**, so a polluted record cannot reach a user's profile patch:
  `node scripts/mpd-tui-panels.ts` REFUSES (dry run and `--apply` alike, exit 1) a record carrying no
  `provenance`, a blank `provenance.hostVersion`, no `provenance.readBack`, or
  `provenance.activation === "act0"`, names the field that failed, and points at `--ids a,b,c` as the
  escape. Measured against the polluted version-1 record: `REFUSED …`, exit 1, the record's sha256
  unchanged by the run, `--ids act1:team,act1:workmate` accepted, and `--self-test` green with one arm
  per refusal shape plus a well-formed version-2 record accepted.

**Fixed.**

- **The accumulating legend (`越点越多直到撑爆屏幕`) was a duplicate React key, and it is genuinely
  fixed.** The legend's rows were keyed `legend-${line.slice(0, 24)}`, and the drawing's own state-key
  line and the legend's first wrapped line both begin `✓ completed · ◐ running` — two children sharing
  ONE key, which made React render the collided row again on EVERY re-render. Measured on a mounted
  instance (the host's own React/ink, the pattern the panel suite already uses): the legend row count
  walked `[4,5,5,5,6,6,6,7,7]` across eight clicks, and it is `[4,4,4,4,4,4,4,4,4]` after the fix. The key
  is the row's position now — the same rule applied to the DAG page's detail rows and the workmate
  page's problem rows, which had the same content-derived-key shape — and the new arm keeps the fix
  honest by asserting the legend ROW COUNT is STABLE across N clicks: a re-render of a MOUNTED instance,
  not a direct call of the component function, which is why the pre-existing suite could not see the
  defect at all.

## v0.11.6 — the gate's own comments, and the manual's budget

**Fixed.**

- **The two doc comments the version-coherence rewrite dropped are restored**
  (`checkVersionCoherence`, `checkPackaging` in `scripts/verify-plugin-manifest.ts`). `bun run
  verify:comments` reddened on them on the release line; this patch is what puts the green gate back on
  the default branch.
- `AGENTS.md` is back inside the loader's instruction budget after the version-carrier rule pushed it
  104 bytes past the cap (meaning only: the injected copy was truncated at the tail).

## v0.11.5 — the release version lives in three files, and the gate knows it

**Fixed.**

- **Both shipping descriptors carry the manifest's version again.** `dsh-plugin.json` (the DSH plugin
  descriptor) and `dsh-distribution.json` (the distribution descriptor the TUI case asserts against)
  were still pinned at `0.11.1` after the v0.11.2–v0.11.4 bumps, so `bun run test:qa` reddened inside
  `tui-distribution.ts` on a release that was otherwise complete — the coupling was real and undocumented.

**Added.**

- **`verify-plugin-manifest` now checks version coherence** — one result per carrier, with the
  descriptor's own key path (`version` or `distribution.version`) — plus a sixth `--self-test` arm whose
  control is the real manifest, so bumping `package.json` alone is red in EVERY gate sweep instead of
  three steps later inside a QA case.

## v0.11.4 — the live-install lane judges the command it actually runs

**Fixed.**

- **The one-click lane accepts the `github:` shorthand it drives.** With v0.11.3's fix the live install
  succeeded and the run still failed on one assertion of ours: `install.profileDep` recognised only the
  `git+…` URL pnpm rewrites a spec into, while the lane runs
  `github:HaroldZ32/My-Power-Dsh` — the shorthand the README prints. The arm now accepts both shapes,
  and the driver's offline `--self-test` pins that it does.

**Verified.** The live lane on a clean `ubuntu:24.04`, installing
`github:HaroldZ32/My-Power-Dsh` from the released default branch:
**44 passed / 0 failed**, rows activating, tools registering, the TUI booting on a real PTY and
`agentPreset=mpd` in the harness's own session store.

## v0.11.3 — the one-command install actually completes

**Fixed.**

- **The self-referential dependency is gone.** `dependencies` declared
  `"@mpd-dsh/mpd": "github:HaroldZ32/My-Power-Dsh"`, so a git-hosted install resolved the bundle as a
  dependency OF ITSELF and pnpm 11 refused it (`ERR_PNPM_EXOTIC_SUBDEP … not allowed in subdependencies
  when blockExoticSubdeps is enabled`). Nothing resolves the bundle by name from inside the repository
  (the `@mpd-dsh/mpd` hits in `scripts/` are module-loader id strings), and Node's self-reference
  feature still resolves `@mpd-dsh/mpd/package.json` through the manifest's own name + `exports`.
  Measured after the fix: checkout lane 42 passed / 0 failed, scratch-git one-click lane green, and the
  live `github:` lane green on the released default branch.

## v0.11.2 — a TypeScript plugin, and a verification flow that ends in a real container

**Added.**

- **The Docker real-machine lane is the LAST step of the verification flow** (`bun run verify:docker`,
  `node scripts/docker-e2e.ts`), and it is written into `AGENTS.md` §4/§11 with its skip policy: a
  machine with no **rootless** Docker prints a notice and SKIPS (exit 0, the steps above still had to
  pass), `--allow-rootful-docker` opts a rootful daemon in, and `--require-docker` turns any skip into
  exit 3 for a release sweep. `--spec <install-spec>` drives any spec, including the live `github:` one.
- **The mounting contract is a binding rule** (`AGENTS.md` §2 + §8): a row reaches the harness ONLY
  through `cordis.patch.yml` + the profile mechanism — an independent package the profile references,
  never a DSH source edit, never a hand-written profile, never a row pushed into `<DSH_HOME>`.
- `agent-references/verification-flow.md` carries the ordered flow on demand, so the manual stays inside
  its instruction budget.

**Fixed.**

- **The literal one-command GitHub install now works.** `dsh plugin --profile web add
  github:HaroldZ32/My-Power-Dsh` failed on a clean `ubuntu:24.04` with `ERR_PNPM_IGNORED_BUILDS`; two
  independent causes were measured and closed: a stray untracked `pnpm-workspace.yaml` at the repo root
  carried pnpm's own `allowBuilds` template into the build context (its class is now excluded by
  `docker/Dockerfile.dockerignore`, asserted by the entrypoint's `copy.contextFiltered` and by four new
  `--self-test` arms), and `github:` resolves the repository's DEFAULT BRANCH — it served `master` while
  the build-script-free closure sat on `dev`, so this release is what puts that closure on the default
  branch.
- The TypeScript conversion's own reds: the two source-text `eval` arms in the bundle-plugin tests now
  erase types with the pinned transpiler, and the stale `mountSidebarPages(ctx, teamPage)` source pin
  matches the claim instead of one spelling of its argument.


### A canonical TypeScript plugin, installable in one command

**Changed.**

- **JavaScript is gone from the source tree.** 158 hand-written `.js`/`.mjs` files — every repository
  script and gate, all 54 QA cases, the docker probes, the extension template and example servers, and
  the package test suites — are now `.ts`, executed directly by Node (`node <file>.ts`, type stripping;
  the manifest states `engines.node: ">=22.18"`). Four trees stay JavaScript ON PURPOSE and are named in
  `AGENTS.md` §6: build products (`packages/*/dist/**` and the generated
  `skills/visual-qa/scripts/visual-qa.mjs`), adopted upstream bytes (`packages/mpd-agent-teams-plugin/lib/**`
  and `_deps/**`), and fixture DATA (`skills/ultimate-browsing/engine/templates/*.js`,
  `tests/golden/fixtures/math.js`). Two exceptions to the source rule are deliberate and adjacent to
  those: `skills/programming/scripts/typescript/check-no-excuse-rules.ts` resolves the CALLER project's
  TypeScript 7 API, so the repository's own TypeScript devDependency is declared under the alias
  `typescript5` and never shadows it.
- **Strict typing across the whole source set.** The root `tsconfig.json` now covers `scripts/**`,
  `skills/*/scripts/**`, `docker/**`, `tests/**`, `templates/**`, `extensions/**` and every
  `packages/*/test/**` tree, and `bun run typecheck` (`tsgo --noEmit`) exits 0 with zero diagnostics —
  the conversion of the test trees alone surfaced and closed 84 pre-existing fixture diagnostics.
- **Every declaration documented, and enforced.** `scripts/verify-comment-coverage.ts`
  (`bun run verify:comments`) is a TypeScript-AST gate: a precise comment must sit immediately above
  every declaration in that set, and every named function must write down its parameter and return
  types. It measured **8,376 violations and now measures zero**; inline callbacks, structural
  type-literal members and statements are out of family on purpose, and the report says so.
- **The two install-time rules became a standing gate.** `scripts/verify-plugin-manifest.ts`
  (`bun run verify:manifest`) refuses `cordis` in `dependencies` / `peerDependencies` /
  `optionalDependencies` — by name, and the optional field is NOT an exemption — and refuses any
  `preinstall` / `install` / `postinstall` / `prepare` script name. It also asserts the packaging
  contract the one-command install rests on (declared patch files exist, every row module path resolves,
  the `files` allowlist admits every runtime path, the frozen `evidence/` tree is excluded, and npm's own
  `npm pack --dry-run` list carries them). Both gates are members of `bun run verify:gates` and of the
  new `.github/workflows/gates.yml`, which runs on Node 24 + Bun.
- **The package is publish-ready.** A `files` allowlist takes the packed tarball from **100.9 MB to
  7.6 MB** (879 → 1134 files of source and build output; the 291 MB frozen `evidence/` tree is out),
  `icon.svg` plus `locale/{en,zh}.json` provide the plugin-inventory display metadata, the manifest
  carries repository/homepage/bugs/licence/`engines`/`publishConfig`, and `npm publish --dry-run`
  completes. There is no lifecycle script and no `cordis` dependency, so installing the package runs no
  code from it.
- **One-command install from the published package, verified on a bare `ubuntu:24.04`.** The dependency
  closure was made build-script-free, because pnpm 11 refuses an install whose dependencies have
  unapproved build scripts (`ERR_PNPM_IGNORED_BUILDS`): `dsh-better-sidebar` became an optional PEER
  dependency (still a `devDependency`, so the checkout keeps it; its row already disables itself when the
  host is absent), and the two binary tooling packages left the closure (`@ast-grep/cli`,
  `@code-yeongyu/comment-checker` — their launchers resolve from `PATH`/`.toolchain` and report an
  actionable error otherwise). `docker/docker-compose.yml` now declares an `mpd-oneclick` service beside
  `mpd-client`, and `node scripts/docker-e2e.ts --mode oneclick` runs the user's path end to end:
  `dsh plugin --profile web add git+file://…` (the local stand-in for
  `github:HaroldZ32/My-Power-Dsh`), the allowlist check on the INSTALLED tree, byte identity of the
  shipped `dist/` against the source tree's build, the mounting boot, the preset session and the
  isolation assertions.

**Fixed.**

- `skills/dsh-qa/scripts/wave2b-lane-d.ts` used `require("node:zlib")` inside an ES module, so its
  two-frame zstd arm threw before it could assert anything; the import is now an ESM import and the case
  passes 8/8 arms.
- `skills/lsp-setup/scripts/verify-lsp.ts` used a constructor parameter property, which Node's
  strip-only TypeScript mode REJECTS (`ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX`), and 22 relative specifiers
  across `skills/visual-qa/scripts/**` and `skills/lsp-setup/scripts/**` omitted their extension, so
  `node <file>.ts` could not resolve them. Both are now erasable-syntax/extension-clean and run under
  Node as well as Bun.
- `docker/tui-lane.sh`'s session-store probe imported `skills/dsh-qa/scripts/lib/session-evidence.ts`,
  which the wave renamed; the TUI lane's preset assertion and its exit verdict were red for that reason
  alone and are green now.
- `scripts/check-citations.ts` accepted only `.mjs` driver files, so its live header scan would have
  found ZERO drivers and passed vacuously after the conversion; the accepted spellings are `.ts` and
  `.mjs`, and the wrong-extension audit is now measured against a separate list.


### One implementation per repeated decision

A consolidation pass with no intended behaviour change. What proves that is not the diff but the
sweep around it: the same unit suite, the same static gates and the same user-facing QA lanes, run
before and after, with the one pre-existing red (`bundle-lifecycle`'s live probe) reproduced
identically on a pristine `HEAD` snapshot.

**Changed.**

- **Pure helpers have one home.** `packages/mpd-dsh-adapter-plugin/src/shared.ts` holds `isRecord`,
  `errorMessage` and `bundleRootOf`, re-exported from the adapter entry. Nine
  identical `message()` bodies, four `isRecord()` bodies and five bundle-root resolutions were
  deleted from the rows that carried them.
- **One adapter resolution.** `resolveDshAdapter(ctx)` replaces the eager
  `ctx.get("mpdDsh") ?? createDshAdapter(ctx)` expression that sixteen rows spelled inline;
  `createLazyDshAdapter(ctx, { label })` stays the choice for a row that must also survive a
  transient "provider not ACTIVE yet" miss.
- **One skill-frontmatter parser.** `packages/mpd-ext-plugin/src/skill-frontmatter.ts` is the single
  implementation of the corpus YAML subset, consumed by the extension skill plane AND by
  `mpd-bootstrap`'s bundle-corpus provider, which loses its ~140-line copy of it.
- **Shared script primitives.** `scripts/lib/repo.ts` (`repoRootFrom`, `readJson`) replaces ten
  hand-written root walks and twenty-eight hand-written JSON reads across the gate/helper scripts.
  The vendored-corpus fingerprint helpers stay duplicated on purpose: `scripts/repin-vendor.ts`
  re-checks its mirror against `scripts/verify-vendor.ts`'s own bytes.

**Fixed.**

- The documentation citations that the moved lines rotted are repaired, and
  `node scripts/check-citations.ts` is green (25/25) where it was 21/25 — including four anchors
  that were already dead before this pass.

### An open-source front door, and captures of the shipped surfaces

**Added.**

- **The repository now reads as a project.** `CONTRIBUTING.md` (setup, build and test commands, the
  gates, the git model) and `SECURITY.md` (how to report privately) join the root set, each with its
  `*.zh-CN.md` twin, and `.github/` carries the docs-parity workflow, a pull-request template, and
  bug-report and feature-request issue templates.
- **Three diagrams and a real documentation hub.** `docs/assets/images/` holds the authored
  `architecture.svg`, `ulw-loop.svg` and `team-lifecycle.svg`; `docs/index.md` is rebuilt as a hub
  with separate reading paths for users, extension authors, contributors and agents.
- **Six captures of the running app** (`docker/ui/`): first run, home, installed plugins, the MPD
  settings section, agent presets and the team panel — taken inside the container, against the bundle
  installed by the real client flow. Five of them are referenced from the README, its zh-CN twin and
  the hub, and the checks behind them are recorded with the run: the `mpd` preset selected, the MPD
  section rendered, a session created with `agentPreset: "mpd"`, the team panel showing its roster,
  and no console or page error.

**Changed.**

- **`README.md` is a product page** — badges, a table of contents, a features table, install and
  quick start, configuration and an FAQ — with `README.zh-CN.md` updated in the same change, as the
  language policy requires. `CHANGELOG.md` gains the same further-reading set.
- **The packer ships the five new root documents** (`ROOT_FILES` in `scripts/pack-mpd.ts`), so the
  README's relative links resolve inside the packed artifact as well as in the checkout.

**Fixed.**

- **The UI capture lane's chromium guard keyed on the wrong thing.** It tested for the playwright
  package directory, so a rebuilt image with a recycled volume skipped the install and the capture
  died with `headless_shell: error while loading shared libraries: libglib-2.0.so.0`; it now keys on
  the shared library itself.

### Evidence files a lane regenerates stay out of the repository

`evidence/**/scratch-pack*/` joins the two sibling `scratch-*` rules: the dsh-qa extension lane
stages a full packed tree under its own evidence directory, and three runs of it added ~40 MB across
~3,700 files that one `node scripts/pack-mpd.ts --out <dir>` reproduces. The lane's own record —
`result.json`, `output.log` and `raw/` — is committed as before, and the earlier waves' already
tracked `scratch-pack` paths stay, forward-only.

## v0.11.1 — mailbox unread

v0.11.0 shipped with this capability listed as a bound: "the official inbox exposes no read state".
That was true of the TEAM SERVICE and false of the HARNESS, so it is implemented instead of documented
away.

**Added.**

- **`agent_teams_mailbox`** — how many messages are WAITING for this agent. The count is the harness's
  own arithmetic, not an estimate: the agent inbox emits `agent/inbox/inserted` when a message enters,
  `agent/inbox/claimed` when the loop takes it and `agent/inbox/discarded` when it is dropped, and
  `inserted − claimed − discarded` is "waiting, not yet taken". `watch: true` attaches the counter to
  the calling agent (idempotent). The count clamps at zero, because a counter attached to an
  already-running session may have missed claims it never saw.
- **`subscribeAgentEvents`** on the adapter — the generic form of `registerAgentPreStep`'s agent-scoped
  registration. The three inbox events are SCOPED (their `dsh-scope` subject resolver is
  `args[0]["agent"]`), so a listener on a row's ctx is filtered out of their dispatch; this seam
  registers on the agent's own scope and never lets a throwing observer break that dispatch.

**Fixed.**

- The team tools' boot line derived neither number: it printed `tools=10` while the plane had grown,
  and then a literal breakdown that said "13 tools" when there were 14.

## v0.11.0 — the team workflow, per-member routing, and a settings surface that reads

The official Agent Teams plugin owns the team RUNTIME and nothing else. This release adds the WORKFLOW
around it, the routing it cannot express, and the GUI/settings work that a Docker view of both shipped
surfaces drove.

**Added — the team workflow (`mpd-team-tools-plugin`).**

- **Staged plan + approval.** `agent_teams_create` / `_add_member` / `_create_task` / `_edit_plan`
  stage a plan; `agent_teams_approve` EXECUTES it — spawns every member through `spawn_teammate`, posts
  every task to the official board, resolves `blocked_by` from planned subjects to posted ids and
  `owner` from staged names to spawned ids, and names where it stopped if it did. `dry_run` reports
  without creating. Nothing is spawned before approval.
- **Task contracts.** `agent_teams_claim_task` claims on the board AND freezes the task's meaning with
  a monotonic `attempt` counter; `agent_teams_task_contract` reads it back. The counter is why the
  sidecar exists: the board's `revision` moves for every mutation, so it cannot stand in for an attempt.
- **Halt / resume.** A hold that stops new dispatch and leaves the team and its members alive —
  deliberately not an ending. `agent_teams_delete` is the ending, and it ARCHIVES.
- **Dispatch.** `agent_teams_dispatch` pairs each READY task with an IDLE member, sends the task, and
  RECORDS the pairing, so a second pass cannot hand the same task to a second teammate (a message is
  not a ledger). Ledger entries for tasks deleted or completed out of band are pruned first, so a
  member is never left busy forever. `agent_teams_dispatch_release` frees one pairing.
- `agent_teams_status` prints the sidecar beside the official roster and board, and `/agent-teams
  <what the team is for>` stages a plan from the current goal.

**Added — per-member model routing (`mpd-roster-provider-plugin`).**

`spawn_teammate` used to inherit the Lead's route: the official TeamService forwards only
`{ prompt, parent }`. The harness itself is not the limitation — `SubagentContinuationManager`
resolves `request.agentOptions` and hands them to the PROVIDER, which constructs the run, and the
provider NAME is row config (`config.freshProvider`). This bundle therefore registers `mpd-roster`, a
provider that delegates to the composition's own and applies the member's `teamModels` slot route, and
points its `mpd-tool-agent-team` row at it. The teammate stays a real, continuable official teammate:
no fork, no contract change. A teammate `description` that NAMES a roster member routes that member;
one that does not inherits the Lead's route — the descriptor label is the only identity channel the
team service forwards. An incomplete slot fails the spawn loudly, naming the member and the slot.

**Added — the team GUI in the harness's own right sidebar (`mpd-bundle-plugin`).**

A Team tab registered through `ctx.sidebarRightTabs`, rendering the Lead session's `agentTeam`
projection: completion, `N of M running · ready · blocked`, members with role and phase, and tasks with
owner and blockers. It lands in the sidebar the harness already ships, so it appears wherever the
harness does.

**Fixed — the settings surface, on BOTH front doors.**

- The MPD section now RENDERS and READS. Harness 0.1.7-rc.2 replaced the namespace registry with the
  Cordis patch editor, so the knobs are declared as the `mpd-config` row's own `Config` with volatile
  flags, and both front doors address the ENTRY (`mpd-config`) rather than a namespace name. Measured:
  20000 / true / 6 / git / .mpd/team in the Web dialog and in the TUI.
- An edit actually REACHES the plugins: the row config is merged as the layer above the files, with
  the routing keys stripped.
- The repeated per-row disclosure is stated ONCE per surface, so eight rows fit where five did.
- The sidebar host mounts on a checkout install. `dsh-better-sidebar` was not resolvable from a
  `link:` profile, so the bundle contributed no sidebar GUI at all; the bundle now reaches its own copy
  through `mpd-better-sidebar-host`.
- The watchdog's three `agent/*` subscriptions and the bootstrap's `fs/observed` go through the
  adapter, and the D6 gate covers event NAMES.

**Fixed — the TUI edition.** A `dsh-tui` profile is now part of the Docker client test, which boots
the real TUI on a tmux PTY and reads the created session's preset from the harness's own store.

## v0.10.2 — TUI preset default, adapter event seams, TUI end-to-end lane

**Fixed.**

- **A `dsh-tui` profile defaulted every session to a preset its composition does not declare.** The
  harness moved preset selection to a registry row and this bundle targeted the web plane's
  `agent-preset-registry` — but `dsh-tui` mints its OWN scoped row (`dsh-tui-agent-preset-registry`,
  stock `default: standard`), and a TUI profile composes no `dsh-web-app` layer, so the web target is
  skipped there while nothing declares `standard`. A second id-target on the scoped TUI row restores
  user decision D10. The QA pin moves to `@deepseek-harness-tui/dsh-tui@0.11.1`, the first release
  whose peer ranges include `0.1.7-rc.2`.
- **Two harness-event subscriptions bypassed the adapter** — `mpd-team-watchdog-plugin`'s
  `agent/pre-step` / `agent/session-start` / `agent/turn-stopping` and `mpd-bootstrap-plugin`'s
  `fs/observed`, all on a raw ctx while neighbouring subscriptions already used `dsh.onEvent`. Both
  are rebased, and the D6 gate gained an event-name rule family so the class cannot return.
- A patch COMMENT that named `disabled: !!js` could displace the real scalar in
  `sidebar-guard-profile-dir.test.ts` and kill the run in `JSON.parse`; the finder now accepts only
  a candidate that really parses.

**Added.**

- The DSH-TUI edition is now exercised END TO END in the Docker client test
  (`docker/tui-lane.sh`): it installs the TUI host, installs this bundle into the `dsh-tui` profile as
  the third patch layer, boots the REAL TUI on a real tmux PTY, and reads the preset the created
  session ACTUALLY ran from the harness's own session store — `agentPreset: "mpd"`. 11 assertions,
  reported as `passed=42 failed=0 null=1` by the driver.

## v0.10.1 — session-start gate delivery, producer-owned message source

**Fixed.**

- **The session-start complexity gate was MOUNTED but NEVER FIRED.** Three root causes, each measured
  on a real boot: (a) `agent/pre-step` is dispatched through the AGENT's scope carrier and `dsh-scope`
  drops a listener registered on a row's ctx, so the handler was never invoked; (b) the harness splices
  its own user-role runtime-context turn onto the pre-step decision, so the gate judged that snapshot
  instead of the goal; (c) the injected notice used the retired `{kind:"plugin"}` message source, which
  harness 0.1.7's format-v4 gate REFUSES — the injection killed the boot. The gate now registers one
  listener per qualifying agent in that agent's own scope through a new adapter seam
  (`registerAgentPreStep`), reads the goal from the payload's raw claimed list, and names its own
  message producer. The frozen properties are unchanged: advisory only, the marker
  `[AgentTeams] Session-start team rule`, the predicate A/B/C/D, mpd-preset scope, settle once,
  contained failure.
- **`/ulw` used the same fatal message source.** A lane-wide grep prompted by the first fix found
  `mpd-ulw-plugin` emitting `{kind:"plugin"}` for its activation directive; it now uses a
  producer-owned kind, and the adapter's doc comment no longer teaches the retired spelling.

**Tests.**

- `skills/dsh-qa/scripts/session-start-team.ts` now splits its live verdict into named
  sub-assertions and asserts the boot's own session-store key plus the row's `sessionGate=advisory`
  report, so "the gate was never mounted" and "the gate is mounted and did not fire" are different
  readings with different owners. Its earlier green was partly vacuous on 3 of 6 sides; that is fixed,
  and it now passes with `simpleNotices [0,0,0]`, `softNotices [1,1]`, `explicitNotices [1]`, every
  triggered side staging nothing.
- A regression test drives the gate through the REAL adapter with the REAL payload shape — no `agent`
  field — which is the test whose absence let this ship.

## v0.10.0 — DeepSeek Harness 0.1.7-rc.2 adaptation, official Agent Teams, Docker client test

**Breaking changes (harness 0.1.7-rc.2).**

- **The preset model was replaced.** `@deepseek-ai/dsh-agent-presets` no longer exists: the deployment
  default now lives on `@deepseek-ai/dsh-agent-preset-registry`, and a preset is an ordinary plugin
  ROW (`@deepseek-ai/dsh-agent-preset`) whose `config.plugins` carries the child entry list inline.
  The `mpd` preset is therefore declared by `presets/mpd.patch.yml` (row `preset-mpd`), the bundle
  id-targets `agent-preset-registry` to `{ default: mpd }`, and the manifest's `dsh.bundle.patch`
  became an ARRAY of two patch files. The retired directory form
  (`presets/mpd/{preset.yml,agent.cordis.yml}`) is gone; `@deepseek-ai/dsh-workflow-worker-thread`
  went with it and the preset now declares `workflow-ptc`, matching the shipped `standard` preset.
- **Agent Teams became an official plugin set.** The bundle now mounts
  `@deepseek-ai/dsh-experimental-agent-team` (+ `-tool-agent-team`, `-client-ui-agent-team`) and the
  model-facing interface is `spawn_teammate` / `send_message` / `list_agents` / `wait_agent` /
  `interrupt_agent` / `team_task_*`. The vendored third-party body
  (`packages/mpd-agent-teams-plugin`, its `agent_teams_*` tools, its `.mpd/team` record and its Web
  activity panel) is RETIRED from the composition and kept in the tree for one release as a declared
  follow-up deletion.
- **Every agent-team interaction goes through `mpd-dsh-adapter`.** The adapter gained a team plane
  (`teamService` / `teamMembership` / `teamListMembers` / `teamListTasks` / `teamCreateTask` /
  `teamGetTask` / `teamUpdateTask` / `teamSendMessage` / `teamSpawnTeammate` / `teamInterrupt` /
  `teamWaitForChange` / `teamLiveTeams` / `registerSubagentProvider`), and a new gate
  (`packages/mpd-dsh-adapter-plugin/test/no-direct-team-access.test.ts`) fails on a direct
  `ctx.agentTeams` / `subagents.startContinuable` reference anywhere outside the adapter.

**Capability bound.** `TeamService.spawnTeammate` forwards only `{ prompt, parent }` to
`ctx.subagents.startContinuable`, so a teammate created by `spawn_teammate` inherits the Lead's model
route: per-teammate model routing is impossible on the official plugin. The `teamModels.slot*` settings
keep applying to the one-shot consult paths (`mpd_role_spawn`, `mpd_workmate_spawn`), which pass an
explicit route. The roster's mechanical read-only discipline is preserved by a tool guard, and the
session-start complexity gate is re-implemented on the official seams by `mpd-roles-plugin`.

**Added.**

- A Docker end-to-end client test: `docker/Dockerfile` (ubuntu:24.04) + `docker/docker-compose.yml` +
  `docker/entrypoint.sh`, driven by `node scripts/docker-e2e.ts`, which installs Node 24, bun and
  `@deepseek-ai/dsh@0.1.7-rc.2` into a clean Ubuntu 24.04 machine, runs the real
  `dsh plugin --profile web add .`, and asserts a mounting boot plus a `session/create` preset mount.
  See `docker/README.md` for what it proves and what it does not.
- `docs/plan-0.1.7-adaptation.md` — the adoption record: measured baseline, the harness changes, the
  decisions, the lanes, and the retired assertions.

**Fixed.**

- `mpd-bootstrap-plugin`'s legacy home-copy cleanup recognised only the retired directory spelling of
  a bundle preset, so a stamped `$DSH_HOME/.agent-presets/mpd` copy survived a boot that was supposed
  to remove it. Both spellings are now recognised.
- `buildToolchain` is recorded as the bun actually used (`bun@1.4.0`) and every committed `dist/` was
  rebuilt from the canonical repo-root command, so `verify-dist-fresh` is green again.

## Earlier releases

Untagged history for 0.1.x … 0.9.1 lives in the git log and in the process records under `docs/`.
