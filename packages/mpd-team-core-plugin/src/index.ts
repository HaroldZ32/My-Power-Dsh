// mpd-team-core-plugin: the team RECORD and the team WORKFLOW the official Agent Teams plugin does not ship.
//
// WHY THIS EXISTS. Harness 0.1.7-rc.2 replaced the vendored `agent-teams` body with an official
// plugin that owns the RUNTIME — roster, shared board, mailbox, continuable teammates — and
// nothing else. The retired body also carried a WORKFLOW around that runtime: a team staged as a
// plan the user can read, edit and approve before anybody exists; a task contract frozen at claim
// time with a monotonic attempt counter; a halt that stops new dispatch without ending the team;
// and an archive instead of a delete. Every one of those is a deliberate review point, and none
// of them has a field on the official service, so they live here as a SIDECAR:
//
//   <workspace>/.mpd/team/staging/<sessionId>.json   the staged plan
//   <workspace>/.mpd/team/contracts/<taskId>.json    the frozen contract + attempt
//   <workspace>/.mpd/team/hold.json                  the halt
//   <workspace>/.mpd/team/dispatch.json              the dispatch ledger (who is working what)
//   <workspace>/.mpd/team/archive/<planId>/          what was staged, kept
//
// THE RECORD IS THE AUTHORITATIVE TEAM TRUTH. The roster and the board live in
// `.mpd/team/teams/<teamId>.json`, written and read by THIS row; the official Agent Teams service is
// the FALLBACK for a composition that runs the official executor (reached only through the adapter's
// `dsh.team*` seams), and NO mpd surface treats `dsh.teamLiveTeams()` as truth. The sidecar files
// below are the workflow state AROUND that record, never a second copy of it.
//
// NAMING. The tools keep the retired `agent_teams_*` names on purpose. They are the vocabulary
// this bundle's captains, skills and docs already use, and a plan/task contract is the same
// concept under either implementation — the alternative (inventing new names for old ideas) is
// what makes a migration unreadable.
import { existsSync, readdirSync, realpathSync } from "node:fs"
import { isAbsolute, join } from "node:path"
import { rowLogLine, isRecord, createLazyDshAdapter, dshSeamInject, DSH_SEAM_COMMANDS, DSH_SEAM_TOOLS, type DshAdapter, type DshContextPressure, type DshToolExec } from "../../mpd-dsh-adapter-plugin/src/index"
import { toolCard } from "../../mpd-dsh-adapter-plugin/src/dshgo-view.ts"
import { agentTeamsDispatchCard, agentTeamsPlanCard, agentTeamsTaskCard } from "./tool-cards.ts"
import {
  acknowledge,
  DEFAULT_MAIL_MAX_UNDELIVERED,
  inboxOf,
  mailMaxUndeliveredOf,
  markDelivered,
  readMailbox,
  recordWake,
  resolveRecipients,
  scopeToTeam,
  sendMany as sendMailMany,
  summarise,
  undeliveredOf,
  unreadOf as unreadMessages,
  pageOf,
} from "./mailbox-store"
import { checkPermit, checkWaitTarget, issuePermit, readPermits, waitForReply } from "./mail-permit"
import type { MailAnswer, MailQuestion } from "../../mpd-mail-protocol/src/index"
// ONLY `release` still lives here: the pairing decisions themselves (`planDispatch`, `assign`,
// `reconcile`, the ledger key, the read-only classification) moved INTO `team-actions.ts` with the
// dispatch body, so this file must not keep a second import list for the same engine.
import { release } from "./dispatch"
import {
  addMember,
  addTask,
  archivePlan,
  claimContract,
  classifyBlocker,
  clearHold,
  listArchivedPlans,
  listContracts,
  newPlanId,
  placeHold,
  readContract,
  readHold,
  readPlan,
  stagePlan,
  writePlan,
  type ArchivedPlanSummary,
  type BlockerForm,
  type StagedMember,
  type StagedPlan,
  type StagedTask,
} from "./plan-store"
// THE DEPENDENCY GUARD (R1–R3 of `.mpd/plans/task-dependency-guard.md`): the pure decisions behind the
// three refusals. The alias/argument READING stays here, at the tool boundary, because it is about the
// wire shape; the graph and scope reasoning lives in its own module so `create_task`, `approve` and
// `claim` cannot drift into three definitions of "ready" or "overlapping".
import { boardDependencyEdges, dependencyCycle, dependencyPath, planDependencyEdges, planGraphDefect, planReferenceTarget, planTaskId, scopeClashes } from "./dependency-guard.ts"
import { installTeamDoorGuard } from "./team-door-guard.ts"
import { planForSession, registerTeamRoutes, TEAM_ACTION_ROUTES, TEAM_ROUTES, type TeamWebActions, type TeamWebPlan } from "./team-web"
// THE TWO TEAM ACTIONS, exec-free: the bodies that used to sit inline in the `approve` and `run`
// branches, so a tool call, the `mpdTeamActions` service and an HTTP route all drive ONE sequence.
import { approveTeam, cancelTasks, clearConsults, endTeam, fenceMember, forceWedgedTask, graceWedgedTask, projectMemberDeclaration, runDispatch, TEAM_ACTIONS_SERVICE, unfenceMember, upsertConsult, writeMemberHandoff, type MpdTeamActionsService, type TeamActionCaller, type TeamActionDeps } from "./team-actions"
import { addFixedProjectMember, fixedProjectRoster, guardCellPlanningStage, projectCellRun, projectIdentity, projectStateWorkspace, type ProjectIdentityService } from "./project-admission"
import { readProjectRosterBindings } from "./project-roster-binding"
import { routeValue } from "./project-store"
import { installProjectContext } from "./project-context"
import { installProjectProgress } from "./project-progress"
import { readProjectStage, withProjectStage } from "./project-staging"
import { withProjectTaskWrite } from "./task-ownership"
import { commitResplit, resplitTicketAccepted } from "./cellwork-resplit"
import { installIdleGuard, withIdlePreamble } from "./idle-guard"
import { memberWorktreeLookup, type MemberWorktreeAssignment } from "./worktree.ts"
import { beginWorktreeWake, reconcileTeamWorktrees, type WorktreeResident } from "./worktree-retirement.ts"
import { appendTeamJournal } from "./team-journal.ts"
import { GraphModels } from "./graph-model"
import type { GraphModel } from "../../mpd-graph-core/src/index.ts"
import { ChangeFeed } from "./change-feed"
import { captainWakeScope, installCaptainWake, renderCaptainWake } from "./captain-wake.ts"
import { installDependentDispatch } from "./dependent-dispatch.ts"
import {
  activeTeamId,
  addTeamMember,
  addTeamTask,
  authorizeRelease,
  bindActiveTeam,
  blockingDependencies,
  casClaimTask,
  casCloseTask,
  casReleaseTask,
  createTeam,
  idleMembers,
  memberIdentityOf,
  memberNamedBy,
  readyTasks,
  deleteTeam,
  derivePhase,
  listTeams,
  losslessSummary,
  memberProgress,
  onTeamStateWritten,
  readTeam,
  recordNamesLead,
  recordNamesMember,
  resolveBlockers,
  settleMember,
  rememberLead,
  summariseTeam,
  taskDepths,
  taskOwnerMatches,
  removeTeamMember,
  taskVisual,
  unbindActiveTeam,
  updateTeamMember,
  updateTeamTask,
  withDerivedPhase,
  writeTeam,
  TASK_KINDS,
  type TaskKind,
  type TeamContextCheckpoint,
  type TeamMemberMode,
  type TeamMemberRecord,
  type TeamRecord,
  type TeamTaskRecord,
} from "./team-store"
import { stageLabel, teamStage } from "./stage"
import {
  isLiveTeam,
  readArchivedPlanIndex,
  reapReapedTeams,
  resolveTeamRecord,
  type TeamResolution,
} from "./team-lifecycle"

/** The cordis plugin name, matched against this row's id in the bundle patch. */
export const name = "mpd-team-core"
// INJECT: the TOOLS and COMMANDS seams (both resolved through the adapter, never on the raw
// ctx — the D6 gate polices that) and NOT the team plane itself: `ctx.agentTeams` is reached
// exclusively through `dsh.team*`, so a harness rename lands in the adapter. The two NAMES come
// from the adapter's seam vocabulary, so a renamed harness service is an edit in ONE file.
export const inject: string[] = dshSeamInject(DSH_SEAM_TOOLS, DSH_SEAM_COMMANDS)

/**
 * The service id this row publishes: the bundle's OWN team read surface.
 *
 * Every mpd surface that used to reconstruct a team from `dsh.teamLiveTeams()` — the TUI scenes,
 * the web panel, the watchdog, the workmate in-use gate — resolves this instead. It is the seam
 * that makes the separation real: a consumer reads the mpd record and never asks the official
 * plane what the team is, so the team plane survives a composition where the official service is
 * absent or unmountable (which is exactly the `dsh-tui` case).
 */
export const TEAMS_SERVICE = "mpdTeams"

/**
 * One member's context occupancy, as {@link MpdTeamsService.memberContext} answers it.
 *
 * The two token numbers and the ratio are OBSERVED OR NULL. A reader that needs a budget must treat
 * `windowTokens: null` as unmeasurable: the harness records the window the provider reported, and this
 * bundle never substitutes a constant for one it did not see.
 */
export interface MemberContextReading {
  /** The team asked about, when that id is on disk. */
  teamId?: string
  /** The member's board name, exactly as the roster stores it (or the spelling asked for when unknown). */
  member: string
  /** The seat mode the record carries; absent means the ordinary `member` seat. */
  mode?: TeamMemberMode
  /** True when the seat is fenced. */
  fenced?: boolean
  /** Why the seat was fenced, when the record names a reason. */
  fencedReason?: string
  /** Tokens the next request would carry; null when the meter reported none. */
  usedTokens: number | null
  /** The context window the model reported at runtime; null when none was recorded. */
  windowTokens: number | null
  /** `usedTokens / windowTokens`, or null when either side is unknown. */
  ratio: number | null
  /** Which of the two numbers above are real observations (`observed` | `no-window` | `unavailable`). */
  provenance: DshContextPressure["provenance"]
  /** The last context checkpoint the team plane recorded for this seat, for audit. */
  contextCheckpoint?: TeamContextCheckpoint
  /** Why the reading is incomplete — an unknown team, an unknown member, a seat never raised. */
  reason?: string
}

/**
 * One team's nesting depth, as {@link MpdTeamsService.depthBudget} answers it.
 *
 * The bound is the SAME knob cellwork reads (`cellwork.depthMax`), so a team and a cell cannot disagree
 * about how deep the project may nest.
 */
export interface TeamDepthBudget {
  /** The team asked about, when that id is on disk. */
  teamId?: string
  /** How many ancestors the parent chain has: 0 for a root team. */
  depth: number
  /** The configured nesting bound, read per call; the documented default when the knob is absent. */
  depthMax: number
  /** `depthMax - depth`, floored at 0: how many further levels this team may raise. */
  remaining: number
  /** Why the reading is incomplete — an unknown team id, or a chain that does not terminate. */
  reason?: string
}

/** The read surface published as {@link TEAMS_SERVICE}; every member is synchronous and non-throwing. */
export interface MpdTeamsService {
  /** The structured project state root; file tools still retain their actual checkout. */
  stateWorkspace?: (workspace: string, sessionId: string) => string
  /** Every team this workspace holds, newest first. */
  list: (workspace: string) => TeamRecord[]
  /** One team by id, or undefined. */
  get: (workspace: string, teamId: string) => TeamRecord | undefined
  /** The team bound to one Lead session, or undefined when that session has none. */
  active: (workspace: string, sessionId?: string) => TeamRecord | undefined
  /**
   * The tallies, edges, cycles and per-task rank of one team, PLUS its derived `stage` (A1).
   *
   * `stage` is the first-match classification a reader acts on (`stage.ts#teamStage`), added beside the
   * counts rather than folded into them: every existing key keeps its exact meaning, and no key that a
   * caller already reads changes shape.
   */
  summary: (record: TeamRecord) => ReturnType<typeof summariseTeam> & { stage: string }
  /**
   * The visual state a renderer draws for one task of one team (`blocked` is derived here).
   *
   * STAGE-AWARE (A1): a task that is `claimed`/`in_progress` while the TEAM's stage is `person(...)`
   * answers that stage instead of `running` — a board that cannot advance must never be drawn as working.
   * Every other case is unchanged, so a task with its own definite state renders exactly as before.
   */
  visual: (record: TeamRecord, taskId: string) => string
  /** The completed/total counts and the current task of one member. */
  progress: (record: TeamRecord, name: string) => ReturnType<typeof memberProgress>
  /**
   * One member's context occupancy, read from the harness token meter through the adapter.
   *
   * THE NUMBERS ARE OBSERVED OR NULL, never guessed: the window comes from whatever the provider last
   * reported, so a reader that needs a budget must treat `windowTokens: null` as unmeasurable instead of
   * substituting a constant. `provenance` says which of the two it is (`observed` | `no-window` |
   * `unavailable`), and an unknown team or member answers `unavailable` with a reason rather than throwing.
   * @param workspace - the workspace to read.
   * @param teamId - the team whose roster is searched.
   * @param memberName - the member, by display name or member id.
   * @returns the occupancy, the seat state and the last recorded checkpoint.
   */
  memberContext: (workspace: string, teamId: string, memberName: string) => MemberContextReading
  /**
   * One team's nesting depth and the budget that depth leaves it.
   *
   * The chain is read from the record's own `parentTeamId` links (bounded, so a hand-edited cycle cannot
   * spin), and the bound is the SAME knob cellwork reads (`cellwork.depthMax` in `mpd.jsonc`, default 3) —
   * one depth policy for the whole bundle instead of one per engine.
   * @param workspace - the workspace to read.
   * @param teamId - the team whose chain is measured.
   * @returns the depth, the configured bound and what remains.
   */
  depthBudget: (workspace: string, teamId: string) => TeamDepthBudget
  /**
   * Every archived plan this workspace holds, newest first, with the team each one became.
   *
   * The global-memory hook (D6) reads this on archive: it needs the plan identity, whether it was
   * approved, and the team id, and re-deriving them from the filesystem would be a second reader of the
   * archive layout.
   * @param workspace - the workspace whose archive is listed.
   * @returns the archived plans; an empty list when nothing is archived or the archive is unreadable.
   */
  archivedPlans: (workspace: string) => ArchivedPlanSummary[]
  /** The team ids this workspace holds, so a gate can ask "is any of these live?" without reading. */
  teamIds: (workspace: string) => string[]
  /** The member display names of one team, which is what the workmate in-use gate matches on. */
  memberNames: (workspace: string) => string[]
  /**
   * The STAGED PLAN of one session — what exists BEFORE an approval — or a null-plan payload.
   *
   * THE SAME PROJECTION THE `/plan` ROUTE SERVES, deliberately: a surface that re-read the staging
   * file itself would be a second implementation of both the projection and the approval gate, free to
   * drift from the Web panel's. This is the shared half; a surface only decides how to DRAW it.
   * @param workspace - the workspace to read.
   * @param sessionId - the session whose staged plan is wanted.
   * @returns the payload, with `plan: null` when that session has nothing staged.
   */
  planFor: (workspace: string, sessionId: string) => TeamWebPlan
  /**
   * The ONE graph model both planes draw, computed here with the shared core.
   *
   * ADDRESSED BY TEAM, not by session: `teamId` GIVEN returns that team's model (the TUI passes the id
   * of the record it just read), and OMITTED returns the workspace principal's — the session-less
   * fallback. A workspace-scoped answer would put one team's plan-only ghosts into another team's DAG.
   * @param workspace - the caller's workspace root.
   * @param teamId - the team to draw, or undefined for the workspace principal.
   * @returns the same value the web payload carries, or undefined when that team is not on disk.
   */
  graph: (workspace: string, teamId?: string) => GraphModel | undefined
  /** Subscribe to change notifications for one workspace; the returned disposer is idempotent. */
  subscribe: (workspace: string, listener: () => void) => () => void
  /** A monotonically increasing revision of one workspace's team state; 0 before any change is seen. */
  revision: (workspace: string) => number
  /**
   * Exempt ONE session from the idle-member guard — the explicit registration a cell's dispatcher or a
   * promoted subcaptain needs (never a name prefix, so an ordinary member cannot inherit it by being
   * named `cell-*`).
   *
   * The caller is the row that OWNS the seat (cellwork registers its dispatcher at staging and its
   * promoted subcaptain at promotion) and must call the returned release when the seat ends. Idempotent:
   * registering the same session twice leaves one exemption.
   * @param sessionId - the exempt session's id.
   * @returns the release for that exemption.
   */
  registerControlSeat: (sessionId: string) => () => void
}

/** A tool result narrow enough for the adapter's renderer. */
const text = (value: unknown): { type: "text"; text: string }[] => [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value, null, 2) }]

/**
 * The watchdog's answer for one session's team.
 *
 * THREE STATES, because two cannot be honest: `held` refuses the dispatch pass, `free` lets it
 * through, and `not-readable` lets it through WHILE SAYING SO — a hold that cannot be read is
 * reported as `not-readable`, never as a hold, so a broken reader can neither park a team nor lie
 * about why it did.
 */
export interface WatchdogHoldRead {
  /** What the watchdog service answered. */
  state: "held" | "free" | "not-readable"
  /** Why, for `held` and `not-readable`; absent for `free`. */
  reason?: string
}

/**
 * What one task release did: both halves a release must free, plus the refusal when a half would not.
 *
 * A release is TWO writes now (R3): the dispatch ledger row and the task row. Either half can be
 * absent on its own — a task claimed through `agent_teams_task` never had a ledger row, and a ledger
 * row can outlive a row that reached a terminal status out of band — so the result reports each half
 * rather than folding them into one boolean.
 */
export interface TaskReleaseResult {
  /** True when a ledger pairing was actually there and was freed. */
  released: boolean
  /** The task the call named. */
  taskId: string
  /** The task's status when release or pending pairing recovery succeeds. */
  status?: string
  /** The task's current revision, so a caller can chain a claim against it. */
  revision?: number
  /** Why the TASK row would not reset; the ledger half is still reported beside it. */
  refused?: string
}

/**
 * The dispatch ledger's two file operations, shared with the exec-free dispatch action.
 *
 * They live in `dispatch-ledger.ts` for ONE reason: `team-actions.ts` must read and write the SAME
 * workspace ledger the tool handlers do, and a module-level helper here would force it to import this
 * entry file back (a cycle). The path, the atomic write and the empty-on-unreadable rule are unchanged.
 */
import { readLedger, writeLedger } from "./dispatch-ledger"

/** The rendered one-line summary of a staged plan. */
function describePlan(plan: StagedPlan | undefined): string {
  if (plan === undefined) return "no staged plan"
  /** The plan's lifecycle word, including a partial activation that still has staged work. */
  const state = plan.activation !== undefined ? "activation pending" : plan.approvedAt !== undefined ? "approved" : plan.discardedAt !== undefined ? "discarded" : "staged"
  return `${plan.planId} (${state}): ${plan.members.length} member(s), ${plan.tasks.length} task(s)`
}

/**
 * One raw board field as text, or `-` when it is absent.
 *
 * A `status` call may answer from the mpd record (every field present) or, in a composition with no
 * record, from the official readout whose rows carry a different vocabulary — so the renderer reads
 * every field defensively instead of assuming the record's shape.
 * @param value - the raw value at one key.
 * @returns the string form, or `-` when the key carries nothing printable.
 */
function fieldText(value: unknown): string {
  if (typeof value === "string") return value === "" ? "-" : value
  return typeof value === "number" ? String(value) : "-"
}

/**
 * The task line the `status` render prints: id, owner, status, kind, blockedBy and subject.
 *
 * THE LINE IS THE POINT (contract: team-tool plan surface §1). The status VALUE always carried the
 * full task records, but the printed form was one summary line, so a flat board and a wired one
 * looked identical to the operator staging the wave.
 * @param task - one raw board row, from either plane.
 * @returns the single-line description.
 */
function describeTaskLine(task: unknown): string {
  /** The row read as a record, because the value crosses a tool boundary untyped. */
  const row = (task ?? {}) as Record<string, unknown>
  /** The blocker entries that can be printed; an empty or absent list renders as `-`. */
  const blockedBy = Array.isArray(row.blockedBy) ? row.blockedBy.map(String).filter((entry) => entry !== "") : []
  /** The subject, quoted so a multi-word title stays one readable field. */
  const subject = typeof row.subject === "string" ? JSON.stringify(row.subject) : JSON.stringify("")
  return `task id=${fieldText(row.id)} owner=${fieldText(row.owner)} status=${fieldText(row.status)} kind=${fieldText(row.kind)} blockedBy=${blockedBy.length === 0 ? "-" : blockedBy.join(",")} subject=${subject}`
}

/**
 * The full `status` render: the established summary line, then one line per member and per task.
 * @param value - the status branch's value.
 * @returns the multi-line text a caller reads.
 */
function describeStatus(value: unknown): string {
  /** The status payload read as a record. */
  const board = (value ?? {}) as Record<string, unknown>
  /** The roster rows, from whichever plane answered. */
  const members = Array.isArray(board.members) ? board.members : []
  /** The board rows, from whichever plane answered. */
  const tasks = Array.isArray(board.tasks) ? board.tasks : []
  /** The staged/approved plan, when this session has one. */
  const plan = (board.plan ?? {}) as Record<string, unknown>
  /** The summary line's plan id, or `(none)` when nothing is staged. */
  const planId = typeof plan.planId === "string" && plan.planId !== "" ? plan.planId : "(none)"
  /** The one-line summary the status view always printed, kept as the heading. */
  const summary = `plan ${planId} · members ${members.length} · tasks ${tasks.length} · hold ${board.hold === null || board.hold === undefined ? "none" : "held"}`
  /** The heading followed by one line per member and one per task. */
  const lines = [summary]
  if (isRecord(board.rosterUnsupported) && typeof board.rosterUnsupported.reason === "string") lines.push(board.rosterUnsupported.reason)
  if (isRecord(plan.activation) && typeof plan.activation.stoppedAt === "string") lines.push(plan.activation.stoppedAt)
  for (const member of members) {
    /** One member row read as a record. */
    const row = (member ?? {}) as Record<string, unknown>
    lines.push(`member id=${fieldText(row.id)} name=${fieldText(row.name)} status=${fieldText(row.status)}`)
  }
  for (const task of tasks) lines.push(describeTaskLine(task))
  return lines.join("\n")
}

/**
 * The `depend` render: the row's edge set after the call, plus a loud line for references that name
 * nothing on this board.
 *
 * The unresolved half is the same R21 discipline the write-time blocker reading follows: the text is
 * KEPT verbatim on the row (it is the only record of what the caller meant), so the answer must say
 * out loud that it drew no edge instead of letting it read as a real one.
 * @param value - the depend branch's value.
 * @returns the single-line text a caller reads.
 */
function describeDepend(value: unknown): string {
  /** The answer read as a record. */
  const answer = (value ?? {}) as Record<string, unknown>
  /** The updated row this call echoes. */
  const task = (answer.task ?? {}) as Record<string, unknown>
  /** The row's blockers after the call, in stored order. */
  const blockedBy = Array.isArray(task.blockedBy) ? task.blockedBy.map(String).filter((entry) => entry !== "") : []
  /** The stored references that matched no task id and no subject. */
  const unresolved = Array.isArray(answer.unresolved) ? answer.unresolved.map(String) : []
  /** How many edges this call actually appended. */
  const added = Array.isArray(answer.added) ? answer.added.length : 0
  /** The row's edge set as text; `-` when it carries none. */
  const edges = blockedBy.length === 0 ? "-" : blockedBy.join(",")
  /** The edge sentence, naming a no-op as a no-op rather than a silent success. */
  const outcome = answer.idempotent === true ? "unchanged; the reference was already an edge" : `appended ${added} edge(s)`
  return `${fieldText(answer.taskId)} blockedBy=[${edges}] (${outcome})` + (unresolved.length === 0 ? "" : ` — WARNING: ${unresolved.join(", ")} name(s) no task on this board; kept verbatim`)
}

/**
 * The staged-plan render: the summary line, then one line per staged task.
 *
 * STAGED ROWS HAVE NO ID — approval mints `T1…` when the task reaches the board — so the id column
 * prints `-` rather than a number the record may later contradict. The lines carry subject, owner and
 * blockedBy, which is the DAG a captain needs to see BEFORE approving.
 * @param plan - the staged plan to render, or undefined when none is staged.
 * @returns the multi-line text a caller reads.
 */
function describeStagedPlan(plan: StagedPlan | undefined): string {
  if (plan === undefined) return "no staged plan"
  /** One line per staged task, in plan order. */
  const lines = plan.tasks.map((task) => {
    /** The blockers as written, or `-` when the task carries none. */
    const blockedBy = (task.blockedBy ?? []).filter((entry) => entry !== "")
    return `staged task id=- owner=${task.owner ?? "-"} blockedBy=${blockedBy.length === 0 ? "-" : blockedBy.join(",")} subject=${JSON.stringify(task.subject)}`
  })
  return [describePlan(plan), ...lines].join("\n")
}

/**
 * One list argument as a string array, or `undefined` when the caller sent no list at that key.
 *
 * The tool surface reads its arguments defensively (the registered parameter schema is advisory —
 * the harness's strict argument validation belongs to the typed `defineTool` path, not to the
 * `tools.register` seam this row uses), so every list is normalised here before it reaches a store.
 *
 * @param value - the raw argument at one key, of unknown shape.
 * @returns the entries as strings, or `undefined` when the key held no array.
 */
function stringList(value: unknown): string[] | undefined {
  return Array.isArray(value) ? value.map(String) : undefined
}

/**
 * Parse the `kind` a `create_task` call carries, refusing a word the board does not know.
 *
 * PARSE-DON'T-VALIDATE at the tool boundary (C7-4 F1): the requirement chain is a typed vocabulary, and
 * silently storing a typo would make a `repair` row indistinguishable from a typo'd one. An absent value
 * answers `undefined` so the store's own `work` default applies.
 * @param value - the raw argument at `task.kind` or its top-level alias.
 * @returns the parsed kind, or undefined when the caller sent none.
 * @throws when the value is not one of the five known kinds.
 */
function parseTaskKind(value: unknown): TaskKind | undefined {
  if (value === undefined || value === null || value === "") return undefined
  /** The word as the caller wrote it. */
  const text = String(value)
  if (!TASK_KINDS.includes(text as TaskKind)) throw new Error(`unknown task kind "${text}" (${TASK_KINDS.join(" | ")})`)
  return text as TaskKind
}

/**
 * Read a written blocker list back to the caller, one entry per reference, in written order.
 *
 * The WRITE-TIME half of R21: `agent_teams_plan {action:"create_task"}` answers with this, so a captain
 * learns what their text means while they are still writing the plan, instead of meeting it at approval
 * time as a board whose graph quietly flattened. Nothing here refuses a reference — a forward position
 * is legitimate — the reading only names the form.
 * @param plan - the plan as it stands, including the task just appended.
 * @param references - the references exactly as the caller wrote them.
 * @returns one `{ reference, form }` entry per reference, in order.
 */
function blockerReading(plan: StagedPlan, references: readonly string[]): Array<{ reference: string; form: BlockerForm }> {
  return references.map((reference) => ({ reference, form: classifyBlocker(plan, reference) }))
}

/**
 * The sentence the write-time reading prints: what resolved, and what named nothing this plan can
 * resolve. An empty string when every reference read as a form the approval can resolve.
 * @param blockers - the reading the tool is returning.
 * @returns one line, or `""` when nothing needs saying.
 */
function blockerSentence(blockers: unknown): string {
  if (!Array.isArray(blockers) || blockers.length === 0) return ""
  /** The entries whose form names nothing this plan can resolve. */
  const unknown = blockers.filter((entry: { form?: string }) => entry?.form === "unknown").map((entry: { reference?: string }) => String(entry?.reference ?? ""))
  /** The forms seen, in written order, so the answer shows how the rest WILL resolve. */
  const forms = [...new Set(blockers.map((entry: { form?: string }) => String(entry?.form ?? "?")))].join("/")
  if (unknown.length === 0) return ` — blocked_by reads as ${forms}`
  return ` — WARNING: blocked_by ${unknown.map((reference) => `"${reference}"`).join(", ")} name(s) no task this plan can resolve (only a position like "2", a staged subject, or a board id like "T2" resolves); approval will report it and draw no edge`
}

/**
 * The WRITE-TIME warning a `create_task` call earns when a WRITING task declares no path (contract C4).
 *
 * WHY NON-BREAKING, and why only three kinds: an empty `write_scopes` list is legitimate for a row that
 * really writes nothing, so the task is still created — but a `work`/`repair`/`integration` row whose
 * frozen contract allows NO path stops its writer on the first edit, and the captain must hear that at
 * the moment the scope was omitted instead of from a stalled member. `requirement`/`review` rows are
 * exempt because they do not write, so warning about them would train a reader to ignore the field.
 * @param kind - the kind the row will actually carry; absent means the store's own `work` default.
 * @param writeScopes - the list the call declared, or undefined when it declared none at all.
 * @param taskId - the id the row carries (`T<n>`), so the sentence names the row it is about.
 * @param subject - the subject as the caller wrote it.
 * @returns the warning sentence, or undefined when the row declares a path or does not write.
 */
function emptyScopesWarning(kind: TaskKind | undefined, writeScopes: readonly string[] | undefined, taskId: string, subject: string): string | undefined {
  /** The kind the store will record for this row; `work` is the tier's declared default. */
  const effectiveKind: TaskKind = kind ?? "work"
  if (effectiveKind !== "work" && effectiveKind !== "repair" && effectiveKind !== "integration") return undefined
  if ((writeScopes ?? []).length > 0) return undefined
  return `task ${taskId} "${subject}" (${effectiveKind}) was created with NO write scopes. Its frozen contract allows NO path: its writer must stop on the first edit and ask the captain. Remedy: declare the scopes now, or amend the contract before the first write — a scope added after approval needs a re-freeze and a new verify loop.`
}

/**
 * Describe one wire value for a refusal message, bounded so a long argument cannot bloat the sentence.
 * @param value - the raw argument at one key, of unknown shape.
 * @returns a short human reading of what the caller actually sent.
 */
function describeWireValue(value: unknown): string {
  if (value === null) return "null"
  if (Array.isArray(value)) return `an array of ${value.length}`
  if (typeof value === "object") return "an object"
  if (typeof value === "string") return value.length > 60 ? `a string ${JSON.stringify(value.slice(0, 60) + "…")}` : `a string ${JSON.stringify(value)}`
  return `a ${typeof value} (${String(value)})`
}

/** One `blocked_by` spelling exactly as the wire carried it, kept so a disagreement can name both sides. */
interface BlockerDeclaration {
  /** The argument path the caller used, spelled the way the tool documents it. */
  spelling: string
  /** The raw value at that path, of unknown shape. */
  value: unknown
}

/**
 * The task a `create_task` call is about to mint, named the way every R1 refusal names it (R4).
 * @param nextId - the id the call would mint (`T<n>`, the position approval mints).
 * @param subject - the subject as the caller wrote it.
 * @returns the `T1 ("subject")` form the refusal quotes.
 */
function namedTask(nextId: string, subject: string): string {
  return `${nextId} (${JSON.stringify(subject)})`
}

/**
 * Read the ONE dependency answer a `create_task` call must state (R1).
 *
 * The answer is either `blocked_by: [...]` — an array, possibly EMPTY, which is an explicit declaration
 * of independence — or `independent: true`. Every refusal here is deliberate:
 *   · a NON-ARRAY list is refused instead of dropped, because dropping it is exactly how the measured
 *     defect let a task become independently ready when its caller meant otherwise;
 *   · two aliases carrying DIFFERENT lists are refused instead of letting the nested one silently win;
 *   · a non-empty list beside `independent: true` is a contradiction, not an answer;
 *   · no answer at all is refused, because an edge is never inferred (`Out of scope`: a captain that
 *     does not know its DAG is asked, never guessed for).
 * @param raw - the `task` object as the caller sent it.
 * @param args - the whole tool arguments, which carry the top-level aliases.
 * @param nextId - the id this call would mint.
 * @param subject - the subject this call would store.
 * @returns the declared blockers (empty for a genuine root).
 * @throws when the call carries no answer, a non-array list, disagreeing aliases or a contradiction.
 */
function readDependencyAnswer(raw: Record<string, unknown>, args: any, nextId: string, subject: string): string[] {
  /** The task every refusal below names, so a caller never reads a bare "invalid". */
  const task = namedTask(nextId, subject)
  /** Every alias the call supplied, in the order the tool documents them. */
  const declarations: BlockerDeclaration[] = []
  if (raw.blocked_by !== undefined) declarations.push({ spelling: "task.blocked_by", value: raw.blocked_by })
  if (raw.blockedBy !== undefined) declarations.push({ spelling: "task.blockedBy", value: raw.blockedBy })
  if (args?.blocked_by !== undefined) declarations.push({ spelling: "blocked_by", value: args.blocked_by })
  for (const declaration of declarations) {
    if (Array.isArray(declaration.value)) continue
    throw new Error(`create_task for ${task} was given a NON-ARRAY blocked_by at ${declaration.spelling} (${describeWireValue(declaration.value)}): a non-array is never silently dropped. Fix: send an array of references — blocked_by: [] for a genuine root, or blocked_by: ["<blocker id or subject>"] — or independent: true, which is the only other accepted spelling.`)
  }
  /** Each supplied alias as a string list, so two of them can be compared. */
  const lists = declarations.map((declaration) => ({ spelling: declaration.spelling, list: (declaration.value as unknown[]).map(String) }))
  if (lists.length > 1) {
    // The FIRST supplied alias is the reference the others are measured against; which one wins is not
    // the point — any disagreement is refused, so no alias can quietly override another.
    /** The first spelling, and the first other spelling that disagrees with it. */
    const [first, ...rest] = lists
    /** The first disagreeing alias, if any. */
    const disagreement = rest.find((candidate) => candidate.list.length !== first.list.length || candidate.list.some((entry, at) => entry !== first.list[at]))
    if (disagreement !== undefined) {
      throw new Error(`create_task for ${task} was given TWO disagreeing spellings of blocked_by: ${first.spelling} reads ${JSON.stringify(first.list)} while ${disagreement.spelling} reads ${JSON.stringify(disagreement.list)}. All three spellings (task.blocked_by, task.blockedBy and top-level blocked_by) are accepted, but they must state ONE answer: send the list in a single spelling (or make both agree), or independent: true for a genuine root.`)
    }
  }
  /** Whether the caller declared independence with the boolean spelling. */
  const independent = raw.independent === true || args?.independent === true
  /** The declared blockers, or undefined when the caller supplied no list at all. */
  const blockedBy = lists.length === 0 ? undefined : lists[0].list
  if (blockedBy === undefined && !independent) {
    throw new Error(`create_task for ${task} must state its DEPENDENCY ANSWER: send blocked_by: [...] — an array, possibly [] for a genuine root — or independent: true. Nothing was staged and no edge was guessed for you, because a captain that does not know its DAG is asked, never guessed for. Fix: send blocked_by: [] for a genuine root, or list what must close first — blocked_by: ["<blocker id or subject>"] — or independent: true.`)
  }
  if (independent && blockedBy !== undefined && blockedBy.length > 0) {
    throw new Error(`create_task for ${task} is CONTRADICTORY: blocked_by is non-empty (${JSON.stringify(blockedBy)}) while independent: true says the task has no blockers. Fix: either keep the blockers and drop independent: true, or drop the list and send blocked_by: [] if this task really is a root.`)
  }
  return blockedBy ?? []
}

/**
 * Refuse a self-reference or a cycle before the prospective graph is written (R1).
 *
 * A task that blocks itself, or a group that blocks each other, can never become ready: `readyTasks`
 * never releases it, so it can never be claimed or dispatched, and neither `claim` nor `depend` can
 * remove an edge afterwards. Both are refused HERE, at write time, not only by `depend` — the measured
 * defect was that only `depend` checked.
 * @param edges - the prospective graph, task id → resolved blocker ids.
 * @param subjects - the prospective graph's subjects, so the refusal can quote a readable label.
 * @param nextId - the id the call would mint, which is the task the refusal names.
 * @param task - the `T1 ("subject")` form of that task.
 * @param selfReferences - the declarations of this call that resolved back to its own id.
 * @throws when this task refers to itself, or when the prospective graph carries a cycle.
 */
function assertNoDependencyCycle(
  edges: ReadonlyMap<string, readonly string[]>,
  subjects: ReadonlyMap<string, string>,
  nextId: string,
  task: string,
  selfReferences: readonly string[],
): void {
  /** One id, labelled with its subject when the prospective graph has one. */
  const label = (id: string): string => subjects.has(id) ? namedTask(id, subjects.get(id) as string) : id
  if (selfReferences.length > 0) {
    throw new Error(`create_task for ${task} declares a SELF-REFERENCE: blocked_by names ${selfReferences.map((reference) => JSON.stringify(reference)).join(", ")}, which is this very task (${nextId}). A task that blocks itself can never become ready, so it could never be claimed or dispatched. Fix: remove its own subject and its own id (${nextId}) from blocked_by and name the task that must close first — or send blocked_by: [] / independent: true for a genuine root.`)
  }
  /** The first cycle the prospective graph carries, if any. */
  const cycle = dependencyCycle(edges)
  if (cycle === undefined) return
  throw new Error(`create_task for ${task} would create a dependency CYCLE ${cycle.map(label).join(" -> ")} — every task on it would wait for itself, so no task on it could ever be claimed or dispatched, and no verb can remove an edge afterwards. Fix: leave this task out of the loop — send it with blocked_by: [] (or independent: true) and give the ordering to the other task, then re-send this call.`)
}

/**
 * Refuse write-scope overlap that no dependency path orders (R2), the approval-time guard.
 *
 * Two tasks that may write the SAME paths and neither of which runs after the other could edit one file
 * concurrently. Approval names the first such pair and the two remedies it accepts, because those are
 * the only exits the contract allows: an edge, or disjoint scopes (there is no override flag).
 * @param plan - the plan about to be approved.
 * @throws when a clashing pair exists, naming the pair, the scopes and both remedies.
 */
function assertScopesOrdered(plan: StagedPlan): void {
  /** The first unordered, overlapping pair the plan carries. */
  const [clash] = scopeClashes(plan)
  if (clash === undefined) return
  throw new Error(`plan ${plan.planId} was REFUSED: ${namedTask(clash.first.id, clash.first.subject)} and ${namedTask(clash.second.id, clash.second.subject)} declare OVERLAPPING write scopes (${JSON.stringify(clash.first.scope)} and ${JSON.stringify(clash.second.scope)}) and NEITHER depends on the other, so both could write the same files at the same time. Fix it either way: add a dependency edge so one runs after the other (create ${clash.second.id} with blocked_by: ["${clash.first.id}"], or agent_teams_task {action:"depend", task_id:"${clash.second.id}", blocked_by:["${clash.first.id}"]}), or make the two scopes disjoint so each task owns its own paths.`)
}

/**
 * Refuse an incomplete or cyclic staged graph at approval (R11), whichever verb staged it.
 *
 * `create_task` checks its own edge at write time, but `edit` BULK-REPLACES the task list: before R11
 * it accepted a task carrying no `blockedBy` at all, a self-reference and a cycle, and approval wrote
 * whatever it was given. Approval is where every staging path meets, so it re-validates the WHOLE plan
 * through the same pure predicate `create_task` uses: every task must answer (`blockedBy: []` is a
 * complete answer for a genuine root) and the graph must contain no self-edge and no cycle. Nothing
 * legitimate is refused — the empty-plan sentence keeps its own precedence, and the 0-member/0-task
 * shell carries no task to answer for.
 * @param plan - the plan about to be approved.
 * @throws when a staged task states no dependency answer, or the graph carries a self-edge or a cycle.
 */
function assertPlanGraph(plan: StagedPlan): void {
  /** The first whole-graph defect the plan carries, in plan order. */
  const defect = planGraphDefect(plan)
  if (defect === undefined) return
  if (defect.kind === "unanswered") {
    throw new Error(`plan ${plan.planId} was REFUSED: staged task ${namedTask(defect.id, defect.subject)} states NO dependency answer, so the plan's graph is incomplete — every staged task MUST answer, a task a bulk edit replaced included. The accepted answers are blocked_by: [...] (an array, possibly [] for a genuine root) or independent: true; nothing was approved, because a captain that does not know its DAG is asked, never guessed for. Fix: re-send the plan with agent_teams_plan {action:"edit", tasks:[...]} giving ${defect.id} blocked_by: [] (or the tasks that must close first), then approve again.`)
  }
  /** The plan's own ids → subjects, so a refusal prints a readable path. */
  const subjects = new Map(plan.tasks.map((task, index) => [planTaskId(index), task.subject]))
  /** One id, labelled with its subject when the plan answers for it. */
  const label = (id: string): string => subjects.has(id) ? namedTask(id, subjects.get(id) as string) : id
  if (defect.kind === "self-edge") {
    throw new Error(`plan ${plan.planId} was REFUSED: its staged graph carries a dependency SELF-EDGE ${label(defect.id)} -> ${label(defect.id)} — the task is its own blocker, so it could never become ready, and no verb can remove the edge afterwards. Fix: re-send the plan with agent_teams_plan {action:"edit", tasks:[...]} without that task's own id or subject in its blocked_by — blocked_by: [] for a genuine root, or name the task that must close first — then approve again.`)
  }
  throw new Error(`plan ${plan.planId} was REFUSED: its staged graph carries a dependency CYCLE ${defect.path.map(label).join(" -> ")} — every task on it waits for itself, so none could ever be claimed or dispatched, and no verb can remove an edge afterwards. Fix: re-send the plan with agent_teams_plan {action:"edit", tasks:[...]} and drop one edge of the loop — give one task on that path blocked_by: [] (or a blocker outside the loop) — then approve again.`)
}

/**
 * Refuse a parent chain that revisits an id, naming the loop.
 *
 * The chain is walked from the derived parent upward through the records. A cycle can only reach disk
 * through a hand-edited record — the link is written once, at approval, and no verb rewrites it — which
 * is exactly why the walk must terminate on data it did not write: the projection in `graph-model.ts`
 * follows the same field, and an unbounded walk there would hang a render instead of refusing a write.
 * @param workspace - the workspace holding the records.
 * @param parent - the derived parent, already read.
 * @throws when following `parentTeamId` from the parent revisits an id.
 */
function assertParentChainAcyclic(workspace: string, parent: TeamRecord): void {
  /** The ids already walked, mapped to their position in the path, so the loop can be quoted. */
  const at = new Map<string, number>()
  /** The chain walked so far, oldest first. */
  const path: string[] = []
  /** The record being walked; `undefined` once the chain reaches a root team. */
  let cursor: TeamRecord | undefined = parent
  while (cursor !== undefined) {
    /** The position this id already occupies, when it was walked before — the cycle. */
    const seenAt = at.get(cursor.teamId)
    if (seenAt !== undefined) {
      throw new Error(`agent_teams_plan approve REFUSED: the parent chain of ${parent.teamId} comes back to ${cursor.teamId} — it carries a CYCLE ${[...path.slice(seenAt), cursor.teamId].join(" -> ")}, and a graph projection would never terminate on it. Nothing was created. This chain cannot be written by any tool (the link is stamped ONCE, at approval), so the record was edited by hand: fix the \`parentTeamId\` field of ${cursor.teamId} under .mpd/team/teams/ and approve again.`)
    }
    at.set(cursor.teamId, path.length)
    path.push(cursor.teamId)
    cursor = cursor.parentTeamId === undefined || cursor.parentTeamId === "" ? undefined : readTeam(workspace, cursor.parentTeamId)
  }
}

/**
 * The team an approval NESTS the new team under, DERIVED from the records instead of from an argument.
 *
 * THE SEAM (`cellwork` wave 4, contract D2 option b). A subcell's subcaptain is a MEMBER of the parent
 * team's roster — the executor recorded its handle there when the parent raised it — so the parent link
 * is a fact the workspace already holds, not a value a caller must restate. Deriving it here means the
 * tool surface spends no context on a new argument, a plan carries nothing a model can mistype, and no
 * caller can file its team inside a box that was never granted to it.
 *
 * THREE DELIBERATE NEGATIVES, each with a consequence a test can observe:
 *   - NOTHING RESOLVES when the session is on no live roster (or on a team that ENDED, or whose staged
 *     plan was archived without approval — {@link isLiveTeam} is the filter): the new team is a ROOT
 *     team. A sub-team is therefore never born inside a finished parent.
 *   - A LEAD NEVER NESTS UNDER ITS OWN TEAM: a captain that stages a second wave in the same session is
 *     still that team's Lead, so its new team is a SIBLING, not a child. Without this rule every later
 *     wave would silently become a subcell of the previous one.
 *   - TWO ROSTERS REFUSE, they never guess: a session recorded on more than one live roster makes the
 *     box ambiguous, and an approval that guessed would draw a nesting the records do not state.
 * @param workspace - the workspace the records live in.
 * @param sessionId - the approving session.
 * @param lineage - the ancestors the harness recorded for this caller (a forked or resumed session).
 * @returns the single live team this session is a MEMBER of, or undefined for a root team.
 * @throws when the caller is on more than one live roster, or the derived chain carries a cycle.
 */
function deriveParentTeam(workspace: string, sessionId: string, lineage: readonly string[]): TeamRecord | undefined {
  /** Every spelling that identifies this caller, the same set the board verbs resolve by. */
  const caller = [sessionId, ...lineage].filter((value) => value !== "")
  /** The archive index, read once for the liveness test every candidate passes. */
  const archive = readArchivedPlanIndex(workspace)
  /** The LIVE teams whose ROSTER records this caller, a team it merely leads excluded. */
  const candidates = listTeams(workspace).filter((record) =>
    recordNamesMember(record, caller) && !recordNamesLead(record, caller) && isLiveTeam(record, archive))
  /** The single parent this session belongs to, if exactly one. */
  const [parent, ...rest] = candidates
  if (parent === undefined) return undefined
  if (rest.length > 0) {
    throw new Error(`agent_teams_plan approve REFUSED: this session is on the roster of ${candidates.length} live teams (${candidates.map((record) => record.teamId).join(", ")}), so a sub-team nested under one of them would be a guess — and a box in the wrong team is a picture the records do not state. Nothing was created. Fix: approve from a session that belongs to ONE team (each team's own roster is on agent_teams_plan {action:"status"}), or wait for all but the parent team to end.`)
  }
  assertParentChainAcyclic(workspace, parent)
  return parent
}

/**
 * Refuse a claim whose declared blockers are not satisfied (R3), through dispatch's OWN predicate.
 *
 * `blockingDependencies` is what `readyTasks` and `taskVisual` call, so the claim path and the dispatch
 * path cannot disagree about readiness — that disagreement was the measured defect: dispatch refused the
 * pairing with "not ready (blocked by T1)" while `claim` wrote `in_progress` anyway. OPT-1 is preserved
 * by construction: a FAILED blocker is in the predicate's `failed` list, never in `blocking`.
 * @param board - the record's tasks, as the claim read them.
 * @param task - the row being claimed.
 * @throws when at least one declared blocker still blocks, naming the blockers and a concrete fix.
 */
function assertClaimReady(board: readonly TeamTaskRecord[], task: TeamTaskRecord): void {
  /** The blockers that still block, through the predicate every readiness read uses. */
  const { blocking } = blockingDependencies(board, task.blockedBy)
  if (blocking.length === 0) return
  /** One blocker, labelled with its subject when the board holds the row. */
  const label = (id: string): string => {
    /** The blocker's own row, when the board has one. */
    const row = board.find((candidate) => candidate.id === id)
    return row === undefined ? id : namedTask(id, row.subject)
  }
  /** The blockers whose ids name no task on this board — references that can never be satisfied. */
  const dangling = blocking.filter((id) => !board.some((candidate) => candidate.id === id))
  /** The first blocker, which is the one the fix acts on. */
  const first = blocking[0]
  throw new Error(`task ${namedTask(task.id, task.subject)} is BLOCKED by ${blocking.map(label).join(", ")}: ${blocking.length === 1 ? "the declared blocker is" : "the declared blockers are"} not satisfied, and agent_teams_dispatch refuses the same pairing through the same readiness predicate (its reason reads "not ready (blocked by ${blocking.join(", ")})"). Fix: close ${first} first with agent_teams_task {action:"complete", task_id:"${first}"} — or use {action:"fail", task_id:"${first}"} if it will never be done, because a failed blocker releases its dependents (OPT-1) — then claim ${task.id} again.` + (dangling.length === 0 ? "" : ` NOTE: ${dangling.join(", ")} name(s) no task on this board (a dangling reference that can never be satisfied), so ${namedTask(task.id, task.subject)} can never be claimed. Fix: fail this row with agent_teams_task {action:"fail", task_id:"${task.id}"}, then have the team's Lead append a REPLACEMENT task with agent_teams_plan {action:"create_task", task:{subject, description, blocked_by:[...]}} that carries the corrected blocked_by. A failed row is never reopened, and re-creating the dangling reference will not make it satisfiable.`))
}

/**
 * The adapter facade for THIS apply.
 *
 * LAZY, like every other row that reaches the shared adapter: the facade probes `mpdDsh` on each use
 * and caches only a successful STRICT read, so a sibling row's provider that is still starting cannot
 * hand this row a private adapter for the session. The one-time diagnostic line (`mounted:` /
 * `pending:` / `fallback:`) is the shared resolver's, labelled with this row's id.
 */
function adapterFor(ctx: any): DshAdapter {
  return createLazyDshAdapter(ctx, { label: "mpd-team-core" })
}

/** The calling session's id, or `"workspace"` when the surface has no session (a web route). */
function sessionIdOf(exec: DshToolExec | undefined): string {
  /** The calling agent, read defensively: a route-driven call may carry no session at all. */
  const agent = exec?.agent as any
  /** Candidate session id, trying the session, then the flattened field, then the agent id. */
  const id = agent?.session?.id ?? agent?.sessionId ?? agent?.id
  return typeof id === "string" && id !== "" ? id : "workspace"
}

/**
 * The OTHER session ids this call's own session descends from, as the harness recorded them (C7-4 F5).
 *
 * A captain session that FORKS or RESUMES is given a fresh id while `teams.json` and the team record
 * keep the original, and the one durable link back is the parent the harness stamps on the new session
 * (`agent.session.header.parentSession`). Resolution accepts it, so the team is not lost to the churn —
 * and an ordinary session, whose header carries no parent, degrades to the exact-id match it always had.
 * @param exec - the tool execution, read defensively because a route-driven call may carry no session.
 * @returns the recorded ancestor session ids, deduplicated; empty when the harness recorded none.
 */
function sessionLineageOf(exec: DshToolExec | undefined): string[] {
  /** The calling agent, read defensively. */
  const agent = exec?.agent as any
  /** The session header, where the harness records the lineage it knows. */
  const session = agent?.session
  /** The parent spellings the harness may carry, at either nesting the other reads use. */
  const candidates = [session?.header?.parentSession, session?.parentSession]
  /** The usable ids, deduplicated. */
  const ids = candidates.filter((value): value is string => typeof value === "string" && value !== "")
  return [...new Set(ids)]
}

/**
 * Whether the harness RECORDED this call's session as a DELEGATION CHILD (C7-4 F5's heal guard).
 *
 * A member's own session names the captain as its parent, so without this guard a member's board write
 * would read as a churned Lead and be healed into `leadHistory` — the opposite of the fix. The predicate
 * is the repository's OWN captain rule (`origin: "subagent"` or a depth of 1+), and a SEEDED FORK carries
 * neither, which is exactly the session churn this arm serves.
 * @param exec - the tool execution, read defensively.
 * @returns true when the session is a recorded delegation child.
 */
function sessionIsDelegatedChild(exec: DshToolExec | undefined): boolean {
  /** The session header, where the harness records the delegation facts. */
  const header = (exec?.agent as any)?.session?.header
  if (header?.origin === "subagent") return true
  /** The recorded depth, non-numeric when the harness never set one. */
  const depth = Number(header?.delegationDepth)
  return Number.isFinite(depth) && depth >= 1
}

/** The session TITLE the harness gives a caller (the persona prompt prefix), or `""`. */
function sessionTitleOf(exec: DshToolExec | undefined): string {
  return String((exec?.agent as any)?.session?.header?.title ?? "")
}

/** Whether the "identity resolves from the RECORD" line has been written (ONE per process). */
let recordIdentityReported = false

/**
 * The caller's OFFICIAL team identity, or undefined — plus the ONE line that documents the
 * RECORD-DERIVED path on a generation whose roster API is gone (A1 item 2).
 *
 * 0.2.2-rc.2 removed `tryMembership`, so release/depend/complete/fail and the dispatch lead gate
 * keep their name/role from the mpd team RECORD (`callerIdentity` + `recordNamesLead`) instead of
 * the official plane. That is the DOCUMENTED path on a task-board-only host, and it is logged once
 * per process the first time the plane cannot answer — never per call, and never a silent change.
 * @param dsh the adapter (membership read plus the roster pre-flight).
 * @param exec the tool exec whose agent is the caller.
 * @returns the official membership, or undefined when the plane cannot answer (callers then use their
 *   own record-derived spellings).
 */
function officialTeamMembership(dsh: DshAdapter, exec: DshToolExec): { role?: string; name?: string } | undefined {
  try {
    /** The official plane's answer for this caller. */
    const membership = dsh.teamMembership(exec.agent) as { role?: string; name?: string } | undefined
    // The plane answered: nothing to document.
    if (membership !== undefined) return membership
    // The roster API is GONE on this generation, so the record-derived path is what runs. ONE line,
    // ONCE per process, and only when the capability says the plane is absent.
    if (dsh.capabilities().teamRoster === false && !recordIdentityReported) {
      recordIdentityReported = true
      rowLogLine("mpd-team-core", "[mpd-team-core] team identity: the official roster plane is unavailable on this host generation (0.2.2-rc.2 removed tryMembership) — release/depend/complete/fail and the dispatch lead gate resolve the caller from the mpd team RECORD (its session id, its own roster row, the recorded lead id); this is the documented path, not a guess")
    }
    return membership
  } catch {
    // A team call must never fail because a capability probe did: the record path still runs.
    return undefined
  }
}

/** Who a caller's own identity says it is on one team record — see {@link callerIdentity}. */
interface CallerIdentity {
  /** The roster row this caller IS, or undefined when the durable roster does not name it. */
  ownMember?: TeamMemberRecord
  /**
   * The recorded ancestors this caller may present as its own identity.
   *
   * NON-EMPTY only for a caller the roster does not name; see {@link callerIdentity}.
   */
  ancestry: readonly string[]
}

/**
 * The identity a caller may present on ONE record: its own member row, and the ancestors it may borrow.
 *
 * WHY THE NARROWING EXISTS (PR #42 review, F-B/CWE-863; widened to the whole plane by T12). `lineage` is
 * the CAPTAIN-continuity link (C7-4 F5): a forked or resumed Lead gets a fresh session id while the
 * record keeps the original, and the harness-recorded `parentSession` is the one durable way back. But a
 * SPAWNED MEMBER's session names the Lead as its parent too, so adding the ancestors unconditionally let
 * a roster member inherit the Lead's spelling — and with it the Lead close override on another member's
 * row (F-B) and the live-append authorization (F-A, CWE-862). Worse, a RESUMED member's id is neither its
 * `executorRef` nor any Lead id, so the old id-only member guard read the seat as a forked Lead and the
 * churn heal promoted it into `leadHistory`.
 *
 * THE DECISION IS THE RECORD'S, NOT THIS FILE'S: {@link memberIdentityOf} in `team-store.ts` is the ONE
 * narrowing (own id → recorded ancestor → persona title over the seat's ROLE, then its stored name), and both this
 * identity and `team-actions.ts#leadAuthorityOf` call it, so they can never disagree. A caller the roster
 * NAMES — even ambiguously — borrows NO ancestry; only a caller the roster does not name (the ordinary
 * Lead, the genuine fork) keeps the C7-4 behaviour unchanged.
 * @param record - the record the caller's membership is decided against.
 * @param sessionId - the caller's own session id.
 * @param title - the session title the harness gave the caller (the persona prompt prefix).
 * @param lineage - the ancestors the harness recorded for this caller.
 * @returns the caller's member row (when the roster names one uniquely) and the ancestry it may present.
 */
function callerIdentity(record: TeamRecord, sessionId: string, title: string, lineage: readonly string[]): CallerIdentity {
  /** The roster identity this record's own narrowing rule grants the session. */
  const identity = memberIdentityOf(record, sessionId, title, lineage)
  if (!identity.named) return { ancestry: lineage }
  return identity.member === undefined ? { ancestry: [] } : { ownMember: identity.member, ancestry: [] }
}

/** The Lane A tool that removes ONE member's worktree directory and its branch; named once. */
const WORKTREE_REMOVE_TOOL = "mpd_worktree_remove"

/** The tool whose WHOLE-LIST write carries a wave's checklist; probed before it is ever called. */
const TODO_TOOL_NAME = "todo_write"

/**
 * The longest the bundled `todo_write` seed may take, in milliseconds.
 *
 * WHY THE ROW OWNS THIS BOUND. `dsh.executeTool` uses a caller `signal` INSTEAD of any timeout
 * (`input.signal ?? timeoutSignal(input.timeoutMs ?? DEFAULT_TOOL_TIMEOUT_MS)` in the adapter), so a
 * call that supplies neither is bounded only by the adapter's 120 s default. The seed is the LAST act
 * of an approval that already succeeded, so it must not hold the answer for minutes: a whole-list
 * checklist write is local and small, and 10 s is generous for it. {@link seedSignal} composes this
 * bound with the caller's own cancellation.
 */
const SEED_TIMEOUT_MS = 10_000

/**
 * The cancellation the bundled `todo_write` seed runs under.
 *
 * BOTH sources, because the adapter accepts only ONE: `executeTool` computes
 * `input.signal ?? timeoutSignal(input.timeoutMs ?? default)`, so a caller signal REPLACES the timeout
 * (verified against the shipped adapter before this fix). Handing over `exec.signal` alone would let a
 * wedged write outlive its turn; handing over a timeout alone would drop the caller's cancellation.
 * Composition ends the seed on EITHER event. The goal ANCHOR is deliberately not wrapped this way:
 * `mpdGoal.anchor` owns its own cancellation through the goal tools' contract.
 * @param upstream - the approving call's own cancellation, when the harness supplied one.
 * @returns the combined signal; a runtime without `AbortSignal.any`/`timeout` degrades to the caller's
 *          own signal — exactly what this row passed before the bound existed.
 */
function seedSignal(upstream: AbortSignal | undefined): AbortSignal | undefined {
  try {
    /**
     * The platform's signal constructors, read structurally: the type surface differs between the
     * Node and Bun programs, and a partial runtime must degrade rather than fail an approval.
     */
    const platform = AbortSignal as unknown as { timeout?: (ms: number) => AbortSignal; any?: (signals: AbortSignal[]) => AbortSignal }
    if (typeof platform?.timeout !== "function") return upstream
    /** The bounded seed clock, minted per approval so two approvals never share one. */
    const bounded = platform.timeout(SEED_TIMEOUT_MS)
    if (upstream === undefined) return bounded
    return typeof platform.any === "function" ? platform.any([upstream, bounded]) : upstream
  } catch {
    // A runtime that refuses the composition keeps the caller's signal — never "no cancellation".
    return upstream
  }
}

/**
 * The slice of the `mpdGoal` service this row consumes, declared STRUCTURALLY on purpose.
 *
 * The authoritative declaration is `packages/mpd-goal-plugin/src/index.ts` (`MpdGoalService`); a
 * source import would add a cross-package coupling the independence inventory may only SHRINK, and
 * the two rows meet through a SERVICE at runtime anyway. A composition without the goal row leaves
 * `ctx.get("mpdGoal")` undefined, and an approval simply anchors no goal.
 */
interface GoalBridge {
  /**
   * Put a durable goal in place, keeping any unfinished goal already current.
   * @param exec - the tool exec carrying the calling agent, forwarded verbatim.
   * @param input - the objective the goal carries and the token naming what asked for it.
   * @returns the anchor outcome; `ok:false` carries the harness's own refusal in `error`.
   */
  anchor(exec: unknown, input: { objective: string; source: string }): Promise<{ ok: boolean; created: boolean; goal?: { id?: string } | null; error?: string; note?: string }>
}

/**
 * Whether `todo_write` is registered in the CALLING agent's own view.
 *
 * The probe is `hasTool` WITH the live agent, exactly like the roster gate's `hasStagingTool`: that
 * is the view that would EXECUTE the call (host globals + the preset plane mounted as the scope's
 * parent), so a probe and the call it promises cannot come from different planes. A missing seam (a
 * partial adapter double) or a throwing probe reads FALSE — the degrade step, never a throw.
 * @param dsh - the adapter facade.
 * @param agent - the live agent whose own view is probed.
 * @returns true only when the adapter answered positively for that agent's view.
 */
function hasTodoTool(dsh: DshAdapter, agent: unknown): boolean {
  if (typeof dsh.hasTool !== "function") return false
  try {
    return dsh.hasTool(TODO_TOOL_NAME, agent) === true
  } catch {
    return false
  }
}

/**
 * Bundle the durable GOAL and the TODO checklist into ONE successful approval (wave requirement 4).
 *
 * WHY HERE. Approval is the one moment a wave stops being text and becomes work, so it is the only
 * place the three mechanisms can start TOGETHER: the team record is already written (and the plan
 * archived unless a member's spawn stopped the sequence) by the time this runs, and the caller is
 * about to read "approved". Both effects are ADDITIONS to an approval that has already succeeded —
 * each is wrapped on its own, a failure logs ONE line and never changes the result, and a composition
 * without the service or the tool simply skips the effect rather than failing the wave.
 * @param ctx - the cordis context, read for the optional `mpdGoal` service.
 * @param dsh - the adapter facade: the tool probe, the internal call and the row log.
 * @param exec - the approving call's exec, carrying the live agent the effects are attributed to.
 * @param plan - the plan this approval built the team from.
 */
async function bundleApprovalEffects(ctx: { get?: (id: string) => unknown }, dsh: DshAdapter, exec: DshToolExec, plan: StagedPlan): Promise<void> {
  // ── 1. THE DURABLE GOAL ────────────────────────────────────────────────────
  // The objective a later reader sees is what the team is FOR; the plan's name is the fallback a
  // plan staged without a description leaves, so the goal is never created with an empty objective.
  /** The objective the goal carries: the plan's description, falling back to its name. */
  const objective = plan.description !== "" ? plan.description : plan.name
  try {
    /** The goal row's service; absent in a composition that does not mount that row. */
    const bridge = ctx.get?.("mpdGoal") as GoalBridge | undefined
    if (bridge !== undefined && typeof bridge.anchor === "function") {
      /** The anchor outcome; the service KEEPS any unfinished goal already current. */
      const outcome = await bridge.anchor(exec, { objective, source: "team" })
      if (outcome?.ok === false) dsh.rowLog("mpd-team-core", "goal anchor refused after approval: " + String(outcome.error ?? "unknown"))
    }
  } catch (error) {
    // Never fatal: the approval already happened, so a broken bridge costs one diagnostic line.
    dsh.rowLog("mpd-team-core", "goal anchor failed after approval: " + String((error as Error)?.message ?? error))
  }
  // ── 2. THE TODO CHECKLIST ──────────────────────────────────────────────────
  // ONE pending item per staged task, written through `todo_write` — a WHOLE-LIST replace, which is
  // the right effect here and only here: an approval starts a new wave, so the checklist it seeds
  // IS the wave's checklist. A plan with NO tasks seeds nothing, because writing `[]` would ERASE a
  // checklist the captain already holds, the opposite of what this requirement asks for.
  if (plan.tasks.length === 0) return
  if (!hasTodoTool(dsh, exec.agent)) return
  try {
    /** The harness's own result; a marked error is logged, never thrown at the approval. */
    const result = await dsh.executeTool({
      name: TODO_TOOL_NAME,
      arguments: { todos: plan.tasks.map((task) => ({ content: task.subject, status: "pending" })) },
      agent: exec.agent,
      // BOUNDED AND CANCELLABLE: a caller signal would REPLACE the adapter's timeout, so the two are
      // composed here instead of trusting either one alone.
      signal: seedSignal(exec.signal),
    })
    if (result.isError === true) dsh.rowLog("mpd-team-core", "todo seed failed after approval: " + String(result.error ?? "the tool returned an error result"))
  } catch (error) {
    // Same rule as the anchor: the wave is already approved, so one line and no rethrow.
    dsh.rowLog("mpd-team-core", "todo seed failed after approval: " + String((error as Error)?.message ?? error))
  }
}

/** The documented nesting bound used when `cellwork.depthMax` is absent or unusable (cellwork's own default). */
const DEFAULT_DEPTH_MAX = 3

/**
 * The nesting bound this workspace declares, read through the optional `mpdConfig` service.
 *
 * THE SAME KNOB CELLWORK READS (`cellwork.depthMax`), deliberately: the refactor's whole point is that a
 * team and a cell share ONE policy instead of each keeping its own copy. The accepted range mirrors
 * cellwork's own knob rule (a whole number 1..8), and anything else falls back to the SAME documented
 * default rather than failing a boot — a misconfigured knob must not make a read surface throw.
 *
 * ONE LAYER, DECLARED (review nit 3): this reads the `mpd.jsonc` layer only. Cellwork's own reader also
 * accepts a ROW-config value (`cellwork.depthMax` in the patch's `config:` block); this row declares no
 * config schema of its own, so a row-declared value would be invisible here. The shipped patch declares
 * none, so there is no live divergence — and if one is ever added, it belongs in this reader too.
 * @param service - the row's optional-service lookup (`ctx.get(id, false)`), contained by the caller.
 * @returns the bound, never null and never zero.
 */
function depthMaxOf(service: (id: string) => unknown): number {
  try {
    /** The config row's published service, when this composition mounts it. */
    const config = service("mpdConfig") as { get?: (key?: string) => unknown } | undefined
    /** The declared value, read through the dotted key the knob lives under. */
    const raw = typeof config?.get === "function" ? config.get("cellwork.depthMax") : undefined
    if (typeof raw === "number" && Number.isInteger(raw) && raw >= 1 && raw <= 8) return raw
  } catch {
    // A throwing config service is a composition fact, not a reason to fail a reader: the default wins.
  }
  return DEFAULT_DEPTH_MAX
}

/**
 * The undelivered-mail bound this workspace declares, read through the optional `mpdConfig` service.
 *
 * THE ONE KNOB BOTH SENDING TOOLS READ (contract C3): `cellwork_send` and `agent_teams_mail` pass the
 * resolved number into the SAME `sendMany`, so the bound can never differ between the two surfaces and
 * "use the other mail tool" is not an escape. The key is `mail.maxUndelivered`, the shipped default is
 * 8, and an absent, unreadable or unusable value falls back to that default rather than failing a send.
 * @param service - the row's optional-service lookup (`ctx.get(id, false)`), contained by the caller.
 * @returns the bound to enforce; `0` means the bound is disabled.
 */
function mailBoundOf(service: (id: string) => unknown): number {
  try {
    /** The config row's published service, when this composition mounts it. */
    const config = service("mpdConfig") as { get?: (key?: string) => unknown } | undefined
    if (typeof config?.get !== "function") return DEFAULT_MAIL_MAX_UNDELIVERED
    return mailMaxUndeliveredOf((key) => config.get?.(key))
  } catch {
    // A throwing config service is a composition fact, not a reason to fail a send: the default wins.
    return DEFAULT_MAIL_MAX_UNDELIVERED
  }
}

/**
 * Walk one team's parent chain and answer its nesting depth.
 *
 * The walk is BOUNDED by a visited set, because a hand-edited record can carry a cycle and a read surface
 * must answer rather than spin. A missing ancestor is reported, not hidden: the depth measured so far is
 * still the honest part of the answer.
 * @param workspace - the workspace to read.
 * @param teamId - the team whose chain is measured.
 * @returns the number of ancestors followed, and why the chain could not be read to its root.
 */
function teamDepthOf(workspace: string, teamId: string): { depth: number; reason?: string } {
  /** The team ids already visited, so a cycle terminates instead of spinning. */
  const seen = new Set<string>()
  /** The team whose record is read next; `undefined` once the root is reached. */
  let current: string | undefined = teamId
  /** How many parent links were followed. */
  let depth = 0
  while (current !== undefined) {
    if (seen.has(current)) return { depth, reason: `the parent chain of ${JSON.stringify(teamId)} is cyclic (it revisits ${JSON.stringify(current)})` }
    seen.add(current)
    /** The record whose parent link is followed next. */
    const record = readTeam(workspace, current)
    if (record === undefined) {
      return { depth, reason: depth === 0 ? `no team record is named ${JSON.stringify(teamId)}` : `the parent chain of ${JSON.stringify(teamId)} names ${JSON.stringify(current)}, which is not on disk` }
    }
    if (record.parentTeamId === undefined || record.parentTeamId === "") return { depth }
    current = record.parentTeamId
    depth += 1
  }
  return { depth }
}

/**
 * Read one member's context occupancy and seat state.
 *
 * The pressure read is delegated to the adapter's own seam (`contextPressure`), which answers
 * `unavailable` for a session it cannot resolve instead of inventing numbers — so this function never
 * guesses a window either. Total: an unknown team, an unknown member or a seat never raised all answer a
 * `reason` beside null numbers rather than throwing.
 * @param workspace - the workspace to read.
 * @param teamId - the team whose roster is searched.
 * @param memberName - the member, by display name or member id.
 * @param pressureOf - the adapter's occupancy seam, bound by the caller.
 * @returns the reading; `provenance` says which numbers are real observations.
 */
function memberContextOf(
  workspace: string,
  teamId: string,
  memberName: string,
  pressureOf: (target: string) => DshContextPressure,
): MemberContextReading {
  /** The record the member is looked up on. */
  const record = readTeam(workspace, teamId)
  if (record === undefined) {
    return { member: memberName, usedTokens: null, windowTokens: null, ratio: null, provenance: "unavailable", reason: `no team record is named ${JSON.stringify(teamId)}` }
  }
  /** The seat this call names, by display name or by member id. */
  const member = record.members.find((row) => row.name === memberName || row.id === memberName)
  if (member === undefined) {
    return { teamId, member: memberName, usedTokens: null, windowTokens: null, ratio: null, provenance: "unavailable", reason: `no member ${JSON.stringify(memberName)} is on the roster of team ${teamId}` }
  }
  // NO HANDLE MEANS NO OBSERVATION: a seat that was never raised has no session for the meter to report,
  // and reading the empty string would be a lookup that answers "unavailable" for the wrong reason.
  /** The occupancy the meter reports for this seat, or the honest empty reading when nothing was raised. */
  const pressure: DshContextPressure = member.executorRef === undefined
    ? { usedTokens: null, windowTokens: null, ratio: null, provenance: "unavailable" }
    : pressureOf(member.executorRef)
  return {
    teamId,
    member: member.name,
    ...(member.mode === undefined ? {} : { mode: member.mode }),
    ...(member.fenced === true ? { fenced: true } : {}),
    ...(member.fencedReason === undefined ? {} : { fencedReason: member.fencedReason }),
    usedTokens: pressure.usedTokens,
    windowTokens: pressure.windowTokens,
    ratio: pressure.ratio,
    provenance: pressure.provenance,
    ...(member.contextCheckpoint === undefined ? {} : { contextCheckpoint: member.contextCheckpoint }),
    ...(member.executorRef === undefined ? { reason: "the seat has no executor handle yet (never raised), so no session occupancy was observed" } : {}),
  }
}

/**
 * One team's depth budget, as {@link MpdTeamsService.depthBudget} answers it.
 * @param workspace - the workspace to read.
 * @param teamId - the team whose chain is measured.
 * @param depthMax - the configured nesting bound, read by the caller.
 * @returns the depth, the bound and the remaining levels.
 */
function depthBudgetOf(workspace: string, teamId: string, depthMax: number): TeamDepthBudget {
  /** The measured chain. */
  const chain = teamDepthOf(workspace, teamId)
  return {
    teamId,
    depth: chain.depth,
    depthMax,
    remaining: Math.max(0, depthMax - chain.depth),
    ...(chain.reason === undefined ? {} : { reason: chain.reason }),
  }
}


/** Row entry point: build the adapter once, then register the five tools and the `/agent-teams` command. */
export function apply(ctx: any): void {
  /** The adapter facade — the only contact surface this row has with the harness seams. */
  const dsh = adapterFor(ctx)
  /** Registration disposers, run together on row disposal and counted in the boot line below. */
  const disposers: Array<() => void> = []
  /** How many TOOLS this apply() registered, counted as they happen so the boot line never guesses a number. */
  let toolRegistrations = 0
  /** The clock seam: one place to substitute in a test, and the reason every store takes a `Date`. */
  const now = (): Date => new Date()

  /**
   * THE CHANGE FEED: the push substrate every other mpd surface subscribes to.
   *
   * It is built FIRST, before the service that publishes it, for the same reason the service is
   * published before the tools: a consumer that resolves `mpdTeams` during this row's own activation
   * must find a live feed rather than a member that throws when called. Constructing it also registers
   * its hook on the store's writers (`onTeamStateWritten`), which is what makes this process's OWN
   * mutations — a tool call, an approval, a dispatch pass — notify without polling anything.
   *
   * DISPOSED WITH THE ROW: the hook, the debounce timers and every `fs.watch` handle go together, so a
   * reload cannot leave a dead feed observing writes or a stale watcher holding the teams directory.
   */
  const feed = new ChangeFeed({ warn: (line: string): void => { rowLogLine("mpd-team-core", line) } })
  disposers.push((): void => { feed.dispose() })
  /** Captain-wake observers react only to committed board/mail state and host idle edges. */
  const captainWake = installCaptainWake({ dsh, feed, now, warn: (line) => { rowLogLine("mpd-team-core", line) } })
  disposers.push((): void => { captainWake.dispose() })

  // ── THE ONE GRAPH MODEL: computed here, served to BOTH planes ───────────────
  // `mpd-graph-core` owns the derivation and the merge; this row owns the record, so this is the ONE
  // place the two are combined. The result goes to the `mpdTeams` service (the TUI) and to the web
  // payload (`.mpd/plans/living-graph.md`, Amendment 3). A plan-file edit fires no notification from
  // the feed, so the cache arms the core's plan watcher and funnels its batches into `feed.notify` —
  // the SAME one channel, never a second one.
  /** The per-team model cache, invalidated by the feed revision and the plan watch. */
  const graphModels = new GraphModels({
    revision: (workspace: string): number => feed.revision(workspace),
    notify: (workspace: string): void => { feed.notify(workspace) },
    warn: (line: string): void => { rowLogLine("mpd-team-core", line) },
  })
  disposers.push((): void => { graphModels.dispose() })

  /**
   * THE TEAM EXECUTOR: the ONE seam a member is raised through and a message delivered to.
   *
   * Resolved per CALL rather than cached, because which backend is active can change when a
   * service becomes ACTIVE later — and because `teamExecutor()` is TOTAL, so a caller never has to
   * feature-detect: a composition with no backend at all gets an executor whose every call refuses
   * with a sentence. That is what lets this row register its tools unconditionally and work in a
   * `dsh-tui` composition, where the official service cannot mount.
   */
  const executor = (): ReturnType<DshAdapter["teamExecutor"]> => dsh.teamExecutor()

  /**
   * Resolve the workspace, the caller's own session id and its recorded ancestors for one call.
   *
   * `lineage` is the C7-4 F5 addition: a forked/resumed session's NEW id plus the parent the harness
   * stamped on it, so resolution can still find the team the session came from. It is EMPTY for a
   * recorded DELEGATION CHILD, deliberately: a teammate and a captain's subagent both carry the captain
   * as `parentSession`, and letting that link grant the Lead arm would widen captaincy to every child.
   * A child resolves through its own identity (the member arm) and nothing else.
   */
  const where = (exec: DshToolExec | undefined): { workspace: string; sessionId: string; lineage: string[] } => ({
    workspace: projectStateWorkspace(dsh.workspaceRoot(exec), sessionIdOf(exec)),
    sessionId: sessionIdOf(exec),
    lineage: sessionIsDelegatedChild(exec) ? [] : sessionLineageOf(exec),
  })

  /**
   * The staged, not-yet-approved plan for a session, or `undefined` when nothing is staged.
   *
   * C7-4 F1 keeps BOTH of the old refusals: a plan that IS staged and already approved still refuses with
   * the exact sentence, while a session with NO staged plan answers `undefined` so the caller can fall
   * through to its live APPROVED team — the mid-run append verb the old surface never had. The third
   * sentence ("no team is staged in this session") is produced by the caller when NEITHER exists.
   */
  const stagedPlan = (plan: StagedPlan | undefined): StagedPlan | undefined => {
    if (plan?.activation !== undefined) throw new Error(`plan ${plan.planId} has begun activation; retry approve before changing the team`)
    if (plan !== undefined && plan.approvedAt !== undefined) throw new Error(`plan ${plan.planId} is already approved; stage a new one to change the team`)
    return plan
  }

  /**
   * Persist a forked/resumed Lead's NEW session id onto the record and the registry (C7-4 F5).
   *
   * WHY IT WRITES AT ALL. Resolution accepting the ancestor would be enough for ONE call, but the record's
   * `leadHistory` and `teams.json` are what make the captaincy durable — exactly what the hand rebind
   * rewrote this wave. The write is narrowly gated so it can never invent a Lead: only a session the
   * record does NOT already name by its own id, whose recorded ancestor IS the record's Lead, that is
   * neither on the record's roster (the plane's shared {@link memberIdentityOf} narrowing, which reads the
   * own id, a recorded ancestor AND the persona title, so a RESUMED member is not mistaken for a fork) nor
   * a DELEGATION CHILD (`origin: "subagent"` or a depth of 1+, which is what the harness records for a
   * subagent — a seeded fork carries none of them). Anything else leaves the record untouched.
   * @param workspace - the workspace holding the record.
   * @param sessionId - the caller's own session id.
   * @param lineage - the ancestors the harness recorded for this call.
   * @param record - the record resolution found.
   * @param delegated - true when the caller is a recorded delegation child.
   * @param title - the session title the harness gave the caller (the persona prompt prefix), or "".
   * @returns the record to use (the healed one, or the input untouched).
   */
  const healLeadBinding = (workspace: string, sessionId: string, lineage: readonly string[], record: TeamRecord, delegated: boolean, title: string): TeamRecord => {
    /** Whether the record already names the caller's OWN id as its Lead — nothing to heal then. */
    const ownLead = record.leadSessionId === sessionId || (record.leadHistory ?? []).includes(sessionId)
    if (ownLead || delegated) return record
    // A SESSION THE ROSTER NAMES IS NEVER A NEW LEAD (T12). Before the shared narrowing this guard was
    // id-only, so a resumed member (new id, member's ancestor or persona title) was promoted into
    // `leadHistory` and could thereafter append to the live roster and end the team.
    if (memberIdentityOf(record, sessionId, title, lineage).named) return record
    /** Whether a recorded ancestor of this call IS this record's Lead. */
    const fromLead = lineage.some((id) => id === record.leadSessionId || (record.leadHistory ?? []).includes(id))
    if (!fromLead) return record
    /** The record carrying the caller in its Lead history; `leadSessionId` stays the durable identity. */
    const healed = rememberLead(record, [sessionId])
    writeTeam(workspace, healed)
    bindActiveTeam(workspace, sessionId, record.teamId)
    rowLogLine("mpd-team-core", `[mpd-team-core] rebound team ${record.teamId} to resumed/forked lead session ${sessionId}`)
    return healed
  }

  /**
   * The hold the TEAM WATCHDOG has placed on this session's team, as a refusal sentence.
   *
   * The watchdog's hold used to be carried and consulted by nobody, while `agent_teams_dispatch`
   * read only its own workspace-wide `hold.json` — so a team the watchdog had parked stayed
   * dispatchable, which is the one thing a preserve-hold exists to prevent. The two holds are
   * different things and BOTH stop a pass: `hold.json` halts the workspace, the watchdog's halts one
   * team. Reading the record is what makes this possible at all, because only the record says which
   * team this session's dispatch belongs to.
   *
   * Fail-open: an absent service, an unknown team or a throwing read answers `free` (or
   * `not-readable`, which is REPORTED and still lets the pass through), so a composition without the
   * watchdog dispatches exactly as it did before.
   * @param workspace - the workspace the pass runs in.
   * @param sessionId - the Lead session whose team is being dispatched.
   * @param lineage - the ancestors the harness recorded for this caller (C7-4 F5); empty by default.
   * @returns the discriminated reading; see {@link WatchdogHoldRead}.
   */
  const readWatchdogHold = (workspace: string, sessionId: string, lineage: readonly string[] = []): WatchdogHoldRead => {
    try {
      /** This session's team, or undefined when nothing has been approved here. */
      const record = recordFor(workspace, sessionId, lineage)
      if (record === undefined) return { state: "free" }
      /** The watchdog's own service, read defensively: it is another row and may be absent. */
      const watchdog = typeof (ctx as { get?: unknown })?.get === "function" ? (ctx as { get: (id: string) => any }).get("mpdWatchdog") : undefined
      // The ROW IS ABSENT: the watchdog's own FAIL-OPEN RULE applies ("the watchdog can only ever ADD
      // a decline; it can never keep a team stopped because its own row failed to load"), so this is
      // `free` — not `not-readable`, which is reserved for a service that answered badly.
      if (watchdog === undefined || watchdog === null) return { state: "free" }
      if (typeof watchdog.isHeld !== "function") return { state: "not-readable", reason: "the mpdWatchdog service exposes no isHeld()" }
      // THE ONLY FIELD A GATE MAY BRANCH ON is `held` (the watchdog's own documented gate call is
      // `isHeld(teamId, workspace)?.held === true`). Reading the OBJECT for truthiness is the defect
      // measured on 2026-10-02: every answer is a HoldView object, so `{held: false}` refused every
      // pass with "the team watchdog holds <team>" while the watchdog's own store said not-held —
      // while `session-watchdog-resume` and `agent_teams_control resume` both answered "not held".
      const view = watchdog.isHeld(record.teamId, workspace)
      if (view === null || typeof view !== "object" || typeof view.held !== "boolean") {
        return { state: "not-readable", reason: "mpdWatchdog.isHeld() answered without a boolean `held`" }
      }
      if (view.held !== true) return { state: "free" }
      return { state: "held", reason: `the team watchdog holds ${record.teamId}` }
    } catch (error) {
      return { state: "not-readable", reason: String((error as Error)?.message ?? error) }
    }
  }

  /**
   * The mpd team record bound to one session — the team itself, once one has been approved.
   *
   * THREE ARMS, IN THIS ORDER, so nothing that resolved before changes meaning:
   *   1. THE BOUND INDEX (the fast path) — the id `approve` wrote for this session.
   *   2. THE RECORDED LEAD — when the index is missing (a hand-removed `teams.json`, a workspace copied
   *      without it, a record written by another surface) the newest record whose `leadSessionId` is
   *      this session answers instead, so the team is never lost to a bookkeeping file.
   *   3. THE RECORDED MEMBER (defect D5a) — a teammate is neither the index's key nor any record's lead,
   *      so before this arm existed a MEMBER resolved nothing and every board action refused with
   *      `no team record in this workspace — approve a plan first`; MEASURED on a real session during
   *      the tui-dag-highlight wave, where a member could claim a task but never close its own row.
   *      The roster read is the DURABLE one (`recordNamesMember` matches the member's recorded handle
   *      and name), never a guess from the session's shape.
   *
   * AMBIGUITY IS REFUSED, NOT GUESSED: a session recorded on the roster of more than one team resolves
   * NONE and says so, because binding a board write to the wrong team is worse than refusing it.
   *
   * C7-3 (plan amendment, 2026-10-14): only LIVE teams are candidates. A record whose phase is terminal
   * (the hand-patched `archived` included) or whose plan was archived without approval is FILTERED OUT
   * inside `team-lifecycle.ts#resolveTeamRecord`, so a reaped ghost can bind nothing and resolution
   * falls through to the next candidate or to none. This closure only supplies the raw rows and the
   * archive evidence, which keeps the whole rule unit-testable without a harness.
   *
   * Never throws — a status render cannot be taken down by a bad record.
   * @param workspace - the workspace to read.
   * @param sessionId - the session whose team is wanted.
   * @param lineage - the ancestors the harness recorded for this caller (C7-4 F5); empty for an ordinary
   *   session, in which case resolution is exactly the pre-C7-4 exact-id match.
   * @returns the resolution; see {@link TeamResolution}.
   */
  const resolveTeam = (workspace: string, sessionId: string, lineage: readonly string[] = []): TeamResolution => {
    try {
      /** The archive index, read ONCE for every candidate this call classifies. */
      const archive = readArchivedPlanIndex(workspace)
      /** Every id the registry may have bound this caller under, own id first, then its ancestors. */
      const keys = [sessionId, ...lineage]
      /** The bound team id, when the index still carries one — under ANY of the caller's spellings. */
      const bound = keys.map((key) => activeTeamId(workspace, key)).find((id) => id !== undefined)
      /** The bound record, which may have been deleted — or REAPED — out from under the index. */
      const boundRecord = bound === undefined ? undefined : readTeam(workspace, bound)
      return resolveTeamRecord({
        ...(boundRecord === undefined ? {} : { bound: boundRecord }),
        teams: listTeams(workspace),
        sessionId,
        ...(lineage.length === 0 ? {} : { alsoSessions: lineage }),
        index: archive,
      })
    } catch {
      return {}
    }
  }

  /**
   * Resolve the caller's team for a WRITE, healing a forked/resumed Lead's binding first (C7-4 F5).
   *
   * The heal is a write, so it is kept OFF the render paths ({@link recordFor} stays pure) and reached
   * only from the mutating tools that already write the team. When the caller is already its own Lead the
   * call is a no-op, so an ordinary write costs one comparison and nothing else.
   * @param workspace - the workspace the write lands in.
   * @param sessionId - the caller's own session id.
   * @param lineage - the ancestors the harness recorded for this caller.
   * @param delegated - true when the caller is a recorded delegation child.
   * @param title - the session title the harness gave the caller (the persona prompt prefix), or "".
   * @returns the resolution, with a healed record when a rebind was owed.
   */
  const resolveForWrite = (workspace: string, sessionId: string, lineage: readonly string[], delegated: boolean, title: string): TeamResolution => {
    /** The resolution over the caller's own id plus its recorded ancestors. */
    const resolved = resolveTeam(workspace, sessionId, lineage)
    if (resolved.record === undefined) return resolved
    /** The record after the churn heal, or the same one when no rebind was owed. */
    const healed = healLeadBinding(workspace, sessionId, lineage, resolved.record, delegated, title)
    return healed === resolved.record ? resolved : { ...resolved, record: healed }
  }

  /**
   * The team bound to one session, or `undefined` when it has none — the reading a RENDER takes.
   *
   * The sentence-carrying form is {@link resolveTeam}; this one is the same resolution with the
   * refusal dropped, for the callers that only draw (the `mpdTeams` service, the status payload, the
   * mailbox roster) and have nothing to refuse.
   * @param workspace - the workspace to read.
   * @param sessionId - the session whose team is wanted.
   * @param lineage - the ancestors the harness recorded for this caller (C7-4 F5); empty by default.
   * @returns the record, or undefined when this session has no single team.
   */
  const recordFor = (workspace: string, sessionId: string, lineage: readonly string[] = []): TeamRecord | undefined => resolveTeam(workspace, sessionId, lineage).record

  /**
   * The workspace a BROWSER request is attributed to, resolved from the session it names.
   *
   * WHY THE QUERY'S SESSION DECIDES (measured 2026-10-19, Docker web lane): a route request has no
   * agent exec, so `dsh.workspaceRoot()` alone falls through to the dsh process cwd — `/work` in
   * that lane while the panel's session lives in `/work/ws`. The panel then read a workspace with
   * no team and rendered "No team in this workspace yet" beside a completed board. The session's
   * own root is discovered from the artifact that names it (the bound team record, or the staged
   * plan before approval), over the adapter's documented `workspaceRootsAll()` union; a
   * single-root composition answers that root for a session with neither yet, and only an
   * ambiguous composition falls back to the process root.
   *
   * @param sessionId - the session the request's query names, or "" for a session-less read.
   * @returns the absolute workspace root the read belongs to.
   */
  const workspaceForRequest = (sessionId: string): string => {
    if (sessionId === "") return dsh.workspaceRoot()
    // THE AUTHORITATIVE ANSWER FIRST: the agent registry knows this session's own cwd, so a live
    // session is resolved WITHOUT inferring anything from its artifacts. The scan below is the
    // fallback for a registry that does not expose the id (an older host, an agentless boot).
    try {
      /** The workspace of the live session this request names, when the adapter can resolve it. */
      const own = dsh.workspaceRootForSession(sessionId)
      if (typeof own === "string" && own !== "") return projectStateWorkspace(own, sessionId)
    } catch {
      // A composition whose adapter predates the method falls through to the artifact scan.
    }
    /** The live session roots, plus the process root as a last resort. */
    const roots = dsh.workspaceRootsAll()
    for (const root of roots) {
      try {
        if (recordFor(root, sessionId) !== undefined) return root
        if (readPlan(root, sessionId) !== undefined) return root
      } catch {
        // One unreadable root must not blind the scan of the others.
      }
    }
    // NO FALLBACK FOR A NAMED SESSION (CodeRabbit round 2, Major): if neither the live registry
    // nor a workspace artifact claims this id, answering from `roots[0]` / the process root would
    // let a bogus id read ANOTHER workspace's team listings, contracts, holds or mailbox. The
    // request is refused instead; a SESSION-LESS read (`sessionId === ""`) keeps the process-root
    // behaviour above, which is what a panel outside a session means.
    throw new Error(`mpd-team-core: no workspace is bound to session "${sessionId}" — refusing to answer from another workspace`)
  }

  /**
   * Release ONE dispatched task: the ledger row AND the task row.
   *
   * WHY BOTH (R3). `release` used to delete only the ledger pairing, leaving the task `in_progress`;
   * `readyTasks`/`casClaimTask` are pending-only, so a released task could never be dispatched again.
   * The task row returns to `pending` through `casReleaseTask` before the pairing is removed. An
   * authorized retry can clean up the pairing for a pending, terminal or missing task. A stale
   * revision leaves both files untouched.
   *
   * WHO MAY RELEASE (PR #60 review F1/CWE-862) is decided BEFORE either half writes: this team's Lead
   * or the task's own owner, through the store's own {@link authorizeRelease}. An unauthorized caller
   * must not unbook the pairing either, so the refusal returns before the ledger is touched — the
   * ledger-half repair above applies to an AUTHORIZED caller only.
   *
   * The TEAM is resolved by the CALLER before this runs: the ledger is team-scoped, and an ambiguous
   * roster must refuse rather than guess which team's row to free.
   * @param workspace - the workspace the team lives in.
   * @param record - the team record the release was resolved against.
   * @param taskId - the task to reopen.
   * @param expectedRevision - the revision the caller decided on, or undefined for no CAS.
   * @param caller - every spelling that identifies the calling session, never a name it typed.
   * @param lead - true when the ROSTER says the caller leads this team.
   * @returns what each half did; see {@link TaskReleaseResult}.
   */
  const releaseDispatchedTask = (workspace: string, record: TeamRecord, taskId: string, expectedRevision: number | undefined, caller: readonly string[], lead: boolean): TaskReleaseResult => withProjectTaskWrite(workspace, () => {
    // Re-read immediately before deciding, the dispatch pass's own discipline: the record was opened
    // before this call and a concurrent write may have moved the task's owner or revision. The SAME
    // reading serves the authorization and the CAS below — nothing writes the team record between them.
    /** The record as it stands on disk right now. */
    const fresh = readTeam(workspace, record.teamId) ?? record
    /** Why this caller may not release the task, or undefined when it may. */
    const refusal = authorizeRelease(fresh, taskId, caller, lead)
    if (refusal !== undefined) return { released: false, taskId, refused: refusal }
    /** The task half's decision, based on the same revision used to authorize release. */
    const outcome = casReleaseTask(fresh, taskId, expectedRevision, now())
    if (!outcome.applied && outcome.staleRevision === true) return { released: false, taskId, refused: outcome.reason }
    // Publish the board first. If the ledger write fails, release can clean up the pending pairing.
    if (outcome.applied) writeTeam(workspace, withDerivedPhase(outcome.record))
    /** The ledger half: only THIS team's pairing is freed. */
    const freed = release(readLedger(workspace), record.teamId, taskId)
    if (freed.released) writeLedger(workspace, freed.ledger)
    if (!outcome.applied) {
      /** A stranded pairing can be cleared without changing the task that is already pending. */
      const pending = freed.released ? fresh.tasks.find((candidate) => candidate.id === taskId && candidate.status === "pending") : undefined
      if (pending !== undefined) return { released: true, taskId, status: pending.status, revision: pending.revision }
      return { released: freed.released, taskId, refused: outcome.reason }
    }
    /** The reopened task as the record now holds it. */
    const view = outcome.record.tasks.find((candidate) => candidate.id === taskId)
    return { released: freed.released, taskId, status: view?.status, revision: view?.revision }
  })

  /**
   * The ONE graph model for one team, or the workspace principal when the caller named none.
   *
   * CONTAINED LIKE EVERY SERVICE MEMBER: it is called from a render path and from a web route, so an
   * unreadable record or a failed build answers `undefined` rather than throwing into a surface. The
   * TEAM ID is the address, never the session: a caller that named a team gets THAT team's model, and a
   * workspace-scoped answer would hand it the principal team's ghosts.
   * @param workspace - the CALLING SESSION's workspace root.
   * @param teamId - the team to draw, or undefined for the workspace principal.
   * @returns the shared model, or undefined when that team is not on disk.
   */
  const graphOf = (workspace: string, teamId?: string): GraphModel | undefined => {
    try {
      /** The team named, or the principal when none was named (the session-less fallback). */
      const record = teamId === undefined ? recordFor(workspace, "workspace") : readTeam(workspace, teamId)
      return record === undefined ? undefined : graphModels.get(workspace, record)
    } catch {
      return undefined
    }
  }

  // ── THE IDLE-MEMBER GUARD (contract `.mpd/plans/team-idle-member-guard.md`) ──
  // A team member with NO board task performs ZERO tool calls: the per-agent pre-step marks it and
  // injects one directive, the process-wide tool guard denies every call, and an open task clears the
  // mark at the next pre-step (Amendment A2 — the cellwork dispatch sends through `TeamExecutor.send`,
  // which this row never observes, so the pre-step is the only reliable clear). The service exposes the
  // explicit control-seat registration a cell dispatcher/subcaptain needs; a name prefix is never an
  // exemption. The guard's own registrations join this row's disposal list.
  const idleGuard = installIdleGuard({
    liveAgents: () => dsh.liveAgents(),
    registerAgentPreStep: (agent, listener) => dsh.registerAgentPreStep(agent, listener),
    onEvent: (event, handler) => dsh.onEvent(event, handler),
    guardTool: (guard) => dsh.guardTool(guard),
    workspaceRoot: (exec) => where(exec).workspace,
    rowLog: (line) => { rowLogLine("mpd-team-core", line) },
  })
  for (const dispose of idleGuard.disposers) disposers.push(dispose)

  // ── THE TWO TEAM ACTIONS: one sequence, three surfaces ─────────────────────
  // `approve` and `dispatch run` used to exist only as tool bodies, which is why only a model turn
  // could drive a team. They are exec-free functions in `team-actions.ts` now, and this is everything
  // they need from THIS row: the clock, the executor, the approval effects, the team resolver, the
  // watchdog reading, the service lookup, the row log, the idle guard's dispatch window and the two
  // approval-time guards. Passing them explicitly is what keeps that module off `apply`'s closure.
  /** The row seams the exec-free team actions run against; see {@link TeamActionDeps}. */
  const teamActionsDeps: TeamActionDeps = {
    now,
    executor,
    // A SYNTHESIZED exec, not a tool call: the effects read only `agent` and `signal`, and the plan
    // contract says they must never require a `name`/`arguments` pair. Non-fatal by their own code.
    bundleApprovalEffects: (plan, caller) => bundleApprovalEffects(ctx, dsh, {
      ...(caller.agent === undefined ? {} : { agent: caller.agent }),
      ...(caller.signal === undefined ? {} : { signal: caller.signal }),
    }, plan),
    deriveParentTeam,
    resolveTeam,
    readWatchdogHold,
    routeCatalog: dsh,
    service: (id) => {
      // The optional-services read the row already performs everywhere: a cordis `get(id, false)`,
      // contained because a service's own getter is another row's code.
      try { return (ctx as { get?: (serviceId: string, required?: boolean) => unknown }).get?.(id, false) } catch { return undefined }
    },
    log: (line) => rowLogLine("mpd-team-core", line),
    // THE REMOVAL IS LANE A'S OWN TOOL, never a private filesystem/git write: Lane A owns the index and
    // the branch, and its refusal (a dirty checkout, a moved repo) is ONE line, never a fatal error.
    releaseWorktree: async (agent, ref) => {
      try {
        /** The removal result; a marked error is downgraded to the row's log. */
        const result = await dsh.executeTool({ name: WORKTREE_REMOVE_TOOL, arguments: { name: ref.teamId + "/" + ref.member }, ...(agent === undefined ? {} : { agent }) })
        if (result.isError === true) rowLogLine("mpd-team-core", "the failed-spawn worktree " + ref.teamId + "/" + ref.member + " could not be released: " + String(result.error ?? "the tool returned an error result"))
      } catch (error) {
        rowLogLine("mpd-team-core", "the failed-spawn worktree " + ref.teamId + "/" + ref.member + " could not be released: " + String((error as Error)?.message ?? error))
      }
    },
    worktreeResidents: (caller): readonly WorktreeResident[] | undefined => {
      /** The exact caller must be present before an empty or degraded registry could authorize removal. */
      const agents = dsh.liveAgents()
      if (!agents.some((agent) => agent === caller.agent)) return undefined
      /** Keep both registry and session identities, including a reseed with a different board handle. */
      const residents: WorktreeResident[] = []
      for (const agent of agents) {
        /** Never infer cwd from the host process when deciding whether a checkout is in use. */
        const session = agent.session as { id?: unknown; header?: { cwd?: unknown } } | undefined
        if (typeof agent.id !== "string" || typeof session?.id !== "string") return undefined
        /** Forks can omit the original state root while the host still knows their current cwd. */
        const headerCwd = session.header?.cwd
        if (headerCwd !== undefined && (typeof headerCwd !== "string" || !isAbsolute(headerCwd))) return undefined
        /** The host separately records the actual cwd, which is required for every live agent. */
        const effective = dsh.agentWorkingDirectory?.(agent)
        if (effective === undefined || !isAbsolute(effective)) return undefined
        /** Aliases into the target must count just like their canonical paths. */
        const cwd = existsSync(effective) ? realpathSync(effective) : effective
        residents.push({ id: session.id, cwd })
        if (agent.id !== session.id) residents.push({ id: agent.id, cwd })
        if (headerCwd !== undefined && headerCwd !== effective) residents.push({ id: session.id, cwd: existsSync(headerCwd) ? realpathSync(headerCwd) : headerCwd })
      }
      return residents
    },
    holdColdWorktreeSession: (sessionId) => dsh.holdColdTeamSession?.(sessionId) ?? Promise.resolve(undefined),
    worktreeDispatchInFlight: (memberId) => idleGuard.dispatchInFlight(memberId),
    beginDispatch: (memberId) => idleGuard.beginDispatch(memberId),
    assertPlanGraph,
    assertScopesOrdered,
  }
  /** Automatic dependency releases reuse the normal dispatch action under the lead's identity. */
  const dependentDispatch = installDependentDispatch(dsh, teamActionsDeps)
  disposers.push(dependentDispatch.dispose)

  /**
   * The live agent that serves ONE SESSION, not merely the agent whose own id is that string.
   *
   * WHY THE FALLBACK EXISTS (plan §4.2 amendment 3, CodeRabbit review of PR #88). `dsh.liveAgent(id)`
   * matches the AGENT id, and a host may give an agent an id that differs from its session id — the
   * bundle's own {@link workspaceRootForSessionOf} and the TUI adapter both already fall back to a
   * `session.id` match. Without the same fallback here a session that IS live was refused by the
   * service and answered 409 by both routes, while every other surface resolved it.
   *
   * BOTH READS ARE CONTAINED: a registry that throws (or cannot list) is the same as no match, and the
   * caller decides what that means, so no probe takes a request handler down.
   * @param sessionId - the session the request names.
   * @returns the live agent serving it, or undefined when no live agent does.
   */
  const liveAgentForSession = (sessionId: string): unknown => {
    try {
      /** The id-keyed answer, which is the common case (agent id === session id). */
      const direct = dsh.liveAgent(sessionId)
      if (direct !== undefined && direct !== null) return direct
    } catch {
      // A registry whose `get` throws falls through to the scan, exactly like an absent id.
    }
    try {
      for (const candidate of dsh.liveAgents()) {
        // The adapter types `session` as opaque, so the one field this fallback reads is narrowed here
        // (a cast, not `any`): a session header is the registry's own contract, not this row's.
        /** The candidate's own session, when it exposes one. */
        const session = (candidate as { session?: { id?: unknown } } | null | undefined)?.session
        if (session !== null && typeof session === "object" && (session as { id?: unknown }).id === sessionId) return candidate
      }
    } catch {
      // A registry that cannot list is the same as no match; the caller refuses with its own sentence.
    }
    return undefined
  }

  /**
   * Resolve ONE session into the caller its action runs as, or the sentence saying why it cannot.
   *
   * A ROUTE HAS NO AGENT OF ITS OWN, so the live registry is the only honest source: a session that
   * is not live refuses (the routes answer 409) instead of driving a spawn nobody authorized. The
   * workspace comes from `workspaceForRequest`, which refuses an id no workspace claims — a bogus id
   * must never act on another workspace's team.
   *
   * LIVENESS IS THE SHARED RULE (plan §4.2 amendment 3): {@link liveAgentForSession} tries the
   * id-keyed lookup and falls back to a `session.id` match, so the service and the routes cannot
   * disagree about whether a session is live.
   *
   * THE LINEAGE IS THE TOOL PATH'S OWN (F4). `where(exec)` decides it with
   * {@link sessionIsDelegatedChild} + {@link sessionLineageOf} over `exec.agent`; the resolved live
   * agent is the SAME object a tool call for that session carries, so the two helpers are applied to
   * it verbatim instead of a second reader. A verbatim `[]` here would make a forked/resumed Lead
   * unreachable from the service (and the routes) while its own tool calls still resolved the team.
   * @param sessionId - the session the request names.
   * @param signal - the request's cancellation, when it carries one.
   * @returns the caller, or the refusal sentence the service answers instead of throwing.
   */
  const callerForSession = (sessionId: string, signal?: AbortSignal): { ok: true; caller: TeamActionCaller } | { ok: false; error: string } => {
    /** The session's live agent, which a spawn or a send is authorized by. */
    const agent = liveAgentForSession(sessionId)
    if (agent === undefined) return { ok: false, error: `session ${sessionId} is not live` }
    /** The ancestors the resolved agent contributes, with the SAME delegation guard `where` applies. */
    const lineage = sessionIsDelegatedChild({ agent }) ? [] : sessionLineageOf({ agent })
    /** The session title of the resolved agent — the identity plane's member arm reads it. */
    const title = sessionTitleOf({ agent } as DshToolExec)
    try {
      return { ok: true, caller: { workspace: where({ agent } as DshToolExec).workspace, checkoutRoot: dsh.workspaceRoot({ agent }), sessionId, lineage, agent, ...(title === "" ? {} : { title }), ...(signal === undefined ? {} : { signal }) } }
    } catch (error) {
      return { ok: false, error: String((error as Error)?.message ?? error) }
    }
  }

  // THE SERVICE: the two actions addressed by session, published BEFORE the tools so a consumer that
  // resolves it during this row's own activation finds a live member. Neither member throws for a bad
  // session id — the answer is `{ ok: false, error }`, which is what a panel button can render.
  /** The action surface published as {@link TEAM_ACTIONS_SERVICE}. */
  const teamActions: MpdTeamActionsService = {
    commitResplit: (agent, input, publish) => {
      /** Derive both the canonical workspace and planner from the actual calling agent. */
      const { workspace, sessionId } = where({ agent })
      return commitResplit(workspace, sessionId, input, publish, now())
    },
    approve: async ({ sessionId }) => {
      /** The session's caller, or the refusal this member answers instead of acting. */
      const resolved = callerForSession(sessionId)
      if (!resolved.ok) return resolved
      return approveTeam(teamActionsDeps, resolved.caller)
    },
    dispatch: async ({ sessionId, limit, dryRun, mode, reassign }) => {
      /** The session's caller, or the refusal this member answers instead of acting. */
      const resolved = callerForSession(sessionId)
      if (!resolved.ok) return resolved
      return runDispatch(teamActionsDeps, resolved.caller, {
        ...(limit === undefined ? {} : { limit }),
        ...(dryRun === undefined ? {} : { dryRun }),
        ...(mode === undefined ? {} : { mode }),
        ...(reassign === undefined ? {} : { reassign }),
      })
    },
    // THE SEAT ACTIONS (D4). Every one is exec-free, so a panel button, a route and a tool call drive the
    // SAME body; each answers `{ ok:false, error }` for a bad session instead of throwing into the caller.
    fence: async ({ sessionId, member, reason }) => {
      /** The session's caller, or the refusal this member answers instead of acting. */
      const resolved = callerForSession(sessionId)
      if (!resolved.ok) return resolved
      return fenceMember(teamActionsDeps, resolved.caller, { member, ...(reason === undefined ? {} : { reason }) })
    },
    unfence: async ({ sessionId, member }) => {
      /** The session's caller, or the refusal this member answers instead of acting. */
      const resolved = callerForSession(sessionId)
      if (!resolved.ok) return resolved
      return unfenceMember(teamActionsDeps, resolved.caller, { member })
    },
    handoff: async ({ sessionId, content }) => {
      /** The session's caller, or the refusal this member answers instead of acting. */
      const resolved = callerForSession(sessionId)
      if (!resolved.ok) return resolved
      return writeMemberHandoff(teamActionsDeps, resolved.caller, { content })
    },
    // D3's FORCE action. Addressed by the LEAD session the watchdog read off the record, and by the
    // record's own team + task ids: the watchdog decides, this plane acts, and neither has to import
    // the other. A lead that is not live answers `{ ok:false }` (nothing interrupted, nothing written)
    // and the watchdog records it as `force: "not-applied"`.
    force: async ({ sessionId, teamId, taskId, workspace: requestedWorkspace, evidence }) => {
      /** The session's caller, or the refusal this member answers instead of acting. */
      const resolved = callerForSession(sessionId)
      if (!resolved.ok) return resolved
      // The watchdog ticks SEVERAL workspaces, so the record it decided on is the authority for where
      // the handoff and the journal land — never the agent's inherited cwd.
      return forceWedgedTask(
        teamActionsDeps,
        requestedWorkspace === undefined ? resolved.caller : { ...resolved.caller, workspace: requestedWorkspace },
        { teamId, taskId, ...(evidence === undefined ? {} : { evidence }) },
      )
    },
    // S4's GRACE phase: the SAME authority and the same addressing as `force`, but it interrupts
    // NOTHING — it asks the member to write its handoff and end its turn.
    grace: async ({ sessionId, teamId, taskId, workspace: requestedWorkspace, evidence }) => {
      /** The session's caller, or the refusal this member answers instead of acting. */
      const resolved = callerForSession(sessionId)
      if (!resolved.ok) return resolved
      // The watchdog ticks SEVERAL workspaces, so the record it decided on is the authority for where
      // the directive and the journal land — never the agent's inherited cwd.
      return graceWedgedTask(
        teamActionsDeps,
        requestedWorkspace === undefined ? resolved.caller : { ...resolved.caller, workspace: requestedWorkspace },
        { teamId, taskId, ...(evidence === undefined ? {} : { evidence }) },
      )
    },
    // ADDRESSED BY WORKSPACE + TEAM, unlike its neighbours: the caller that abandons rows already holds
    // both (cellwork's activation), and the service plane is the row-to-row one where a session binding
    // would be a second way to name the same record.
    cancelTasks: async (input) => cancelTasks(teamActionsDeps, input),
    // THE CONSULT WRITES (contract §3): cellwork-plane verbs addressed by workspace + team, exactly like
    // `cancelTasks` above — the writer already holds both ids, and the board never sees these rows.
    upsertConsult: async (input) => upsertConsult(teamActionsDeps, input),
    clearConsults: async (input) => clearConsults(teamActionsDeps, input),
  }
  if (typeof (ctx as { provide?: unknown })?.provide === "function") {
    try {
      ;(ctx as { provide: (id: string, value: unknown) => unknown }).provide(TEAM_ACTIONS_SERVICE, teamActions)
    } catch (error) {
      rowLogLine("mpd-team-core", `[mpd-team-core] publishing the ${TEAM_ACTIONS_SERVICE} service failed: ${String((error as Error)?.message ?? error)}`)
    }
  }

  /** Reuse the authoritative mounted watchdog reading when a new Cellwork caller could retire a board. */
  const mountedProjectIdentity: ProjectIdentityService = {
    ...projectIdentity,
    admitCell: (input, open) => projectIdentity.admitCell(input, open, (root, team) => readWatchdogHold(root, team.leadSessionId).state === "free"),
  }
  if (typeof (ctx as { provide?: unknown })?.provide === "function") {
    ;(ctx as { provide: (id: string, value: unknown) => unknown }).provide("mpdProjectIdentity", mountedProjectIdentity)
  }
  disposers.push(installProjectContext(dsh, {
    identity: projectIdentity,
    memory: (): unknown => ctx.get?.("mpdMemory", false),
    warn: (line): void => { rowLogLine("mpd-team-core", line) },
  }))

  // ── the mpd team read surface: THE seam every other mpd plugin reads ────────
  // Published before the tools so a consumer that resolves the service during this row's own
  // activation still finds it. Every member is synchronous and non-throwing: it is called from
  // render paths (the TUI scene, the web panel) and from a mutation gate (workmate rename/delete),
  // and neither may be taken down by a bad record.
  if (typeof (ctx as { provide?: unknown })?.provide === "function") {
    try {
      ;(ctx as { provide: (id: string, value: unknown) => unknown }).provide(TEAMS_SERVICE, {
        stateWorkspace: projectStateWorkspace,
        list: (workspace: string) => { try { return listTeams(workspace) } catch { return [] } },
        get: (workspace: string, teamId: string) => { try { return readTeam(workspace, teamId) } catch { return undefined } },
        active: (workspace: string, sessionId?: string) => recordFor(workspace, sessionId ?? "workspace"),
        // ADDITIVE (A1): the derived stage rides beside the counts, computed by the ONE classifier so no
        // surface re-derives it. The counts themselves are untouched.
        summary: (record: TeamRecord) => ({ ...summariseTeam(record), stage: stageLabel(teamStage(record)) }),
        visual: (record: TeamRecord, taskId: string) => {
          /** The task asked about, or undefined when the id is not on this board. */
          const task = record.tasks.find((candidate) => candidate.id === taskId)
          if (task === undefined) return "unknown"
          /** This task's own rendered state. */
          const own = taskVisual(task, record.tasks)
          // A1: the BOARD's need outranks a row's own busy state. A team waiting on a human must not be
          // drawn as working just because one row is still marked in flight.
          if (own === "running") {
            /** The team's derived stage. */
            const stage = teamStage(record)
            if (stage.kind === "person") return stage.reason
          }
          return own
        },
        progress: (record: TeamRecord, name: string) => memberProgress(record, name),
        // THE CONTEXT READING (D4). Wraps the adapter's occupancy seam, so the number is the SAME one the
        // host's own status display shows and a null window stays unmeasurable instead of becoming a guess.
        memberContext: (workspace: string, teamId: string, memberName: string) => {
          try {
            // The adapter is read through the row's lazy seam: a composition where it is not mounted yet
            // answers `unavailable` rather than taking a render path down.
            return memberContextOf(workspace, teamId, memberName, (target: string) => dsh.contextPressure(target))
          } catch (error) {
            return { member: memberName, usedTokens: null, windowTokens: null, ratio: null, provenance: "unavailable", reason: String((error as Error)?.message ?? error) }
          }
        },
        // THE DEPTH BUDGET (D4): the parent-chain depth plus the SAME bound cellwork honours. A sub-cell
        // refusal and this reading therefore cannot disagree about how deep the project may nest.
        depthBudget: (workspace: string, teamId: string) => {
          try {
            return depthBudgetOf(workspace, teamId, depthMaxOf(teamActionsDeps.service))
          } catch (error) {
            return { teamId, depth: 0, depthMax: DEFAULT_DEPTH_MAX, remaining: DEFAULT_DEPTH_MAX, reason: String((error as Error)?.message ?? error) }
          }
        },
        // THE ARCHIVE LISTING (D4/D6): the global-memory hook needs plan + approval + team, and the
        // plan→team link lives on the TEAM record, so both stores are read here rather than by the caller.
        archivedPlans: (workspace: string) => {
          try {
            /** Every archived plan this workspace holds, newest first. */
            const plans = listArchivedPlans(workspace)
            /** The team records, read ONCE so the listing stays one pass over the store. */
            const records = listTeams(workspace)
            return plans.map((plan) => {
              /** The team this plan was approved into, when a record still names it. */
              const team = records.find((record) => record.planId === plan.planId)
              return team === undefined ? plan : { ...plan, teamId: team.teamId }
            })
          } catch {
            return []
          }
        },
        teamIds: (workspace: string) => { try { return listTeams(workspace).map((record) => record.teamId) } catch { return [] } },
        memberNames: (workspace: string) => {
          try {
            /** Every member name of every team in this workspace, deduplicated. */
            const names = new Set<string>()
            for (const record of listTeams(workspace)) for (const member of record.members) names.add(member.name)
            return [...names]
          } catch {
            return []
          }
        },
        // THE ONE MODEL both planes draw, addressed by TEAM. Computed once with the shared core and
        // served here and on `/plugins/mpd-team/state`, so a TUI page and a browser tab render the SAME
        // ranks and edges rather than two derivations that agree today and drift tomorrow.
        graph: (workspace: string, teamId?: string) => graphOf(workspace, teamId),
        // THE SHARED PROJECTION. The TUI calls this and the `/plan` route calls `planForSession`
        // directly; both resolve through the same function, so a surface cannot disagree with the Web
        // panel about what is staged or what phrase the gate demands. It never throws: a broken
        // staging file must redden a surface's empty state, not take its render down.
        planFor: (workspace: string, sessionId: string) => {
          try {
            return planForSession(workspace, sessionId)
          } catch (error) {
            rowLogLine("mpd-team-core", `[mpd-team-core] reading the staged plan failed: ${String((error as Error)?.message ?? error)}`)
            return { ok: true, workspace, sessionId, plan: null }
          }
        },
        // THE PUSH SUBSTRATE, and the two members that make a surface stop polling. `subscribe` is
        // the in-process half of the feed — the same one the `/events` route serves over the wire —
        // so a TUI page and a browser tab are watching the same observation, not two of them.
        //
        // BOTH ARE CONTAINED LIKE EVERY OTHER MEMBER HERE: they are resolved during activation and
        // called from a render path, so a broken feed must answer (a dead disposer, a zero revision)
        // rather than throw into a surface that cannot catch.
        subscribe: (workspace: string, listener: () => void) => {
          try { return feed.subscribe(workspace, listener) } catch { return (): void => {} }
        },
        revision: (workspace: string) => {
          try { return feed.revision(workspace) } catch { return 0 }
        },
        // THE CONTROL-SEAT EXEMPTION (contract §3.5): the cellwork row registers its dispatcher and a
        // promoted subcaptain here, so those seats keep their control tools while owning no board task.
        // Explicit registration only — an ordinary member named `cell-*` inherits nothing.
        registerControlSeat: (sessionId: string) => idleGuard.registerControlSeat(sessionId),
      } satisfies MpdTeamsService)
    } catch (error) {
      rowLogLine("mpd-team-core", `[mpd-team-core] publishing the ${TEAMS_SERVICE} service failed: ${String((error as Error)?.message ?? error)}`)
    }
  }


  // ── the tool surface: FIVE tools, not fourteen ──────────────────────────────
  //
  // WHY CONSOLIDATED. Every tool's name, description and parameter schema sits in the model's context
  // on every turn, and the hand-written surface had grown to 14 tools costing ~7,600 characters
  // (~1,900 tokens) before a single word of the actual task. The actions below were never independent
  // decisions — they are steps of ONE workflow — so they are `action` values on five tools, with the
  // descriptions trimmed to what a caller must know to pick the right action.
  //
  // What is preserved: every action the old surface exposed, unchanged in meaning. What changed: how
  // many places the model must read to find it.

  toolRegistrations += 1
  disposers.push(dsh.registerTool({
    name: "agent_teams_plan",
    description:
      "Stage (`create`), append, `edit`, `approve` to execute, `delete` to archive, or inspect `status`. `roster` reads fixed members; the project captain can declare one with `member`. `create_task` WARNS when a work row has no write_scopes.",
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["create", "add_member", "create_task", "edit", "approve", "delete", "status", "roster"], description: "What to do." },
        name: { type: "string", description: "create: team name." },
        description: { type: "string", description: "create/edit: what the team is for." },
        approval: { type: "string", enum: ["required", "automatic"], description: "create: `required` (default) waits for approve." },
        replace: { type: "boolean", description: "create: replace an APPROVED plan." },
        member: { type: "object", description: "add_member: name,prompt,role?,scope:run?; roster: name,role?,route?." },
        // The canonical shape stays in the description because the context budget below is binding:
        // only the keys a caller really put somewhere else are declared as their own properties. The
        // C7-4 F1 requirement-chain fields (kind/coverageOf/sourceTaskId) ride inside `task`; `kind`
        // gained its own alias because a live call sent it BESIDE `task` and the arm read the nested
        // key only, silently storing `work` (contract amendment 2).
        task: { type: "object", description: "create_task: {subject, description, blocked_by, write_scopes?, owner?, kind?, coverageOf?, sourceTaskId?}; blocked_by or independent required." },
        owner: { type: "string", description: "create_task: alias of task.owner." },
        blocked_by: { type: "array", items: { type: "string" }, description: "create_task: [] = root." },
        kind: { type: "string", description: "create_task: alias of task.kind." },
        members: { type: "array", items: { type: "object" }, description: "edit: replacement members." },
        tasks: { type: "array", items: { type: "object" }, description: "edit: replacement tasks." },
        dry_run: { type: "boolean", description: "approve: preview only." },
      },
      required: ["action"],
      additionalProperties: false,
    },
    output: {
      // THE dsh-Go TOOL CARD: a v1 tree the app draws in the chat log, built by the SAME pure builder
      // the lane's unit test lints. `toolCard()` degrades to `{}` (the generic tool row) on any
      // failure, so this never turns a working tool call into a broken card.
      presentationMeta: toolCard(agentTeamsPlanCard),
      // THE DECLARED SHAPE OF EVERY BRANCH, stated honestly rather than loosely: `status` answers
      // `plan`/`hold`/`team`/`summary` as an OBJECT or as `null` when this session has no staged
      // plan, no hold and no team (measured 2026-10-02, defect 1: the schema said `object` only, so
      // the harness rejected the nulls with `"value.plan" must be an object`). The harness's schema
      // subset has no `type` arrays, so the nullable form is an exact-one `oneOf`.
      schema: {
        type: "object",
        properties: {
          plan: { oneOf: [{ type: "object" }, { type: "null" }] },
          hold: { oneOf: [{ type: "object" }, { type: "null" }] },
          team: { oneOf: [{ type: "object" }, { type: "null" }] },
          summary: { oneOf: [{ type: "object" }, { type: "null" }] },
          members: { type: "array", items: { type: "object" } },
          rosterUnsupported: { type: "object" },
          projectRoster: { type: "object" },
          tasks: { type: "array", items: { type: "object" } },
          contracts: { type: "array", items: { type: "object" } },
          created: { type: "object" },
          // The F1 live-team append: the sentence naming the row and the team it landed on, plus the row
          // (and, for `add_member`, the handle the raise minted).
          appended: { type: "string" },
          task: { type: "object" },
          spawned: { type: "string" },
          stoppedAt: { type: "string" },
          archivedTo: { type: "string" },
          // The write-time blocker reading of `create_task` / `edit`: one `{ reference, form }` per
          // reference, declared so the harness's own output validation accepts it.
          blockers: { type: "array", items: { type: "object" } },
          // THE EMPTY-WRITE-SCOPES WARNING (C4): a `work`/`repair`/`integration` row staged or appended
          // with NO path carries the sentence naming that consequence and its remedy. Declared because
          // this allowlist is explicit — an undeclared field would be dropped by output validation.
          warning: { type: "string" },
          // THE APPROVAL'S WORKMATE BINDINGS (W3-C): one `{ member, mode, workmate?, reason? }` per
          // staged member, in plan order. Declared so the harness's output validation accepts the
          // payload field the approval has carried since the workmate wave.
          bindings: { type: "array", items: { type: "object" } },
        },
      },
      render: (_args: any, value: any) => {
        /** The sentence this branch paints, before any write-time warning rides below it. */
        const painted = value?.projectRoster !== undefined ? `fixed project roster\n${JSON.stringify(value.projectRoster)}`
            : value?.archivedTo !== undefined ? `archived to ${value.archivedTo}`
            : value?.created !== undefined ? `${value.stoppedAt === undefined ? "approved" : "activation paused for"} ${value.plan?.planId ?? ""}: ${value.created.members?.length ?? 0} member(s), ${value.created.tasks?.length ?? 0} task(s)` + (value.stoppedAt === undefined ? "" : ` — ${value.stoppedAt}`)
              // THE LOUD HALF. An approval that carried a blocker naming no task says so HERE, in the
              // answer the captain reads, with the board task and the exact text — because the whole
              // defect was a plan whose dangling references were accepted, stored and never mentioned.
              // HOW each seat was bound (W3-C2): one line per staged member, so a captain reads the
              // decision table in the approve ANSWER instead of only learning that a seat has a workmate.
              + (Array.isArray(value.bindings) && value.bindings.length > 0
                ? "\n" + value.bindings.map((binding: { member?: string; mode?: string; workmate?: string; reason?: string }) => "  " + String(binding.member ?? "?") + " — " + String(binding.mode ?? "?") + (binding.workmate === undefined ? "" : ": " + binding.workmate) + (binding.reason === undefined ? "" : " (" + binding.reason + ")")).join("\n")
                : "")
              + (Array.isArray(value.created.unresolved) && value.created.unresolved.length > 0
                ? ` — WARNING: ${value.created.unresolved.length} task(s) carry blockers that name no task (${value.created.unresolved.map((entry: { taskId?: string; references?: string[] }) => `${entry.taskId ?? "?"}:[${(entry.references ?? []).join(",")}]`).join(" ")}); they draw no edge`
                : "")
            : value?.members !== undefined ? describeStatus(value)
            // The F1 live-team append says WHAT it appended and to which team, instead of the misleading
            // "no plan staged" the staged-plan render would answer for a call that never had one.
            : typeof value?.appended === "string" ? value.appended
            // The task-writing branches answer with the blockers reading, which is the sentence that
            // tells a captain at WRITE time whether their references can resolve (R21).
            : Array.isArray(value?.blockers) && value.blockers.length > 0 ? `task "${value.plan?.tasks?.at?.(-1)?.subject ?? ""}" staged${blockerSentence(value.blockers)}`
            : describeStagedPlan(value?.plan)
        /** The empty-scopes warning (C4) rides BELOW the branch's own sentence, so it is never lost. */
        const warning = typeof value?.warning === "string" && value.warning !== "" ? `\nWARNING: ${value.warning}` : ""
        return text(painted + warning)
      },
    },
    execute: async (args: any, exec: DshToolExec) => {
      /** The requested action, stringified so a non-string argument can only miss, never throw. */
      const action = String(args?.action ?? "")
      /** The call's workspace, session and recorded ancestors; every branch below stays inside them. */
      const { workspace, sessionId, lineage } = where(exec)
      /** Whether this caller is a recorded delegation child (the C7-4 F5 heal guard). */
      const delegated = sessionIsDelegatedChild(exec)

      if (action === "roster") {
        /** Authority checks use the actual checkout so an approved independent copy cannot act as captain. */
        const scope = { checkoutRoot: dsh.workspaceRoot(exec), sessionId }
        if (delegated || sessionId === "workspace") throw new Error("only the authenticated project captain may use the fixed roster")
        if (args?.member === undefined) return { projectRoster: fixedProjectRoster(scope) }
        // Read authority before configuration or route discovery; the writer repeats it under the lock.
        if (fixedProjectRoster(scope).projectId === null) throw new Error("start a project Team or Cellwork run before declaring a fixed member")
        /** Parse only the single named declaration requested by the actual captain. */
        const raw = args.member as Record<string, unknown>
        /** The explicit name and optional role belong to the roster, never a transient executor. */
        const name = typeof raw.name === "string" ? raw.name.trim() : ""
        if (name === "" || name.length > 96) throw new Error("fixed member name must be 1–96 characters")
        /** Routes use the same stored shape and pinned resolve path as ordinary declarations. */
        const role = typeof raw.role === "string" ? raw.role.trim() : undefined
        /** The optional explicitly authorized provider/model override. */
        const route = raw.route
        if (route !== undefined && (!routeValue(route) || route === null || route.provider.trim() === "" || route.model.trim() === "")) throw new Error("member.route must specify provider and model")
        /** Unspecified routes use the configured roster role. */
        const declaration = route === undefined ? await projectMemberDeclaration(teamActionsDeps, { name, description: name, ...(role ? { role } : {}) }, scope.checkoutRoot) : { name, ...(role ? { role } : {}), route }
        return { projectRoster: addFixedProjectMember(scope, declaration) }
      }

      if (action === "status") {
        /** Read one seam defensively: a status call must answer even when a service is absent. */
        const read = <T,>(fn: () => T, fallback: T): T => { try { return fn() } catch { return fallback } }
        /** The mpd record bound to this session — the team, when one was ever approved here. */
        const record = recordFor(workspace, sessionId)
        /** The official fallback array may carry a non-enumerable capability marker that JSON rejects. */
        const officialMembers = record === undefined ? read(() => dsh.teamListMembers(exec.agent), []) : undefined
        /** Keep the capability diagnostic separate from the JSON roster array. */
        const rosterUnsupported = officialMembers?.unsupported
        // THE AUTHORITATIVE HALF: with a record present, the roster and the board are MPD's. The
        // official readout is still reported, but BESIDE it and under its own key, so a reader can
        // see the executor's view without confusing it for the team.
        return {
          plan: readProjectStage(workspace, sessionId).plan ?? null,
          hold: readHold(workspace) ?? null,
          team: record ?? null,
          // A `failed` row is a raise that never happened: the live append and the approval REMOVE it, and
          // a legacy record may still carry one — rendering it as a live roster row is exactly the defect
          // this contract closes, so the status answer names only the members the team actually has.
          members: record === undefined ? [...(officialMembers ?? [])] : record.members.filter((member) => member.status !== "failed"),
          ...(rosterUnsupported === undefined ? {} : { rosterUnsupported }),
          tasks: record === undefined ? read(() => dsh.teamListTasks(exec.agent), []) : record.tasks,
          // The summary crosses a TOOL boundary, so it is projected to lossless JSON here: the store's
          // own `depths` is a Map and a Map cannot survive the harness's snapshot (defect 1).
          summary: record === undefined ? null : losslessSummary(summariseTeam(record)),
          contracts: read(() => listContracts(workspace), []),
        }
      }

      if (action === "create") {
        return withProjectStage(workspace, sessionId, (stage) => {
          if (stage.plan?.activation !== undefined && args?.replace !== true) throw new Error(`plan ${stage.plan.planId} has begun activation; retry approve or pass replace:true`)
          if (stage.plan?.approvedAt !== undefined && args?.replace !== true) {
            throw new Error(`plan ${stage.plan.planId} is already approved; pass replace:true to stage a different team`)
          }
          /** Replacing a shell for a live Cellwork reservation must retain any real caller draft. */
          const name = String(args?.name ?? "team")
          guardCellPlanningStage(stage.workspace, dsh.workspaceRoot(exec), sessionId, name, stage.plan)
          // The parent remains derived from the live roster at approval.
          return { plan: stagePlan(stage.workspace, sessionId, {
            name,
            description: String(args?.description ?? ""),
            approval: args?.approval === "automatic" ? "automatic" : "required",
          }, now()) }
        }, args?.replace === true)
      }

      if (action === "add_member") {
        /** The raw member argument, read as a record because the tool schema is not enforced here. */
        const raw = (args?.member ?? {}) as Record<string, unknown>
        /** The member the caller wants, in the store's own input shape. */
        const input = {
          name: String(raw.name ?? ""),
          description: String(raw.description ?? ""),
          prompt: String(raw.prompt ?? ""),
          ...(raw.role === undefined ? {} : { role: String(raw.role) }),
          ...(raw.scope === "run" ? { scope: "run" as const } : {}),
        }
        /** Append to the exact owner draft before considering the live-board arm. */
        const staged = withProjectStage(workspace, sessionId, (stage) => {
          /** The caller's current unapproved stage, selected under the admission lock. */
          const plan = stagedPlan(stage.plan)
          if (plan === undefined) return undefined
          /** The plan with the member appended (trimmed and duplicate-checked by the store). */
          const next = addMember(plan, input)
          writePlan(stage.workspace, next)
          return { plan: next }
        })
        if (staged !== undefined) return staged
        // ── THE MID-RUN ARM (C7-4 F1) ─────────────────────────────────────────
        // With NO staged plan the caller used to get "no team is staged in this session" even though it
        // HAD approved a team minutes earlier (approval archives the staging file). Resolution finds the
        // live APPROVED record and the append lands on it, persisted through `writeTeam` so the change
        // feed every panel follows fires.
        /** The caller's live team, or the sentence saying why none unambiguous resolved. */
        const resolved = resolveForWrite(workspace, sessionId, lineage, delegated, sessionTitleOf(exec))
        if (resolved.record === undefined) throw new Error(resolved.refusal ?? "no team is staged in this session — call `agent_teams_plan {action:\"create\"}` first")
        // ── LEAD AUTHORIZATION ON THE LIVE ROSTER (PR #42 review F-A, CWE-862) ──
        // The staged-plan arm above is the caller's OWN staging file; this arm writes a LIVE team every
        // surface already reads, so it is the Lead's to change. `agent_teams_plan` is NOT on the
        // read-only deny list, so without this check a member could raise a write-capable teammate onto
        // the roster. The ancestry is the NARROWED one (`callerIdentity`): a member that carries the
        // Lead as its `parentSession` must not inherit the Lead's spelling here either.
        if (!recordNamesLead(resolved.record, [sessionId, ...callerIdentity(resolved.record, sessionId, sessionTitleOf(exec), lineage).ancestry])) {
          throw new Error(`only the Lead of team ${resolved.record.teamId} may append to its live roster or board`)
        }
        /** The trimmed name, which is both the duplicate key and the stored value. */
        const name = input.name.trim()
        if (name === "") throw new Error("a teammate needs a non-empty name")
        /** Resolve the known logical seat independently of any temporary worker hint. */
        const known = readProjectRosterBindings(workspace, input.scope === "run" ? [] : [{ ...input, name }], true)
        /** This arm can attach existing fixed seats but never creates an account. */
        const seat = input.scope === "run" ? undefined : known.byLogicalName.get(name)
        /** Ordinary Team appends may attach a temporary seat; established Cellwork splits require fixed owners. */
        if (seat === undefined && input.scope !== "run" && known.members.length > 0 && projectCellRun(workspace, sessionId, resolved.record.name) === "execution") {
          throw new Error(`unresolved fixed owner ${JSON.stringify(name)}; use agent_teams_plan action roster to declare one explicitly`)
        }
        /** The current board is still the authority for actually starting a seat. */
        const current = readTeam(workspace, resolved.record.teamId) ?? resolved.record
        if (current.endedAt !== undefined || current.phase === "ended") throw new Error(`team ${current.teamId} already ended`)
        if (current.members.some((member) => member.name === name)) throw new Error(`teammate "${name}" is already on the roster of team ${current.teamId}`)
        if (seat !== undefined && current.members.some((member) => member.projectMemberId === seat.memberId || member.name === seat.name)) {
          throw new Error(`teammate ${JSON.stringify(name)} already has a durable seat on team ${current.teamId}`)
        }
        /** The live record with a board-local id and an independent durable seat id. */
        const roster = addTeamMember(current, seat === undefined ? { ...input, projectScope: "run" } : { ...input, name: seat.name, role: seat.role, projectMemberId: seat.memberId, ...(seat.route === null ? {} : { route: `${seat.route.provider}/${seat.route.model}` }) }, now())
        /** The member this append minted — the LAST row of the new roster. */
        const added = roster.members[roster.members.length - 1]
        writeTeam(workspace, withDerivedPhase(roster))
        // §7.1b: an OMITTED `role` is legal but silently costly — role matching is the FIRST channel, and
        // without it resolution falls back to the description head and the member name, so a role route is
        // only a POSSIBILITY. ONE sentence, never a refusal: it rides the answer's existing `warning` field
        // and one journal row.
        /** The one warning this append owes when the caller omitted the member's role. */
        const roleWarning = input.role === undefined || input.role.trim() === ""
          ? "member " + JSON.stringify(added.name) + " was added with no `role` — route resolution may not match a role route (it also matches the description head and the member name, which is not guaranteed), in which case the seat inherits the calling session's route; pass `role` with the roster label this seat answers to."
          : undefined
        // THE JOURNAL WRITE MUST NOT STRAND THE APPEND (CodeRabbit #108, finding 9): the roster row is already
        // on disk, so a throwing journal append here used to leave a member nothing ever spawned — a ghost the
        // retry then collided with by name. The failure is ONE warning line; the raise below still runs.
        if (roleWarning !== undefined) {
          try {
            appendTeamJournal(workspace, { event: "member-role-omitted", teamId: roster.teamId, at: now().toISOString(), member: added.name, reason: roleWarning })
          } catch (error) {
            rowLogLine("mpd-team-core", "the `member-role-omitted` journal row for " + JSON.stringify(added.name) + " could not be written (" + String((error as Error)?.message ?? error) + ") — the member is still raised and the warning still rides the answer")
          }
        }
        // THE MEMBER IS RAISED HERE, exactly as approval raises one: a roster row nothing ever spawned
        // would be the C7-3 ghost class again. A failed raise is written on the row AND reported in the
        // answer, never left silent.
        // THE EXECUTOR IS SELECTED BEFORE ANY WORKTREE (CodeRabbit round 1), exactly as approval does:
        // the official backend cannot forward `cwd`, so a worktree minted for it would be an unused
        // branch holding an active-entry slot. A cwd-capable backend keeps the per-member checkout.
        /** The backend that raises this appended member. */
        const backend = executor()
        /** This member's worktree assignment, kept visible to the failure cleanup below. */
        let assignment: MemberWorktreeAssignment | undefined
        // ONE WORKTREE PER WRITE-CAPABLE MEMBER (Lane C of `.mpd/plans/agent-worktrees.md`), resolved
        // by the SAME lookup approval uses: a read-only seat, an absent row and any degrade all leave
        // the request unchanged, and the "row absent" line is written at most once per append.
        /** Where this appended member should work, if its own worktree is available. */
        const worktreeOf = backend.kind === "native" ? memberWorktreeLookup(teamActionsDeps.service, teamActionsDeps.log) : undefined
        if (worktreeOf === undefined) rowLogLine("mpd-team-core", "the " + backend.kind + " executor cannot set cwd — team members spawn in the shared checkout (no per-member worktree)")
        /** What the lookup answered for this member, when it offered a worktree at all. */
        assignment = worktreeOf?.({ exec, teamId: roster.teamId, member: added.name, ...(added.role === undefined ? {} : { role: added.role }) })
        /** This member's worktree path, or undefined when the spawn keeps today's shared checkout. */
        const cwd = assignment?.path
        try {
          /** The backend's answer, whose handle the record keeps beside our own member id. */
          const spawned = await backend.spawn(exec.agent, {
            teamId: roster.teamId,
            memberId: added.id,
            name: added.name,
            description: added.description === "" ? added.name : added.description,
            // THE SPAWN PREAMBLE IS THE PROSE LAYER OF THE IDLE GUARD (§3.3): the fixed rule travels
            // with the prompt the executor hands the member, so a spawn-time turn starts with the rule
            // in view. The GUARANTEE is the tool-boundary denial, not this text.
            prompt: withIdlePreamble(input.prompt === "" ? added.description : input.prompt),
            // THE SAME IDENTITY CONTRACT AS APPROVAL: the role is the executor's first roster
            // channel, so a member appended to a LIVE roster is routed by its slot — not by the
            // staging session that happens to be running this append.
            ...(added.role === undefined ? {} : { role: added.role }),
            ...(seat?.route == null ? {} : { agentOptions: seat.route }),
            // The member's OWN git worktree, or no key at all: an absent path must let the host
            // inherit the Lead's directory rather than receive a written `cwd: undefined`.
            ...(cwd === undefined ? {} : { cwd }),
            onOpening: (handle: string): void => {
              /** The roster as it stands immediately before the native host starts the seat. */
              const fresh = readTeam(workspace, roster.teamId)
              if (fresh === undefined || fresh.endedAt !== undefined) throw new Error(`team ${roster.teamId} is no longer available`)
              writeTeam(workspace, updateTeamMember(fresh, added.id, { executorRef: handle }))
            },
            ...(exec.signal === undefined ? {} : { signal: exec.signal }),
          })
          /** The record re-read immediately before the handle is written, so the raise cannot clobber a concurrent write. */
          const running = updateTeamMember(readTeam(workspace, roster.teamId) ?? roster, added.id, { executorRef: spawned.handle, status: "running" })
          writeTeam(workspace, withDerivedPhase(running))
          return { team: running, member: { ...added, executorRef: spawned.handle, status: "running" }, spawned: spawned.handle, appended: `member ${added.name} (${added.id}) appended to the live team ${running.teamId}`, ...(roleWarning === undefined ? {} : { warning: roleWarning }) }
        } catch (error) {
          // A FAILED RAISE LEAVES NO ZOMBIE (contract `.mpd/plans/agent-slot-hygiene.md`). The row this
          // append wrote is REMOVED, not marked `failed`: a member the harness never raised is counted by
          // the active-child capacity and rendered by every roster consumer, and five such rows exhausted
          // the harness's pool in the cellwork wave. The failure is reported in the ANSWER (`stoppedAt`
          // and `appended`), and whatever slot the executor took is released by the executor itself.
          /** The record with the never-raised row dropped, so the roster and the capacity agree. */
          const released = removeTeamMember(readTeam(workspace, roster.teamId) ?? roster, added.id)
          writeTeam(workspace, withDerivedPhase(released))
          // A FAILED SPAWN RELEASES ONLY WHAT IT CREATED (CodeRabbit round 1): a reused worktree may
          // hold an earlier attempt's branch, so only `created` is removed. The removal is non-fatal
          // and reports itself, exactly like the approve loop's.
          if (assignment?.created === true) await teamActionsDeps.releaseWorktree?.(exec.agent, { teamId: roster.teamId, member: added.name })
          return { team: released, member: { ...added, status: "failed" }, stoppedAt: `member ${added.name}: ${String((error as Error)?.message ?? error)}`, appended: `member ${added.name} (${added.id}) was NOT added to team ${released.teamId}: the raise FAILED, and its roster row was REMOVED so no failed slot is held`, ...(roleWarning === undefined ? {} : { warning: roleWarning }) }
        }
      }

      if (action === "create_task") {
        /** The raw task argument, read as a record because the tool schema is not enforced here. */
        const raw = (args?.task ?? {}) as Record<string, unknown>
        // BOTH SPELLINGS, ONE READING (measured 2026-10-02, defects 4 and 5): the caller sent
        // `owner` and `blocked_by` BESIDE `task` in 9 of 10 live create_task calls, and this branch
        // read only the nested pair — so the board came back `owner: null, blockedBy: []` while the
        // call plainly carried both. The nested key wins; the top-level alias is the caller's.
        // THE BLOCKERS ARE NOT READ HERE (R1): the dependency answer is read where the task is actually
        // appended, so a call that resolves NO plan and NO team keeps its own refusal sentence instead
        // of being turned away for an argument the caller never got to use.
        /** The write scopes, from the nested key or its top-level alias. */
        const writeScopes = stringList(raw.write_scopes ?? raw.writeScopes ?? args?.write_scopes)
        /** The owning teammate's display name, from the nested key or its top-level alias. */
        const owner = raw.owner ?? args?.owner
        /** The requirement-chain fields (C7-4 F1), declared inside `task` to keep the context budget. */
        // BOTH SPELLINGS, ONE READING (contract amendment 2, 2026-10-23): the doc comment above has
        // always promised `task.kind` OR its top-level alias, but only the nested key was read — so a
        // live `create_task` carrying `kind` beside `task` (the spelling the `owner`/`blocked_by`
        // aliases invite) silently reached the board as `work`. The nested key still wins.
        /** The parsed task kind, refused at this boundary when the word is unknown. */
        const kind = parseTaskKind(raw.kind ?? args?.kind)
        /** The user clause this task serves, when the caller named one. */
        const coverageOf = raw.coverageOf
        /** The task a repair row was opened from, when the caller named one. */
        const sourceTaskId = raw.sourceTaskId
        /** Stage on the original owner slot under the project lock. */
        const staged = withProjectStage(workspace, sessionId, (stage) => {
          /** The caller's stage may still be in a losing linked worktree. */
          const plan = stagedPlan(stage.plan)
          if (plan === undefined) return undefined
          // THE STAGED ARM CARRIES THE SAME THREE FIELDS AS THE LIVE ONE (PR #42 review F-J). It used to
          // parse `kind` and drop it together with `coverageOf`/`sourceTaskId`, so `approve` wrote
          // `kind: "work"` for every staged task and a `repair` row reached the board as a plain work row
          // with no warning anywhere. Carried rather than refused: staging a `repair` row BEFORE approval
          // is the documented requirement-chain flow this field pair exists for.
          // R1 LIVES HERE: the dependency answer is read and checked BEFORE the plan is written, so a
          // refused call leaves the staging file byte-identical and the captain can simply re-send it.
          /** The dependency answer this call declares — `blocked_by` (empty for a root) or `independent`. */
          const blockedBy = readDependencyAnswer(raw, args, planTaskId(plan.tasks.length), String(raw.subject ?? "").trim())
          /** The plan with the task appended (trimmed by the store). */
          const next = addTask(plan, {
            subject: String(raw.subject ?? ""),
            description: String(raw.description ?? ""),
            ...(kind === undefined ? {} : { kind }),
            blockedBy,
            ...(writeScopes === undefined ? {} : { writeScopes }),
            ...(owner === undefined ? {} : { owner: String(owner) }),
            ...(coverageOf === undefined ? {} : { coverageOf: String(coverageOf) }),
            ...(sourceTaskId === undefined ? {} : { sourceTaskId: String(sourceTaskId) }),
          })
          // THE PROSPECTIVE GRAPH IS CHECKED BEFORE THE PLAN IS PERSISTED (R1): a self-reference or a
          // cycle makes a row permanently unready, and nothing in the tool surface can remove an edge.
          /** The row this append staged — the LAST task of the new plan. */
          const stagedTask = next.tasks[next.tasks.length - 1]
          /** The id approval will mint for it. */
          const stagedId = planTaskId(next.tasks.length - 1)
          assertNoDependencyCycle(
            planDependencyEdges(next),
            new Map(next.tasks.map((task, index) => [planTaskId(index), task.subject])),
            stagedId,
            namedTask(stagedId, stagedTask.subject),
            blockedBy.filter((reference) => planReferenceTarget(next, reference) === stagedId),
          )
          writePlan(stage.workspace, next)
          // SAID AT WRITE TIME (R21): each reference is classified against the plan AS IT NOW STANDS, so
          // a captain sees immediately which forms will resolve and which name nothing this plan can
          // resolve — the sentence the defect never produced. Advisory, never a refusal: a forward
          // reference (`3` before task 3 exists) is legitimate and reads as `position`.
          /** The empty-scopes warning this staged row earns, or undefined when it declares a path (C4). */
          const scopesWarning = emptyScopesWarning(stagedTask.kind, stagedTask.writeScopes, stagedId, stagedTask.subject)
          return {
            plan: next,
            ...(blockedBy.length === 0 ? {} : { blockers: blockerReading(next, blockedBy) }),
            ...(scopesWarning === undefined ? {} : { warning: scopesWarning }),
          }
        })
        if (staged !== undefined) return staged
        // ── THE MID-RUN ARM (C7-4 F1) ─────────────────────────────────────────
        // The measured defect: after approval this exact call answered "no team is staged in this
        // session", so a DAG could never grow a repair row mid-run. It now appends to the live APPROVED
        // record through `addTeamTask` + `writeTeam`, carrying the requirement-chain fields.
        /** The caller's live team, or the sentence saying why none unambiguous resolved. */
        const resolved = resolveForWrite(workspace, sessionId, lineage, delegated, sessionTitleOf(exec))
        if (resolved.record === undefined) throw new Error(resolved.refusal ?? "no team is staged in this session — call `agent_teams_plan {action:\"create\"}` first")
        // ── LEAD AUTHORIZATION ON THE LIVE BOARD (PR #42 review F-A, CWE-862) ──
        // Same rule as the live roster arm: a member must not assign arbitrary ownership or
        // `write_scopes` on a running team's board. See that arm's comment for the narrowing.
        if (!recordNamesLead(resolved.record, [sessionId, ...callerIdentity(resolved.record, sessionId, sessionTitleOf(exec), lineage).ancestry])) {
          throw new Error(`only the Lead of team ${resolved.record.teamId} may append to its live roster or board`)
        }
        if (String(raw.subject ?? "").trim() === "") throw new Error("a task needs a non-empty subject")
        // R1 ON THE LIVE BOARD TOO: a mid-run row states its dependency answer exactly like a staged
        // one, and the answer is checked against the board this append will produce.
        /** The dependency answer this call declares — `blocked_by` (empty for a root) or `independent`. */
        const blockedBy = readDependencyAnswer(raw, args, "T" + resolved.record.nextTaskNumber, String(raw.subject ?? "").trim())
        /** The live record with the task appended (blockers split and reported by the store). */
        const next = addTeamTask(resolved.record, {
          subject: String(raw.subject ?? ""),
          description: String(raw.description ?? ""),
          ...(kind === undefined ? {} : { kind }),
          blockedBy,
          ...(writeScopes === undefined ? {} : { writeScopes }),
          ...(owner === undefined ? {} : { owner: String(owner) }),
          ...(coverageOf === undefined ? {} : { coverageOf: String(coverageOf) }),
          ...(sourceTaskId === undefined ? {} : { sourceTaskId: String(sourceTaskId) }),
        }, now())
        /** The row this append minted — the LAST task of the new board. */
        const appendedTask = next.tasks[next.tasks.length - 1]
        // THE PROSPECTIVE BOARD IS CHECKED BEFORE IT IS PERSISTED (R1): the store resolved every
        // reference it could, so a self-edge or a cycle is now visible — and a cycle on a live board is
        // permanent, because no verb removes an edge. A reference equals the new SUBJECT only when
        // nothing on the OLD board answered it (the store would otherwise have resolved it to that
        // task's id), which makes the subject comparison exactly the "names itself" case.
        assertNoDependencyCycle(
          boardDependencyEdges(next.tasks),
          new Map(next.tasks.map((task) => [task.id, task.subject])),
          appendedTask.id,
          namedTask(appendedTask.id, appendedTask.subject),
          appendedTask.blockedBy.filter((reference) => reference === appendedTask.id || reference === appendedTask.subject),
        )
        writeTeam(workspace, withDerivedPhase(next))
        /** The empty-scopes warning this live row earns, or undefined when it declares a path (C4). */
        const scopesWarning = emptyScopesWarning(appendedTask.kind, appendedTask.writeScopes, appendedTask.id, appendedTask.subject)
        return {
          team: next,
          task: appendedTask,
          appended: `task ${appendedTask.id} "${appendedTask.subject}" appended to the live team ${next.teamId}`,
          ...(appendedTask.unresolvedBlockers === undefined
            ? {}
            : { blockers: appendedTask.unresolvedBlockers.map((reference) => ({ reference, form: "unknown" })) }),
          ...(scopesWarning === undefined ? {} : { warning: scopesWarning }),
        }
      }

      if (action === "edit") {
        if (args?.members === undefined && args?.tasks === undefined && args?.description === undefined) {
          /** The read-only edit spelling does not acquire the filesystem write lock. */
          const draft = readProjectStage(workspace, sessionId).plan
          if (draft === undefined) throw new Error("no team is staged in this session — use action:\"create\" first")
          return { plan: draft }
        }
        return withProjectStage(workspace, sessionId, ({ workspace: stageRoot, plan }) => {
          if (plan === undefined) throw new Error("no team is staged in this session — use action:\"create\" first")
          if (plan.activation !== undefined) throw new Error(`plan ${plan.planId} has begun activation; retry approve before changing the team`)
          if (plan.approvedAt !== undefined) throw new Error(`plan ${plan.planId} is already approved and cannot be edited`)
          /** The replacement plan, assembled immutably so a rejected edit leaves the stored one untouched. */
          const next: StagedPlan = {
            ...plan,
            ...(args?.description === undefined ? {} : { description: String(args.description) }),
            ...(Array.isArray(args?.members)
              ? { members: args.members.map((raw: any): StagedMember => {
                  if (typeof raw?.name !== "string" || raw.name.trim() === "") throw new Error("every staged member needs a name")
                  if (typeof raw?.prompt !== "string" || raw.prompt.trim() === "") throw new Error(`staged member "${raw.name}" needs a prompt`)
                  return { name: raw.name, description: String(raw?.description ?? ""), prompt: raw.prompt, ...(raw?.role === undefined ? {} : { role: String(raw.role) }) }
                }) }
              : {}),
            ...(Array.isArray(args?.tasks)
              ? { tasks: args.tasks.map((raw: any): StagedTask => {
                  if (typeof raw?.subject !== "string" || raw.subject.trim() === "") throw new Error("every staged task needs a subject")
                  /** Keep the caller's task kind when replacing the staged graph. */
                  const kind = parseTaskKind(raw?.kind)
                  return {
                    subject: raw.subject,
                    ...(kind === undefined ? {} : { kind }),
                    ...(raw?.coverageOf === undefined ? {} : { coverageOf: String(raw.coverageOf) }),
                    ...(raw?.sourceTaskId === undefined ? {} : { sourceTaskId: String(raw.sourceTaskId) }),
                    description: String(raw?.description ?? ""),
                    ...(Array.isArray(raw?.blockedBy) || Array.isArray(raw?.blocked_by) ? { blockedBy: (raw.blockedBy ?? raw.blocked_by).map(String) } : {}),
                    ...(Array.isArray(raw?.writeScopes) || Array.isArray(raw?.write_scopes) ? { writeScopes: (raw.writeScopes ?? raw.write_scopes).map(String) } : {}),
                    ...(raw?.owner === undefined ? {} : { owner: String(raw.owner) }),
                  }
                }) }
              : {}),
          }
          writePlan(stageRoot, next)
          // An edit REPLACES the task list, so the same write-time reading is answered here: every
          // reference of every task that survived the edit, classified against the plan as it now stands.
          /** Every blocker reference the edited plan carries, in task order. */
          const editedReferences = next.tasks.flatMap((task) => task.blockedBy ?? [])
          return { plan: next, ...(editedReferences.length === 0 ? {} : { blockers: blockerReading(next, editedReferences) }) }
        })
      }

      if (action === "delete") {
        return withProjectStage(workspace, sessionId, (stage) => stage.plan === undefined ? {} : { archivedTo: archivePlan(stage.workspace, stage.plan) })
      }

      if (action === "approve") {
        // THE BODY MOVED TO `team-actions.ts` AND IS DRIVEN THROUGH IT. Both this tool and the HTTP
        // surface run the SAME sequence, so a plan approved by a button is the plan this tool would
        // have approved. The caller is the tool boundary's own context, and a refusal comes back as
        // the thrown error a tool caller has always observed — the message is the action's sentence.
        /** The approval's outcome, or the sentence it refused with. */
        const outcome = await approveTeam(teamActionsDeps, {
          workspace, checkoutRoot: dsh.workspaceRoot(exec), sessionId, lineage,
          ...(exec.agent === undefined ? {} : { agent: exec.agent }),
          ...(exec.signal === undefined ? {} : { signal: exec.signal }),
        }, { dryRun: args?.dry_run === true })
        if (!outcome.ok) throw new Error(outcome.error)
        /** The reply the tool has always answered: the action's payload without its envelope flag. */
        const { ok: _envelope, ...reply } = outcome
        return reply
      }

      throw new Error(`agent_teams_plan: unknown action "${action}" (create | add_member | create_task | edit | approve | delete | status)`)
    },
  }))

  /** The original worker's optional, revisioned next operation and waiting record. */
  const projectProgress = installProjectProgress({ dsh, identity: projectIdentity, warn: (line) => rowLogLine("mpd-team-core", line) })
  disposers.push(projectProgress.dispose)

  toolRegistrations += 1
  disposers.push(dsh.registerTool({
    name: "agent_teams_task",
    description:
      "Board: claim freezes contract; complete/fail close work; fail unblocks. Progress uses content and expected_revision. Depend adds blockers; handoff writes before ending.",
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["claim", "contract", "release", "complete", "fail", "depend", "context", "handoff", "progress"], description: "What to do." },
        content: { type: "string", description: "Handoff document or progress: read/write/edit PATH, collect ID, wait REASON." },
        task_id: { type: "string", description: "the task id." },
        claimant: { type: "string", description: "claim: who claims (default caller)." },
        note: { type: "string", description: "complete/fail: one line." },
        expected_revision: { type: "number", description: "the revision you decided on." },
        blocked_by: { type: "array", items: { type: "string" }, description: "depend: blockers to append." },
      },
      required: ["action"],
      additionalProperties: false,
    },
    output: {
      presentationMeta: toolCard(agentTeamsTaskCard),
      schema: { type: "object", properties: { progress: { type: "object" }, contract: { type: "object" }, contracts: { type: "array", items: { type: "object" } }, task: { type: "object" }, released: { type: "boolean" }, refused: { type: "string" }, taskId: { type: "string" }, status: { type: "string" }, closedBy: { type: "string" }, attempt: { type: "number" }, revision: { type: "number" }, dependents: { type: "array", items: { type: "object" } }, note: { oneOf: [{ type: "string" }, { type: "null" }] }, added: { type: "array", items: { type: "string" } }, idempotent: { type: "boolean" }, unresolved: { type: "array", items: { type: "string" } }, teamId: { type: "string" }, member: { type: "string" }, mode: { type: "string" }, fenced: { type: "boolean" }, fencedReason: { type: "string" }, usedTokens: { oneOf: [{ type: "number" }, { type: "null" }] }, windowTokens: { oneOf: [{ type: "number" }, { type: "null" }] }, ratio: { oneOf: [{ type: "number" }, { type: "null" }] }, provenance: { type: "string" }, contextCheckpoint: { type: "object" }, path: { type: "string" }, ordinal: { type: "number" }, directive: { type: "string" } } },
      // THE RELEASE BRANCH COMES FIRST (PR #60 review F2). A successful release ALSO answers the task's
      // new `status` (`pending`), so with `status` checked first the CLOSE line was printed for a
      // release that closed nothing: `T1 -> pending (by undefined, attempt undefined)`. The release
      // line renders BOTH halves honestly — whether a pairing was freed, and where the row now stands.
      render: (_args: any, value: any) =>
        text(
          value?.refused !== undefined ? `refused: ${value.refused}`
            : value?.progress !== undefined ? `progress r${value.progress.revision} ${value.progress.state}: ${value.progress.state === "waiting" ? value.progress.reason : `${value.progress.operation} ${value.progress.target}`}`
            // THE HANDOFF BRANCH FIRST: its answer also carries `mode`, which the context branch would read.
            : value?.directive !== undefined ? `handoff written: ${value.path} (#${value.ordinal}) — end your turn now`
              // THE CONTEXT BRANCH: occupancy, the seat state beside it, and the provenance of the numbers.
              : value?.provenance !== undefined ? `${value.member ?? "this session"}${value.mode === undefined ? "" : ` [${value.mode}]`} used ${value.usedTokens ?? "?"} / ${value.windowTokens ?? "no window"} (${value.provenance})${typeof value.ratio === "number" ? ` = ${Math.round(value.ratio * 100)}%` : ""}${value.fenced === true ? " · FENCED" : ""}`
            : value?.idempotent !== undefined ? describeDepend(value)
            : value?.released !== undefined
              ? (value.released
                ? `${value.taskId} -> ${value.status ?? "pending"} (pairing freed)`
                : (value.status !== undefined ? `${value.taskId} -> ${value.status} (no pairing to free)` : "that task was not dispatched"))
              : value?.status !== undefined ? `${value.taskId} -> ${value.status} (by ${value.closedBy}, attempt ${value.attempt})`
              : value?.contract !== undefined ? `attempt ${value.contract.attempt} of ${value.contract.taskId} by ${value.contract.claimedBy}`
              : value?.contracts !== undefined ? `${value.contracts.length} contract(s)`
              : "no contract",
        ),
    },
    execute: async (args: any, exec: DshToolExec) => {
      /** The call's workspace, session and recorded ancestors; contracts and the ledger live here. */
      const { workspace, sessionId, lineage } = where(exec)
      /** Whether this caller is a recorded delegation child (the C7-4 F5 heal guard). */
      const delegated = sessionIsDelegatedChild(exec)
      /** The requested action, stringified so a non-string argument can only miss, never throw. */
      const action = String(args?.action ?? "")

      if (action === "progress") return { progress: projectProgress.write(exec.agent, args?.task_id, args?.expected_revision, args?.content) }

      if (action === "context") {
        // THE CALLER'S OWN OCCUPANCY (D4), read through the adapter's meter seam. The seat state is added
        // from the record when this session resolves a team, so a member sees its own mode and fence
        // beside the numbers instead of having to ask twice.
        /** The occupancy the harness meter reports for this caller. */
        const pressure = dsh.contextPressure(exec.agent)
        /** The team this call resolves, when it resolves one; a seat-less caller still gets the numbers. */
        const resolved = resolveForWrite(workspace, sessionId, lineage, delegated, sessionTitleOf(exec))
        /** The caller's own roster row, when the record names one — the SHARED narrowing, so a resumed member still finds its seat. */
        const member = resolved.record === undefined ? undefined : callerIdentity(resolved.record, sessionId, sessionTitleOf(exec), lineage).ownMember
        return {
          ...(resolved.record === undefined || member === undefined
            ? {}
            : {
              teamId: resolved.record.teamId,
              member: member.name,
              ...(member.mode === undefined ? {} : { mode: member.mode }),
              ...(member.fenced === true ? { fenced: true } : {}),
              ...(member.fencedReason === undefined ? {} : { fencedReason: member.fencedReason }),
              ...(member.contextCheckpoint === undefined ? {} : { contextCheckpoint: member.contextCheckpoint }),
            }),
          usedTokens: pressure.usedTokens,
          windowTokens: pressure.windowTokens,
          ratio: pressure.ratio,
          provenance: pressure.provenance,
        }
      }

      if (action === "handoff") {
        // THE MEMBER'S CHECKPOINT DUTY (D4). The body is exec-free, so the SAME sequence backs the
        // `mpdTeamActions.handoff` service member; this branch only binds the caller and rethrows a
        // refusal as the tool error a caller has always observed.
        /** The session title the harness stamped; the identity plane's shared narrowing reads it. */
        const handoffTitle = sessionTitleOf(exec)
        /** The caller this action acts as, built exactly like every other team action's caller. */
        const caller: TeamActionCaller = {
          workspace, sessionId, lineage,
          ...(handoffTitle === "" ? {} : { title: handoffTitle }),
          ...(exec.agent === undefined ? {} : { agent: exec.agent }),
          ...(exec.signal === undefined ? {} : { signal: exec.signal }),
        }
        /** The handoff's outcome, or the sentence it refused with. */
        const outcome = await writeMemberHandoff(teamActionsDeps, caller, { content: String(args?.content ?? "") })
        if (!outcome.ok) throw new Error(outcome.error)
        /** The reply, without the result envelope's own flag. */
        const { ok: _envelope, ...reply } = outcome
        return reply
      }

      if (action === "release") {
        // THE TEAM IS RESOLVED FIRST (R3). The ledger is team-scoped, so the team must be known before
        // a row can be named at all; on an ambiguous roster `resolveForWrite` carries the refusal that
        // names the teams, and the release REFUSES rather than guessing which team's row to free.
        /** The team this release works on, or the sentence saying why none resolved. */
        const resolved = resolveForWrite(workspace, sessionId, lineage, delegated, sessionTitleOf(exec))
        if (resolved.record === undefined) throw new Error(resolved.refusal ?? "no team record in this workspace — approve a plan first")
        /** The task this release names; the empty string is refused by the task half. */
        const taskId = String(args?.task_id ?? "")
        if (taskId === "") throw new Error("agent_teams_task release: task_id is required")
        // ── WHO MAY RELEASE (PR #60 review F1, CWE-862) ───────────────────────
        // The caller's identity is built EXACTLY as the close branch builds it: its own session id, the
        // session TITLE, the official membership name when there is one, its OWN roster row, and the
        // ancestry `callerIdentity` narrows (a spawned member borrows none). `claimant` is never read
        // here — accepting a name the caller TYPES would let any agent release any row by naming it.
        /** The caller's team identity from the OFFICIAL plane, when that service is mounted at all. */
        const membership = officialTeamMembership(dsh, exec)
        /** The session header title the harness gives this caller (the persona prompt prefix). */
        const title = sessionTitleOf(exec)
        /** The caller's team identity: its member row, and the ancestry it may present. */
        const identity = callerIdentity(resolved.record, sessionId, title, lineage)
        /** The caller's own spellings. */
        const caller = [sessionId, title, String(membership?.name ?? ""), ...(identity.ownMember === undefined ? [] : [identity.ownMember.name]), ...identity.ancestry].filter((value) => value !== "")
        return releaseDispatchedTask(workspace, resolved.record, taskId, typeof args?.expected_revision === "number" ? args.expected_revision : undefined, caller, membership?.role === "lead")
      }

      if (action === "depend") return withProjectTaskWrite(workspace, () => {
        // APPEND-ONLY EDGES (contract: team-tool plan surface §2). The board could grow a row mid-run
        // but never GROW AN EDGE: `create_task` was the only writer of `blockedBy`, and it mints a NEW
        // row — so a lane added after approval could not depend on anything and the DAG stayed flat.
        // This verb wires an EXISTING row and never removes an edge.
        /** The team this call works on, or the sentence saying why none resolved. */
        const resolved = resolveForWrite(workspace, sessionId, lineage, delegated, sessionTitleOf(exec))
        if (resolved.record === undefined) throw new Error(resolved.refusal ?? "no team record in this workspace — approve a plan first")
        /** The row the caller named. */
        const taskId = String(args?.task_id ?? "")
        if (taskId === "") throw new Error("agent_teams_task depend: task_id is required")
        /** The references to append; `blocked_by` is the documented spelling, its camel twin accepted. */
        const references = stringList(args?.blocked_by ?? args?.blockedBy) ?? []
        if (references.length === 0) throw new Error("agent_teams_task depend: blocked_by is required")
        // Re-read immediately before deciding, the release branch's own discipline: the record was
        // opened above and a concurrent write may have closed the row or moved its revision.
        /** The record as it stands on disk right now. */
        const fresh = readTeam(workspace, resolved.record.teamId) ?? resolved.record
        /** The task as the FRESH record holds it, or the refusal that names what is missing. */
        const task = fresh.tasks.find((candidate) => candidate.id === taskId)
        if (task === undefined) return { taskId, refused: `no task "${taskId}" in team ${fresh.teamId}` }
        // ── WHO MAY WIRE A ROW: the release gate, reused (PR #60 F1 rule) ─────────
        // The caller's identity is built EXACTLY as `release` builds it: its own session id, the session
        // TITLE, the official membership name when there is one, its OWN roster row, and the ancestry
        // `callerIdentity` narrows. A name the caller TYPES is never read.
        /** The caller's team identity from the OFFICIAL plane, when that service is mounted at all. */
        const membership = officialTeamMembership(dsh, exec)
        /** The session header title the harness gives this caller (the persona prompt prefix). */
        const title = sessionTitleOf(exec)
        /** The caller's team identity: its member row, and the ancestry it may present. */
        const identity = callerIdentity(fresh, sessionId, title, lineage)
        /** The caller's own spellings. */
        const caller = [sessionId, title, String(membership?.name ?? ""), ...(identity.ownMember === undefined ? [] : [identity.ownMember.name]), ...identity.ancestry].filter((value) => value !== "")
        /** Why this caller may not wire the row, or undefined when it may. */
        const refusal = authorizeRelease(fresh, taskId, caller, membership?.role === "lead")
        if (refusal !== undefined) return { taskId, refused: refusal }
        // A TERMINAL ROW KEEPS ITS VERDICT: a closure is a fact about work that already happened, so a
        // closed row's edge set is frozen instead of being rewired after the fact.
        if (task.status === "completed" || task.status === "failed") return { taskId, refused: `task ${taskId} is "${task.status}" and its edges are frozen` }
        /** The blocker list with the new references appended; an existing edge is never removed. */
        const merged = [...task.blockedBy]
        /** The entries this call actually APPENDED, in caller order. */
        const added: string[] = []
        /**
         * Whether `fromId`'s own blocker chain REACHES `targetId` (CodeRabbit #11).
         *
         * The board is append-only, so a cycle it stores is permanent: the row would stay `pending`
         * forever (`readyTasks` never releases it) with no verb able to remove the edge. The walk is
         * over the FRESH record, whose edges are already cycle-free, so it terminates.
         * @param fromId - the task id whose ancestors are walked.
         * @param targetId - the id that must not appear among them.
         * @returns true when the chain from `fromId` reaches `targetId`.
         */
        const chainReaches = (fromId: string, targetId: string): boolean => {
          /** The ids already visited, so a malformed stored cycle cannot hang the walk. */
          const seen = new Set<string>()
          /** The ids still to expand. */
          const queue: string[] = [fromId]
          while (queue.length > 0) {
            /** The next id to expand. */
            const id = queue.pop() as string
            if (id === targetId) return true
            if (seen.has(id)) continue
            seen.add(id)
            /** The stored row for that id, when the board holds one. */
            const row = fresh.tasks.find((candidate) => candidate.id === id)
            if (row === undefined) continue
            for (const parent of resolveBlockers(fresh, row.blockedBy).blockedBy) queue.push(parent)
          }
          return false
        }
        for (const reference of references) {
          /** What this one reference resolves to on the board as it stands. */
          const wired = resolveBlockers(fresh, [reference]).blockedBy[0]
          // A SELF-EDGE is refused before any write: the row could never become ready, and this verb
          // cannot remove the edge afterwards. The verb's OWN refusal idiom (`refused`, nothing
          // written) is used, so the renderer paints it like every other refusal.
          if (wired === taskId) return { taskId, refused: `task ${taskId} cannot be its own blocker — a self-edge would leave it pending forever, and depend can never remove an edge` }
          // A CYCLE is refused for the same reason: a blocker that already depends (directly or
          // transitively) on this row would make both rows permanently unready.
          if (chainReaches(wired, taskId)) return { taskId, refused: `${wired} already depends on ${taskId}, so blocking ${taskId} on it would create a cycle — depend appends edges and can never remove one` }
          if (merged.includes(wired)) continue
          merged.push(wired)
          added.push(wired)
        }
        /** What the merged list resolves to: the stored entries, and the ones nothing answered. */
        const outcome = resolveBlockers(fresh, merged)
        // IDEMPOTENT: re-adding an edge is a NO-OP, reported as such — a second call must not move the
        // row's revision or rewrite the record, or two callers wiring the same edge would race.
        if (added.length === 0) return { taskId, task, idempotent: true, added, unresolved: outcome.unresolved }
        /** The record carrying the appended edges; the store recomputes `unresolvedBlockers` beside them. */
        const next = updateTeamTask(fresh, taskId, { blockedBy: merged }, now())
        writeTeam(workspace, withDerivedPhase(next))
        /** The updated row, echoed with both its `blockedBy` and its `unresolvedBlockers`. */
        const view = next.tasks.find((candidate) => candidate.id === taskId) ?? task
        return { taskId, task: view, idempotent: false, added, unresolved: outcome.unresolved }
      })

      if (action === "contract") {
        if (args?.task_id === undefined) return { contracts: listContracts(workspace) }
        /** The frozen contract for the requested task, or undefined when it was never claimed here. */
        const contract = readContract(workspace, String(args.task_id))
        if (contract === undefined) throw new Error(`no contract for task "${String(args.task_id)}" — it has never been claimed through this tool`)
        return { contract }
      }

      if (action === "claim") return withProjectTaskWrite(workspace, () => {
        /** Only the current project's resolved board can grant an ordinary claim. */
        const resolved = resolveForWrite(workspace, sessionId, lineage, delegated, sessionTitleOf(exec))
        if (resolved.record === undefined) throw new Error(resolved.refusal ?? "no team record in this workspace — approve a plan first")
        /** Re-read the exact resolved board before comparing identity, readiness and revision. */
        const record = readTeam(workspace, resolved.record.teamId)
        if (record === undefined || record.phase === "ended") throw new Error("the resolved team is no longer active")
        /** The requested task, whose board row owns the attempt counter. */
        const task = record.tasks.find((candidate) => candidate.id === String(args?.task_id ?? ""))
        if (task === undefined) throw new Error(`no task "${String(args?.task_id ?? "")}" in team ${record.teamId}`)
        /** A supplied spelling selects a seat for the captain or confirms the member's own seat. */
        const claimant = String(args?.claimant ?? sessionId).trim()
        /** Keep the caller identity and requested seat separate. */
        const identity = callerIdentity(record, sessionId, sessionTitleOf(exec), lineage)
        /** A roster alias can address the member, but only an authenticated member can act as it. */
        const actor = [sessionId, ...identity.ancestry, ...(identity.ownMember === undefined ? [] : [identity.ownMember.name, identity.ownMember.id])]
        /** A legitimate captain can explicitly claim for a roster seat, subject to the declared assignment. */
        const lead = recordNamesLead(record, [sessionId, ...identity.ancestry])
        if (claimant === "" || (lead ? record.members.length > 0 && claimant !== sessionId && !recordNamesLead(record, [claimant]) &&
            !record.members.some((member) => taskOwnerMatches(record, member.id, [claimant])) :
            identity.ownMember === undefined || !taskOwnerMatches(record, claimant, actor))) {
          throw new Error(`task ${task.id}: the caller cannot claim for "${claimant}"`)
        }
        if (task.owner && !taskOwnerMatches(record, task.owner, args?.claimant === undefined ? actor : [claimant])) {
          throw new Error(`task ${task.id} is assigned to "${task.owner}"; use explicit captain release or reassignment to change the owner`)
        }
        if (typeof args?.expected_revision === "number" && task.revision !== args.expected_revision) {
          throw new Error(`task ${task.id} changed under you (revision ${args.expected_revision} -> ${task.revision}); re-read it and retry`)
        }
        /** Dispatched tasks already have an active owner and a start clock. */
        const active = task.status === "claimed" || task.status === "in_progress"
        if (!active && task.status !== "pending") throw new Error(`task ${task.id} is already terminal ("${task.status}")`)
        if (active && !taskOwnerMatches(record, task.owner, actor)) throw new Error(`task ${task.id}: only its active owner may acknowledge this assignment`)
        if (!resplitTicketAccepted(workspace, record.teamId, task)) throw new Error(`task ${task.id} is waiting for its Cellwork requirements revision to be accepted`)
        assertClaimReady(record.tasks, task)
        /** On repeat, the board's own attempt and start clock identify the already-frozen contract. */
        const previous = active ? readContract(workspace, task.id) : undefined
        if (previous !== undefined && previous.attempt === task.attempt && previous.claimedAt === task.startedAt &&
            (previous.teamId === undefined || previous.teamId === record.teamId) && taskOwnerMatches(record, task.owner, [previous.claimedBy])) {
          return { contract: previous, task }
        }
        /** A legacy in-flight row may need a first contract, without becoming a different attempt. */
        const claimAt = active && task.startedAt !== undefined ? new Date(task.startedAt) : now()
        /** Use dispatch's CAS for a new assignment. Acknowledging a dispatched assignment preserves its owner. */
        const decision = active
          ? { applied: true as const, record: task.status === "in_progress" && task.attempt !== undefined && task.startedAt !== undefined
              ? record : updateTeamTask(record, task.id, { status: "in_progress", attempt: task.attempt ?? 1 }, claimAt) }
          : casClaimTask(record, task.id, claimant, task.revision, claimAt)
        if (!decision.applied) throw new Error(decision.reason)
        /** The task as the authoritative attempt now holds it. */
        const claimed = decision.record.tasks.find((candidate) => candidate.id === task.id) ?? task
        /** Freeze this board's attempt before publishing a new row. */
        const contract = claimContract(workspace, { ...task, teamId: record.teamId, attempt: claimed.attempt ?? 1 }, claimed.owner ?? claimant, claimAt)
        /** A settled member becomes running again when it takes its own assignment. */
        const claimedMember = record.members.find((member) => taskOwnerMatches(record, claimed.owner, [member.id]))
        /** The claim and any consequent member status change share one board write. */
        const next = claimedMember?.status === "inactive" ? updateTeamMember(decision.record, claimedMember.id, { status: "running" }) : decision.record
        if (next !== record) writeTeam(workspace, withDerivedPhase(next))
        return { contract, task: claimed }
      })

      if (action === "complete" || action === "fail") return withProjectTaskWrite(workspace, () => {
        // THE MISSING TERMINAL VERB (captain amendment, 2026-10-07). The mpd-native plane could open a
        // plan, add members and create tasks, and then NOTHING could close a row: the official
        // `team_task_*` verbs are disabled in a dsh-tui boot (the host refuses the root-bound effect
        // their activation needs), so this board is the only board — and a board whose rows never reach
        // a terminal state can never satisfy a dependency, so `agent_teams_dispatch` could not pair a
        // blocked task and the whole DAG was frozen. MEASURED on this wave's own board.
        // THE SPECIFIC SENTENCE WHERE THERE IS ONE: an ambiguous roster gets the refusal that names the
        // teams instead of the standing "approve a plan first", which would be a lie about the cause.
        /** The team this call works on, or the sentence saying why none resolved. */
        const resolved = resolveForWrite(workspace, sessionId, lineage, delegated, sessionTitleOf(exec))
        if (resolved.record === undefined) throw new Error(resolved.refusal ?? "no team record in this workspace — approve a plan first")
        /** The team this call works on. */
        const record = resolved.record
        /** The task to close. */
        const taskId = String(args?.task_id ?? "")
        if (taskId === "") throw new Error(`agent_teams_task ${action}: task_id is required`)
        /** Resolve actors against the exact board that the terminal compare-and-set will inspect. */
        const fresh = readTeam(workspace, record.teamId)
        if (fresh === undefined || fresh.phase === "ended") return { refused: "the resolved team is no longer active", taskId }
        /** A real member is addressed by the board's aliases, never by an arbitrary session title. */
        const identity = callerIdentity(fresh, sessionId, sessionTitleOf(exec), lineage)
        /** Both old name-based rows and new session-based rows keep their owner. */
        const caller = [sessionId, ...identity.ancestry, ...(identity.ownMember === undefined ? [] : [identity.ownMember.name, identity.ownMember.id])]
        /** Keep official captain fallback for legacy compositions without overriding a known member seat. */
        const membership = officialTeamMembership(dsh, exec)
        /** The closure decision, or the refusal and its reason. */
        const outcome = casCloseTask(fresh, {
          taskId,
          status: action === "complete" ? "completed" : "failed",
          caller,
          lead: identity.ownMember === undefined && membership?.role === "lead",
          ...(typeof args?.expected_revision === "number" ? { expectedRevision: args.expected_revision } : {}),
          ...(args?.note === undefined ? {} : { note: String(args.note) }),
          now: now(),
        })
        if (!outcome.applied) return { refused: outcome.reason, taskId }
        // R2: SETTLE THE CLOSED TASK'S OWNER DETERMINISTICALLY, in the SAME write as the closure. The
        // owner may be recorded by NAME (a planned owner) while `settleMember` is keyed by the one
        // durable handle (`executorRef`), so the roster row is resolved first. A member that still owns
        // another open task is left `running` by the store's own gate — this call cannot over-settle.
        /** The record after the closure, settled for the member that owned the closed task. */
        let next = outcome.record
        /** The closed task's recorded owner, in whichever spelling the board stamped. */
        const ownerSpelling = outcome.task.owner
        if (ownerSpelling !== undefined && ownerSpelling !== "") {
          /** The roster row that owner names, if any. */
          const owner = memberNamedBy(outcome.record, [ownerSpelling])
          /** The session handle settlement is keyed by; absent while nothing was ever spawned. */
          const ownerHandle = owner?.executorRef
          if (ownerHandle !== undefined && ownerHandle !== "") next = settleMember(outcome.record, ownerHandle, now())
        }
        writeTeam(workspace, withDerivedPhase(next))
        // The board commit authorizes dispatch even if the optional ledger cleanup throws.
        dependentDispatch.enqueue(workspace, next, new Set(outcome.dependents.map((dependent) => dependent.id)))
        // A FAILED ROW IS RELEASED FROM THE DISPATCH LEDGER, so the repair can be dispatched again on the
        // next pass: the pairing is what makes a member look busy, and a closed row must not hold one.
        // TEAM-SCOPED: only this team's row is freed, never a same-named task of another team.
        /** Whether this closure also freed a dispatch pairing. */
        let releasedFromDispatch = false
        if (outcome.status === "failed") {
          /** The ledger after freeing this row's pairing, and whether one was there to free. */
          const freed = release(readLedger(workspace), record.teamId, taskId)
          if (freed.released) { writeLedger(workspace, freed.ledger); releasedFromDispatch = true }
        }
        rowLogLine("mpd-team-core", `[mpd-team-core] task ${taskId} ${outcome.status} by ${outcome.closedBy}`)
        return {
          taskId,
          status: outcome.status,
          closedBy: outcome.closedBy,
          attempt: outcome.attempt,
          revision: outcome.task.revision,
          note: outcome.task.note ?? null,
          dependents: outcome.dependents,
          releasedFromDispatch,
        }
      })

      throw new Error(`agent_teams_task: unknown action "${action}" (claim | contract | release | complete | fail | depend | context | handoff | progress)`)
    },
  }))

  toolRegistrations += 1
  disposers.push(dsh.registerTool({
    name: "agent_teams_dispatch",
    description:
      "Pair READY tasks with their DECLARED OWNER (no substitute) and record it; a busy/absent/fenced owner is reported, row left pending. `mode:\"roster\"` restores the positional fallback. `reassign` hands rows to another member: claimed, journaled, delivered. `release` frees a pairing, reopens the row. Lead-only: `reassign`, `mode:\"roster\".",
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["run", "release"], description: "What to do." },
        task_id: { type: "string", description: "release: the task." },
        dry_run: { type: "boolean", description: "run: report, send nothing." },
        limit: { type: "number", description: "run: cap pairs (0/omitted = no cap)." },
        mode: { type: "string", enum: ["owner-only", "roster"], description: "run: default owner-only." },
        reassign: { type: "array", items: { type: "object" }, description: "run: [{task_id, owner}] first." },
      },
      required: ["action"],
      additionalProperties: false,
    },
    output: {
      presentationMeta: toolCard(agentTeamsDispatchCard),
      // `refused` and `holdRead` are declared because BOTH really appear: a pass with no team record
      // is refused, and a watchdog hold that could not be read is REPORTED rather than guessed at.
      // `reaped` is the C7-3 consistency pass's own report: the team ids it marked terminal on disk.
      // `forgotten` carries what the prune dropped: this team's dead rows, LEGACY bare-key rows, and
      // the rows of any team the reap just marked terminal.
      schema: { type: "object", properties: { pairs: { type: "array", items: { type: "object" } }, reassigned: { type: "array", items: { type: "object" } }, skipped: { type: "array", items: { type: "object" } }, halted: { type: "string" }, refused: { type: "string" }, holdRead: { type: "string" }, forgotten: { type: "array", items: { type: "string" } }, reaped: { type: "array", items: { type: "string" } }, released: { type: "boolean" }, taskId: { type: "string" }, status: { type: "string" }, revision: { type: "number" } } },
      render: (_args: any, value: any) =>
        text(
          // `refused` is checked FIRST: a release whose task half refused still carries `released`, and
          // reporting the ledger half alone would present a half-done release as a whole one.
          value?.refused !== undefined ? `refused: ${value.refused}`
            : value?.released !== undefined ? (value.released ? "released" : "that task was not dispatched")
            : value?.halted !== undefined ? `halted: ${value.halted}`
            // THE HAND-OVERS ARE ITS OWN SECTION: a reassignment that claimed a row but failed to deliver
            // it is NOT a success, and dropping the sentence would make the two indistinguishable.
            : [
              ...(Array.isArray(value?.reassigned) ? value.reassigned.map((row: any) => `reassigned ${row.taskId} -> ${row.owner}${row.delivered === true ? "" : " (NOT delivered: " + String(row.reason ?? "unknown") + ")"}`) : []),
              ...((value?.pairs?.length ?? 0) === 0 ? ["nothing to dispatch" + ((value?.skipped?.length ?? 0) === 0 ? "" : " (" + value.skipped.map((row: any) => row.subject + ": " + row.reason).join("; ") + ")")] : value.pairs.map((pair: any) => `${pair.subject} -> ${pair.memberName}` + (typeof pair.note === "string" && pair.note !== "" ? ` [${pair.note}]` : ""))),
            ].join("\n"),
        ),
    },
    execute: async (args: any, exec: DshToolExec) => {
      /** The call's workspace, session and recorded ancestors; the dispatch ledger lives here. */
      const { workspace, sessionId, lineage } = where(exec)
      /** The requested action, stringified so a non-string argument can only miss, never throw. */
      const action = String(args?.action ?? "")

      /** Whether this caller is a recorded delegation child (the C7-4 F5 heal guard). */
      const delegated = sessionIsDelegatedChild(exec)

      if (action === "release") {
        // RESOLVE THE TEAM BEFORE TOUCHING THE LEDGER (R3). The ledger is team-scoped, so a bare task id
        // cannot name a row; and a session on several rosters must be REFUSED rather than guessed at,
        // because freeing the wrong team's pairing would let that team dispatch the task twice.
        /** The team this release works on, or the sentence saying why none resolved. */
        const resolved = resolveForWrite(workspace, sessionId, lineage, delegated, sessionTitleOf(exec))
        if (resolved.record === undefined) throw new Error(resolved.refusal ?? "no team record in this workspace — approve a plan first")
        /** The task this release names. */
        const taskId = String(args?.task_id ?? "")
        if (taskId === "") throw new Error("agent_teams_dispatch release: task_id is required")
        // NO CAS REVISION ON THIS SURFACE: `expected_revision` lives on `agent_teams_task release`, where
        // the caller has just read the row. This one is the captain's "free that pairing", and it must
        // always be able to repair a stale row.
        // WHO MAY RELEASE is the SAME rule as the task surface (PR #60 review F1, CWE-862), built from
        // the same identity spellings the close branch uses — a member's own roster row, the session
        // title, the official membership name and the narrowed ancestry. A member resolves its team
        // through the roster arm, so without this gate every teammate could unbook a stranger's pairing.
        /** The caller's team identity from the OFFICIAL plane, when that service is mounted at all. */
        const membership = officialTeamMembership(dsh, exec)
        /** The session header title the harness gives this caller (the persona prompt prefix). */
        const title = sessionTitleOf(exec)
        /** The caller's team identity: its member row, and the ancestry it may present. */
        const identity = callerIdentity(resolved.record, sessionId, title, lineage)
        /** The caller's own spellings; no name the caller TYPES is accepted here either. */
        const caller = [sessionId, title, String(membership?.name ?? ""), ...(identity.ownMember === undefined ? [] : [identity.ownMember.name]), ...identity.ancestry].filter((value) => value !== "")
        return releaseDispatchedTask(workspace, resolved.record, taskId, undefined, caller, membership?.role === "lead")
      }

      // THE PASS ITSELF MOVED TO `team-actions.ts`: the consistency reap, the two holds, the board
      // projection, the pure pairing decision, the delivery window, the compare-and-set and the ledger
      // merge all run there, and this tool is one of the surfaces that drives it. `limit` and
      // `dry_run` are forwarded with the SAME presence rules the inline code used (`0`/omitted = no
      // cap), so a tool caller's pairing decision is byte-for-byte the one it made before.
      /** The pass's outcome, or the sentence it refused with. */
      // THE HAND-OVERS AND THE MODE ARE READ BY THE ACTION, not here (wave W2 gap 1): one validator now
      // serves the tool AND every service caller, so both surfaces refuse a malformed request with the
      // SAME sentence. The raw values go down and the refusal comes back on the outcome, which this branch
      // rethrows unchanged.
      /** Whether this call asks for an OWNERSHIP decision rather than a plain pass. */
      const requestedMode: unknown = args?.mode
      /** The raw `reassign` argument, forwarded untouched so the one validator sees exactly what arrived. */
      const requestedReassign: unknown = args?.reassign
      /** The readable hand-overs, used ONLY by the Lead gate below to know whether one was asked for. */
      const requestedPairs = Array.isArray(requestedReassign) ? requestedReassign.length : (requestedReassign === undefined ? 0 : 1)
      // ── WHO MAY RE-OWN WORK OR FORCE THE ROSTER RULE (PR #60 F1, CWE-862; R-W1A medium 2) ──
      // A plain `run` stays open to any member: it only asks the ENGINE for a pass, and the engine decides.
      // `reassign` is different — it re-owns a row for a member the caller names — and `mode:"roster"`
      // re-enables substitution, which the owner-only default exists to remove. Both are OWNERSHIP
      // decisions, the same class as `fence` (Lead-only in this wave) and `release` (Lead-only since
      // PR #60 F1), so they are Lead-only ON THIS SURFACE.
      //
      // THE SERVICE PATH IS DELIBERATELY NOT GATED HERE: `mpdTeamActions.dispatch` is the row-to-row plane
      // (a route or a panel resolves a live session and calls it), it documents that delegation as part of
      // its contract, and the caller rules of a TOOL boundary are not re-implemented one layer down. The
      // tool description states the same rule, so a model reads it before it calls.
      /** Whether this call asks for an OWNERSHIP decision rather than a plain pass. */
      const ownershipAsked = requestedPairs > 0 || requestedMode === "roster"
      if (ownershipAsked) {
        /** The team this caller acts on, or the sentence saying why none resolved. */
        const resolved = resolveForWrite(workspace, sessionId, lineage, delegated, sessionTitleOf(exec))
        if (resolved.record === undefined) throw new Error(resolved.refusal ?? "no team record in this workspace — approve a plan first")
        // THE SAME SPELLINGS THE RELEASE BRANCH ACCEPTS, built the same way: the session id, the session
        // TITLE, the official membership name, the caller's OWN roster row and the NARROWED ancestry — a
        // member that merely carries the Lead as its parent may not borrow the Lead's identity here either.
        /** The caller's team identity from the OFFICIAL plane, when that service is mounted at all. */
        const membership = officialTeamMembership(dsh, exec)
        /** The session header title the harness gives this caller. */
        const title = sessionTitleOf(exec)
        /** The caller's team identity: its member row, and the ancestry it may present. */
        const identity = callerIdentity(resolved.record, sessionId, title, lineage)
        /** The caller's own spellings. */
        const caller = [sessionId, title, String(membership?.name ?? ""), ...(identity.ownMember === undefined ? [] : [identity.ownMember.name]), ...identity.ancestry].filter((value) => value !== "")
        if (!recordNamesLead(resolved.record, caller) && membership?.role !== "lead") {
          throw new Error(`only the Lead of team ${resolved.record.teamId} may reassign a row or force mode:"roster" — a plain pass (agent_teams_dispatch {action:"run"}) is open to any member`)
        }
      }
      /** The pass's outcome, or the sentence it refused with. */
      const outcome = await runDispatch(teamActionsDeps, {
        workspace, sessionId, lineage,
        ...(exec.agent === undefined ? {} : { agent: exec.agent }),
        ...(exec.signal === undefined ? {} : { signal: exec.signal }),
      }, {
        ...(typeof args?.limit === "number" ? { limit: args.limit } : {}),
        dryRun: args?.dry_run === true,
        ...(requestedMode === undefined ? {} : { mode: requestedMode }),
        ...(requestedReassign === undefined ? {} : { reassign: requestedReassign }),
      })
      if (!outcome.ok) throw new Error(outcome.error)
      /** The reply the tool has always answered: the payload without its envelope flag. */
      const { ok: _envelope, ...reply } = outcome
      return reply
    },
  }))

  // ── the mailbox: OURS, with a read state the harness cannot provide ─────────
  //
  // The official mailbox keeps `messages` and `delivered` and nothing else — "read" is not observable
  // anywhere in it, so a captain's real question ("did they SEE it?") has no answer there. This
  // sidecar owns the whole `sent → delivered → read` lifecycle; delivery still rides the official
  // transport so a member really receives the message. `mailbox-store.ts` holds the rules.
  toolRegistrations += 1
  disposers.push(dsh.registerTool({
    name: "agent_teams_mail",
    description:
      "The team mailbox. `send` records a message; a body over 4000 chars is cut at WRITE (`truncated`, `originalLength`, original not kept); a recipient past `mail.maxUndelivered` undelivered rows (default 8) is REFUSED — cellwork_send sends through this store, so the bound is SHARED. `unread` lists unacknowledged mail PAGED (`limit` 20, `offset`/`more`/`nextOffset`); rows past the page stay UNREAD. `read` acks ids; `summary` counts totals. `question`/`answer` set the kind. `permit` (captain) grants a wait TTL; `wait` needs it.",
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["send", "unread", "read", "summary", "permit", "wait"], description: "What to do." },
        to: { type: "string", description: "send: id/name, captain/lead, or *." },
        subject: { type: "string", description: "send: subject." },
        body: { type: "string", description: "send: body." },
        question: { type: "object", description: "send: {questionId, question, options:[{label}]}." },
        answer: { type: "object", description: "send: {questionId, answerTo, selected:[labels]}." },
        replyTo: { type: "string", description: "send: the message id it replies to." },
        member: { type: "string", description: "unread: whose inbox." },
        limit: { type: "integer", description: "Page size." },
        offset: { type: "integer", description: "Start row." },
        ids: { type: "array", items: { type: "string" }, description: "read: ids to acknowledge." },
        holder: { type: "string", description: "permit: member the grant is for." },
        scope: { type: "string", enum: ["answer", "message"], description: "permit: wait scope, default `answer`." },
        ttlMs: { type: "number", description: "permit: lifetime ms (max 600000)." },
        questionId: { type: "string", description: "permit: narrow to this question id." },
        permitId: { type: "string", description: "wait: the captain's permit id." },
        messageId: { type: "string", description: "wait: the awaited message id." },
        timeoutMs: { type: "number", description: "wait: block ms (max 60000)." },
      },
      required: ["action"],
      additionalProperties: false,
    },
    output: {
      schema: { type: "object", properties: { message: { type: "object" }, messages: { type: "array", items: { type: "object" } }, summary: { type: "array", items: { type: "object" } }, scope: { type: "string" }, legacyUnstamped: { type: "number" }, moved: { type: "array", items: { type: "string" } }, refused: { type: "string" }, broadcast: { type: "boolean" }, ok: { type: "boolean" }, reason: { type: "string" }, permit: { type: "object" }, permitScope: { type: "string" }, answers: { type: "array", items: { type: "object" } }, polls: { type: "number" }, waitedMs: { type: "number" } } },
      render: (_args: any, value: any) =>
        text(
          value?.refused !== undefined ? `refused: ${value.refused}`
            // A PERMIT answers with the grant itself, so the captain reads the id it must relay and the
            // instant the grant lapses — the two facts the member's `wait` will be checked against.
            : value?.permit !== undefined ? `permit ${value.permit.permitId} → ${value.permit.holderName} · scope ${value.permit.scope} · expires ${value.permit.expiresAt}`
            // A WAIT reports its own outcome before the unread list, whose payload is also `messages`.
            : value?.ok === false ? `wait ${value.reason} after ${value.waitedMs} ms (${value.polls} poll(s))`
            : value?.ok === true ? `wait returned ${(value.answers ?? value.messages ?? []).length} row(s) after ${value.waitedMs} ms`
            : value?.message !== undefined ? `sent ${value.message.id} to ${value.message.toName}` + (value.message.truncated === true ? ` (body truncated at 4000 chars of ${value.message.originalLength} — the pre-cut text is not kept)` : "")
            // A BROADCAST answers with one row per recipient, so it is checked before the unread list,
            // whose payload is also `messages` — otherwise a fan-out would render as several subjects.
            : value?.broadcast === true ? `sent ${value.messages?.length ?? 0} message(s), one row per recipient`
            : value?.moved !== undefined ? `acknowledged ${value.moved.length} message(s)`
            // C7-4 F3: the scope is printed, so a workspace-global fold is never mistaken for this team's.
            // F-C adds the counted legacy note: an unstamped row is left out of a team-scoped answer, and
            // the caller reads HOW MANY rather than a silently smaller total.
            : value?.summary !== undefined ? (value.summary.length === 0 ? `no mail (${value.scope ?? "workspace"} scope)` : value.summary.map((row: any) => `${row.memberName}: ${row.unread} unread / ${row.total} total`).join("\n") + ` (${value.scope ?? "workspace"} scope)`) + (typeof value?.legacyUnstamped === "number" ? ` · ${value.legacyUnstamped} unstamped row(s) excluded (sent before team stamping)` : "")
            : (value?.messages?.length ?? 0) === 0 ? "nothing unread"
            : value.messages.map((mail: any) => `${mail.id} from ${mail.fromName}: ${mail.subject}`).join("\n") + (typeof value?.more === "number" && value.more > 0 ? `\n(showing ${value.messages.length} of ${value.unreadTotal}; more: ${value.more} — next page offset=${value.nextOffset})` : ""),
        ),
    },
    execute: async (args: any, exec: DshToolExec) => {
      /** The call's workspace, session and recorded ancestors; the mailbox log lives here. */
      const { workspace, sessionId, lineage } = where(exec)
      /** The caller's id, used when the payload carries no session of its own. */
      const caller = sessionId
      /** The raw calling agent, read for the display name the official payload carries. */
      const self = exec.agent as any
      // THE RECORD IS THE ROSTER (W2): a mailbox call must answer with no official plane mounted,
      // and the handle a message is delivered to is the one the EXECUTOR recorded at spawn time.
      /** This session's team, when one was approved here (C7-4 F5: its recorded ancestors count too). */
      const mailTeam = recordFor(workspace, caller, lineage)
      /** The roster in the shape this tool addresses members by: id OR name, plus the handle. */
      const roster = (mailTeam?.members ?? []).map((member) => ({ id: member.id, name: member.name, status: member.status, handle: member.executorRef ?? "" }))
      /** Resolve a member by name OR by id, because a captain addresses people by name. */
      const resolve = (name: string): { id: string; name: string; status: string; handle: string } | undefined => roster.find((member) => member.id === name || member.name === name)
      /** The caller's own session id, which the record keeps as that member's `executorRef`. */
      const callerId = String(self?.session?.id ?? caller)
      /** The caller's own display name, recorded where a row or an acknowledgement names an author. */
      const callerName = String(self?.session?.header?.title ?? caller)
      /** This caller's own roster row, resolved ONCE so `send`, `read` and `unread` agree about who calls. */
      const ownMember = mailTeam === undefined ? undefined : callerIdentity(mailTeam, callerId, sessionTitleOf(exec), lineage).ownMember
      /** The id this team addresses as `captain`, when its record names a lead (contract §5). */
      const leadId = String(mailTeam?.leadSessionId ?? "")
      // THE CAPTAIN PREDICATE (contract §7): the durable Lead id, or a session the churn record kept
      // after a fork/resume. A DELEGATION CHILD presents no lineage (`where` empties it), so a teammate
      // can never borrow the captain arm through its parent link.
      /** Whether this caller is the record's CAPTAIN, which is what lets it issue a permit. */
      const callerIsLead = mailTeam !== undefined && leadId !== "" && (
        mailTeam.leadSessionId === callerId
        || (mailTeam.leadHistory ?? []).includes(callerId)
        || lineage.some((id) => id === mailTeam.leadSessionId || (mailTeam.leadHistory ?? []).includes(id))
      )
      /**
       * The DURABLE address this caller acts under, used by EVERY mailbox operation.
       *
       * WHY NOT THE RAW SESSION ID (CodeRabbit CR3): a forked or resumed session presents the Lead through
       * `leadHistory` or its lineage, so `callerIsLead` is true while its own session id differs from the
       * record's `leadSessionId`. Using the raw id for `selfId`/`fromId`/`issuerId`/the ack then breaks
       * four things at once: rows addressed to the lead stop arriving at the lead's own acknowledgement,
       * a `*` broadcast includes the captain's own row, an answer to that captain is refused because the
       * asker id differs from the addressed lead id, and a permit the captain issued looks FOREIGN to the
       * `wait` that follows it. ONE address fixes all four: the roster id when the team names this caller,
       * the record's LEAD id when it is the captain, else its session id.
       */
      const callerAddress = ownMember?.id ?? (callerIsLead ? leadId : callerId)
      /**
       * How a permit refusal names this caller's captain, or says why no captain can be named (AC-4).
       *
       * A refusal that only says "denied" leaves the caller with no next step, so every permit/wait
       * refusal carries this sentence: the captain's recorded id for a member, and the honest fact for a
       * caller the roster does not place on a team (or for the captain itself, who grants, not waits).
       */
      const captainSpelling = (): string => {
        if (mailTeam === undefined) return "this caller resolves no team record, so no captain can have issued a permit"
        if (leadId === "") return "this team records no captain, so no permit can be valid"
        if (callerIsLead) return `this caller IS this team's captain ("${leadId}"), who grants permits to members`
        return `this caller's captain is "${leadId}"`
      }

      if (args?.action === "send") {
        // THE ADDRESS RULES (contract §5): a member id or name, `captain`/`lead`, or `*`. ONE resolver,
        // so the row count and the refusal can never disagree about who a broadcast reached.
        const resolved = resolveRecipients({
          members: roster.map((member) => ({ id: member.id, name: member.name })),
          ...(leadId === "" ? {} : { lead: { id: leadId, name: "captain" } }),
          // THE SENDER'S OWN ROSTER ID, not its session id (R2's F1): the roster is addressed by `M1`
          // while a member's session is a different string, so handing the resolver the session id let
          // the member's own roster row survive a `*` broadcast — and let it message itself.
          selfId: callerAddress,
        }, String(args?.to ?? ""))
        if (!resolved.ok) return { refused: resolved.detail }
        // A broadcast to nobody is NOT a send: report that instead of "sent 0 message(s)", which would
        // read as a delivered round.
        if (resolved.targets.length === 0) return { refused: "there is nobody to address — this team has no other members and records no lead" }
        /** The store's verdict: one row per recipient, or the refusal and why nothing was written. */
        const result = sendMailMany(workspace, {
          // `fromId` stays the caller's SESSION id, which is what the protocol's `MailMessage` documents;
          // the DURABLE address rides `fromMemberId` below, so BOTH spellings are recorded and no reader
          // of the row loses the session (the store's sender set unions the two).
          fromId: callerId,
          fromName: callerName,
          // `toId`/`toName` describe the FIRST recipient; the fan-out itself is driven by `targets`.
          toId: resolved.targets[0].id,
          toName: resolved.targets[0].name,
          subject: String(args?.subject ?? ""),
          body: String(args?.body ?? ""),
          memberIds: roster.map((member) => member.id),
          ...(leadId === "" ? {} : { leadIds: [leadId] }),
          // THE KIND IS INFERRED from the payload, so the two can never disagree: an `answer` object
          // makes an answer row, a `question` object a question row, and neither a plain message. The
          // payloads are narrowed by the protocol validators INSIDE the store, which refuse a
          // malformed one with the rule (and, for a label mismatch, the full valid label list).
          kind: args?.answer !== undefined ? "answer" : args?.question !== undefined ? "question" : "message",
          ...(args?.replyTo === undefined ? {} : { replyTo: String(args.replyTo) }),
          ...(args?.threadId === undefined ? {} : { threadId: String(args.threadId) }),
          ...(args?.question === undefined ? {} : { question: args.question as MailQuestion }),
          ...(args?.answer === undefined ? {} : { answer: args.answer as MailAnswer }),
          // THE SENDER'S ROSTER ID: a row is addressed to `M1` while the answering session names
          // itself by session id, so the ownership rules need both spellings recorded at send time.
          ...(callerAddress === callerId ? {} : { fromMemberId: callerAddress }),
          // THE BOUND (contract C3, D2): resolved per call from the workspace's `mail.maxUndelivered`,
          // so this tool and `cellwork_send` enforce ONE number through the ONE `sendMany` path.
          maxUndelivered: mailBoundOf(teamActionsDeps.service),
          // THE TEAM STAMP (PR #42 review F-C): `toId` is a per-team id every team reuses, so the row's
          // team identity is recorded HERE, at the one moment the sending team is known.
          ...(mailTeam === undefined ? {} : { teamId: mailTeam.teamId }),
        }, resolved.targets, now())
        if (!result.ok) return { refused: result.detail }
        // The captain's conditional wake observes the committed mailbox independently of transport.
        if (leadId !== "" && result.messages.some((message) => message.toId === leadId)) feed.notify(workspace)
        // The transport carries each row; a delivery failure does NOT lose the record — the message
        // stays undelivered in the ledger, which is exactly what `summary` reports.
        /** The ids whose recipient really accepted them, so `delivered` is stamped only where it is true. */
        const delivered: string[] = []
        for (const message of result.messages) {
          /** The roster row this message was addressed to, when it is a board member at all. */
          const member = roster.find((entry) => entry.id === message.toId)
          // EVERY attempt leaves a DURABLE `wake` line with its reason (contract §5, R2's N1): the row
          // itself is written before the attempt, so only a separate record can carry the outcome, and
          // an operator must be able to read "the lead never woke" from the mailbox. The process log
          // line below is kept for a live tail, never as the record.
          if (member === undefined) {
            // The LEAD has no member row: its row is durable, its wake is best-effort and refused here.
            recordWake(workspace, message.id, { sent: false, reason: `${message.toName} is the team lead — recorded, not woken` }, now())
            rowLogLine("mpd-team-core", `[mpd-team-core] the mailbox recorded ${message.id}; the lead is recorded, not woken`)
            continue
          }
          if (member.handle === "") {
            // A member with no handle was never raised, so there is nothing to deliver to and the
            // message stays UNDELIVERED — which is exactly what `summary` reports.
            recordWake(workspace, message.id, { sent: false, reason: `${member.name} has no executor handle — it was never raised` }, now())
            rowLogLine("mpd-team-core", `[mpd-team-core] the mailbox recorded ${message.id}; ${member.name} has no executor handle`)
            continue
          }
          if (mailTeam !== undefined && readTeam(workspace, mailTeam.teamId)?.endedAt !== undefined) {
            recordWake(workspace, message.id, { sent: false, reason: "the owning team ended before wake delivery" }, now())
            continue
          }
          /** Waking a cold recipient keeps its checkout live until the executor accepts or refuses. */
          const closeWindow = beginWorktreeWake(member.handle)
          try {
            await executor().send(exec.agent, member.handle, `[${message.subject}]\n\n${message.body}`, exec.signal)
            recordWake(workspace, message.id, { sent: true }, now())
            delivered.push(message.id)
          } catch (error) {
            // The transport refused it: the same failure the mailbox already reports as undelivered,
            // now WITH the reason on the durable side, exactly as the cellwork captain path does.
            recordWake(workspace, message.id, { sent: false, reason: `the transport refused it: ${String((error as Error)?.message ?? error)}` }, now())
            rowLogLine("mpd-team-core", `[mpd-team-core] the mailbox recorded ${message.id} but the transport refused it: ${String((error as Error)?.message ?? error)}`)
          } finally {
            closeWindow()
          }
        }
        if (delivered.length > 0) markDelivered(workspace, delivered, now())
        // A fan-out reports the rows it wrote; a single send keeps the one-message shape callers know.
        return resolved.broadcast ? { messages: result.messages, broadcast: true } : { message: result.messages[0] }
      }

      if (args?.action === "permit") {
        // THE CAPTAIN'S GRANT (contract §7): only this team's Lead may mint a permit, and only for a
        // member of its own team. Everything below is read off the RECORD, so a caller that merely
        // claims captaincy cannot issue one.
        if (!callerIsLead) return { refused: `permit: only this team's captain may issue a wait permit — ${captainSpelling()}` }
        /** The member the grant is for: a roster id or name, the same resolution `send` addresses by. */
        const holder = resolve(String(args?.holder ?? ""))
        if (holder === undefined) {
          return { refused: `permit: "${String(args?.holder ?? "")}" is not a member of this team (members: ${roster.map((member) => member.name).join(", ") || "none"})` }
        }
        /** The store's verdict: the appended grant, or the sentence saying why nothing was written. */
        const issued = issuePermit(workspace, {
          issuerId: callerAddress,
          issuerName: callerName,
          holderId: holder.id,
          holderName: holder.name,
          ...(args?.scope === undefined ? {} : { scope: args.scope }),
          ...(args?.ttlMs === undefined ? {} : { ttlMs: args.ttlMs }),
          ...(args?.questionId === undefined ? {} : { questionId: args.questionId }),
        }, now())
        if (!issued.ok) return { refused: `permit: ${issued.detail}` }
        return { ok: true, permit: issued.permit }
      }

      if (args?.action === "wait") {
        // A BLOCKING WAIT IS A GRANTED EXCEPTION (contract §7/AC-4). Every refusal below names the
        // captain, the permit bounds the wait's own lifetime, and the poll loop is finite — so the
        // default stays non-blocking and a caller with no permit cannot park itself at all.
        /** The permit the caller names, or empty when the argument is missing. */
        const permitId = String(args?.permitId ?? "")
        /** The row the caller waits on, or empty when the argument is missing. */
        const messageId = String(args?.messageId ?? "")
        if (permitId === "") return { refused: `wait: permitId is required — a blocking wait needs a permit from your captain: ${captainSpelling()}` }
        if (messageId === "") return { refused: `wait: messageId is required (the row that will be answered) — the permit comes from your captain: ${captainSpelling()}` }
        // A typo must never silently become the default timeout, so the raw spelling is judged first.
        if (args?.timeoutMs !== undefined && (!Number.isFinite(Number(args.timeoutMs)) || Number(args.timeoutMs) < 0)) {
          return { refused: `wait: timeoutMs must be a non-negative number of milliseconds — got ${JSON.stringify(args.timeoutMs ?? null)}` }
        }
        /** The folded permit log; a torn line costs one grant and never the file (contract §12). */
        const permits = readPermits(workspace)
        /** The grant this call names, or undefined when the log holds none. */
        const permit = permits.permits.find((entry) => entry.permitId === permitId)
        if (permit === undefined) {
          return { refused: `wait: no permit "${permitId}" is recorded — a blocking wait needs a permit from your captain: ${captainSpelling()}; without one every mail call stays non-blocking` }
        }
        /** The permit's verdict: ownership, expiry, the issuer's authority and the effective timeout. */
        const checked = checkPermit(permit, {
          holderId: callerAddress,
          holderName: ownMember?.name ?? callerName,
          sessionId: callerId,
          leadIds: [leadId, ...(mailTeam?.leadHistory ?? [])].filter((id) => id !== ""),
          ...(args?.timeoutMs === undefined ? {} : { requestedTimeoutMs: Number(args.timeoutMs) }),
        }, now())
        if (!checked.ok) return { refused: `wait: ${checked.detail}` }
        // THE TARGET comes from the same TEAM-SCOPED fold the unread branch reads, so an id from a
        // finished wave can never satisfy a wait against this team's mailbox.
        /** The mailbox as this caller's team can claim it, read once for the target lookup. */
        const state = scopeToTeam(readMailbox(workspace), mailTeam?.teamId)
        /** The folded row the caller says it waits on. */
        const target = state.messages.find((message) => message.id === messageId)
        if (target === undefined) return { refused: `wait: no message "${messageId}" is recorded for this team — pass the id the send returned` }
        /** The holder identity the permit was validated against, reused for the target ownership rule. */
        const waitHolder = { holderId: callerAddress, holderName: ownMember?.name ?? callerName, sessionId: callerId }
        /** Whether this target is one the HOLDER sent and the permit's scope covers (scope + ownership). */
        const targetCheck = checkWaitTarget(checked.permit, target, waitHolder)
        if (!targetCheck.ok) return { refused: `wait: ${targetCheck.detail}` }
        // BOUNDED POLLING: one mailbox read per interval for at most the permit-bounded timeout. The
        // loop has a poll ceiling as well as a deadline (see `waitForReply`), so it cannot spin.
        /** The bounded outcome: the assembled rows, a timeout, or an abort. */
        const outcome = await waitForReply({
          permit: checked.permit,
          target,
          timeoutMs: checked.timeoutMs,
          read: () => scopeToTeam(readMailbox(workspace), mailTeam?.teamId),
          now,
          sleep: (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
          ...(exec.signal === undefined ? {} : { signal: exec.signal }),
        })
        if (!outcome.ok) return { ok: false, reason: outcome.reason, permitId, permitScope: checked.permit.scope, polls: outcome.polls, waitedMs: outcome.waitedMs }
        // A SCOPE-`answer` PERMIT answers with the assembled ANSWERS: the label echo the protocol
        // exists for, plus the correlation keys — never a whole mailbox row the caller must re-render.
        /** The assembled answer payloads, correlating each row to the question it answers. */
        const answers = outcome.messages.flatMap((message) => message.answer === undefined ? [] : [{
          id: message.id,
          fromName: message.fromName,
          questionId: message.answer.questionId,
          answerTo: message.answer.answerTo,
          selected: message.answer.selected,
          ...(message.answer.custom === undefined ? {} : { custom: message.answer.custom }),
        }])
        // A SCOPE-`message` PERMIT waits for a REPLY, not necessarily an answer, so it returns the rows.
        if (checked.permit.scope === "message") {
          return { ok: true, permitId, permitScope: checked.permit.scope, messages: outcome.messages, polls: outcome.polls, waitedMs: outcome.waitedMs }
        }
        return { ok: true, permitId, permitScope: checked.permit.scope, answers, polls: outcome.polls, waitedMs: outcome.waitedMs }
      }

      if (args?.action === "read") {
        // OWNERSHIP (contract §5): the acknowledgement is made AS THE CALLER'S OWN MEMBER ROW, and the
        // store refuses a row addressed to anybody else. There is no administrative escape.
        const outcome = acknowledge(workspace, Array.isArray(args?.ids) ? args.ids.map(String) : [], { byId: callerAddress, byName: ownMember?.name ?? callerName }, now())
        return { moved: outcome.moved, ...(outcome.refused.length === 0 ? {} : { refused: outcome.refused.map((entry) => entry.reason).join("; ") }) }
      }

      if (args?.action === "summary") {
        /** The folded ledger, read ONCE so every count below describes the same read. */
        const state = readMailbox(workspace)
        /** The whole fold's per-member summary — what a caller with no resolved team reads. */
        const rows = summarise(state)
        // ── C7-4 F3 + PR #42 review F-C: THE SCOPE IS TEAM IDENTITY, NOT MEMBER IDS ──
        // The fold is WORKSPACE-GLOBAL, so a brand-new team read a stale roster from a wave that ended
        // days earlier (C7-4 F3). The first fix filtered on member ids, names and handles — but every
        // team mints its members from `M1` upward, so a stale row addressed to the OLD `M1` matched the
        // NEW team's `M1` and was still counted under `scope:"team"` (F-C). A row of this team is now
        // the row whose `teamId` stamp IS this team's — the identity, never a reusable id.
        if (mailTeam === undefined) return { summary: rows, scope: "workspace" }
        /** The messages stamped with THIS team's identity — the only rows this team can claim. */
        // ONE filter with the send bound and the `unread` branch (T11's NIT): `scopeToTeam` spells the
        // team rule once, so `summary` can never count a different set than the bound refuses on.
        const mine = scopeToTeam(state, mailTeam.teamId).messages
        // THE LEGACY RULE, stated rather than guessed: a row with NO stamp predates the field, so no team
        // can PROVE it owns it — it is EXCLUDED and COUNTED in the answer. Claiming every unstamped row
        // that merely matches this team's member ids is the defect itself; the `createdAt` fallback
        // cannot close it either, because an OLDER team that is still live mints the same `M1` and its
        // rows would be admitted whenever they were sent after this team's `createdAt`.
        /** Unstamped rows this scoped answer left out, so the exclusion is visible and never silent. */
        const legacyUnstamped = state.messages.length - state.messages.filter((message) => message.teamId !== undefined).length
        return { summary: summarise({ messages: mine }), scope: "team", ...(legacyUnstamped === 0 ? {} : { legacyUnstamped }) }
      }

      /** The folded mailbox, read once so the unread/undelivered/total counts agree. */
      const state = readMailbox(workspace)
      /** The member whose inbox was asked for, when the call named one. */
      const wanted = args?.member === undefined ? undefined : resolve(String(args.member))
      // ── CR repair M: AN EXPLICIT `member` MUST RESOLVE, or the call REFUSES ──
      // Falling back to the caller's own inbox answered a question nobody asked with the wrong mail, so
      // a typo read as "nothing unread" — a wrong answer dressed as an empty one. The refusal names the
      // spelling AND the roster it was resolved against, exactly like the `send` branch, so the caller
      // can see why the name did not land.
      if (args?.member !== undefined && wanted === undefined) {
        return { refused: `"${String(args.member)}" is not a member of this team (members: ${roster.map((member) => member.name).join(", ") || "none"})` }
      }
      // ── D16c: THE CALLER'S OWN MEMBER ID, NOT ITS SESSION ID ──
      // A message is ADDRESSED to the roster member id (`M1`), while a member's session id is the
      // `executorRef` the record kept at spawn — TWO DIFFERENT STRINGS. Keying the self path on the
      // session id therefore matched nothing, and a member reading its own inbox always saw an empty
      // one. ONE resolver, the same `callerIdentity` the board uses (C7-4 F2) — resolved ONCE at the
      // top of this tool, so `send`, `read` and `unread` can never disagree about who is calling.
      /** The inbox owner: the named member, else the caller's OWN member row, else its session id. */
      const memberId = wanted?.id ?? callerAddress
      // ── D16b: THE SAME PER-TEAM FILTER THE SEND BOUND APPLIES ──
      // `memberId` is a per-team id (`M1`, `M2`, …) every team reuses, so an unscoped fold hands a new
      // team's `M1` a finished wave's unread mail — and an `undelivered` count the send bound no longer
      // reasons about. One filter, one identity: this team's rows, or the whole fold when no team
      // resolved (the caller then has no identity to scope by, exactly like `summary`).
      /** The rows this caller's team can claim; the three counts below are all measured against it. */
      const scoped = scopeToTeam(state, mailTeam?.teamId)
      // ── W4-A6b: CAP WHAT IS RENDERED, NEVER WHAT IS STORED ──
      // The full row set stays in the ledger; this answer renders ONE page and says how many rows are
      // behind it. `limit` defaults to 20 and is clamped to 1..100, so one call can never dump an
      // unbounded inbox into a model's context.
      /** Every row this seat has NOT acknowledged, before paging. */
      const unreadRows = unreadMessages(scoped, memberId)
      /** The page this call returns; the store's helper clamps the bounds and reports the receipt. */
      const paged = pageOf(unreadRows, Number(args?.limit ?? 20), Number(args?.offset ?? 0))
      /** The page's rows. */
      const page = paged.page
      return {
        messages: page.map((message) => ({
          id: message.id,
          fromName: message.fromName,
          subject: message.subject,
          body: message.body,
          sentAt: message.sentAt,
          delivered: message.deliveredAt !== undefined,
          // THE ENVELOPE, carried so a reader never has to count options: a `question` arrives with its
          // LABELS and an `answer` with the labels it echoed (contract §5/§6).
          kind: message.kind,
          threadId: message.threadId,
          ...(message.replyTo === undefined ? {} : { replyTo: message.replyTo }),
          ...(message.question === undefined ? {} : { question: message.question }),
          ...(message.answer === undefined ? {} : { answer: message.answer }),
        })),
        undelivered: undeliveredOf(scoped, memberId).length,
        total: inboxOf(scoped, memberId).length,
        memberName: wanted?.name ?? ownMember?.name ?? memberId,
        // The paging receipt: the page bounds, how many rows remain, and the offset that fetches them.
        offset: paged.offset,
        more: paged.more,
        unreadTotal: unreadRows.length,
        nextOffset: paged.nextOffset,
      }
    },
  }))

  toolRegistrations += 1
  disposers.push(dsh.registerTool({
    name: "agent_teams_control",
    description:
      "`halt`/`resume` dispatch, `fence`/`unfence` seats, `end` team. `wake` arms or waits in-turn.",
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["halt", "resume", "fence", "unfence", "end", "wake"] },
        reason: { type: "string", description: "halt/fence/end: why." },
        member: { type: "string", description: "fence/unfence: seat." },
        team_id: { type: "string", description: "end: default yours." },
        wake: { type: "object", description: "{action:arm|wait|status|cancel,id?,task_ids?,mode:all|any,event:mail?,from_member?}" },
      },
      required: ["action"],
      additionalProperties: false,
    },
    output: {
      schema: { type: "object", properties: { hold: { type: "object" }, resumed: { type: "boolean" }, teamId: { type: "string" }, member: { type: "string" }, fenced: { type: "boolean" }, endedAt: { type: "string" }, changed: { type: "boolean" }, reason: { type: "string" }, refused: { type: "string" }, registration: { type: "object" }, registrations: { type: "array", items: { type: "object" } }, next: { type: "string" }, wait: { type: "object" } } },
      render: (_args: any, value: any) =>
        text(value?.registration !== undefined || value?.registrations !== undefined || value?.wait !== undefined ? renderCaptainWake(value)
          : value?.refused !== undefined ? `refused: ${value.refused}`
          : value?.changed !== undefined ? (value.changed ? `team ${value.teamId} ended (${value.reason})` : `team ${value.teamId} was already ended at ${value.endedAt}. This call retries checkout cleanup when available.`)
            : value?.fenced !== undefined ? `${value.member} ${value.fenced ? "fenced" : "unfenced"}${value.fenced && typeof value.reason === "string" && value.reason !== "" ? ` (${value.reason})` : ""}`
              : value?.resumed !== undefined ? (value.resumed ? "resumed" : "was not halted") : value?.hold === undefined ? "not halted" : `halted: ${value.hold.reason}`),
    },
    execute: async (args: any, exec: DshToolExec) => {
      /** The requested action, stringified so a non-string argument can only miss, never throw. */
      const action = String(args?.action ?? "")
      if (action === "wake") {
        if (args?.team_id !== undefined || sessionIsDelegatedChild(exec)) throw new Error("wake is scoped to this captain's own team and session")
        /** Resolve the Team root from the exact live session, without process cwd fallback. */
        const scope = captainWakeScope(exec.agent)
        if (scope === undefined || scope.sessionId !== sessionIdOf(exec)) throw new Error("wake needs the captain's live session and workspace")
        /** Inspection and cancellation stay available even after the original team closes. */
        const team = args?.wake?.action === "arm" || args?.wake?.action === "wait" ? recordFor(scope.workspace, scope.sessionId) : undefined
        return captainWake.execute(exec, scope, args?.wake, team)
      }
      /** The call's workspace, session and recorded ancestry. */
      const { workspace, sessionId, lineage } = where(exec)
      /** The session title the harness stamped (the persona prompt prefix); the identity plane reads it. */
      const title = sessionTitleOf(exec)
      /** The caller this action acts as, built exactly like every other team action's caller. */
      const caller: TeamActionCaller = {
        workspace, checkoutRoot: dsh.workspaceRoot(exec), sessionId, lineage,
        ...(title === "" ? {} : { title }),
        ...(exec.agent === undefined ? {} : { agent: exec.agent }),
        ...(exec.signal === undefined ? {} : { signal: exec.signal }),
      }
      if (action === "end") {
        // THE TERMINAL VERB (N3): the one supported close for a live team. `team_id` names the record
        // explicitly so a repair target works from any session; absent, the caller's own team is read.
        /** The close request and what it stamped, or the sentence it refused with. */
        const outcome = await endTeam(teamActionsDeps, caller, {
          ...(args?.team_id === undefined ? {} : { teamId: String(args.team_id) }),
          ...(args?.reason === undefined ? {} : { reason: String(args.reason) }),
        })
        if (!outcome.ok) throw new Error(outcome.error)
        /** The reply, without the result envelope's own flag. */
        const { ok: _envelope, ...reply } = outcome
        return reply
      }
      if (action === "fence" || action === "unfence") {
        // ONE SEAT, LEAD-ONLY (D4). The body is exec-free, so a panel button, the service and this tool
        // drive the same sequence; the tool simply rethrows a refusal, which is what a tool caller sees.
        /** The seat this call names. */
        const member = String(args?.member ?? "").trim()
        if (member === "") throw new Error(`agent_teams_control ${action}: member is required`)
        /** The fence change, or the sentence it refused with. */
        const outcome = action === "fence"
          ? await fenceMember(teamActionsDeps, caller, { member, ...(args?.reason === undefined ? {} : { reason: String(args.reason) }) })
          : await unfenceMember(teamActionsDeps, caller, { member })
        if (!outcome.ok) throw new Error(outcome.error)
        /** The reply, without the result envelope's own flag. */
        const { ok: _envelope, ...reply } = outcome
        return reply
      }
      if (action === "resume") return { resumed: clearHold(workspace) }
      if (action !== "halt") throw new Error(`agent_teams_control: unknown action "${action}" (halt | resume | fence | unfence | end | wake)`)
      return { hold: placeHold(workspace, String(args?.reason ?? ""), sessionIdOf(exec), now()) }
    },
  }))

  // ── the command ─────────────────────────────────────────────────────────────
  disposers.push(dsh.registerCommand({
    name: "agent-teams",
    description: "Stage a team for the current goal: /agent-teams <what the team is for>",
    input: { hint: "what the team is for" },
    handler: async (invocation: any) => {
      /** The invoking session's project state, staged where the normal Team tool will read it. */
      const { sessionId, workspace } = where({ agent: invocation?.agent } as DshToolExec)
      /** The command's argument, trimmed; empty means the user gets usage instead of a plan. */
      const goal = String(invocation?.rawInput ?? "").trim()
      if (goal === "") {
        // THE NAMES ARE THE REGISTERED ONES. These lines used to send the user to `agent_teams_approve`,
        // `agent_teams_add_member` and `agent_teams_create_task` — three tools the RETIRED vendored
        // plugin registered and this one does not. The real surface is the `action` enum on
        // `agent_teams_plan`, so a user following the old sentence looked up a tool that is not there.
        return { kind: "message", text: "Usage: /agent-teams <what the team is for> — stages a plan; nobody is spawned until you approve it with agent_teams_plan {action: \"approve\"}." }
      }
      /** The staged plan, awaiting approval — which the reply says explicitly. */
      const plan = withProjectStage(workspace, sessionId, (stage) => stagePlan(stage.workspace, sessionId, { name: goal.slice(0, 60), description: goal, approval: "required" }, now()))
      return {
        kind: "message",
        text: `Staged ${describePlan(plan)}.\nAdd members and tasks with agent_teams_plan {action: \"add_member\" | \"create_task\"}, then approve with agent_teams_plan {action: \"approve\"}. Nobody is spawned before that.`,
      }
    },
  }))

  // ── THE TEAM DOOR: mpd is the SINGLE team front door ─────────────────────────
  // ONE `tools.guard` registration (process-wide and monotonic) refuses the five official AUTHORING verbs
  // and teaches the mpd door in the refusal itself — the whole contract and the reason the delegation
  // gate's preset bypass is NOT mirrored live in `./team-door-guard.ts`. It is installed HERE, after the
  // tool/command surface and before the boot line, so the line below can report it without guessing.
  /** The door's outcome: a composition without the `tools.guard` seam warns once instead of failing. */
  const teamDoor = installTeamDoorGuard(dsh, { warn: (line: string): void => { rowLogLine("mpd-team-core", line) } })
  if (teamDoor.dispose !== undefined) disposers.push(teamDoor.dispose)

  // A durable sidecar that survives a reload is the only thing this plugin keeps; report it once
  // so a boot log shows the plane is live without a tool call.
  const root = (() => { try { return dsh.workspaceRoot() } catch { return "" } })()
  if (root !== "") {
    try {
      /** The staging directory whose file count is the boot line's "staged" number. */
      const staging = join(root, ".mpd", "team", "staging")
      /** How many sessions currently have a staged plan in this workspace. */
      const pending = existsSync(staging) ? readdirSync(staging).filter((file) => file.endsWith(".json")).length : 0
      // The count is DERIVED from the registrations this apply() made: a literal here said "10" while
      // the plane had grown to 12, which is exactly the kind of boot line a reader trusts and should
      // not.
      // COUNT WHAT IT SAYS: `disposers` holds the tool registrations AND the command, so calling the
      // total "tools" read 14 for 13 tools. The label is the honest one now.
      // DERIVED, both numbers: `disposers` holds the tool registrations plus the ONE command this
      // apply() registers last. The literal that used to sit here said "13 tools" while the plane had
      // grown to 14 — a boot line a reader trusts must not be hand-maintained.
      // THE EXECUTOR IS NAMED ON A LOG LINE, because which backend raises a member is the ONE fact
      // an operator needs when a team behaves differently than expected — and because a silent fall
      // back to the official plane is exactly the regression the split exists to prevent.
      //
      // TIMING, MEASURED: `subagents` is a HOST-plane service and this row can apply BEFORE it is
      // ACTIVE, so an apply-time read answers "unavailable" in a perfectly healthy composition
      // (`evidence/dsh-qa/preset-conformance/*/boot.log`, the run that produced the deferred branch
      // below). The TOOLS are unaffected — every call re-resolves the executor lazily, which is why
      // that is the design — so only this LINE has to wait for the binding to become true.
      /** Log the executor as it stands right now. Called at apply, and again on a late binding. */
      const reportExecutor = (): void => {
        /** The executor at this instant, contained: the seam is total but a log line must not throw. */
        const view = (() => { try { return executor() } catch (error) { return { kind: "unavailable", reason: String((error as Error)?.message ?? error) } } })()
        rowLogLine("mpd-team-core", `[mpd-team-core] team executor: ${view.kind} (${view.reason})`)
      }
      rowLogLine("mpd-team-core", `[mpd-team-core] team workflow plane: staged=${pending} hold=${readHold(root) === undefined ? "none" : "held"} registrations=${disposers.length} (${toolRegistrations} tools + the /agent-teams command${teamDoor.installed ? " + the team-door guard" : ""})`)
      reportExecutor()
      // ── THE WEB ROUTE: the mpd team, served to the browser ───────────────────
      // Registered through the adapter's `webServerOf()` (never a raw ctx service read), and
      // re-attempted when the web server binds LATER — the same host-plane ordering that made the
      // executor line lie once already, so the second attempt is not speculative.
      /** Register the route against whatever web server this composition has right now. */
      const mountTeamRoute = (): boolean => registerTeamRoutes(dsh.webServerOf() as never, {
        recordFor: (sessionId: string) => recordFor(workspaceForRequest(sessionId), sessionId),
        workspace: (sessionId?: string) => workspaceForRequest(sessionId ?? ""),
        // THE HOST'S FENCE, delegated through the adapter: the same Host/Origin check and browser/API
        // credential check the harness's own `/api` routes use. See `webRequestRejection`.
        authorize: (request: unknown) => dsh.webRequestRejection(request),
        executor: () => {
          /** The executor as of this request, contained so a route never throws into a response. */
          const view = executor()
          return { kind: view.kind, reason: view.reason }
        },
        effect: (fn: () => unknown, label: string) => { try { return ctx?.effect?.(fn, label) } catch { return undefined } },
        warn: (line: string) => rowLogLine("mpd-team-core", `[mpd-team-core] ${line}`),
        // The SAME feed the service publishes, handed to the stream route as its two doors. A route
        // that had its own feed would be a second observer of the same writes and a second watcher on
        // the same directory — the exact duplication the ONE substrate exists to prevent.
        subscribe: (workspace: string, listener: () => void) => feed.subscribe(workspace, listener),
        revision: (workspace: string) => feed.revision(workspace),
        // THE SAME COMPUTATION SITE the service answers: the route asks for the model by TEAM, so the
        // payload and the TUI cannot draw different graphs for one record.
        graph: (workspace: string, teamId?: string) => graphOf(workspace, teamId),
        // THE TWO MUTATING ROUTES DELEGATE TO THE PUBLISHED SERVICE, never to a second copy of the
        // sequence: a button, a panel action and this tool handler therefore run the SAME approval or
        // dispatch pass. `isLive` is what lets the route answer 409 before acting, and it is the
        // service's own liveness rule — the SAME `liveAgentForSession` helper `callerForSession` uses,
        // including the `session.id` fallback — so the route and the service cannot disagree.
        actions: {
          isLive: (sessionId: string): boolean => liveAgentForSession(sessionId) !== undefined,
          approve: (sessionId: string) => teamActions.approve({ sessionId }),
          dispatch: (sessionId: string, input: { limit?: number; dryRun?: boolean }) => teamActions.dispatch({ sessionId, ...input }),
        } satisfies TeamWebActions,
      })
      // Mounted ONCE here and retried on the binding below; the route is idempotent by path on the
      // host's own registry, and a second registration attempt against the SAME server is harmless
      // because the composition only ever has one.
      // THE TWO FAMILIES ARE LOGGED TOGETHER: the read routes above and the two fenced mutations,
      // which mount through the same seam and only when this composition supplies the action surface.
      if (mountTeamRoute()) rowLogLine("mpd-team-core", `[mpd-team-core] team web routes: ${TEAM_ROUTES.join(" ")} ${TEAM_ACTION_ROUTES.join(" ")}`)
      try {
        dsh.onServiceBound(["webServer", "httpServer"], () => { mountTeamRoute() })
      } catch { /* an adapter without the seam keeps the single attempt above */ }

      // Re-report ONCE when the NATIVE backend's service binds, so the line the operator reads is
      // the composition's real answer rather than an ordering artefact. A composition that never
      // binds it keeps the apply-time line, which is the honest thing to print.
      //
      // ONLY `subagents` IS NAMED, and not the official service beside it: naming that service by
      // string outside the adapter is EXACTLY what the D6 gate forbids (`node
      // packages/mpd-dsh-adapter-plugin/test/no-direct-team-access.test.ts` reported this line the
      // first time it was written with both). The gate is right, and nothing is lost — the executor
      // re-resolves its backend on every CALL, so a late-binding official service is picked up
      // where it matters whether or not this line is ever re-printed.
      try {
        dsh.onServiceBound(["subagents"], () => reportExecutor())
      } catch { /* an adapter without the seam keeps the apply-time line */ }
    } catch { /* a read-only workspace must not break the boot */ }
  }

  // ── R2: THE TURN-BOUNDARY SETTLEMENT — the backstop the deterministic call cannot cover ──────
  //
  // `complete`/`fail` settles the CLOSED TASK'S OWNER, which covers a member closing its own row. The
  // other order — the Lead closes a member's stranded row, or the row is repaired out of band — leaves
  // the member `running` with nothing to do, and NOTHING else in the process would ever write
  // `inactive`: `derivePhase` stayed `active`, the compaction pass could never read a team as finished,
  // the TUI drew a member working forever, and the workmate in-use gate never released. This listener
  // settles the member when ITS OWN TURN ENDS — the one instant the harness reports a session between
  // turns for a session that wants nothing.
  //
  // SERIAL-DISPATCH SAFETY (binding): `agent/turn-stopping` is a `serial` dispatch — a listener that
  // RETURNS a value BAILS the rest of the chain, and a returned promise is awaited. This handler
  // therefore returns NOTHING, contains its own failures, and does the work in a detached async block;
  // the record is RE-READ inside that block (never the snapshot a tool call opened) and written only
  // when the settlement actually changed it (identity is the store's "nothing changed" signal).
  if (typeof dsh.onEvent === "function") {
    /** The disposer the event bus handed back, pushed so a row reload cannot leave a stale listener. */
    const offTurnStopping = dsh.onEvent("agent/turn-stopping", (payload: unknown): undefined => {
      try {
        /** The agent whose turn is ending, taken from the payload instead of a registry lookup. */
        const agent = (payload as { agent?: { session?: { id?: unknown; header?: { cwd?: unknown } } } } | undefined)?.agent
        /** The settling session id, which is the `executorRef` a member row records. */
        const sessionId = String(agent?.session?.id ?? "")
        if (sessionId === "") return undefined
        /** The session's own cwd, which outranks the process-wide workspace root on every event path. */
        const cwd = String(agent?.session?.header?.cwd ?? "")
        /** The workspace this settlement belongs to. */
        const workspace = cwd !== "" ? cwd : dsh.workspaceRoot()
        if (workspace === "") return undefined
        void (async () => {
          try {
            if (agent !== undefined && !sessionIsDelegatedChild({ agent })) {
              reconcileTeamWorktrees(teamActionsDeps, { workspace, sessionId, lineage: [], agent })
            }
            for (const team of listTeams(workspace)) {
              if (!team.members.some((member) => member.executorRef === sessionId)) continue
              /** The record as it stands on disk RIGHT NOW, never a snapshot from an earlier read. */
              const fresh = readTeam(workspace, team.teamId)
              if (fresh === undefined) continue
              /** The record after settlement; the SAME object when the member still owns open work. */
              const settled = settleMember(fresh, sessionId, now())
              if (settled === fresh) continue
              writeTeam(workspace, withDerivedPhase(settled))
              rowLogLine("mpd-team-core", `[mpd-team-core] member ${sessionId} settled to inactive in ${team.teamId}`)
            }
          } catch (error) {
            rowLogLine("mpd-team-core", `[mpd-team-core] turn-boundary settlement failed: ${String((error as Error)?.message ?? error)}`)
          }
        })()
      } catch (error) {
        rowLogLine("mpd-team-core", `[mpd-team-core] turn-boundary listener failed: ${String((error as Error)?.message ?? error)}`)
      }
      // A `serial` listener that returns a value BAILS the chain; `undefined` is the only safe answer.
      return undefined
    })
    if (typeof offTurnStopping === "function") disposers.push(offTurnStopping)
  }

  if (typeof ctx?.on === "function") ctx.on("dispose", () => { for (const dispose of disposers) { try { dispose() } catch { /* already gone */ } } })
}

// Re-exported for the unit tests, which drive the state machine without a ctx.
export { addMember, addTask, archivePlan, claimContract, clearHold, listContracts, placeHold, readContract, readHold, readPlan, stagePlan, writePlan, newPlanId }
export * from "./plan-store"
