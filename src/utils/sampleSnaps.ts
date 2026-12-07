export type DayFilter = 'today' | 'yesterday';

export interface SnapItem {
  id: string;
  name: string;
  lastModified: number;
  sizeBytes: number;
  width: number;
  height: number;
  url: string;
  file?: File;
  isSample?: boolean;
}

export function isSameLocalDay(timestamp: number, targetDate: Date): boolean {
  const d = new Date(timestamp);
  return (
    d.getFullYear() === targetDate.getFullYear() &&
    d.getMonth() === targetDate.getMonth() &&
    d.getDate() === targetDate.getDate()
  );
}

export function isToday(timestamp: number, now = new Date()): boolean {
  return isSameLocalDay(timestamp, now);
}

export function isYesterday(timestamp: number, now = new Date()): boolean {
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  return isSameLocalDay(timestamp, y);
}

export function formatClockTime(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatRelativeTime(timestamp: number, nowMs = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((nowMs - timestamp) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 4 && isToday(timestamp, new Date(nowMs))) {
    return `${diffHr}h ago`;
  }
  return formatClockTime(timestamp);
}

export function formatPrimaryTimeLine(timestamp: number, nowMs = Date.now()): string {
  const clock = formatClockTime(timestamp);
  const nowDate = new Date(nowMs);
  if (isToday(timestamp, nowDate)) {
    const diffSec = Math.max(0, Math.floor((nowMs - timestamp) / 1000));
    if (diffSec < 60) return `Just now · ${clock}`;
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m ago · ${clock}`;
    const diffHr = Math.floor(diffMin / 60);
    return `${diffHr}h ago · ${clock}`;
  }
  if (isYesterday(timestamp, nowDate)) {
    return `Yesterday · ${clock}`;
  }
  return clock;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

type SampleTheme = 'analytics' | 'vscode' | 'figma' | 'linear' | 'apidocs' | 'prdiff' | 'billing';

function renderSampleCanvas(kind: SampleTheme, width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const isDark = kind === 'vscode' || kind === 'prdiff';
  ctx.fillStyle = isDark ? '#0f1218' : '#f8fafc';
  ctx.fillRect(0, 0, width, height);

  // Subtle macOS window bar
  ctx.fillStyle = isDark ? '#171b24' : '#ffffff';
  ctx.fillRect(0, 0, width, 44);
  ctx.fillStyle = isDark ? '#232836' : '#e2e8f0';
  ctx.fillRect(0, 44, width, 1);

  const dots = ['#ef4444', '#f59e0b', '#22c55e'];
  dots.forEach((color, idx) => {
    ctx.beginPath();
    ctx.arc(24 + idx * 18, 22, 5.5, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  });

  if (kind === 'analytics') {
    // Sidebar
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 45, 210, height - 45);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(210, 45, 1, height - 45);

    ['Overview', 'Revenue', 'Cohorts', 'Retention', 'Exports'].forEach((label, i) => {
      if (i === 1) {
        drawRoundedRect(ctx, 16, 72 + i * 42, 178, 34, 8);
        ctx.fillStyle = '#eef2ff';
        ctx.fill();
      }
      ctx.fillStyle = i === 1 ? '#4338ca' : '#64748b';
      ctx.font = '600 15px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText(label, 32, 94 + i * 42);
    });

    // Header
    ctx.fillStyle = '#0f172a';
    ctx.font = '700 24px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText('Revenue Analytics', 248, 92);

    // 3 Metric cards
    const metrics = [
      { label: 'Net MRR', val: '$142,840', delta: '+14.2%' },
      { label: 'Active Workspaces', val: '1,284', delta: '+6.8%' },
      { label: 'Net Churn', val: '1.4%', delta: '-0.3%' },
    ];
    metrics.forEach((m, i) => {
      const cx = 248 + i * 320;
      drawRoundedRect(ctx, cx, 120, 296, 112, 12);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = '#64748b';
      ctx.font = '500 14px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText(m.label, cx + 22, 152);

      ctx.fillStyle = '#0f172a';
      ctx.font = '700 30px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText(m.val, cx + 22, 194);

      ctx.fillStyle = '#16a34a';
      ctx.font = '600 14px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText(m.delta, cx + 215, 194);
    });

    // Chart area
    drawRoundedRect(ctx, 248, 256, 936, 440, 14);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#e2e8f0';
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    ctx.font = '600 18px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText('Monthly Recurring Revenue', 278, 298);

    // Gridlines
    for (let g = 0; g < 4; g++) {
      const gy = 350 + g * 80;
      ctx.strokeStyle = '#f1f5f9';
      ctx.beginPath();
      ctx.moveTo(278, gy);
      ctx.lineTo(1148, gy);
      ctx.stroke();
    }

    // Trendline
    const pts = [590, 560, 540, 510, 495, 450, 425, 385, 365, 345];
    const grad = ctx.createLinearGradient(0, 345, 0, 630);
    grad.addColorStop(0, 'rgba(79, 70, 229, 0.22)');
    grad.addColorStop(1, 'rgba(79, 70, 229, 0.0)');

    ctx.beginPath();
    pts.forEach((py, idx) => {
      const px = 290 + idx * 94;
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.strokeStyle = '#4f46e5';
    ctx.lineWidth = 3.5;
    ctx.stroke();

    ctx.lineTo(290 + (pts.length - 1) * 94, 630);
    ctx.lineTo(290, 630);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();
  } else if (kind === 'vscode') {
    // Explorer
    ctx.fillStyle = '#141821';
    ctx.fillRect(0, 45, 240, height - 45);
    ctx.fillStyle = '#222836';
    ctx.fillRect(240, 45, 1, height - 45);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 13px monospace';
    ctx.fillText('SNAPTRAY-APP', 22, 82);
    const files = ['src/', '  hooks/', '    useFolderSync.ts', '    useClipboard.ts', '  components/', '    TrayDrawer.tsx', '  App.tsx', 'package.json'];
    files.forEach((f, i) => {
      if (i === 2) {
        ctx.fillStyle = '#1e2638';
        ctx.fillRect(0, 98 + i * 32, 240, 30);
      }
      ctx.fillStyle = i === 2 ? '#e2e8f0' : '#64748b';
      ctx.font = '400 14px monospace';
      ctx.fillText(f, 20, 118 + i * 32);
    });

    // Code lines
    const lines = [
      { num: ' 1', text: "import { useEffect, useState } from 'react';", color: '#c084fc' },
      { num: ' 2', text: "import type { SnapItem } from '../types';", color: '#c084fc' },
      { num: ' 3', text: '', color: '#94a3b8' },
      { num: ' 4', text: 'export function useFolderSync(dirHandle: FileSystemDirectoryHandle | null) {', color: '#60a5fa' },
      { num: ' 5', text: '  const [snaps, setSnaps] = useState<SnapItem[]>([]);', color: '#e2e8f0' },
      { num: ' 6', text: '', color: '#94a3b8' },
      { num: ' 7', text: '  useEffect(() => {', color: '#f472b6' },
      { num: ' 8', text: '    if (!dirHandle) return;', color: '#e2e8f0' },
      { num: ' 9', text: '    const scan = async () => {', color: '#38bdf8' },
      { num: '10', text: '      const next = await readRecentScreenshots(dirHandle);', color: '#a7f3d0' },
      { num: '11', text: '      setSnaps(next.sort((a, b) => b.lastModified - a.lastModified));', color: '#e2e8f0' },
      { num: '12', text: '    };', color: '#38bdf8' },
      { num: '13', text: '    scan();', color: '#fbbf24' },
      { num: '14', text: '    const timer = window.setInterval(scan, 2500);', color: '#fbbf24' },
      { num: '15', text: '    return () => window.clearInterval(timer);', color: '#c084fc' },
      { num: '16', text: '  }, [dirHandle]);', color: '#f472b6' },
      { num: '17', text: '  return snaps;', color: '#60a5fa' },
      { num: '18', text: '}', color: '#60a5fa' },
    ];
    lines.forEach((l, i) => {
      const ly = 96 + i * 26;
      ctx.fillStyle = '#475569';
      ctx.font = '400 14px monospace';
      ctx.fillText(l.num, 265, ly);
      ctx.fillStyle = l.color;
      ctx.font = '400 15px monospace';
      ctx.fillText(l.text, 310, ly);
    });

    // Terminal panel
    ctx.fillStyle = '#0b0e14';
    ctx.fillRect(241, 560, width - 241, height - 560);
    ctx.fillStyle = '#222836';
    ctx.fillRect(241, 560, width - 241, 1);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 13px monospace';
    ctx.fillText('TERMINAL', 270, 592);
    ctx.fillStyle = '#4ade80';
    ctx.font = '400 14px monospace';
    ctx.fillText('✓ vite v8.3.0 built 34 modules in 412ms', 270, 632);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText('✓ 0 TypeScript errors · ready on localhost:3000', 270, 662);
  } else if (kind === 'figma') {
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(0, 45, width, height - 45);
    // Right inspector
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(width - 260, 45, 260, height - 45);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(width - 260, 45, 1, height - 45);

    ctx.fillStyle = '#0f172a';
    ctx.font = '600 15px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText('Component Tokens', width - 236, 86);
    ['#4F46E5', '#0F172A', '#16A34A', '#F8FAFC'].forEach((swatch, idx) => {
      drawRoundedRect(ctx, width - 236, 114 + idx * 54, 34, 34, 8);
      ctx.fillStyle = swatch;
      ctx.fill();
      ctx.strokeStyle = '#cbd5e1';
      ctx.stroke();
      ctx.fillStyle = '#334155';
      ctx.font = '500 14px monospace';
      ctx.fillText(swatch, width - 190, 136 + idx * 54);
    });

    // Two mobile frames on canvas
    [120, 510].forEach((fx, idx) => {
      drawRoundedRect(ctx, fx, 95, 310, 580, 28);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#0f172a';
      ctx.font = '700 20px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText(idx === 0 ? 'Order Summary' : 'Payment Method', fx + 28, 152);

      for (let r = 0; r < 3; r++) {
        drawRoundedRect(ctx, fx + 28, 185 + r * 86, 254, 68, 12);
        ctx.fillStyle = '#f8fafc';
        ctx.fill();
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      drawRoundedRect(ctx, fx + 28, 578, 254, 52, 12);
      ctx.fillStyle = '#4f46e5';
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '600 16px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText(idx === 0 ? 'Continue ($84.00)' : 'Confirm Pay', fx + 82, 610);
    });

    // Redline guide
    ctx.strokeStyle = '#ef4444';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(430, 360);
    ctx.lineTo(510, 360);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#ef4444';
    ctx.font = '600 13px monospace';
    ctx.fillText('80px', 454, 350);
  } else if (kind === 'linear') {
    ctx.fillStyle = '#0f172a';
    ctx.font = '700 22px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText('Cycle 18 · Core Tray Polish', 48, 96);

    const cols = [
      { title: 'Backlog', count: '4', items: ['ENG-214 Add keyboard nav', 'ENG-219 PNG compression opt'] },
      { title: 'In Progress', count: '3', items: ['ENG-208 Document PiP dock', 'ENG-210 Directory auto-poll'] },
      { title: 'Done', count: '6', items: ['ENG-201 Clipboard PNG copy', 'ENG-204 Today date filter'] },
    ];

    cols.forEach((col, ci) => {
      const x = 48 + ci * 396;
      drawRoundedRect(ctx, x, 130, 368, 540, 12);
      ctx.fillStyle = '#f1f5f9';
      ctx.fill();

      ctx.fillStyle = '#0f172a';
      ctx.font = '600 16px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText(`${col.title}  ${col.count}`, x + 20, 168);

      col.items.forEach((it, ii) => {
        drawRoundedRect(ctx, x + 16, 194 + ii * 116, 336, 98, 10);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = '#64748b';
        ctx.font = '500 13px monospace';
        ctx.fillText(it.split(' ')[0], x + 34, 224 + ii * 116);

        ctx.fillStyle = '#0f172a';
        ctx.font = '600 16px -apple-system, BlinkMacSystemFont, sans-serif';
        ctx.fillText(it.split(' ').slice(1).join(' '), x + 34, 256 + ii * 116);
      });
    });
  } else if (kind === 'apidocs') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 45, 250, height - 45);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(250, 45, 1, height - 45);

    ['Introduction', 'Authentication', 'POST /v2/snapshots', 'GET /v2/exports', 'Webhooks'].forEach((item, i) => {
      ctx.fillStyle = i === 2 ? '#4f46e5' : '#475569';
      ctx.font = i === 2 ? '600 15px -apple-system, BlinkMacSystemFont, sans-serif' : '400 15px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText(item, 28, 98 + i * 40);
    });

    ctx.fillStyle = '#0f172a';
    ctx.font = '700 26px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText('Create Snapshot Export', 290, 100);

    drawRoundedRect(ctx, 290, 126, 440, 42, 8);
    ctx.fillStyle = '#f1f5f9';
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.font = '600 14px monospace';
    ctx.fillText('POST  https://api.example.com/v2/snapshots', 308, 152);

    // Dark JSON panel
    drawRoundedRect(ctx, 770, 90, 450, 420, 14);
    ctx.fillStyle = '#0f172a';
    ctx.fill();

    const json = [
      '{',
      '  "id": "snap_01JFB8K92M",',
      '  "status": "ready",',
      '  "format": "image/png",',
      '  "dimensions": { "w": 1440, "h": 900 },',
      '  "createdAt": "2026-12-07T14:15:00Z"',
      '}',
    ];
    json.forEach((line, i) => {
      ctx.fillStyle = i === 2 ? '#4ade80' : '#e2e8f0';
      ctx.font = '400 15px monospace';
      ctx.fillText(line, 798, 145 + i * 32);
    });
  } else if (kind === 'prdiff') {
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '700 22px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText('PR #418 · Support PNG ClipboardItem fallback', 44, 96);

    const diffLines = [
      { bg: 'transparent', fg: '#94a3b8', txt: '  const copyToClipboard = async (snap: SnapItem) => {' },
      { bg: 'rgba(239, 68, 68, 0.18)', fg: '#fca5a5', txt: '-   await navigator.clipboard.writeText(snap.url);' },
      { bg: 'rgba(34, 197, 94, 0.18)', fg: '#86efac', txt: '+   const pngBlob = await convertToPngBlob(snap.url);' },
      { bg: 'rgba(34, 197, 94, 0.18)', fg: '#86efac', txt: "+   await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);" },
      { bg: 'transparent', fg: '#94a3b8', txt: '    setCopiedId(snap.id);' },
      { bg: 'transparent', fg: '#94a3b8', txt: '  };' },
    ];
    diffLines.forEach((d, i) => {
      const y = 140 + i * 38;
      if (d.bg !== 'transparent') {
        ctx.fillStyle = d.bg;
        ctx.fillRect(44, y - 24, width - 88, 34);
      }
      ctx.fillStyle = d.fg;
      ctx.font = '400 16px monospace';
      ctx.fillText(d.txt, 60, y);
    });
  } else {
    // billing
    ctx.fillStyle = '#0f172a';
    ctx.font = '700 24px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText('Infrastructure Usage · December', 48, 98);

    const bars = [
      { name: 'Compute Workers', pct: 0.78, cost: '$412.00' },
      { name: 'Edge Storage', pct: 0.44, cost: '$128.40' },
      { name: 'Bandwidth Egress', pct: 0.29, cost: '$64.20' },
    ];
    bars.forEach((b, i) => {
      const y = 160 + i * 110;
      ctx.fillStyle = '#334155';
      ctx.font = '600 16px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText(b.name, 48, y);
      ctx.fillText(b.cost, width - 140, y);

      drawRoundedRect(ctx, 48, y + 18, width - 96, 22, 8);
      ctx.fillStyle = '#e2e8f0';
      ctx.fill();

      drawRoundedRect(ctx, 48, y + 18, (width - 96) * b.pct, 22, 8);
      ctx.fillStyle = '#4f46e5';
      ctx.fill();
    });
  }

  return canvas;
}

export function createSampleScreenshots(): SnapItem[] {
  const now = Date.now();
  const nowDate = new Date(now);
  const startOfToday = new Date(
    nowDate.getFullYear(),
    nowDate.getMonth(),
    nowDate.getDate(),
    0,
    0,
    0,
    0
  ).getTime();

  const todayStamp = (offsetMs: number, fallbackMinuteOffset: number) => {
    const candidate = now - offsetMs;
    if (candidate >= startOfToday) return candidate;
    return Math.max(startOfToday + 60 * 1000, now - fallbackMinuteOffset * 60 * 1000);
  };

  const yesterdayAt = (hour: number, minute: number) => {
    const d = new Date(nowDate);
    d.setDate(nowDate.getDate() - 1);
    d.setHours(hour, minute, 0, 0);
    return d.getTime();
  };

  const min = 60 * 1000;
  const hr = 60 * min;

  const specs: Array<{
    id: string;
    name: string;
    timestamp: number;
    width: number;
    height: number;
    sizeBytes: number;
    kind: SampleTheme;
  }> = [
    {
      id: 'sample-1',
      name: 'Screenshot 2026-12-07 at 3.14 PM.png',
      timestamp: todayStamp(25 * 1000, 1),
      width: 1440,
      height: 900,
      sizeBytes: 428 * 1024,
      kind: 'analytics',
    },
    {
      id: 'sample-2',
      name: 'Screenshot 2026-12-07 at 3.08 PM.png',
      timestamp: todayStamp(6 * min, 6),
      width: 1280,
      height: 800,
      sizeBytes: 312 * 1024,
      kind: 'vscode',
    },
    {
      id: 'sample-3',
      name: 'Screenshot 2026-12-07 at 2.42 PM.png',
      timestamp: todayStamp(32 * min, 18),
      width: 1440,
      height: 900,
      sizeBytes: 518 * 1024,
      kind: 'figma',
    },
    {
      id: 'sample-4',
      name: 'Screenshot 2026-12-07 at 1.50 PM.png',
      timestamp: todayStamp(1 * hr + 24 * min, 42),
      width: 1280,
      height: 800,
      sizeBytes: 264 * 1024,
      kind: 'linear',
    },
    {
      id: 'sample-5',
      name: 'Screenshot 2026-12-07 at 11.20 AM.png',
      timestamp: todayStamp(3 * hr + 54 * min, 95),
      width: 1280,
      height: 800,
      sizeBytes: 349 * 1024,
      kind: 'apidocs',
    },
    {
      id: 'sample-6',
      name: 'Screenshot 2026-12-06 at 5.45 PM.png',
      timestamp: yesterdayAt(17, 45),
      width: 1280,
      height: 800,
      sizeBytes: 215 * 1024,
      kind: 'prdiff',
    },
    {
      id: 'sample-7',
      name: 'Screenshot 2026-12-06 at 11.12 AM.png',
      timestamp: yesterdayAt(11, 12),
      width: 1280,
      height: 800,
      sizeBytes: 189 * 1024,
      kind: 'billing',
    },
  ];

function dataUrlToPngFile(dataUrl: string, filename: string, lastModified: number): File | undefined {
  try {
    const parts = dataUrl.split(',');
    if (parts.length < 2) return undefined;
    const binary = atob(parts[1]);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new File([bytes], filename, { type: 'image/png', lastModified });
  } catch {
    return undefined;
  }
}

  return specs.map((spec) => {
    const canvas = renderSampleCanvas(spec.kind, 1280, 800);
    const dataUrl = canvas.toDataURL('image/png');
    const file = dataUrlToPngFile(dataUrl, spec.name, spec.timestamp);
    return {
      id: spec.id,
      name: spec.name,
      lastModified: spec.timestamp,
      sizeBytes: file?.size ?? spec.sizeBytes,
      width: spec.width,
      height: spec.height,
      url: dataUrl,
      file,
      isSample: true,
    };
  });
}
