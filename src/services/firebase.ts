import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { LangCode, ProviderManifest } from '@/types';

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const firestore = getFirestore(app, firebaseConfig.firestoreDatabaseId);
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(firestore, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned || `id_${Date.now()}`;
}

function clampStr(val: string | undefined, fallback: string, maxLen: number): string {
  const trimmed = (val || '').trim();
  const base = trimmed || fallback;
  return base.slice(0, maxLen);
}

export function formatFirebaseAuthError(error: unknown): {
  code: string;
  message: string;
  hostname?: string;
} {
  const errObj = error as { code?: unknown; message?: unknown } | null;
  const code = typeof errObj?.code === 'string' ? errObj.code : 'auth/unknown';
  const rawMessage =
    error instanceof Error
      ? error.message
      : typeof errObj?.message === 'string'
        ? errObj.message
        : '';
  const hostname =
    typeof window !== 'undefined' && window.location?.hostname
      ? window.location.hostname
      : '';

  switch (code) {
    case 'auth/unauthorized-domain':
      return {
        code,
        hostname,
        message: hostname
          ? `Domain "${hostname}" is not authorized for Firebase Auth (${firebaseConfig.projectId}). Authorize it in Firebase Console → Authentication → Settings → Authorized domains, or accept Firebase setup in AI Studio.`
          : 'This domain is not authorized for Firebase Auth.',
      };
    case 'auth/popup-blocked':
      return {
        code,
        message:
          'Sign-in popup was blocked by your browser. Allow popups for this site or open the app in a full browser tab.',
      };
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return {
        code,
        message: 'Sign-in popup was closed before finishing login.',
      };
    case 'auth/operation-not-allowed':
      return {
        code,
        message:
          'Google Sign-In is disabled on this Firebase project. Enable Google provider in Firebase Console → Authentication → Sign-in method.',
      };
    case 'auth/network-request-failed':
      return {
        code,
        message: 'Network error during Google sign-in. Check your internet connection and try again.',
      };
    default:
      return {
        code,
        message: rawMessage
          ? `Google sign-in failed (${code}): ${rawMessage}`
          : `Google sign-in failed (${code}).`,
      };
  }
}

export async function signInWithGoogle(): Promise<User> {
  try {
    const cred = await signInWithPopup(auth, googleProvider);
    return cred.user;
  } catch (error) {
    const formatted = formatFirebaseAuthError(error);
    console.error('[SPIDY Auth] Google sign-in error:', formatted.code, error);
    const wrapped = new Error(formatted.message) as Error & { code?: string };
    wrapped.code = formatted.code;
    throw wrapped;
  }
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export function subscribeAuth(cb: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, cb);
}

export async function upsertUserProfile(user: User, preferredLang: LangCode): Promise<void> {
  const uid = sanitizeId(user.uid);
  const path = `users/${uid}`;
  const ref = doc(firestore, 'users', uid);
  try {
    const existing = await getDoc(ref);
    const displayName = clampStr(user.displayName || user.email?.split('@')[0], 'SPIDY User', 100);
    const photoUrl = user.photoURL ? user.photoURL.slice(0, 500) : undefined;
    if (!existing.exists()) {
      await setDoc(ref, {
        uid,
        displayName,
        email: clampStr(user.email || '', `${uid}@spidystream.app`, 160),
        ...(photoUrl ? { photoUrl } : {}),
        preferredLang,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName,
        ...(photoUrl ? { photoUrl } : {}),
        preferredLang,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncExtensionToCloud(
  uidRaw: string,
  provider: ProviderManifest
): Promise<void> {
  const uid = sanitizeId(uidRaw);
  const extId = sanitizeId(provider.id);
  const path = `users/${uid}/extensions/${extId}`;
  const ref = doc(firestore, 'users', uid, 'extensions', extId);
  try {
    const existing = await getDoc(ref);
    const payload = {
      id: extId,
      ownerId: uid,
      name: clampStr(provider.name, extId, 120),
      baseUrl: clampStr(provider.baseUrl || provider.pluginUrl, 'https://spidystream.local', 500),
      language: clampStr(provider.language, 'Tamil', 40),
      enabled: Boolean(provider.enabled),
      ...(provider.repoName ? { repoName: clampStr(provider.repoName, '', 120) } : {}),
      updatedAt: serverTimestamp(),
    };
    if (!existing.exists()) {
      await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
    } else {
      await updateDoc(ref, {
        name: payload.name,
        baseUrl: payload.baseUrl,
        language: payload.language,
        enabled: payload.enabled,
        ...(payload.repoName ? { repoName: payload.repoName } : {}),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function removeExtensionFromCloud(uidRaw: string, providerId: string): Promise<void> {
  const uid = sanitizeId(uidRaw);
  const extId = sanitizeId(providerId);
  const path = `users/${uid}/extensions/${extId}`;
  try {
    await deleteDoc(doc(firestore, 'users', uid, 'extensions', extId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchCloudExtensions(
  uidRaw: string
): Promise<Array<{ id: string; name: string; baseUrl: string; language: string; enabled: boolean; repoName?: string }>> {
  const uid = sanitizeId(uidRaw);
  const path = `users/${uid}/extensions`;
  try {
    const q = query(collection(firestore, 'users', uid, 'extensions'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as {
      id: string;
      name: string;
      baseUrl: string;
      language: string;
      enabled: boolean;
      repoName?: string;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function syncWatchlistToCloud(
  uidRaw: string,
  entry: {
    mediaId: string;
    titleTa: string;
    titleEn: string;
    positionSec: number;
    durationSec: number;
  }
): Promise<void> {
  const uid = sanitizeId(uidRaw);
  const mediaId = sanitizeId(entry.mediaId);
  const path = `users/${uid}/watchlist/${mediaId}`;
  const ref = doc(firestore, 'users', uid, 'watchlist', mediaId);
  try {
    const existing = await getDoc(ref);
    const pos = Math.max(0, Math.min(86400, Math.round(entry.positionSec || 0)));
    const dur = Math.max(0, Math.min(86400, Math.round(entry.durationSec || 0)));
    if (!existing.exists()) {
      await setDoc(ref, {
        mediaId,
        ownerId: uid,
        titleTa: clampStr(entry.titleTa, mediaId, 140),
        titleEn: clampStr(entry.titleEn, mediaId, 140),
        positionSec: pos,
        durationSec: dur,
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        titleTa: clampStr(entry.titleTa, mediaId, 140),
        titleEn: clampStr(entry.titleEn, mediaId, 140),
        positionSec: pos,
        durationSec: dur,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function removeWatchlistFromCloud(uidRaw: string, mediaIdRaw: string): Promise<void> {
  const uid = sanitizeId(uidRaw);
  const mediaId = sanitizeId(mediaIdRaw);
  const path = `users/${uid}/watchlist/${mediaId}`;
  try {
    await deleteDoc(doc(firestore, 'users', uid, 'watchlist', mediaId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchCloudWatchlist(
  uidRaw: string
): Promise<Array<{ mediaId: string; titleTa: string; titleEn: string; positionSec: number; durationSec: number }>> {
  const uid = sanitizeId(uidRaw);
  const path = `users/${uid}/watchlist`;
  try {
    const q = query(collection(firestore, 'users', uid, 'watchlist'), limit(60));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as {
      mediaId: string;
      titleTa: string;
      titleEn: string;
      positionSec: number;
      durationSec: number;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export interface CloudStreamRoom {
  id: string;
  hostId: string;
  hostName: string;
  title: string;
  mediaId?: string;
  mode: 'webrtc-live' | 'watch-party';
  status: 'live' | 'ended';
  viewerCount: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export async function createLiveRoom(input: {
  title: string;
  mode: 'webrtc-live' | 'watch-party';
  mediaId?: string;
}): Promise<CloudStreamRoom> {
  const user = auth.currentUser;
  if (!user) throw new Error('AUTH_REQUIRED');
  const roomId = sanitizeId(`room_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  const hostId = sanitizeId(user.uid);
  const hostName = clampStr(user.displayName || user.email?.split('@')[0], 'SPIDY Host', 100);
  const path = `rooms/${roomId}`;
  const roomPayload: Record<string, unknown> = {
    id: roomId,
    hostId,
    hostName,
    title: clampStr(input.title, 'Tamil Live Session', 140),
    ...(input.mediaId ? { mediaId: sanitizeId(input.mediaId) } : {}),
    mode: input.mode,
    status: 'live',
    viewerCount: 1,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(firestore, 'rooms', roomId), roomPayload);
    return {
      id: roomId,
      hostId,
      hostName,
      title: String(roomPayload.title),
      mediaId: input.mediaId ? sanitizeId(input.mediaId) : undefined,
      mode: input.mode,
      status: 'live',
      viewerCount: 1,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateRoomViewerCount(roomIdRaw: string, viewerCount: number): Promise<void> {
  if (!auth.currentUser) return;
  const roomId = sanitizeId(roomIdRaw);
  const path = `rooms/${roomId}`;
  try {
    await updateDoc(doc(firestore, 'rooms', roomId), {
      viewerCount: Math.max(0, Math.min(10000, Math.round(viewerCount))),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function endLiveRoom(roomIdRaw: string): Promise<void> {
  if (!auth.currentUser) return;
  const roomId = sanitizeId(roomIdRaw);
  const path = `rooms/${roomId}`;
  try {
    await updateDoc(doc(firestore, 'rooms', roomId), {
      status: 'ended',
      viewerCount: 0,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeLiveRooms(
  onData: (rooms: CloudStreamRoom[]) => void,
  onError?: (err: Error) => void
): () => void {
  const path = 'rooms';
  const q = query(
    collection(firestore, path),
    where('status', '==', 'live'),
    limit(30)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => d.data() as CloudStreamRoom);
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

export interface CloudRoomMessage {
  id: string;
  roomId: string;
  senderId: string;
  senderName: string;
  text: string;
  createdAt?: Timestamp;
}

export async function sendRoomChatMessage(roomIdRaw: string, text: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('AUTH_REQUIRED');
  const roomId = sanitizeId(roomIdRaw);
  const messageId = sanitizeId(`msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
  const path = `rooms/${roomId}/messages/${messageId}`;
  try {
    await setDoc(doc(firestore, 'rooms', roomId, 'messages', messageId), {
      id: messageId,
      roomId,
      senderId: sanitizeId(user.uid),
      senderName: clampStr(user.displayName || user.email?.split('@')[0], 'Viewer', 100),
      text: clampStr(text, 'Hello', 500),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeRoomMessages(
  roomIdRaw: string,
  onData: (messages: CloudRoomMessage[]) => void,
  onError?: (err: Error) => void
): () => void {
  const roomId = sanitizeId(roomIdRaw);
  const path = `rooms/${roomId}/messages`;
  const q = query(
    collection(firestore, 'rooms', roomId, 'messages'),
    orderBy('createdAt', 'asc'),
    limit(60)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => d.data() as CloudRoomMessage));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

export interface CloudSharedPost {
  id: string;
  authorId: string;
  authorName: string;
  mediaId: string;
  mediaTitle: string;
  note: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export async function createSharedPost(input: {
  mediaId: string;
  mediaTitle: string;
  note: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('AUTH_REQUIRED');
  const postId = sanitizeId(`post_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
  const path = `sharedPosts/${postId}`;
  try {
    await setDoc(doc(firestore, 'sharedPosts', postId), {
      id: postId,
      authorId: sanitizeId(user.uid),
      authorName: clampStr(user.displayName || user.email?.split('@')[0], 'SPIDY Member', 100),
      mediaId: sanitizeId(input.mediaId),
      mediaTitle: clampStr(input.mediaTitle, 'Tamil Feature', 140),
      note: clampStr(input.note, 'Recommended on SPIDY STREAM!', 300),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteSharedPost(postIdRaw: string): Promise<void> {
  const postId = sanitizeId(postIdRaw);
  const path = `sharedPosts/${postId}`;
  try {
    await deleteDoc(doc(firestore, 'sharedPosts', postId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeSharedPosts(
  onData: (posts: CloudSharedPost[]) => void,
  onError?: (err: Error) => void
): () => void {
  const path = 'sharedPosts';
  const q = query(
    collection(firestore, path),
    orderBy('createdAt', 'desc'),
    limit(40)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => d.data() as CloudSharedPost));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}
