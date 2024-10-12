// Cache model weight blobs in the Origin Private File System so the first
// visit downloads the (large) ONNX bundle once and subsequent visits open
// instantly. OPFS is available in all Chromium-family browsers and Safari
// 17+, which lines up with our WebGPU target matrix.
//
// The cache key is a full URL. The value is the response bytes. We store
// nothing else: no metadata files, no reference counts, no eviction policy
// yet. If usage grows, add an LRU pass driven by StorageManager.estimate().

export interface CachedFetchOptions {
  // when true, always re-fetch and rewrite the cache entry.
  force?: boolean;
  onProgress?: (loaded: number, total: number | undefined) => void;
}

export async function cachedFetch(url: string, opts: CachedFetchOptions = {}): Promise<Blob> {
  if (!opts.force) {
    const hit = await readOpfs(url);
    if (hit) return hit;
  }
  const resp = await fetch(url);
  if (!resp.ok) throw new Error(`fetch failed: ${resp.status} ${resp.statusText}`);
  const blob = await streamToBlob(resp, opts.onProgress);
  try {
    await writeOpfs(url, blob);
  } catch {
    // OPFS write failing is not fatal, the app can still run with the blob
    // in memory. Common failure: quota exceeded.
  }
  return blob;
}

function keyFor(url: string): string {
  // OPFS forbids '/' in file names; replace common separators.
  return url.replace(/[/:?#=&]/g, '_');
}

async function opfsRoot(): Promise<FileSystemDirectoryHandle | null> {
  const st = (navigator as Navigator & { storage?: StorageManager }).storage;
  if (!st || typeof st.getDirectory !== 'function') return null;
  return st.getDirectory();
}

async function readOpfs(url: string): Promise<Blob | null> {
  const root = await opfsRoot();
  if (!root) return null;
  try {
    const handle = await root.getFileHandle(keyFor(url));
    const file = await handle.getFile();
    if (file.size === 0) return null;
    return file;
  } catch {
    return null;
  }
}

async function writeOpfs(url: string, blob: Blob): Promise<void> {
  const root = await opfsRoot();
  if (!root) return;
  const handle = await root.getFileHandle(keyFor(url), { create: true });
  const w = await handle.createWritable();
  await w.write(blob);
  await w.close();
}

async function streamToBlob(
  resp: Response,
  onProgress?: (loaded: number, total: number | undefined) => void,
): Promise<Blob> {
  const totalStr = resp.headers.get('content-length');
  const total = totalStr ? Number(totalStr) : undefined;
  if (!resp.body || !onProgress) {
    return resp.blob();
  }
  const reader = resp.body.getReader();
  const parts: BlobPart[] = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    loaded += value.byteLength;
    onProgress(loaded, total);
  }
  return new Blob(parts);
}

export async function clearOpfsCache(): Promise<void> {
  const root = await opfsRoot();
  if (!root) return;
  const dir = root as FileSystemDirectoryHandle & {
    entries?: () => AsyncIterable<[string, FileSystemHandle]>;
  };
  if (!dir.entries) return;
  for await (const [name] of dir.entries()) {
    try {
      await root.removeEntry(name);
    } catch {
      // ignore
    }
  }
}
