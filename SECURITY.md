# Security

Aurum Chess is a static, offline web app. It has no server code, no accounts, no network calls
and no third-party scripts; everything lives in the browser's localStorage on one device.

## Threat model

| Surface | Risk | Control |
|---|---|---|
| Player names, whispers, PGN headers | Script injection via shared device or imported files | All text is HTML-escaped; names are stripped of control characters and `<>` and capped at 24 chars; whispers at 90 |
| Backup import (`.json`) | Prototype pollution, oversized files, malformed data | 5 MB limit; `__proto__`/`constructor`/`prototype` keys dropped; every field validated against an allow-list (modes, bots, time controls, hex colours, clamped numbers) before anything is written |
| PGN import | Oversized input | 200 000-character limit; moves replayed through chess.js |
| Saved game / archive in localStorage | Tampered storage | Setups, clocks and whispers are re-sanitized on resume and replay |
| Colours in generated markup | CSS injection | Only `#rrggbb` accepted; applied through CSSOM, never via `style=""` |
| Hosting (Vercel) | XSS, clickjacking, data leaks via referrer or embedding | Strict CSP (`default-src 'none'`, no `unsafe-inline`/`unsafe-eval`, `frame-ancestors 'none'`, `base-uri 'none'`, `form-action 'none'`), HSTS preload, COOP/COEP/CORP, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, locked-down Permissions-Policy |
| Third-party code | Supply-chain tampering | chess.js is vendored and pinned by SHA-256 in `tests/security.test.js` |
| Repository | Leaked secrets, unsafe code | CI runs the tests, gitleaks and CodeQL on every push |
| Crawlers | Content scraping | `robots.txt` blocks AI crawlers; tests and CI files are excluded from deploys |

Trusted Types is not enforced yet: the UI still renders escaped HTML strings through `innerHTML`.

"Erase all data" in Settings removes every key the app stores on the device.

## Reporting

Please open a private security advisory on the GitHub repository rather than a public issue.
