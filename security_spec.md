# Security Specification — JM's Layout and Printing Services

## 1. Data Invariants
1. A customer profile (`/users/{userId}`) can only be read or modified by that exact authenticated user (`request.auth.uid == userId`) or an Admin (`isAdmin()`).
2. A customer cannot self-assign admin privileges or write to `/admins/{adminId}` unless they are already an Admin.
3. Public catalog collections (`/categories`, `/products`, `/business_settings/public`) are readable by everyone, but writable only by verified Admins.
4. Every `/orders/{orderId}` document must have `userId == request.auth.uid`, valid status enums, immutable `createdAt`, and server timestamp `request.time`. Only the order owner or an Admin can `get` or `list` an order.
5. Every `/orders/{orderId}/order_items/{itemId}` must belong to an existing (or atomically created) parent order owned by `request.auth.uid`, enforced via `existsAfter` / `get`.
6. `/order_tracking/{orderCode}` contains zero PII (`customerName`, `customerPhone`, `customerEmail`, `deliveryAddress` are excluded) and disallows `list` completely (`allow list: if false;`) to prevent enumeration.
7. `/payments/{paymentId}` and `/uploaded_files/{fileId}` are restricted to `resource.data.userId == request.auth.uid || isAdmin()`.
8. Every `is string` check enforces `.size()` limits, every ID path parameter enforces `isValidId()`, and every `create` / `update` uses strict `hasAll` / `hasOnly` / `affectedKeys().hasOnly(...)` allowlists.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Identity Spoofing on Order Create**: Authenticated user A creates `/orders/ord1` with `userId: "userB"`. Expected: `PERMISSION_DENIED`.
2. **Self-Admin Escalation**: Authenticated user A attempts to create `/admins/{userA}` with `role: "OWNER"`. Expected: `PERMISSION_DENIED`.
3. **Shadow Field Injection on User Profile**: Authenticated user A writes `/users/{userA}` with extra field `isAdmin: true`. Expected: `PERMISSION_DENIED`.
4. **Unverified Email Write**: Authenticated user with `email_verified: false` attempts to create an order. Expected: `PERMISSION_DENIED`.
5. **Email Spoofing Admin Bypass**: User with `email: "mjay63510@gmail.com"` and `email_verified: false` attempts to delete a product. Expected: `PERMISSION_DENIED`.
6. **PII Blanket Read on Users/Orders**: User A calls `get` or `list` on `/orders` without `userId == userA` filter or reads User B's `/users/{userB}`. Expected: `PERMISSION_DENIED`.
7. **Order Tracking Enumeration**: Unauthenticated user runs `list` query on `/order_tracking`. Expected: `PERMISSION_DENIED`.
8. **ID Poisoning**: User attempts to write `/orders/<1500-char-junk-id>` or `/orders/bad$id`. Expected: `PERMISSION_DENIED`.
9. **Terminal State Tampering**: User A attempts to update an order whose `orderStatus` is `COMPLETED` or `CANCELLED`. Expected: `PERMISSION_DENIED`.
10. **Customer Status Escalation**: User A attempts to update their own order's `orderStatus` directly to `PRINTING` or `COMPLETED`. Expected: `PERMISSION_DENIED`.
11. **Temporal Spoofing**: User A creates `/orders/ord1` with a backdated `createdAt` timestamp not equal to `request.time`. Expected: `PERMISSION_DENIED`.
12. **Orphaned Order Item**: User A creates `/orders/nonexistent/order_items/item1` with no parent order. Expected: `PERMISSION_DENIED`.
