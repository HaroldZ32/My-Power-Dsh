import { expect, spyOn, test } from "bun:test"
import { apply } from "../docker/probe.ts"

for (const reset of ["ok", "rejected", "still-enabled"] as const) {
  test(`Docker Team tool evidence after reset: ${reset}`, async () => {
    /** The probe must observe the scoped tools only during the temporary selection. */
    let enabled = false
    /** Capture the real Cordis listener installed by the probe. */
    let created: ((payload: { agent: { id: string } }) => void) | undefined
    /** Only the fixture's machine-readable lines count, even when other agents have all tools. */
    const facts: string[] = []
    /** Preserve publication order relative to the host's reset. */
    const log = spyOn(console, "log").mockImplementation((line: unknown) => {
      if (typeof line === "string" && /^\[docker-probe\] AGENT_(TEAM|VISIBLE)_TOOLS=/.test(line)) facts.push(line)
    })
    try {
      /** Fake the switch and read-back, leaving all other probe operations local. */
      const adapter = {
        teamEnabled: () => enabled,
        executeTool: async () => ({ ok: true }),
        setTeamEnabled: async (_agent: unknown, next: boolean) => {
          if (!next) {
            facts.push("reset")
            if (reset === "rejected") throw new Error("reset rejected")
            if (reset === "still-enabled") return true
          }
          enabled = next
          return enabled
        },
      }
      await apply({
        agents: { list: () => [{ id: "existing" }] },
        tools: {
          get: (_name, scope) => (scope as { id?: string } | undefined)?.id === "fixture" && !enabled ? undefined : {},
          getAll: () => enabled ? [{}] : [],
        },
        get: (name) => name === "agentTeams" ? {} : name === "mpdDsh" ? adapter : undefined,
        on: (name, listener) => { if (name === "agent/created") created = listener },
      })
      if (!created) throw new Error("missing agent/created listener")
      await created({ agent: { id: "fixture" } })
      await created({ agent: { id: "later" } })
      expect(facts).toEqual(reset === "ok" ? [
        "reset",
        expect.stringContaining("AGENT_TEAM_TOOLS=4/4 agent=fixture"),
        "[docker-probe] AGENT_VISIBLE_TOOLS=1 agent=fixture",
      ] : ["reset", expect.stringContaining("AGENT_TEAM_TOOLS=fail:")])
    } finally {
      log.mockRestore()
    }
  })
}
