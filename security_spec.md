# Flash Cloud Security Specification

## 1. Data Invariants
1. **Strict Ownership Isolation + Verified Developer Admin**: Every `UserProfile`, `UsernameClaim`, `CloudFolder`, and `CloudFile` belongs to a single verified Firebase Auth user (`request.auth.uid` with `email_verified == true`). Regular users can never read, list, update, or delete another user's profile, folders, or files. Only the verified platform developer (`request.auth.token.email == 'mail.hunterflash@gmail.com' && request.auth.token.email_verified == true`) is granted read/list oversight across `/users`, `/folders`, and `/files` plus ban-state updates (`isBanned`, `bannedAt`).
2. **Global Username Uniqueness**: Each normalized `usernameKey` in `/usernames/{usernameKey}` can only be created once and is bound to a single `ownerId`. Updates are forbidden (`allow update: if false`), and `/users/{userId}` creates/updates atomically verify via `getAfter()` that the claimed `usernameKey` belongs to `request.auth.uid`.
3. **PII Isolation & Non-Admin Enumeration Lock**: `/usernames/{usernameKey}` forbids collection listing (`allow list: if false`). `/users/{userId}` restricts `get` strictly to the owner or verified admin and restricts `list` strictly to `isAdmin()`.
4. **Privilege Escalation & Ban Tamper Prevention**: Regular users cannot set `isBanned` or `bannedAt` on account creation (`!('isBanned' in data)`), cannot modify `isBanned` or `bannedAt` on updates (`affectedKeys().hasOnly(...)` excludes them), and cannot mutate `/folders` or `/files` while marked banned (`!isCallerBanned()`). The admin cannot ban their own account (`incoming().uid != request.auth.uid`).
5. **Referential Integrity & Immutable Fields**: When creating or moving a `CloudFile` into a non-root folder (`folderId != ""`), the referenced folder must exist and belong to `request.auth.uid`. Same for nested `CloudFolder` (`parentId != ""`). `uid`, `id`, `ownerId`, and `createdAt` can never be modified after creation. `createdAt` and `updatedAt` must equal `request.time`.

## 2. "Dirty Dozen+" Attack Payloads (All Must Fail with PERMISSION_DENIED)
1. **Unauthenticated List**: `list('/files')` or `list('/users')` with `auth = null`.
2. **Cross-User Profile Read (PII Leak)**: `get('/users/victim_uid')` as non-admin `attacker_uid`.
3. **Non-Admin User & Username Enumeration**: `list('/users')` or `list('/usernames')` as non-admin authenticated user.
4. **Spoofed Unverified Admin Email**: `list('/users')` or `update('/users/victim_uid', { isBanned: true })` with `email == 'mail.hunterflash@gmail.com'` and `email_verified == false`.
5. **Self-Unban / Ban Tampering by Owner**: `update('/users/victim_uid', { isBanned: false, bannedAt: '', updatedAt: request.time })` as `victim_uid`.
6. **Duplicate Username Hijack & Claim Spoof**: `create('/usernames/existing_key', { ownerId: 'attacker_uid', ... })` or `create('/users/attacker_uid', { usernameKey: 'victim_key', ... })` without owning `/usernames/victim_key`.
7. **Banned User Write Attempt**: `create('/files/file_x', ...)` or `create('/folders/fold_x', ...)` while `/users/{uid}.isBanned == true`.
8. **Shadow Field Injection**: `create('/folders/fold_1', { ..., isAdmin: true })` or `create('/users/u1', { ..., isBanned: false })`.
9. **ID Poisoning**: `create('/files/bad$id..with..chars', ...)` violating `^[a-zA-Z0-9_\-]+$`.
10. **Orphaned / Cross-Tenant Folder Hijack**: `create('/files/file_3', { folderId: 'nonexistent_or_victim_folder' })`.
11. **Owner Mutation on Update**: `update('/files/file_1', { ownerId: 'other_uid', updatedAt: request.time })`.
12. **Blanket List Without Owner Filter (Non-Admin)**: `list('/files')` as non-admin without `where('ownerId', '==', auth.uid)`.
