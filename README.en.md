<p align="right"><a href="README.md">简体中文</a> · <strong>English</strong></p>

# Ember Quay · 余烬港

**One Wi-Fi network, one invite link, five minutes to settle the score.**

Ember Quay is a free, open-source first-person arena shooter. **The host installs the Windows app, and friends on the same LAN join straight from their browser.** Each match supports up to 4 human players plus 0–10 configurable AI bots in Free-For-All combat where everyone is a rival.

**[Download Windows Release · v1.4.3](https://github.com/Denis-Tang/EmberQuay/releases/download/v1.4.3/EmberQuay-Setup-1.4.3.exe)** · [Play with Friends](#play-with-friends) · [Six Arenas](#six-arenas) · [Latest Release & Notes](https://github.com/Denis-Tang/EmberQuay/releases/latest)

![Arc Undercity in-game view with a power stack beneath a skyway and neon reflected in the street](docs/images/arc-undercity.webp)

## What's New in 1.4.3?

New AK recordings give rifle shots a crisper sound. During bursts, each shot fades sooner so nearby footsteps are easier to hear.

### Highlights from 1.4.2

Press 2 to draw your pistol and Q to switch back. Find new landmarks across all six arenas, judge distance by footsteps and listen for sounds muffled by thick walls. Update together before playing over LAN.

### Highlights from 1.4.1

The camera is steadier when you run. Switch between English and Chinese in the game and desktop menus. In the lobby, read release notes, check for updates, or turn off automatic downloads and installs on exit.

### Highlights from 1.4.0

- **Pick how tough your opponents are.** Choose from three AI difficulty tiers in both Solo and LAN matches — or dial bots down to 0 for solo map practice or pure friend duels.
- **New landmarks across all six arenas.** Pick your agent look right in the 3D lobby, then drop in with reworked first-person hand animations, butterfly knife inspect flourishes, and skin-matched kill-finisher VFX.
- **Start every match with full ammo.** Switching maps or replaying resets magazines and reserves, while mid-match weapon swaps, pauses, and reconnects preserve remaining ammo. Rapid multi-kills also cut unnecessary particle draws.

The stable release includes everything from `1.4.1-preview.17`. Stable and Preview install and update independently; Preview players who want to move to Stable can use the installer linked above.

## Play with Friends

**Got an invite link?** Open it in Chrome or Edge on your computer, enter a nickname, and click **Join Match**. No download or installation required.

Want to host? Connect everyone to the same local network over Wi-Fi or Ethernet:

1. In the Windows desktop lobby, choose **LAN Play** → **Host Room**, then click **Open LAN Invite**.
2. Click **Copy Link** and send it to friends. If your PC has multiple networks and friends can't reach the link, click **Can't Connect?** → **Switch LAN Address** and share the updated link.
3. Choose an arena, bot count, and difficulty, then click **Start Match**.

No need to wait for a full lobby — friends can drop in mid-match whenever a seat is open. The host can set a room password or switch maps directly without making friends reopen the invite link.

**Friends on thin-and-light laptops?** Let the strongest PC host. In **Host-Rendered** mode, the host machine renders each player's own first-person perspective and streams it over LAN to their browser, so guest devices don't need to render the 3D scene locally. The game never captures your desktop or microphone.

## Come Back at the Final Second

Matches run for up to **5 minutes**, or end early when someone reaches **30 eliminations**. When time expires, players are ranked by eliminations, with fewer deaths breaking ties. Respawns take roughly 2 seconds — no sitting out rounds.

- **Great solo, too.** Want to learn the lanes first? Click **Start Match** in Solo mode to spar against 6 AI bots by default (fully playable offline).
- **Take another angle.** In Arc Undercity, jump up to the service deck below the power stack or flank through the substations.
- **Build your own loadout.** Open **Loadout** or launch the **3D Armory Showcase** to customize gloves, rifles, snipers, and butterfly knife finishes. Cosmetics never alter gameplay stats. Crosshair, sensitivity, and keybindings are all customizable; live **中文 / English** interface switching is available in [Preview builds](https://github.com/Denis-Tang/EmberQuay/releases).

## Six Arenas

| Arc Undercity · 弧光下城 | Tideworks · 夜汐机厅 |
| :--- | :--- |
| ![First-person view down the wet eastern alley in Arc Undercity](docs/images/undercity-lane.webp) | ![The amber turbine between two pump houses in Tideworks](docs/images/tideworks.webp) |
| Cut through a substation to reach the street beneath the skyway. | Pass beneath the turbine, then climb the bridge or spring an ambush from below. |
| **Ember Quay · 余烬港** | **Sky Bloom · 云端温室** |
| ![Ember Quay stone walkway beneath laundry lines toward the clocktower plaza](docs/images/ember-quay-square.jpg) | ![Sky Bloom glass conservatory dome with giant blossoms and curved walkways](docs/images/garden-vista.png) |
| Step through the stone arch into a sunlit clocktower square. | Circle the curved floral galleries beneath the glass conservatory dome. |
| **Frost Peak · 雪岭观测站** | **Red Mesa · 赤岩遗迹** |
| ![Frost Peak radio telescope framed by snow peaks and orange observatory pods](docs/images/ridge-vista.png) | ![Red Mesa sandstone arches and sundial plaza in a canyon](docs/images/ruins-vista.png) |
| Push past the orange observatory pods beneath the radio telescope. | Traverse red sandstone cloisters into the canyon's sundial plaza. |

## The Math Behind the Maps Is Open Source Too

**Why was the grass in Sky Bloom trimmed shorter?**

In early builds of Sky Bloom, grass atop the flower beds blocked players' sightlines without blocking bullets. We evaluated both standing and crouched sightlines against visual occlusion and collision hulls — keeping the planter layout intact while trimming the foliage down so vision and hitboxes agree.

You can use the same toolkit to design your own arenas. It computes traversal times between zones, identifies unavoidable choke points, and simulates matches at varying player counts to measure time-to-first-contact after respawn. Carve a new side alley, regenerate the heatmap, and watch how traffic redistributes across congested junctions.

**[Read the Modeling Methodology & Arena Comparison](docs/FFA.md)** · [Simulation Source](scripts/model-ffa.mjs) · [Automated Map Gate Checks](scripts/gate-ffa.mjs)

## Player Guide

<details>
<summary><strong>Installation & System Requirements</strong></summary>

Hosts and solo players need 64-bit Windows 10 or 11 and a WebGL 2–capable GPU. Download `EmberQuay-Setup-<version>.exe` from the [Releases page](https://github.com/Denis-Tang/EmberQuay/releases/latest) and run it — no administrator rights required. Because the installer is currently unsigned, Windows SmartScreen may show a warning; verify the download source before continuing.

On first launch, Ember Quay automatically calibrates graphics quality. The desktop app checks for updates in the background and lets you restart to apply them from the menu or install automatically on exit.

</details>

<details>
<summary><strong>Default Controls</strong></summary>

Mouse controls look once deployed. Press `Esc` to open the menu and release the pointer.

| Action | Default Binding |
| --- | --- |
| Move, Sprint, Jump, Crouch | `W` `A` `S` `D`, Left `Shift`, `Space`, Hold `C` |
| Crouch-Jump onto Crates | Jump forward from standing, hold `C` on takeoff or ascent, and release once landed. Crouching before jumping adds no extra clearance. |
| Fire / Slash, Aim / Scope / Heavy Stab | Left Mouse Button, Right Mouse Button |
| Primary Weapon, Balisong, Last Weapon | `1`, `3`, `Q`, or Mouse Wheel |
| Reload, Inspect | `R`, `F` |
| Loadout & Cosmetics, Scoreboard | `B`, Hold `Tab` |

Customize keybindings, sensitivity, crosshair, graphics quality, frame rate, and volume in **Settings**. In [Preview builds](https://github.com/Denis-Tang/EmberQuay/releases), you can also switch interface language anytime via the top-bar `中文 / EN` toggle, in **Settings**, or with `?lang=en` / `?lang=zh`. All preferences save automatically.

</details>

<details>
<summary><strong>Can't Connect, or Feeling Camera Latency?</strong></summary>

Share invite links only on trusted local networks — never expose room ports to the public internet. If friends cannot open the link, confirm the host picked the right network adapter and that Windows Firewall allows access on **Private networks**. Guest or campus Wi-Fi often enables client isolation, preventing direct LAN connections.

Host-Rendered streaming dynamically adapts quality per guest up to 2560 × 1440 (guests can inspect live resolution and FPS in the bottom-right corner). Wired Ethernet is recommended for the host.

Video streaming adds a small amount of input latency. If a guest's PC supports WebGL 2, they can switch **Render Mode** to **Local Render** in Settings. If video negotiation fails, the client automatically falls back to local rendering while keeping the player's seat. Refresh the invite page to retry host rendering.

</details>

<details>
<summary><strong>Local Data & Bug Reports</strong></summary>

Desktop data lives in `%APPDATA%\Ember Quay` and is preserved across uninstalls/upgrades. On the host PC, `friends.json` stores guest nicknames and stats, while `room-settings.json` stores room preferences.

Report bugs or feedback on [GitHub Issues](https://github.com/Denis-Tang/EmberQuay/issues). Please do not upload the data folder or JSON files verbatim; if sharing logs, excerpt relevant lines from `logs\main.log` and redact nicknames, IP addresses, and personal paths.

</details>

<details>
<summary><strong>Run from Source or Reproduce the Arena Model</strong></summary>

Friends joining via an invite link don't need any dev tools. To run from source, install [Git](https://git-scm.com/) and [Node.js](https://nodejs.org/) 22 or newer:

```bash
git clone https://github.com/Denis-Tang/EmberQuay.git
cd EmberQuay
npm ci
npm run dev
```

Open <http://127.0.0.1:4173/> in Chrome or Edge (on Preview builds, append `?lang=en` to boot straight into English). On Windows with Node.js installed, you can also double-click `Start-Game.cmd`. When hosting via `Start-LAN.cmd` or `npm run lan`, every player renders locally.

After installing dependencies, run `npm run model:ffa` from the repository root and open the generated `index.html` to explore interactive arena heatmaps. Run `npm run gate:ffa` to validate all official maps.

[Development Guide](docs/DEVELOPMENT.md) · [Windows Desktop App](desktop/README.md) · [Release Notes](RELEASE_NOTES.md)

</details>

## License & Credits

Original source code, documentation, and art are licensed under [Apache License 2.0](LICENSE). Built with [Three.js](https://threejs.org/), [Vite](https://vite.dev/), [ws](https://github.com/websockets/ws), and [Electron](https://www.electronjs.org/). Character meshes are adapted from [MakeHuman](http://www.makehumancommunity.org/) (CC0 1.0). See [NOTICE](NOTICE) for third-party licenses and attributions.
