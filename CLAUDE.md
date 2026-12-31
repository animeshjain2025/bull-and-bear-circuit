1. Use free tools only to create the application.
2. **Work directly on `main`** — no feature branches or PRs. (Updated by the user on 2026-12-31: single-user, internal app used only by the investor, not customer-facing, so the earlier "ask before changing Production/Main" rule is retired. Still tell the user what changed.) Never touch any other repository (e.g. the user's "pages of joy" repo).

## Environment constraints (decided — do not re-ask)
3. **Node.js / npm cannot be installed on the developer machine** (company restriction). Never try to install or run node, npm, npx, pnpm, yarn, or `gh` locally, and do not ask the user about it again.
4. **All builds, tests and deploys run on GitHub** (GitHub Actions, free tier). Code is written locally as files; verification happens in CI. The local machine has only `git` and a browser.
5. Hosting: static SPA on **GitHub Pages**. Database/auth: **Supabase** free tier (schema changes are SQL files in `supabase/migrations/`, applied via the Supabase dashboard SQL editor or a GitHub Action — never via a local CLI).
6. The `prototype/index.html` file is a standalone, dependency-free clickable mockup (works by double-click, no tooling) — use it for local visual checks.

## Project notes
- Design, data model, wireframes and workflows: see `DESIGN.md`.
- Stack: React + TypeScript + Vite + Tailwind + Recharts + TanStack Query + Supabase (Postgres/Auth/RLS) + Yahoo Finance prices via Supabase Edge Function (India NSE/BSE, ₹).
- GitHub repo: https://github.com/animeshjain2025/bull-and-bear-circuit (public, personal account). Commit and push straight to `main`; pushing to `main` triggers the Pages deploy workflow.
- Core P&L logic lives in a pure module `src/domain/portfolio.ts` (average-cost method), mirrored by `positions()` in the prototype; unit-tested with Vitest in CI.
