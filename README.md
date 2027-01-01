# 🐂🐻 Bull & Bear Circuit

Track a Portfolio Manager's stock recommendations (buy zone, stop loss, sell range, holding period, allocation %, rationale), record your own trades, and monitor holdings and P&L. India (NSE/BSE, ₹). See [DESIGN.md](DESIGN.md) for the design, data model, wireframes and workflows.

> **No local Node.js.** The developer machine cannot install Node (company restriction), so nothing is built locally. Code is edited as files and pushed to `main`; **GitHub Actions** runs typecheck, tests and build, and deploys. For a no-tooling look at the UI open [`prototype/index.html`](prototype/index.html) in a browser.

## Stack (all free)
React + TypeScript + Vite + Tailwind · **Firebase** (Authentication + Firestore, free Spark plan) · GitHub Pages · GitHub Actions.
Supabase was dropped because supabase.com is blocked on the company network.

## Repository layout
| Path | Purpose |
|---|---|
| `src/domain/` | Pure logic with Vitest tests: average-cost P&L, trade preview/validation, recommendation status, alerts, CSV parser |
| `src/lib/` | Firebase client (`firebase.ts`), auth context, Firestore data hooks (`api.ts`), formatting |
| `src/pages/`, `src/components/` | UI: Dashboard, Recommendations, Holdings, Transactions, Closed trades, Settings, login |
| `public/` | PWA manifest and app icon (installable from the browser menu) |
| `firestore.rules` | Security rules — each user can only read/write `users/{their uid}/…` |
| `scripts/fetch-prices.mjs` | Fetches Yahoo Finance prices into Firestore (run by GitHub Actions only) |
| `scripts/fetch-research.mjs` | Fetches company profile, quarterly/annual figures, ratios (Yahoo Finance) and headlines (Google News RSS) into Firestore `research/{symbol}` |
| `.github/workflows/` | `ci.yml` (verify), `deploy.yml` (Pages), `prices.yml` (on-demand price update), `research.yml` (on-demand research update) |
| `prototype/index.html` | Standalone clickable mock-up |

## One-time setup (all in the browser)

### 1. GitHub
- Repo: `animeshjain2025/bull-and-bear-circuit`. Settings → Pages → **Source: GitHub Actions**.
- The app will be at `https://animeshjain2025.github.io/bull-and-bear-circuit/`.

### 2. Firebase (console.firebase.google.com, free Spark plan — no credit card)
1. **Add project** (turn Google Analytics off).
2. **Build → Authentication → Get started** → enable **Email/Password** (and **Google** if you want it).
   Then **Settings → Authorized domains → Add domain**: `animeshjain2025.github.io` (required, or sign-in fails with "unauthorized domain").
3. **Build → Firestore Database → Create database** → *Production mode* → location `asia-south1 (Mumbai)` (cannot be changed later).
4. Firestore → **Rules** tab → paste the contents of `firestore.rules` → **Publish**.
5. **Project settings (gear) → General → Your apps → Web (`</>`)** → register an app (no hosting) → copy the `firebaseConfig` values.

### 3. GitHub secrets (Settings → Secrets and variables → Actions → *Repository secrets*)
| Secret | Value (from `firebaseConfig`) |
|---|---|
| `VITE_FIREBASE_API_KEY` | `apiKey` |
| `VITE_FIREBASE_AUTH_DOMAIN` | `authDomain` |
| `VITE_FIREBASE_PROJECT_ID` | `projectId` |
| `VITE_FIREBASE_APP_ID` | `appId` |
| `FIREBASE_SERVICE_ACCOUNT` | *(only for live prices)* Firebase → Project settings → **Service accounts → Generate new private key** → paste the **entire JSON file contents** |

The four `VITE_…` values are public identifiers (safe in the browser); the **service account JSON is a real secret** — only ever paste it into GitHub Secrets, never into chat, files or commits.

### 4. Deploy
- Re-run **Actions → Deploy to GitHub Pages** (or push to `main`), then open the site and **create your account** on the login screen.
- Optional hardening: once your account exists, Firebase → Authentication → Settings → **User actions** → disable "Enable create (sign-up)" so nobody else can register.
- **Prices are updated on demand only** (no schedule). In the app click **⟳ Update prices** on the Recommendations tab. That button needs a one-time GitHub token: click *Set up Update prices* and follow the steps (fine-grained token, this repo only, *Actions: Read and write*; stored in your browser only). Without a token, run it manually under **Actions → Update prices → Run workflow** (there is a *Run on GitHub* link in the app), then click **Reload**.

## Workflow
- Single-user internal app: commit and push directly to `main`. **CI runs on every push** (typecheck, Vitest, build); check the Actions tab.
- `package-lock.json` can't be regenerated locally. When `package.json` changes, CI falls back to `npm install` and **commits the refreshed lockfile to `main`** — run `git pull` before your next push.
- **Private data stays out of git** (the repo is public): `*.xlsx`, `*.csv` and `private/` are git-ignored. Import the PM's recommendations through the app's *Import CSV* screen — never commit them.
- Recommendation levels are optional (the PM doesn't always give a range, stop loss or targets). CSV import needs a header row; a single `buy` price becomes a buy zone of exactly that price.
- When `firestore.rules` changes (for example the `research/{symbol}` rule added for the Research page), paste it into Firebase console → Firestore → Rules → **Publish** — rules are not deployed by GitHub.
- Prices come from Yahoo Finance (unofficial, ~15 min delayed). If a symbol has no price, use **Manual price** in the recommendation drawer.

## Using the app
- **Recommendations** — the PM's calls against current prices. Add one, or *Import CSV*. Open a row to see the price ladder, risk:reward and suggested quantity, record your decision, set a manual price, or *Record buy / Record sale*.
- **Transactions** — the ledger of every buy and sell (add / edit / delete, filter, export CSV). A sale larger than the shares held on its date is blocked, and a buy that a later sale depends on can't be deleted.
- **Holdings** — open positions at average cost (buy fees added to cost, sell fees deducted) with unrealized P&L, day change, status against the PM's stop/target, and allocation against the PM's %.
- **Dashboard** — totals, *Needs attention* (stop hit/near, target reached/near, holding period ending, new buy-zone entries), allocation, top gainers/losers.
- **Research** — open a recommendation and click *📑 Research*: company overview, last quarters' revenue / EBITDA / profit with Q-o-Q and Y-o-Y change, PE, PEG, ROCE, ROE, book value, free cash flow, and recent news. Data comes from an on-demand GitHub Action (**⟳ Refresh research** on the page, or Settings → *Refresh research for all stocks*). Caveats: Yahoo is unofficial and keeps only ~5 quarters, so Y-o-Y appears once the year-ago quarter has been captured by earlier refreshes; banks/NBFCs show n/a for EBITDA, ROCE and free cash flow; ETFs and unlisted IPOs have no financials; ROCE (and PEG when Yahoo has none) are calculated. Overviews are your own text — import them in Settings from a CSV (`symbol,overview`), kept out of git.
- **Closed trades** — each sale with realized P&L, days held, win rate and a monthly chart.
- **Settings** — investable capital, near-stop / near-target %, JSON backup, price token, sign out.
- **On a phone** the tabs move to a bottom bar. To install: open the site in Chrome/Safari → menu → *Add to Home screen*.

## Status
All planned phases are built: scaffold, domain logic, recommendations, trades & holdings, alerts & dashboard, closed trades, settings, and mobile/PWA polish. Not in scope: tax reporting, corporate actions (splits/bonus — adjust trades by hand), broker-statement import. See DESIGN.md §8 for the original plan.
