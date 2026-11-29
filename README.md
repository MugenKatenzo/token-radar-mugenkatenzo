# token-radar-mugenkatenzo

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/MugenKatenzo/token-radar-mugenkatenzo/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/MugenKatenzo/token-radar-mugenkatenzo/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar that ranks every pre-token protocol in the sealed DefiLlama snapshot — the full field, not a capped sample — by an implied value built from the snapshot's own figures. Each category is priced from its tokenised peers (the median market-cap-to-TVL ratio, shrunk toward the global median), then adjusted for seven-day growth, age with no token, and chain breadth. Every row carries its own arithmetic and a concrete seven-step farm plan matched to its category, with costs, times and a closing totals line that adds the whole commitment up. The dashboard is a static page: a sortable, filterable board that shows each row's peer multiple and how many peers stand behind it, a detail view per protocol that shows how its value is built, and the already-launched protocols shown apart as the peer evidence.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <dir holding snapshot.json>
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=mugenkatenzo&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
