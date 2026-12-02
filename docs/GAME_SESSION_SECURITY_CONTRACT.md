# Game Session Launch and Event Security Contract

**Status:** Engineering contract proposal; not an implementation or production-readiness claim.  
**Scope:** G9K-008 launch tickets, G9K-009 SDK events, and G9K-010 replay/sequence controls.

## 1. Current implementation gap

The repository currently has:
- The API has no game-session controller/service registered in the application module.
- The current tracked Supabase migrations and inspected Supabase project schema do not contain `play_sessions` or `game_events`; the schema must be designed and reconciled before runtime endpoints can be implemented safely.
- The SDK previously reused the bootstrap `launch_ticket` as the Bearer credential for every event request. PR #21 changes the SDK to exchange that ticket once and use a separate in-memory event credential for event requests.

The SDK/backend protocol is now separated: the SDK sends the **single-use launch ticket** only to `POST /game-sessions/{session_id}/exchange`, then sends the returned **event credential** to `POST /game-sessions/{session_id}/events`. The backend endpoints and persistence schema remain unimplemented; do not treat the SDK change as enabling runtime.

## 2. Required trust boundaries

1. The authenticated player shell, not the game iframe, requests a launch for a specific published game version.
2. The server derives the player identity from the authenticated session. Never accept a user ID supplied by the iframe as authority.
3. The server verifies that the game and exact version are published and eligible for launch.
4. The server binds the launch to one session, player, game, version, approved game origin, and intended API audience.
5. The game iframe receives bootstrap data only through exact-origin `postMessage`; the shell uses an exact `targetOrigin`, never `*`.
6. The SDK validates the message source and exact host/API origin allowlists before accepting bootstrap.
7. Client-reported events are evidence, not authoritative learning outcomes. The backend alone decides verified progress, XP, badges, and rewards.

## 3. Proposed ticket protocol

### 3.1 Issue

- Create a `play_sessions` row in `created` state for the authenticated player and a published game version.
- Generate a cryptographically random, high-entropy opaque launch secret. Store only a one-way digest for lookup/verification; never store or log the raw secret.
- Persist a unique ticket identifier (`jti`), issue time, expiry, intended audience, and the bound session/origin context.
- Return the raw ticket only to the trusted player shell over TLS. Do not put it in a URL, analytics, client storage, or application logs.

### 3.2 Consume exactly once

- The iframe sends the launch ticket to a dedicated consume/exchange endpoint once.
- Consumption must be atomic: concurrent requests using the same ticket can produce at most one successful exchange.
- Verify digest, expiry, revocation, audience, session binding, game/version status, and expected origin context before changing state.
- Transition the session from `created` to `launched` in the same transaction as ticket consumption. A replay, expired ticket, revoked ticket, or invalid binding is rejected.
- On success, return a separate, narrowly scoped session-event credential. The original launch ticket is never accepted for event ingestion after consumption.

### 3.3 Session-event credential

- Bind it to one session and the event-ingestion audience; it must not authorize profile, admin, catalog, or other API operations.
- Keep it in SDK memory only; do not persist it or place it in a URL.
- Enforce expiry and session status on every event request. Session invalidation/revocation must immediately stop further event ingestion.
- Never log the credential. Redact Authorization headers in application, proxy, tracing, and error telemetry.
- Do not silently fall back to the original launch ticket if exchange fails.

**Configuration decision required:** product/security owners must approve the launch-ticket TTL, event-credential TTL, signing or opaque-token strategy, and key rotation/revocation operations before implementation. This document intentionally does not invent numeric TTLs or production origin lists.

### 3.4 SDK wire contract

The SDK expects the exchange endpoint to return JSON with this exact shape:

```json
{
  "session_id": "<same session UUID>",
  "event_token": "<high-entropy session-scoped opaque credential>",
  "expires_at": "<RFC 3339 timestamp>"
}
```

The SDK validates the returned session ID, token length/format, and future expiry. It stores the event token in memory only and sends it only to the configured API origin. It clears the launch ticket before attempting exchange; if the exchange outcome is ambiguous (for example, a network failure after the server may have consumed the ticket), the SDK refuses to replay it and requires a fresh player-shell launch. Event retries reuse the same event ID/sequence and the separate event credential.

## 4. Event-ingestion requirements

For each `POST /game-sessions/{session_id}/events` request:

1. Authenticate the session-event credential and verify its session/audience binding.
2. Confirm the path session matches the credential and is currently `launched`.
3. Validate the event type against a server allowlist and validate each event payload with a strict schema and size limit. Reject unknown fields where practical.
4. Enforce monotonically increasing sequence numbers atomically per session. Concurrent submissions must not bypass ordering.
5. Make event IDs idempotent. Repeating the same event ID and identical canonical payload returns the original receipt; reusing an ID with different content is rejected.
6. Reject duplicate/out-of-order sequence numbers and events for completed, abandoned, or invalidated sessions.
7. Treat client `occurred_at` as untrusted metadata. Record server `received_at`; never use client timestamps alone to award progress or rewards.
8. Apply per-session and per-account rate/size limits. Return deterministic 4xx errors for invalid requests and retryable statuses only for temporary server failures.
9. Persist the event and sequence advancement in one transaction. Do not award XP directly from the client event handler.

## 5. Session lifecycle

Allowed transitions:

- `created -> launched`: successful one-time ticket consumption.
- `created -> invalidated`: expiry, cancellation, or administrative revocation.
- `launched -> completed`: server-accepted completion flow after validation.
- `launched -> abandoned`: server-side timeout or explicit validated abandonment.
- `launched -> invalidated`: revocation or security intervention.

Terminal states (`completed`, `abandoned`, `invalidated`) cannot return to `launched`. State changes must be conditional/atomic and audited where privileged actors initiate them. Define timeout policy and completion semantics before implementing automatic transitions.

## 6. Required test matrix

- Ticket is bound to the authenticated player, game, exact version, API audience, and approved origin.
- Expired, revoked, malformed, wrong-audience, wrong-session, and wrong-origin tickets are rejected.
- Two simultaneous consumes of one ticket yield exactly one success.
- Raw ticket and session credential never appear in logs, URLs, analytics, or persisted client storage.
- A consumed launch ticket cannot be used for a second exchange or for event ingestion.
- Event credential cannot access any non-event endpoint and cannot be used for another session.
- Event ID replay with identical payload is idempotent; same ID with different payload is rejected.
- Duplicate, skipped, and concurrent sequence numbers are handled atomically.
- Expired credentials and terminal sessions reject events.
- Invalid event types, oversized payloads, malformed scores, and unknown payload keys are rejected.
- Network/5xx retries preserve event ID and sequence; deterministic 4xx failures are not retried.
- Client timestamps cannot override server receipt time or directly trigger XP/rewards.

## 7. Decisions required before implementation

1. **Production game origin supplied by product owner:** `https://games.game9k.com`. This is an exact origin, not a wildcard; additional origins require separate explicit approval and ownership verification.
2. Launch-ticket and session-event credential TTLs, token format, key management, rotation, and revocation.
3. Whether a game may have more than one concurrent session per player and version.
4. Exact completion/abandonment semantics and timeout policy.
5. Event allowlist, payload schemas, maximum payload size, and rate limits.
6. Whether the player shell authenticates with OIDC directly or through a server-side session/BFF.
7. Retention, privacy, and operational access policy for gameplay events and security logs.

Until the remaining decisions are approved and the runtime schema is reconciled, do not ship ticket issuance, event ingestion, or reward-granting behavior as production functionality. The API contains an isolated exact-origin parser (`GAME9K_ALLOWED_GAME_ORIGINS`) that fails closed when unset and rejects wildcard, non-HTTPS, path-bearing, credential-bearing, query-bearing, or fragment-bearing entries. The SDK implements the one-time exchange client contract, but the API endpoints, session/event tables, and game launch remain unavailable.
