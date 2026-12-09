const CACHE_NAME = "warehouse-photo-thumbs-v1";
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_ENTRIES = 120;
const MAX_THUMB_BYTES = 256 * 1024;

function cacheRequest(userId, driveId, itemId) {
  const key = [userId, driveId, itemId].map((part) => encodeURIComponent(String(part)));
  return new Request(`${location.origin}/__warehouse_photo_thumbs__/${key.join("/")}`);
}

export async function cachedThumbnail(userId, driveId, itemId) {
  if (!userId || !globalThis.caches) return null;
  try {
    const cache = await caches.open(CACHE_NAME);
    const request = cacheRequest(userId, driveId, itemId);
    const response = await cache.match(request);
    if (!response) return null;
    const cachedAt = Number(response.headers.get("X-Warehouse-Cached-At"));
    if (!cachedAt || Date.now() - cachedAt > MAX_AGE_MS) {
      await cache.delete(request);
      return null;
    }
    return response.blob();
  } catch { return null; }
}

export async function saveThumbnail(userId, driveId, itemId, blob) {
  if (!userId || !globalThis.caches || !(blob instanceof Blob) || blob.size > MAX_THUMB_BYTES) return;
  try {
    const cache = await caches.open(CACHE_NAME);
    const request = cacheRequest(userId, driveId, itemId);
    await cache.put(request, new Response(blob, { headers: {
      "Content-Type": blob.type || "image/jpeg", "X-Warehouse-Cached-At": String(Date.now()),
    } }));
    const keys = await cache.keys();
    for (const old of keys.slice(0, Math.max(0, keys.length - MAX_ENTRIES))) await cache.delete(old);
  } catch { /* Browser storage may be disabled or full; thumbnails still work in memory. */ }
}

export async function clearThumbnailCache() {
  if (!globalThis.caches) return;
  try { await caches.delete(CACHE_NAME); } catch {}
}
