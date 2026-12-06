# Project architecture

- Keep billing pages client-only and accessible after trial expiry; gate activity through database-backed entitlement checks and restrict protected database operations so client navigation cannot bypass the paywall.
- Use the authenticated database client and RLS for subscription reads/plan settings; review payments through the atomic database RPC, because payment approval and expiry extension must succeed together exactly once.
- Snapshot price, plan name and duration on payment submission; approvals use that snapshot so later plan edits cannot change a payment already made.
- Store payment images in private Storage buckets and store object paths, not signed URLs; generate short-lived URLs on read so payment proofs stay owner/admin-only.
- Keep global admin mapped to the existing admin role; add company-scoped roles only with organization membership in the corporate phase to avoid global privilege escalation.
- Validate coupons and snapshot discounted payment amounts atomically in the database; count reserved pending uses so concurrent checkouts cannot exceed limits.
- Staff plan summaries read subscriptions, trials and plan names through the authenticated client; prefer active unlimited, then paid, then trial so billing visibility stays read-only and respects existing RLS.
- Keep sidebar navigation in a bounded scroll region and staff actions separate from shrinkable identity details so short and narrow screens cannot clip links or overlap account text.

- Mount coupon and payment-method editors in the billing admin tabs and use the same database records for checkout so admin changes appear without duplicate settings.
- Split checkout into selection, QR payment and proof steps with viewport-bounded QR sizing so controls remain visible without modal scrolling.
