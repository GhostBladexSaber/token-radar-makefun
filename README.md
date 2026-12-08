# Token Radar — radar-2

Pre-token protocols ranked by implied value, priced from live analogues in the same snapshot.

- Board: 178 rows (40 watchlist + 138 early), each with an implied value and an 8-step farm plan.
- Model: implied = TVL x category multiple x growth x maturity x chain. The category multiple is the winsorised median FDV/TVL of live protocols in that category, shrunk toward the overall median and capped at 0.45.
- Dashboard: `dashboard/` is a static page (no network) that renders the board, a detail view per protocol, filters, and a live-token view.
- Run: `MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>`
