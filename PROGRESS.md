# PROGRESS

## Current phase: 0–3 build-out (owner asked for usable-today speed; phases pipelined, each still test-gated)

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

## Phase 2–3 log
- [x] SIGNAL format + merge, schedule (05:00 boundary, quiet hours, gate nag, ladder) — lead, fake-clock tests
- [x] List format (canonical table, property-tested round-trip) + row/cell merge — lead
- [x] SIGNAL hooks, in-app nag loop, list mutation API — lead
- [ ] WP-06 Today / gate / stand · WP-07 grid + Business/School/Tasks (in progress)

## Deviations / notes
- Tests use an HTTP-level fake GitHub (`packages/core/src/sync/testing/fake-github.ts`) instead of MSW: same coverage, no extra dependency.
- Spec example `Thu 11 Dec 2026` is a Friday; the app writes the correct weekday.
- Initial JS is 147 KB gz (budget 180): yaml + Dexie are the bulk. Lazy-load yaml in Phase 8 if headroom is needed. Notes chunk (CodeMirror) is 180 KB gz, lazy.
- GitHub 304s: conditional requests made with an Authorization header and answered 304 do not count against the primary rate limit (GitHub REST docs, "Use conditional requests"). Debug panel in Settings shows remaining quota and request count.

## Blocked on owner
- Enable Pages: repo Settings → Pages → Source: GitHub Actions (API is blocked from here).
- Permission to merge `claude/busy-clarke-u1jue6` into `main` (Pages deploys from main).
- A fine-grained PAT for `slate-notes` (Contents read/write) entered in the app's onboarding on each device.
