# PROGRESS

## Current phase: 6–7 — AI + voice, built in direct mode (no relay); plugin round 2 shipped

## Kickoff answers (2026-12-11)
| # | Question | Answer |
|---|---|---|
| 1 | Workers | 2 parallel (owner cap: 4). Keys: OpenCode Go key (serves DeepSeek v4.1 Flash), stored as a network secret on the cloud environment, not in any repo. Test call: PASS (`opencode run -m opencode-go/deepseek-v4.1-flash`). |
| 2 | Second Business list | Engagements (may change later) |
| 3 | Omarchy theme | Paper palette by default; theme sync required (Phase 4) |
| 4 | GitHub | `Dienamist`. App repo `Dienamist/Slate` (public). `slate-notes` (private): owner to create — integration cannot create repos |
| 5 | Grade scale | 86+ = A 4.00, one step per 4 marks down to D 50–53 = 1.00, <50 F. In `packages/core/src/grades.ts` |
| 6 | Voice | English + Urdu mixed (verify Deepgram code-switching in Phase 7) |
| 7 | Day | 05:00 start, quiet 00:30–05:00, Asia/Karachi |

## Verified facts
- DeepSeek (api-docs.deepseek.com, 2026-12-12): base `https://api.deepseek.com`, models `deepseek-flash` and `deepseek-v4-pro`, JSON mode on, thinking on by default (we send it disabled). CORS allows the Pages origin. Deepgram: `nova-3`, browser auth via `/v1/auth/grant` JWT, CORS allows the Pages origin.
- OpenCode Go: provider `opencode-go`, base `https://opencode.ai/inference/go/openai/v1`, models `deepseek-v4.1-flash`, `deepseek-v4-pro` (models.dev, 2026-12-11). Endpoint only accepts OpenCode clients (requires `x-opencode-session`), so workers run through the OpenCode CLI.
- Toolchain: Node 22, pnpm 10.28, Vite 8, React 19.3, TypeScript 6.0 (typescript-eslint does not support TS 7 yet), Vitest 5, Playwright 1.63 (pinned to the preinstalled browser).

## Phase 0 log
- [x] Monorepo, strict TS, ESLint, Vitest, `pnpm check`
- [x] Core: brand, config defaults, grade scale (tests)
- [x] UI tokens, base CSS, Paper/Night/Pure-mono modes
- [x] Web shell: PWA manifest + service worker, router with Pages base, 404 fallback, icons, CSP
- [x] CI (check + gitleaks), Pages deploy workflow, size budget script (68 KB / 180 KB)
- [x] gitleaks pre-commit hook (`.githooks/pre-commit`)
- [x] WP-01 kit components · WP-02 fx (sound, flash, texture) · WP-03 /kit route + Chromium snapshots (DeepSeek, reviewed)
- [ ] WebKit snapshots: WebKit not installed in the build container; generate in CI (`WEBKIT_SNAPSHOTS=1`)

## Phase 1 log (sync + notes)
- [x] Sync engine (lead): conditional ref GET → tree diff → changed blobs only; one-commit pushes via Git Data API; non-ff → pull + 3-way merge + retry (max 5, backoff); serialized ops; atomic `update()` for editors
- [x] Merge rules (lead): notes line diff3 with markers; inbox union of appends; lists row/cell; signal per item; config remote-wins
- [x] Two-device offline suite, both orders, all four kinds; byte-exact BOM/CRLF/Urdu/emoji round-trip
- [x] Vault (lead): AES-GCM-256, PBKDF2-SHA256 310k, fresh salt/IV
- [x] Dexie store, session (onboarding → locked → ready), scheduler (60 s pull visible, 4 s idle push, blur/pagehide push, auto-lock)
- [x] WP-04 shell/onboarding/lock/capture/settings · WP-05 notes editor + history (DeepSeek, reviewed; lead fixed an editor/pull race)
- [x] `slate-notes` seeded (config, theme, 5 lists, welcome note)
- [ ] Live test against the real repo: GitHub API writes are blocked from the build container. Opt-in test `packages/core/src/sync/live.test.ts` for the owner's machine.

## AI + voice log (2026-12-12)
- Owner asked for AI and voice now. Built in **direct mode**: the browser calls DeepSeek and Deepgram itself with keys sealed by the passcode (AES-GCM, PBKDF2 310k) in Dexie. No relay yet.
- Lead-owned: `@slate/core/ai` (provider, ops schemas, executor, sort prompt), secrets vault, CSP, review and merge.
- Workers (DeepSeek via OpenCode): WP-10 Sort cards + AI settings, WP-12 voice, WP-13 custom scrollbar. All reviewed. WP-11 (Ask + gate suggestions) stalled for 15 min with broken imports, so the lead took it over and finished it: zod schemas instead of hand-rolled parsers, `@slate/core/ai` imports, lazy chips.
- Review fixes:
  - CSP now allows api.deepseek.com, openrouter.ai, api.deepgram.com and wss://api.deepgram.com;
  - the audio worklet is a same-origin file, so there are no blob: scripts;
  - zod is re-exported from `@slate/core/ai`, keeping it out of the first download (initial JS 158.8 KB gz).
- Scrollbar: drag, track-click paging and resize all verified in Chromium on desktop and iPad emulation.

## Phase 2–3 log
- [x] SIGNAL format + merge, schedule (05:00 boundary, quiet hours, gate nag, ladder) — lead, fake-clock tests
- [x] List format (canonical table, property-tested round-trip) + row/cell merge — lead
- [x] SIGNAL hooks, in-app nag loop, list mutation API — lead
- [x] WP-06 Today / gate / stand (DeepSeek flash, reviewed; lead fixed stale nag + timeline clipping)
- [x] WP-07 grid + Business/School/Tasks (DeepSeek v4-pro, reviewed). Lead fixes on review:
  - **Security:** URL cells rendered `href` straight from synced data (`javascript:` would run). Now `safeHref` allows http/https/mailto only, with tests.
  - **Race:** list mutations read then wrote in two steps, so a pull in between could be lost. Now atomic through `engine.update`.
  - **§4.4 cell conflicts:** engine keeps the losing value; the grid shows an ink `!` chip. Tap → "Changed on another device. Yours was …" → Keep mine / close = keep theirs. Status line counts them. Two-device test added.
- [x] E2E (Chromium, iPad viewport): onboard → gate → SIGNAL commit; note edit + inbox capture sync. Review screenshots for all sections.

## Owner feedback round 1 (2026-12-11)
- [x] **Bug:** typing in a table's new-row line crashed the app (stale React event in a state updater) → blank screen → reload → lock. Fixed; error boundary per screen; regression e2e `grid.spec.ts` in CI.
- [x] **Bug:** PWA `autoUpdate` reloaded the page mid-use (→ lock screen). Updates now apply only while locked; checks hourly and on focus.
- [x] WP-08 (DeepSeek flash, reviewed): 13 themes matching Omarchy names (Paper softened, Tokyo Night, Catppuccin, Gruvbox, Nord, Everforest, Kanagawa, Rosé Pine, Matte Black, Flexoki, Solarized…), all ≥7:1 ink contrast; sans-serif fonts (Space Grotesk + Inter default; Manrope; IBM Plex Sans) replace the pixel font; lines 3px / 2px hairlines. Settings → Appearance.
- [x] **Tables (owner round 2):** columns fit the screen (all 8 client/deadline columns visible on iPad landscape; shrink to a 96px floor, then swipe sideways with a hint); swipe never triggers the long-press menu; the entry line lives inside the table, keeps focus after Enter for row-after-row typing; **+ ADD ROW** button; whole header is the column-menu button. Caught and fixed before shipping: keys typed in the entry line reached the grid's shortcuts and overwrote the selected row (e2e now asserts every typed row reaches GitHub).
- [x] WP-09 (DeepSeek flash, reviewed): theme option **Omarchy** follows `.slate/theme.json`; colours strictly validated before reaching CSS.
- Deviation from SPEC §6: pixel display font removed and multiple palettes added at the owner's request.

## Phase 4 log (Omarchy plugin, lead-owned)
Verified on 2026-12-11 against `omacom/omarchy` branch `quattro` (4.0.0.alpha), by reading the source. plugins.omarchy.org could not be fetched from here.
- Plugins live in `~/.config/omarchy/plugins/<id>/`, each with a `manifest.json`. The required fields are `schemaVersion: 1`, `id`, `name`, `version`, `kinds` and `entryPoints`, plus `barWidget.defaultSection`. Symlinks are not allowed, and the `omarchy.*` ids are reserved. `omarchy-plugin-validate` enforces all of this.
- Reloading:
  - `omarchy-shell shell rescanPlugins` adds or drops plugins in place.
  - Changed QML only loads after `reloadPlugins`, which clears the component cache and closes open panels.
  - `omarchy-shell shell summon <id> '{}'` opens a plugin's panel.
- `omarchy plugin add` needs the manifest at the repo root, which is why `slate install` exists.
- The theme lives in `~/.local/state/omarchy/current/theme/colors.toml`. Its keys are `background`, `foreground`, `bright_foreground`, `dark_foreground`, `muted`, `accent` and `red`.
- The QML copies the built-in weather and clock patterns: a `BarWidget` that loads a `Panel` with a `KeyboardPanel`, built from the `qs.Ui` parts (`Button`, `TextField`, `PanelSeparator`). It passes `qmllint` with the same warnings as the built-ins.

What was built:
- [x] `omarchy/plugin/bin/slate`: a Python 3 helper that uses only the standard library.
  - It does every read and write with GitHub conditional requests, so an unchanged repo costs one free 304.
  - It writes with a sha check and retries on conflict. `set` never overwrites a SIGNAL set on another device.
  - It sends the nag ladder as desktop notifications and respects quiet hours.
  - It syncs the theme to `.slate/theme.json`, but only writes when the palette changed.
  - Its cache is private (mode 600).
- [x] **Self-update.** Every 6 hours, `tick` starts `slate update` in the background. `update` takes these steps:
  1. Fetches `main` into a sparse clone.
  2. Validates the new copy.
  3. Keeps the previous copy.
  4. Swaps the new copy in.
  5. Reloads the shell only when the QML changed.

  The owner never reinstalls.
- [x] `BarWidget.qml` and `Panel.qml`:
  - The bar shows `SIGNAL ■□□` plus a sync dot. It turns red for the gate, or after 13:00 with items open.
  - The panel offers tick-to-done, the gate (three fields, or skip with a reason), capture to the inbox, the next 3 deadlines, and OPEN SLATE.
  - It opens by itself at nag level 3 or while the gate is open.
- [x] Tests:
  - 16 Python tests (`pnpm test:omarchy`, which runs in `pnpm check` and CI), against an in-process fake GitHub and a local git origin. They cover the gate, set, done, a concurrent edit, the 304 cost, capture, theme sync, offline, quiet hours, setup, file permissions, the update and reload choice, the manifest rules, and the panel/tick field contract.
  - `omarchy/format.test.ts` checks that the Python SIGNAL format matches the TypeScript one byte for byte.
- [ ] Not yet:
  - The full-screen `overlay` gate and level-3 screen (§7.1/§7.2). The panel does this job for now.
  - The mic button (Phase 7).
  - Relay presence routing (Phase 5, deferred).

## Demo script (Phase 4, on the Omarchy machine)
1. `curl -fsSL https://raw.githubusercontent.com/Dienamist/Slate/main/omarchy/plugin/bin/slate -o /tmp/slate-install && python3 /tmp/slate-install install`. Enter `Dienamist`, `slate-notes`, the device name `omarchy`, and the token.
2. The bar shows `SIGNAL ?` in red, or today's squares if the iPad already set them. Click it to open the panel.
3. Tick an item. Within a minute the iPad shows it done.
4. Type in the capture line and press Enter. A new line appears in `inbox/<today>.md`.
5. Switch the Omarchy theme. In Slate, choose Settings → Appearance → Omarchy, and the app follows the theme.
6. Updates arrive by themselves. To check now, run `slate update`.

## Demo script (Phases 0–3)
1. Open the app on the iPad in Safari, then Share → Add to Home Screen.
2. Onboarding: paste the `slate-notes` PAT, choose a 4+ digit passcode, name the device `ipad`.
3. After 05:00 the SIGNAL gate appears. Type 3 items → SET SIGNAL. Check github.com/Dienamist/slate-notes: one commit `slate: 1 edit in signal/… [ipad]`.
4. Today: tick an item; the timeline shows due tasks/deadlines.
5. Tasks → quick add `call the printer tmrw 5pm #business !1` → row appears with due, area, priority.
6. Business → Clients: add a row, edit cells, paste a block from Numbers/Excel, sort/filter/save a view.
7. Notes: open Welcome, type, airplane mode, type more, reconnect → one commit.
8. Turn on Stand mode from the corner button for the e-paper dashboard.

## Deviations / notes
- **AI/voice without the relay (§8, §9, §12):**
  - Keys live on each device, sealed with the passcode, rather than in the relay.
  - Only DeepSeek and OpenRouter addresses work, because the CSP allows only those hosts.
  - The sort commit message is the normal sync message, not "AI sort — N changes".
  - Ask sends a capped CSV/notes context instead of a MiniSearch index.
- **Deepgram Urdu (§9):**
  - `nova-3` supports Urdu (`ur`) only on its own.
  - `multi` mixes English and Hindi, so spoken Urdu comes out in Hindi script.
  - The owner picks the language in Settings → Voice.
- **Omarchy plugin (§10):**
  - Writes go through a Python helper, not a bundled JS module. A test keeps its SIGNAL format byte-identical to `packages/core`.
  - It ships from this repo through its own self-updater, not a `slate-omarchy` subtree repo with `omarchy plugin add`. That means one repo, no publish step, and updates with no action from the owner.
  - It is one `bar-widget` kind; its panel's timer does the `service` work.
- Tests use an HTTP-level fake GitHub (`packages/core/src/sync/testing/fake-github.ts`) instead of MSW: same coverage, no extra dependency.
- Spec example `Thu 11 Dec 2026` is a Friday; the app writes the correct weekday.
- Initial JS is 147 KB gz (budget 180): yaml + Dexie are the bulk. Lazy-load yaml in Phase 8 if headroom is needed. Notes chunk (CodeMirror) is 180 KB gz, lazy.
- GitHub 304s: conditional requests made with an Authorization header and answered 304 do not count against the primary rate limit (GitHub REST docs, "Use conditional requests"). Debug panel in Settings shows remaining quota and request count.

## Blocked on owner
- Run the Phase 4 install command on the Omarchy machine. The QML could not be run here because there is no Hyprland.
