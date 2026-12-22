import { auth, authFetch, parseJsonResponse } from './firebase';
import { getLocalAuthToken } from './localAuth';
import type { UploadedFileMeta } from '../types';

export type CustomerUploadKind = 'design' | 'receipt';

const CHUNK_SIZE_BYTES = 384 * 1024; // 384 KB raw (~512 KB base64 JSON)
const MAX_SIZES: Record<CustomerUploadKind, number> = {
  design: 15 * 1024 * 1024,
  receipt: 10 * 1024 * 1024,
};

const ALLOWED_EXTS: Record<CustomerUploadKind, Set<string>> = {
  design: new Set(['jpg', 'jpeg', 'png', 'webp', 'pdf', 'svg', 'ai', 'psd', 'doc', 'docx']),
  receipt: new Set(['jpg', 'jpeg', 'png', 'pdf']),
};

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

function isNetworkFetchError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  return (
    err.name === 'TypeError' ||
    msg.includes('failed to fetch') ||
    msg.includes('load failed') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('fetch')
  );
}

function shouldFallbackStatus(status: number): boolean {
  return status === 413 || status === 502 || status === 503 || status === 504 || status === 429;
}

async function getActiveBearerToken(forceRefresh = false): Promise<string> {
  await auth.authStateReady();
  const user = auth.currentUser;
  if (user) {
    return user.getIdToken(forceRefresh);
  }
  return getLocalAuthToken() || '';
}

async function authedPostJson<T>(
  url: string,
  payload: unknown,
  fallbackError: string,
): Promise<T> {
  let token = await getActiveBearerToken(false);
  if (!token) {
    throw new Error('Please sign in first to upload files.');
  }

  let resp = await fetch(url, {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  if (resp.status === 401 && auth.currentUser) {
    token = await getActiveBearerToken(true);
    resp = await fetch(url, {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
  }

  const json = await parseJsonResponse<T & { error?: string }>(resp, fallbackError);
  if (!resp.ok || !json) {
    if (resp.status === 401) {
      throw new Error('Your session expired. Please sign in again and re-attach your file.');
    }
    throw new Error(json?.error || fallbackError);
  }
  return json;
}

async function uploadViaChunks(
  bytes: Uint8Array,
  fileName: string,
  mimeType: string,
  kind: CustomerUploadKind,
): Promise<UploadedFileMeta> {
  const init = await authedPostJson<{ uploadId: string }>(
    '/api/uploads/chunk-init',
    {
      kind,
      fileName,
      mimeType,
      totalSize: bytes.byteLength,
    },
    `Failed to start upload for ${fileName}.`,
  );

  const totalChunks = Math.max(1, Math.ceil(bytes.byteLength / CHUNK_SIZE_BYTES));
  for (let idx = 0; idx < totalChunks; idx += 1) {
    const start = idx * CHUNK_SIZE_BYTES;
    const slice = bytes.subarray(start, Math.min(bytes.byteLength, start + CHUNK_SIZE_BYTES));
    const dataBase64 = bytesToBase64(slice);

    let lastErr: unknown = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        await authedPostJson<{ ok: boolean }>(
          '/api/uploads/chunk',
          {
            uploadId: init.uploadId,
            chunkIndex: idx,
            dataBase64,
          },
          `Failed while uploading ${fileName}.`,
        );
        lastErr = null;
        break;
      } catch (err) {
        lastErr = err;
        if (!isNetworkFetchError(err) || attempt === 1) {
          throw err;
        }
        await new Promise((r) => setTimeout(r, 400));
      }
    }
    if (lastErr) throw lastErr;
  }

  return authedPostJson<UploadedFileMeta>(
    '/api/uploads/chunk-complete',
    {
      uploadId: init.uploadId,
      totalChunks,
    },
    `Failed to finish uploading ${fileName}.`,
  );
}

/**
 * Snapshot a File into memory right away so clearing <input type="file">
 * cannot invalidate the underlying blob on mobile/Chromium browsers.
 */
export async function snapshotFile(file: File): Promise<{
  bytes: Uint8Array;
  stableFile: File;
  fileName: string;
  mimeType: string;
}> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const mimeType = file.type || 'application/octet-stream';
  const stableFile = new File([bytes], file.name, { type: mimeType });
  return { bytes, stableFile, fileName: file.name, mimeType };
}

/**
 * Uploads a customer design file or payment receipt reliably.
 * 1. Tries standard multipart upload via authFetch first.
 * 2. Retries with refreshed Firebase token on 401.
 * 3. Automatically falls back to 384 KB base64 JSON chunks if the browser
 *    hits a network error ("Failed to fetch") or strict proxy body limits.
 */
export async function uploadCustomerFile(
  file: File,
  kind: CustomerUploadKind,
): Promise<UploadedFileMeta> {
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  if (!ALLOWED_EXTS[kind].has(ext)) {
    throw new Error(
      kind === 'receipt'
        ? 'Only JPG, PNG, and PDF payment receipts are allowed.'
        : `Unsupported file type: ${file.name}. Allowed: JPG, PNG, WEBP, PDF, SVG, AI, PSD, DOC, DOCX.`,
    );
  }

  const maxBytes = MAX_SIZES[kind];
  if (file.size <= 0) {
    throw new Error(`${file.name} appears to be empty. Please choose a valid file.`);
  }
  if (file.size > maxBytes) {
    const mb = Math.round(maxBytes / (1024 * 1024));
    throw new Error(`${file.name} is too large. Maximum allowed size is ${mb}MB.`);
  }

  const { bytes, stableFile, fileName, mimeType } = await snapshotFile(file);
  const endpoint = kind === 'receipt' ? '/api/uploads/receipt' : '/api/uploads/design';

  try {
    const formData = new FormData();
    formData.append('file', stableFile, fileName);
    let resp = await authFetch(endpoint, {
      method: 'POST',
      body: formData,
      credentials: 'same-origin',
    });

    if (resp.status === 401 && auth.currentUser) {
      await auth.currentUser.getIdToken(true);
      const retryData = new FormData();
      retryData.append('file', stableFile, fileName);
      resp = await authFetch(endpoint, {
        method: 'POST',
        body: retryData,
        credentials: 'same-origin',
      });
    }

    if (shouldFallbackStatus(resp.status)) {
      return await uploadViaChunks(bytes, fileName, mimeType, kind);
    }

    const json = await parseJsonResponse<UploadedFileMeta & { error?: string }>(
      resp,
      `Failed to upload ${fileName}.`,
    );
    if (!resp.ok || !json) {
      if (resp.status === 401) {
        throw new Error('Your session expired. Please sign in again and re-attach your file.');
      }
      throw new Error(json?.error || `Failed to upload ${fileName}.`);
    }
    return {
      fileName: json.fileName,
      storedName: json.storedName,
      fileUrl: json.fileUrl,
      mimeType: json.mimeType,
      fileSize: json.fileSize,
    };
  } catch (err) {
    if (!isNetworkFetchError(err)) {
      throw err;
    }
    // Fallback to chunked JSON upload when multipart hits "Failed to fetch"
    try {
      return await uploadViaChunks(bytes, fileName, mimeType, kind);
    } catch (chunkErr) {
      if (isNetworkFetchError(chunkErr)) {
        throw new Error(
          `Could not upload ${fileName} right now due to a connection interruption. Please check your internet connection and try again.`,
        );
      }
      throw chunkErr;
    }
  }
}

const WALK_IN_ALLOWED_EXTS = new Set(['jpg', 'jpeg', 'png', 'webp', 'pdf']);
const WALK_IN_MAX_BYTES = 15 * 1024 * 1024;

async function walkInPostJson<T>(url: string, payload: unknown, fallbackError: string): Promise<T> {
  const resp = await fetch(url, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const json = await parseJsonResponse<T & { error?: string }>(resp, fallbackError);
  if (!resp.ok || !json) {
    throw new Error(json?.error || fallbackError);
  }
  return json;
}

async function uploadWalkInViaChunks(
  bytes: Uint8Array,
  fileName: string,
  mimeType: string,
): Promise<UploadedFileMeta> {
  const init = await walkInPostJson<{ uploadId: string }>(
    '/api/walk-in/chunk-init',
    { fileName, mimeType, totalSize: bytes.byteLength },
    `Failed to start upload for ${fileName}.`,
  );

  const totalChunks = Math.max(1, Math.ceil(bytes.byteLength / CHUNK_SIZE_BYTES));
  for (let idx = 0; idx < totalChunks; idx += 1) {
    const start = idx * CHUNK_SIZE_BYTES;
    const slice = bytes.subarray(start, Math.min(bytes.byteLength, start + CHUNK_SIZE_BYTES));
    const dataBase64 = bytesToBase64(slice);

    let lastErr: unknown = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        await walkInPostJson<{ ok: boolean }>(
          '/api/walk-in/chunk',
          { uploadId: init.uploadId, chunkIndex: idx, dataBase64 },
          `Failed while uploading ${fileName}.`,
        );
        lastErr = null;
        break;
      } catch (err) {
        lastErr = err;
        if (!isNetworkFetchError(err) || attempt === 1) throw err;
        await new Promise((r) => setTimeout(r, 400));
      }
    }
    if (lastErr) throw lastErr;
  }

  return walkInPostJson<UploadedFileMeta>(
    '/api/walk-in/chunk-complete',
    { uploadId: init.uploadId, totalChunks },
    `Failed to finish uploading ${fileName}.`,
  );
}

/**
 * Public Walk-In Quick Print upload (no sign-in required).
 * Snapshots file bytes immediately, tries multipart first, and automatically
 * falls back to 384 KB JSON chunks on network/proxy failures.
 */
export async function uploadWalkInFile(file: File): Promise<UploadedFileMeta> {
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  if (!WALK_IN_ALLOWED_EXTS.has(ext)) {
    throw new Error('Only JPG, PNG, WEBP images and PDF files are allowed for Walk-In.');
  }
  if (file.size <= 0) {
    throw new Error(`${file.name} appears to be empty.`);
  }
  if (file.size > WALK_IN_MAX_BYTES) {
    throw new Error(`${file.name} is too large. Maximum allowed size is 15MB.`);
  }

  const { bytes, stableFile, fileName, mimeType } = await snapshotFile(file);

  try {
    const formData = new FormData();
    formData.append('file', stableFile, fileName);
    const resp = await fetch('/api/walk-in/upload', {
      method: 'POST',
      credentials: 'same-origin',
      body: formData,
    });
    if (shouldFallbackStatus(resp.status)) {
      return await uploadWalkInViaChunks(bytes, fileName, mimeType);
    }
    const json = await parseJsonResponse<UploadedFileMeta & { error?: string }>(
      resp,
      `Failed to upload ${fileName}.`,
    );
    if (!resp.ok || !json) {
      throw new Error(json?.error || `Failed to upload ${fileName}.`);
    }
    return {
      fileName: json.fileName,
      storedName: json.storedName,
      fileUrl: json.fileUrl,
      mimeType: json.mimeType,
      fileSize: json.fileSize,
    };
  } catch (err) {
    if (!isNetworkFetchError(err)) throw err;
    try {
      return await uploadWalkInViaChunks(bytes, fileName, mimeType);
    } catch (chunkErr) {
      if (isNetworkFetchError(chunkErr)) {
        throw new Error(
          `Could not upload ${fileName} right now. Please check your internet connection and try again.`,
        );
      }
      throw chunkErr;
    }
  }
}
