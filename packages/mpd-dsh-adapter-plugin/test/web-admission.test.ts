import { describe, expect, test } from "bun:test"
import { createDshAdapter } from "../src/index"

/** A browser request containing enough metadata to check the actual event contract. */
const request = { headers: { host: "test.local" }, method: "GET", url: "/plugins/mpd-team/state", socket: {} }

/** Construct a host double that dispatches only through the current web server. */
function admissionWith(decision: unknown): 401 | 403 | undefined {
  /** The object the authorization event must be scoped to. */
  const webServer = {}
  /** The test's connection has no legacy requestRejection method. */
  const ctx = {
    get: (id: string) => id === "webServer" ? webServer : id === "connection" ? {} : undefined,
    /** Only the host's required route policy can produce the fixture decision. */
    bail(source: unknown, event: string, input: unknown, policy: string): unknown {
      if (source !== webServer || event !== "webserver/authorize" || policy !== "required") return undefined
      expect(input).toEqual({ ...request, url: new URL(request.url, "http://x"), transport: "http" })
      return decision
    },
  }
  return createDshAdapter(ctx).webRequestRejection(request)
}

describe("web route admission", () => {
  test("0.3.0 accepts a live peer and propagates the host's refusal", () => {
    expect(admissionWith({ kind: "allow", peer: { signal: new AbortController().signal } })).toBeUndefined()
    expect(admissionWith({ kind: "deny", status: 403 })).toBe(403)
    expect(admissionWith({ kind: "deny", status: 401 })).toBe(401)
  })

  test("missing, anonymous and aborted decisions fail closed", () => {
    expect(admissionWith(undefined)).toBe(401)
    expect(admissionWith({ kind: "allow" })).toBe(401)
    expect(admissionWith({ kind: "allow", peer: { signal: AbortSignal.abort() } })).toBe(401)
    expect(admissionWith({ kind: "deny", status: 503 })).toBe(401)
  })

  test("0.2.x keeps the original connection decision even on mixed hosts", () => {
    /** This host exposes both paths so retrying a refused call would be observable. */
    const ctx = {
      get: () => ({ requestRejection: () => 403 }),
      bail: () => ({ kind: "allow", peer: { signal: new AbortController().signal } }),
    }
    expect(createDshAdapter(ctx).webRequestRejection(request)).toBe(403)
  })
})
