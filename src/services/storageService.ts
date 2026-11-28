import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  serverTimestamp,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { auth, firebaseApp } from './firebaseAuth';
import { ALL_STYLE_KEYS, Album, StyleKey, Track } from '../types/album';
import { createDefaultStyleRecord, INITIAL_ALBUM } from './demoTracks';

export const db = getFirestore(firebaseApp, firebaseConfig.firestoreDatabaseId);

const LOCAL_STORAGE_KEY = 'multiplex_album_v2';
const LEGACY_STORAGE_KEY = 'triptych_album_v1';
const IDB_NAME = 'multiplex_db_v1';
const IDB_VERSION = 1;
const STORE_ALBUMS = 'albums';
const STORE_BLOBS = 'audioBlobs';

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
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

// Run startup connection validation
void testConnection();

/**
 * Open IndexedDB for persistent local audio blobs & album config
 */
function openIDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      const idb = req.result;
      if (!idb.objectStoreNames.contains(STORE_ALBUMS)) {
        idb.createObjectStore(STORE_ALBUMS);
      }
      if (!idb.objectStoreNames.contains(STORE_BLOBS)) {
        idb.createObjectStore(STORE_BLOBS);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveAudioBlobToIDB(stemId: string, blob: Blob): Promise<void> {
  try {
    const idb = await openIDB();
    await new Promise<void>((resolve, reject) => {
      const tx = idb.transaction(STORE_BLOBS, 'readwrite');
      tx.objectStore(STORE_BLOBS).put(blob, stemId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (e) {
    console.warn('Could not persist audio blob to IndexedDB:', e);
  }
}

export async function getAudioBlobUrlFromIDB(stemId: string): Promise<string | null> {
  try {
    const idb = await openIDB();
    const blob = await new Promise<Blob | undefined>((resolve, reject) => {
      const tx = idb.transaction(STORE_BLOBS, 'readonly');
      const req = tx.objectStore(STORE_BLOBS).get(stemId);
      req.onsuccess = () => resolve(req.result as Blob | undefined);
      req.onerror = () => reject(req.error);
    });
    if (blob instanceof Blob) {
      return URL.createObjectURL(blob);
    }
  } catch (e) {
    console.warn('Could not load audio blob from IndexedDB:', e);
  }
  return null;
}

/**
 * Normalize/migrate any legacy styleA/styleB/styleC album structure to v1..v9 schema
 */
export function normalizeAlbumSchema(raw: any): Album {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.tracks) || raw.tracks.length === 0) {
    return INITIAL_ALBUM;
  }

  const defaultStyles = createDefaultStyleRecord();
  const rawStyles = raw.styles || {};
  const legacyMap: Record<string, StyleKey> = {
    styleA: 'v1',
    styleB: 'v2',
    styleC: 'v3',
  };

  const normalizedStyles = { ...defaultStyles };
  ALL_STYLE_KEYS.forEach((key) => {
    if (rawStyles[key]) {
      normalizedStyles[key] = { ...defaultStyles[key], ...rawStyles[key], key };
    }
  });
  Object.entries(legacyMap).forEach(([oldKey, newKey]) => {
    if (rawStyles[oldKey] && !rawStyles[newKey]) {
      normalizedStyles[newKey] = { ...defaultStyles[newKey], ...rawStyles[oldKey], key: newKey };
    }
  });

  const normalizedTracks: Track[] = raw.tracks.slice(0, 100).map((t: any, idx: number) => {
    const stems: Track['stems'] = {};
    const artwork: Track['artwork'] = {};
    const syncOffsets: Track['syncOffsets'] = {};
    const descriptions: Track['descriptions'] = {};
    const variationLabels: Track['variationLabels'] = {};

    const mapSlot = (srcKey: string, dstKey: StyleKey) => {
      if (t.stems?.[srcKey]) stems[dstKey] = t.stems[srcKey];
      if (t.artwork?.[srcKey]) artwork[dstKey] = t.artwork[srcKey];
      if (typeof t.syncOffsets?.[srcKey] === 'number') syncOffsets[dstKey] = t.syncOffsets[srcKey];
      if (t.descriptions?.[srcKey]) descriptions[dstKey] = t.descriptions[srcKey];
      if (t.variationLabels?.[srcKey]) variationLabels[dstKey] = t.variationLabels[srcKey];
    };

    ALL_STYLE_KEYS.forEach((k) => mapSlot(k, k));
    Object.entries(legacyMap).forEach(([oldKey, newKey]) => {
      if (!stems[newKey] && !artwork[newKey]) {
        mapSlot(oldKey, newKey);
      }
    });

    let activeVariations: StyleKey[] = Array.isArray(t.activeVariations)
      ? t.activeVariations.filter((k: string): k is StyleKey => ALL_STYLE_KEYS.includes(k as StyleKey))
      : [];

    if (activeVariations.length === 0) {
      activeVariations = ALL_STYLE_KEYS.filter(
        (k) => Boolean(stems[k]) || Boolean(artwork[k]) || Boolean(descriptions[k])
      );
    }
    if (activeVariations.length === 0) {
      activeVariations = ['v1', 'v2', 'v3'];
    }

    return {
      id: typeof t.id === 'string' && t.id ? t.id : `track-${idx + 1}`,
      trackNumber: typeof t.trackNumber === 'number' ? t.trackNumber : idx + 1,
      title: typeof t.title === 'string' && t.title ? t.title : `Track ${idx + 1}`,
      artist: typeof t.artist === 'string' ? t.artist : undefined,
      duration: typeof t.duration === 'number' && t.duration > 0 ? t.duration : 32,
      activeVariations: activeVariations.slice(0, 9),
      variationLabels,
      stems,
      artwork,
      syncOffsets,
      descriptions,
    };
  });

  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : 'multiplex-album-01',
    title: typeof raw.title === 'string' && raw.title ? raw.title : 'MULTIPLEX ALBUM',
    artist: typeof raw.artist === 'string' && raw.artist ? raw.artist : 'Artist',
    year: typeof raw.year === 'string' && raw.year ? raw.year : '2026',
    genre: typeof raw.genre === 'string' && raw.genre ? raw.genre : 'Multiplex Parallel Audio',
    isLocked: Boolean(raw.isLocked),
    lockedAt: typeof raw.lockedAt === 'string' ? raw.lockedAt : undefined,
    styles: normalizedStyles,
    tracks: normalizedTracks,
  };
}

export function loadAlbumSyncFallback(): Album {
  try {
    const saved = localStorage.getItem(LOCAL_STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY);
    if (saved) {
      return normalizeAlbumSchema(JSON.parse(saved));
    }
  } catch (e) {
    console.warn('Failed to read localStorage album:', e);
  }
  return INITIAL_ALBUM;
}

export async function loadAlbumFromIDB(): Promise<Album | null> {
  try {
    const idb = await openIDB();
    const raw = await new Promise<unknown>((resolve, reject) => {
      const tx = idb.transaction(STORE_ALBUMS, 'readonly');
      const req = tx.objectStore(STORE_ALBUMS).get('active');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    if (raw) {
      return normalizeAlbumSchema(raw);
    }
  } catch (e) {
    console.warn('Failed to load album from IndexedDB:', e);
  }
  return null;
}

export async function saveAlbumLocally(album: Album): Promise<void> {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(album));
  } catch (e) {
    console.warn('localStorage write warning:', e);
  }
  try {
    const idb = await openIDB();
    await new Promise<void>((resolve, reject) => {
      const tx = idb.transaction(STORE_ALBUMS, 'readwrite');
      tx.objectStore(STORE_ALBUMS).put(album, 'active');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (e) {
    console.warn('IndexedDB album save warning:', e);
  }
}

/**
 * Strip transient blob: URLs and undefined properties before Firestore write
 */
function sanitizeAlbumForFirestore(album: Album, ownerId: string, existingCreatedAt?: unknown) {
  const cleanStyles: Record<string, unknown> = {};
  ALL_STYLE_KEYS.forEach((key) => {
    const s = album.styles[key];
    if (s) {
      cleanStyles[key] = {
        key: s.key,
        name: String(s.name || '').slice(0, 80),
        subtitle: String(s.subtitle || '').slice(0, 120),
        badge: String(s.badge || '').slice(0, 48),
        description: String(s.description || '').slice(0, 400),
        theme: s.theme,
        coverArtwork: String(s.coverArtwork || '').slice(0, 500),
        tags: Array.isArray(s.tags) ? s.tags.slice(0, 6) : [],
      };
    }
  });

  const cleanTracks = album.tracks.slice(0, 100).map((t) => {
    const cleanStems: Record<string, unknown> = {};
    t.activeVariations.forEach((vKey) => {
      const stem = t.stems[vKey];
      if (stem) {
        const cleanStem: Record<string, unknown> = {
          id: stem.id,
          type: stem.type,
          name: String(stem.name || '').slice(0, 160),
        };
        if (stem.fileId) cleanStem.fileId = stem.fileId;
        if (stem.size) cleanStem.size = stem.size;
        if (typeof stem.duration === 'number') cleanStem.duration = stem.duration;
        // Never persist ephemeral blob: URLs to Firestore; local blobs live in IndexedDB
        if (stem.url && !stem.url.startsWith('blob:')) {
          cleanStem.url = stem.url.slice(0, 500);
        }
        cleanStems[vKey] = cleanStem;
      } else {
        cleanStems[vKey] = null;
      }
    });

    const cleanTrack: Record<string, unknown> = {
      id: t.id,
      trackNumber: t.trackNumber,
      title: String(t.title || `Track ${t.trackNumber}`).slice(0, 160),
      duration: t.duration || 32,
      activeVariations: t.activeVariations.slice(0, 9),
      stems: cleanStems,
      artwork: t.artwork || {},
      syncOffsets: t.syncOffsets || {},
      descriptions: t.descriptions || {},
    };
    if (t.artist) cleanTrack.artist = String(t.artist).slice(0, 120);
    if (t.variationLabels && Object.keys(t.variationLabels).length > 0) {
      cleanTrack.variationLabels = t.variationLabels;
    }
    return cleanTrack;
  });

  const payload: Record<string, unknown> = {
    id: 'active',
    ownerId,
    title: (album.title || 'MULTIPLEX').slice(0, 160),
    artist: (album.artist || 'Artist').slice(0, 120),
    year: (album.year || '2026').slice(0, 16),
    genre: (album.genre || 'Multiplex').slice(0, 120),
    isLocked: Boolean(album.isLocked),
    styles: cleanStyles,
    tracks: cleanTracks,
    createdAt: existingCreatedAt || serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (album.isLocked) {
    payload.lockedAt = (album.lockedAt || new Date().toISOString()).slice(0, 64);
  }

  return payload;
}

export async function loadAlbumFromFirestore(
  uid: string
): Promise<{ album: Album; createdAt: unknown; isLocked: boolean } | null> {
  const path = `users/${uid}/albums/active`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'albums', 'active'));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      album: normalizeAlbumSchema(data),
      createdAt: data.createdAt,
      isLocked: Boolean(data.isLocked),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveAlbumToFirestore(
  uid: string,
  album: Album,
  existingCreatedAt?: unknown
): Promise<void> {
  const path = `users/${uid}/albums/active`;
  try {
    const payload = sanitizeAlbumForFirestore(album, uid, existingCreatedAt);
    await setDoc(doc(db, 'users', uid, 'albums', 'active'), payload);
  } catch (error) {
    handleFirestoreError(error, existingCreatedAt ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}
