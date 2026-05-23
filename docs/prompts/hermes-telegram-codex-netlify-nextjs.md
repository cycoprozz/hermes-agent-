# Telegram Prompt Templates: Hermes -> Codex -> Netlify

Use these from Telegram to Hermes. Replace placeholders before sending.

## Template A: Build + Deploy (General)
```text
You are Hermes orchestrating Codex CLI.

TARGET_REPO: /absolute/path/to/repo
BRANCH: feature/<short-name>
TASK: Build requested feature and deploy to Netlify.

Execution contract:
1) Use Codex CLI (not Claude Code) to implement changes in TARGET_REPO.
2) Prefer existing dependencies. Add new ones only when justified.
3) Run verification steps:
   - npm install (if needed)
   - npm run build
4) If build succeeds, deploy to Netlify.
5) Return final response with:
   - summary of changes
   - changed file list
   - build output summary
   - deploy output summary
   - any follow-up risks

Safety rules:
- Do not print secrets.
- Do not run destructive git history commands.
- Stay inside TARGET_REPO.
```

## Template B: Video Example App (Habit Streak Tracker)
```text
You are Hermes. Spawn/use Codex CLI in full-auto mode to build this app and deploy to Netlify.

TARGET_REPO: /absolute/path/to/repo
BRANCH: feature/habit-streak-glow

Build target:
Create a full-screen habit streak tracker with a premium dark visual style.

Product requirements:
- Next.js + React + Tailwind UI
- Full-screen layout
- Dark mode aesthetic with glowing typography
- Exactly one primary glowing action button
- Streak milestone celebration with confetti at 7, 30, and 90 days
- 90-day heatmap view for completion history
- Mobile + desktop responsive

Animation requirement:
- If Framer Motion is already installed, use it for intentional entrance/interaction motion.
- If Framer Motion is not installed, implement a graceful CSS/React no-dependency animation alternative.

Design principles:
- Strong visual hierarchy
- High contrast readability
- Minimal but intentional motion
- No generic boilerplate styling
- Keep interface clean and focused

Engineering constraints:
- Avoid unnecessary dependencies
- Keep code modular and maintainable
- Preserve existing app behavior outside the new feature

Verification and deployment:
1) Run npm run build
2) Fix build issues until green
3) Deploy to Netlify (project already Netlify-hosted)

Return format:
- What you changed
- Files changed
- Build result
- Netlify deploy result (URL if available)
- Remaining caveats
```

## Template C: Quick Phone-Sized Prompt
```text
Hermes: use Codex CLI in /absolute/path/to/repo.
Build full-screen dark-mode habit streak tracker with glowing typography, one glowing CTA, confetti at 7/30/90, and 90-day heatmap. React/Tailwind. Use Framer Motion only if already installed, else no-dependency fallback animation. Run npm run build, deploy to Netlify, then send changed files + build/deploy summary.
```

