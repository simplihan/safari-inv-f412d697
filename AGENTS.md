# Project architecture

- Keep subscription pages in the client-only authenticated subtree; do not gate existing activity or sign-in flows on subscription status, because this addition must preserve existing access.
- Use the authenticated database client and RLS for subscription reads/plan settings; review payments through the atomic database RPC, because payment approval and expiry extension must succeed together exactly once.
- Snapshot price, plan name and duration on payment submission; approvals use that snapshot so later plan edits cannot change a payment already made.
- Store payment images in private Storage buckets and store object paths, not signed URLs; generate short-lived URLs on read so payment proofs stay owner/admin-only.