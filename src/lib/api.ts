import { auth } from './firebase';

/**
 * In-memory password session bearer token.
 * Intentionally NEVER stored in localStorage or sessionStorage.
 */
let memorySessionToken: string | null = null;

export function setMemorySessionToken(token: string | null) {
  memorySessionToken = token;
}

export function getMemorySessionToken(): string | null {
  return memorySessionToken;
}

export async function resolveBearerToken(): Promise<string | null> {
  if (memorySessionToken) return memorySessionToken;
  const fbUser = auth.currentUser;
  if (fbUser) {
    try {
      return await fbUser.getIdToken();
    } catch {
      return null;
    }
  }
  return null;
}

export class ApiError extends Error {
  status: number;
  data: Record<string, unknown>;
  constructor(message: string, status: number, data: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

export async function apiFetch<T = unknown>(
  url: string,
  options: {
    method?: string;
    body?: unknown;
    tokenOverride?: string | null;
    signal?: AbortSignal;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  const token = options.tokenOverride !== undefined ? options.tokenOverride : await resolveBearerToken();
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  let payload: BodyInit | undefined;
  if (options.body !== undefined) {
    if (options.body instanceof FormData) {
      payload = options.body;
    } else {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(options.body);
    }
  }

  const res = await fetch(url, {
    method: options.method ?? 'GET',
    headers,
    body: payload,
    signal: options.signal,
  });

  const text = await res.text();
  let parsed: Record<string, unknown> = {};
  if (text) {
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      parsed = { error: text.slice(0, 200) };
    }
  }

  if (!res.ok) {
    const msg = typeof parsed.error === 'string' ? parsed.error : `Request failed (HTTP ${res.status})`;
    throw new ApiError(msg, res.status, parsed);
  }
  return parsed as T;
}

export async function apiUploadWithProgress<T = unknown>(
  url: string,
  formData: FormData,
  options: { method?: 'POST' | 'PUT'; onProgress?: (pct: number) => void } = {},
): Promise<T> {
  const token = await resolveBearerToken();
  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(options.method ?? 'POST', url, true);
    if (token) {
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    }
    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && options.onProgress) {
        options.onProgress(Math.round((evt.loaded / evt.total) * 100));
      }
    };
    xhr.onload = () => {
      let data: Record<string, unknown> = {};
      try {
        data = JSON.parse(xhr.responseText || '{}') as Record<string, unknown>;
      } catch {
        data = { error: 'Unexpected server response during upload.' };
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(data as T);
      } else {
        reject(new ApiError(typeof data.error === 'string' ? data.error : `Upload failed (HTTP ${xhr.status})`, xhr.status, data));
      }
    };
    xhr.onerror = () => reject(new ApiError('Network error during file upload.', 0));
    xhr.send(formData);
  });
}

export async function apiFetchBlob(url: string): Promise<{ blob: Blob; contentType: string; filename: string | null }> {
  const token = await resolveBearerToken();
  const headers: Record<string, string> = {};
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(url, { headers });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    let msg = `Download failed (HTTP ${res.status})`;
    try {
      const j = JSON.parse(text) as { error?: string };
      if (j.error) msg = j.error;
    } catch {
      if (text) msg = text.slice(0, 180);
    }
    throw new ApiError(msg, res.status);
  }
  const blob = await res.blob();
  const disp = res.headers.get('Content-Disposition') ?? '';
  const match = disp.match(/filename="?([^"]+)"?/i);
  return {
    blob,
    contentType: res.headers.get('Content-Type') ?? blob.type ?? 'application/octet-stream',
    filename: match?.[1] ?? null,
  };
}

export async function triggerAuthenticatedDownload(url: string, fallbackFilename: string): Promise<void> {
  const { blob, filename } = await apiFetchBlob(url);
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename || fallbackFilename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 15000);
}
