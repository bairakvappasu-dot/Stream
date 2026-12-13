# SPIDY STREAM Firestore Security Specification

## 1. Data Invariants
1. User PII (`users/{userId}`) is strictly owner-readable and owner-writable; non-owners cannot read or list other users' profiles.
2. User subcollections (`extensions/{extensionId}`, `watchlist/{mediaId}`) verify parent user ownership and exact `ownerId == request.auth.uid`.
3. `rooms/{roomId}` requires verified sign-in, immutable `hostId`, server timestamps (`request.time`), and terminal status locking (`status == 'ended'` cannot be reopened by non-owners).
4. `rooms/{roomId}/messages/{messageId}` requires the parent room to exist and be `'live'` (`get()` Master Gate) before posting messages, and enforces `senderId == request.auth.uid`.
5. `sharedPosts/{postId}` requires verified sign-in, `authorId == request.auth.uid`, and strict field/size checks (`hasAll` + `hasOnly`).
6. All document IDs match `^[a-zA-Z0-9_\-]+$` with length `<= 128`.

## 2. Dirty Dozen Attack Payloads (All Expected: PERMISSION_DENIED)
1. Unauthenticated read on `/users/{uid}`
2. Non-owner `get` or `list` on `/users/{otherUid}` (PII leak)
3. Self-role escalation shadow field (`{ ..., isAdmin: true }`) on `/users/{uid}` create
4. Unverified email (`email_verified: false`) attempting write on `/sharedPosts/{id}`
5. Identity spoofing (`authorId: 'victim_uid'`) on `/sharedPosts/{id}` create
6. Oversized ID poisoning (`1500-char` document ID) on `/rooms/{longId}`
7. Fake client timestamp (`createdAt: '2020-01-01'`) bypassing `request.time`
8. Unbounded string payload (`note` > 300 chars) on `/sharedPosts/{id}`
9. Posting message into an `'ended'` room (`/rooms/{endedRoom}/messages/{id}`)
10. Modifying `hostId` during `/rooms/{roomId}` update
11. Reopening an `'ended'` room back to `'live'`
12. Ghost field injection (`{ viewerCount: 99, verifiedHost: true }`) on room update
