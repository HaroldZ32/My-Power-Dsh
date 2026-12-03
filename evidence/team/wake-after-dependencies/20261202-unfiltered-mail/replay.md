# Native input during a captain mail wait

The [driver](./mounted.mjs.txt) starts the pinned DSH Web host with a scripted loopback provider. It mounts the checkout in an isolated profile and uses a separate HOME, DSH_HOME and session workspace. It calls the public Team and subagent tools and reads the host's compressed session records. It needs no provider credentials.

From the repository root, put DSH `0.2.2-rc.5` first on `PATH`. Run the arms serially with fresh result paths. The active arm reproduces the baseline failure with the original Team and adapter artifacts from `c3f0d0e0553ff29e4b79524274cdf93d9c776a9f`. A second checkout with those artifacts can be passed as the last argument of the mounted replay.

```sh
packet=evidence/team/wake-after-dependencies/20261202-unfiltered-mail
out=$(mktemp -d "$PWD/.qa-unfiltered-mail-replay.XXXXXXXX")
node --input-type=module - --self-test < "$packet/mounted.mjs.txt"
for mode in active queued settlement human; do
  node --input-type=module - "$mode" "$out/$mode.json" < "$packet/mounted.mjs.txt"
done
```

- `active` records two successful native sends to `lead` after the original captain entered the exact unfiltered mail wait. The worker completes T1. The candidate releases the tool and the original captain consumes the unique message and reads the board in the same turn.
- `queued` places the same two native messages in the captain's next-step inbox before it calls `wait`. The candidate observes them at wait entry and the original captain reads the board in the same turn.
- `settlement` holds the worker running after its public T1 completion. The unmatched wait remains open beyond one reconciliation interval. The worker then ends its turn and the captain consumes the resulting `subagent-settled` notice and reads the board.
- `human` sends a second, intentional human prompt to the same captain after the quiet interval. It confirms the `steered` outcome and normal admission at the next turn.

The candidate native arms use a single initial prompt and produce zero durable mailbox rows and zero synthetic Team wake inputs. Focused tests cover foreign senders, malformed native attribution, duplicate notifications, filtered mail, durable match priority, next-turn input and listener cleanup. See [measured results](./result.json) and [gate output](./output.log).
