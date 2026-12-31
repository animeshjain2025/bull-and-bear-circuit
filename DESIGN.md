# Bull and Bear Circuit — Design Plan (Recommendation Tracker + Portfolio P&L)

## 1. Context
An investor receives stock recommendations from a Portfolio Manager (PM): symbol, **buy-price target/zone, stop loss, sell (target) range, holding period, allocation %, rationale**. The investor decides to buy any/all/none. The app must:
1. **Track PM recommendations** and show, with live (delayed) prices, which are in the buy zone, near stop loss, or at target.
2. **Record the investor's actual trades** (add / edit / delete buy & sell: price, qty, date, fees, link to recommendation).
3. **Monitor holdings and P&L** (unrealized, realized, vs. PM's targets/stop-loss, vs. suggested allocation).

Project constraints (CLAUDE.md): **free tools only**; **work directly on main (rule relaxed by user: single-user internal app)**. (Greenfield. No local Node/npm available — see CLAUDE.md; work is done via git + GitHub Actions + Supabase dashboard.)

Decisions confirmed with user: investor enters PM recs manually (+CSV import) · India NSE/BSE via Yahoo Finance · free cloud backend (sync + login). Single user (the investor).

## 2. Recommended Stack (all free tier)
| Concern | Choice | Why |
|---|---|---|
| Frontend | React + TypeScript + Vite, Tailwind CSS, Recharts, TanStack Query | Free, fast, responsive; PWA installable on phone |
| Backend/DB/Auth | **Firebase** free Spark plan (Authentication + Firestore) — *replaced Supabase, which is blocked on the company network* | Per-user data under `users/{uid}/…`, isolated by Firestore security rules; email+password / Google login; P&L is computed client-side from the ledger |
| Price feed | Yahoo Finance chart endpoint (`RELIANCE.NS`, `500325.BO`) fetched by a **scheduled GitHub Action** (every 15 min in market hours) and written to Firestore `prices/{symbol}`; app reads it and supports manual override | Free; no Cloud Functions needed (Blaze plan is paid); avoids browser CORS; unofficial & ~15 min delayed → "as of" timestamp |
| Hosting | **GitHub Pages** (free) | Static SPA (HashRouter, no server rewrites needed) |
| CI/CD | **GitHub Actions** (free) — typecheck, test, build; deploy to Pages on merge to main | **Node cannot be installed locally (company restriction)** — all build/test runs on GitHub; deploy runs on every push to main (single-user internal app; no feature branches) |
| Tests | Vitest (P&L math) in CI; Playwright (e2e) later in CI | Free; nothing runs locally except the no-tooling `prototype/index.html` |

Risk: Yahoo endpoint is unofficial (mitigated by manual price entry); GitHub pauses scheduled workflows after 60 days of repo inactivity (re-enable in Actions).

## 3. Data Model (Postgres)
- **recommendations**: id, user_id, symbol, exchange(NSE/BSE), company_name, rec_date, buy_low, buy_high, stop_loss, target_low, target_high, holding_period_days (or text "6–12 months"), allocation_pct, rationale, status(`watching|buy_zone|bought|closed|stop_hit|target_hit|expired|dismissed`), investor_decision(`pending|taken|skipped`), notes
- **transactions** (the ledger — source of truth): id, user_id, recommendation_id (nullable — allows non-PM trades), symbol, type(`BUY|SELL`), qty, price, fees, trade_date, notes
- **price_cache**: symbol, last_price, prev_close, day_change_pct, as_of, source(`yahoo|manual`)
- **settings**: user_id, total_investable_capital (for allocation % → ₹), currency, alert thresholds (e.g. "near stop loss" = within 3%)
- **Derived (computed in a pure TS module, not stored):** per-symbol qty, **average cost**, invested, current value, unrealized P&L (₹,%), realized P&L (on SELL vs average cost), XIRR/holding days, % of capital allocated vs PM's allocation %, distance to stop loss/target.
- RLS: every table `user_id = auth.uid()`.

## 4. Business Rules
- Rec status is **auto-suggested** from price: price in [buy_low, buy_high] → *Buy Zone*; ≤ stop_loss → *Stop Hit*; ≥ target_low → *Target Reached*; holding period elapsed → *Review/Expired*. Investor can override.
- Recording a BUY linked to a rec sets decision=`taken`, status=`bought`; selling the full qty moves it to `closed`.
- Edit/delete of a transaction recomputes position + realized P&L (ledger replay). Blocks SELL qty > held qty.
- Suggested allocation: `allocation_pct × investable capital` → suggested qty at buy price; shown vs actual invested.
- Cost method: **average cost** (v1). Out of scope v1: tax (STCG/LTCG), brokerage-statement import, corporate actions (splits/bonus — manual adjust via edit).

## 5. Navigation / Information Architecture
Top-level tabs: **Dashboard · Recommendations · Holdings · Transactions · Closed Trades · Settings**

## 6. Mock-up Screens (wireframes)

### 6.1 Dashboard
```
┌──────────────────────────────────────────────────────────────────────────────┐
│ 🐂🐻 Bull & Bear Circuit   Dashboard│Recommendations│Holdings│Transactions│Closed│⚙   ⟳ Prices as of 14:32 IST │
├──────────────────────────────────────────────────────────────────────────────┤
│ ┌─Invested──┐ ┌─Current Value─┐ ┌─Unrealized P&L─┐ ┌─Realized P&L─┐ ┌─Day Chg─┐ │
│ │ ₹4,85,000 │ │  ₹5,32,400    │ │ +₹47,400 ▲9.8% │ │  +₹12,300    │ │ -0.6% ▼ │ │
│ └───────────┘ └───────────────┘ └────────────────┘ └──────────────┘ └─────────┘ │
│ ┌─ Portfolio value over time (line) ──────────┐ ┌─ Allocation: actual vs PM ───┐ │
│ │      ╱╲    ╱╲___╱‾‾                         │ │ INFY   ████████ 12% / 15%     │ │
│ │ ____╱  ╲__╱                                  │ │ HDFCBK ██████   9%  / 10%     │ │
│ └──────────────────────────────────────────────┘ │ Cash   ███████ 41%            │ │
│                                                   └───────────────────────────────┘ │
│ ┌─ Needs attention ────────────────────────────────────────────────────────────┐ │
│ │ 🟢 TCS      ₹3,910 entered BUY ZONE (3,900–3,950)         [Record buy] [Skip]  │ │
│ │ 🔴 TATAMOT  ₹812 is 2.1% above STOP LOSS ₹795             [View]               │ │
│ │ 🎯 INFY     ₹1,905 reached TARGET (1,880–1,950)           [Record sell]        │ │
│ │ ⏳ ITC      holding period ends in 5 days                 [Review]             │ │
│ └──────────────────────────────────────────────────────────────────────────────┘ │
│ Top gainers / losers (holdings)        New recommendations pending decision: 3  → │
└──────────────────────────────────────────────────────────────────────────────┘
```

### 6.2 Recommendations list
```
Recommendations                         [+ Add Recommendation] [⬆ Import CSV]
Filter: [All▾] Status:[Pending▾] Search:[________]   Sort:[Newest▾]
┌────┬────────┬────────┬────────────┬────────┬────────────┬───────┬──────┬──────────┬────────┐
│Date│ Stock  │  CMP   │ Buy Zone   │ Stop   │ Target     │Alloc %│Period│ Status   │Action  │
├────┼────────┼────────┼────────────┼────────┼────────────┼───────┼──────┼──────────┼────────┤
│12/12│TCS     │ 3,910  │3,900–3,950 │ 3,700  │4,300–4,500 │ 10%   │12 mo │🟢BuyZone │[Buy]   │
│05/12│INFY    │ 1,905  │1,700–1,750 │ 1,620  │1,880–1,950 │ 15%   │ 9 mo │🎯Target  │[Sell]  │
│28/11│TATAMOT │   812  │  780–820   │   795  │ 950–1,000  │  8%   │ 6 mo │🔴Near SL │[View]  │
│20/11│ITC     │   465  │  440–455   │   420  │  520–540   │  6%   │ 3 mo │⚪Watching│[Skip]  │
└────┴────────┴────────┴────────────┴────────┴────────────┴───────┴──────┴──────────┴────────┘
(row click → detail drawer)   Price-range bar per row:  SL ──●──[buy zone]────[target]
```

### 6.3 Recommendation detail (drawer)
```
┌ TCS · NSE ─ Recommended 12 Dec 2026 ────────────────────────── [Edit] [Delete] ┐
│ CMP ₹3,910 (+0.4%)   Status: 🟢 In buy zone   Decision: ○Pending ○Taken ○Skipped │
│ Price ladder:  SL 3,700 ─── Buy 3,900–3,950 ──●3,910── Target 4,300–4,500        │
│ Risk/Reward: risk 5.4% · reward 10–15% · R:R ≈ 1 : 2.4                           │
│ Holding period: 12 months (ends 12 Dec 2027)   Allocation: 10% ≈ ₹50,000 → 12 sh │
│ Rationale: "Strong deal pipeline, margin expansion, attractive vs 5-yr PE…"      │
│ Linked trades:  BUY 10 @3,920 on 14 Dec  [edit]                                  │
│ [ Record Buy ▶ ]  [ Mark Skipped ]  [ Add note ]            Mini price chart ╱╲╱ │
└──────────────────────────────────────────────────────────────────────────────────┘
```

### 6.4 Add / Edit Recommendation
```
┌ Add Recommendation ──────────────────────────────────────┐
│ Symbol* [TCS      🔍]  Exchange (•NSE ○BSE)  Name: auto   │
│ Date* [12-Dec-2026]                                       │
│ Buy price  low [3900]  high [3950]                        │
│ Stop loss* [3700]      Sell range low [4300] high [4500]  │
│ Holding period [12] [months▾]   Allocation % [10]         │
│ Rationale [multi-line text...........................]    │
│ ⚠ Validation: stop < buy low < target low                 │
│                           [Cancel]  [Save]  [Save & add]  │
└───────────────────────────────────────────────────────────┘
```

### 6.5 Holdings
```
Holdings                                    [+ Record Trade]    View: [Table|Cards]
┌────────┬─────┬────────┬────────┬─────────┬──────────┬──────────────┬───────┬─────────────┬──────────┐
│ Stock  │ Qty │Avg Cost│  CMP   │Invested │ Value    │ Unrealized   │ Day % │ vs PM plan  │ Alloc    │
├────────┼─────┼────────┼────────┼─────────┼──────────┼──────────────┼───────┼─────────────┼──────────┤
│ INFY   │ 60  │ 1,720  │ 1,905  │1,03,200 │1,14,300  │+11,100 ▲10.7%│ +0.5% │🎯 In target │12% / 15% │
│ HDFCBK │ 40  │ 1,640  │ 1,602  │ 65,600  │ 64,080   │ -1,520 ▼2.3% │ -0.2% │ SL 1,500 4%↓│ 9% / 10% │
│ TCS    │ 10  │ 3,920  │ 3,910  │ 39,200  │ 39,100   │   -100 ▼0.3% │ +0.4% │ In buy zone │ 8% / 10% │
├────────┼─────┴────────┴────────┼─────────┼──────────┼──────────────┴───────┴─────────────┴──────────┤
│ Total  │                       │4,85,000 │5,32,400  │ +47,400 ▲9.8%                                  │
└────────┴───────────────────────┴─────────┴──────────┴────────────────────────────────────────────────┘
Row click → Position detail: lots table, avg-cost math, P&L chart, linked rec, [Add buy] [Sell] [Edit] [Delete]
```

### 6.6 Record / Edit Trade (modal)
```
┌ Record Trade ─────────────────────────────────────────┐
│ Type (•BUY ○SELL)   Stock* [INFY ▾ — from recs/any]    │
│ Linked recommendation: [INFY · 05 Dec 2026 ▾] (opt.)   │
│ Quantity* [20]   Price* [1,720.00]   Fees [₹ 35.00]    │
│ Trade date* [14-Dec-2026]   Notes [..................] │
│ ── Preview ──────────────────────────────────────────  │
│ Amount ₹34,400 · New avg cost ₹1,720 · New qty 60      │
│ vs PM buy zone 1,700–1,750 ✅ inside zone · alloc 12%   │
│ (SELL) Realized P&L: +₹3,700 (+10.7%)                  │
│ ⚠ Errors: SELL qty > held qty; date in future          │
│                                  [Cancel]  [Save]      │
└────────────────────────────────────────────────────────┘
```

### 6.7 Transactions (ledger) — add / edit / delete
```
Transactions  [+ Add]  Filter: stock[All▾] type[All▾] date[range]   [⬇ Export CSV]
│ Date   │Type│Stock │Qty │ Price │ Fees │ Amount │ Rec link │ ✎ edit │ 🗑 delete │
│14-Dec  │BUY │INFY  │ 20 │1,720  │  35  │ 34,435 │ ✔        │  ✎     │  🗑       │
│02-Dec  │SELL│WIPRO │ 50 │  520  │  40  │ 25,960 │ —        │  ✎     │  🗑       │
Delete confirm: "Delete BUY INFY 20 @1,720? Holdings and P&L will be recalculated." [Cancel][Delete]
```

### 6.8 Closed Trades / Realized P&L
```
Closed Trades   Period [FY 2026-27▾]     Realized total: +₹12,300   Win rate 67% (4/6)
│Stock │ Buy date │Sell date│Qty│Avg buy│Avg sell│Realized P&L │ Held │ vs PM target │
│WIPRO │ 10-Aug   │02-Dec   │50 │  480  │  520   │ +₹1,960 ▲8.3%│ 114d │ ✅ hit       │
│ZOMATO│ 01-Sep   │15-Nov   │100│  210  │  188   │ -₹2,200 ▼10.5│ 75d  │ ❌ SL hit    │
Chart: realized P&L by month (bars)
```

### 6.9 Settings
Investable capital · alert thresholds (near-SL %, near-target %) · price refresh interval · default exchange · export/import JSON/CSV backup · account (login/logout) · "Prices source status".

### 6.10 Responsive / mobile
Bottom tab bar (Dashboard, Recs, Holdings, +, More). Tables become cards; "+" FAB opens Record Trade. Installable PWA.

## 7. Workflows

### 7.1 End-to-end user journey
```mermaid
flowchart TD
  A[PM sends recommendation] --> B[Investor adds rec / imports CSV]
  B --> C[Rec status: Watching; price tracked]
  C --> D{Price in buy zone?}
  D -- no --> C
  D -- yes --> E[Dashboard alert: Buy Zone]
  E --> F{Investor decision}
  F -- Skip --> G[Status: Skipped/Dismissed]
  F -- Buy --> H[Record BUY trade linked to rec]
  H --> I[Holding created; P&L tracked live]
  I --> J{Target hit / Stop hit / Period ended?}
  J -- no --> I
  J -- yes --> K[Alert → investor reviews]
  K --> L[Record SELL trade]
  L --> M[Realized P&L → Closed Trades]
```

### 7.2 Recommendation status lifecycle
```mermaid
stateDiagram-v2
  [*] --> Watching: add rec
  Watching --> BuyZone: price in buy range
  BuyZone --> Watching: price leaves range
  Watching --> Dismissed: investor skips
  BuyZone --> Bought: record BUY
  Watching --> Bought: record BUY
  Bought --> Bought: add more / partial sell
  Bought --> TargetHit: price >= target_low
  Bought --> StopHit: price <= stop_loss
  TargetHit --> Closed: SELL all
  StopHit --> Closed: SELL all
  Bought --> Closed: SELL all
  Watching --> Expired: holding period lapsed w/o buy
```

### 7.3 Trade CRUD & recalculation
Add/Edit/Delete trade → validate (qty>0, price>0, no oversell when replaying ledger by date) → write to `transactions` → recompute position (avg cost, qty, realized P&L) → refresh Holdings, Dashboard, linked rec status → toast with Undo (soft-delete 10 s).

### 7.4 Price refresh
App open / every 5 min / manual ⟳ → client calls Edge Function with symbols from open recs + holdings → function fetches Yahoo (batched), writes `price_cache` → UI updates, shows "as of" time. On failure: show stale badge; user can type a manual price.

### 7.5 Auth & sync
Sign-up/login (email magic link or Google) → Firebase session → rules-scoped Firestore queries → same data on phone and laptop.

## 8. Implementation Phases (after approval)
1. **Scaffold** — Vite+React+TS+Tailwind, Firebase project, Firestore rules, auth. (Init git repo; work on a feature branch.)
2. **Core domain** — pure `portfolio.ts` (avg cost, realized/unrealized, allocation, status rules) with Vitest tests.
3. **Recommendations** — CRUD, validation, CSV import, list + detail drawer.
4. **Transactions & Holdings** — trade modal with preview, ledger CRUD, holdings table, position detail.
5. **Prices & alerts** — Edge Function, cache, status auto-detection, Dashboard "Needs attention".
6. **Dashboard, Closed Trades, Settings, export/import**, charts.
7. **Polish** — responsive/PWA, empty states, error handling, README, GitHub Actions + Pages deploy.
**Per CLAUDE.md (updated): single-user internal app — work and deploy directly from `main`; no feature branches.**

## 9. Verification
- Unit tests: avg cost after multiple buys, partial sells, edit/delete replay, oversell rejection, status transitions, allocation math (hand-computed fixtures).
- E2E (Playwright): add rec → price enters zone → record buy → holding P&L correct → sell → appears in Closed Trades; edit/delete trade recalculates.
- Manual: run `npm run dev`, verify in browser pane at desktop and mobile widths; test Yahoo failure fallback (disconnect) and manual price override; RLS check with a second account (cannot see first user's data).
- Confirm all dependencies/services are on free tiers (CLAUDE.md rule 1).

## 10. Open Items to Confirm
- Mock-ups here are wireframes; after approval I can produce clickable HTML prototype of the key screens as first deliverable (optional).
- Currency ₹ only in v1; BSE/NSE only; no tax reporting.
