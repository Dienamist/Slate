# PROGRESS

## Current phase: 0 — Paper Kit (in progress)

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
- [ ] WP-01 kit components · WP-02 fx (sound, flash, texture) · WP-03 /kit route + snapshots

## Blocked on owner
- Create `slate-notes` (private) and grant the Claude GitHub App access.
- Pages deploys from `main`: merge permission needed.
