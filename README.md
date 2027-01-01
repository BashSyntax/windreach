# Windreach — Dragon Realms

Windreach is a Three.js WebGL2 multiplayer RPG. Online realms use Supabase and a static Vite build. Local realms use SQLite and a WebSocket endpoint at `/realm`. Development requires Node 24 or newer and npm.

## Online deployment

See [DEPLOY.md](DEPLOY.md) for Supabase Auth, the SQL migrations, trusted realm Edge Function, Vercel variables, guest upgrades, one-use SQLite transfers and the two-device launch checklist. Without cloud credentials, the local Node server continues to run SQLite and WebSockets. Use `npm run playtest:online` for the production client against an isolated Supabase protocol fixture.

## Run

```sh
npm ci
npm run dev
```

Open the local URL Vite prints. For a second rider, open the same address in a second browser profile. Open **Settings** to see the connection status, toggle audio, select a lower resolution or recall your character to Sanctuary Haven.

## Eastern hunting grounds

After Titan’s Sanctum, six non-boss kills complete Frontier Patrol for 170 XP and 15 gold. Speak to Elder Kael and choose **Accept Repeatable Bounty** for another lap.

At level 10 open **J → Main** to see Elder Kael’s first eastern dispatch. Follow the marker to Frostveil, then head south through Embercrag to Astral Spire. Report the three scouting assignments through the journal. All nine hunts pay out in the field, including six Frost Stalkers and six Ash Stalkers. Field elites award a weapon at the end of each region.

**J → Daily, Weekly, Monthly** shows the UTC reset countdown. Kill and elite contracts pay automatically. Claim other rewards before midnight UTC, Monday midnight UTC or the first of the next month, respectively. Daily claims count toward Dedicated Adventurer I and II. Weekly claims count toward Realm Veteran and Grand Conqueror. Grand Conqueror also requires a Starforged Archon kill that month. The existing character progress JSON stores these records and claim keys. Deploy the realm function and refresh clients together.

Follow the east road beyond Ironwood Plains. At Frostveil, turn south along the marked causeway. Select a zone on **M** to see local NPCs, enemies and resources. **Auto-Travel to Zone** heads to its entry point. Use **Auto-Quest** in **J** to pin an objective. Tap the tracker to travel or claim a finished dispatch, and tap its scroll icon to open the journal. Movement or a tap on the navigation pill cancels the route.

| Region | Level | Hunters and elite |
| --- | --- | --- |
| Frostveil Highlands | 10–16 | Frost Stalker, Rime Horned Stag, Glacial Golem and Frostveil Matriarch |
| Embercrag Wastes | 17–24 | Ash Stalker, Obsidian Hound, Magma Behemoth and Pyroclast Warden |
| Astral Spire Plateau | 25–30 | Astral Sentinel, Voidscale Drake and Starforged Archon |

At the Quartermaster, **Buy Items** shows the shop and your bag side by side. Select an item, choose **Add to Inventory**, then type a quantity or use **Max**. The limit reserves Gold and gear slots for everything already in the cart. Potions, materials and orbs stack separately from gear. **Confirm Add** previews the item in your bag. Select a gold badge to remove one or the whole line. **Buy → Cancel** keeps the preview. **Buy → OK** pays for the entire order in one transaction.

In **Sell Items**, select inventory items, choose quantities and use **Add to Sell Box**. **Return to Bag** removes the selected items or clears the box when none are highlighted. Only **Confirm Sell** commits a sale.

On touchscreens, open **Chat** to read. Tap the message field to type. Choose **Party** or enter `/p` followed by a message. Drag the party header to move it and press **−** to collapse it.

## Class gear and sets

Weapons and armor belong to one class. Rare, Epic and Legendary helms also carry a class badge. Inspect a piece in **Inventory (B)** to see which matching pieces you wear. Two matching slots activate the first bonus. Completing **Weapon + Armor + Helm** keeps it and adds the third-piece bonus. **Character & Equip (C)** shows active bonuses, total Lifesteal and Evasion. A successful evade displays **MISS** and prevents the entire hit. Lifesteal uses the HP the enemy actually lost.

| Class | Rare | Epic and Legendary |
| --- | --- | --- |
| Warrior | Ironbastion Vanguard | Dragonforged Bulwark |
| Archer | Galehawk Ranger | Stormstrider Sovereign |
| Mage | Astral Weaver | Starforged Archon |
| Assassin | Nightveil Stalker | Bloodmoon Phantom |

Mix Epic and Legendary pieces of the same set freely. Look for gear in monster drops, Vault rolls and raid chests. The Quartermaster's **Equipment** selector unlocks Uncommon purchases at level 4, Rare at 8, Epic at 17 and Legendary at 25. Traded pieces keep their original class.

## Dungeons and raids

Open **Menu → Dungeons** or speak to the Vault Gatekeeper or Raid Herald in Haven. Dragonspire Vault requires level 5 and Obsidian Sanctum Heroic requires level 8. Enter solo or have the party leader request a 20-second ready check. Fill adds up to two companions. Defeat each wave to drop the next barrier. Roll within 15 seconds. Need outranks Greed, ties go to the earlier roll and AI companions pass. Personal loot is automatic.

Ignis awakens every ten minutes of active realm time. Join from the banner or summon from the finder after the 90-second cooldown. Break both runestones in phase three for seven seconds of increased damage. Revive after five seconds to keep your score. Trophy chests open automatically for participating players present at victory. Gold and MVP guarantee an Ancient Dragon Core. Equipment overflow uses the existing pending rewards queue. Local encounters reset when the LAN server restarts. Online encounters use a PostgreSQL checkpoint and resume across Edge Function restarts.

Run `npm run playtest:endgame` with Chrome installed for the desktop and landscape touch tests. The fixture uses a temporary database and accelerates boss phases. Screenshots are written to `playtest/`. Run `npm test` for full encounter simulations and WebSocket tests.

## Same-WiFi phone setup

1. Connect both devices to the same trusted Wi-Fi, run `npm run dev` and allow incoming Node connections in the OS firewall for the private network.
2. Open the printed **Phone / LAN URL** on your phone. The game and WebSocket share port 5174 by default. If Wi-Fi changes, use the newly printed address.

Open **☰ Menu** beside the minimap for equipment, inventory, skills, mounts, quests, social requests, the map, fullscreen and settings. The dot signals available upgrades, unused stats or incoming requests. Fullscreen is also available at first launch. On iOS use Share → Add to Home Screen if the browser cannot enter fullscreen. Drag the left stick to move and push to the rim to sprint. Drag outside the controls to orbit and pinch to zoom. Summon a flyer to reveal descent and boost. To restrict a session to this computer, run `npm run dev -- --host 127.0.0.1`.

**Movie Mode** sits beside Menu. Click the frame or press **Alt + H** to hide the HUD and world labels. Tap the eye, press **Alt + H** again or press **Esc** to restore them. On touchscreens drag in the lower left to move, drag elsewhere to orbit and pinch to zoom. Hold the upper or lower part of the right edge to climb or descend. Quest rewards earned during filming appear on restore.

When mounted, use the bottom dock for the mount’s special abilities, boost, jump or flight, and dismount. The combat bar returns when you dismount. Manual loot pickup requires being within five vertical units of the terrain.

Online play saves pending inputs when the tab is hidden. A healthy tab resumes directly. If the session dropped, select **Reload Game** or press **Enter** to reconnect.

## Local characters and recovery

On first entry, choose a class and a name with 3–16 ASCII letters or digits. The realm reserves names case-insensitively in SQLite. **Settings → Create New Character / Switch** opens the roster for this browser. Existing characters keep their progress. Characters with invalid or duplicate names must claim a new one. Saves from before mount collections retain Skywing. Browser identifiers are guest credentials, so keep this server on a trusted LAN.

| Class | R combo | Skills 1–5 |
| --- | --- | --- |
| Warrior | Three greatsword strikes | Whirlwind Cleave, Vanguard Charge, Earthshatter Leap, Warlord’s Roar, Execution Cross |
| Archer | Quick Arrow, Twin Shot, Piercing Wind Arrow | Arrow Rain, Gale Vault, Piercing Gale, Hawk’s Focus, Tempest Barrage |
| Assassin | Twin Cross-Cut, Spinning Reverse Slash, Shadow Fang Finisher | Shadow Step, Twin Fang Flurry, Fan of Daggers, Phantom Veil, Crimson Eclipse |
| Mage | Arcane Bolt, Dual Spark Bolts, Astral Nova Orb | Ember Meteorite, Frost Nova, Stormcall Chain, Arcane Ward, Celestial Cataclysm |

Mage and Archer Auto aim for 13–16 blocks. Select a foe with Tab or click, then press R to fire. Without a target, Mage bolts travel forward up to 20 blocks. Arcane Ward grants eight seconds of shielding, +20% magic power and HP/MP recovery. Friendly players and NPCs allow passage. Use `/unstuck` or **Settings → Unstuck** to cancel travel and return to open ground in Haven without healing.

Run `npm run playtest:field` to check the menu, quest approach, ranged casts and crowd escape in Chrome with temporary characters.

## Stables

New heroes start on foot. After the Forge tutorial, visit the Stable Master, collect three straps from meadow beasts and return for the Meadow Strider. If you already have a **Novice Mount Box**, open it in **B**. Any owned mount unlocks the three ground checkpoints. Use **V** to filter the collection or summon a mount. Use **Menu → Summon** for the forge and seal shop near the Stable Master. War Preparations awards an Obsidian War-Bear and a Royal Seal. If you have no flyer during Wings Over Windreach, **F** calls a trial griffin until scouting ends.

The **Astral Mount Orb** banner contains eleven mounts. Each entry keeps its original numeric save ID. Skywing and Aurelion remain available from the Titan and the forge, and owners can still equip them in the collection.

| Banner tier | Ground | Flying |
| --- | --- | --- |
| Common · 52% | Meadow Strider +35%, Ironwood Tuskboar +38% | — |
| Rare · 30% | Mossback Horn-Scarab +40%, Frostveil Direwolf +50% | — |
| Epic · 13% | Embercrag Magma-Salamander +52%, Obsidian War-Bear +54% | Arcane Grimoire-Skiff +73% |
| Legendary · 4.2% | — | Stormwing Sovereign Griffin +65%, Emberfang Wyvern +92% |
| Mythic · 0.8% | — | Sovereign Astral Phoenix +70%, Celestial Starforged Dragon +98% |

Seals and forge recipes use the original grades. C covers Strider, Tuskboar and Scarab. B covers Direwolf, Salamander and War-Bear. A covers Griffin and Phoenix. S covers Skywing and Aurelion.

| Seal | Price | C | B | A | S |
| --- | --- | --- | --- | --- | --- |
| Novice | 35 gold | 100% | — | — | — |
| Royal | 450 gold | — | 100% | — | — |
| Ancient Dragon | 8 Dragon Shards | — | 70% | 30% | — |

At level 3, **Menu → Summon** lets you use Astral Mount Orbs. Buy one from the Quartermaster for 500 gold. Eastern dispatches and Daily claims award one each, Weekly awards two and Monthly awards three. Field elites and the Titan have a 20% drop chance.

Each mount is equally likely within its tier. Common, Rare, Epic, Legendary and Mythic have base rates of 52%, 30%, 13%, 4.2% and 0.8%. Duplicate mounts from orbs convert to 50, 100, 200, 350 or 450 gold according to the mount’s tier. After nine pulls below Epic or 49 below Legendary, the next pull guarantees at least that tier. Seals do not affect these counters. Run `npm run playtest:mounts` to exercise collection, Summon, riding, HUD spacing and Mythic casts in Chrome at three viewport sizes. Screenshots go to `playtest/`.

Drag any mount in **V** to rotate it, including mounts you have yet to unlock. Try Idle / Run, Preview Flight on flying mounts, or a named skill. Ride any owned mount to use **G**. Skywing and Aurelion also have **T**. The trial griffin only offers transportation. Use **Shift + G** to gather crystals while riding.

| Mount | G | T |
| --- | --- | --- |
| Meadow Strider | Feather Sprint | — |
| Ironwood Tuskboar | Tusk Ram | — |
| Mossback Horn-Scarab | Beetle Surge | — |
| Frostveil Direwolf | Frost Pounce | — |
| Embercrag Magma-Salamander | Magma Trail | — |
| Obsidian War-Bear | Quake Stomp | — |
| Arcane Grimoire-Skiff | Aether Blink | — |
| Stormwing Sovereign Griffin | Gale Glide | — |
| Emberfang Wyvern | Cinder Swoop | — |
| Celestial Starforged Dragon | Starlight Soar | — |
| Sovereign Astral Phoenix | Supernova Dash | — |
| Skywing Obsidian Dragon | Obsidian Firebreath | Cataclysm Dive |
| Aurelion Solar Dragon | Solar Flare Breath | Radiant Roar |

### Crafting at the Stable Master

Every attempt spends the full recipe, even on failure. Chances are fixed. Skywing and Aurelion require two confirmations. Duplicates from loot or seals give 3, 6, 12 or 30 Mount Shards by seal grade.

| Mount | Gold | Mount Shards | Dragon Shards | Starlight | Refined Iron | Ancient Dragon Cores | Success |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| C | 0 | 12 | 0 | 0 | 0 | 0 | 100% |
| B | 300 | 30 | 0 | 0 | 5 | 0 | 100% |
| A | 1,800 | 65 | 6 | 3 | 5 | 0 | 35% |
| Skywing | 5,000 | 0 | 30 | 15 | 20 | 3 | 15% |
| Aurelion | 7,500 | 0 | 30 | 15 | 20 | 3 | 10% |

From level 3, non-boss kills have a 9% Novice Seal chance and a 0.8% regional mount chance (Scarab or Direwolf). Ironhide elites grant one Dragon Shard with independent chances for a Core (1.2%), Royal Seal (12%) and Griffin (0.5%). The Titan grants four Dragon Shards, independently rolls for a Core (14%), then rolls for Solar (0.1%), Obsidian (0.2%), Phoenix (2.5%), Ancient Seal (6.2%) or no extra mount reward (91%).

## First ride

Click the **quest card** or open **J → Auto-Quest** to travel to the current objective. The dotted cyan route leads to the glowing waypoint. Click the card again, use WASD, press Esc or click in the world to take over.

- Town routes stop about three blocks in front of the NPC and open the conversation or shop.
- Guided hunts use your Auto-Assist preferences. When the quota is met, hunting stops and the realm awards the quest immediately. Dismiss **Quest Completed** with **OK**. The next eligible quest appears in the tracker. Start it when ready.
- Accept the flight lesson at the Stable Master. **F** or the tracker selects an owned flyer or a borrowed Stormwing Sovereign Griffin. Climb to Y 64 and pass through the four numbered rings east of Haven. Click the tracker for a debrief or **J → Auto-Quest** for the next objective.
- The Trial tracker starts the Titan hunt. Tap the route pill before the arch to stop and prepare potions.

You arrive south of the fountain. Click the tracker to find Elder Kael in the north, the Quartermaster to the east, the Blacksmith to the west or the Stable Master in the south as quests unlock.

Open **B** or **I** to inspect items. The 40 gear slots are separate from supply stacks. Clear Junk previews a sale of unlocked, unworn, unenhanced Common gear. Lock a piece to block sale, removal, replacement while equipped and +7 through +10 forge attempts. Open **C** on foot to rotate your hero, tap a slot to swap gear, or choose Auto-Equip Best for compatible CP upgrades. Unequip All leaves locked gear in place. Use Upgrade Stats to return to attributes.

Each permanent **Expand Bag** purchase adds five gear slots. Going from 40 to 100 slots costs 500, 1,000, 1,800, 3,000, 4,500, 6,500, 9,000, 12,000, 16,000, 21,000, 27,000 and 35,000 gold in order.

Boots give attack and attack speed as well as defense and health. Cloaks and relics increase mana and critical chance. Relics also add health. At +10, each piece contributes up to 8 percentage points of critical chance or 12 percentage points of attack speed. Overall critical chance caps at 65%.

The forge applies 100%, 105%, 110%, 117%, 125%, 135%, 146%, 158%, 171%, 185% or 200% of each base stat at +0 through +10. The weapon aura starts at +3 in silver-cyan, turns teal at +5, violet and amber at +7, crimson and gold at +9 and prismatic gold at +10. Other players see the equipped weapon and aura.

Run `npm run playtest:haven` for the Chrome menu and plaza checks with temporary SQLite saves, screenshots in `playtest/` and WebGL resource counters.

New heroes start with **R**. Tap **E** near Elder Kael for 10 potions and 35 gold. Open **K**, unlock the first active skill, then choose **Passive Skills** and learn the first mastery. Follow the tracker through Verdant Meadow and back to the Blacksmith. Select +0 gear and forge it to +1. This unlocks First Bridle on the normal level curve. Returning characters keep the original quest chain, active skills and earned points.

Every level grants five points. Open **C** on foot to preview attributes, inspect stat breakdowns and confirm. Refunding spent points costs 25 gold. **K** shows the next rank and costs for five active and four passive skills. Both cap at rank 10. Auto skill selections follow your saved character.

Select an item in **B** to compare or enhance it. Each attempt consumes the displayed gold and ingredients. The first two upgrades always succeed. Failed attempts to +3 or +4 keep the level, +5 or +6 lose one level, and **+7 through +10 permanently destroy the item on failure**. The last four require explicit confirmation. Stones come from hunts, iron from Ironwood and Starlight from the Titan or rare elite drops. The Quartermaster sells all three.

Visit the Quartermaster for supplies. Regular potions cost 5 Gold and heal 60 HP. Greater potions cost 12 Gold and heal 130 HP. Both share a four-second cooldown. Leather Armor costs 25 Gold and equips automatically if your armor slot is empty. A level 2 weapon for your class costs 40 Gold.

Follow the road east through Verdant Meadow and Ironwood Plains. After flight training, stock six regular potions, buy supplies at the Quartermaster or defeat Ironhide elites for War Preparations. The original campaign on legacy saves still scouts the Sanctum arch. Enter Titan’s Sanctum on foot at level 7 or above with the Trial active. Step out of the red circle before the blast. The Titan resets when the last eligible fighter leaves.

| Input | Action |
| --- | --- |
| WASD, Shift | Turn and move relative to the camera, sprint or boost |
| Mouse, drag or arrow keys, mouse wheel | Look, zoom |
| Left Alt or Backquote | Release the cursor and close the active panel, or return to mouse look |
| F | Summon or dismiss a mount, including midair flight |
| Space, C | Jump or climb, descend in flight |
| C, K | Character & Equip on foot, Skills |
| Hold Q or E | Turn left or right, mounted or on foot |
| Click | Follow the quest card, walk to terrain, select a monster or open a rider’s menu |
| Tab, Esc | Cycle hostiles, clear selection |
| R or the sword button | Chain three class attacks or strike from a permanent flyer |
| 1–5 | Use class techniques in the order listed above |
| G, T while riding | Mount skills on owned mounts. Shift + G gathers crystals |
| G, H or 6 | Gather a crystal with G or drink a potion with H or 6 |
| L, tap E | Collect pending loot with L or interact with a nearby NPC or portal with E |
| Z, Esc | Toggle Auto with Z or stop it with Esc |
| V | Mount collection, previews and riding |
| O | Open Social |
| B / I, J, M, Esc | Inventory and crafting, journal, map, settings or close |
| Enter | Open or send realm chat |
| Alt + H | Toggle Movie Mode |

Use **/w Name message** or select a rider and open Whisper. Tap an incoming sender or use **/r message** to reply. Online whispers show **Sending…** until the recipient's client acknowledges them. Tap a failed row to retry.

On desktop, mouse look starts when gameplay begins or on the first mouse click in the world or movement key if the browser needs a gesture. Locked clicks aim at the centre dot. Tap **Left Alt** or **Backquote** to use the HUD or click anywhere in the world, then tap it again to lock. Opening a panel releases the cursor automatically.

Press **S** to turn toward the camera. Releasing movement keeps the last heading. **Q/E** and mouse drag orbit the stationary hero or hovering dragon. A ground click sets a destination and WASD cancels it. On Skywing, combine **Shift** with **Space** to power climb or **C** to dive.

The compass lights up amber while **AUTO** is on. Tap the status ribbon below the target to cancel hunting or navigation. Use the gear next to **AUTO** to configure movement, basic combos, individual skills, looting and potion use. Settings persist in this browser. Auto drinks below 55% HP by default, adjustable from 25% to 80%. Manual movement, a jump or a manual skill pauses Auto for 1.2 seconds. Click-to-move keeps priority until arrival. Guided travel cancels on takeover. To fight the Titan with Auto, enable it inside the arena.

Click another rider to invite them or send a friend request. **O** opens Party, Friends and Requests. Requests expire after 30 seconds. Only acceptance confirms membership. Mira and Bram are patrol NPCs. Only connected players can receive invitations. Online friends persist in the realm database and parties last for the session.

The online counter shows **…** while joining the private realm. Once Presence confirms your character, it counts you and each distinct remote character seen through Presence or Broadcast. All open-world regions share one overworld. Stationary players answer new arrivals immediately and broadcast their position every two seconds. **Menu → Settings → Connection Diagnostics** shows the backend, channel, subscription state, last error, self tracking and nearby visible players. **Reconnect Realtime** rejoins without reloading the game.

Touch controls provide a movement stick, climb and descend buttons, drag to look and tappable actions. The desktop layout is recommended for chat and the full set of shortcuts.

## Loading and performance

The inline splash measures client files before character entry. The download percentage uses completed resource bodies against the byte manifest. Overall progress reserves the last 25% for shader preparation, terrain and realm connection. The speed estimate uses encoded network bytes and skips cache hits. HTML, the manifest itself and live realm messages are outside the game file total. A retry button appears on startup errors.

The production build writes `dist/loading-manifest.json` from emitted assets. The development endpoint `/api/loading-manifest` measures Vite’s transformed modules, including the development client and inline source maps. Development transfers are larger.

Assassin fights around 3 blocks from an enemy. Shadow Step closes gaps of up to 11 blocks. Phantom Veil lasts 8 seconds with +30% movement speed, +25% critical chance, 20% evasion and healing. Manual control breaks forced movement during Crimson Eclipse. Auto changes direction when pursuit stalls for a second.

## Architecture

- `src/world/land.ts` defines the seeded terrain, landmark footprints and movement surface. The playable square spans 600 by 600 metres. The outer mountains extend past the movement boundary.
- `src/world/scenery.ts` batches exposed faces into 30-metre chunks at three resolutions. It streams replacements as the camera moves. Water, sky, motes, directional shadows and clouds live in `sky.ts`. Articulated rider and dragon meshes live in `models.ts`.
- `src/game.ts` owns movement, stamina, health, cooldowns, assists, gathering, crafting, death and quest rewards. `server/realm.ts` applies input at 40 Hz, sends nearby state at 20 Hz and shares chat across the realm. `src/link.ts` uses short-lived movement prediction for the local display.
- `src/questNavigator.ts` steers through road nodes, controls mounted approaches and hands off to Auto-Assist only for normal hunts. Navigation is transient.
- `src/ui` contains the illustrated action icons, HUD and map drawn from the terrain grid. Fonts and art are local.
- Character progress lives in `.realm/characters.sqlite` by default. Set `REALM_DIR` to select a different directory. Browser storage holds a guest identifier for that origin. Changing browser profiles, clearing storage or changing ports can result in a different character. Level, XP, quest progress, gold, crystals, potions and blade rank persist. Story version 2 retains inventory, maps legacy objectives to the new progression by level and clears obsolete partial objective counts. Login starts in Sanctuary Haven. Position, health, combat state and temporary world changes reset.
- If the first connection fails, the client starts an independent solo simulation. Its save stays in that browser. Solo and server saves are separate. An established online session attempts to reconnect after a disconnect.

## Verification

| Command | Purpose |
| --- | --- |
| `npm run build` | Strict TypeScript checks and optimized Vite assets |
| `npm run preview` | Run the built assets with the local realm |
| `npm test` | Simulation checks and two WebSocket connections using a temporary database |
| `npm run playtest` | Build, launch an isolated local preview, and drive an installed Chrome with Playwright |
| `node tests/online.mjs --continuity` | Delay Supabase hydration and compare the first ten seconds of rendered rider positions with the saved Frostveil checkpoint |
| `node tests/online.mjs --dock` | Check the riding dock, camera zoom, and quest journal at three screen sizes |
| `node tests/online.mjs --receipts` | Load a finished Frostveil hunt, then check all 20 field reward dialogs and their OK buttons |
| `node tests/online.mjs --cinema` | Delay a 5/6 Frostveil checkpoint until the last kill, verify payout in PostgreSQL, measure walking and riding controls, hide and restore UI, and interrupt a hidden tab’s socket at five screen sizes |
| `node tests/online.mjs --ridge --profile` | Profile 20 seconds of combat per eastern region. Samples list draw calls, triangles, JS heap bytes and live WebGL buffers, followed by P95 and maximum frame times in ms |
| `node tests/navigation.mjs` | After building, check NPCs, manual override, hunting and safe boss staging in Chrome |
| `npm run playtest:shadow` | Build, check the splash and Assassin combat in Chrome, capture illustrated HUD cards and compare GPU object counts |
| `node tests/download.mjs` | With dev on port 5174, compare Chrome resource bytes with the dev manifest and verify built file sizes |
| `npm run playtest:ascension` | Exercise the showcase, costly crafting, permanent bag expansion and four connected heroes with +10 weapons in Chrome |
| `npm run playtest:progression` | Build and test Chrome desktop, touch and portrait panels, tutorials, mount poses, forge risks and saves in a temporary realm |
| `npm run playtest:heroes` | Build and test creation, combat, Stables, First Bridle, all ten mounts and WebGL resource counts in Chrome |
| `npm run playtest:creatures` | After building, check the LAN preview, monster lifecycle, combat and touch controls in Chrome |
| `npm run playtest:shop` | Test Gold and slot limits, a 96-item bag, both grids, cancellation, SQLite rollback and purchases through reload on SQLite and the Supabase fixture. Screenshots go to `playtest/quartermaster-<width>-<screen>.png` |
| `npm run playtest:hud` | Check combat control spacing, keyboard lift, themed panels and 10 seconds of combat per viewport in Chrome using the local Supabase fixture |
| `npm run playtest:online -- --ridge` | Check the completed tracker, maps, combat frame rate and HTTP activity in every new region |
| `npm run playtest:online -- --presence` | Check private joins, two idle characters at the same spawn, desktop and touch selection, Settings, token refresh and recovery after a dropped socket in a local Chrome fixture |
| `node tests/gearShots.mjs` | Capture the four class silhouettes, bow draw and release, and combat effects in Chrome at 1280×720 and 844×390 |
| `node tests/online.mjs --equipment` | Check class restrictions, set activation, status, merchant layout and field combat feedback with the local Supabase fixture |
| `node tests/online.mjs --hud --geared --no-energy-saver` | Measure desktop Archer and landscape touch Mage combat with full Rare gear in a disposable Chrome profile |
| `npm run format` | Format TypeScript, CSS and tests |

The browser test captures PNGs in `playtest/`, records a short frame-rate sample, and checks Warrior controls, target selection, social actions, combat XP, missing crafting materials, chat, flight, a level-up and save restoration. Mobile checks emulate touch and viewport size in desktop Chrome. Hardware performance varies.

### HUD layout checks

`src/ui/windreach.css` defines the shared materials, typography, controls and panel treatments. `src/ui/lanes.css` positions the HUD inside the safe area. Add world interactions to `#prompts` and navigation or combat status to `#guidance`. Keep independent controls in normal flow within their lane.

Run `npm run playtest:hud` with Chrome installed. The test seeds a local Ironwood encounter, party, crystal and pending loot, then activates AUTO through the UI. It checks viewport bounds and intersections between independent controls, including children of composite panels. It also checks both halves of AUTO and the flight ring, opens the drawer and game panels, and measures combat while tracking HTTP requests. Captures use `playtest/hud-<width>-<screen>.png` at widths 1280, 915, 844, 740 and 390. For a layout-only iteration, run `npm run playtest:hud -- --layout-only` to skip the timed sample.

## Scope

This is a single-process guest realm for local development and playtesting. Public deployment needs persistent account authentication, production hosting, capacity testing and operational controls. SQLite is local to the server. The requested Supabase, three-mesh-bvh and postprocessing packages are installed. The runtime currently uses SQLite, heightfield collision and WebGL rendering with custom shaders and HDR bloom. Static hosting of `dist/` alone provides solo play unless a compatible realm endpoint is also hosted.

See [motion, skill timing and profiling](MOTION.md) for flight controls, visual effects and the benchmark route.
