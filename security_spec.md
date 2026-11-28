# KhataFlow Security Specification (Phase 0)

## 1. Data Invariants
1. **Strict Tenant Isolation**: Every document inside `/businesses/{businessId}/*` must carry `ownerId == request.auth.uid` and `businessId == businessId` (matching the path) and verify that `/businesses/{businessId}` exists and belongs to `request.auth.uid`.
2. **PII Isolation**: `/users/{userId}` contains private email/phone data and is strictly readable and writable only by `userId == request.auth.uid`. No blanket `isSignedIn()` reads exist anywhere in private collections.
3. **Immutable Ownership & Timestamps**: `ownerId`, `businessId`, and `createdAt` cannot be modified after creation. `createdAt == request.time` on create; `updatedAt == request.time` on update.
4. **Terminal State Protection**: Cancelled invoices (`status == 'cancelled'`) and reversed payments (`status == 'reversed'`) cannot be reactivated or silently mutated; financial history is preserved with reversal audit logs.
5. **Immutable Audit Logs**: `stockTransactions`, `ledgerEntries`, and `backups` are append-only (`allow update: if false;`) to prevent silent alteration of accounting or inventory history.
6. **Verified Auth & Bounded Inputs**: All writes require `request.auth != null && request.auth.token.email_verified == true`. All IDs match `^[a-zA-Z0-9_\-]+$` (`<= 128` chars), all strings enforce explicit `.size()` ceilings, and all arrays enforce `.size() <= MAX`.
7. **Zero-Lookup List Security**: All `allow list` rules evaluate `resource.data.ownerId == request.auth.uid` directly without `get()` or `exists()` calls to prevent O(n) read amplification while blocking cross-tenant scraping.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Cross-Tenant Read**: User B attempts `get` on `/businesses/bizA/invoices/inv1` owned by User A -> `PERMISSION_DENIED`.
2. **Blanket Collection Scrape**: User B attempts `list` on `/businesses/bizA/parties` without matching `ownerId == uid` -> `PERMISSION_DENIED`.
3. **Identity Spoofing on Create**: User A tries to create `/businesses/bizB` with `ownerId: "userB"` -> `PERMISSION_DENIED`.
4. **Shadow Field Injection**: User A creates `/businesses/bizA/products/p1` with extra ghost field `isAdmin: true` -> `PERMISSION_DENIED` (`hasOnly` blocks unknown keys).
5. **Unverified Email Write**: Authenticated user with `email_verified: false` attempts write on `/businesses/bizA` -> `PERMISSION_DENIED`.
6. **ID Poisoning Attack**: User A attempts to create `/businesses/bizA/products/<200-char-invalid-id!@#>` -> `PERMISSION_DENIED` (`isValidId` fails).
7. **PII Leak Attempt**: User B tries to `get` `/users/userA` -> `PERMISSION_DENIED`.
8. **Immutable Owner Hijack**: User A updates `/businesses/bizA/parties/c1` changing `ownerId` or `businessId` -> `PERMISSION_DENIED`.
9. **Timestamp Forgery**: User A creates `/businesses/bizA/expenses/e1` with backdated `createdAt` != `request.time` -> `PERMISSION_DENIED`.
10. **Terminal Invoice Reactivation**: User A attempts to update an invoice with `existing().status == 'cancelled'` back to `'active'` -> `PERMISSION_DENIED`.
11. **Ledger Tampering**: User A attempts `update` on `/businesses/bizA/ledgerEntries/l1` to alter debit/credit figures -> `PERMISSION_DENIED` (immutable audit ledger).
12. **Unbounded Array / Payload DoS**: User A attempts to create an invoice with `items.size() > 100` or a 2MB `notes` string -> `PERMISSION_DENIED`.
