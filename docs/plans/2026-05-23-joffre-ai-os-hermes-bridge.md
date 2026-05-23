# Joffre AI OS Hermes Bridge Implementation Plan

> **For Hermes:** Use subagent-driven-development skill to implement this plan task-by-task.

**Goal:** Upgrade the existing Netlify-hosted Joffre AI OS app into a premium visual control panel that can talk to a local Hermes-powered execution bridge for tool use, voice, image, video planning, Remotion rendering, and persistent creative settings.

**Architecture:** Keep Netlify as the public dashboard and do not expose local machine tools directly to the public internet. Add a local API bridge on `127.0.0.1:8787` for development/control-room use. The dashboard can run in two modes: hosted cloud mode using serverless `/api/chat` with Gemini, and local control mode using the Hermes bridge for real tool execution. Voice, image, video, storage, and rendering providers remain server-side.

**Tech Stack:** Next.js 16, React 19, TypeScript, Netlify serverless functions, local Node/Express or FastAPI bridge, Hermes CLI, ElevenLabs-compatible TTS, Remotion, local JSON/SQLite settings, strict CORS/rate limiting/input validation.

---

## Current State

- Project path: `/Users/user/Documents/driver-pay-log`
- Existing frontend: `src/app/page.tsx`
- Existing style system: `src/app/globals.css`
- Existing chat API route: `src/app/api/chat/route.ts`
- Netlify production URL: `https://elegant-snickerdoodle-ba1554.netlify.app`
- Gemini live model env: `GEMINI_MODEL=gemini-2.5-flash`
- Current AI route already supports Gemini API key and future Vertex service-account auth.
- Current voice output uses browser `speechSynthesis`, defaults on, and auto-speaks; this violates the new voice behavior requirement.

---

## Product Principle

Do not turn the Netlify app into the full brain.

Use this separation:

```txt
Hermes/GPT-5.5 = reasoning + execution brain
Netlify Web App = visual dashboard/control panel
Local Bridge = safe local tool executor
APIs = voice, image, video, storage, rendering
```

The hosted app should remain useful without the local bridge, but tool execution must require explicit local bridge configuration and should not silently expose local tools to public visitors.

---

## Task 1: Fix Voice Output Contract

**Objective:** Make voice text-only by default, prevent automatic speech unless enabled, and add a per-message speaker button.

**Files:**
- Modify: `src/app/page.tsx`
- Modify: `src/app/globals.css`

**Steps:**
1. Change `voiceOut` default from `true` to `false`.
2. Change `speak(text)` to `speak(text, force = false)`.
3. If `force` is false and `voiceOut` is false, return without generating/playing audio.
4. Keep `speak(data.reply)` after assistant replies, but it should only speak when the toggle is on.
5. Add a speaker/play button on each assistant message that calls `speak(message.content, true)`.
6. Update the label from `Voice out` to `Auto voice` or `Voice reply`.
7. Add CSS for the speaker action.
8. Run `npm run build`.
9. Verify no TypeScript errors.

**Acceptance Criteria:**
- App loads with voice reply off by default.
- Assistant responses do not auto-speak by default.
- Turning voice reply on enables auto-speech for new assistant responses.
- Clicking speaker on an assistant message plays that message.

---

## Task 2: Add Local Bridge Configuration Layer

**Objective:** Let the frontend know whether it is using hosted cloud mode or local Hermes bridge mode.

**Files:**
- Create: `src/lib/ai-os-config.ts`
- Modify: `src/app/page.tsx`
- Modify: `.env.example`

**Implementation:**

```ts
export type AiOsMode = 'cloud' | 'local';

export const aiOsConfig = {
  mode: (process.env.NEXT_PUBLIC_AI_OS_MODE || 'cloud') as AiOsMode,
  localBridgeUrl: process.env.NEXT_PUBLIC_LOCAL_BRIDGE_URL || 'http://127.0.0.1:8787',
};
```

**Rules:**
- Default to `cloud` for Netlify production.
- Use local bridge only when `NEXT_PUBLIC_AI_OS_MODE=local`.
- Show visible mode status in the UI.
- Never expose secrets in `NEXT_PUBLIC_*` variables.

**Verification:**
- `npm run build`
- Confirm production still calls `/api/chat` by default.

---

## Task 3: Create Local Bridge Skeleton

**Objective:** Add a local backend that exposes the required API surface without exposing it to the LAN by default.

**Files:**
- Create: `bridge/package.json`
- Create: `bridge/src/server.ts`
- Create: `bridge/src/config.ts`
- Create: `bridge/src/hermes.ts`
- Create: `bridge/src/security.ts`
- Create: `bridge/.env.example`
- Create: `bridge/README.md`

**Endpoints:**
- `GET /api/health`
- `POST /api/chat`
- `POST /api/voice`
- `POST /api/image`
- `POST /api/video-plan`
- `POST /api/render-video`

**Security Defaults:**
- Bind to `127.0.0.1` only.
- Allow CORS only from:
  - `http://localhost:3000`
  - `http://127.0.0.1:3000`
  - optional configured origins
- Add request body limits.
- Add input validation.
- Add rate limit hooks.
- Reject requests missing local bridge auth token if `BRIDGE_AUTH_TOKEN` is configured.

**Hermes Chat Command:**

```bash
hermes chat -Q --source joffre-ai-os-bridge -q "$PROMPT"
```

**Acceptance Criteria:**
- `npm run dev` inside `bridge/` starts on `127.0.0.1:8787`.
- `curl http://127.0.0.1:8787/api/health` returns JSON.
- `/api/chat` can call Hermes CLI and return text.

---

## Task 4: Add Frontend Bridge Client

**Objective:** Route frontend requests to either Netlify `/api/chat` or local bridge endpoints based on mode.

**Files:**
- Create: `src/lib/bridgeClient.ts`
- Modify: `src/app/page.tsx`

**Behavior:**
- Cloud mode: use existing `/api/chat`.
- Local mode: use `${localBridgeUrl}/api/chat`.
- If local bridge is unavailable, show a clear error: “Local Hermes bridge is offline. Start it with `npm run dev` in `bridge/`.”
- Keep history format consistent.

**Acceptance Criteria:**
- Cloud mode still works after build.
- Local mode fails gracefully when bridge is down.
- Local mode works once bridge is running.

---

## Task 5: Replace Browser TTS With Server Voice Endpoint

**Objective:** Keep browser speech as fallback, but add realistic human voice generation through a server endpoint.

**Files:**
- Create: `src/app/api/voice/route.ts` for hosted/cloud voice if needed
- Create: `bridge/src/voice.ts`
- Modify: `src/app/page.tsx`

**Provider Priority:**
1. ElevenLabs-compatible TTS if `ELEVENLABS_API_KEY` is present.
2. Hermes configured TTS if available.
3. Browser `speechSynthesis` fallback.

**Behavior:**
- Voice Reply toggle controls autoplay.
- Speaker button generates/plays voice for the selected message.
- Cache generated audio URL/blob per message in frontend state.
- Do not generate audio until needed.

**Security:**
- Never expose ElevenLabs API keys in frontend code.
- Enforce input length limits.
- Return friendly errors on quota/key failures.

---

## Task 6: Upgrade UI Into Modular AI OS Dashboard

**Objective:** Replace the single hero/chat layout with a dashboard shell.

**Files:**
- Modify: `src/app/page.tsx`
- Modify: `src/app/globals.css`
- Optional create: `src/components/*`

**Modules:**
- Chat OS
- Pixel Engine
- Video Studio
- Voice Lab
- Memory
- Settings

**Layout:**
```txt
Left sidebar navigation
Main workspace
Right output preview panel
```

**UI Requirements:**
- Premium dark theme with optional light mode.
- Smooth state transitions.
- Mobile responsive layout.
- Loading, error, and empty states.
- Modern glass/liquid visual language.
- Clean typography and spacing.

**Acceptance Criteria:**
- Mobile and desktop layouts are usable.
- Chat remains the default module.
- Existing chat/image upload functionality still works.

---

## Task 7: Pixel Engine

**Objective:** Add image-generation controls and asset history.

**Files:**
- Create: `src/app/api/image/route.ts` or bridge endpoint integration
- Modify: dashboard module files

**UI Controls:**
- Prompt input
- Style presets
- Aspect ratio selector
- Generate button
- Preview panel
- Download button
- Regenerate button
- Asset history

**Style Presets:**
- Editorial
- Cinematic
- Luxury fashion
- Cyberpunk
- Product
- Album cover
- Poster
- Social media

**Provider:**
- Prefer local Hermes/image tool or configured provider through bridge.
- Keep keys server-side.

---

## Task 8: Video Studio + Remotion Foundation

**Objective:** Add a video planning and rendering workflow.

**Files:**
- Create: `remotion/Root.tsx`
- Create: `remotion/scenes/IntroScene.tsx`
- Create: `remotion/scenes/TextRevealScene.tsx`
- Create: `remotion/scenes/ImageScene.tsx`
- Create: `remotion/scenes/VoiceoverScene.tsx`
- Create: `remotion/components/CaptionLayer.tsx`
- Create: `remotion/components/BrandLowerThird.tsx`
- Create: `remotion/components/ProgressBar.tsx`
- Create: `remotion/components/CinematicTransition.tsx`
- Create: `remotion/scenes/OutroScene.tsx`
- Create: `hyperframes-adapter/README.md`

**Workflow:**
```txt
Prompt → Script → Scene list → Motion direction → Voiceover → Captions → Render preview → Export MP4
```

**Bridge Endpoints:**
- `/api/video-plan`: uses Hermes to create structured scenes.
- `/api/render-video`: uses Remotion CLI locally.

**Acceptance Criteria:**
- Prompt returns structured video plan JSON.
- Render endpoint can render a test MP4 locally.
- HyperFrames adapter folder exists but is not overbuilt yet.

---

## Task 9: Local Memory and Settings

**Objective:** Store creative preferences locally with consent.

**Files:**
- Create: `bridge/src/memory.ts`
- Create: `bridge/data/settings.json` or SQLite schema
- Modify: Settings module UI

**Memory Fields:**
- Preferred voice
- Brand tone
- Visual style
- Default aspect ratio
- Favorite video format
- Business/brand profile
- User creative preferences

**Rules:**
- Do not store sensitive data without explicit consent.
- Add export/delete controls.
- Keep frontend display clear about what is saved.

---

## Task 10: Security Hardening

**Objective:** Make the system safe enough for local tool execution.

**Files:**
- Modify: bridge security middleware
- Create: `docs/security/local-bridge-threat-model.md`

**Controls:**
- `.env` support
- Strict CORS
- Optional bridge auth token
- Rate limiting hooks
- Input validation
- API key protection
- Clear error handling
- Body size limits
- Audit/logging without secrets

**Explicit Non-Goals:**
- No public exposure of local bridge without authentication.
- No frontend API keys.
- No automatic local command execution from arbitrary public visitors.

---

## Recommended Build Order

1. Voice behavior fix.
2. Dashboard shell/module navigation.
3. Local bridge skeleton with health + chat.
4. Frontend bridge client/mode switch.
5. Voice Lab endpoint.
6. Pixel Engine.
7. Video planning endpoint.
8. Remotion render pipeline.
9. Memory/settings.
10. Security review and deployment docs.

---

## Verification Commands

Run from `/Users/user/Documents/driver-pay-log`:

```bash
npm run build
netlify deploy --prod --build --json
```

For local bridge once created:

```bash
cd bridge
npm install
npm run dev
curl http://127.0.0.1:8787/api/health
```

---

## First Safe Slice

Implement Task 1 now. It is low-risk, user-visible, and aligns the app with the required voice contract before deeper architecture work begins.
