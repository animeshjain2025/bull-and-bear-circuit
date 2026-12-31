# 🐂🐻 Bull & Bear Circuit

Track a Portfolio Manager's stock recommendations (buy zone, stop loss, sell range, holding period, allocation %, rationale), record your own trades, and monitor holdings and P&L. India (NSE/BSE, ₹). See [DESIGN.md](DESIGN.md) for the design, data model, wireframes and workflows.

> **No local Node.js.** The developer machine cannot install Node (company restriction), so nothing is built locally. Code is edited as files, and **GitHub Actions** runs typecheck, tests and build. For a no-tooling look at the UI open [`prototype/index.html`](prototype/index.html) in a browser.

## Stack (all free tier)
React + TypeScript + Vite + Tailwind · Supabase (Postgres, Auth, RLS, Edge Functions) · GitHub Pages · GitHub Actions.

## Repository layout
| Path | Purpose |
|---|---|
| `src/domain/portfolio.ts` | Pure average-cost P&L and recommendation-status logic (+ `portfolio.test.ts`) |
| `src/lib/` | Supabase client, auth context |
| `src/pages/`, `src/components/` | UI (currently login + shell + placeholders) |
| `supabase/migrations/` | SQL schema with Row Level Security |
| `supabase/functions/prices/` | Edge Function fetching Yahoo Finance prices |
| `.github/workflows/` | `ci.yml` (verify), `deploy.yml` (Pages), `supabase-deploy.yml` (manual DB/function deploy) |
| `prototype/index.html` | Standalone clickable mock-up |

## One-time setup (all in the browser)
1. **GitHub:** repository `animeshjain2025/bull-and-bear-circuit` (public). Push to `main`.
   Settings → Pages → *Source: GitHub Actions*.
2. **Supabase:** create a free project at supabase.com.
   - Run `supabase/migrations/20261231000000_init.sql` in *SQL Editor* **or** use the manual workflow below.
   - Authentication → URL Configuration: set *Site URL* and add a *Redirect URL* of `https://<user>.github.io/<repo>/`.
   - (Optional) Authentication → Providers → enable Google.
3. **GitHub secrets** (Settings → Secrets and variables → Actions):
   - `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (Supabase → Project Settings → API; the anon key is public by design — RLS protects the data)
   - For `supabase-deploy.yml` only: `SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_REF`, `SUPABASE_DB_PASSWORD`
4. Run **Actions → Supabase deploy (manual)** with `apply` to push migrations and the `prices` function.
5. Every push to `main` triggers **Deploy to GitHub Pages**.

## Workflow
- Single-user internal app: commit and push directly to `main`. **CI runs on every push** (typecheck, Vitest, build); check the Actions tab after pushing.
- `package-lock.json` is committed (generated once by CI). To change dependencies, edit `package.json` and let CI regenerate it via `npm install` — never hand-edit the lockfile.
- Never commit secrets; only the public anon key is used in the browser.

## Status
- Phase 1 (scaffold): done — auth shell, schema, price function, CI/CD, domain module with tests.
- Phase 3 (recommendations): done — list with filters/search, status from live price, add/edit/delete, CSV import, detail drawer (risk:reward, suggested qty, decision, manual price override), price refresh via the `prices` Edge Function.
- Next: Phase 4 trades & holdings, then Phase 5 alerts, Phase 6 dashboard/closed/settings (see DESIGN.md §8).
