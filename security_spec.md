# Security Specification & Payload-First TDD — All Hearts United

## 1. Data Invariants

1. **PII Isolation**:
   - `members/{uid}`, `hour_logs/{logId}`, `volunteer_signups/{signupId}`, `chapter_applications/{chapterId}`, `partnership_requests/{requestId}`, `suggestions/{suggestionId}`, `email_notifications/{notifId}`, and `site_settings/{settingId}` contain PII or sensitive operational data.
   - Non-owners and unauthenticated users MUST NEVER be able to `get` or `list` these documents.
   - Only `site_stats/overview`, `courses/*`, `volunteer_tracks/*`, `fun_facts/*`, `chapter_directory/*`, `geographic_reach/*`, `published_works/*`, `upcoming_events/*`, `site_media/*`, `visitor_sessions/*`, and `member_join_events/*` are publicly readable because they contain zero emails, phone numbers, or personal contact PII.
2. **Ownership & Role Integrity**:
   - A `members/{uid}` document can only be created or read by the verified owner (`request.auth.uid == uid && request.auth.token.email_verified == true`) or the bootstrapped admin (`allheartsunited.official@gmail.com` with `email_verified == true`).
   - Users cannot self-assign admin privileges or alter immutable fields (`uid`, `createdAt`).
   - `hour_logs/{logId}` must have `uid == request.auth.uid` on creation, and `list` queries MUST enforce `resource.data.uid == request.auth.uid || isAdmin()`.
3. **Public Intake & Split-Collection Atomicity**:
   - Public visitors (including those who click "Skip for now") can submit unified `volunteer_signups` (supporting multi-select `selectedActivities` or `noPreference`), `chapter_applications` + `chapter_directory` (enforced atomically via `existsAfter` with locked `status == 'pending'`), `geographic_reach`, `partnership_requests`, `suggestions`, non-PII `visitor_sessions` (create with `visitCount == 1`; monotonic updates to `['lastSeenIso', 'visitCount', 'daysActive', 'everSignedIn', 'updatedAt']` only), non-PII `member_join_events` (create-only for public, update/delete admin-only), and enqueue `email_notifications`.
   - Visitors cannot read, list, update, or delete private submitted intake records (`chapter_applications`, `partnership_requests`, `volunteer_signups`, `suggestions`, `email_notifications`), and cannot create admin-only notification logs (`Monthly Member Reports`, `System Test Runs`, `Test Emails`, `Biweekly Opportunities`, `Event Reminders (Mon/Thu)`); `Project Review Feedback` and `Certificates` logs may only be queued by verified users strictly to their own `request.auth.token.email` with `senderEmail == 'allheartsunited.official@gmail.com'` (or created/updated by `isAdmin()`).
   - Public `chapter_directory/{chapterId}` creations by `isAdmin()` (to materialize seeded chapters or edit `founderName`/`status`), updates (strictly `['status', 'founderName']`), and deletes are restricted to `isAdmin()`.
4. **Temporal Integrity & Anti-Poisoning**:
   - Every `create` timestamp must equal `request.time`.
   - Every string field enforces strict `.size()` bounds; every array enforces bounded `.size()` limits (`<= 10`–`15`, or `<= 90` YYYY-MM-DD strings for `visitor_sessions.daysActive`) and element type checks on index 0 when non-empty.
   - Every document ID matches `^[a-zA-Z0-9_\-]+$` and length `<= 128`.

## 2. The "Dirty Dozen" Attack Payloads (Must All Return PERMISSION_DENIED)

1. **Identity Spoofing on Member Create**: Signed-in user `alice` tries to create `/members/bob` with `uid: "bob"`.
2. **Unverified Email Spoof as Admin**: Attacker with `email: "allheartsunited.official@gmail.com"` and `email_verified: false` tries to list `/chapter_applications` or `/partnership_requests`.
3. **Shadow Ghost Field on Member Update**: Member `alice` updates `/members/alice` with `{ displayName: "Alice", isAdmin: true }`.
4. **Immortal Field Tampering on HourLog**: Member `alice` updates `/hour_logs/log1` changing `uid` or `createdAt`.
5. **PII Scraping via List Query**: Signed-in member `alice` runs `list` on `/members`, `/chapter_applications`, `/partnership_requests`, or `/volunteer_signups`.
6. **Self-Verifying Chapter or Hour Log**: Public user creates `/chapter_directory/ch1` or `/chapter_applications/ch1` with `status: "approved"` instead of `"pending"`, or creates `/hour_logs/log2` with `status: "verified"`.
7. **Orphaned Chapter Directory Write**: Attacker creates `/chapter_directory/ch2` without an atomic `/chapter_applications/ch2` document in the same batch (`existsAfter` check fails).
8. **Payload Size Exhaustion (Denial of Wallet)**: Attacker creates `/suggestions/s1` with a 5,000-character `details` field (limit 800).
9. **Wrong Email Folder Injection**: Attacker creates `/partnership_requests/p1` with `emailFolder: "Inbox"` instead of `"Partnerships"`.
10. **Timestamp Backdating**: Attacker creates `/volunteer_signups/v1` with client-forged `createdAt` not equal to `request.time`.
11. **Non-Admin Chapter Approval**: Regular member `alice` attempts to `update` `/chapter_directory/ch1` to `{ status: "approved" }`.
12. **Array Poisoning on Volunteer Track**: Admin or attacker attempts to write 15 rules or non-string items into `/volunteer_tracks/t1`.
