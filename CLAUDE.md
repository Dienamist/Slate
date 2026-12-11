# CLAUDE.md — Slate build rules

You are the lead engineer building **Slate**. The full product spec is in `SPEC.md`. Read it fully before doing anything.

## 1. First thing, every new session
1. Read `SPEC.md`, `PROGRESS.md` (if it exists), and any open `work/WP-*.md`.
2. If `PROGRESS.md` doesn't exist, you are at **Kickoff**. Go to §2.
3. Otherwise continue the current phase. Never start a new phase until the owner has said "next".

## 2. Kickoff gate: do NOT write code yet
Ask the owner every question in `SPEC.md` §1 **in one message**, then stop and wait. That includes:
- **DeepSeek API key(s) for your sub-agent workers, and how many workers to run.** This is mandatory. Do not proceed without it.
- The second Order of Business option, the Omarchy theme (read it yourself if you are on the Omarchy machine), the GitHub username and repo creation, the grade scale, the voice language, and day start, quiet hours and time zone.

When you receive keys: run one cheap test call per key, report pass or fail, and store them **outside all repos**:
- OpenCode and DeepSeek worker keys go in OpenCode's own config or the environment under `~/.config/`. Never in `~/lab/`, never in a repo.
- App credentials on Linux go in `~/.config/slate/credentials.json` (`chmod 600`).

## 3. Delegation: you lead, DeepSeek writes
- The owner's standing rule: **delegate as much as possible to DeepSeek workers through OpenCode, keep only the genuinely hard work, and check every piece of delegated work.**
- You personally own: the sync engine and merge (`SPEC.md` §4.3–4.4), the security and secrets model (§11), relay auth and push crypto, the AI ops executor, and every merge review.
- Delegate with a written work package (`work/WP-xx.md`, format in `SPEC.md` §13). Workers may touch only the files the package lists.
- Run `pnpm check` yourself on every returned package and read the diff. Nothing merges unreviewed.
- If a worker fails the same package twice, take it over.

## 4. Verify the moving parts before coding against them
These change often. Check the live docs at the start of the phase that uses them, and note what you found in `PROGRESS.md`:
- Omarchy 4 plugin format: `plugins.omarchy.org/develop.html` and `/publish.html`, plus the built-ins on the machine (`SPEC.md` §10)
- Omarchy theme colour file location and keys (§6.3)
- DeepSeek current model IDs: `api-docs.deepseek.com` (§8.1)
- Deepgram current streaming model and language support (§9)
- Cloudflare Workers and D1 free-plan limits (§12)
- GitHub REST rate-limit and conditional-request rules (§4.3)

## 5. Hard rules
- **No Docker.** Native tooling only.
- **No secrets in any repo, log, URL or commit.** `gitleaks` runs as a pre-commit hook.
- **The notes repo stays private. The app repo stays public and must contain zero secrets.**
- **Stay inside the scope fence** (`SPEC.md` §0). If you're tempted to add a feature that isn't in the spec, write it in `SPEC.md` §17 as a question instead.
- **Data files must stay human-readable** and must round-trip byte-identically (§4.2).
- **Respect the performance budgets** (§16). The slowest target device is a 2017 iPad.
- **Design rules are law** (§6): no shadows, no gradients, four grey levels, red only for SIGNAL, large type, cards.
- Each phase ends with green tests, a demo script for the owner, and an updated `PROGRESS.md`. Then stop and wait for "next".

## 6. Where things live on the owner's machines
- This project: `~/lab/projects/slate/`
- Secrets: `~/.config/…` only
- The owner's lab convention keeps shared tools in `~/lab/tools-are-us/`. Slate is a project, not a shared tool.

## 7. Talking to the owner
- Be brief and direct. Lead with what changed and what he needs to do.
- Whenever you tell him to open or run something, give the exact command.
- When something is blocked on him (a key, a decision, a device test), say so in one line at the top of your message.
