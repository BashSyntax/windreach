# Windreach motion and combat

## Creature and touch verification

Run `npm run build` followed by `npm run playtest:creatures`. Tests use a temporary LAN preview and SQLite database, a wolf approach, an assisted meadow fight and touch emulation with a device scale factor of 2. Screenshots in `playtest/` show the creature phases and touch controls. Mobile verification includes a simulated missing fullscreen API, joystick sprint, camera drag, pinch, quest interaction, simultaneous climb and boost, descent and control bounds.

| Chrome scene on Apple M3 Pro | Mean FPS | Mean draws | Peak draws |
| --- | ---: | ---: | ---: |
| 1280 × 720 desktop combat | 60.00 | 325 | 337 |
| 844 × 390 emulated mobile boost | 60.00 | 372 | 415 |

These are the last samples of 297 and 191 rendered frames respectively. Earlier touch boost samples ranged from 55.18 to 57.61 FPS. Browser emulation does not measure phone GPU load, heat or actual Wi-Fi latency.

The realm owns strike and damage timing. Normal enemies wind up for 380 ms, Ironhide for 450 ms and the Titan shows a 1.25 second dodge warning. The 160 ms strike leads into 300 ms recovery. Basic hits produce a visual flinch. Charge and Earthshatter can interrupt ordinary monsters once per four-second poise window. The client animates one rigidly skinned mesh per creature, excludes defeated models from selection immediately and reuses them after the 900 ms collapse and fade. At 40 Hz the level-matched melee and charge tests took 5.18–7.13 seconds across levels 1–6, with two or three hits received per fight.

## Controls and tuning

Hold W and tilt the camera down to dive. Pull up to trade speed for lift. Shift accelerates in flight and sprints on foot. On touch, pushing the movement stick to its limit engages boost. Space and C override camera pitch. F works midair. The Settings menu offers reduced motion and flashes, including reduced bloom intensity on skills, no hit-stop or shake, and no boost lines.

The server still owns movement at 40 Hz. The client predicts up to 50 ms and blends the displayed pose. Velocity, boost energy, jump anticipation and the consecutive hit counter are transient. The combo resets after 850 ms. The final 35% of a swing accepts one queued follow-up. The third hit deals 150% damage and staggers the target.

## Facing and flight

The client sends a camera basis and normalized movement intent. The realm retains a separate actor heading, turning at up to 15 rad/s on foot and 5.6 rad/s mounted. It brakes during a reversal and applies thrust along the new heading. Keyboard, touch and destination steering use the same controller. The minimap arrow tracks the actor and the compass tracks the camera.

The procedural mount integrates a continuous wing phase. Vertical velocity blends lift, pitch and dive. Boost starts with a 220 ms stroke and a burst at 115 ms, then settles into a swept glide. Shoulder, elbow and tip phases lag in sequence. The wind system reuses three rings and a 48-point spark buffer. Reduced motion suppresses the burst, air wash, camera impulse and speed overlay. Run `node tests/flight.mjs` after the build to capture the dedicated Chrome flight route.

## Motion

The rider has hip and shoulder counter-rotation, knees, elbows, head aim, a weapon pivot, breathing, spring-driven cape segments, stride dust, jump compression and landing recovery. Continuous weights blend airborne, dash, sprint and saddle poses. The wing joints use asymmetric beats and delayed membrane motion. A six-joint neck and segmented tail respond to banking. Diving and fast cruising transition to glide. The camera spring controls follow distance and terrain clipping shortens it. Speed affects FOV, horizon roll, edge streaks and the two wingtip trails.

## Ability cues

Damage is resolved by the realm. Timings below are nominal and round up to the next simulation tick. The client samples the moving guard and tip to build the sword ribbon. Hit-stop lasts 25, 30 and 50 ms across the three combo hits.

| Key | Ability | Impact | Main cue |
| --- | --- | --- | --- |
| R | Basic Attack | 180 / 150 / 280 ms | Two diagonal cuts, then an overhead cleave |
| 1 | Whirlwind Cleave | 100 / 280 / 460 ms | Circular steel and gold sweep |
| 2 | Vanguard Charge | During the 325 ms rush | Air cone and skid dust |
| 3 | Earthshatter Leap | Landing after at least 650 ms | Rock burst and ground fractures |
| 4 | Warlord’s Roar | Immediate, lasts 8 s | Crimson pressure rings and raised sword |
| 5 | Execution Cross | 140 / 290 ms, wave from 470 ms | Crossing cuts and traveling vertical wave |
| F | Skywing | Immediate | Gold ring and wing beats |
| Mounted R | Fire breath | 180 ms | Jaw-mounted flame and embers |

The shared effect system uses an HDR luminance gate in postprocessing, with bloom concentrated on bright shader values. Selection is by brightness, so exceptionally bright highlights can bloom too. The pool holds 16 overlapping effects, 30 instanced shards per effect, 16 reusable damage canvases, two point lights, three dash poses and two 40-sample wing ribbons. At saturation the oldest slot is recycled. Heavier confirmed impacts freeze the local presentation for 44 ms while simulation, UI, sound and network traffic continue.

## Reproduce

Run `npm test`, then `npm run build`. Run `node tests/motion.mjs` for three passes through the movement and combat route, or `node tests/motion.mjs shots` for a screenshot pass. Run `npm run playtest` for the separate quest, save, chat and viewport checks. Tests use an isolated local realm. Frame statistics use browser animation timestamps for rendered frames and count WebGL draw commands including shadows and post-processing. Screenshots are taken separately from benchmark runs.

## Skill inventory

The project contained none of the requested skill directories. The following installed folders were found under `~/.agents/skills`. The relevant guides used were game-feel, camera-systems, shader-programming, performance-optimization, physics-tuning, game-loop, game-visuals, audio-design, mmorpg-combat-abilities, mmorpg-online-foundations, mmorpg-browser-playtest, web-game-playtest, threejs-scene-setup and threejs-materials-lighting. The reference guides ref-effekseer, ref-ozz-animation, threejs-gltf-loading and pixelfx informed effect layering and rig review. The project uses its procedural rig and native shaders without external animation runtimes. Codebase-memory had no index for this workspace, so inspection used the source files directly.

```text
ai-behavior-trees-utility-ai
audio-design
bevy-ecs
camera-systems
card-game
codebase-memory
create-game-assets
defold-core
dialogue-systems
ebitengine-game
fps-shooter
game-ai
game-docs
game-feel
game-jam
game-loop
game-ui-ux
game-visuals
godot-2d-movement
godot-3d-essentials
godot-animation
godot-audio
godot-csharp
godot-export
godot-gdscript
godot-gdscript-headless-testing
godot-multiplayer
godot-nodes-scenes
godot-physics
godot-resources
godot-shaders
godot-signals-groups
godot-tilemap
godot-ui-control
input-systems
itch-publish
level-design
love2d-core
mmorpg-browser-playtest
mmorpg-character-design
mmorpg-combat-abilities
mmorpg-content-progression
mmorpg-online-foundations
mmorpg-pixel-art-direction
mmorpg-pixel-router
mmorpg-sprite-pipeline
mmorpg-ui-controls
opengame
performance-optimization
phaser-arcade-physics
phaser-core
physics-tuning
pixel-world-cartographer
pixelfx
pixijs-rendering
platformer
procedural-gen
prototype-fast
puzzle
pygame-core
ref-effekseer
ref-fast-noise-lite
ref-godot-voxel
ref-img2threejs
ref-joltphysics
ref-just-add-z
ref-material-maker
ref-meshoptimizer
ref-ozz-animation
ref-recast-navigation
ref-terrain3d
ref-wickedengine
roblox-characters
roblox-datastores
roblox-luau
roblox-networking
roblox-physics
roblox-simulator-economy
roblox-studio-workflow
roblox-ui
roguelike
router
rpg
save-systems
shader-programming
steam-publish
survival-crafting
threejs-gltf-loading
threejs-materials-lighting
threejs-scene-setup
tower-defense
unity-animation
unity-build-pipeline
unity-build-size
unity-csharp-scripting
unity-input-system
unity-navmesh
unity-physics
unity-scriptableobjects
unity-tilemap-2d
unreal-behavior-trees
unreal-blueprints
unreal-cpp-gameplay
unreal-enhanced-input
unreal-niagara
unreal-packaging
visual-novel
web-game-playtest
```

## Plains and Sanctum verification

Three 1280 × 720 production runs in headless Chrome on Apple M3 Pro with ANGLE Metal. A blank tab also delivered 30 Hz. The combat route sprints east from Haven into the meadow before using Warrior abilities.

| Scene | FPS across three passes | Mean draws per frame | Peak draws | Worst p95 interval |
| --- | --- | --- | ---: | ---: |
| Idle | 30 / 30 / 30 | 330 / 327 / 328 | 331 | 33.4 ms |
| Flight | 29.55 / 30 / 30 | 361 / 361 / 359 | 432 | 33.4 ms |
| Combat | 30 / 30 / 30 | 323 / 321 / 322 | 440 | 33.4 ms |

A separate uncapped pass submitted 415 FPS idle, 398 in flight and 387 in combat. The worst p95 frame interval was 4.2 ms with frame limiting and GPU vsync disabled. This measures submission headroom. A sustained 60 Hz display cadence remains unverified.

The browser checks use a fresh rider for town and meadow play and a separate prepared level 7 save for the Titan warning and Auto-Potion. The simulation suite covers the full progression and both War Preparations routes, plus a level 7 victory against the full-health Titan with quest equipment.

## Earlier free-facing movement verification

Headless Chrome on Apple M3 Pro at 1280 × 720 reported a 60 Hz blank-tab baseline in this session. Three production runs used the same timed route, with screenshots captured separately.

| Scene | FPS by run | Mean draws by run | Peak draws | Worst p95 frame interval |
| --- | --- | --- | ---: | ---: |
| Idle | 60 / 60 / 60 | 327 / 325 / 326 | 328 | 16.8 ms |
| Flight | 58.42 / 60 / 60 | 373 / 373 / 373 | 430 | 16.8 ms |
| Combat | 60 / 60 / 60 | 317 / 312 / 313 | 422 | 16.8 ms |

The first flight run dropped frames. The peak flight draw count stayed within the previous Warrior run's 432 draws. The dedicated flight test checks snapshot headings after arrival and idle orbit, then captures the bank, boost, climb, dive and recovery. A separate 1,200-frame rig test cycles 20 launches and checks disposal of the wind materials and geometry. These checks do not establish long-session GPU memory usage.

## Earlier Warrior verification

Headless Chrome at 1280 × 720 on Apple M3 Pro provided 30 Hz even on a blank page. Across three runs the game averaged 30 FPS idle, 29.55–30 in flight and 30 in combat. Frame intervals at the 95th percentile were 33.4 ms. Average draws were 325–327, 365–367 and 309–316 respectively, peaking at 432. In a separate run with Chrome frame limiting and GPU vsync disabled (`node tests/motion.mjs --uncapped`), the client submitted 348, 346 and 336 frames per second respectively. This indicates rendering headroom. It cannot verify display cadence at 60 Hz.

## Earlier measurements before the Warrior update

The local production build was exercised three times at 1280 × 720 in headless Chrome on Apple M3 Pro using ANGLE Metal. The initial scene had 1.25 seconds to settle. The movement segment included walking, jumping, mounting midair, boost, breath and dismount. Combat used keys 1 through 5 against thornlings. Mean draws are rounded for each run. P95 is the worst of the three 95th-percentile frame intervals. Runs use timed inputs, so exact positions, enemy counts and particles vary.

| Scene | Baseline FPS | Final FPS | Baseline mean draws | Final mean draws | Peak draws after | P95 after |
| --- | --- | --- | --- | --- | ---: | ---: |
| Idle | 60 / 60 / 60 | 60 / 60 / 60 | 377 / 376 / 375 | 319 / 318 / 317 | 320 | 16.8 ms |
| Flight | 57.99 / 60 / 60 | 58.64 / 60 / 60 | 431 / 430 / 428 | 370 / 370 / 369 | 426 | 16.8 ms |
| Combat | 60 / 60 / 60 | 60 / 60 / 60 | 373 / 367 / 368 | 309 / 297 / 301 | 386 | 16.8 ms |

The first flight pass missed the 60 FPS target. These short tests measure delivered frame cadence and WebGL draw submissions. They do not establish a guaranteed frame rate, GPU execution time, a leak-free long session or performance on a mobile GPU. Pool tests verify bounded reuse and disposal of test geometry and material handles. World streaming and joining actors can still create Three.js objects.
