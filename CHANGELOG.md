# Changelog

## 1.2.0 - 2026-08-31

- Added optional learning mastery feedback with “again”, “growing”, and “mastered” review intervals, due-card counts, and guaranteed due-card priority in learning mode.
- Added explicit one-step undo and redo controls for partial weekly quest progress, including correct reward reversal and re-earning behavior.
- Upgraded backups to schema 2 while preserving schema-1 data without inventing learning history.
- Hardened full-backup imports against duplicate IDs and journal dates, impossible dates, orphaned cards or transactions, inconsistent run snapshots, malformed reversals, and duplicate active reward sources.
- Required modern deck files to use schema 1 and contain exactly one deck, while retaining legacy four-bucket deck migration.
- Expanded domain and persistence coverage to 46 automated tests.

## 1.1.0 - 2026-08-31

- Added complete custom deck and card management: rename, describe, recolor, inspect, edit, export, and safely delete while preserving historical run snapshots.
- Added editable reward goals, Boss names, and counter-skills in character settings.
- Kept anti-scroll cards out of learning mode and made returning to Today the primary action after a completed adventure.
- Fixed reversed rewards appearing in daily XP or streaks, and protected task cadence and targets after activity history exists.
- Prevented corrupt or future-version local data from being silently overwritten; raw data can now be exported before recovery.
- Preserved legacy completed-task ledger invariants during v4 migration and refreshed the local day across midnight.
- Improved modal keyboard focus, switch names and focus states, contrast, reduced-motion handling, and offline shell precaching.
- Expanded domain and persistence coverage to 20 automated tests.

## 1.0.0 - 2026-08-30

- Rebuilt the single-file v4 prototype as a maintainable React and TypeScript application.
- Added daily, weekly, and one-off quests with an auditable reward ledger.
- Added context-aware micro-adventure matching and four built-in decks.
- Added custom cards, deck import/export, full backup/restore, and legacy HTML migration.
- Added reward coupons, refunds, journal, journey analytics, badges, responsive design, accessibility states, and offline app shell.
- Added automated domain tests, CI, privacy, security, architecture, and contribution documentation.
