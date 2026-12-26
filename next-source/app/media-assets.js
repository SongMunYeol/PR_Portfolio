// Uploaded files live as Blobs in IndexedDB. Content only holds short references:
//   portfolio-asset:<sha256>.<ext>
// Version history uses the same Blob records, so a file is stored once.
import mediaMap from './media-map.json';

const PREFIX = 'portfolio-asset:';
const REF = /^portfolio-asset:([a-f0-9]{64})\.(png|jpg|webp|gif|pdf|xlsx)$/;
const MAX_EDGE = 1600;
const QUALITY = 0.88;
const extensions = {
  'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'application/pdf': 'pdf',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
};
const mimeTypes = Object.fromEntries(Object.entries(extensions).map(([mime, ext]) => [ext, mime]));

// Original-file hash prefix -> URL of its compressed copy.
const compressedByHash = new Map(Object.entries(mediaMap).flatMap(([from, to]) => {
  const match = from.match(/\/assets\/media\/([a-f0-9]{24})\./);
  return match ? [[match[1], to]] : [];
}));
const objectUrls = new Map();

export const assetKey = id => 'portfolio-version-asset:' + id;
export const assetId = value => typeof value === 'string' ? value.match(REF)?.[1] : undefined;
export const compressedAsset = hash => compressedByHash.get(hash.slice(0, 24));
export const extensionFor = blob => extensions[blob.type];
export const compressedUrl = value => Object.hasOwn(mediaMap, value) ? mediaMap[value] : value;

export function openDraftDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('munyeol-portfolio-public-v1', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('drafts');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function sha256(bytes) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), b => b.toString(16).padStart(2, '0')).join('');
}

export function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(Error('첨부 파일을 읽지 못했습니다.'));
    reader.readAsDataURL(blob);
  });
}

export function dataUrlToBlob(value) {
  const match = value.match(/^data:([^;,]+);base64,([\s\S]+)$/);
  if (!match) throw Error('지원하지 않는 첨부 형식입니다.');
  return new Blob([Uint8Array.from(atob(match[2]), c => c.charCodeAt(0))], {type: match[1]});
}

async function readBlobs(ids) {
  const found = new Map();
  if (!ids.length) return found;
  const db = await openDraftDatabase();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction('drafts'), store = tx.objectStore('drafts');
      for (const id of ids) {
        const request = store.get(assetKey(id));
        request.onsuccess = () => { if (request.result instanceof Blob) found.set(id, request.result); };
      }
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  } finally { db.close(); }
  return found;
}

async function writeBlobs(blobs) {
  if (!blobs.size) return;
  const db = await openDraftDatabase();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction('drafts', 'readwrite'), store = tx.objectStore('drafts');
      for (const [id, blob] of blobs) store.put(blob, assetKey(id));
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || Error('첨부 파일 저장이 중단됐습니다.'));
    });
  } finally { db.close(); }
}

function register(id, blob) {
  if (!objectUrls.has(id)) objectUrls.set(id, URL.createObjectURL(blob));
}

export function assetReference(id, blob) {
  const ext = extensions[blob.type];
  if (!ext) throw Error('지원하지 않는 첨부 형식입니다.');
  register(id, blob);
  return PREFIX + id + '.' + ext;
}

// Synchronous lookup for rendering. References must be registered or hydrated first.
export const assetUrl = value => objectUrls.get(assetId(value)) || '';

export async function readAsset(value) {
  const id = assetId(value), blob = (await readBlobs([id])).get(id);
  if (!blob) throw Error('첨부 파일이 브라우저 저장소에 없습니다.');
  return blob;
}

export async function storeAsset(blob) {
  const id = await sha256(await blob.arrayBuffer());
  await writeBlobs(new Map([[id, blob]]));
  return assetReference(id, blob);
}

function mapStrings(value, change) {
  if (Array.isArray(value)) return value.map(item => mapStrings(item, change));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, mapStrings(item, change)]));
  }
  return typeof value === 'string' ? change(value) : value;
}

// Moves embedded files out of the content and prepares every reference for rendering.
// Resolves only after the Blobs are committed, so callers can safely replace a saved draft.
export async function localizeContent(content) {
  const embedded = new Set(), replacements = new Map(), blobs = new Map(), ids = new Set();
  mapStrings(content, value => { if (value.startsWith('data:')) embedded.add(value); return value; });
  for (const value of embedded) {
    let blob;
    try { blob = dataUrlToBlob(value); } catch { continue; }
    if (!extensions[blob.type]) continue;
    const id = await sha256(await blob.arrayBuffer());
    const published = compressedByHash.get(id.slice(0, 24));
    if (published) replacements.set(value, published);
    else { blobs.set(id, blob); replacements.set(value, PREFIX + id + '.' + extensions[blob.type]); }
  }
  await writeBlobs(blobs);
  for (const [id, blob] of blobs) register(id, blob);
  let changed = false;
  const next = mapStrings(content, value => {
    const replaced = replacements.get(value) ?? compressedUrl(value);
    if (replaced !== value) changed = true;
    const id = assetId(replaced);
    if (id && !objectUrls.has(id)) ids.add(id);
    return replaced;
  });
  for (const [id, blob] of await readBlobs([...ids])) register(id, blob);
  return {content: next, changed};
}

function includesChunk(bytes, name) {
  const code = [...name].map(c => c.charCodeAt(0)), limit = Math.min(bytes.length - 4, 65536);
  for (let i = 0; i < limit; i++) if (code.every((c, n) => bytes[i + n] === c)) return true;
  return false;
}

// Shrinks still images to 1600px WebP. Animated, undecodable or already small files are kept as they are.
export async function shrinkImage(blob) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(blob.type)) return blob;
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (blob.type === 'image/png' && includesChunk(bytes, 'acTL')) return blob;
  if (blob.type === 'image/webp' && includesChunk(bytes, 'ANIM')) return blob;
  let bitmap;
  try { bitmap = await createImageBitmap(blob, {imageOrientation: 'from-image'}); } catch { return blob; }
  try {
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const result = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', QUALITY));
    return result?.type === 'image/webp' && result.size < blob.size ? result : blob;
  } finally { bitmap.close(); }
}

export const mimeForExtension = extension => mimeTypes[extension === 'jpeg' ? 'jpg' : extension];
