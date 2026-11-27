import type { User } from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from '../firebase';
import type { CloudFile, CloudFolder, UserProfile } from '../types/cloud';
import {
  MAX_UPLOAD_FILE_BYTES,
  SCHEMA_LIMITS,
  UPLOAD_CHUNK_SIZE_BYTES,
  type UploadServerPayload,
  categorizeFile,
  clampString,
  computeUploadChunks,
  hashUsernameKey,
  parseJsonApiResponse,
  parseUploadServerResponse,
  sanitizeId,
} from '../utils/cloudLogic';

export class UsernameTakenError extends Error {
  constructor(
    message = 'This username is already taken by another account. Please choose a different username.'
  ) {
    super(message);
    this.name = 'UsernameTakenError';
  }
}

export class AccountNotFoundError extends Error {
  constructor(
    message = 'No existing Flash Cloud account was found for this Gmail. Switch to Create Account to set up your username and phone number.'
  ) {
    super(message);
    this.name = 'AccountNotFoundError';
  }
}

export type AuthFlowMode = 'login' | 'signup' | 'session';

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) {
    return val.toMillis();
  }
  if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as { toMillis: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  if (typeof val === 'number') {
    return val;
  }
  return Date.now();
}

export async function upsertUserProfile(
  user: User,
  usernameInput: string,
  phoneInput: string,
  mode: AuthFlowMode = 'signup'
): Promise<UserProfile> {
  const uid = sanitizeId(user.uid);
  const userRef = doc(db, 'users', uid);
  const email = clampString(user.email || 'user@gmail.com', SCHEMA_LIMITS.EMAIL_MAX);
  const rawAuthPhoto =
    user.photoURL ||
    user.providerData?.find((p) => typeof p?.photoURL === 'string' && p.photoURL.trim())
      ?.photoURL ||
    '';
  const photoURL = clampString(rawAuthPhoto, SCHEMA_LIMITS.PHOTO_URL_MAX);

  const requestedUsername = clampString(usernameInput, SCHEMA_LIMITS.USERNAME_MAX);
  const fallbackUsername = clampString(
    user.displayName || email.split('@')[0] || 'user',
    SCHEMA_LIMITS.USERNAME_MAX
  );

  // Pre-compute hash if user provided an explicit username
  const explicitKey = requestedUsername
    ? await hashUsernameKey(requestedUsername)
    : null;
  const fallbackKey = await hashUsernameKey(fallbackUsername);

  let resolvedProfile: UserProfile;

  try {
    resolvedProfile = await runTransaction(db, async (tx) => {
      const userSnap = await tx.get(userRef);

      if (userSnap.exists()) {
        const prev = userSnap.data() as Partial<UserProfile>;
        const prevIsBanned = Boolean(prev.isBanned);
        const prevBannedAt = typeof prev.bannedAt === 'string' ? prev.bannedAt : '';
        const prevPhotoURL = clampString(String(prev.photoURL || ''), SCHEMA_LIMITS.PHOTO_URL_MAX);
        const nextPhotoURL = photoURL || prevPhotoURL;

        if (prevIsBanned) {
          return {
            uid,
            username: String(prev.username || fallbackUsername),
            usernameKey: typeof prev.usernameKey === 'string' ? prev.usernameKey : undefined,
            email: prev.email || email,
            phone: String(prev.phone || ''),
            photoURL: nextPhotoURL,
            lockerPinHash: typeof prev.lockerPinHash === 'string' ? prev.lockerPinHash : '',
            lockerPinSalt: typeof prev.lockerPinSalt === 'string' ? prev.lockerPinSalt : '',
            isBanned: true,
            bannedAt: prevBannedAt,
            createdAtMs: toMillis(prev.createdAt),
            updatedAtMs: toMillis(prev.updatedAt),
          };
        }

        const nextUsername = clampString(
          (mode === 'signup' ? requestedUsername : '') || prev.username || fallbackUsername,
          SCHEMA_LIMITS.USERNAME_MAX
        );
        const nextPhone = clampString(
          (mode === 'signup' ? phoneInput.trim() : '') || prev.phone || '',
          SCHEMA_LIMITS.PHONE_MAX
        );
        const nextKey =
          mode === 'signup' && requestedUsername && explicitKey
            ? explicitKey
            : prev.usernameKey || (await hashUsernameKey(nextUsername));

        const nextClaimRef = doc(db, 'usernames', nextKey);
        const nextClaimSnap = await tx.get(nextClaimRef);

        if (nextClaimSnap.exists() && nextClaimSnap.data().ownerId !== uid) {
          throw new UsernameTakenError();
        }

        const prevKey = typeof prev.usernameKey === 'string' ? prev.usernameKey : '';
        const oldClaimSnap =
          prevKey && prevKey !== nextKey
            ? await tx.get(doc(db, 'usernames', prevKey))
            : null;

        // If returning user already has a valid profile and username claim and nothing changed, return directly
        if (
          mode !== 'signup' &&
          prev.username === nextUsername &&
          prev.usernameKey === nextKey &&
          prev.phone === nextPhone &&
          prevPhotoURL === nextPhotoURL &&
          nextClaimSnap.exists()
        ) {
          return {
            uid,
            username: nextUsername,
            usernameKey: nextKey,
            email: prev.email || email,
            phone: nextPhone,
            photoURL: nextPhotoURL,
            lockerPinHash: typeof prev.lockerPinHash === 'string' ? prev.lockerPinHash : '',
            lockerPinSalt: typeof prev.lockerPinSalt === 'string' ? prev.lockerPinSalt : '',
            isBanned: false,
            bannedAt: prevBannedAt,
            createdAtMs: toMillis(prev.createdAt),
            updatedAtMs: toMillis(prev.updatedAt),
          };
        }

        if (oldClaimSnap && oldClaimSnap.exists() && oldClaimSnap.data().ownerId === uid) {
          tx.delete(oldClaimSnap.ref);
        }

        if (!nextClaimSnap.exists()) {
          tx.set(nextClaimRef, {
            usernameKey: nextKey,
            ownerId: uid,
            createdAt: serverTimestamp(),
          });
        }

        tx.update(userRef, {
          username: nextUsername,
          usernameKey: nextKey,
          phone: nextPhone,
          photoURL: nextPhotoURL,
          updatedAt: serverTimestamp(),
        });

        return {
          uid,
          username: nextUsername,
          usernameKey: nextKey,
          email: prev.email || email,
          phone: nextPhone,
          photoURL: nextPhotoURL,
          lockerPinHash: typeof prev.lockerPinHash === 'string' ? prev.lockerPinHash : '',
          lockerPinSalt: typeof prev.lockerPinSalt === 'string' ? prev.lockerPinSalt : '',
          isBanned: false,
          bannedAt: prevBannedAt,
          createdAtMs: toMillis(prev.createdAt),
          updatedAtMs: Date.now(),
        };
      }

      // Existing-account login or session restore requires an existing profile document
      if (mode === 'login' || mode === 'session') {
        throw new AccountNotFoundError();
      }

      // New account creation: username MUST NOT be claimed by another account
      const nextUsername = requestedUsername || fallbackUsername;
      const nextKey = explicitKey || fallbackKey;
      const nextPhone = clampString(phoneInput.trim(), SCHEMA_LIMITS.PHONE_MAX);

      const claimRef = doc(db, 'usernames', nextKey);
      const claimSnap = await tx.get(claimRef);

      if (claimSnap.exists() && claimSnap.data().ownerId !== uid) {
        throw new UsernameTakenError();
      }

      if (!claimSnap.exists()) {
        tx.set(claimRef, {
          usernameKey: nextKey,
          ownerId: uid,
          createdAt: serverTimestamp(),
        });
      }

      tx.set(userRef, {
        uid,
        username: nextUsername,
        usernameKey: nextKey,
        email,
        phone: nextPhone,
        photoURL,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      return {
        uid,
        username: nextUsername,
        usernameKey: nextKey,
        email,
        phone: nextPhone,
        photoURL,
      };
    });
  } catch (error) {
    if (error instanceof UsernameTakenError || error instanceof AccountNotFoundError) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }

  return resolvedProfile;
}

export function subscribeUserProfile(
  uid: string,
  onData: (profile: UserProfile | null) => void,
  onError?: (err: Error) => void
): () => void {
  const safeUid = sanitizeId(uid);
  const userRef = doc(db, 'users', safeUid);
  return onSnapshot(
    userRef,
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const d = snap.data();
      onData({
        uid: String(d.uid || safeUid),
        username: String(d.username || ''),
        usernameKey: d.usernameKey ? String(d.usernameKey) : undefined,
        email: String(d.email || ''),
        phone: String(d.phone || ''),
        photoURL: String(d.photoURL || ''),
        lockerPinHash: typeof d.lockerPinHash === 'string' ? d.lockerPinHash : '',
        lockerPinSalt: typeof d.lockerPinSalt === 'string' ? d.lockerPinSalt : '',
        isBanned: Boolean(d.isBanned),
        bannedAt: typeof d.bannedAt === 'string' ? d.bannedAt : '',
        createdAtMs: toMillis(d.createdAt),
        updatedAtMs: toMillis(d.updatedAt),
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, `users/${safeUid}`);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    }
  );
}

export function subscribeFolders(
  uid: string,
  onData: (folders: CloudFolder[]) => void,
  onError?: (err: Error) => void
): () => void {
  const safeUid = sanitizeId(uid);
  const q = query(collection(db, 'folders'), where('ownerId', '==', safeUid));
  return onSnapshot(
    q,
    (snap) => {
      const items: CloudFolder[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: String(d.id || docSnap.id),
          ownerId: String(d.ownerId || safeUid),
          name: String(d.name || 'Untitled Folder'),
          parentId: String(d.parentId || ''),
          isFavorite: Boolean(d.isFavorite),
          isTrashed: Boolean(d.isTrashed),
          trashedAt: String(d.trashedAt || ''),
          isLocked: Boolean(d.isLocked),
          createdAtMs: toMillis(d.createdAt),
          updatedAtMs: toMillis(d.updatedAt),
        };
      });
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'folders');
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    }
  );
}

export function subscribeFiles(
  uid: string,
  onData: (files: CloudFile[]) => void,
  onError?: (err: Error) => void
): () => void {
  const safeUid = sanitizeId(uid);
  const q = query(collection(db, 'files'), where('ownerId', '==', safeUid));
  return onSnapshot(
    q,
    (snap) => {
      const items: CloudFile[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: String(d.id || docSnap.id),
          ownerId: String(d.ownerId || safeUid),
          name: String(d.name || 'Untitled'),
          folderId: String(d.folderId || ''),
          mimeType: String(d.mimeType || 'application/octet-stream'),
          category: (d.category as CloudFile['category']) || 'other',
          sizeBytes: Number(d.sizeBytes || 0),
          storageKey: String(d.storageKey || ''),
          previewUrl: typeof d.previewUrl === 'string' ? d.previewUrl : undefined,
          isFavorite: Boolean(d.isFavorite),
          isTrashed: Boolean(d.isTrashed),
          trashedAt: String(d.trashedAt || ''),
          isLocked: Boolean(d.isLocked),
          createdAtMs: toMillis(d.createdAt),
          updatedAtMs: toMillis(d.updatedAt),
        };
      });
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'files');
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    }
  );
}

export async function createFolderInFirestore(
  uid: string,
  name: string,
  parentId = '',
  isLocked = false
): Promise<string> {
  const safeUid = sanitizeId(uid);
  const folderId = sanitizeId(`fld_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
  const cleanName = clampString(name || 'New Folder', SCHEMA_LIMITS.FOLDER_NAME_MAX);
  const cleanParent = parentId ? sanitizeId(parentId) : '';

  try {
    await setDoc(doc(db, 'folders', folderId), {
      id: folderId,
      ownerId: safeUid,
      name: cleanName,
      parentId: cleanParent,
      isFavorite: false,
      isTrashed: false,
      trashedAt: '',
      isLocked: Boolean(isLocked),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `folders/${folderId}`);
  }
  return folderId;
}

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => {
    globalThis.setTimeout(resolve, ms);
  });
}

async function ensureUploadApiReady(): Promise<void> {
  const maxAttempts = 3;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      const res = await fetch('/api/health', {
        method: 'GET',
        cache: 'no-store',
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
      });
      const contentType = res.headers.get('content-type') || '';
      const text = await res.text();
      if (res.ok && contentType.toLowerCase().includes('application/json')) {
        const json = JSON.parse(text) as { status?: string };
        if (json?.status === 'ok') {
          return;
        }
      }
      const lower = text.slice(0, 2000).toLowerCase();
      if (lower.includes('<title>starting server') || res.status === 502 || res.status === 503 || res.status === 504) {
        if (attempt < maxAttempts - 1) {
          await waitMs(1200);
          continue;
        }
        throw new Error('Upload server is still starting up. Please try again in a few seconds.');
      }
      if (lower.includes('<title>cookie check') || lower.includes('applet-auth-bridge')) {
        if (attempt < maxAttempts - 1) {
          await waitMs(800);
          continue;
        }
        throw new Error('Preview session expired. Please refresh the page and try uploading again.');
      }
      if (lower.includes('<!doctype html') || lower.includes('<div id="root"')) {
        throw new Error(
          'Backend upload server is unavailable on this URL. Please refresh the preview or reopen the app link.'
        );
      }
    } catch (err) {
      if (attempt < maxAttempts - 1) {
        await waitMs(1000);
        continue;
      }
      if (err instanceof Error && err.message) {
        throw err;
      }
      throw new Error('Could not reach the upload server. Please check your connection and try again.');
    }
  }
}

export interface UploaderMeta {
  username?: string;
  email?: string;
  phone?: string;
  dateLabel?: string;
  timeLabel?: string;
}

function postMultipartUpload(
  safeOwnerId: string,
  file: File,
  onProgress?: (percent: number) => void,
  uploader?: UploaderMeta
): Promise<UploadServerPayload> {
  const formData = new FormData();
  formData.append('ownerId', safeOwnerId);
  formData.append('fileName', file.name || 'file');
  if (uploader?.username) formData.append('uploaderUsername', uploader.username);
  if (uploader?.email) formData.append('uploaderEmail', uploader.email);
  if (uploader?.phone) formData.append('uploaderPhone', uploader.phone);
  if (uploader?.dateLabel) formData.append('uploaderDate', uploader.dateLabel);
  if (uploader?.timeLabel) formData.append('uploaderTime', uploader.timeLabel);
  formData.append('file', file);

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `/api/upload?ownerId=${encodeURIComponent(safeOwnerId)}`);
    xhr.withCredentials = true;
    xhr.setRequestHeader('Accept', 'application/json');
    xhr.setRequestHeader('X-Requested-With', 'XMLHttpRequest');

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && onProgress) {
        onProgress(Math.round((evt.loaded / evt.total) * 100));
      }
    };

    xhr.onload = () => {
      const contentType = xhr.getResponseHeader('content-type') || '';
      const parsed = parseUploadServerResponse(xhr.status, contentType, xhr.responseText || '');
      if (parsed.ok) {
        resolve(parsed.data);
        return;
      }
      const err = new Error(parsed.message) as Error & { retryable?: string };
      err.retryable = parsed.retryable;
      reject(err);
    };

    xhr.onerror = () => reject(new Error('Network error while uploading file'));
    xhr.send(formData);
  });
}

async function postJsonApi<T>(
  url: string,
  body: Record<string, unknown>,
  validator?: (obj: unknown) => obj is T
): Promise<T> {
  const attemptRequest = async (): Promise<T> => {
    const res = await fetch(url, {
      method: 'POST',
      cache: 'no-store',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    const parsed = parseJsonApiResponse<T>(
      res.status,
      res.headers.get('content-type') || '',
      text,
      validator
    );
    if (parsed.ok) {
      return parsed.data;
    }
    const err = new Error(parsed.message) as Error & { retryable?: string };
    err.retryable = parsed.retryable;
    throw err;
  };

  try {
    return await attemptRequest();
  } catch (err) {
    const retryable =
      err && typeof err === 'object' && 'retryable' in err
        ? (err as { retryable?: string }).retryable
        : 'none';
    if (retryable === 'warmup' || retryable === 'auth' || retryable === 'spa_fallback') {
      await waitMs(1200);
      await ensureUploadApiReady();
      return attemptRequest();
    }
    throw err;
  }
}

function postSingleChunk(
  safeOwnerId: string,
  uploadId: string,
  chunkIndex: number,
  chunkBlob: Blob,
  onChunkBytesProgress?: (loadedBytes: number) => void
): Promise<{ receivedChunks: number; totalChunks: number }> {
  const formData = new FormData();
  formData.append('ownerId', safeOwnerId);
  formData.append('uploadId', uploadId);
  formData.append('chunkIndex', String(chunkIndex));
  formData.append('chunk', chunkBlob, `chunk_${chunkIndex}`);

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(
      'POST',
      `/api/upload/chunk?ownerId=${encodeURIComponent(safeOwnerId)}&uploadId=${encodeURIComponent(
        uploadId
      )}&chunkIndex=${chunkIndex}`
    );
    xhr.withCredentials = true;
    xhr.setRequestHeader('Accept', 'application/json');
    xhr.setRequestHeader('X-Requested-With', 'XMLHttpRequest');

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && onChunkBytesProgress) {
        onChunkBytesProgress(evt.loaded);
      }
    };

    xhr.onload = () => {
      const contentType = xhr.getResponseHeader('content-type') || '';
      const parsed = parseJsonApiResponse<{ receivedChunks: number; totalChunks: number }>(
        xhr.status,
        contentType,
        xhr.responseText || '',
        (obj): obj is { receivedChunks: number; totalChunks: number } =>
          Boolean(
            obj &&
              typeof obj === 'object' &&
              typeof (obj as { receivedChunks?: unknown }).receivedChunks === 'number'
          )
      );
      if (parsed.ok) {
        resolve(parsed.data);
        return;
      }
      const err = new Error(parsed.message) as Error & { retryable?: string };
      err.retryable = parsed.retryable;
      reject(err);
    };

    xhr.onerror = () => {
      const err = new Error('Network error while uploading file chunk') as Error & {
        retryable?: string;
      };
      err.retryable = 'warmup';
      reject(err);
    };

    xhr.ontimeout = () => {
      const err = new Error('Chunk upload timed out, retrying...') as Error & {
        retryable?: string;
      };
      err.retryable = 'warmup';
      reject(err);
    };

    xhr.send(formData);
  });
}

async function uploadFileInChunks(
  safeOwnerId: string,
  file: File,
  onProgress?: (percent: number) => void,
  uploader?: UploaderMeta
): Promise<UploadServerPayload> {
  const initData = await postJsonApi<{ uploadId: string; chunkSize: number; totalChunks: number }>(
    '/api/upload/init',
    {
      ownerId: safeOwnerId,
      fileName: file.name || 'file',
      mimeType: file.type || 'application/octet-stream',
      totalSize: file.size,
      uploaderUsername: uploader?.username || '',
      uploaderEmail: uploader?.email || '',
      uploaderPhone: uploader?.phone || '',
      uploaderDate: uploader?.dateLabel || '',
      uploaderTime: uploader?.timeLabel || '',
    },
    (obj): obj is { uploadId: string; chunkSize: number; totalChunks: number } =>
      Boolean(
        obj &&
          typeof obj === 'object' &&
          typeof (obj as { uploadId?: unknown }).uploadId === 'string' &&
          typeof (obj as { chunkSize?: unknown }).chunkSize === 'number'
      )
  );

  const chunks = computeUploadChunks(file.size, initData.chunkSize || UPLOAD_CHUNK_SIZE_BYTES);
  let completedBytes = 0;

  try {
    for (const chunk of chunks) {
      const slice = file.slice(chunk.start, chunk.end);
      let chunkDone = false;
      let lastChunkErr: unknown = null;

      for (let attempt = 0; attempt < 5; attempt += 1) {
        try {
          await postSingleChunk(safeOwnerId, initData.uploadId, chunk.index, slice, (loaded) => {
            if (onProgress) {
              const totalLoaded = Math.min(file.size, completedBytes + loaded);
              const pct = Math.min(97, Math.round((totalLoaded / file.size) * 97));
              onProgress(pct);
            }
          });
          chunkDone = true;
          break;
        } catch (err) {
          lastChunkErr = err;
          const retryable =
            err && typeof err === 'object' && 'retryable' in err
              ? (err as { retryable?: string }).retryable
              : 'none';
          if (
            attempt < 4 &&
            (retryable === 'warmup' || retryable === 'auth' || retryable === 'spa_fallback')
          ) {
            await waitMs(Math.min(5000, 1000 * (attempt + 1)));
            await ensureUploadApiReady();
            continue;
          }
          break;
        }
      }

      if (!chunkDone) {
        throw lastChunkErr instanceof Error
          ? lastChunkErr
          : new Error(`Failed uploading chunk ${chunk.index + 1}`);
      }

      completedBytes = chunk.end;
      if (onProgress) {
        onProgress(Math.min(97, Math.round((completedBytes / file.size) * 97)));
      }
    }

    if (onProgress) {
      onProgress(98);
    }

    const completed = await postJsonApi<UploadServerPayload>(
      '/api/upload/complete',
      {
        ownerId: safeOwnerId,
        uploadId: initData.uploadId,
      },
      (obj): obj is UploadServerPayload =>
        Boolean(
          obj &&
            typeof obj === 'object' &&
            typeof (obj as Partial<UploadServerPayload>).storageKey === 'string'
        )
    );

    if (onProgress) {
      onProgress(100);
    }

    return completed;
  } catch (err) {
    void fetch('/api/upload/abort', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ ownerId: safeOwnerId, uploadId: initData.uploadId }),
      keepalive: true,
    }).catch(() => {});
    throw err;
  }
}

export async function uploadBinaryFile(
  ownerId: string,
  file: File,
  onProgress?: (percent: number) => void,
  uploader?: UploaderMeta
): Promise<UploadServerPayload> {
  const safeOwnerId = sanitizeId(ownerId);
  if (!safeOwnerId) {
    throw new Error('Account session is missing. Please sign in again before uploading.');
  }
  if (file.size > MAX_UPLOAD_FILE_BYTES) {
    throw new Error('Files over 50 MB cannot be uploaded. Maximum limit is 50 MB per file.');
  }

  await ensureUploadApiReady();

  if (file.size > UPLOAD_CHUNK_SIZE_BYTES) {
    return uploadFileInChunks(safeOwnerId, file, onProgress, uploader);
  }

  try {
    return await postMultipartUpload(safeOwnerId, file, onProgress, uploader);
  } catch (err) {
    const retryable =
      err && typeof err === 'object' && 'retryable' in err
        ? (err as { retryable?: string }).retryable
        : 'none';
    if (retryable === 'warmup' || retryable === 'auth' || retryable === 'spa_fallback') {
      await waitMs(1200);
      await ensureUploadApiReady();
      return postMultipartUpload(safeOwnerId, file, onProgress, uploader);
    }
    throw err;
  }
}

export async function saveUploadedFileMetadata(
  uid: string,
  file: File,
  folderId: string,
  uploaded: { storageKey: string; sizeBytes: number; mimeType: string },
  isLocked = false
): Promise<string> {
  const safeUid = sanitizeId(uid);
  const fileId = sanitizeId(`fil_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
  const cleanName = clampString(file.name || 'Untitled', SCHEMA_LIMITS.FILE_NAME_MAX);
  const cleanFolder = folderId ? sanitizeId(folderId) : '';
  const mimeType = clampString(uploaded.mimeType || 'application/octet-stream', SCHEMA_LIMITS.MIME_MAX);
  const category = categorizeFile(mimeType, cleanName);
  const storageKey = clampString(uploaded.storageKey, SCHEMA_LIMITS.STORAGE_KEY_MAX);

  const payload: Record<string, unknown> = {
    id: fileId,
    ownerId: safeUid,
    name: cleanName,
    folderId: cleanFolder,
    mimeType,
    category,
    sizeBytes: Math.max(0, Number(uploaded.sizeBytes) || file.size || 0),
    storageKey,
    isFavorite: false,
    isTrashed: false,
    trashedAt: '',
    isLocked: Boolean(isLocked),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'files', fileId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `files/${fileId}`);
  }
  return fileId;
}

export async function toggleFavoriteInFirestore(
  kind: 'folder' | 'file',
  id: string,
  nextFavorite: boolean
): Promise<void> {
  const col = kind === 'folder' ? 'folders' : 'files';
  const safeId = sanitizeId(id);
  try {
    await updateDoc(doc(db, col, safeId), {
      isFavorite: nextFavorite,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${col}/${safeId}`);
  }
}

export async function renameItemInFirestore(
  kind: 'folder' | 'file',
  id: string,
  nextName: string
): Promise<void> {
  const col = kind === 'folder' ? 'folders' : 'files';
  const safeId = sanitizeId(id);
  const limit = kind === 'folder' ? SCHEMA_LIMITS.FOLDER_NAME_MAX : SCHEMA_LIMITS.FILE_NAME_MAX;
  const cleanName = clampString(nextName, limit);
  if (!cleanName) return;

  try {
    await updateDoc(doc(db, col, safeId), {
      name: cleanName,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${col}/${safeId}`);
  }
}

export async function moveFileToFolderInFirestore(
  fileId: string,
  targetFolderId: string
): Promise<void> {
  const safeId = sanitizeId(fileId);
  const cleanFolderId = targetFolderId ? sanitizeId(targetFolderId) : '';

  try {
    await updateDoc(doc(db, 'files', safeId), {
      folderId: cleanFolderId,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `files/${safeId}`);
  }
}

export async function setTrashStateInFirestore(
  kind: 'folder' | 'file',
  id: string,
  isTrashed: boolean
): Promise<void> {
  const col = kind === 'folder' ? 'folders' : 'files';
  const safeId = sanitizeId(id);
  const trashedAt = isTrashed
    ? clampString(new Date().toISOString(), SCHEMA_LIMITS.TRASHED_AT_MAX)
    : '';
  try {
    await updateDoc(doc(db, col, safeId), {
      isTrashed,
      trashedAt,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${col}/${safeId}`);
  }
}

export async function permanentlyDeleteFileFromFirestore(file: CloudFile): Promise<void> {
  const safeId = sanitizeId(file.id);
  try {
    await deleteDoc(doc(db, 'files', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `files/${safeId}`);
  }
  if (file.storageKey && file.ownerId) {
    void fetch(
      `/api/storage/${encodeURIComponent(file.ownerId)}/${encodeURIComponent(file.storageKey)}`,
      { method: 'DELETE' }
    ).catch(() => {});
  }
}

export async function permanentlyDeleteFolderFromFirestore(
  folder: CloudFolder,
  childFiles: CloudFile[],
  descendantFolderIds?: string[]
): Promise<void> {
  const safeRootId = sanitizeId(folder.id);
  const folderIds = Array.from(
    new Set(
      (descendantFolderIds && descendantFolderIds.length > 0
        ? descendantFolderIds
        : [folder.id]
      ).map((id) => sanitizeId(id))
    )
  );
  const deleteTargets: Array<{ col: 'folders' | 'files'; id: string }> = [
    ...folderIds.map((id) => ({ col: 'folders' as const, id })),
    ...childFiles.map((cf) => ({ col: 'files' as const, id: sanitizeId(cf.id) })),
  ];

  const BATCH_LIMIT = 400;
  try {
    for (let i = 0; i < deleteTargets.length; i += BATCH_LIMIT) {
      const slice = deleteTargets.slice(i, i + BATCH_LIMIT);
      const batch = writeBatch(db);
      for (const item of slice) {
        batch.delete(doc(db, item.col, item.id));
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `folders/${safeRootId}`);
  }
  for (const cf of childFiles) {
    if (cf.storageKey && cf.ownerId) {
      void fetch(
        `/api/storage/${encodeURIComponent(cf.ownerId)}/${encodeURIComponent(cf.storageKey)}`,
        { method: 'DELETE' }
      ).catch(() => {});
    }
  }
}

export async function saveLockerPinInFirestore(
  uid: string,
  lockerPinHash: string,
  lockerPinSalt: string
): Promise<void> {
  const safeUid = sanitizeId(uid);
  const cleanHash = clampString(lockerPinHash, SCHEMA_LIMITS.LOCKER_PIN_HASH_MAX);
  const cleanSalt = clampString(lockerPinSalt, SCHEMA_LIMITS.LOCKER_PIN_SALT_MAX);
  try {
    await updateDoc(doc(db, 'users', safeUid), {
      lockerPinHash: cleanHash,
      lockerPinSalt: cleanSalt,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${safeUid}`);
  }
}

export async function setFileLockerStateInFirestore(
  fileId: string,
  isLocked: boolean,
  targetFolderId?: string
): Promise<void> {
  const safeId = sanitizeId(fileId);
  const payload: Record<string, unknown> = {
    isLocked: Boolean(isLocked),
    updatedAt: serverTimestamp(),
  };
  if (typeof targetFolderId === 'string') {
    payload.folderId = targetFolderId ? sanitizeId(targetFolderId) : '';
  }
  try {
    await updateDoc(doc(db, 'files', safeId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `files/${safeId}`);
  }
}

export async function setFolderLockerStateInFirestore(
  rootFolderId: string,
  folderIds: string[],
  fileIds: string[],
  isLocked: boolean,
  newRootParentId?: string
): Promise<void> {
  const safeRootId = sanitizeId(rootFolderId);
  const uniqueFolders = Array.from(new Set([safeRootId, ...folderIds.map((id) => sanitizeId(id))]));
  const uniqueFiles = Array.from(new Set(fileIds.map((id) => sanitizeId(id))));

  const updates: Array<{ col: 'folders' | 'files'; id: string; data: Record<string, unknown> }> = [
    ...uniqueFolders.map((id) => ({
      col: 'folders' as const,
      id,
      data:
        id === safeRootId && typeof newRootParentId === 'string'
          ? {
              isLocked: Boolean(isLocked),
              parentId: newRootParentId ? sanitizeId(newRootParentId) : '',
              updatedAt: serverTimestamp(),
            }
          : {
              isLocked: Boolean(isLocked),
              updatedAt: serverTimestamp(),
            },
    })),
    ...uniqueFiles.map((id) => ({
      col: 'files' as const,
      id,
      data: {
        isLocked: Boolean(isLocked),
        updatedAt: serverTimestamp(),
      },
    })),
  ];

  const BATCH_LIMIT = 400;
  try {
    for (let i = 0; i < updates.length; i += BATCH_LIMIT) {
      const slice = updates.slice(i, i + BATCH_LIMIT);
      const batch = writeBatch(db);
      for (const item of slice) {
        batch.update(doc(db, item.col, item.id), item.data);
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `folders/${safeRootId}`);
  }
}

export function subscribeAllUsersForAdmin(
  onData: (users: UserProfile[]) => void,
  onError?: (err: Error) => void
): () => void {
  return onSnapshot(
    collection(db, 'users'),
    (snap) => {
      const list: UserProfile[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          uid: String(d.uid || docSnap.id),
          username: String(d.username || ''),
          usernameKey: d.usernameKey ? String(d.usernameKey) : undefined,
          email: String(d.email || ''),
          phone: String(d.phone || ''),
          photoURL: String(d.photoURL || ''),
          lockerPinHash: typeof d.lockerPinHash === 'string' ? d.lockerPinHash : '',
          lockerPinSalt: typeof d.lockerPinSalt === 'string' ? d.lockerPinSalt : '',
          isBanned: Boolean(d.isBanned),
          bannedAt: typeof d.bannedAt === 'string' ? d.bannedAt : '',
          createdAtMs: toMillis(d.createdAt),
          updatedAtMs: toMillis(d.updatedAt),
        };
      });
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'users');
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    }
  );
}

export function subscribeAllFoldersForAdmin(
  onData: (folders: CloudFolder[]) => void,
  onError?: (err: Error) => void
): () => void {
  return onSnapshot(
    collection(db, 'folders'),
    (snap) => {
      const items: CloudFolder[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: String(d.id || docSnap.id),
          ownerId: String(d.ownerId || ''),
          name: String(d.name || 'Untitled Folder'),
          parentId: String(d.parentId || ''),
          isFavorite: Boolean(d.isFavorite),
          isTrashed: Boolean(d.isTrashed),
          trashedAt: String(d.trashedAt || ''),
          isLocked: Boolean(d.isLocked),
          createdAtMs: toMillis(d.createdAt),
          updatedAtMs: toMillis(d.updatedAt),
        };
      });
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'folders');
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    }
  );
}

export function subscribeAllFilesForAdmin(
  onData: (files: CloudFile[]) => void,
  onError?: (err: Error) => void
): () => void {
  return onSnapshot(
    collection(db, 'files'),
    (snap) => {
      const items: CloudFile[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: String(d.id || docSnap.id),
          ownerId: String(d.ownerId || ''),
          name: String(d.name || 'Untitled'),
          folderId: String(d.folderId || ''),
          mimeType: String(d.mimeType || 'application/octet-stream'),
          category: (d.category as CloudFile['category']) || 'other',
          sizeBytes: Number(d.sizeBytes || 0),
          storageKey: String(d.storageKey || ''),
          previewUrl: typeof d.previewUrl === 'string' ? d.previewUrl : undefined,
          isFavorite: Boolean(d.isFavorite),
          isTrashed: Boolean(d.isTrashed),
          trashedAt: String(d.trashedAt || ''),
          isLocked: Boolean(d.isLocked),
          createdAtMs: toMillis(d.createdAt),
          updatedAtMs: toMillis(d.updatedAt),
        };
      });
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'files');
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    }
  );
}

export async function setUserBanStatusInFirestore(
  targetUid: string,
  nextBanned: boolean
): Promise<void> {
  const safeUid = sanitizeId(targetUid);
  const bannedAt = nextBanned
    ? clampString(new Date().toISOString(), SCHEMA_LIMITS.BANNED_AT_MAX)
    : '';
  try {
    await updateDoc(doc(db, 'users', safeUid), {
      isBanned: Boolean(nextBanned),
      bannedAt,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${safeUid}`);
  }
}


