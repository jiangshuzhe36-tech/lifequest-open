# LifeQuest

LifeQuest is a local-first, privacy-friendly, open-source life dashboard that turns everyday action into quests, micro-adventures, progress, and real-world rewards.

## Highlights

- Daily, weekly, and one-off quests with reversible per-step weekly progress and an auditable XP and coin ledger.
- Time-, energy-, context-, and topic-aware micro-adventure matching.
- Built-in anti-scroll, programming, music, and chemistry decks.
- Full custom card and deck management: inspect, edit, rename, recolor, import, export, and safe deletion with history preserved.
- Optional “again / growing / mastered” learning feedback, 1 / 3 / 7-day starting intervals, due counts, and guaranteed due-card priority without changing earned rewards.
- A 12-achievement catalog with permanent unlocks, bronze/silver/gold tiers, explicit one-time claims, and auditable rewards.
- Reward shop categories, filters, stable sorting, affordability progress, editing, reversible archiving, claimable coupons, and snapshot-safe refunds.
- Daily journal, 7/28-day effective-XP trends, rolling-period comparison, task/adventure composition, cumulative growth, and streaks.
- Schema-3 JSON backup and restore with strict identity, date, achievement, relationship, and ledger validation, protected raw-data recovery, and migration from schemas 1/2 or the legacy v4 HTML.
- Responsive UI with modal focus management, reduced-motion support, and an offline app shell.

## Privacy

There is no account, telemetry, advertising, or default data upload. Your tasks and journal live in the current browser's local storage. Export a backup before clearing browser data, changing devices, or moving to another domain. Backups are plain-text JSON and may contain private notes.

## Development

Node.js 22.13+ is required.

```bash
npm install
npm run dev
npm run lint
npm run typecheck
npm test
npm run build
```

See [README.md](README.md) for the full Chinese documentation, [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the design, and [docs/DECK_FORMAT.md](docs/DECK_FORMAT.md) for custom decks.

Code is MIT licensed. Original built-in card copy is available under CC BY 4.0.
