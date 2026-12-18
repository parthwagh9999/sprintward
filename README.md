# SprintWard — Context-Aware Focus Timer & Site Shield

> A joyful focus timer in your toolbar that automatically shields distracting sites ONLY while you're in a focus sprint.

**Manifest V3 (`v1.0.0`)** · Local-First · Zero Login · Zero Tracking

![SprintWard Preview](docs/preview.png)

## What It Can Do (Screenshots)

| 1. Intention & Presets | 2. Active Focus Countdown |
| :---: | :---: |
| ![1. Intention & Presets](docs/01-overview.png)<br>_Declare sprint goal, pick Pomodoro intervals, and review 7-day focus bars._ | ![2. Active Focus Countdown](docs/02-action.png)<br>_Live sprint clock running with blocked distracting domain chips._ |

| 3. Mindful Shield Page | 4. Session Reset |
| :---: | :---: |
| ![3. Mindful Shield Page](docs/03-controls.png)<br>_Intercepts blocked sites displaying your active sprint goal and Peek option._ | ![4. Session Reset](docs/04-result.png)<br>_Pause or reset active sprints cleanly back to baseline._ |

## Overview
Focus timer with live countdown badge that shields distracting sites only while you're sprinting. Built using `Toolbar Action Popup, Background Service Worker` with `chrome.storage.local` persistence and zero external dependencies.

## Features
- Exact end-timestamp + dual `chrome.alarms` (`sw_done` + `sw_tick`) MV3 timer with live toolbar countdown badge and startup reconciliation
- Session-scoped Site Shield blocking distractions during Focus sprints (stays locked on pause, re-blocks automatically when 2-min peek expires)
- Custom Focus/Break durations, 15/3 · 25/5 · 50/10 presets, Skip Break, Quick-Block Current Site, and Clear/Restore controls
- Serene Shield Screen showing your task intention, remaining time, and 2-min Emergency Peek
- Pure Web Audio synthesized marimba chimes via MV3 Offscreen Document (with toggle & test chime)
- Local-timezone 7-day focus sprint history & visible idle auto-pause notice

## Reset & Data Controls
Dedicated recovery and reset actions are built into the UI so you can clear state cleanly at any point:

- `Clear`
- `Reset`
- `Restore Defaults`
- `Clear History`

## Permissions & Privacy
**Permissions declared in `manifest.json`:** `storage, alarms, tabs, notifications, offscreen, idle`

- **`storage`**: Persists user preferences, rules, and local data inside `chrome.storage` without external servers.
- **`alarms`**: Schedules periodic background timers and non-blocking reminders cleanly under Manifest V3.
- **`tabs`**: Reads/manages open browser tabs, URLs, or titles only when performing user-initiated tab actions.
- **`notifications`**: Displays local desktop reminder notifications with interactive action buttons.
- **`offscreen`**: Runs lightweight offscreen DOM/canvas helpers required by Chrome Manifest V3 background workers.
- **`idle`**: Detects system idle or locked states to pause timers or background checks automatically.

- **Host access (`<all_urls>`)**: Used solely for local DOM integration without sending page data off-device.

All data stays inside your browser profile. See [PRIVACY.md](PRIVACY.md).

## Install Locally (Developer Mode)
1. Clone or download this repository:
   ```bash
   git clone https://github.com/parthwagh9999/sprintward.git
   ```
2. Open Chrome and go to `chrome://extensions`.
3. Enable **Developer mode** in the top-right corner.
4. Click **Load unpacked** and select the cloned `sprintward` folder.

## Project Structure
```text
sprintward/
.gitignore
LICENSE.md
PRIVACY.md
README.md
background.js
manifest.json
docs/
  preview.png
  01-overview.png
  02-action.png
  03-controls.png
  04-result.png
icons/
  icon128.png
  icon16.png
  icon48.png
offscreen/
  offscreen.html
  offscreen.js
popup/
  popup.css
  popup.html
  popup.js
shield/
  shield.html
  shield.js
```

## License
Source-Available for **Personal, Non-Commercial Use Only**. See [LICENSE.md](LICENSE.md).
