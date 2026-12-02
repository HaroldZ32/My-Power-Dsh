# Dependent dispatch observation repair

Finding `PR125-4767872814-duplicate-window`, record `rec-20261202T123903-3ba3e2`, repair `rep-20261202T123903-441461`. Tested on worktree HEAD `783f6a6c5aefccbb253b9a92a0957cad9034848a` with the five-line test patch. Patched `member-close.test.ts` SHA-256 `23735e927ab171b43f93b469416bce8f9099fbf0da1fee50b95ad7117176dcf1`.

Yield, halt, fence, manual and concurrent still wait for actual delivery and the in-progress T3 claim. After the first assertions, each re-emits the fixture's idle event and observes deliveries for 100 ms. The final checks require exactly one send and T4 still pending. The end variant continues to use its separate negative check.

## Writer runs

Commands ran from the worktree root with pinned Bun `1.4.0` (`34cbb9a40`).

| Command | Observed result |
| --- | --- |
| `.toolchain/node_modules/.bin/bun test ./packages/mpd-team-core-plugin/test/member-close.test.ts` | Exit 0, 31 pass, 0 fail, 211 assertions, one file |
| `.toolchain/node_modules/.bin/bun test ./packages/mpd-team-core-plugin/test/captain-wake.test.ts ./packages/mpd-team-core-plugin/test/member-close.test.ts` | Exit 0, 58 pass, 0 fail, 322 assertions, two files |
| `PATH="$PWD/../../../node_modules/.bin:$PATH" .toolchain/node_modules/.bin/bun run typecheck` | Exit 0, `tsgo --noEmit` |
| `.toolchain/node_modules/.bin/bun run verify:comments` | Exit 0, `VERDICT: PASS`, 712 TypeScript files scanned |
| `git --no-optional-locks diff --check` | Exit 0 |

## Delayed-duplicate control

Two disposable test copies used the same production imports. The original copy came from `git show HEAD:packages/mpd-team-core-plugin/test/member-close.test.ts`. Both copied fixtures scheduled a second append of the received T3 payload to `host.deliveries` 40 ms after the fake executor's first append, and kept the fixture alive for 75 ms in `afterEach` so the original copy could log the injection after its assertions. Both ran with pinned `bun test ./<scratch>/test/<copy>.test.ts -t 'dependent dispatch preserves (yield|halt|fence|manual|concurrent) behavior'`. Each variant in both copies logged successful initial delivery and claim assertions before the injection logged.

- Original with fault, exit 0, 5 pass, 0 fail, 26 filtered out.
- Patched with the same fault, exit 1, 0 pass, 5 fail, 26 filtered out. All five failed at `expect(host.deliveries).toHaveLength(1)` with `Expected length: 1` and `Received length: 2`.

The control measures sensitivity within the 100 ms window at the fake executor boundary. Scratch copies were removed after the run.

## Earlier independent QA

The verifier's notes on `rec-20261202T123903-3ba3e2` record mirror QA at the original `783f6a6` revision with exit 0, 54 passed, 4 prerequisite skips and 0 failed. That run used the original revision before this test patch.
