import type React from 'react';
import type { SnapItem } from './sampleSnaps';

function loadHtmlImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode screenshot image'));
    img.src = url;
  });
}

export async function convertSnapToPngBlob(snap: SnapItem): Promise<Blob> {
  // Fast path if already a PNG File
  if (snap.file && snap.file.type === 'image/png') {
    return snap.file;
  }

  let source: HTMLImageElement | ImageBitmap;
  let width = snap.width || 1280;
  let height = snap.height || 800;

  if (snap.file && typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(snap.file);
      source = bitmap;
      width = bitmap.width || width;
      height = bitmap.height || height;
    } catch {
      const img = await loadHtmlImage(snap.url);
      source = img;
      width = img.naturalWidth || width;
      height = img.naturalHeight || height;
    }
  } else {
    const img = await loadHtmlImage(snap.url);
    source = img;
    width = img.naturalWidth || width;
    height = img.naturalHeight || height;
  }

  try {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable');
    }
    ctx.drawImage(source, 0, 0, width, height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/png')
    );
    if (!blob) {
      throw new Error('Failed to encode PNG blob');
    }
    return blob;
  } finally {
    if ('close' in source && typeof source.close === 'function') {
      source.close();
    }
  }
}

export async function copySnapToClipboard(
  snap: SnapItem,
  targetWindow: Window = window
): Promise<boolean> {
  const winNavigator = targetWindow.navigator;
  const ClipboardItemCtor =
    (targetWindow as unknown as { ClipboardItem?: typeof ClipboardItem }).ClipboardItem ??
    window.ClipboardItem;

  if (!winNavigator?.clipboard?.write || typeof ClipboardItemCtor !== 'function') {
    return false;
  }

  try {
    const blob = await convertSnapToPngBlob(snap);
    await winNavigator.clipboard.write([new ClipboardItemCtor({ 'image/png': blob })]);
    return true;
  } catch {
    // Retry using async ClipboardItem promise constructor
    try {
      const pngPromise = convertSnapToPngBlob(snap);
      await winNavigator.clipboard.write([
        new ClipboardItemCtor({ 'image/png': pngPromise as unknown as Blob }),
      ]);
      return true;
    } catch {
      return false;
    }
  }
}

export function applySnapDragData(e: React.DragEvent<HTMLElement>, snap: SnapItem): void {
  e.dataTransfer.effectAllowed = 'copy';

  if (snap.file) {
    try {
      e.dataTransfer.items.add(snap.file);
    } catch {
      // Fallback below still applies
    }
  }

  const mime = snap.file?.type || 'image/png';
  try {
    e.dataTransfer.setData('DownloadURL', `${mime}:${snap.name}:${snap.url}`);
  } catch {
    // Ignore unsupported custom drag MIME types
  }

  try {
    e.dataTransfer.setData('text/uri-list', snap.url);
    e.dataTransfer.setData('text/plain', snap.name);
  } catch {
    // Ignore
  }
}
