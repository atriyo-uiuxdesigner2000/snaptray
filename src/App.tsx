/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FolderCheck,
  FolderOpen,
  GripVertical,
  Layers,
  Maximize2,
  Moon,
  PanelLeftClose,
  PanelRightClose,
  PictureInPicture2,
  RefreshCw,
  Search,
  Sun,
  X,
} from 'lucide-react';
import {
  createSampleScreenshots,
  formatFileSize,
  formatPrimaryTimeLine,
  formatRelativeTime,
  isToday,
  isYesterday,
  type DayFilter,
  type SnapItem,
} from './utils/sampleSnaps';
import {
  clearSnapCache,
  scanScreenshotsDirectory,
  type LocalDirectoryHandle,
} from './utils/folderSync';
import {
  applySnapDragData,
  convertSnapToPngBlob,
  copySnapToClipboard,
} from './utils/snapActions';
import { cloneStylesIntoPipWindow, createPipMountContainer } from './utils/pipWindow';
import { PipDock } from './components/PipDock';

const POLL_INTERVAL_MS = 2500;
const PILL_MARGIN = 12;
const PILL_STORAGE_KEY = 'snaptray.floatingPillPos';
const IFRAME_PREVIEW_BANNER =
  'Preview mode active — deploy or open this app in a standalone Chrome/Edge tab to connect your real laptop Screenshots folder.';

interface PillPos {
  x: number;
  y: number;
}

function clampPillPos(x: number, y: number, width: number, height: number): PillPos {
  if (typeof window === 'undefined') return { x, y };
  const maxX = Math.max(PILL_MARGIN, window.innerWidth - width - PILL_MARGIN);
  const maxY = Math.max(PILL_MARGIN, window.innerHeight - height - PILL_MARGIN);
  return {
    x: Math.min(Math.max(PILL_MARGIN, x), maxX),
    y: Math.min(Math.max(PILL_MARGIN, y), maxY),
  };
}

function loadSavedPillPos(): PillPos | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(PILL_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PillPos>;
    if (
      typeof parsed.x === 'number' &&
      Number.isFinite(parsed.x) &&
      typeof parsed.y === 'number' &&
      Number.isFinite(parsed.y)
    ) {
      return clampPillPos(parsed.x, parsed.y, 185, 42);
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
}

function getSideForPill(pos: PillPos | null, width = 185): 'left' | 'right' {
  if (!pos || typeof window === 'undefined') return 'right';
  return pos.x + width / 2 < window.innerWidth / 2 ? 'left' : 'right';
}

export default function App() {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  });

  const [snaps, setSnaps] = useState<SnapItem[]>(() => createSampleScreenshots());
  const [dirHandle, setDirHandle] = useState<LocalDirectoryHandle | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [previewModeBanner, setPreviewModeBanner] = useState(false);
  const [activeTab, setActiveTab] = useState<DayFilter>('today');
  const [searchQuery, setSearchQuery] = useState('');
  const [pillPos, setPillPos] = useState<PillPos | null>(() => loadSavedPillPos());
  const [isDraggingPill, setIsDraggingPill] = useState(false);
  const [drawerSide, setDrawerSide] = useState<'left' | 'right'>(() =>
    getSideForPill(loadSavedPillPos())
  );
  const [isDrawerOpen, setIsDrawerOpen] = useState(true);
  const [previewSnap, setPreviewSnap] = useState<SnapItem | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [pipWindow, setPipWindow] = useState<Window | null>(null);
  const [pipContainer, setPipContainer] = useState<HTMLElement | null>(null);

  const isEmbeddedIframe = useMemo(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  }, []);

  const snapCacheRef = useRef<Map<string, SnapItem>>(new Map());
  const isPollBusyRef = useRef(false);
  const pillRef = useRef<HTMLButtonElement | null>(null);
  const pillDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originLeft: number;
    originTop: number;
    width: number;
    height: number;
    moved: boolean;
  } | null>(null);

  // Sync `.dark` class on <html> and active PiP window
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    if (pipWindow && !pipWindow.closed) {
      pipWindow.document.documentElement.className = root.className;
    }
  }, [darkMode, pipWindow]);

  // Refresh relative timestamps every 30s
  useEffect(() => {
    const interval = window.setInterval(() => {
      setNowTick(Date.now());
    }, 30000);
    return () => window.clearInterval(interval);
  }, []);

  // Revoke any cached blob URLs on unmount
  useEffect(() => {
    const cache = snapCacheRef.current;
    return () => {
      clearSnapCache(cache);
    };
  }, []);

  // Persist custom pill position in localStorage when settled
  useEffect(() => {
    if (isDraggingPill || !pillPos) return;
    try {
      window.localStorage.setItem(PILL_STORAGE_KEY, JSON.stringify(pillPos));
    } catch {
      // Ignore storage write errors
    }
  }, [pillPos, isDraggingPill]);

  // Clamp saved/dragged pill to 12px viewport bounds on mount and window resize
  useEffect(() => {
    if (!pillPos) return;
    const clampToViewport = () => {
      const el = pillRef.current;
      const w = el?.offsetWidth || 185;
      const h = el?.offsetHeight || 42;
      setPillPos((prev) => {
        if (!prev) return null;
        const clamped = clampPillPos(prev.x, prev.y, w, h);
        setDrawerSide(getSideForPill(clamped, w));
        if (clamped.x === prev.x && clamped.y === prev.y) return prev;
        return clamped;
      });
    };
    clampToViewport();
    window.addEventListener('resize', clampToViewport);
    return () => window.removeEventListener('resize', clampToViewport);
  }, [pillPos !== null]);

  const handlePillPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const el = e.currentTarget;
    const rect = el.getBoundingClientRect();
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if capture is unavailable
    }
    pillDragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originLeft: rect.left,
      originTop: rect.top,
      width: rect.width,
      height: rect.height,
      moved: false,
    };
  };

  const handlePillPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = pillDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    const distance = Math.hypot(dx, dy);

    if (!drag.moved && distance >= 5) {
      drag.moved = true;
      setIsDraggingPill(true);
    }

    if (drag.moved) {
      const clamped = clampPillPos(
        drag.originLeft + dx,
        drag.originTop + dy,
        drag.width,
        drag.height
      );
      setPillPos(clamped);
    }
  };

  const openDrawerFromPill = useCallback(() => {
    const el = pillRef.current;
    if (el) {
      const rect = el.getBoundingClientRect();
      const nextSide = rect.left + rect.width / 2 < window.innerWidth / 2 ? 'left' : 'right';
      setDrawerSide(nextSide);
    } else {
      setDrawerSide(getSideForPill(pillPos));
    }
    setIsDrawerOpen((prev) => !prev);
  }, [pillPos]);

  const handlePillPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = pillDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }

    const distance = Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY);
    const shouldToggle = !drag.moved && distance < 5;

    if (drag.moved) {
      const finalClamped = clampPillPos(
        drag.originLeft + (e.clientX - drag.startX),
        drag.originTop + (e.clientY - drag.startY),
        drag.width,
        drag.height
      );
      setPillPos(finalClamped);
      setDrawerSide(getSideForPill(finalClamped, drag.width));
    }

    pillDragRef.current = null;
    setIsDraggingPill(false);

    if (shouldToggle) {
      openDrawerFromPill();
    }
  };

  const handlePillPointerCancel = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = pillDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    pillDragRef.current = null;
    setIsDraggingPill(false);
  };

  const syncConnectedFolder = useCallback(async (handle: LocalDirectoryHandle) => {
    if (isPollBusyRef.current) return;
    isPollBusyRef.current = true;
    try {
      const nextSnaps = await scanScreenshotsDirectory(handle, snapCacheRef.current, new Date());
      setSnaps((prev) => {
        if (
          prev.length === nextSnaps.length &&
          prev.every((item, idx) => item.id === nextSnaps[idx]?.id)
        ) {
          return prev;
        }
        return nextSnaps;
      });
      setNowTick(Date.now());
    } catch (err) {
      const name = err instanceof DOMException ? err.name : '';
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        setDirHandle(null);
        clearSnapCache(snapCacheRef.current);
        setSnaps(createSampleScreenshots());
        setPreviewModeBanner(true);
      }
    } finally {
      isPollBusyRef.current = false;
    }
  }, []);

  // Automatic 2.5-second live polling on the connected directory handle
  useEffect(() => {
    if (!dirHandle) return;

    let cancelled = false;
    const runInitial = async () => {
      setIsScanning(true);
      await syncConnectedFolder(dirHandle);
      if (!cancelled) setIsScanning(false);
    };
    void runInitial();

    const intervalId = window.setInterval(() => {
      void syncConnectedFolder(dirHandle);
    }, POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [dirHandle, syncConnectedFolder]);

  const handleConnectFolder = async () => {
    if (typeof window.showDirectoryPicker !== 'function') {
      setNotice(null);
      setPreviewModeBanner(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    try {
      const handle = await window.showDirectoryPicker({
        id: 'snaptray-screenshots',
        mode: 'read',
      });
      clearSnapCache(snapCacheRef.current);
      setPreviewModeBanner(false);
      setNotice(null);
      setDirHandle(handle);
    } catch (err) {
      const errName =
        err instanceof DOMException
          ? err.name
          : typeof err === 'object' && err !== null && 'name' in err
            ? String((err as { name: unknown }).name)
            : '';

      // Ignore only if the user explicitly cancelled the folder picker
      if (errName === 'AbortError') {
        return;
      }

      // SecurityError inside an iframe sandbox, unsupported browser, or permission block
      setNotice(null);
      setPreviewModeBanner(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const todaySnaps = useMemo(() => {
    const nowDate = new Date(nowTick);
    return snaps
      .filter((s) => isToday(s.lastModified, nowDate))
      .sort((a, b) => b.lastModified - a.lastModified);
  }, [snaps, nowTick]);

  const yesterdaySnaps = useMemo(() => {
    const nowDate = new Date(nowTick);
    return snaps
      .filter((s) => isYesterday(s.lastModified, nowDate))
      .sort((a, b) => b.lastModified - a.lastModified);
  }, [snaps, nowTick]);

  const activeSnaps = useMemo(() => {
    const base = activeTab === 'today' ? todaySnaps : yesterdaySnaps;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter((s) => s.name.toLowerCase().includes(q));
  }, [activeTab, todaySnaps, yesterdaySnaps, searchQuery]);

  // Keyboard navigation for lightbox (Escape, ArrowLeft, ArrowRight)
  useEffect(() => {
    if (!previewSnap) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPreviewSnap(null);
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        const idx = activeSnaps.findIndex((s) => s.id === previewSnap.id);
        if (idx === -1) return;
        const nextIdx =
          e.key === 'ArrowRight'
            ? (idx + 1) % activeSnaps.length
            : (idx - 1 + activeSnaps.length) % activeSnaps.length;
        setPreviewSnap(activeSnaps[nextIdx]);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [previewSnap, activeSnaps]);

  const showTemporaryNotice = (message: string) => {
    setNotice(message);
  };

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 3600);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const handleCopySnap = async (
    snap: SnapItem,
    e?: React.MouseEvent,
    targetWindow: Window = window
  ) => {
    e?.stopPropagation();
    let ok = await copySnapToClipboard(snap, targetWindow);
    if (!ok && targetWindow !== window) {
      ok = await copySnapToClipboard(snap, window);
    }
    if (ok) {
      setCopiedId(snap.id);
      window.setTimeout(() => {
        setCopiedId((curr) => (curr === snap.id ? null : curr));
      }, 1500);
    } else {
      showTemporaryNotice(
        'Clipboard write is blocked in this embedded frame — drag & drop the card or open in a full Chrome/Edge tab.'
      );
    }
  };

  const handleClosePip = useCallback(() => {
    if (pipWindow && !pipWindow.closed) {
      pipWindow.close();
    }
    setPipWindow(null);
    setPipContainer(null);
  }, [pipWindow]);

  // Clean up PiP window when main page unloads
  useEffect(() => {
    if (!pipWindow) return;
    const onUnload = () => {
      if (!pipWindow.closed) pipWindow.close();
    };
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, [pipWindow]);

  const handleTogglePipWindow = async () => {
    if (pipWindow && !pipWindow.closed) {
      handleClosePip();
      return;
    }

    const pipApi = window.documentPictureInPicture;
    if (!pipApi || typeof pipApi.requestWindow !== 'function') {
      showTemporaryNotice(
        isEmbeddedIframe
          ? 'Floating PiP window is unavailable inside an embedded iframe — open in a full Chrome/Edge tab to pin it above other apps.'
          : 'Document Picture-in-Picture requires desktop Chrome or Edge (v116+).'
      );
      return;
    }

    try {
      const win = await pipApi.requestWindow({
        width: 340,
        height: 620,
      });

      cloneStylesIntoPipWindow(document, win.document);
      const mountEl = createPipMountContainer(win, "SnapTray — Today's Snaps");

      win.addEventListener('pagehide', () => {
        setPipWindow(null);
        setPipContainer(null);
      });

      setPipWindow(win);
      setPipContainer(mountEl);
    } catch {
      showTemporaryNotice(
        isEmbeddedIframe
          ? 'Floating PiP window is blocked inside an iframe sandbox — open in a full Chrome/Edge tab to pin it above other apps.'
          : 'Unable to open floating PiP window. Please ensure popups/PiP are allowed in Chrome or Edge.'
      );
    }
  };

  const handleDownloadPng = async (snap: SnapItem) => {
    try {
      const pngBlob = await convertSnapToPngBlob(snap);
      const url = URL.createObjectURL(pngBlob);
      const link = document.createElement('a');
      const baseName = snap.name.replace(/\.[^/.]+$/, '');
      link.href = url;
      link.download = `${baseName}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch {
      showTemporaryNotice('Unable to export PNG right now.');
    }
  };

  const todayFormatted = useMemo(() => {
    return new Date(nowTick).toLocaleDateString(undefined, {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
    });
  }, [nowTick]);

  return (
    <div className="min-h-screen bg-[#f7f8fa] text-slate-900 dark:bg-[#0b0d12] dark:text-slate-100 transition-colors duration-150">
      {/* Top Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/85 backdrop-blur-md dark:border-slate-800/80 dark:bg-[#0e1117]/85">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-5 py-3.5 sm:px-8">
          {/* App Brand */}
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white dark:bg-indigo-500 dark:text-white shadow-xs">
              <Camera className="h-4 w-4" strokeWidth={2} />
            </div>
            <span className="font-display text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-50 whitespace-nowrap">
              SnapTray
            </span>
          </div>

          {/* Primary Actions */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setDarkMode((prev) => !prev)}
              aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-800 dark:bg-[#13161e] dark:text-slate-400 dark:hover:bg-slate-800/80 dark:hover:text-slate-100 transition-colors cursor-pointer"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={() => void handleTogglePipWindow()}
              title={
                isEmbeddedIframe
                  ? 'Open in a full Chrome/Edge tab to pin the always-on-top floating PiP window'
                  : pipWindow
                    ? 'Close floating PiP window'
                    : 'Pin always-on-top floating mini-window'
              }
              className={`hidden sm:inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                pipWindow
                  ? 'border-indigo-500/40 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:border-indigo-500/40 dark:bg-indigo-500/15 dark:text-indigo-300 dark:hover:bg-indigo-500/25'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-800 dark:bg-[#13161e] dark:text-slate-200 dark:hover:bg-slate-800/80'
              }`}
            >
              <PictureInPicture2
                className={`h-3.5 w-3.5 ${
                  pipWindow
                    ? 'text-indigo-600 dark:text-indigo-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              />
              <span>{pipWindow ? 'Floating Window Pinned' : 'Pin Floating Window'}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleConnectFolder()}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs ${
                dirHandle
                  ? 'border border-emerald-500/30 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200 dark:hover:bg-emerald-500/25'
                  : 'bg-indigo-600 text-white hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-600'
              }`}
            >
              {dirHandle ? (
                <>
                  <FolderCheck className="h-3.5 w-3.5 shrink-0" />
                  <span className="max-w-[160px] truncate">{dirHandle.name}</span>
                </>
              ) : (
                <>
                  <FolderOpen className="h-3.5 w-3.5 shrink-0" />
                  <span>Connect Screenshots Folder</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Prominent alert banner when File System Access is blocked by an iframe sandbox or unsupported browser */}
      {previewModeBanner && (
        <div
          role="alert"
          className="sticky top-[65px] z-20 border-b border-amber-300 bg-amber-50 px-5 py-3 text-sm text-amber-950 shadow-xs dark:border-amber-500/40 dark:bg-amber-950/80 dark:text-amber-100"
        >
          <div
            className={`mx-auto flex max-w-[1440px] items-start sm:items-center justify-between gap-3 transition-[padding] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] sm:px-3 ${
              isDrawerOpen
                ? drawerSide === 'left'
                  ? 'lg:pl-[356px]'
                  : 'lg:pr-[356px]'
                : ''
            }`}
          >
            <div className="flex items-start sm:items-center gap-2.5 min-w-0">
              <AlertCircle className="mt-0.5 sm:mt-0 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
              <span className="font-medium leading-snug">{IFRAME_PREVIEW_BANNER}</span>
            </div>
            <button
              type="button"
              onClick={() => setPreviewModeBanner(false)}
              aria-label="Dismiss preview notice"
              className="rounded-md p-1 text-amber-800 hover:bg-amber-200/70 dark:text-amber-200 dark:hover:bg-amber-500/25 shrink-0 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main
        className={`mx-auto max-w-[1440px] px-5 py-7 sm:px-8 transition-[padding] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          isDrawerOpen
            ? drawerSide === 'left'
              ? 'lg:pl-[372px]'
              : 'lg:pr-[372px]'
            : pillPos === null
              ? 'lg:pr-[196px]'
              : ''
        }`}
      >
        {/* Subtle transient notice for placeholder actions */}
        {notice && (
          <div className="mb-5 flex items-center justify-between gap-3 rounded-lg border border-indigo-200/80 bg-indigo-50/70 px-4 py-2.5 text-xs text-indigo-900 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-200">
            <span>{notice}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              aria-label="Dismiss notice"
              className="rounded p-1 hover:bg-indigo-100 dark:hover:bg-indigo-500/20 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Workspace Toolbar */}
        <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="font-display text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
              {activeTab === 'today' ? "Today's Screenshots" : "Yesterday's Screenshots"}
            </h1>
            <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              <span>{activeTab === 'today' ? todayFormatted : 'Previous day'}</span>
              <span aria-hidden="true">·</span>
              <span>
                {activeSnaps.length} {activeSnaps.length === 1 ? 'capture' : 'captures'}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {dirHandle
                  ? `Syncing "${dirHandle.name}" every 2.5s`
                  : 'Sample preview · Sorted newest first'}
              </span>
              {dirHandle && (
                <button
                  type="button"
                  onClick={() => void syncConnectedFolder(dirHandle)}
                  aria-label="Refresh connected folder now"
                  className="ml-1 inline-flex items-center gap-1 text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 dark:hover:text-indigo-300 cursor-pointer"
                >
                  <RefreshCw className={`h-3 w-3 ${isScanning ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Search input */}
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter screenshots…"
                className="h-9 w-48 rounded-lg border border-slate-200 bg-white pl-8 pr-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-800 dark:bg-[#13161e] dark:text-slate-200 dark:placeholder:text-slate-500 dark:focus:border-indigo-400"
              />
            </div>

            {/* Today / Yesterday Segmented Control */}
            <div
              role="tablist"
              aria-label="Screenshot date filter"
              className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100/80 p-0.5 dark:border-slate-800 dark:bg-[#13161e]"
            >
              <button
                role="tab"
                type="button"
                aria-selected={activeTab === 'today'}
                onClick={() => setActiveTab('today')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                  activeTab === 'today'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-50'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                Today ({todaySnaps.length})
              </button>
              <button
                role="tab"
                type="button"
                aria-selected={activeTab === 'yesterday'}
                onClick={() => setActiveTab('yesterday')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                  activeTab === 'yesterday'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-50'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                Yesterday ({yesterdaySnaps.length})
              </button>
            </div>
          </div>
        </div>

        {/* Screenshot Grid */}
        {activeSnaps.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-white/60 py-20 px-6 text-center dark:border-slate-800 dark:bg-[#13161e]/40">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-400 dark:border-slate-800 dark:bg-[#13161e] dark:text-slate-500">
              <Layers className="h-5 w-5" />
            </div>
            <h2 className="mt-4 font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              {dirHandle
                ? `No screenshots from ${activeTab === 'today' ? 'today' : 'yesterday'}`
                : 'No matching screenshots'}
            </h2>
            <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
              {searchQuery
                ? `No captures matched "${searchQuery}". Try clearing your filter.`
                : dirHandle
                  ? `Watching "${dirHandle.name}" every 2.5 seconds. Any new screenshot saved ${activeTab === 'today' ? 'today' : 'for this tab'} will appear here automatically.`
                  : `No screenshots found for ${activeTab === 'today' ? 'today' : 'yesterday'}.`}
            </p>
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="mt-4 rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
              >
                Clear Filter
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {activeSnaps.map((snap) => {
              const isCopied = copiedId === snap.id;
              return (
                <article
                  key={snap.id}
                  draggable={true}
                  onDragStart={(e) => applySnapDragData(e, snap)}
                  onClick={() => void handleCopySnap(snap)}
                  className="group relative flex flex-col overflow-hidden rounded-xl border border-slate-200/90 bg-white transition-all duration-150 hover:border-slate-300 dark:border-slate-800/90 dark:bg-[#13161e] dark:hover:border-slate-700 cursor-pointer active:cursor-grabbing"
                >
                  {/* Thumbnail Frame */}
                  <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-100 dark:bg-[#0d1016]">
                    <img
                      src={snap.url}
                      alt={snap.name}
                      draggable={false}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.015]"
                    />

                    {/* Hover action overlay */}
                    <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between p-2.5 opacity-0 transition-opacity duration-150 group-hover:opacity-100">
                      <span className="rounded-md bg-slate-900/75 px-2 py-1 text-[11px] font-medium text-white backdrop-blur-xs">
                        Click to copy · Drag to app
                      </span>
                      <div className="pointer-events-auto flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setPreviewSnap(snap);
                          }}
                          aria-label={`Expand ${snap.name}`}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-slate-900/75 text-white backdrop-blur-xs hover:bg-slate-900 transition-colors cursor-pointer"
                        >
                          <Maximize2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Copied feedback badge */}
                    {isCopied && (
                      <div className="absolute inset-0 flex items-center justify-center bg-slate-950/35 backdrop-blur-[1px]">
                        <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm">
                          <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
                          Copied!
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Card Footer Metadata (primary timestamp + secondary filename/dimensions) */}
                  <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-3.5 py-2.5 dark:border-slate-800/70">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-50 tabular-nums">
                        {formatPrimaryTimeLine(snap.lastModified, nowTick)}
                      </p>
                      <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        <span>{snap.name}</span>
                        {snap.width > 0 && snap.height > 0 && (
                          <span>
                            {' · '}
                            {snap.width}×{snap.height}
                          </span>
                        )}
                        <span>
                          {' · '}
                          {formatFileSize(snap.sizeBytes)}
                        </span>
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => handleCopySnap(snap, e)}
                      aria-label={`Copy ${snap.name}`}
                      className={`inline-flex h-7 shrink-0 items-center gap-1 rounded-md border px-2 text-[11px] font-medium transition-colors cursor-pointer ${
                        isCopied
                          ? 'border-emerald-500/40 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                          : 'border-slate-200 bg-slate-50/70 text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700/80 dark:bg-slate-800/60 dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      {isCopied ? (
                        <>
                          <Check className="h-3 w-3" />
                          <span>Copied!</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      {/* Freely Draggable Floating Pill (docked cleanly at right edge until dragged) */}
      <button
        ref={pillRef}
        type="button"
        onPointerDown={handlePillPointerDown}
        onPointerMove={handlePillPointerMove}
        onPointerUp={handlePillPointerUp}
        onPointerCancel={handlePillPointerCancel}
        onClick={(e) => {
          // Support keyboard activation (Enter / Space), while pointer clicks are handled in onPointerUp
          if (e.detail === 0) {
            openDrawerFromPill();
          }
        }}
        aria-label="Open Today's Snaps drawer (drag to reposition)"
        style={
          pillPos
            ? {
                left: `${pillPos.x}px`,
                top: `${pillPos.y}px`,
              }
            : undefined
        }
        className={`fixed z-40 inline-flex items-center gap-2 border border-slate-200/95 bg-white/95 py-2.5 text-xs font-medium text-slate-800 shadow-lg backdrop-blur-md hover:border-slate-300 hover:bg-white dark:border-slate-700/90 dark:bg-[#161a24]/95 dark:text-slate-100 dark:hover:border-slate-600 select-none touch-none cursor-grab active:cursor-grabbing ${
          pillPos
            ? 'rounded-full px-3'
            : 'right-0 top-1/2 -translate-y-1/2 rounded-l-full rounded-r-none border-r-0 pl-2.5 pr-3.5'
        } ${
          isDraggingPill
            ? 'transition-none shadow-xl scale-[1.02]'
            : 'transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)]'
        } ${
          isDrawerOpen
            ? 'pointer-events-none opacity-0'
            : 'opacity-100'
        }`}
      >
        <GripVertical className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500" />
        {!pillPos && <ChevronLeft className="h-3.5 w-3.5 shrink-0 text-slate-400" />}
        <Camera className="h-3.5 w-3.5 shrink-0 text-indigo-600 dark:text-indigo-400" />
        <span className="whitespace-nowrap">Today&apos;s Snaps</span>
        <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-indigo-600 px-1.5 font-mono text-[11px] font-semibold text-white tabular-nums dark:bg-indigo-500">
          {todaySnaps.length}
        </span>
      </button>

      {/* 340px Collapsible Side Drawer (opens on left or right based on pill side) */}
      <aside
        aria-label="SnapTray quick drawer"
        className={`fixed top-3 bottom-3 z-50 flex w-[340px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-2xl border border-slate-200/95 bg-white/95 shadow-2xl backdrop-blur-xl dark:border-slate-800 dark:bg-[#12151d]/95 transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          drawerSide === 'left' ? 'left-3' : 'right-3'
        } ${
          isDrawerOpen
            ? 'translate-x-0 opacity-100'
            : drawerSide === 'left'
              ? 'pointer-events-none -translate-x-[calc(100%+20px)] opacity-0'
              : 'pointer-events-none translate-x-[calc(100%+20px)] opacity-0'
        }`}
      >
        {/* Drawer Header */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 px-4 py-3 dark:border-slate-800/80">
          <div className="flex items-center gap-2 min-w-0">
            <Camera className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
            <span className="font-display text-sm font-semibold text-slate-900 dark:text-slate-50 truncate">
              Today&apos;s Snaps
            </span>
            <span className="font-mono text-xs text-slate-400 tabular-nums">
              ({todaySnaps.length})
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => void handleTogglePipWindow()}
              title={
                isEmbeddedIframe
                  ? 'Open in a full Chrome/Edge tab to pin the always-on-top floating PiP window'
                  : pipWindow
                    ? 'Close floating PiP window'
                    : 'Pin Floating Window'
              }
              aria-label="Pin Floating Window"
              className={`inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors cursor-pointer ${
                pipWindow
                  ? 'bg-indigo-50 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300'
                  : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
              }`}
            >
              <PictureInPicture2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setIsDrawerOpen(false)}
              title="Collapse to Floating Pill"
              aria-label="Collapse drawer to floating pill"
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 transition-colors cursor-pointer"
            >
              {drawerSide === 'left' ? (
                <PanelLeftClose className="h-4 w-4" />
              ) : (
                <PanelRightClose className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        {/* Drawer Filter Tabs */}
        <div className="border-b border-slate-100 px-3.5 py-2.5 dark:border-slate-800/70">
          <div
            role="tablist"
            aria-label="Drawer screenshot date filter"
            className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-0.5 dark:bg-[#0b0d12]"
          >
            <button
              role="tab"
              type="button"
              aria-selected={activeTab === 'today'}
              onClick={() => setActiveTab('today')}
              className={`rounded-md py-1.5 text-xs font-medium transition-colors cursor-pointer tabular-nums ${
                activeTab === 'today'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-50'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              Today · {todaySnaps.length}
            </button>
            <button
              role="tab"
              type="button"
              aria-selected={activeTab === 'yesterday'}
              onClick={() => setActiveTab('yesterday')}
              className={`rounded-md py-1.5 text-xs font-medium transition-colors cursor-pointer tabular-nums ${
                activeTab === 'yesterday'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-50'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              Yesterday · {yesterdaySnaps.length}
            </button>
          </div>
        </div>

        {/* Drawer Screenshot Stack */}
        <div className="tray-scroll flex-1 space-y-2.5 overflow-y-auto p-3.5">
          {activeSnaps.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <Layers className="h-6 w-6 text-slate-300 dark:text-slate-600" />
              <p className="mt-2.5 text-xs font-medium text-slate-600 dark:text-slate-400">
                No screenshots in {activeTab === 'today' ? 'Today' : 'Yesterday'}
              </p>
            </div>
          ) : (
            activeSnaps.map((snap) => {
              const isCopied = copiedId === snap.id;
              return (
                <div
                  key={snap.id}
                  draggable={true}
                  onDragStart={(e) => applySnapDragData(e, snap)}
                  onClick={() => void handleCopySnap(snap)}
                  className="group relative overflow-hidden rounded-xl border border-slate-200/90 bg-white transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-[#171b24] dark:hover:border-slate-700 cursor-pointer active:cursor-grabbing"
                >
                  <div className="relative aspect-[16/9] w-full overflow-hidden bg-slate-100 dark:bg-[#0d1016]">
                    <img
                      src={snap.url}
                      alt={snap.name}
                      draggable={false}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setPreviewSnap(snap);
                      }}
                      aria-label={`Preview ${snap.name}`}
                      className="absolute right-2 top-2 inline-flex h-6 w-6 items-center justify-center rounded-md bg-slate-900/70 text-white opacity-0 transition-opacity group-hover:opacity-100 hover:bg-slate-900 cursor-pointer"
                    >
                      <Maximize2 className="h-3 w-3" />
                    </button>

                    {isCopied && (
                      <div className="absolute inset-0 flex items-center justify-center bg-slate-950/35">
                        <span className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white">
                          <Check className="h-3 w-3" strokeWidth={2.5} />
                          Copied!
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 px-3 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-50 tabular-nums">
                        {formatPrimaryTimeLine(snap.lastModified, nowTick)}
                      </p>
                      <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {snap.name} · {formatFileSize(snap.sizeBytes)}
                      </p>
                    </div>
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-300 group-hover:text-slate-500 dark:text-slate-600 dark:group-hover:text-slate-400" />
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Drawer Footer */}
        <div className="border-t border-slate-100 px-4 py-2.5 text-[11px] text-slate-500 dark:border-slate-800/80 dark:text-slate-400 flex items-center justify-between gap-2">
          <span className="truncate">
            {dirHandle ? `Syncing "${dirHandle.name}" · 2.5s` : '100% local in browser'}
          </span>
          <button
            type="button"
            onClick={() => setIsDrawerOpen(false)}
            className="shrink-0 font-medium text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white cursor-pointer"
          >
            Collapse
          </button>
        </div>
      </aside>

      {/* Lightbox Preview Modal */}
      {previewSnap && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={previewSnap.name}
          onClick={() => setPreviewSnap(null)}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200/20 bg-white shadow-2xl dark:border-slate-800 dark:bg-[#13161e]"
          >
            <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {previewSnap.name}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {formatRelativeTime(previewSnap.lastModified, nowTick)}
                  {previewSnap.width > 0 && previewSnap.height > 0
                    ? ` · ${previewSnap.width}×${previewSnap.height}`
                    : ''}
                  {` · ${formatFileSize(previewSnap.sizeBytes)}`}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {activeSnaps.length > 1 && (
                  <div className="hidden sm:inline-flex items-center gap-1 mr-1">
                    <button
                      type="button"
                      onClick={() => {
                        const idx = activeSnaps.findIndex((s) => s.id === previewSnap.id);
                        if (idx === -1) return;
                        setPreviewSnap(
                          activeSnaps[(idx - 1 + activeSnaps.length) % activeSnaps.length]
                        );
                      }}
                      aria-label="Previous screenshot"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const idx = activeSnaps.findIndex((s) => s.id === previewSnap.id);
                        if (idx === -1) return;
                        setPreviewSnap(activeSnaps[(idx + 1) % activeSnaps.length]);
                      }}
                      aria-label="Next screenshot"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => void handleDownloadPng(previewSnap)}
                  aria-label="Download PNG"
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#171b24] dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Download</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleCopySnap(previewSnap)}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-white transition-colors cursor-pointer ${
                    copiedId === previewSnap.id
                      ? 'bg-emerald-600 hover:bg-emerald-600'
                      : 'bg-indigo-600 hover:bg-indigo-700'
                  }`}
                >
                  {copiedId === previewSnap.id ? (
                    <>
                      <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
                      <span>Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy PNG</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewSnap(null)}
                  aria-label="Close preview"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto bg-slate-100 p-4 sm:p-6 dark:bg-[#0b0d12]">
              <img
                src={previewSnap.url}
                alt={previewSnap.name}
                draggable={true}
                onDragStart={(e) => applySnapDragData(e, previewSnap)}
                referrerPolicy="no-referrer"
                className="mx-auto max-h-[74vh] rounded-lg border border-slate-200 object-contain shadow-md dark:border-slate-800"
              />
            </div>
          </div>
        </div>
      )}
      {/* Always-on-Top Document Picture-in-Picture Portal */}
      {pipWindow &&
        pipContainer &&
        createPortal(
          <PipDock
            pipWindow={pipWindow}
            todaySnaps={todaySnaps}
            yesterdaySnaps={yesterdaySnaps}
            activeTab={activeTab}
            onTabChange={setActiveTab}
            copiedId={copiedId}
            onCopySnap={(snap, targetWin, e) => void handleCopySnap(snap, e, targetWin)}
            onClosePip={handleClosePip}
            nowTick={nowTick}
            folderName={dirHandle?.name ?? null}
          />,
          pipContainer
        )}
    </div>
  );
}
