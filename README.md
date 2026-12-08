# token-radar-makefun

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/GhostBladexSaber/token-radar-makefun/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/GhostBladexSaber/token-radar-makefun/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Pre-token protocols ranked by implied value, priced from live analogues in the same snapshot.

- Board: 178 rows (40 watchlist + 138 early), each with an implied value and an 8-step farm plan.
- Model: implied = TVL x category multiple x growth x maturity x chain. The category multiple is the winsorised median FDV/TVL of live protocols in that category, shrunk toward the overall median and capped at 0.45.
- Dashboard: `dashboard/` is a static page (no network) that renders the board, a detail view per protocol, filters, and a live-token view.

## Run it

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
```

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
