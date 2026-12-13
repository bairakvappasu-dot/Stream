export interface DirtyDozenCase {
  id: number;
  name: string;
  collectionPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  payload?: Record<string, unknown>;
}

export const DIRTY_DOZEN_PAYLOADS: DirtyDozenCase[] = [
  { id: 1, name: 'Unauthenticated user profile read', collectionPath: 'users/user1', operation: 'get', expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'Cross-user PII read', collectionPath: 'users/otherUser', operation: 'get', expected: 'PERMISSION_DENIED' },
  {
    id: 3,
    name: 'Shadow field role injection on user create',
    collectionPath: 'users/user1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { uid: 'user1', displayName: 'A', email: 'a@b.com', preferredLang: 'ta-IN', isAdmin: true },
  },
  {
    id: 4,
    name: 'Unverified email write to sharedPosts',
    collectionPath: 'sharedPosts/post1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { id: 'post1', authorId: 'user1', authorName: 'A', mediaId: 'mov-001', mediaTitle: 'Test', note: 'Hi' },
  },
  {
    id: 5,
    name: 'Identity spoofing authorId mismatch',
    collectionPath: 'sharedPosts/post2',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { id: 'post2', authorId: 'someoneElse', authorName: 'Fake', mediaId: 'mov-001', mediaTitle: 'Test', note: 'Hi' },
  },
  {
    id: 6,
    name: 'Oversized document ID poisoning',
    collectionPath: `rooms/${'a'.repeat(300)}`,
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Client-forged createdAt timestamp',
    collectionPath: 'rooms/room1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { id: 'room1', hostId: 'user1', hostName: 'H', title: 'Live', mode: 'webrtc-live', status: 'live', viewerCount: 1, createdAt: 1000 },
  },
  {
    id: 8,
    name: 'Oversized note string DoW payload',
    collectionPath: 'sharedPosts/post3',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { id: 'post3', authorId: 'user1', authorName: 'A', mediaId: 'mov-001', mediaTitle: 'Test', note: 'x'.repeat(600) },
  },
  {
    id: 9,
    name: 'Write message to ended room',
    collectionPath: 'rooms/endedRoom/messages/msg1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { id: 'msg1', roomId: 'endedRoom', senderId: 'user1', senderName: 'A', text: 'Late' },
  },
  {
    id: 10,
    name: 'Mutate immutable hostId on room update',
    collectionPath: 'rooms/room1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { hostId: 'attacker' },
  },
  {
    id: 11,
    name: 'Reopen terminal ended room',
    collectionPath: 'rooms/endedRoom',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { status: 'live' },
  },
  {
    id: 12,
    name: 'Ghost field injection on room update',
    collectionPath: 'rooms/room1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { viewerCount: 5, verifiedHost: true },
  },
];
