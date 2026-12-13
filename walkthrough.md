# Security Summary

**Reviewed Files**: 14
**Issues Resolved**: 5

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| YAML Parser Resource Consumption (`js-yaml`) | `package.json` / `package-lock.json` | 46 | `eslint` transitive dependency resolved `js-yaml@4.3.2`, which could trigger excessive CPU consumption when parsing crafted YAML inputs. | High | Fixed | Pinned `"js-yaml": "^4.3.3"` in `package.json` overrides and regenerated `package-lock.json` (`4.3.3`). |
| Email Redirect Header Forwarding (`nodemailer`) | `package.json` / `package-lock.json` | 22 | Direct dependency `nodemailer@10.6.0` could forward custom HTTP credential headers across cross-origin redirects when fetching attachment URLs. | Moderate | Fixed | Upgraded `nodemailer` to `10.6.6` (`^10.6.6`), which includes the official patch (`>= 10.6.5`). |
| Email Inline Data URL Attachment Leakage (`nodemailer`) | `package.json` / `package-lock.json` | 22 | `nodemailer@10.6.0` `attachDataUrls` could leak converted attachments across messages or misread undecodable `data:` URLs. | Moderate | Fixed | Upgraded `nodemailer` to `10.6.6` (`>= 10.6.3`) and explicitly disabled `attachDataUrls`, remote URL fetching, and file path access in mail calls. |
| Email Header & Transport Hardening | `lib/server/emailService.ts` & `app/api/contact/route.ts` | 31, 194 | Recipient, reply-to, and subject header values needed stricter CRLF sanitization, port range clamping, and safe error logging. | Medium | Fixed | Added strict email format validation, single-line header sanitization, safe port bounds (`1–65535`), `disableUrlAccess`/`disableFileAccess`, and sanitized error logs. |
| Firestore gRPC Dependency (`@grpc/grpc-js`) | `package.json` / `package-lock.json` | 17 | `firebase@13.4.0` resolved `@grpc/grpc-js@1.9.16`, which carried certificate context and error-forwarding advisories. | High | Fixed | Upgraded `firebase` to `^13.5.0`, resolving `@grpc/grpc-js@1.14.7` cleanly with zero audit warnings. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| API Keys & SMTP Secrets | `lib/server/emailService.ts`, `app/api/contact/route.ts` | `SMTP_USER`, `SMTP_PASSWORD`/`SMTP_PASS`, `RESEND_API_KEY`, and `GEMINI_API_KEY` are read solely from server `process.env` and never returned to clients or logged. |
| Origin & Rate Limiting | `lib/server/security.ts`, `app/api/contact/route.ts`, `app/api/appointments/route.ts` | Public submission routes enforce same-origin checks (`isAllowedOrigin`), honeypot fields, and per-IP sliding-window rate limits. |
| Database Queries | `lib/server/db.ts`, `lib/server/adminAuth.ts` | All MySQL queries use parameterized placeholders (`?`) via `mysql2/promise` prepared statements. |
| Admin Authentication | `lib/server/adminAuth.ts`, `app/api/admin/auth/register/route.ts` | Passwords are hashed with `bcryptjs` (cost 12), sessions store SHA-256 token hashes in `HttpOnly` cookies, and public registration locks after the first admin exists. |
| File Serving | `app/api/certifications/files/[filename]/route.ts` | Enforces strict alphanumeric filename validation, `X-Content-Type-Options: nosniff`, and a sandboxed CSP on `.svg` responses. |

## PoC Verification

### Unsanitized Email Header & Attachment Access Guard

#### Summary
| Field | Value |
|---|---|
| Issue Type | Email Header Injection & Unsafe Attachment Fetching |
| Impact | Medium |
| Affected File | `lib/server/emailService.ts:53`, `app/api/contact/route.ts:210` |
| Test Scenario | `to: "attacker@example.com\r\nBcc: victim@example.com"` or HTML containing `<img src="data:text/plain;base64,..." />` / external attachment fetch |

#### How It Was Fixed
`sendEmail` strips `\r`, `\n`, `\t`, and null bytes via `sanitizeEmailHeader`, validates recipient and `replyTo` addresses against `STRICT_EMAIL_REGEX`, clamps SMTP ports to `1–65535`, and passes `attachDataUrls: false`, `disableUrlAccess: true`, and `disableFileAccess: true` to `transporter.sendMail()`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Input arrives at `sendEmail({ to, subject, html, replyTo })` in `lib/server/emailService.ts:53` | Enters validation layer |
| 2 | `sanitizeEmailHeader(to, 254)` strips `\r\n` and `isValidEmailAddress(safeTo)` checks format at lines `62–69` | Multi-recipient / header-injected string fails validation and returns `{ sent: false, provider: 'none', error: 'Invalid recipient email address.' }` |
| 3 | Validated `transporter.sendMail(...)` at lines `115–124` sets `attachDataUrls: false`, `disableUrlAccess: true`, `disableFileAccess: true` | **Handled Safely** — Nodemailer `10.6.6` blocks data URL attachment conversion, remote HTTP fetches, and local file reads |

#### Conclusion
**Fix Verified** - Crafted header sequences and unsafe attachment/data-URL expansions are blocked before any SMTP or Resend request is issued.
