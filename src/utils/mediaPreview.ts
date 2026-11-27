import { SCHEMA_LIMITS, categorizeFile } from './cloudLogic';

const IMAGE_DATA_URL_MAX = SCHEMA_LIMITS.PREVIEW_URL_MAX;

function readCanvasAsBoundedDataUrl(
  canvas: HTMLCanvasElement,
  mimeType = 'image/jpeg'
): string {
  const qualities = [0.84, 0.72, 0.58, 0.45];
  for (const q of qualities) {
    const dataUrl = canvas.toDataURL(mimeType, q);
    if (dataUrl.length <= IMAGE_DATA_URL_MAX) {
      return dataUrl;
    }
  }
  // Final downscale pass if still large
  const halfCanvas = document.createElement('canvas');
  halfCanvas.width = Math.max(1, Math.round(canvas.width * 0.65));
  halfCanvas.height = Math.max(1, Math.round(canvas.height * 0.65));
  const hctx = halfCanvas.getContext('2d');
  if (hctx) {
    hctx.drawImage(canvas, 0, 0, halfCanvas.width, halfCanvas.height);
    const smaller = halfCanvas.toDataURL('image/jpeg', 0.62);
    if (smaller.length <= IMAGE_DATA_URL_MAX) {
      return smaller;
    }
  }
  return '';
}

async function generateImagePreview(file: File): Promise<string> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return '';
  }

  // Avoid decoding massive >50 MB raw/image files into browser canvas memory just for a thumbnail
  if (file.size > 50 * 1024 * 1024) {
    return '';
  }

  // If SVG is tiny and raw, preserve vector fidelity or skip safely
  if (file.type === 'image/svg+xml' && file.size <= 100_000) {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => {
        const res = typeof reader.result === 'string' ? reader.result : '';
        resolve(res.length <= IMAGE_DATA_URL_MAX ? res : '');
      };
      reader.onerror = () => resolve('');
      reader.readAsDataURL(file);
    });
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      const timer = window.setTimeout(() => reject(new Error('Image preview timeout')), 4000);
      el.onload = () => {
        window.clearTimeout(timer);
        resolve(el);
      };
      el.onerror = () => {
        window.clearTimeout(timer);
        reject(new Error('Image decode error'));
      };
      el.src = objectUrl;
    });

    const naturalW = img.naturalWidth || img.width;
    const naturalH = img.naturalHeight || img.height;
    if (!naturalW || !naturalH) return '';

    const maxEdge = 960;
    const scale = Math.min(1, maxEdge / Math.max(naturalW, naturalH));
    const targetW = Math.max(1, Math.round(naturalW * scale));
    const targetH = Math.max(1, Math.round(naturalH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';

    // Preserve alpha transparency via WebP for PNG/WebP images
    if (file.type === 'image/png' || file.type === 'image/webp') {
      ctx.drawImage(img, 0, 0, targetW, targetH);
      const encodedWebp = readCanvasAsBoundedDataUrl(canvas, 'image/webp');
      if (encodedWebp && encodedWebp.startsWith('data:image/webp')) {
        return encodedWebp;
      }
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);
    return readCanvasAsBoundedDataUrl(canvas, 'image/jpeg');
  } catch {
    return '';
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function generateVideoPoster(file: File): Promise<string> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return '';
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'metadata';
    video.src = objectUrl;

    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error('Video poster timeout')), 3000);
      const cleanup = () => {
        window.clearTimeout(timer);
        video.onloadeddata = null;
        video.onseeked = null;
        video.onerror = null;
      };
      video.onloadeddata = () => {
        if (video.duration && Number.isFinite(video.duration) && video.duration > 0.4) {
          try {
            video.currentTime = Math.min(0.5, video.duration * 0.1);
            return;
          } catch {
            // Fall through to frame capture at current position
          }
        }
        cleanup();
        resolve();
      };
      video.onseeked = () => {
        cleanup();
        resolve();
      };
      video.onerror = () => {
        cleanup();
        reject(new Error('Video decode error'));
      };
    });

    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!vw || !vh) return '';

    const maxEdge = 640;
    const scale = Math.min(1, maxEdge / Math.max(vw, vh));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(vw * scale));
    canvas.height = Math.max(1, Math.round(vh * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    return readCanvasAsBoundedDataUrl(canvas, 'image/jpeg');
  } catch {
    return '';
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function generateMediaPreviewDataUrl(file: File): Promise<string> {
  const category = categorizeFile(file.type, file.name);
  if (category === 'image') {
    return generateImagePreview(file);
  }
  if (category === 'video') {
    return generateVideoPoster(file);
  }
  return '';
}
