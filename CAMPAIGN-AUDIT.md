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

## Quest lifecycle audit

Baseline `3d704eb` has 37 playable entries including two level gates. Saddle Up and Ground Mount Mastery are two names for the same lesson. Aerial Flight Trial uses the Wings reward slot. Legacy Readiness, Steel Mastery and arch scouting share their campaign positions with their replacements. Opening a consumable box, casting a mount skill and spending an orb are inventory actions.

### Findings

| Area | Reproduction or finding | Resolution |
| --- | --- | --- |
| Ground lesson | In the baseline, `src/mounts.ts:83–87` selected ride whenever the character had a mount, the cursor was 3 or 4 and trail was below three. In `src/game.ts:1741–1751` reaching the last marker paid unconditionally. A save with sky 0 and trail 1 could therefore replay a paid lesson. | Check a permanent saddle-up ID, reconstruct missing completion from downstream evidence and guard the final award. |
| Online prediction | `src/backend/realtime.ts:640–665` ran the same payout locally before replay. At lines 917–934 a different server counter could undo it, and omitted optional fields survived the partial assignment. The server also merged optional fields into existing heroes in `server/online.ts:141–143`. | Online ground training waits at marker three for the server. On disagreement it uses the validated position and mount. Replacing a profile clears omitted quest fields. |
| Campaign, lessons and zones | Campaign cursor and story stage were the only history for most rewards. Ground mastery had no separate history row. The stable could keep displaying its completed introduction. | Permanent IDs guard awards and rebuild stale cursors without paying. The Main history includes completed lessons. A pending box can still be opened. |
| Patrol | No automatic repeat reproduced. A completed lap already retired the tracker and required Kael for another lap. | Preserve first campaign handoff and explicitly accepted repeats. Verify another lap can start only at the NPC after retirement. |
| Periodic contracts | The old inequality check at `src/journal.ts:36` reset a cycle on a backward clock change. Closed counters continued to advance. | Only a newer UTC key starts a cycle. Stale tickets fail. Shared counters advance while at least one dependent objective is open. Claimed cards keep last priority and HUD pins clear. |
| Database | Migration 009 already saved arbitrary profile keys. Version checks rejected stale versions, but a regressed payload with the current version could overwrite claim history. | Migration 010 rejects the whole transaction if permanent IDs, story stage, lap count, cycle keys or same-cycle claims regress. No separate reward write is needed. |

The three ordered road markers drive the ground objective. Jump, gallop, mount skills, dismount, zone transitions and the idle checkpoint do not clear it. A mount or seal alone cannot prove completion. A partial trail without a claim, Ironwood kill credit, started flight trial or later campaign progress is preserved. No affected production character was inspected, so the exact event that damaged any individual save remains unknown.

### Registry coverage

| Cadence | IDs | Entries tested |
| --- | --- | --- |
| one_time | awakening, meadow, forge, ironwood, flight, war, titan | Adventurer’s Awakening, Verdant Meadow Hunt, Art of the Forge, Frontier of Ironwood Plains, Wings Over Windreach, War Preparations, Trial of Titan’s Sanctum |
| one_time | bridle, saddle-up, prepare-flight, prepare-titan | First Bridle, Ground Mount Mastery, Prepare for flight, Prepare for Titan’s Sanctum |
| one_time | zone:0–3 | Beyond the last pine, Tracks in the snow, Icebound sentries, Silence the avalanche |
| one_time | zone:4–7 | Through the ash veil, Ambush on the basalt road, Heart of the caldera, Quench the furnace |
| one_time | zone:8–11 | Stairway to twilight, The waking stones, Wings over the abyss, The last constellation |
| repeatable_manual | patrol | Frontier Patrol |
| daily | Daily:0–3 | Thin the packs, Salvage run, Crystal survey, Coin purse |
| weekly | Weekly:0–4 | Frontier sweep, Elite hunter, Caravan fund, Dedicated Adventurer I, Dedicated Adventurer II |
| monthly | Monthly:0–3 | Defender of Haven, Break the siege, Realm Veteran, Grand Conqueror |

Run `npm test` for the per-entry simulation, duplicate attempts, 25.5 seconds of mount and zone ticks, PostgreSQL persistence, hydration and rollover checks. The test database runs migrations 001–010 twice. The campaign and journal integration tests also exercise combat and scouting. Run `node tests/online.mjs --mastery` for desktop Chrome against an isolated gateway, the production client build, the realm transaction and PGlite. This fixture uses a disposable character.
