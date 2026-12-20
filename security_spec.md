# ZonaFilme — Firestore Security Specification

## 1. Data Invariants

1. **Admin-Only Writes**: Only an authenticated, email-verified administrator (`admins/{uid}` or bootstrapped admin email) can create, update, or delete documents in `/movies/{movieId}`.
2. **Draft Confidentiality**: Unauthenticated users and authenticated non-admin users may ONLY read (`get` or `list`) documents in `/movies` whose `status == 'publicat'`. Draft (`ciorna`) movies must return `PERMISSION_DENIED`.
3. **No Self-Promotion**: No client (not even an admin via client SDK) can create, update, or delete documents in `/admins/{adminId}`.
4. **Immutable Ownership & Creation Time**: `createdBy` must equal `request.auth.uid` on create and cannot change on update. `createdAt` must equal `request.time` on create and cannot change on update. `updatedAt` must equal `request.time` on create and update.
5. **Strict Schema & Bounds**: No unknown/shadow keys are allowed on create or update. Strings, URLs, slugs, ratings (`0..10`), years (`1888..2100`), durations (`0..1000`), and genres array (`<= 10` elements) are strictly bounded.
6. **Path ID Hardening**: All single-document operations (`get`, `create`, `update`, `delete`) require document IDs matching `^[a-zA-Z0-9_\-]+$` with length `<= 128`.

## 2. The "Dirty Dozen" Attack Payloads

1. **Unauthenticated Write**: Anonymous user attempts to create a movie in `/movies/movie1`. Expected: `PERMISSION_DENIED`.
2. **Non-Admin Authenticated Write**: Logged-in standard user (`uid: "user-123"`, `email_verified: true`) tries to create/update/delete a movie. Expected: `PERMISSION_DENIED`.
3. **Email Spoofing (Unverified Admin Email)**: Attacker with matching admin email but `email_verified: false` attempts to write or read drafts. Expected: `PERMISSION_DENIED`.
4. **Draft Leakage (Direct Get)**: Unauthenticated or non-admin user tries `get` on `/movies/draft1` where `status == 'ciorna'`. Expected: `PERMISSION_DENIED`.
5. **Unfiltered List Scraping**: Non-admin user attempts `list` on `/movies` without filtering `status == 'publicat'`. Expected: `PERMISSION_DENIED`.
6. **Self-Admin Privilege Escalation**: Standard user attempts `set` on `/admins/user-123` with `{ "role": "admin" }`. Expected: `PERMISSION_DENIED`.
7. **Shadow Field Injection**: Admin attempts to create or update a movie with an extra field `{ "isFeaturedOverride": true }`. Expected: `PERMISSION_DENIED`.
8. **Value Poisoning on Status Toggle**: Admin attempts to set `status: "invalid_status"` or `rating: 999` or `year: 1500`. Expected: `PERMISSION_DENIED`.
9. **Immutable Field Tampering**: Admin attempts to modify `createdBy` or `createdAt` during an update. Expected: `PERMISSION_DENIED`.
10. **Client Timestamp Forgery**: Admin sends a forged `createdAt` or `updatedAt` value instead of `serverTimestamp()`. Expected: `PERMISSION_DENIED`.
11. **Malformed URL / Slug Injection**: Admin submits `posterUrl: "javascript:alert(1)"` or `slug: "Invalid Slug!!"`. Expected: `PERMISSION_DENIED`.
12. **Resource Exhaustion / Array Overflow**: Admin submits `genres` with 11 items or `title` with 500 characters or a 200-char document ID. Expected: `PERMISSION_DENIED`.
