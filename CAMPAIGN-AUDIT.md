# Windreach campaign and private delivery

## Delivery

The hosted policy inspection was read-only. The linked database had the five Windreach Realtime policies from migrations 002 through 004, the expected character identity columns, the realm checkpoint table and `realtime.send(jsonb,text,text,boolean)`. It had no receipt table at inspection time.

Migration 003 permits authenticated INSERT on another character's tell topic. SELECT requires ownership. The old client tried to **join** another character's private topic, printed success before awaiting the join and then removed that channel. The local gateway fixture accepted every join. No hosted error trace was available to identify the precise failing join or send. Both occurrences of “Rider unavailable” came from chat lookup. Presence misses and LAN lookup failures could produce that message independently of mounts.

The new path uses `realm` to verify the sender, resolve the unique lowercase nickname, check both block directions and a 60-second character lease, and send privately to `windreach:tell:<character UUID>`. Each receiver subscribes only to its own mailbox. Migration 005 removes client write permission. Receipt delivery means the recipient client accepted a message, not that a person read it. The sender waits up to 16 seconds. A brief reconnect can recover pending messages from the last 15 seconds and sender receipts from the last 20 seconds. Retries reuse the message UUID. Acknowledgement clears the stored body, and subsequent sends remove rows older than two minutes. This is not a permanent chat history.

The old status handler announced reconnecting on a successful subscription before the hero existed, and on a single checkpoint failure. Wake requests now share one connection attempt. The SDK handles socket rejoin and the subscription callback restores missed mail. Presence updates do not tear down channels.

## Party delivery

The former party path relied on a cached roster, a gameplay journal with a shared chat cooldown and a second client sync. Room checkpoints could supply a stale roster. Party sends now use the authenticated mailbox in the realm function. It resolves the sender by ownership, reads membership from social:v2 and checks current leases and blocks. Migration 007 stores a receipt per recipient. The final acknowledgement completes a send. Reconnecting riders can recover recent messages, and retries skip delivered rows. The LAN realm uses the same party membership rules over WebSockets.

## Progression

The registry in `src/game.ts` has eight indices. Current saves layer the mount lessons from `src/mounts.ts` onto indices 3 and 4. Completed quests grant their rewards immediately. A visit after completion is a debrief. NPC routing stops 2.95 blocks away, inside the 5.6-block interaction range.

| Index or lesson | Trigger and result |
| --- | --- |
| 0 · Awakening | Elder Kael (0) grants starter supplies once. Any learned active and passive count, including ranks learned before the dialogue. Legacy Readiness visits Kael then the Quartermaster (1). |
| 1 · Meadow | Five level 1–2 boars or slimes. The hunt scans the zone, waits through respawns and pauses briefly for auto-loot. |
| 2 · Forge | Blacksmith (3) offers materials. Bag and NPC enhancement use the same inventory check. Existing +1 or higher gear now counts even if the original enhancement event was missed. Legacy Steel Mastery requires six level 2–3 kills on foot. |
| First Bridle | Stable Master (2) gives the three-strap task. Level 1–3 beasts drop straps. Return for the pony, open an existing novice box, or use an already-owned mount. |
| Ground mastery | Any mount passes the three road markers at X 30, 43 and 56, Z 0, within 5.75 blocks. The old check required mount 0 within 2.8 blocks. |
| 3 · Ironwood | Six level 4–5 kills after training. The 40 authored spawns cover levels 1–3 in Meadow and 4–6 in Ironwood. Level training uses Ironwood when the next gate is unmet. |
| 4 · Wings | At level 5 the Stable Master unlocks flight. The temporary gryphon uses ride choice 6 without adding permanent ownership. The old rings at X −15, −32 and −58, Y 40 shared the gate approach. The new rings sit at X 62, 89, 116 and 143, Y 64, Z 0. The plateau is Y 23.75 and the arch collision top is Y 40. Climb first, then cross each center within 8.5 blocks. Legacy scouting retains its original arch trigger. |
| 5 · War Preparations | Six level 6 Ironhide kills or Quartermaster purchases advance the counter. Current saves also qualify with six regular potions already in inventory. This can grant the reward immediately after flight. |
| 6 · Titan | Level 7, grounded inside the arena. Navigation stops outside for deliberate engagement. Eligible nearby party members share objective credit. Damage contributors keep the loot rules. |
| 7 · Patrol | Six non-boss kills grant 170 XP and 15 gold, then retire the tracker. Migration 006 marks paid laps complete. Only Elder Kael’s Accept Repeatable Bounty action sets patrolActive for another lap. |
| Vault and raid | The Vault Gatekeeper and Raid Herald open the encounter finder. Vault entry checks levels 5 or 8 and party readiness. Ignis has its own instance and victory state. No additional campaign quest IDs are registered. |

A checkpoint reply covers only the submitted input journal. New objective progress made in flight is held for the next validation. The navigator waits for authoritative completion before releasing the hunt. Rewards and quest state use the same server transaction. A browser crash can still lose input that never reached the server.

## Reproduction

Run `npm test`, `npm run build`, `deno check --config supabase/functions/realm/deno.json supabase/functions/realm/index.ts` and `npm run playtest:online`. The campaign tests replay a fresh Warrior's inputs locally and through the Edge transaction with embedded PostgreSQL and fixed randomness. Chrome uses the production SDK with a simulated Auth and Realtime gateway, desktop and emulated mobile landscape. It seeds equipment and a later stable checkpoint to exercise retroactive credit and flight. See [deployment instructions](DEPLOY.md) for migration order. After deploying, repeat the two-account whisper test on the hosted gateway, including a reconnect and a blocked recipient.
