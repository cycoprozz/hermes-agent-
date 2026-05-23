# Joffre AI OS Local Bridge

Local-only bridge service for triggering Codex CLI builds from Hermes/Telegram workflows.

## What It Exposes
- `GET /api/health`
- `POST /api/codex-build`

The server binds to `127.0.0.1` by default and enforces a repository allowlist root (`/Users/user/Documents` by default).

## Safety Model
- Local bind only (`BRIDGE_HOST=127.0.0.1` by default)
- Optional bearer token gate via `BRIDGE_AUTH_TOKEN`
- Repo path must be inside `BRIDGE_ALLOWED_ROOT`
- Target must be a git repo (`.git` exists)
- Codex launched via argument array (`spawn`) instead of shell string interpolation

## Quick Start
```bash
cd bridge
npm install
cp .env.example .env
npm run dev
```

Health check:
```bash
curl http://127.0.0.1:8787/api/health
```

## `POST /api/codex-build`

Request body:
```json
{
  "repoPath": "/Users/user/Documents/driver-pay-log",
  "prompt": "Run npm run build and report any failures",
  "timeoutMs": 600000
}
```

Headers:
- `Content-Type: application/json`
- If `BRIDGE_AUTH_TOKEN` is set:
  - `Authorization: Bearer <token>`
  - or `X-Bridge-Auth-Token: <token>`

Example with auth:
```bash
curl -X POST http://127.0.0.1:8787/api/codex-build \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <token>" \
  -d '{
    "repoPath": "/Users/user/Documents/driver-pay-log",
    "prompt": "Inspect the repo and summarize open tasks.",
    "timeoutMs": 300000
  }'
```

Successful response shape:
```json
{
  "ok": true,
  "command": ["codex", "exec", "--full-auto", "..."],
  "cwd": "/Users/user/Documents/driver-pay-log",
  "stdout": "...",
  "stderr": "...",
  "exitCode": 0,
  "durationMs": 48321,
  "timedOut": false
}
```

## Environment Variables
See `.env.example` for all options.

