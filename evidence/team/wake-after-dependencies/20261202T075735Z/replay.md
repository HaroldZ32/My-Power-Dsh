# Captain wake and dependent dispatch

The independent reviewer reproduced both stalls on `c7fd8862e8f0e15da45473691e59b805e0dfd0a1`. The [result](./result.json) identifies the tested bundle bytes, toolchain and gate outcomes. The fixtures ran on the pinned DSH Web host with a scripted local provider and a private HOME, DSH_HOME and session workspace.

| Case | Baseline | Fixed bundle |
| --- | --- | --- |
| A member closes the prerequisite through the public tool | [T2 stays pending](./independent-baseline-native.json) | [The same owner receives T2 on a later turn](./independent-candidate-native.json) |
| An external task write produces no notification | [The parked wait does not return within four seconds](./independent-baseline-silent-replay.json) | [The wait returns and the original captain reads the board in the same turn](./independent-candidate-silent.json) |
| The team pauses and resumes | | [One initial human prompt, two distinct captain wake events, two subsequent board reads, and two automatic dependent assignments](./independent-wave-verified.json) |

To replay the candidate, start in the repository root with dependencies installed, Bun 1.4.0 available in `.toolchain`, and DSH `0.2.2-rc.5` first on PATH. The first driver must reside one directory below the repository root. Use a new scratch directory for each run.

```sh
packet=evidence/team/wake-after-dependencies/20261202T075735Z
out=$(mktemp -d "$PWD/.qa-captain-replay.XXXXXXXX")
cp "$packet/mounted.mjs.txt" "$out/mounted.mjs"
node "$out/mounted.mjs" --self-test
node "$out/mounted.mjs" native "$out/native.json"
node "$out/mounted.mjs" silent "$out/silent.json"
node --input-type=module - wave "$out/wave.json" < "$packet/independent-mounted.mjs.txt"
```

A separate [mail diagnostic](./independent-passive-verified.json) captures existing behavior. A member sent mail to an idle captain that had no wake registration and a disarmed goal. The row persisted. Within the 3.5-second observation there was no new captain turn. The same child then called `send_message` with `agent: "lead"`. The original captain started a new turn and acknowledged the earlier mail.

[Gate output](./output.log) includes the CodeGraph path exclusion in the nested worktree, the successful QA run in a private mirror, and the skipped fixtures. The independent full-suite rerun used the checkout dependencies and reported 4,398 passed, six skipped and zero failed.
