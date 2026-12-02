# Token Radar

[![Token Radar](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![Rank](https://make.fun/badge/token-radar-01/gen69x/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01)
[![Reward](https://make.fun/badge/token-radar-01/gen69x/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01)

A pre-token launch radar for the sealed DefiLlama snapshot used by make.fun bounty
`token-radar-01`. It ranks every protocol on the watchlist and adds the largest
pre-token protocols below it. One deterministic model scores every row; no protocol
name is special-cased.

## Run

```sh
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node --experimental-strip-types main.ts --input input/snapshot.json
```

Node 22.18 or later, standard library only, no network access.

## Output

`main.ts` writes the gate-shaped entry:

- `board.json`: ranked rows, each with its model multipliers and a seven-step farm plan
- `data.js`: the same data for the static dashboard
- `dashboard/`: the static page (no requests leave the page)
- `screenshots/`: the board, a detail view and a filtered view
- `dossier.json`: built by `vendor/makefun-board.ts` from the output above

## The model

For each pre-token protocol:

```text
base       = median mcap/TVL of live peers with at least $10M TVL
             (CEX, bridges, liquid staking, restaking, wrapped and versioned
             products excluded), recomputed from the snapshot every run
growth     = 1 + clamp(change_7d, -50, 100) / 100 * 0.35
maturity   = 0.65 + min(age_days, 1095) / 1095 * 0.35
category   = shrunk category median mcap/TVL, capped to 0.80..1.35
breadth    = 1 + 0.04 * log2(chains)
implied    = round(tvl_usd * base * growth * maturity * category * breadth)
```

The dashboard recomputes the same arithmetic from the multipliers carried in
`board.json`, so a reader can check every number without trusting the prose.
A category premium needs at least five live peers; one hot protocol cannot set a
sector. Watchlist slugs are always ranked, and the early rows never replace them.

## Limits

The snapshot records no token for these protocols. That is a record, not proof
that none exists or that one will launch. An implied value is a model, not a
price, a promise, or investment advice. Verify every protocol on its own official
app and docs before committing capital.

## License

MIT. See `LICENSE`.
