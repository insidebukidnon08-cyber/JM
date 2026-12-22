import { auth, authFetch, parseJsonResponse, resolveAuthTokenFast } from './firebase';
import type { UploadedFileMeta } from '../types';

export type CustomerUploadKind = 'design' | 'receipt';

const CHUNK_SIZE_BYTES = 384 * 1024; // 384 KB raw (~512 KB base64 JSON)
const AUTO_COMPRESS_THRESHOLD_BYTES = 3.5 * 1024 * 1024; // 3.5 MB
const MAX_IMAGE_DIMENSION_PX = 2200;

const MAX_SIZES: Record<CustomerUploadKind, number> = {
  design: 15 * 1024 * 1024,
  receipt: 10 * 1024 * 1024,
};

const DESIGN_EXTS = new Set([
  'jpg', 'jpeg', 'jfif', 'png', 'webp', 'gif', 'heic', 'heif', 'bmp', 'avif',
  'pdf', 'svg', 'ai', 'psd', 'doc', 'docx',
]);
const RECEIPT_EXTS = new Set(['jpg', 'jpeg', 'jfif', 'png', 'webp', 'heic', 'heif', 'pdf']);
const WALK_IN_EXTS = new Set([
  'jpg', 'jpeg', 'jfif', 'png', 'webp', 'gif', 'heic', 'heif', 'bmp', 'avif', 'pdf',
]);
const ADMIN_IMAGE_EXTS = new Set(['jpg', 'jpeg', 'jfif', 'png', 'webp']);

const ALLOWED_EXTS: Record<CustomerUploadKind, Set<string>> = {
  design: DESIGN_EXTS,
  receipt: RECEIPT_EXTS,
};

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/pjpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/heic': 'heic',
  'image/heif': 'heif',
  'image/bmp': 'bmp',
  'image/x-ms-bmp': 'bmp',
  'image/avif': 'avif',
  'image/svg+xml': 'svg',
  'application/pdf': 'pdf',
  'application/msword': 'doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
};

const COMPRESSIBLE_MIME_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);

function normalizeFileNameAndExt(
  file: File,
  allowedSet: Set<string>,
): { fileName: string; ext: string; mimeType: string } {
  const rawName = (file.name || '').trim();
  const mime = (file.type || '').toLowerCase().split(';')[0].trim();

  let ext = '';
  const dotIdx = rawName.lastIndexOf('.');
  if (dotIdx > 0 && dotIdx < rawName.length - 1) {
    ext = rawName.slice(dotIdx + 1).toLowerCase();
  }
  if (ext === 'jfif') ext = 'jpg';

  if ((!ext || !allowedSet.has(ext)) && mime && MIME_TO_EXT[mime]) {
    ext = MIME_TO_EXT[mime];
  }

  const baseWithoutExt = dotIdx > 0 ? rawName.slice(0, dotIdx) : rawName;
  const cleanBase = (baseWithoutExt || 'upload').replace(/[^a-zA-Z0-9._ -]/g, '_').slice(0, 140) || 'upload';
  const fileName = ext ? `${cleanBase}.${ext}` : cleanBase;

  const fallbackMime =
    ext === 'pdf'
      ? 'application/pdf'
      : ext === 'png'
        ? 'image/png'
        : ext === 'webp'
          ? 'image/webp'
          : ext === 'gif'
            ? 'image/gif'
            : ext === 'heic'
              ? 'image/heic'
              : ext === 'heif'
                ? 'image/heif'
                : ext === 'bmp'
                  ? 'image/bmp'
                  : ext === 'avif'
                    ? 'image/avif'
                    : ext === 'jpg' || ext === 'jpeg'
                      ? 'image/jpeg'
                      : 'application/octet-stream';

  return {
    fileName,
    ext,
    mimeType: mime && /^[a-zA-Z0-9.+/-]+$/.test(mime) ? mime : fallbackMime,
  };
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

function isRetryableUploadError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  return (
    err.name === 'TypeError' ||
    msg.includes('failed to fetch') ||
    msg.includes('load failed') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('unexpected response')
  );
}

class ChunkSessionExpiredError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ChunkSessionExpiredError';
  }
}

function shouldFallbackStatus(status: number): boolean {
  return (
    status === 404 ||
    status === 405 ||
    status === 408 ||
    status === 413 ||
    status === 429 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504
  );
}

async function compressImageIfNeeded(
  file: File,
  fileName: string,
  mimeType: string,
  maxBytes: number,
  alwaysCompressIfOver = AUTO_COMPRESS_THRESHOLD_BYTES,
): Promise<{ file: File; fileName: string; mimeType: string }> {
  if (typeof document === 'undefined' || !COMPRESSIBLE_MIME_TYPES.has(mimeType)) {
    return { file, fileName, mimeType };
  }
  if (file.size <= alwaysCompressIfOver && file.size <= maxBytes) {
    return { file, fileName, mimeType };
  }

  let objectUrl = '';
  try {
    objectUrl = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      const timer = setTimeout(() => reject(new Error('Image decode timeout')), 8000);
      el.onload = () => {
        clearTimeout(timer);
        resolve(el);
      };
      el.onerror = () => {
        clearTimeout(timer);
        reject(new Error('Image decode failed'));
      };
      el.src = objectUrl;
    });

    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;
    if (!natW || !natH) {
      return { file, fileName, mimeType };
    }

    const scale = Math.min(1, MAX_IMAGE_DIMENSION_PX / Math.max(natW, natH));
    const targetW = Math.max(1, Math.round(natW * scale));
    const targetH = Math.max(1, Math.round(natH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { file, fileName, mimeType };
    }

    // White background so transparent PNGs convert cleanly to JPEG when shrunk
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const qualities = file.size > maxBytes ? [0.82, 0.7, 0.56] : [0.86];
    for (const q of qualities) {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', q),
      );
      if (blob && blob.size > 0 && blob.size < file.size && blob.size <= maxBytes) {
        const dotIdx = fileName.lastIndexOf('.');
        const base = dotIdx > 0 ? fileName.slice(0, dotIdx) : fileName;
        const nextName = `${base}.jpg`;
        const compressedFile = new File([blob], nextName, { type: 'image/jpeg' });
        return { file: compressedFile, fileName: nextName, mimeType: 'image/jpeg' };
      }
    }
  } catch {
    // Fall back to original file bytes if canvas compression is unavailable
  } finally {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }

  return { file, fileName, mimeType };
}

async function authedPostJson<T>(
  url: string,
  payload: unknown,
  fallbackError: string,
): Promise<T> {
  let token = await resolveAuthTokenFast(false);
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
    token = await resolveAuthTokenFast(true);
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
    if (resp.status === 404 && (url.endsWith('/chunk') || url.endsWith('/chunk-complete'))) {
      throw new ChunkSessionExpiredError(json?.error || 'Upload session expired.');
    }
    throw new Error(json?.error || fallbackError);
  }
  return json;
}

type ChunkUploadKind = CustomerUploadKind | 'product' | 'client';

async function uploadViaChunksAttempt(
  bytes: Uint8Array,
  fileName: string,
  mimeType: string,
  kind: ChunkUploadKind,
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
        if (err instanceof ChunkSessionExpiredError || !isRetryableUploadError(err) || attempt === 1) {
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

async function uploadViaChunks(
  bytes: Uint8Array,
  fileName: string,
  mimeType: string,
  kind: ChunkUploadKind,
): Promise<UploadedFileMeta> {
  try {
    return await uploadViaChunksAttempt(bytes, fileName, mimeType, kind);
  } catch (err) {
    if (err instanceof ChunkSessionExpiredError) {
      return await uploadViaChunksAttempt(bytes, fileName, mimeType, kind);
    }
    throw err;
  }
}

/**
 * Snapshot a File into memory right away so clearing <input type="file">
 * cannot invalidate the underlying blob on mobile/Chromium browsers.
 */
export async function snapshotFile(
  file: File,
  overrideName?: string,
  overrideMime?: string,
): Promise<{
  bytes: Uint8Array;
  stableFile: File;
  fileName: string;
  mimeType: string;
}> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const fileName = overrideName || file.name || 'upload.bin';
  const mimeType = overrideMime || file.type || 'application/octet-stream';
  const stableFile = new File([bytes], fileName, { type: mimeType });
  return { bytes, stableFile, fileName, mimeType };
}

/**
 * Uploads a customer design file or payment receipt reliably.
 * - Normalizes mobile extensions (.jfif -> .jpg, MIME inference for extensionless phone photos).
 * - Automatically compresses oversized raster images so high-res phone photos upload smoothly.
 * - Tries multipart upload first, then automatically falls back to 384 KB JSON chunks.
 */
export async function uploadCustomerFile(
  file: File,
  kind: CustomerUploadKind,
): Promise<UploadedFileMeta> {
  const normalized = normalizeFileNameAndExt(file, ALLOWED_EXTS[kind]);
  if (!normalized.ext || !ALLOWED_EXTS[kind].has(normalized.ext)) {
    throw new Error(
      kind === 'receipt'
        ? 'Only JPG, PNG, WEBP, HEIC, and PDF payment receipts are allowed.'
        : `Unsupported file type: ${file.name || 'selected file'}. Allowed: JPG, PNG, WEBP, GIF, HEIC, PDF, SVG, AI, PSD, DOC, DOCX.`,
    );
  }

  if (file.size <= 0) {
    throw new Error(`${file.name || 'File'} appears to be empty. Please choose a valid file.`);
  }

  const maxBytes = MAX_SIZES[kind];
  const prepared = await compressImageIfNeeded(
    file,
    normalized.fileName,
    normalized.mimeType,
    maxBytes,
  );
  if (prepared.file.size > maxBytes) {
    const mb = Math.round(maxBytes / (1024 * 1024));
    throw new Error(`${prepared.fileName} is too large. Maximum allowed size is ${mb}MB.`);
  }

  const { bytes, stableFile, fileName, mimeType } = await snapshotFile(
    prepared.file,
    prepared.fileName,
    prepared.mimeType,
  );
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
      await resolveAuthTokenFast(true);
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
    if (!isRetryableUploadError(err)) {
      throw err;
    }
    try {
      return await uploadViaChunks(bytes, fileName, mimeType, kind);
    } catch (chunkErr) {
      if (isRetryableUploadError(chunkErr)) {
        throw new Error(
          `Could not upload ${fileName} right now due to a connection interruption. Please check your internet connection and try again.`,
        );
      }
      throw chunkErr;
    }
  }
}

async function walkInPostJson<T>(url: string, payload: unknown, fallbackError: string): Promise<T> {
  const resp = await fetch(url, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const json = await parseJsonResponse<T & { error?: string }>(resp, fallbackError);
  if (!resp.ok || !json) {
    if (resp.status === 404 && (url.endsWith('/chunk') || url.endsWith('/chunk-complete'))) {
      throw new ChunkSessionExpiredError(json?.error || 'Upload session expired.');
    }
    throw new Error(json?.error || fallbackError);
  }
  return json;
}

async function uploadWalkInViaChunksAttempt(
  bytes: Uint8Array,
  fileName: string,
  mimeType: string,
): Promise<UploadedFileMeta> {
  const init = await walkInPostJson<{ uploadId: string; uploadToken: string }>(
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
          {
            uploadId: init.uploadId,
            uploadToken: init.uploadToken,
            chunkIndex: idx,
            dataBase64,
          },
          `Failed while uploading ${fileName}.`,
        );
        lastErr = null;
        break;
      } catch (err) {
        lastErr = err;
        if (err instanceof ChunkSessionExpiredError || !isRetryableUploadError(err) || attempt === 1) throw err;
        await new Promise((r) => setTimeout(r, 400));
      }
    }
    if (lastErr) throw lastErr;
  }

  return walkInPostJson<UploadedFileMeta>(
    '/api/walk-in/chunk-complete',
    {
      uploadId: init.uploadId,
      uploadToken: init.uploadToken,
      totalChunks,
    },
    `Failed to finish uploading ${fileName}.`,
  );
}

async function uploadWalkInViaChunks(
  bytes: Uint8Array,
  fileName: string,
  mimeType: string,
): Promise<UploadedFileMeta> {
  try {
    return await uploadWalkInViaChunksAttempt(bytes, fileName, mimeType);
  } catch (err) {
    if (err instanceof ChunkSessionExpiredError) {
      return await uploadWalkInViaChunksAttempt(bytes, fileName, mimeType);
    }
    throw err;
  }
}

const WALK_IN_MAX_BYTES = 15 * 1024 * 1024;

/**
 * Public Walk-In Quick Print upload (no sign-in required).
 * Normalizes mobile image names/types, auto-compresses huge photos, snapshots bytes
 * before clearing <input>, and falls back to 384 KB JSON chunks on network/proxy errors.
 */
export async function uploadWalkInFile(file: File): Promise<UploadedFileMeta> {
  const normalized = normalizeFileNameAndExt(file, WALK_IN_EXTS);
  if (!normalized.ext || !WALK_IN_EXTS.has(normalized.ext)) {
    throw new Error('Only images (JPG, PNG, WEBP, GIF, HEIC) and PDF files are allowed for Walk-In.');
  }
  if (file.size <= 0) {
    throw new Error(`${file.name || 'File'} appears to be empty.`);
  }

  const prepared = await compressImageIfNeeded(
    file,
    normalized.fileName,
    normalized.mimeType,
    WALK_IN_MAX_BYTES,
  );
  if (prepared.file.size > WALK_IN_MAX_BYTES) {
    throw new Error(`${prepared.fileName} is too large. Maximum allowed size is 15MB.`);
  }

  const { bytes, stableFile, fileName, mimeType } = await snapshotFile(
    prepared.file,
    prepared.fileName,
    prepared.mimeType,
  );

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
    if (!isRetryableUploadError(err)) throw err;
    try {
      return await uploadWalkInViaChunks(bytes, fileName, mimeType);
    } catch (chunkErr) {
      if (isRetryableUploadError(chunkErr)) {
        throw new Error(
          `Could not upload ${fileName} right now. Please check your internet connection and try again.`,
        );
      }
      throw chunkErr;
    }
  }
}

/**
 * Admin image uploader (product image, store logo, featured client photo).
 * Normalizes JPG/PNG/WEBP, compresses >5MB images automatically, and snapshots file bytes.
 */
export async function uploadAdminImageFile(
  file: File,
  endpoint: '/api/uploads/product-image' | '/api/uploads/featured-client-image',
): Promise<UploadedFileMeta> {
  const maxBytes = 5 * 1024 * 1024;
  const normalized = normalizeFileNameAndExt(file, ADMIN_IMAGE_EXTS);
  if (!normalized.ext || !ADMIN_IMAGE_EXTS.has(normalized.ext)) {
    throw new Error('Only JPG, PNG, and WEBP image files are allowed.');
  }
  if (file.size <= 0) {
    throw new Error('Selected image file appears to be empty.');
  }

  const prepared = await compressImageIfNeeded(
    file,
    normalized.fileName,
    normalized.mimeType,
    maxBytes,
    2.5 * 1024 * 1024,
  );
  if (prepared.file.size > maxBytes) {
    throw new Error('Image must be 5MB or smaller.');
  }

  const { bytes, stableFile, fileName, mimeType } = await snapshotFile(
    prepared.file,
    prepared.fileName,
    prepared.mimeType,
  );
  const chunkKind: ChunkUploadKind =
    endpoint === '/api/uploads/featured-client-image' ? 'client' : 'product';

  try {
    const formData = new FormData();
    formData.append('file', stableFile, fileName);

    let resp = await authFetch(endpoint, {
      method: 'POST',
      body: formData,
      credentials: 'same-origin',
    });
    if (resp.status === 401 && auth.currentUser) {
      await resolveAuthTokenFast(true);
      const retryData = new FormData();
      retryData.append('file', stableFile, fileName);
      resp = await authFetch(endpoint, {
        method: 'POST',
        body: retryData,
        credentials: 'same-origin',
      });
    }

    if (shouldFallbackStatus(resp.status)) {
      return await uploadViaChunks(bytes, fileName, mimeType, chunkKind);
    }

    const json = await parseJsonResponse<UploadedFileMeta & { error?: string }>(
      resp,
      'Image upload failed. Please try again.',
    );
    if (!resp.ok || !json?.fileUrl) {
      throw new Error(json?.error || 'Image upload failed. Please try again.');
    }
    return {
      fileName: json.fileName,
      storedName: json.storedName,
      fileUrl: json.fileUrl,
      mimeType: json.mimeType,
      fileSize: json.fileSize,
    };
  } catch (err) {
    if (!isRetryableUploadError(err)) throw err;
    try {
      return await uploadViaChunks(bytes, fileName, mimeType, chunkKind);
    } catch (chunkErr) {
      if (isRetryableUploadError(chunkErr)) {
        throw new Error('Could not upload image right now. Please check your connection and try again.');
      }
      throw chunkErr;
    }
  }
}
