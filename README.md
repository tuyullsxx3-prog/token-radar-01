# Token Radar — which pre-token protocol is worth farming next

[![competition](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/tuyullsxx3-prog/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/tuyullsxx3-prog/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A radar for the make.fun competition **Build the best token launch radar**
(`token-radar-01`, $1,325 in rewards, 1st place $1,000). It reads a sealed
DefiLlama snapshot of 758 protocols, ranks the 198 pre-token protocols by
an implied launch value, and shows how to farm each one.

## The model (fitted at run time, nothing hardcoded)

`implied_value = 10^(a + b·log10(TVL)) × (category median mcap/TVL ÷ global median)^0.25 × (1 + 0.25·clamp(change_7d, −20, 20)/100)`

The log-log fit is computed from the snapshot's own launched peers
(128 protocols with a positive recorded market cap) every time the program
runs. Every candidate term was tested held-out twice — two hash splits and
two time splits — and only terms that beat the bare log-log fit in the
majority of splits were kept, at quarter strength. Category ratio, growth,
age and chain-count terms at full strength all lost to the bare fit in at
least half the splits, so they were dropped or shrunk. The held-out table
is in the dashboard and in `board.json`.

Token odds are descriptive: the share of protocols in the same category
that record a launched token, shrunk toward the global 17% launch rate.
They say how often peers launched — never that a protocol will.

## Integrity strip

The dashboard shows the data checks the program runs on every build:
758 protocols, 40 on the watchlist (all covered), 0 duplicate slugs,
16 protocols with a token mcap of 0 or less (a DefiLlama placeholder,
excluded from the fit), 4 missing 7-day changes, 113 missing listed dates,
and the mcap/TVL outliers among launched peers. Every protocol here
*records no token* in the snapshot — that is the record, never proof it
has none.

## Run it

```sh
node main.ts --input /input/snapshot.json --output /output
```

Node 22, standard library only, no network. Reads the snapshot, writes
`board.json` (198 rows), `data.js`, copies `dashboard/` and `screenshots/`,
and writes `dossier.json` with the kit's `buildDossier`. Two runs write
the same bytes.

## Layout

- `main.ts` — entrypoint: IO, board, data, dossier
- `lib/model.ts` — the fit, the ranking, farm plans, integrity checks
- `vendor/makefun-board.ts` — the kit's dossier library, unchanged
- `dashboard/` — the page: sortable/filterable board, detail view per protocol
- `screenshots/` — board, detail, filtered views of the dashboard
