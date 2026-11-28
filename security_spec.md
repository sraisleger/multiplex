# Security Specification: Multiplex Firestore Rules

## 1. Data Invariants
1. **Strict Ownership**: Every album document at `/users/{userId}/albums/{albumId}` belongs strictly to the authenticated user whose UID equals `userId` and whose `ownerId` field equals `request.auth.uid`.
2. **Verified Identity**: All read and write operations require a signed-in user with a verified email (`request.auth.token.email_verified == true`), except reads by the authenticated owner whose email is verified.
3. **Terminal Lock Enforcement**: Once `isLocked` transitions to `true`, the album enters a terminal state. No subsequent updates or deletes are permitted on a locked album document (unless performed by a verified bootstrapped admin).
4. **Immutable Provenance**: `ownerId`, `id`, and `createdAt` cannot be modified after document creation.
5. **Bounded Collections & Strings**: `tracks` is bounded (`1..100` items), `styles` keys are restricted to `['v1','v2','v3','v4','v5','v6','v7','v8','v9']`, and all string fields enforce explicit max lengths.
6. **Temporal Integrity**: `createdAt` and `updatedAt` must equal `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Read/Write**: `auth = null` attempting `get`, `list`, `create`, or `update` on `/users/u1/albums/active` -> `PERMISSION_DENIED`.
2. **Cross-User Read**: `auth.uid = "attacker"` attempting `get` on `/users/victim/albums/active` -> `PERMISSION_DENIED`.
3. **Cross-User List Scraping**: `auth.uid = "attacker"` attempting `list` on `/users/victim/albums` -> `PERMISSION_DENIED`.
4. **Identity Spoofing on Create**: `auth.uid = "u1"` creating `/users/u1/albums/active` with `ownerId: "victim"` -> `PERMISSION_DENIED`.
5. **Unverified Email Write**: `auth.uid = "u1", email_verified = false` attempting `create` -> `PERMISSION_DENIED`.
6. **Shadow / Ghost Field Injection**: `create` or `update` including `{ isAdmin: true }` or `{ isVerified: true }` -> `PERMISSION_DENIED`.
7. **ID Poisoning**: Document ID `albumId` containing invalid characters or >128 chars (e.g., `"../evil"` or 200-char string) -> `PERMISSION_DENIED`.
8. **Post-Lock Mutation**: Attempting `update` on an album where `existing().isLocked == true` (e.g., changing `title` or unlocking `isLocked: false`) -> `PERMISSION_DENIED`.
9. **Post-Lock Deletion**: Attempting `delete` on a locked album -> `PERMISSION_DENIED`.
10. **Immutable Field Tampering**: Attempting `update` to change `ownerId` or `createdAt` -> `PERMISSION_DENIED`.
11. **Value / Type Poisoning**: Attempting `update` with `tracks: "not-a-list"` or `title: <1MB string>` -> `PERMISSION_DENIED`.
12. **Client Timestamp Forgery**: Attempting `create` or `update` with a client-supplied past/future timestamp instead of `request.time` -> `PERMISSION_DENIED`.
