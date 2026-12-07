import React, { useState } from 'react';
import {
  ArrowLeft,
  Camera,
  Check,
  Copy,
  Layers,
  Maximize2,
  Minimize2,
  X,
} from 'lucide-react';
import {
  formatFileSize,
  formatPrimaryTimeLine,
  type DayFilter,
  type SnapItem,
} from '../utils/sampleSnaps';
import { applySnapDragData } from '../utils/snapActions';

interface PipDockProps {
  pipWindow: Window;
  todaySnaps: SnapItem[];
  yesterdaySnaps: SnapItem[];
  activeTab: DayFilter;
  onTabChange: (tab: DayFilter) => void;
  copiedId: string | null;
  onCopySnap: (snap: SnapItem, targetWindow: Window, e?: React.MouseEvent) => void;
  onClosePip: () => void;
  nowTick: number;
  folderName?: string | null;
}

export function PipDock({
  pipWindow,
  todaySnaps,
  yesterdaySnaps,
  activeTab,
  onTabChange,
  copiedId,
  onCopySnap,
  onClosePip,
  nowTick,
  folderName,
}: PipDockProps) {
  const [isMiniPill, setIsMiniPill] = useState(false);
  const [inspectSnap, setInspectSnap] = useState<SnapItem | null>(null);

  const activeSnaps = activeTab === 'today' ? todaySnaps : yesterdaySnaps;

  const toggleMiniPill = (nextMini: boolean) => {
    setIsMiniPill(nextMini);
    if (nextMini) {
      setInspectSnap(null);
    }
    try {
      if (nextMini) {
        pipWindow.resizeTo(244, 74);
      } else {
        pipWindow.resizeTo(340, 620);
      }
    } catch {
      // Some browser environments constrain programmatic PiP window resizing
    }
  };

  if (isMiniPill) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#f7f8fa] p-2 dark:bg-[#0b0d12]">
        <div className="flex w-full items-center justify-between gap-2 rounded-full border border-slate-200 bg-white px-3 py-2 shadow-sm dark:border-slate-700/90 dark:bg-[#161a24]">
          <button
            type="button"
            onClick={() => toggleMiniPill(false)}
            className="flex min-w-0 flex-1 items-center gap-2 text-left cursor-pointer"
            title="Expand SnapTray dock"
          >
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-white dark:bg-indigo-500">
              <Camera className="h-3.5 w-3.5" />
            </span>
            <span className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
              Today&apos;s Snaps
            </span>
            <span className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-slate-100 px-1.5 font-mono text-[11px] font-semibold text-slate-700 tabular-nums dark:bg-slate-800 dark:text-slate-200">
              {todaySnaps.length}
            </span>
          </button>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => toggleMiniPill(false)}
              title="Expand Floating Dock"
              aria-label="Expand Floating Dock"
              className="inline-flex h-6 w-6 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 cursor-pointer"
            >
              <Maximize2 className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={onClosePip}
              title="Close Floating Window"
              aria-label="Close Floating Window"
              className="inline-flex h-6 w-6 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (inspectSnap) {
    const isCopied = copiedId === inspectSnap.id;
    return (
      <div className="flex h-full w-full flex-col bg-[#f7f8fa] text-slate-900 dark:bg-[#0b0d12] dark:text-slate-100">
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-2.5 dark:border-slate-800 dark:bg-[#12151d]">
          <button
            type="button"
            onClick={() => setInspectSnap(null)}
            className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back</span>
          </button>
          <button
            type="button"
            onClick={(e) => onCopySnap(inspectSnap, pipWindow, e)}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium text-white cursor-pointer ${
              isCopied ? 'bg-emerald-600' : 'bg-indigo-600 hover:bg-indigo-700'
            }`}
          >
            {isCopied ? (
              <>
                <Check className="h-3 w-3" strokeWidth={2.5} />
                <span>Copied!</span>
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" />
                <span>Copy PNG</span>
              </>
            )}
          </button>
        </div>
        <div className="flex flex-1 flex-col items-center justify-center overflow-auto p-3">
          <img
            src={inspectSnap.url}
            alt={inspectSnap.name}
            draggable={true}
            onDragStart={(e) => applySnapDragData(e, inspectSnap)}
            className="max-h-full max-w-full rounded-lg border border-slate-200 object-contain shadow-sm dark:border-slate-800"
          />
          <p className="mt-2.5 max-w-full truncate text-xs font-medium text-slate-700 dark:text-slate-300">
            {inspectSnap.name}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full w-full flex-col bg-[#f7f8fa] text-slate-900 dark:bg-[#0b0d12] dark:text-slate-100">
      {/* Compact Dock Header */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-200/90 bg-white px-3.5 py-2.5 dark:border-slate-800 dark:bg-[#12151d]">
        <div className="flex items-center gap-2 min-w-0">
          <Camera className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
          <span className="font-display text-sm font-semibold tracking-tight truncate">
            Today&apos;s Snaps
          </span>
          <span className="font-mono text-xs text-slate-400 tabular-nums">
            ({todaySnaps.length})
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => toggleMiniPill(true)}
            title="Collapse to Mini-Pill"
            aria-label="Collapse to Mini-Pill"
            className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 text-[11px] font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
          >
            <Minimize2 className="h-3 w-3" />
            <span>Mini-Pill</span>
          </button>
          <button
            type="button"
            onClick={onClosePip}
            title="Close Floating Window"
            aria-label="Close Floating Window"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-100 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Today / Yesterday Tabs */}
      <div className="border-b border-slate-200/70 bg-white/70 px-3 py-2 dark:border-slate-800/80 dark:bg-[#12151d]/70">
        <div
          role="tablist"
          aria-label="Floating dock date filter"
          className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-0.5 dark:bg-[#0b0d12]"
        >
          <button
            role="tab"
            type="button"
            aria-selected={activeTab === 'today'}
            onClick={() => onTabChange('today')}
            className={`rounded-md py-1 text-xs font-medium transition-colors cursor-pointer tabular-nums ${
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
            onClick={() => onTabChange('yesterday')}
            className={`rounded-md py-1 text-xs font-medium transition-colors cursor-pointer tabular-nums ${
              activeTab === 'yesterday'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-50'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            Yesterday · {yesterdaySnaps.length}
          </button>
        </div>
      </div>

      {/* Compact Snaps List */}
      <div className="tray-scroll flex-1 space-y-2.5 overflow-y-auto p-3">
        {activeSnaps.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-14 text-center">
            <Layers className="h-6 w-6 text-slate-300 dark:text-slate-600" />
            <p className="mt-2 text-xs font-medium text-slate-600 dark:text-slate-400">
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
                onClick={(e) => onCopySnap(snap, pipWindow, e)}
                className="group relative overflow-hidden rounded-xl border border-slate-200/90 bg-white transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-[#171b24] dark:hover:border-slate-700 cursor-pointer active:cursor-grabbing"
              >
                <div className="relative aspect-[16/9] w-full overflow-hidden bg-slate-100 dark:bg-[#0d1016]">
                  <img
                    src={snap.url}
                    alt={snap.name}
                    draggable={false}
                    className="h-full w-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setInspectSnap(snap);
                    }}
                    aria-label={`Inspect ${snap.name}`}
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
                  <span className="shrink-0 text-[11px] font-medium text-indigo-600 dark:text-indigo-400">
                    Copy
                  </span>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between border-t border-slate-200/80 bg-white px-3.5 py-2 text-[11px] text-slate-500 dark:border-slate-800 dark:bg-[#12151d] dark:text-slate-400">
        <span className="truncate">
          {folderName ? `Syncing "${folderName}" · 2.5s` : 'Always on top · Local'}
        </span>
        <span className="shrink-0">Click to copy</span>
      </div>
    </div>
  );
}
