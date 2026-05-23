# Hermes + Telegram + Codex CLI + Netlify Workflow (2026-05-23)

## Goal
Implement the YouTube-style workflow where Hermes is controlled from Telegram, Hermes delegates coding work to OpenAI Codex CLI, and completed apps deploy to Netlify (not Vercel).

## Video Workflow Summary (Mapped)
1. You send a build request from your phone in Telegram.
2. Hermes receives the message through the gateway.
3. Hermes starts a coding run in a target repo using Codex CLI (replacement for Claude Code).
4. Codex edits code, runs checks, and prepares deploy-ready output.
5. Hermes triggers deployment to Netlify and returns status back to Telegram.

## Concrete Replacement Stack
- Orchestrator: `hermes`
- Coding engine: `codex exec --full-auto`
- Chat control surface: Telegram bot via Hermes gateway
- Git hosting: GitHub
- Hosting: Netlify

## 1) Configure Hermes to Use OpenAI Codex Provider
```bash
# Authenticate Hermes provider
hermes login --provider openai-codex

# Verify provider auth
hermes auth status openai-codex

# Optional: check full system status
hermes status --all

# Pick/confirm model + provider interactively
hermes model
```

## 2) Set Up Telegram Gateway
```bash
# Interactive platform setup (choose Telegram)
hermes gateway setup

# Run gateway in foreground for local testing
hermes gateway run

# Optional: install as background service
hermes gateway install
hermes gateway start

# Check service status
hermes gateway status
```

Setup notes:
- Create a Telegram bot with BotFather and paste its token only into Hermes prompts/secure config flows.
- Configure allowed chat IDs so random users cannot trigger builds.
- Keep gateway bound to trusted environment only.

## 3) Codex CLI Auth + Runtime Checks
```bash
# Login Codex CLI
codex login

# Check login status
codex login status

# Smoke test non-interactive execution inside a repo
codex exec --full-auto --cd /absolute/path/to/repo "Print git branch and working directory, then exit."
```

## 4) GitHub Token Guidance (No Secrets in Chat)
Use a fine-grained PAT for automation with minimum required repository permissions:
- `Contents`: Read and write
- `Pull requests`: Read and write (if PR flow is used)
- `Metadata`: Read

Recommended shell/env pattern:
```bash
export GH_TOKEN="<github_fine_grained_pat>"
gh auth status || gh auth login --with-token <<<"$GH_TOKEN"
```

Do not paste tokens into Telegram messages. Keep them in environment variables, secret stores, or CI secret managers.

## 5) Netlify Token Guidance (Preferred Host)
Create a Netlify personal access token scoped for deploy automation, then set:
```bash
export NETLIFY_AUTH_TOKEN="<netlify_pat>"
export NETLIFY_SITE_ID="<netlify_site_id>"
```

Useful checks:
```bash
netlify status
netlify link --id "$NETLIFY_SITE_ID"
netlify deploy --build --prod
```

## 6) Telegram-to-Hermes Request Shape
Use short, structured prompts from phone so Hermes can run Codex deterministically:

```text
TASK: Build feature in /absolute/repo/path
GOAL: <what to build>
CONSTRAINTS:
- Use existing stack
- Do not add unnecessary dependencies
- Run npm run build
DELIVERABLES:
- Files changed
- Build/test output summary
- Netlify deploy status
```

## 7) Safety Guardrails for This Repo
- Keep automation inside allowlisted local roots (example: `/Users/user/Documents`).
- Require an auth token for any local bridge endpoint that can trigger Codex.
- Execute Codex with argument arrays (no shell command interpolation).
- Block destructive requests (`rm -rf`, history rewrites, credential dumps).
- Return structured logs to Telegram, but redact secrets.

## 8) Phone Prompt Templates
See reusable templates in:
- `docs/prompts/hermes-telegram-codex-netlify-nextjs.md`

## 9) Suggested Daily Runbook
```bash
# Terminal A
hermes gateway run

# Terminal B
cd /absolute/path/to/target-repo
codex login status
hermes status
```
Then issue build/deploy prompts from Telegram.

