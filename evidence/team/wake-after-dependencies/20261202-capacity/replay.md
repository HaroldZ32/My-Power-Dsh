# Native activation capacity regression

The pinned DSH `0.2.2-rc.5` host ran the same credential-free scenario on `3d18afdc` and the repaired Team bundle. A public `send_message` probe against the same cold Team member produced structured failure metadata with `name` equal to `SubagentError` and `code` equal to `ACTIVATION_LIMIT_REACHED`. The real host's `ActivationPool.reserve` raises this error before `deliverToMember` can invoke `submitMaterialized` and admit an inbox message. The Team diagnostic records the automatic T2 refusal independently of the public probe.

The Web session starts one predecessor task and one temporary capacity blocker under the original captain. The predecessor closes T1 through `agent_teams_task` while both child slots are occupied. The driver verifies T2 is pending and has zero assignment records before releasing the blocker. It records the blocker's durable `turn/end`. On the baseline, T2 stays pending for the next four seconds. On the repair, the same dependent owner receives one assignment after the blocker ends and successfully completes T2 through the public tool. The unrelated T3 root remains pending and there is one manual dispatch call for T1.

The focused public Team tool tests inject the confirmed native refusal, a generic post-admission exception that echoes the refusal's exact code and text, and an official fallback exception carrying the native error shape. Only the native refusal retries. The fixture emits repeated status events during the one-second retry interval and counts executor attempts separately from admitted messages. The retry state is process-local and adds no restart recovery guarantee.

Copy `mounted.mjs.txt` one directory below the repository root and run with the pinned host first on `PATH`. Use `green` with the candidate dist or `red` with the baseline dist. Each run requires a fresh result path. The baseline exits 1 on the bounded T2 observation and the candidate exits 0.

```sh
scratch=$(mktemp -d "$PWD/.qa-capacity-replay.XXXXXXXX")
cp evidence/team/wake-after-dependencies/20261202-capacity/mounted.mjs.txt "$scratch/mounted.mjs"
node "$scratch/mounted.mjs" --self-test
node "$scratch/mounted.mjs" green "$scratch/result.json"
.toolchain/node_modules/.bin/bun test ./packages/mpd-team-core-plugin/test/member-close.test.ts -t 'dependent transport outcome'
```

The mounted driver uses a scripted loopback provider with private HOME, DSH_HOME and workspace. Session records come from DSH's compressed event log. The writer's outcomes and gate limits are recorded in `result.json` and `output.log`.
