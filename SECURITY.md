# Security Policy

## Supported Versions

Security fixes are applied to the latest commit on the `main` branch.

| Version / Branch | Supported |
| :--- | :--- |
| `main` (latest) | ✅ |
| Older commits / forks | ❌ |

---

## Security Architecture Summary

SKYHOP Arcade enforces server-authoritative game verification and web security controls documented in detail in [`docs/ANTI_CHEAT.md`](docs/ANTI_CHEAT.md):

- **Authentication & Sessions:** `scrypt` password hashing with 16-byte random salts (`timingSafeEqual`), SHA-256 hashed session tokens in `HttpOnly` `SameSite=Lax` cookies, and server-validated CSRF headers.
- **Input & Transport Hardening:** Fastify v5 + `@fastify/helmet`, Zod request schema validation, rate limiting, and 512 KB payload caps.
- **Economy Integrity:** Atomic conditional Prisma transactions (`balance >= price`) with unique inventory and `idempotencyKey` constraints.
- **Score Verification:** Deterministic 60 TPS server-side replay re-simulation (`@skyhop/game-core`) with wall-clock time-dilation checks and cadence flagging.

---

## Reporting a Vulnerability

**Do not open a public GitHub issue or pull request** for security vulnerabilities, authentication/CSRF bypasses, economy exploits, or leaked credentials.

Report findings privately through either channel:
1. **GitHub Private Vulnerability Reporting:** Use **Security → Advisories → Report a vulnerability** on [`MossaJehad/kaboom-web-game`](https://github.com/MossaJehad/kaboom-web-game/security/advisories/new) (when enabled).
2. **Email:** Send an encrypted or clearly labeled report to `moosa.jehad65@gmail.com` with the subject `[SECURITY] kaboom-web-game: <brief summary>`.

### What to Include
- Affected workspace, route, or component (e.g., `apps/api`, `packages/game-core`, `apps/web`).
- Clear reproduction steps or a minimal proof of concept.
- Potential impact (e.g., auth bypass, coin duplication, XSS, SQL/Prisma injection, replay forgery).
- Suggested remediation, if known.

---

## Disclosure & Response Process

- Reports are acknowledged and triaged on a best-effort basis as quickly as possible.
- Please allow reasonable time for investigation and remediation before any public disclosure.
- Test only against your own local instance — never target third-party deployments or other users' accounts.

## Known Non-Vulnerabilities / Out of Scope

- **External CV / DOM automation bots** playing with human-like timing (explicitly documented in `docs/ANTI_CHEAT.md` and mitigated via cadence flagging and moderator review).
- **Default development seed credentials** (`skyadmin` / `ChangeMeAdmin123!`) intended strictly for local development and documented to be changed in production via `.env`.
- **Exposed local `.env` files** outside this repository (rotate affected secrets immediately).
