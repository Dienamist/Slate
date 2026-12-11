# SLATE — Build Spec

> **Working name:** Slate (rename anywhere via `APP_NAME` in `packages/core/src/brand.ts`).
> **What it is:** A notes, lists and tasks system with an e-paper look. It runs as an installable web app on any device (iPad, iMac, laptops) and as an Omarchy plugin. A private GitHub repository holds all the data as Markdown files.
> **Who it is for:** One owner first. Anyone else can use it later by bringing their own GitHub repo and API keys.
> **Read with:** `CLAUDE.md` (operating rules for the build). If the two disagree, `CLAUDE.md` wins on *process* and this file wins on *product*.

---

## 0. Why this exists (read this before every design decision)

The owner hates Notion and Obsidian because they are bulky. Pages nest inside pages, everything is a block, and setup takes longer than the work. The last attempt at this tool (a "ledger" app) fell apart during the build. This spec is deliberately strict about scope, phases and acceptance tests so that doesn't happen again.

**The three laws:**

1. **If I want a list, I get a list.** A list is a spreadsheet grid, not a database page with properties hidden behind clicks.
2. **Two clicks to anything.** Five top-level sections, no nesting deeper than one folder level in the UI.
3. **It forces the work.** Every day starts with three **SIGNAL** items, and the system nags until they are done.

**Explicitly NOT building (v1):** block editor, pages-inside-pages, templates gallery, graph view, backlinks pane, in-app plugin marketplace, real-time multi-user collaboration, rich embeds, kanban (maybe later), formulas beyond column totals, a mobile phone layout (the iPad and desktop come first; the phone just has to work).

---

## 1. Kickoff gate — STOP before writing code

Claude Code must ask the owner the following questions **in one batch** before Phase 0 starts, and wait for the answers. Do not guess these.

| # | Ask | Why | Default if he says "you pick" |
|---|-----|-----|-------------------------------|
| 1 | **DeepSeek API key(s) for the sub-agent workers**, and how many workers to run in parallel | DeepSeek workers write most of the code (see §13) | 2 workers |
| 2 | **The second Order of Business option.** The brief was cut off after "client lists" | Determines the second Business list | "Engagements" — one row per project or deal, linked to a client |
| 3 | **Which Omarchy theme is active?** If you are running on the Omarchy machine, run `omarchy-theme-current` and read the theme's `colors.toml` yourself instead of asking | Palette source | Bundled "Paper" palette (§6.2) |
| 4 | **GitHub username**, and permission to create two repos with `gh`: `slate` (app code, public) and `slate-notes` (data, **private**) | Hosting and storage | — must ask |
| 5 | **University grade scale** (letter → grade points, percentage bands) | School GPA projection (§5.3). Do not hard-code a scale | Skip GPA view until given |
| 6 | **Primary voice-typing language**: English only, or English and Urdu mixed | Deepgram model and language settings | English |
| 7 | **Day start, quiet hours, time zone** | Signal gate and nag timing | Day starts 05:00, quiet 00:30–05:00, `Asia/Karachi` |

**Key handling rule:** keys are verified with one cheap test call right after they are received, then stored **outside every repo** (see §11). A key that fails the test call is reported back right away. Do not continue past the phase that needs it.

App keys are asked for **at the phase that needs them**, not at kickoff:
- GitHub fine-grained PAT (personal access token: a password scoped to one repo) → Phase 1
- Cloudflare login (`wrangler login`) → Phase 5
- DeepSeek key for the *in-app* AI (can be the same as #1) → Phase 6
- Deepgram key → Phase 7

---

## 2. Architecture at a glance

```
┌────────────────────┐     ┌────────────────────┐     ┌──────────────────────┐
│  iPad (Home Screen │     │  iMac / laptop      │     │  Any other browser   │
│  web app)          │     │  Omarchy 4          │     │  (installable PWA)   │
│  - PWA + service   │     │  - PWA in Chromium  │     │                      │
│    worker          │     │  - Omarchy plugin   │     │                      │
│  - Web Push        │     │    (bar, panel,     │     │                      │
│                    │     │    overlay, service)│     │                      │
└─────────┬──────────┘     └─────────┬──────────┘     └──────────┬───────────┘
          │  read/write Markdown via GitHub REST API (direct, CORS-allowed)   │
          ▼                          ▼                           ▼
   ┌─────────────────────────────────────────────────────────────────────┐
   │  GitHub: private repo `slate-notes`  ← the single source of truth    │
   └─────────────────────────────────────────────────────────────────────┘
          ▲  read-only check every 30 min
          │
   ┌──────┴──────────────────────────────────────────────────────────────┐
   │  Relay — one Cloudflare Worker (free plan), OPTIONAL enhancer         │
   │  - Nag scheduler (cron) + device presence routing                     │
   │  - Web Push sender (VAPID)                                            │
   │  - AI proxy (holds the DeepSeek key, solves CORS)                     │
   │  - Deepgram temporary-token minting                                   │
   │  - D1 (Cloudflare's SQLite) for devices, subscriptions, nag state     │
   └──────────────────────────────────────────────────────────────────────┘
```

**Why a relay at all:** GitHub stores files. It can't wake an iPad with a notification, and it can't run a schedule that knows which device you're using right now. So this one tiny piece has to exist. Everything else is GitHub plus the client.

**Degraded modes, which must all work:**
- *No relay:* the app works fully. Nags are in-app only, plus the Omarchy plugin's own local schedule. AI and voice can run in "direct mode" with keys on the device, where the provider allows browser calls.
- *Offline:* everything reads and writes to the local cache, and changes sync when the device is back online.
- *GitHub down:* the app runs from the cache, and writes queue up.

---

## 3. Tech stack (decided — do not relitigate without a measured reason)

| Layer | Choice | Reason |
|---|---|---|
| Monorepo | **pnpm workspaces** | Small, fast |
| App | **Vite + React 19 + TypeScript (strict)** | Best-known stack for both Claude and DeepSeek workers |
| PWA | `vite-plugin-pwa` (Workbox: Google's service-worker toolkit) | Offline cache, install, push handling |
| State | **Zustand** | Minimal |
| Local DB | **Dexie** over IndexedDB (the browser's built-in database) | Offline cache and write queue |
| Text editor | **CodeMirror 6** with Markdown live-preview decorations | Light, fast on an old iPad, good touch support |
| Grid | **TanStack Table** (headless: logic only, we draw everything) + **TanStack Virtual** (renders only visible rows) | Full control of the e-paper look, handles thousands of rows |
| Dates | `chrono-node` (plain-language dates: "tmrw 5pm") + `date-fns-tz` | Quick-add parsing, time zones |
| Search | **MiniSearch** (local full-text index) | No server |
| Merge | `node-diff3` (3-way text merge) | Conflict handling (§4.4) |
| Validation | **zod** | File formats and AI output |
| Relay | **Cloudflare Worker + D1**, `wrangler` CLI | Free plan, cron included |
| Omarchy | **Quickshell QML plugin** per Omarchy 4 plugin format | Native bar, panel, overlay, service |
| Tests | **Vitest** (unit), **fast-check** (property tests: random inputs to prove round-trips), **Playwright** (Chromium + WebKit), **MSW** (fake GitHub API in tests) | |
| Hosting | **GitHub Pages** from the public `slate` repo | Free. Pages on a *private* repo needs a paid plan, so the app code is public. It contains no secrets |

**No Docker anywhere** (the owner's standing rule: native installs only).

---

## 4. Storage and sync: GitHub as the backend

### 4.1 The data repo `slate-notes` (private)

```
slate-notes/
├── .slate/
│   ├── config.yml          # schema version, time zone, day start, quiet hours, nag ladder
│   └── theme.json          # palette synced from Omarchy (§6.3)
├── signal/
│   └── 2026/
│       └── 2026-12-11.md   # one file per day
├── business/
│   ├── clients.md          # list
│   └── engagements.md      # list (or whatever kickoff Q2 decides)
├── school/
│   ├── courses.md          # list
│   └── deadlines.md        # list
├── tasks/
│   └── tasks.md            # list
├── notes/                  # freeform Markdown, max one sub-folder level in the UI
└── inbox/
    └── 2026-12-11.md       # raw captures (typed and voice), one file per day
```

Every file is readable and editable on github.com or in any text editor. That is a hard requirement: if the app dies, the data is still plain files.

### 4.2 File formats

**Signal file** (`signal/YYYY/YYYY-MM-DD.md`):
```markdown
---
date: 2026-12-11
set_at: 2026-12-11T08:42:10+05:00
set_on: ipad
status: open            # open | done | skipped
skip_reason: null
---
# SIGNAL — Thu 11 Dec 2026

- [ ] **S1** Send the proposal to the client  <!-- id:s1 done_at: -->
- [x] **S2** Finish lab report for the networks course  <!-- id:s2 done_at:2026-12-11T14:05:00+05:00 proof:"submitted on portal" -->
- [ ] **S3** Two hours of deep work on the data engine  <!-- id:s3 done_at: -->
```

**List file** (any `*.md` with `type: list`). The frontmatter holds the schema, and a GitHub-flavoured Markdown table holds the rows. GitHub renders it as a real table on github.com:
```markdown
---
type: list
title: Clients
columns:
  - { key: name,    label: Name,      type: text,     width: 220, pinned: true }
  - { key: company, label: Company,   type: text }
  - { key: stage,   label: Stage,     type: select,   options: [Lead, Talking, Proposal, Active, Paused, Done] }
  - { key: value,   label: Value,     type: currency, currency: PKR }
  - { key: next,    label: Next step, type: text }
  - { key: due,     label: Due,       type: date }
  - { key: phone,   label: Phone,     type: phone }
  - { key: email,   label: Email,     type: email }
views:
  - { name: Active,    filter: "stage in [Proposal, Active]", sort: "due asc" }
  - { name: Follow-up, filter: "due <= today+3",               sort: "due asc" }
---
| id   | name     | company   | stage    | value  | next            | due        | phone | email |
|------|----------|-----------|----------|--------|-----------------|------------|-------|-------|
| k3f9 | Example  | Acme Ltd  | Proposal | 150000 | Send revised PDF | 2026-12-13 |       |       |
```
Rules:
- `id` is a short random ID, hidden in the UI, and never reused.
- Escape `|` as `\|`, and newlines inside a cell as `<br>`.
- Column types: `text, number, currency, date, datetime, select, multiselect, checkbox, url, email, phone, relation` (relation = points to a row ID in another list, shown by that row's first column).
- **Round-trip guarantee:** parse → serialize must produce byte-identical output for any file the app wrote. Enforce this with fast-check property tests. If a hand-edited file isn't canonical, the app normalizes it only on the next real edit, never just by opening it.

**Notes:** plain Markdown with optional frontmatter (`title`, `tags`). Nothing proprietary.

**Inbox:** `- 09:14 [voice|text|ipad|imac] raw text…` lines. The AI's "Sort" action (§8) turns these into real changes and marks each line `→ sorted`.

### 4.3 Sync engine (`packages/core/sync`) — Claude Code owns this personally (not delegated)

- **Auth:** fine-grained PAT, scoped to `slate-notes` only, with Contents read/write and Metadata read. It is stored on the device (§11).
- **Pull:** on start, and then every 60 s while the app is visible, run a conditional `GET /repos/{o}/{r}/git/ref/heads/main` with `If-None-Match` (ETag: a fingerprint the server uses to answer "nothing changed"). If the head changed, fetch the recursive tree, diff the blob SHAs against the cache, and download only the changed blobs. Verify against current GitHub docs that 304 responses don't count toward the rate limit, and log the remaining rate limit in a debug panel.
- **Push:** local edits go to a write queue. After **4 s of idle** (or on blur, page hide or manual sync), batch every pending change into **one commit** through the Git Data API: create blobs → create tree with `base_tree` → create commit → update ref. Commit message: `slate: <summary> [<device>]`, for example `slate: 3 edits in business/clients.md [ipad]`.
- **Non-fast-forward** (another device pushed first): pull, run a 3-way merge per file (§4.4), recommit, retry with backoff (max 5).
- **Base tracking:** keep the last-synced blob for every file in Dexie. It is the merge base.
- **Status line** (bottom of every screen, e-paper-dashboard style): `REFRESHED 13:01 · 0 PENDING` / `OFFLINE · 4 PENDING` / `CONFLICT IN 1 FILE`.

### 4.4 Conflict rules

| File kind | Merge | Same-spot clash |
|---|---|---|
| Notes, inbox | Line-based 3-way merge (diff3) | Keep both versions in Git-style conflict markers, and show a banner with "Keep mine / Keep theirs / Edit" |
| Lists | Row-level merge by `id`, then cell-level merge against the base | Remote wins, and the cell gets a small "conflict" chip with the losing value one tap away |
| Signal | Each item merges independently. `done` beats `open`. Text edits use last-writer-wins | — |
| `.slate/config.yml` | Key-level merge | Remote wins |

Required test: two simulated devices edit offline and reconnect in both orders, across all four file kinds. No data loss.

### 4.5 History ("Time machine")

Every change is already a Git commit, so a per-file **History** view can list commits for that path through the commits API, preview any version, and restore it as a new commit. Undo comes for free.

---

## 5. The product: five sections

Top-level navigation (left rail on desktop, bottom bar on iPad): **TODAY · BUSINESS · SCHOOL · TASKS · NOTES**, plus a global **Capture** button and an **Inbox** badge.

### 5.1 TODAY (home screen)
Card layout, top to bottom:
1. **SIGNAL card**: the three items, big type, red accent (the only colour in the app). Tap to mark done, with an optional one-line "proof". Shows a streak counter.
2. **Day at a glance**: a horizontal timeline of everything due today across all lists, with time markers.
3. **Overdue**: anything past due, grouped by section.
4. **Follow-ups**: client rows where `due` falls within the next 3 days.
5. **Inbox**: count of unsorted captures, plus a "Sort with AI" button.

**Stand mode** (`/stand`): a full-screen, read-only dashboard for the iPad on a stand, like a dedicated e-paper display. It shows Signals, the next deadline and follow-ups, refreshes every 60 s with a partial-refresh flash, and shifts the layout by 1–2 px each hour so nothing burns in. Swipe or tap to exit.

### 5.2 BUSINESS (Order of Business)
- **Clients** list (schema in §4.2).
- **Second list per kickoff Q2.** Default: **Engagements**: `client (relation → Clients), title, type (Project / Retainer / Deal), stage, value, start, due, status, notes`.
- The client row detail opens as a side sheet with that client's engagements and linked tasks. One level, no deeper.

### 5.3 SCHOOL (Order of School)
- **Courses**: `code, title, instructor, credits, section, schedule, room`.
- **Deadlines**: `course (relation), type (Assignment / Quiz / Lab / Mid / Final / Project / Presentation), title, due (datetime), weight %, status (Todo / Doing / Submitted / Graded), score, out of`.
- **Grades view:** weighted percentage per course and a projected semester GPA, using the scale from kickoff Q5. It is hidden until a scale exists, and it states which deadlines are still ungraded so the projection stays honest.

### 5.4 TASKS (General)
- One list: `title, area (Business / School / Life), due, priority (P1–P3), status (Todo / Doing / Done), notes`.
- **Quick-add bar** with plain-language parsing: `call the printer tmrw 5pm #business !1` sets due to tomorrow 17:00, area to Business and priority to P1. Show the parsed chips before saving.

### 5.5 NOTES
- A file list with one optional folder level, and a CodeMirror editor with live preview (headings, checklists, links, bold and italic, code).
- No wiki-links, no backlinks, no graph. Search covers everything.

### 5.6 Lists engine — "Excel, but nicer" (applies to every list)
**Must have:**
- Keyboard grid: arrow keys move, `Enter` / `F2` edits, `Esc` cancels, `Tab` and `Shift+Tab` move across, `⌘/Ctrl+C` / `V` copy and paste **multi-cell ranges as TSV** (tab-separated text, so pasting straight from Excel or Google Sheets works).
- Type into a cell to start editing. Selects show as dropdowns, dates as a small calendar, checkboxes toggle with `Space`.
- Add a row by typing in the bottom "new row" line. Delete with `⌘/Ctrl+Backspace`, with a 5-second undo toast.
- Sort, filter and group by any column. Saved views (in frontmatter). Pinned first column.
- Column header menu: rename, change type, hide, set width, totals footer (sum, average, count, min, max).
- CSV import and export.
- Touch on iPad: tap selects, double-tap edits, long-press opens a row actions sheet, and a horizontal-scroll grid keeps the pinned column fixed.
- 2,000 rows scroll smoothly on the iPad (virtualized).

**Must not have:** formulas, cross-list rollups, a per-row page editor.

### 5.7 Global capture and command palette
- **Capture** (`C`, or the global Omarchy hotkey, or the iPad floating button): one text box plus a hold-to-talk mic. It saves to today's inbox file immediately and never asks "where should this go?".
- **Command palette** (`⌘/Ctrl+K`): jump to anything, run actions ("new client", "mark S2 done", "sort inbox").
- **Search** (`/`): MiniSearch across every file. Results are grouped by section.
- Desktop shortcuts: `g t` Today, `g b` Business, `g s` School, `g k` Tasks, `g n` Notes.

---

## 6. Design system: e-paper ("Paper Kit", `packages/ui`)

Reference mood: dedicated e-ink desk dashboards. Matte off-white paper, black ink, chunky bold monospace headings, thick rounded bezels and card borders, a "REFRESHED AT 13:01" footer, and nothing glossy. Build an original visual language from that mood. Don't copy any product's layout or artwork.

### 6.1 Rules
- **No shadows, no gradients, no blur, no glass.** Depth comes only from 2 px ink borders and inversion.
- **Grayscale is four levels**, like real e-ink panels: `ink` 100 %, `ink-2` ~66 %, `ink-3` ~33 %, `paper`.
- **One accent colour, used only for SIGNAL.** Tri-colour e-paper (black, white, red) is a real panel type, so this stays in character. A "Pure mono" setting removes it.
- **Pressed or active state = inverted** (ink background, paper text). No colour hover states. On desktop, hover is a 1 px dotted underline.
- **Large, readable type** (the owner prefers readability over density): base 18 px on desktop, 19 px on iPad, line-height 1.5. Touch targets are at least 44 px.
- **Card-based layout** over dense multi-column tables. The lists grid is the one exception, and it still sits inside a card.
- **Icons:** an original 1-bit pixel icon set on a 16/24 px grid, as SVG with `shape-rendering: crispEdges`.
- **Images** (if ever shown) get Atkinson dithering (a 1-bit dithering method that looks like e-ink) on the client.

### 6.2 Tokens (bundled default "Paper" palette)
```css
:root {
  --paper:  #E9E7E1;  --ink:   #141414;
  --ink-2:  #4D4C49;  --ink-3: #9A9893;
  --rule:   #141414;  --signal: #B3261E;   /* SIGNAL only */
  --radius-card: 10px; --radius-ctl: 6px; --border: 2px;
  --font-display: "Departure Mono", "JetBrains Mono", monospace;   /* verify licences (both OFL) */
  --font-body:    "IBM Plex Mono", "JetBrains Mono", monospace;
}
[data-mode="night"] { --paper:#121212; --ink:#E6E4DE; --ink-2:#B5B3AD; --ink-3:#5E5D5A; }
```
Fonts are self-hosted and subset. Nothing loads from a font CDN.

### 6.3 Omarchy theme as the palette source
- Omarchy 4 themes define colours in `colors.toml` (semantic keys). **Read the real file on the machine.** Check both `~/.config/omarchy/current/theme/colors.toml` and `~/.local/state/omarchy/current/theme/colors.toml`, and use `omarchy-theme-current`. Map `background → --paper`, `foreground → --ink`, derive `--ink-2/3` by mixing, and map the theme's red to `--signal`.
- If the theme isn't monochrome enough (contrast or saturation outside thresholds), keep the Paper palette and use only the theme's red.
- **Theme sync:** the Omarchy service plugin watches for theme changes and writes `.slate/theme.json` to the notes repo, so the iPad picks up the same palette on its next pull. Settings has a toggle: *Follow Omarchy theme / Paper / Night*.

### 6.4 Texture
- A paper grain overlay: an inline SVG `feTurbulence` noise layer, fixed position, `pointer-events:none`, opacity 0.035–0.06, `mix-blend-mode: multiply` (screen in Night mode). It is **static**, because paper doesn't move.
- Optional faint paper fibre via a second noise layer at a lower frequency. It is off on low-power devices (detected by frame time).

### 6.5 Motion: the e-ink refresh
- No slides or fades. Screen changes use a **partial refresh**: the changed region inverts for one frame (~70 ms), then shows the new content.
- Full-page navigation uses a quick 2-frame flash (ink, then paper, about 120 ms total). Settings offers *Full refresh / Partial only / Off*, and `prefers-reduced-motion` forces Off. Keep every flash subtle and short. Don't use big black strobes.
- Optional **ghosting:** the previous screen fades out at 4 % opacity over 300 ms. Off by default.

### 6.6 Sound: clicky, synthesized, licence-clean
All sounds are generated with the Web Audio API. There are no sample files.

| Event | Sound recipe (starting point, tune by ear) |
|---|---|
| Key press in editor or grid | 2 ms white-noise burst → band-pass ~3.2 kHz, Q 4, very quiet |
| Button or toggle | 6 ms noise burst + 1.2 kHz sine blip, 20 ms decay ("clack") |
| Checkbox done | Two clicks 30 ms apart + low 180 Hz thump |
| SIGNAL item done | Thump + soft two-note bell (sine 880 Hz → 1320 Hz, 400 ms decay) |
| All 3 SIGNALS done | Short three-note ascending bell figure |
| Screen refresh | 10 ms filtered-noise "tsk" |
| Nag (in-app) | Two dry clicks + 600 Hz pulse ×3 |

There is a master volume, a mute toggle, and auto-mute during quiet hours. Unlock the AudioContext on the first user gesture, because iOS requires it.

### 6.7 Build the kit first
Phase 0 ships a `/kit` route showing every component and state in Paper, Night and Pure-mono modes: buttons, inputs, select, date picker, card, grid cell states, toasts, sheet, modal, SIGNAL card, status line, refresh flash and sounds. It gets visual-regression snapshots in Playwright (Chromium + WebKit at iPad size).

---

## 7. SIGNAL: the forcing function

### 7.1 Morning gate
- The first time any device is opened or unlocked after **day start** (default 05:00 local), a **full-screen SIGNAL gate** appears before anything else. In the Omarchy plugin it is the `overlay` kind (§10).
- Three large inputs labelled **SIGNAL 1 / SIGNAL 2 / SIGNAL 3**, with the subtitle: *"What three things actually move the needle today?"*
- Suggestion chips sit underneath: AI-picked candidates from overdue and due-today items (§8). They are only suggestions. The owner types or taps to fill.
- The gate **cannot be dismissed** until all three are filled. Two escape hatches:
  - **Snooze 10 min**, at most twice a day.
  - **Skip today**: hold the button for 3 seconds and type a reason. The reason is written to the signal file (`status: skipped`). That record is honest and visible in the streak history.
- Once set on one device, every other device sees it on the next pull, and the gate does not reappear there.
- Yesterday's unfinished signals show at the top of the gate with "Carry over" buttons.

### 7.2 Nag ladder (configurable in `.slate/config.yml`)
```yaml
signal:
  day_start: "05:00"
  day_end:   "23:30"
  quiet_hours: ["00:30", "05:00"]
  gate_unset_nag_every_min: 10
  ladder:                       # while any SIGNAL is open
    - { until: "13:00", every_min: 90, level: 1 }
    - { until: "18:00", every_min: 45, level: 2 }
    - { until: "23:30", every_min: 20, level: 3 }
```
- **Level 1:** a normal notification that names the specific open item ("S2 still open: Finish lab report").
- **Level 2:** notification, sound, and a badge count on the app icon (Badging API).
- **Level 3:** everything above, and on the Omarchy desktop the overlay comes back full-screen until acknowledged (acknowledge = "On it" for a 15-minute snooze, or mark done).
- Wording rotates across a set of short, sharp lines. No guilt-tripping, just the item and the time left.
- When all three are done: a single "Signal cleared" message, then nags stop for the day.

### 7.3 "Whatever device I'm on": presence routing
- Each client sends a **heartbeat** to the relay when it becomes visible and on user input, throttled to one every 5 minutes, plus one immediately on device switch.
- The relay sends each nag **only to the device with the freshest heartbeat** if it is under 15 minutes old. Otherwise it sends to all registered devices.
- **iPad and other PWAs** get Web Push (the standard browser push system, signed with VAPID keys: a key pair that proves the push came from your server). iPadOS supports this for Home Screen web apps from version 16.4, and the permission prompt must come from a tap on a button inside the installed app.
- **Omarchy desktops** don't rely on browser push. The plugin's `service` polls `GET /nag?device=…` every 60 s and fires native shell notifications or the overlay itself. If the relay is unreachable, it falls back to computing the ladder locally from the synced signal file.
- **In-app**, whenever the app is open, the nag also shows as a top banner with sound.

### 7.4 Streak and review
A small streak row on the SIGNAL card (last 14 days as filled, empty or crossed squares). An evening "close the day" sheet at `day_end - 60 min` shows what's done and what carries over.

---

## 8. Integrated AI

### 8.1 Provider
- An **OpenAI-compatible client** with configurable `base_url`, `model` and `key`. Default is **DeepSeek** (`https://api.deepseek.com`). **Check the current model IDs at api-docs.deepseek.com at build time.** Names have changed during 2026 and older aliases get retired. Expose "fast" and "strong" model slots in settings.
- Calls go through the relay's `/ai` endpoint (the key lives in the relay, which also solves browser CORS). Direct mode with a device-stored key is available for relay-less setups.
- Use JSON output or tool calls, and **validate every response with zod**. On a validation failure, retry once with the error message, then show the raw text.

### 8.2 Features (in build priority order)
1. **Sort inbox.** Input: unsorted captures plus compact context (list schemas, client names and IDs, course codes, open tasks, today's date and time zone). Output: a list of **proposed operations**:
   ```json
   { "ops": [
     { "op": "add_row",    "list": "business/clients.md", "values": {"name":"…","stage":"Lead"}, "confidence": 0.86, "why": "…" },
     { "op": "update_row", "list": "school/deadlines.md", "id": "a7k2", "set": {"due":"2026-12-15T23:59"}, "confidence": 0.9, "why": "…" },
     { "op": "add_task",   "values": {"title":"…","area":"Life","due":"…"}, "confidence": 0.7, "why": "…" },
     { "op": "append_note","path": "notes/ideas.md", "markdown": "…", "confidence": 0.8, "why": "…" },
     { "op": "suggest_signal", "text": "…", "why": "…" },
     { "op": "ask", "question": "Is 'Ahmed' the existing client k3f9 or a new one?" }
   ]}
   ```
   They render as **review cards** with Accept, Edit and Reject buttons, plus "Accept all ≥ 0.85". Accepted ops run through the **same mutation API the UI uses** and land in one commit: `slate: AI sort — 5 changes [imac]`. **The AI never writes silently.** An optional setting, off by default, auto-applies ops with confidence ≥ 0.95.
2. **Morning suggestions** for the SIGNAL gate: 3–6 candidates ranked by due date, priority and stalled-ness. Each candidate carries a one-line reason.
3. **Ask.** Natural-language questions ("which clients haven't replied in a week?", "what's due before Friday?"). Retrieval uses MiniSearch plus list rows serialized as compact CSV in the prompt. Answers cite the file and row they came from, as tappable links.
4. **Evening review.** A three-line summary of the day and a suggested carry-over.

### 8.3 Guardrails
- Show what context is being sent (an expandable "Context sent" section on each result).
- Show token usage and an approximate cost per call in a small meter.
- AI prompts and responses are **not** stored in the notes repo by default.

---

## 9. Voice typing (Deepgram)

- Streaming speech-to-text over a WebSocket to `wss://api.deepgram.com/v1/listen`.
- **Auth:** the relay mints a **temporary token** (`POST /v1/auth/grant`, about 30 s lifetime, which only needs to be valid when the connection opens). The browser passes it in the `Sec-WebSocket-Protocol` header, because browsers can't set custom headers on WebSockets. Direct mode uses the raw key the same way. That exposes the key to the device, so warn about it in settings.
- **Model:** use Deepgram's current recommended streaming model, and verify the name at build time. Language follows kickoff Q6. If English and Urdu are mixed, check what Deepgram currently supports for code-switching, and report findings before building.
- **UX:** hold-to-talk mic in Capture and in any text field (desktop: hold `Super+Alt+V` via the plugin, or the on-screen button). Interim words show in grey and final words in ink. Smart formatting and punctuation are on.
- Voice captures land in the inbox tagged `[voice]`, ready for AI Sort.
- iPad: microphone permission prompt on first use. Handle the case where the user denies it.

---

## 10. Omarchy plugin (Omarchy 4 "Quattro", Quickshell)

**Before writing any plugin code**, read the current official docs, because the format is new and moving:
- `https://plugins.omarchy.org/develop.html` and `https://plugins.omarchy.org/publish.html`
- the built-in plugins on the machine (start with `omarchy plugin clone omarchy.clock --edit` and read the generated `manifest.json` / `BarWidget.qml` / `Panel.qml` / `Model.js`)
- `omarchy --help` and `omarchy plugin --help`

Known so far: plugins live in `~/.config/omarchy/plugins/<author>.<name>/` with a `manifest.json` (`schemaVersion`, `id`, `kinds`, `entryPoints`). Kinds include `bar`, `bar-widget`, `panel`, `overlay`, `service` and `menu`. Plugins install with `omarchy plugin add <git-url> --enable` and are managed in *Setup → Plugins*. **Verify all of this against the live docs.**

**Plugin id:** `<github-username>.slate`. One plugin with four kinds:

| Kind | Entry | Does |
|---|---|---|
| `bar-widget` | `BarWidget.qml` | Shows `SIGNAL ■■□` (done/total). Red when items are open after 13:00. Click opens the panel. Shows a sync dot (filled = synced, ring = pending, × = error) |
| `panel` | `Panel.qml` | Today's three signals (tap to mark done), a capture box with mic button, next three deadlines, and an "Open Slate" button that launches the PWA window |
| `overlay` | `Overlay.qml` | Morning SIGNAL gate (§7.1) and level-3 nag screen |
| `service` | `Service.qml` + `Model.js` | Scheduler: polls relay `/nag` every 60 s, falls back to the local ladder, sends heartbeats, watches the Omarchy theme and writes `.slate/theme.json`, and keeps a small local cache of today's signal file |

- **Writes from the plugin** (mark done, capture) use the same GitHub commit flow, implemented in a minimal JS module shared with `packages/core` (build step copies a bundled version into the plugin).
- **Credentials on Linux:** `~/.config/slate/credentials.json` with mode `600`, or `secret-tool` (libsecret) if available. **Never** inside `~/lab` or any repo.
- **Packaging:** `omarchy plugin add` takes a git URL, so publish the plugin from its own repo, `slate-omarchy`, generated from `omarchy/` with `git subtree split` (scripted in `scripts/publish-plugin.sh`).
- **PWA window on Omarchy:** install the PWA through Chromium's "Install app", or Omarchy's web-app installer if one exists in v4 (check `omarchy --help`). Add a launcher entry and a global capture hotkey. Omarchy 4 moved Hyprland config to Lua, so check the current binding syntax before writing one.

---

## 11. Security and secrets

| Secret | Lives in | Never in |
|---|---|---|
| GitHub PAT (write, notes repo only) | Device: Dexie, encrypted with AES-GCM using a key derived from an app passcode (PBKDF2, 310k iterations). Linux plugin: `~/.config/slate/credentials.json` (600) | Any repo, logs, URLs |
| GitHub read-only PAT (relay) | Cloudflare Worker secret | Devices |
| DeepSeek / AI key | Worker secret (direct mode: device, encrypted) | Repos |
| Deepgram key | Worker secret (direct mode: device, encrypted) | Repos |
| VAPID private key | Worker secret | Anywhere else |
| Device relay token (random 256-bit, issued at pairing) | Device, encrypted | Repos |

- **App lock:** passcode on open, auto-lock after 15 minutes in the background (configurable, can be turned off per device).
- **Pairing a new device:** an already-paired device shows a one-time 8-character code (valid 10 minutes) and a QR code. The new device enters it, the relay issues its device token, and the GitHub PAT is transferred encrypted with that code. If no relay is configured, the PAT is entered by hand.
- **CSP** (Content Security Policy: a browser allow-list of where the app can load from and connect to): only `self`, `api.github.com`, the relay origin, `api.deepgram.com`, and the AI base URL in direct mode.
- Add a pre-commit secret scan (`gitleaks`) to the `slate` app repo.

---

## 12. Relay (`relay/`, Cloudflare Worker + D1)

**Free-plan facts to design around** (re-verify at build time): 100,000 requests a day, **10 ms CPU per invocation**, 50 subrequests per invocation, **5 cron triggers per account**, and D1 daily read and write limits that are enforced since September 2026.

**Endpoints** (all require `Authorization: Bearer <device token>` except pairing):

| Method | Path | Purpose |
|---|---|---|
| POST | `/pair/start` · `/pair/finish` | Device pairing (§11) |
| POST | `/heartbeat` | `{device, kind, visible}` → update `last_active_at` (write only if older than 5 minutes or device changed) |
| POST | `/push/subscribe` | Store a Web Push subscription |
| POST | `/signal/state` | Client pushes today's signal state on every change (instant) |
| GET | `/nag?device=` | Desktop plugin poll → `{nag:bool, level, message, item_id}` |
| POST | `/ai` | Streaming proxy to the AI provider |
| POST | `/voice/token` | Mint a Deepgram temporary token |

- **One cron** every 5 minutes: evaluate the ladder per device against `signal_state` and presence, send Web Push, and record the time each nag was sent. Every 30 minutes, re-read today's signal file from GitHub as ground truth.
- **CPU budget:** VAPID signing plus payload encryption must fit in 10 ms. Measure it. If it doesn't fit, send a payload-less push and have the service worker fetch the message from `/nag`.
- **D1 tables:** `devices(id, name, kind, token_hash, last_active_at)`, `push_subs(device_id, endpoint, p256dh, auth)`, `signal_state(date, items_json, updated_at)`, `nag_log(device_id, date, level, sent_at)`.
- **Deploy:** `wrangler deploy`. Secrets go in with `wrangler secret put`. Document a one-command setup in `relay/README.md`.

---

## 13. How the build runs: Claude Code plus DeepSeek workers

**Roles:**
- **Claude Code (lead):** architecture, the sync engine and merge logic (§4.3–4.4), security (§11), relay auth, writing every work package, and **reviewing every diff before merge**. Keep the hard parts and delegate the rest.
- **DeepSeek workers** (through OpenCode: `opencode run` with the DeepSeek model, or the OpenCode subagent tools if they are installed in this Claude Code). They handle UI components, the grid, CSS and tokens, QML scaffolding, relay endpoints, tests, fixtures and docs.

**Work package format** (write each as `work/WP-xx.md` before delegating):
```
Goal:            one sentence
Files allowed:   explicit paths/globs (workers touch nothing else)
Inputs:          interfaces/types they must use (paste them)
Acceptance:      exact tests that must pass + commands to run
Out of scope:    what NOT to do
Return:          summary + `git diff --stat` + test output
```

**Rules:**
- Workers run `pnpm check` (typecheck, lint, unit tests) before returning. Claude Code reruns it and reads the diff. Nothing merges unreviewed.
- Run at most N workers in parallel (from kickoff Q1), and only on packages that touch disjoint files.
- If a worker fails the same package twice, Claude Code takes it over or rewrites the package.
- Delegation candidates by phase are marked 🟦 below. Phases marked 🟥 stay with Claude Code.

---

## 14. Phases (vertical slices, each one demoable)

Every phase ends with: all tests green, a **demo script** run by the owner, and an updated `PROGRESS.md`. **Do not start the next phase until the owner says "next".**

### Phase 0: Kickoff and Paper Kit 🟥 gate, then 🟦 kit
- Kickoff gate (§1). Create both repos. pnpm monorepo, CI (GitHub Actions: check and build), Pages deploy.
- `packages/ui` Paper Kit, the `/kit` route, fonts, the texture layer, the refresh flash, and the sound engine.
- **Done when:** `/kit` loads on the iPad (installed to the Home Screen) and on Omarchy Chromium; all three modes look right; sounds play after the first tap; the initial JS bundle is ≤ 180 KB gzipped; Playwright visual snapshots are committed.
- **Demo:** open `/kit` on the iPad, toggle Night and Pure mono, tap buttons and hear the clicks.

### Phase 1: Sync engine and Notes 🟥 core / 🟦 editor UI
- Onboarding (connect repo, PAT, passcode), the sync engine, status line, the Notes section, History view.
- **Done when:** edits offline → reconnect → exactly one commit; the two-device conflict test suite passes; a hand-edited file on github.com shows up within 60 s.
- **Demo:** edit a note on the iPad in airplane mode, edit the same note on the iMac, reconnect, and see a clean merge or a clear conflict banner.

### Phase 2: SIGNAL and Today (local) 🟦 UI / 🟥 schedule logic
- Signal file format, morning gate, in-app nags and ladder (local only), streak, the Today screen, Stand mode.
- **Done when:** the gate appears on first open after day start, can't be bypassed except through snooze or reason-logged skip, and syncs across devices; the in-app ladder fires at the configured times (tested with a fake clock).
- **Demo:** set the clock to 05:01, open the iPad, the gate appears; fill it in and the iMac shows it without its own gate.

### Phase 3: Lists engine, Business, School, Tasks 🟦 grid / 🟥 format and round-trip
- List format parser and serializer (property-tested), the grid (§5.6), Business, School and Tasks lists, quick-add, search, command palette.
- **Done when:** a 2,000-row list scrolls smoothly on the iPad; pasting a 10×5 range from Google Sheets works; every column type edits correctly; the file renders as a table on github.com.
- **Demo:** paste a client list from Sheets, sort by stage, filter Active, add a row by keyboard only.

### Phase 4: Omarchy plugin 🟦 QML / 🟥 credentials and write path
- Bar widget, panel, overlay, service with the local ladder, theme sync, capture hotkey, `slate-omarchy` publish script.
- **Done when:** `omarchy plugin add <url> --enable` installs it cleanly; the bar shows live counts; the overlay gate works; changing the Omarchy theme re-colours the iPad on its next pull.
- **Demo:** switch Omarchy theme, watch the iPad follow; let a level-3 nag bring the overlay back.

### Phase 5: Relay, Web Push, presence 🟥 auth and crypto / 🟦 endpoints
- The Worker, D1, pairing, heartbeats, push subscribe, cron ladder, `/nag` for the plugin.
- **Done when:** with the iPad app closed and the iMac idle for 20 minutes, a nag arrives on the iPad; when the iMac is active, the nag goes to the iMac only; CPU per invocation stays under the free-plan limit (logged).
- **Demo:** work on the iMac and the iPad stays silent; walk away, use the iPad, and the next nag lands there.

### Phase 6: AI 🟦 UI and prompts / 🟥 ops executor and validation
- Provider client, `/ai` proxy, Sort inbox with review cards, morning suggestions, Ask, evening review.
- **Done when:** a messy 15-line inbox sorts into correct proposed ops in at least 80 % of a 30-case fixture set (write the fixtures first); accepted ops land as one commit.
- **Demo:** dump a rambling paragraph about two clients and an assignment, hit Sort, accept, and see the rows appear.

### Phase 7: Voice 🟦
- Deepgram streaming, the `/voice/token` relay endpoint, hold-to-talk in Capture and in text fields, the plugin hotkey.
- **Done when:** speech-to-text latency from speaking to the word appearing is under 1 s on Wi-Fi, and a denied microphone permission is handled.
- **Demo:** hold the mic on the iPad, ramble, release, and run Sort.

### Phase 8: Polish and ship 🟦 / 🟥 final review
- Performance pass on the iPad, accessibility (focus rings in ink, screen-reader labels), export-all (zip of the repo), `README` with install steps for the iPad, Omarchy and any browser, and a "Use it yourself" guide for other people (BYO repo and keys).
- **Done when:** a Lighthouse PWA audit passes; a cold start on the iPad shows Today in under 2.5 s; a fresh-device install by following the README works end to end.

---

## 15. Repo layout (`slate`, public)

```
slate/
├── CLAUDE.md · SPEC.md · PROGRESS.md
├── apps/web/                 # PWA (Vite + React)
├── packages/
│   ├── core/                 # formats, sync, merge, schedule, ops executor (pure TS, no DOM)
│   └── ui/                   # Paper Kit
├── relay/                    # Cloudflare Worker + D1 migrations
├── omarchy/                  # plugin source → published as slate-omarchy
├── work/                     # WP-xx.md work packages for DeepSeek workers
├── scripts/                  # publish-plugin.sh, seed-notes-repo.sh, etc.
└── .github/workflows/        # check, build, pages deploy
```

`scripts/seed-notes-repo.sh` creates the `slate-notes` structure (§4.1) with empty lists and the schemas above, so day one starts clean.

---

## 16. Performance budgets (enforced in CI where possible)

| Metric | Budget |
|---|---|
| Initial JS (gzipped) | ≤ 180 KB, with lazy-loaded editor, grid, AI and voice |
| Cold start to Today on the 2017 iPad | < 2.5 s (cached) |
| Typing latency in editor or grid | < 16 ms per keystroke |
| Grid scroll, 2,000 rows on iPad | No visible jank |
| GitHub API use | < 600 requests an hour per device in normal use |

---

## 17. Open questions to raise with the owner as they come up (not blocking)
- Kanban view for Engagements, later?
- Calendar integration (Google Calendar) feeding "Day at a glance"?
- Weather in the Today header, as on e-paper desk dashboards?
- Phone layout polish after v1?
