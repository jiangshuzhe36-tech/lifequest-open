# Security Policy

## Supported version

Security fixes are applied to the latest release on the default branch.

## Reporting a vulnerability

Please do not open a public issue for an unpatched vulnerability. Use GitHub's private vulnerability reporting feature when available, or contact the maintainers through a private channel listed in the repository profile.

Include the affected version, reproduction steps, impact, and a minimal proof of concept. Remove private tasks, journal content, backups, tokens, and personal identifiers.

## Security model

LifeQuest is local-first and does not provide authentication or cloud synchronization. Imported files are size-limited, normalized, and rendered as text. Legacy HTML migration parses saved JSON without executing the document. The project intentionally avoids remote scripts and telemetry.

