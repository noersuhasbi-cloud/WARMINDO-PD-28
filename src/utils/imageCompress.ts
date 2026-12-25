const ALLOWED_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const MAX_RAW_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_DIMENSION = 400;
const TARGET_BINARY_BYTES = 80 * 1024; // ~80 KB target

export function sanitizeClientImageUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^data:image\/(webp|jpeg|jpg|png);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed.length <= 450_000 ? trimmed : null;
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed.length <= 2048 ? trimmed : null;
  }
  return null;
}

function estimateBase64Bytes(dataUrl: string): number {
  const comma = dataUrl.indexOf(',');
  if (comma === -1) return dataUrl.length;
  const base64 = dataUrl.slice(comma + 1);
  return Math.floor((base64.length * 3) / 4);
}

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('File gambar tidak dapat dibaca atau rusak.'));
    };
    img.src = objectUrl;
  });
}

export interface CompressedImageResult {
  dataUrl: string;
  sizeBytes: number;
  width: number;
  height: number;
  mimeType: string;
}

export async function compressMenuImage(file: File): Promise<CompressedImageResult> {
  if (!file.type || !ALLOWED_MIME_TYPES.includes(file.type.toLowerCase())) {
    throw new Error('Format file harus berupa gambar PNG, JPG, atau WebP.');
  }
  if (file.size > MAX_RAW_IMAGE_BYTES) {
    throw new Error('Ukuran file gambar maksimal 5 MB.');
  }

  const img = await loadImageElement(file);
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  if (!srcW || !srcH) {
    throw new Error('Dimensi gambar tidak valid.');
  }

  // Center-crop to a clean square capped at 400x400px (or keep smaller square if image is small)
  const cropSide = Math.min(srcW, srcH);
  const sx = Math.round((srcW - cropSide) / 2);
  const sy = Math.round((srcH - cropSide) / 2);
  const outSize = Math.min(MAX_DIMENSION, Math.max(1, cropSide));

  const canvas = document.createElement('canvas');
  canvas.width = outSize;
  canvas.height = outSize;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser tidak mendukung pemrosesan gambar Canvas.');
  }

  // Fill soft warm cream background for transparent PNGs so JPEG fallback looks clean
  ctx.fillStyle = '#FFFBF2';
  ctx.fillRect(0, 0, outSize, outSize);
  ctx.drawImage(img, sx, sy, cropSide, cropSide, 0, 0, outSize, outSize);

  const tryEncode = (mime: string, quality: number) => canvas.toDataURL(mime, quality);

  // Prefer WebP (~0.75), fallback to JPEG if browser encodes PNG instead of WebP
  const testWebp = tryEncode('image/webp', 0.75);
  const supportsWebp = testWebp.startsWith('data:image/webp');
  const preferredMime = supportsWebp ? 'image/webp' : 'image/jpeg';

  let bestUrl = tryEncode(preferredMime, 0.75);
  let bestBytes = estimateBase64Bytes(bestUrl);

  const qualitySteps = [0.65, 0.55, 0.45, 0.35];
  for (const q of qualitySteps) {
    if (bestBytes <= TARGET_BINARY_BYTES) break;
    const candidate = tryEncode(preferredMime, q);
    const bytes = estimateBase64Bytes(candidate);
    bestUrl = candidate;
    bestBytes = bytes;
  }

  // If still above target bytes, scale down slightly to 320x320
  if (bestBytes > TARGET_BINARY_BYTES && outSize > 320) {
    const small = document.createElement('canvas');
    small.width = 320;
    small.height = 320;
    const sCtx = small.getContext('2d');
    if (sCtx) {
      sCtx.fillStyle = '#FFFBF2';
      sCtx.fillRect(0, 0, 320, 320);
      sCtx.drawImage(canvas, 0, 0, 320, 320);
      const smallerUrl = small.toDataURL(preferredMime, 0.65);
      const smallerBytes = estimateBase64Bytes(smallerUrl);
      if (smallerBytes < bestBytes) {
        bestUrl = smallerUrl;
        bestBytes = smallerBytes;
        return {
          dataUrl: bestUrl,
          sizeBytes: bestBytes,
          width: 320,
          height: 320,
          mimeType: preferredMime,
        };
      }
    }
  }

  return {
    dataUrl: bestUrl,
    sizeBytes: bestBytes,
    width: outSize,
    height: outSize,
    mimeType: preferredMime,
  };
}
