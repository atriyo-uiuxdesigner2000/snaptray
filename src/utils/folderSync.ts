import { isToday, isYesterday, type SnapItem } from './sampleSnaps';

export interface DirectoryPickerOptions {
  id?: string;
  mode?: 'read' | 'readwrite';
}

export interface LocalFileHandle {
  kind: 'file';
  name: string;
  getFile: () => Promise<File>;
}

export interface LocalDirectoryHandle {
  kind: 'directory';
  name: string;
  values: () => AsyncIterable<LocalFileHandle | { kind: 'directory'; name: string }>;
  queryPermission?: (descriptor?: { mode?: 'read' | 'readwrite' }) => Promise<PermissionState>;
}

declare global {
  interface Window {
    showDirectoryPicker?: (options?: DirectoryPickerOptions) => Promise<LocalDirectoryHandle>;
  }
}

const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp']);

export function isSupportedImageFilename(filename: string): boolean {
  const dotIdx = filename.lastIndexOf('.');
  if (dotIdx === -1) return false;
  const ext = filename.slice(dotIdx + 1).toLowerCase();
  return IMAGE_EXTENSIONS.has(ext);
}

async function measureImageDimensions(
  file: File,
  objectUrl: string
): Promise<{ width: number; height: number }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      const dims = { width: bitmap.width, height: bitmap.height };
      bitmap.close();
      return dims;
    } catch {
      // Fallback to Image element below
    }
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth || 0, height: img.naturalHeight || 0 });
    img.onerror = () => resolve({ width: 0, height: 0 });
    img.src = objectUrl;
  });
}

export function buildFileSignature(file: File): string {
  return `${file.name}::${file.lastModified}::${file.size}`;
}

export async function scanScreenshotsDirectory(
  dirHandle: LocalDirectoryHandle,
  cache: Map<string, SnapItem>,
  nowDate = new Date()
): Promise<SnapItem[]> {
  const nextItems: SnapItem[] = [];
  const activeSignatures = new Set<string>();

  for await (const entry of dirHandle.values()) {
    if (entry.kind !== 'file') continue;
    if (!isSupportedImageFilename(entry.name)) continue;

    let file: File;
    try {
      file = await entry.getFile();
    } catch {
      continue;
    }

    // Filter immediately to Today or Yesterday so large folders remain instantaneous
    if (!isToday(file.lastModified, nowDate) && !isYesterday(file.lastModified, nowDate)) {
      continue;
    }

    const sig = buildFileSignature(file);
    activeSignatures.add(sig);

    const existing = cache.get(sig);
    if (existing) {
      nextItems.push(existing);
      continue;
    }

    const url = URL.createObjectURL(file);
    const { width, height } = await measureImageDimensions(file, url);

    const item: SnapItem = {
      id: sig,
      name: file.name,
      lastModified: file.lastModified,
      sizeBytes: file.size,
      width,
      height,
      url,
      file,
      isSample: false,
    };

    cache.set(sig, item);
    nextItems.push(item);
  }

  // Revoke object URLs for removed or expired files to prevent memory leaks
  for (const [sig, item] of cache.entries()) {
    if (!activeSignatures.has(sig)) {
      if (item.url.startsWith('blob:')) {
        URL.revokeObjectURL(item.url);
      }
      cache.delete(sig);
    }
  }

  // Always sort newest first
  nextItems.sort((a, b) => b.lastModified - a.lastModified);
  return nextItems;
}

export function clearSnapCache(cache: Map<string, SnapItem>): void {
  for (const item of cache.values()) {
    if (item.url.startsWith('blob:')) {
      URL.revokeObjectURL(item.url);
    }
  }
  cache.clear();
}
