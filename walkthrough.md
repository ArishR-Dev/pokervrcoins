# Security Summary

**Reviewed Files**: 60
**Issues Resolved**: 11

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Overly Broad CORS & Unchecked WebSocket Origin | `server/onlineApp.ts`, `server/bootstrap.ts` | 79, 194 | Cross-origin rules permitted any third-party HTTPS `.vercel.app`, `.lovable.app`, or `.lovableproject.com` site, and WebSocket upgrades did not check request origins. | High | Fixed | Removed wildcard third-party hosting regexes so only same-origin hosts, explicit `APP_URL`/`ALLOWED_ORIGINS` allowlist entries, and local development origins are permitted across both HTTP API and `/ws` upgrades. |
| WebSocket Memory Exhaustion & Missing Error Handler | `server/bootstrap.ts` | 193, 224 | `WebSocketServer` used the 100 MiB default payload limit and individual client sockets lacked an `error` event listener, allowing an oversized frame to crash the server process. | High | Fixed | Capped `maxPayload` at 256 KB and attached `error` handlers to `WebSocketServer`, upgrade sockets, and every client socket so oversized or malformed frames terminate cleanly without crashing the server. |
| Unthrottled Invite Brute-Force & Room Creation | `server/onlineApp.ts` | 247, 270, 355 | Room code lookups had IP rate limits and failure lockouts, whereas invite link validation, invite joins, and room creation lacked per-route throttling and failure lockouts. | High | Fixed | Added a 15-per-5-minute room creation limiter (`createRoomLimiter`) and extended `codeLookupLimiter` + 8-strike 60-second failure lockouts to `GET /api/online/rooms/:roomId/invite` and `POST /api/online/rooms/:roomId/join`. |
| Prototype Property Collision on Join Idempotency | `server/onlineManager.ts` | 887 | `room.joinAttempts[params.clientAttemptId]` accepted arbitrary strings without own-property checks, allowing prototype names like `toString` to collide with `Object.prototype`. | Medium | Fixed | Restricted `clientAttemptId` to safe `[A-Za-z0-9_-]{4,64}` tokens excluding `Object.prototype` keys and gated reads with `Object.hasOwn`. |
| Host Recovery Brute-Force & Stale Recovery Code Reuse | `server/onlineManager.ts` | 1995, 2001 | Host recovery attempts had no failed-attempt lockout, and `hostRecoveryCodeHash` was not rotated after `host-transfer` or `claim-host-recovery`, letting a previous host reuse the old code. | High | Fixed | Added per-room brute-force lockouts (5 failures -> 5-minute cooldown) on `claim-host-recovery` and rotated `hostRecoveryCodeHash` on both `host-transfer` and `claim-host-recovery`. |
| Non-Finite (`NaN`/`Infinity`) Numbers in Online Room Setup & Bank Actions | `server/onlineManager.ts` | 597, 1906, 1940 | `createRoom`, `host-bank-distribute`, and `host-bank-collect` could pass `NaN` or `Infinity` from malformed requests into game configuration and chip bank math. | Medium | Fixed | Enforced `Number.isFinite`, range bounds, and duplicate denomination ID/value checks across all numeric fields in `createRoom`, `host-rebuy`, `host-bank-distribute`, and `host-bank-collect`. |
| Stale Closed Room Retention & Persistence Version Mismatch | `server/onlineManager.ts` | 333, 2205 | `exportState()` emitted `version: 1` while `onlineStore` expected `version: 2`, and closed rooms remained in active room memory indefinitely. | Low | Fixed | Aligned `exportState()` to `version: 2` and pruned closed rooms older than 24 hours from active room state during `sweepRooms()` while preserving their history summaries. |
| Engine `NaN` Bypass Across Betting, Bank, Inventory & Seat Management | `src/engine/bettingEngine.ts`, `src/engine/bankEngine.ts`, `src/engine/playerManagementEngine.ts`, `src/engine/chipInventory.ts` | 307, 739, 158, 146 | Passing `NaN` to betting or bank operations bypassed `< min` / `> max` comparisons (since `NaN` comparisons return `false`), risking corrupted balances or inventories. | High | Fixed | Added explicit `Number.isFinite` validation in `movePlayerChipsToPot`, `refundPotChipsToPlayer`, `applyBettingAction`, `distributeChipsFromBank`, `collectChipsToBank`, `transferChipsBetweenPlayers`, `addPlayerToTable`, and all `chipInventory` helpers. |
| Duplicate Winner Double-Payout in Showdown Settlement | `src/engine/payoutEngine.ts` | 108 | Passing duplicate player IDs in `winnerIds` during showdown settlement iterated payouts twice for the same pot. | High | Fixed | Deduplicated `winnerIds` per pot (`Array.from(new Set(...))`) and verified finite non-negative custom payout values before transferring pot chips. |
| Incomplete Backup JSON Validation & Prototype Key Stripping | `src/db/indexedDb.ts` | 253 | `validateBackupPayload` checked `< 0` (which allowed `NaN`/`Infinity`), skipped player/history/denomination element checks, and kept raw object prototype keys from parsed JSON. | Medium | Fixed | Sanitized parsed JSON objects recursively to drop unsafe prototype keys and validated finite balances, denominations, player profiles, history records, and settings defaults. |
| UI Numeric Input `NaN` Edge Cases & Effect Cleanup | `src/components/setup/StartGameWizard.tsx`, `src/components/bank/ChipBankView.tsx`, `src/components/table/ShowdownModal.tsx`, `src/components/table/MidGamePlayersModal.tsx`, `src/components/online/OnlineTableView.tsx`, `src/App.tsx` | 143, 1006, 381, 306, 1785, 326 | Clearing number inputs stored `NaN` in React component state, and `executeCloseSession` held an unused hook dependency. | Low | Fixed | Guarded numeric `onChange` handlers with `Number.isFinite` fallbacks, filtered blank custom round names, and cleaned up `executeCloseSession` dependencies. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Safe Rendering & XSS Prevention | `src/App.tsx`, `src/components/**` | All player names, room titles, board notes, and audit messages render strictly through React JSX text bindings with zero raw HTML injection (`dangerouslySetInnerHTML`, `innerHTML`, or `eval`). |
| Server-Side Card Privacy & Fair Deck | `server/onlineManager.ts` | Hole cards are shuffled using `crypto.randomInt` and filtered per viewer (`myHoleCards` only), revealing opponents' cards only after showdown or explicit reveal actions. |
| Authentication & Token Comparison | `server/onlineManager.ts`, `server/onlineApp.ts` | Player tokens, invite tokens, room codes, and recovery codes are SHA-256 hashed and compared using constant-time `crypto.timingSafeEqual`. |
| Server-Authoritative Chip Conservation | `server/onlineManager.ts`, `src/engine/bankEngine.ts` | Every online table mutation passes through `assertChipConservation`, verifying total player stacks + bank + pot equals `totalChipSupply`. |
| Environment Variables & Secrets | `server/onlineStore.ts`, `.env.example` | Optional Upstash Redis credentials are read solely on the server from `process.env` and never bundled into the client. |
| Offline PWA & Local Vault Storage | `vite.config.ts`, `src/db/indexedDb.ts` | Local game state, saved players, and history remain 100% offline-capable in browser IndexedDB, backed by Workbox service worker precaching (`dist/sw.js`). |

---

## PoC Verification

### 1. Third-Party CORS Origin Rejection & WebSocket Upgrade Origin Guard

#### Summary
| Field | Value |
|---|---|
| Issue Type | Overly Permissive Cross-Origin Access & Unchecked WebSocket Upgrade |
| Impact | High |
| Affected File | `server/onlineApp.ts:79`, `server/bootstrap.ts:207` |
| Test Scenario | Send `OPTIONS /api/online/rooms` with `Origin: https://evil-attacker.vercel.app` and open `ws://localhost:3000/ws` with `Origin: https://evil-attacker.lovable.app`. |

#### How It Was Fixed
Removed third-party wildcard `.vercel.app`, `.lovable.app`, and `.lovableproject.com` origin regexes from `isAllowedCorsOrigin`, exported `isAllowedCorsOrigin`, and enforced the exact same origin check during HTTP-to-WebSocket upgrades in `server/bootstrap.ts`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `OPTIONS /api/online/rooms` arrives with `Origin: https://evil-attacker.vercel.app`; WebSocket upgrade arrives with `Origin: https://evil-attacker.lovable.app` | Requests enter CORS middleware and `server.on('upgrade')` |
| 2 | `isAllowedCorsOrigin(origin, req)` compares against same-origin host, explicit `APP_URL`/`ALLOWED_ORIGINS`, and `localhost` | Neither matches; returns `false` |
| 3 | HTTP CORS middleware returns `403` with no `Access-Control-Allow-Origin`; WS upgrade writes `HTTP/1.1 403 Forbidden` and destroys socket | **Handled Safely** |

#### Conclusion
**Fix Verified** - Disallowed third-party hosting origins receive `403 Forbidden` on both REST preflights and WebSocket upgrade attempts while same-origin requests succeed cleanly.

---

### 2. Oversized WebSocket Frame Protection & Socket Error Resilience

#### Summary
| Field | Value |
|---|---|
| Issue Type | WebSocket Memory Exhaustion & Uncaught Socket Error Crash |
| Impact | High |
| Affected File | `server/bootstrap.ts:193` |
| Test Scenario | Connect to `ws://localhost:3000/ws` from an allowed origin and send a 300 KB text frame (`'x'.repeat(300 * 1024)`), then query `GET /api/health`. |

#### How It Was Fixed
Configured `new WebSocketServer({ noServer: true, maxPayload: 256 * 1024 })` and attached `error` handlers to `wss`, raw upgrade `socket`s, and every connected `ws` client so rejected frames terminate only the offending connection.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Connected client sends a 300 KB frame on `/ws` | Exceeds 256 KB `maxPayload` limit |
| 2 | `ws` enforces `maxPayload`, closes the connection with code `1009`, and fires `ws.on('error')` | Listener catches `RangeError: Max payload size exceeded` and terminates only that socket |
| 3 | Follow-up `GET /api/health` request runs against `http://localhost:3000` | Returns `200 OK` (`{ ok: true }`) — **Handled Safely** |

#### Conclusion
**Fix Verified** - Oversized WebSocket messages disconnect cleanly with code `1009` and the server remains healthy with zero crash.

---

### 3. Invite Token Rate Limiting & Lockout Enforcement

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unthrottled Invite Token Enumeration / Brute-Force |
| Impact | High |
| Affected File | `server/onlineApp.ts:287`, `server/onlineApp.ts:355` |
| Test Scenario | Send 10 rapid `GET /api/online/rooms/:roomId/invite?token=BAD0..9` requests with invalid tokens against an active room. |

#### How It Was Fixed
Moved `codeLookupLimiter` and failure tracking helpers ahead of the invite routes and applied `codeLookupLimiter`, `checkCodeLockout`, and `recordCodeFailure` to both `GET /api/online/rooms/:roomId/invite` and `POST /api/online/rooms/:roomId/join`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Requests 1–8 hit `/invite` with wrong tokens | `getInvitePreview` throws `403`, `recordCodeFailure(ip)` increments failure count |
| 2 | Failure 8 sets `lockedUntil = now + 60_000` | IP enters 60-second cooldown |
| 3 | Request 9 hits `checkCodeLockout(req, res)` | Immediately returns `429 Too Many Requests` — **Handled Safely** |

#### Conclusion
**Fix Verified** - Repeated invalid invite lookups and joins trigger `429` rate-limit lockouts automatically.

---

### 4. Prototype-Safe Join Idempotency (`clientAttemptId: "toString"`)

#### Summary
| Field | Value |
|---|---|
| Issue Type | Object Prototype Property Collision |
| Impact | Medium |
| Affected File | `server/onlineManager.ts:887` |
| Test Scenario | `POST /api/online/rooms/:roomId/join` with a valid invite token and `clientAttemptId: "toString"`. |

#### How It Was Fixed
Sanitized `clientAttemptId` using `/^[A-Za-z0-9_-]{4,64}$/` with explicit rejection of `'__proto__'`, `'constructor'`, and `'prototype'`, and replaced direct bracket lookups with `Object.hasOwn(room.joinAttempts, safeAttemptId)`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `joinRoom` forwards `clientAttemptId: "toString"` to `seatNewPlayer` | Enters idempotency check |
| 2 | `Object.hasOwn(room.joinAttempts, "toString")` returns `false` instead of resolving `Object.prototype.toString` | Skips false idempotency hit |
| 3 | Player seats cleanly and stores own-property attempt record | Returns `201 Created` with valid credentials — **Handled Safely** |

#### Conclusion
**Fix Verified** - Prototype method names passed as `clientAttemptId` can no longer collide with `Object.prototype`.

---

### 5. Host Recovery Brute-Force Lockout & Recovery Code Rotation

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Host Recovery Lockout & Stale Recovery Code Replay |
| Impact | High |
| Affected File | `server/onlineManager.ts:1995`, `server/onlineManager.ts:2001` |
| Test Scenario | Host transfers ownership to another player (`host-transfer`), then attempts `claim-host-recovery` 6 times with a stale/invalid recovery code. |

#### How It Was Fixed
Rotated `room.hostRecoveryCodeHash` on both `host-transfer` and `claim-host-recovery`, and enforced a per-room 5-strike 5-minute lockout (`recoveryFailures`) on `claim-host-recovery`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `host-transfer` rotates `room.hostRecoveryCodeHash` to a new random hash | Previous host's original code is invalidated |
| 2 | Attempts 1–5 to `claim-host-recovery` fail hash comparison | Returns `403` and increments per-room `recoveryFailures` |
| 3 | Attempt 6 hits active `lockedUntil` window | Returns `429 Too Many Requests` — **Handled Safely** |

#### Conclusion
**Fix Verified** - Former hosts cannot reclaim control after transfer, and repeated invalid recovery attempts lock out at `429`.

---

### 6. `NaN` Numeric Guards, Showdown Double-Payout Prevention & Backup JSON Validation

#### Summary
| Field | Value |
|---|---|
| Issue Type | `NaN` Validation Bypass, Duplicate Winner Double-Payout & Unsafe Backup Parsing |
| Impact | High |
| Affected File | `server/onlineManager.ts:597`, `src/engine/bettingEngine.ts:739`, `src/engine/payoutEngine.ts:108`, `src/db/indexedDb.ts:253` |
| Test Scenario | Submit `bankReserveMultiplier: "not-a-number"` to room creation, `amount: "abc"` to bank distribution, `NaN` to `applyBettingAction` / `distributeChipsFromBank`, duplicate `winnerIds: ["p1", "p1"]` to `confirmShowdownPayouts`, and a backup JSON with `bankBalance: NaN` and `"__proto__"`. |

#### How It Was Fixed
Added strict `Number.isFinite` checks across server endpoints, poker engine functions, and `validateBackupPayload`; deduplicated `winnerIds` per pot during showdown settlement; and stripped `__proto__`/`constructor`/`prototype` keys recursively in `validateBackupPayload`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Non-finite inputs hit `Number.isFinite` checks in `createRoom`, `handleAction`, `applyBettingAction`, `distributeChipsFromBank`, and `validateBackupPayload` | Rejected with `400` / `Error` before mutating balances |
| 2 | `confirmShowdownPayouts` receives `winnerIds: ['p1', 'p1']` on a 200-chip pot | `Set` deduplicates to `['p1']`; `p1` balance increases by `+200` (1,100 total), not `+400` |
| 3 | Backup JSON containing `"__proto__"` passes through `sanitizePlainJson` | Own `__proto__` property stripped — **Handled Safely** |

#### Conclusion
**Fix Verified** - Non-finite numbers, duplicate showdown winner arrays, and polluted backup payloads are rejected or sanitized without corrupting game state or chip supply.
