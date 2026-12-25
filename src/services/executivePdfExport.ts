import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { StoreSettings } from '../types';
import {
  formatPctId,
  getExecutivePdfFilename,
  type ActionStep,
  type ExecutiveAnalysis,
  type HealthPillar,
} from '../utils/executiveAnalytics';
import { formatRp } from '../utils/format';

// Explicit Hex Brand Palette (safe for jsPDF & HTML5 Canvas, zero oklch)
const C = {
  maroonDeep: '#881337',
  crimson: '#B91C1C',
  crimsonSoft: '#FEF2F2',
  crimsonBorder: '#FECACA',
  gold: '#F59E0B',
  goldBright: '#FBBF24',
  goldSoft: '#FFFBEB',
  goldBorder: '#FDE68A',
  goldText: '#92400E',
  cream: '#FFFBF2',
  creamDark: '#F3EBDD',
  border: '#E7DCCB',
  white: '#FFFFFF',
  espresso: '#1F120D',
  muted: '#6B574C',
  emerald: '#15803D',
  emeraldSoft: '#F0FDF4',
  emeraldBorder: '#BBF7D0',
  blue: '#1D4ED8',
  blueSoft: '#EFF6FF',
  amber: '#D97706',
  amberSoft: '#FFFBEB',
  amberBorder: '#FDE68A',
  slate: '#64748B',
  slateSoft: '#F8FAFC',
  slateBorder: '#CBD5E1',
  track: '#E5DCCE',
  hppBrown: '#8C6239',
};

const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN = 14;
const CONTENT_W = PAGE_W - MARGIN * 2; // 182mm
const SAFE_BOTTOM = PAGE_H - 17; // leaves room for footer at PAGE_H - 12.5

type RgbTuple = [number, number, number];

function rgb(hex: string): RgbTuple {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// Built-in jsPDF Helvetica uses WinAnsi encoding; normalize rare Unicode symbols
function pdfText(value: string | number | null | undefined): string {
  return String(value ?? '')
    .replace(/≥/g, '>=')
    .replace(/≤/g, '<=')
    .replace(/≠/g, '!=')
    .replace(/→/g, '->')
    .replace(/−/g, '-')
    .replace(/×/g, 'x')
    .replace(/✓/g, 'OK');
}

function formatCompactRp(val: number): string {
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (abs >= 1_000_000) {
    const num = abs / 1_000_000;
    return `${sign}${num >= 10 ? num.toFixed(0) : num.toFixed(1).replace('.', ',')}jt`;
  }
  if (abs >= 1_000) {
    return `${sign}${Math.round(abs / 1_000)}rb`;
  }
  return `${sign}${Math.round(abs)}`;
}

function toneHex(tone: HealthPillar['tone']): string {
  if (tone === 'emerald') return C.emerald;
  if (tone === 'amber') return C.amber;
  if (tone === 'crimson') return C.crimson;
  return C.slate;
}

function toneSoftHex(tone: HealthPillar['tone']): string {
  if (tone === 'emerald') return C.emeraldSoft;
  if (tone === 'amber') return C.amberSoft;
  if (tone === 'crimson') return C.crimsonSoft;
  return C.slateSoft;
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function createCanvas3x(logicalW: number, logicalH: number, bg = C.white) {
  const scale = 3; // crisp 3x DPI anti-blur
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(logicalW * scale);
  canvas.height = Math.round(logicalH * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Tidak dapat menyiapkan kanvas grafik PDF.');
  }
  ctx.scale(scale, scale);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, logicalW, logicalH);
  return { canvas, ctx, w: logicalW, h: logicalH };
}

// ============================================================================
// 3x DPI OFFSCREEN CANVAS INFOGRAPHIC RENDERERS
// ============================================================================

function renderScoreRingCanvas(
  score: number,
  status: ExecutiveAnalysis['healthStatus'],
  bg: string
): string {
  const { canvas, ctx, w, h } = createCanvas3x(120, 120, bg);
  const cx = w / 2;
  const cy = h / 2;
  const r = 46;
  const lw = 11;

  const accent =
    status === 'OPTIMAL'
      ? C.emerald
      : status === 'WARNING'
        ? C.amber
        : status === 'CRITICAL'
          ? C.crimson
          : C.slate;

  // Base track ring
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = lw;
  ctx.stroke();

  // Value arc
  if (status !== 'EMPTY' && score > 0) {
    const start = -Math.PI / 2;
    const end = start + (Math.min(100, Math.max(0, score)) / 100) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, start, end);
    ctx.strokeStyle = accent;
    ctx.lineWidth = lw;
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  // Center labels
  ctx.textAlign = 'center';
  ctx.fillStyle = C.muted;
  ctx.font = 'bold 9px Arial, sans-serif';
  ctx.fillText('SKOR', cx, cy - 16);

  ctx.fillStyle = accent;
  ctx.font = 'bold 31px Arial, sans-serif';
  ctx.fillText(status === 'EMPTY' ? '--' : String(score), cx, cy + 11);

  ctx.fillStyle = C.muted;
  ctx.font = 'bold 10px Arial, sans-serif';
  ctx.fillText('dari 100', cx, cy + 25);

  return canvas.toDataURL('image/png');
}

function renderRp10kTripleDonutCanvas(analysis: ExecutiveAnalysis): string {
  const { canvas, ctx, w, h } = createCanvas3x(460, 162, C.white);
  const b = analysis.per10kBreakdown;

  const rings = [
    {
      title: 'Modal Bahan (HPP)',
      pct: Math.max(0, b.hppPct),
      displayPct: formatPctId(b.hppPct),
      amountLabel: formatRp(b.hppAmount),
      color: C.hppBrown,
      pillBg: '#F5EDE4',
    },
    {
      title: 'Biaya Harian (Opex)',
      pct: Math.max(0, b.opexPct),
      displayPct: formatPctId(b.opexPct),
      amountLabel: formatRp(b.opexAmount),
      color: C.amber,
      pillBg: C.amberSoft,
    },
    {
      title: 'Untung Bersih',
      pct: Math.max(0, b.netProfitPct),
      displayPct: formatPctId(b.netProfitPct),
      amountLabel: formatRp(b.netProfitAmount),
      color: b.netProfitAmount < 0 ? C.crimson : C.emerald,
      pillBg: b.netProfitAmount < 0 ? C.crimsonSoft : C.emeraldSoft,
    },
  ];

  const colW = w / 3;
  rings.forEach((ring, idx) => {
    const cx = colW * idx + colW / 2;
    const cy = 62;
    const r = 40;
    const lw = 10;

    // Background track
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = '#EFE7DA';
    ctx.lineWidth = lw;
    ctx.stroke();

    // Active arc
    const clampedPct = Math.min(100, Math.max(0, ring.pct));
    if (analysis.omzetBersih > 0 && clampedPct > 0) {
      const start = -Math.PI / 2;
      const end = start + (clampedPct / 100) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(cx, cy, r, start, end);
      ctx.strokeStyle = ring.color;
      ctx.lineWidth = lw;
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    // Center percentage
    ctx.textAlign = 'center';
    ctx.fillStyle = ring.color;
    ctx.font = 'bold 17px Arial, sans-serif';
    ctx.fillText(ring.displayPct, cx, cy + 5);

    ctx.fillStyle = C.muted;
    ctx.font = 'bold 8.5px Arial, sans-serif';
    ctx.fillText('dari omzet', cx, cy + 17);

    // Pill below donut showing nominal out of Rp 10.000
    const pillW = 112;
    const pillH = 22;
    ctx.fillStyle = ring.pillBg;
    roundRectPath(ctx, cx - pillW / 2, 114, pillW, pillH, 11);
    ctx.fill();

    ctx.fillStyle = ring.color;
    ctx.font = 'bold 10.5px Arial, sans-serif';
    ctx.fillText(`${ring.amountLabel} / 10rb`, cx, 128.5);

    // Title
    ctx.fillStyle = C.espresso;
    ctx.font = 'bold 11px Arial, sans-serif';
    ctx.fillText(ring.title, cx, 151);
  });

  return canvas.toDataURL('image/png');
}

function renderTrendChartCanvas(analysis: ExecutiveAnalysis): string {
  const { canvas, ctx, w, h } = createCanvas3x(760, 272, C.white);
  const series = analysis.trendSeries;

  const granLabel =
    analysis.bounds.trendGranularity === 'hour'
      ? 'Per Jam (WIB)'
      : analysis.bounds.trendGranularity === 'month'
        ? 'Per Bulan'
        : 'Per Hari';

  ctx.fillStyle = C.espresso;
  ctx.font = 'bold 13.5px Arial, sans-serif';
  ctx.fillText(`Tren Uang Penjualan vs Untung Bersih (${granLabel})`, 18, 24);

  // Legend
  ctx.font = 'bold 10.5px Arial, sans-serif';
  ctx.fillStyle = C.crimson;
  roundRectPath(ctx, w - 245, 13, 11, 11, 2.5);
  ctx.fill();
  ctx.fillStyle = C.muted;
  ctx.fillText('Penjualan Bersih', w - 230, 22);

  ctx.fillStyle = C.emerald;
  roundRectPath(ctx, w - 122, 13, 11, 11, 2.5);
  ctx.fill();
  ctx.fillStyle = C.muted;
  ctx.fillText('Untung Bersih', w - 107, 22);

  if (series.length === 0) {
    ctx.strokeStyle = C.border;
    ctx.setLineDash([5, 5]);
    ctx.strokeRect(20, 44, w - 40, h - 66);
    ctx.setLineDash([]);
    ctx.fillStyle = C.muted;
    ctx.font = '12.5px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Belum ada data transaksi untuk menampilkan grafik tren.', w / 2, h / 2 + 10);
    return canvas.toDataURL('image/png');
  }

  const padL = 62;
  const padR = 20;
  const padT = 50;
  const padB = 38;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const maxVal = Math.max(1, ...series.map((s) => Math.max(s.omzet, s.labaBersih, 0)));
  const minVal = Math.min(0, ...series.map((s) => s.labaBersih));
  const niceMax = maxVal * 1.22;
  const niceMin = minVal < 0 ? minVal * 1.18 : 0;
  const span = Math.max(1, niceMax - niceMin);

  const yOf = (val: number) => padT + ((niceMax - val) / span) * plotH;
  const zeroY = yOf(0);

  // Horizontal gridlines
  ctx.font = '10px Arial, sans-serif';
  ctx.textAlign = 'right';
  const steps = 4;
  for (let i = 0; i <= steps; i++) {
    const val = niceMin + (span * i) / steps;
    const y = yOf(val);
    ctx.strokeStyle = '#EFE7DA';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(w - padR, y);
    ctx.stroke();

    ctx.fillStyle = C.muted;
    ctx.fillText(formatCompactRp(val), padL - 8, y + 3.5);
  }

  // Zero line
  ctx.strokeStyle = '#C9BBA8';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(padL, zeroY);
  ctx.lineTo(w - padR, zeroY);
  ctx.stroke();

  const groupW = plotW / series.length;
  const barGap = series.length > 18 ? 1.5 : 3.5;
  const innerPad = Math.max(3, groupW * 0.16);
  const barW = Math.max(3, Math.min(26, (groupW - innerPad * 2 - barGap) / 2));
  const showAllBarLabels = series.length <= 10;
  const peakIdx = series.reduce(
    (best, cur, idx, arr) => (cur.omzet > arr[best].omzet ? idx : best),
    0
  );
  const xLabelStep =
    series.length > 20 ? Math.ceil(series.length / 10) : series.length > 12 ? 2 : 1;

  ctx.textAlign = 'center';
  series.forEach((pt, idx) => {
    const cx = padL + groupW * idx + groupW / 2;

    // Omzet bar
    const omzTop = yOf(Math.max(0, pt.omzet));
    const omzH = Math.max(0, zeroY - omzTop);
    if (omzH > 0.5) {
      ctx.fillStyle = C.crimson;
      roundRectPath(ctx, cx - barGap / 2 - barW, omzTop, barW, omzH, Math.min(4, barW / 2));
      ctx.fill();
    }

    // Laba bar
    const isNeg = pt.labaBersih < 0;
    const labaY1 = isNeg ? zeroY : yOf(pt.labaBersih);
    const labaH = Math.abs(yOf(pt.labaBersih) - zeroY);
    if (labaH > 0.5) {
      ctx.fillStyle = isNeg ? C.amber : C.emerald;
      roundRectPath(ctx, cx + barGap / 2, labaY1, barW, labaH, Math.min(4, barW / 2));
      ctx.fill();
    }

    // Direct numeric labels above bars (all if <=10 buckets, otherwise peak only)
    if (showAllBarLabels || idx === peakIdx) {
      if (pt.omzet > 0) {
        ctx.fillStyle = C.maroonDeep;
        ctx.font = 'bold 9px Arial, sans-serif';
        ctx.fillText(formatCompactRp(pt.omzet), cx - barGap / 2 - barW / 2, omzTop - 5);
      }
      if (pt.labaBersih !== 0) {
        ctx.fillStyle = isNeg ? C.amber : C.emerald;
        ctx.font = 'bold 9px Arial, sans-serif';
        const lblY = isNeg ? labaY1 + labaH + 11 : labaY1 - 5;
        ctx.fillText(formatCompactRp(pt.labaBersih), cx + barGap / 2 + barW / 2, lblY);
      }
    }

    // X-axis label
    if (idx % xLabelStep === 0 || idx === series.length - 1) {
      ctx.fillStyle = C.muted;
      ctx.font = '10px Arial, sans-serif';
      ctx.fillText(pt.label, cx, h - 14);
    }
  });

  return canvas.toDataURL('image/png');
}

function renderPaymentDonutCanvas(analysis: ExecutiveAnalysis): string {
  const { canvas, ctx, w, h } = createCanvas3x(380, 230, C.white);

  ctx.fillStyle = C.espresso;
  ctx.font = 'bold 13.5px Arial, sans-serif';
  ctx.fillText('Cara Pelanggan Membayar', 16, 24);
  ctx.fillStyle = C.muted;
  ctx.font = '10px Arial, sans-serif';
  ctx.fillText('Basis seragam: % dari Total Omzet Bersih', 16, 39);

  const items = analysis.paymentItems;
  const total = analysis.omzetBersih;
  const cx = 92;
  const cy = 134;
  const outerR = 64;
  const innerR = 38;

  if (total <= 0) {
    ctx.beginPath();
    ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
    ctx.arc(cx, cy, innerR, 0, Math.PI * 2, true);
    ctx.fillStyle = C.creamDark;
    ctx.fill();
    ctx.fillStyle = C.muted;
    ctx.textAlign = 'center';
    ctx.font = 'bold 12px Arial, sans-serif';
    ctx.fillText('Rp 0', cx, cy + 4);
    ctx.textAlign = 'left';
    ctx.font = '11px Arial, sans-serif';
    ctx.fillText('Belum ada transaksi.', 178, 134);
    return canvas.toDataURL('image/png');
  }

  let startAngle = -Math.PI / 2;
  for (const item of items) {
    if (item.amount <= 0) continue;
    const angle = (item.amount / total) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(cx, cy, outerR, startAngle, startAngle + angle);
    ctx.arc(cx, cy, innerR, startAngle + angle, startAngle, true);
    ctx.closePath();
    ctx.fillStyle = item.color;
    ctx.fill();
    startAngle += angle;
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = C.muted;
  ctx.font = 'bold 9px Arial, sans-serif';
  ctx.fillText('TOTAL OMZET', cx, cy - 5);
  ctx.fillStyle = C.espresso;
  ctx.font = 'bold 13px Arial, sans-serif';
  ctx.fillText(formatCompactRp(total), cx, cy + 12);

  // Legend on right (dynamically adjusts spacing if Transfer is shown)
  ctx.textAlign = 'left';
  const rowStep = items.length >= 4 ? 38 : 48;
  let ly = items.length >= 4 ? 76 : 86;
  for (const item of items) {
    ctx.fillStyle = item.color;
    roundRectPath(ctx, 178, ly - 9, 11, 11, 3);
    ctx.fill();

    ctx.fillStyle = C.espresso;
    ctx.font = 'bold 12px Arial, sans-serif';
    ctx.fillText(`${item.label}  (${formatPctId(item.pct)})`, 196, ly + 1);

    ctx.fillStyle = C.muted;
    ctx.font = '10.5px Arial, sans-serif';
    ctx.fillText(`${formatRp(item.amount)}  ·  ${item.count} trx`, 196, ly + 17);
    ly += rowStep;
  }

  return canvas.toDataURL('image/png');
}

function renderPeakHoursCanvas(analysis: ExecutiveAnalysis): string {
  const { canvas, ctx, w, h } = createCanvas3x(380, 230, C.white);

  ctx.fillStyle = C.espresso;
  ctx.font = 'bold 13.5px Arial, sans-serif';
  ctx.fillText('Jam Paling Ramai Pelanggan (WIB)', 16, 24);

  const activeHours = analysis.hourlyStats.filter((x) => x.txCount > 0);
  if (activeHours.length === 0) {
    ctx.strokeStyle = C.border;
    ctx.setLineDash([4, 4]);
    ctx.strokeRect(16, 46, w - 32, h - 64);
    ctx.setLineDash([]);
    ctx.fillStyle = C.muted;
    ctx.font = '11.5px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Belum ada data jam transaksi.', w / 2, h / 2 + 12);
    return canvas.toDataURL('image/png');
  }

  // Legend
  ctx.fillStyle = C.crimson;
  roundRectPath(ctx, 16, 33, 9, 9, 2);
  ctx.fill();
  ctx.fillStyle = C.muted;
  ctx.font = '10px Arial, sans-serif';
  ctx.fillText('Top 3 Jam Sibuk', 29, 41);

  ctx.fillStyle = C.gold;
  roundRectPath(ctx, 128, 33, 9, 9, 2);
  ctx.fill();
  ctx.fillStyle = C.muted;
  ctx.fillText('Jam Aktif Lainnya', 141, 41);

  const peakSet = new Set(analysis.top3PeakHours.map((p) => p.hour));
  const minActive = Math.min(...activeHours.map((x) => x.hour));
  const maxActive = Math.max(...activeHours.map((x) => x.hour));
  let startH = Math.max(0, minActive - 1);
  let endH = Math.min(23, maxActive + 1);
  if (endH - startH + 1 < 8) {
    endH = Math.min(23, startH + 7);
    if (endH - startH + 1 < 8) startH = Math.max(0, endH - 7);
  }
  const slice = analysis.hourlyStats.slice(startH, endH + 1);

  const padL = 32;
  const padR = 16;
  const padT = 58;
  const padB = 34;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const maxTx = Math.max(1, ...slice.map((s) => s.txCount));

  // Horizontal grid
  ctx.textAlign = 'right';
  ctx.font = '9.5px Arial, sans-serif';
  for (let i = 0; i <= 2; i++) {
    const val = (maxTx * i) / 2;
    const y = padT + plotH - (val / maxTx) * plotH;
    ctx.strokeStyle = '#EFE7DA';
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(w - padR, y);
    ctx.stroke();

    ctx.fillStyle = C.muted;
    ctx.fillText(String(Math.round(val)), padL - 6, y + 3);
  }

  const slotW = plotW / slice.length;
  const barW = Math.max(6, Math.min(22, slotW * 0.64));
  const labelEvery = slice.length > 14 ? 3 : slice.length > 10 ? 2 : 1;

  ctx.textAlign = 'center';
  slice.forEach((s, idx) => {
    const cx = padL + slotW * idx + slotW / 2;
    const barH = (s.txCount / maxTx) * plotH;
    const y = padT + plotH - barH;
    const isPeak = peakSet.has(s.hour) && s.txCount > 0;

    if (barH > 0.5) {
      ctx.fillStyle = isPeak ? C.crimson : C.gold;
      roundRectPath(ctx, cx - barW / 2, y, barW, barH, Math.min(3.5, barW / 2));
      ctx.fill();

      if (isPeak) {
        ctx.fillStyle = C.crimson;
        ctx.font = 'bold 10px Arial, sans-serif';
        ctx.fillText(`${s.txCount}`, cx, y - 5);
      }
    }

    if (idx % labelEvery === 0 || idx === slice.length - 1) {
      ctx.fillStyle = C.muted;
      ctx.font = '9.5px Arial, sans-serif';
      ctx.fillText(`${String(s.hour).padStart(2, '0')}:00`, cx, h - 13);
    }
  });

  return canvas.toDataURL('image/png');
}

function renderExpenseBarCanvas(analysis: ExecutiveAnalysis): string {
  const cats = analysis.expenseByCategory.slice(0, 5);
  const logicalH = Math.max(76, 22 + cats.length * 24);
  const { canvas, ctx, w } = createCanvas3x(760, logicalH, C.white);

  if (cats.length === 0) {
    ctx.fillStyle = C.muted;
    ctx.font = '12px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Belum ada catatan biaya operasional pada periode ini (Rp 0).', w / 2, logicalH / 2 + 4);
    return canvas.toDataURL('image/png');
  }

  const maxTotal = Math.max(1, ...cats.map((e) => e.total));
  const labelW = 195;
  const valueW = 155;
  const barMaxW = w - labelW - valueW - 24;

  cats.forEach((cat, idx) => {
    const y = 14 + idx * 24;
    ctx.textAlign = 'left';
    ctx.fillStyle = C.espresso;
    ctx.font = 'bold 11.5px Arial, sans-serif';
    const catLabel = cat.category.length > 26 ? `${cat.category.slice(0, 24)}..` : cat.category;
    ctx.fillText(catLabel, 12, y + 12);

    // Track
    ctx.fillStyle = '#EFE7DA';
    roundRectPath(ctx, labelW, y + 2, barMaxW, 13, 6.5);
    ctx.fill();

    // Fill (proportional stacked Laci Tunai vs Transfer/Owner)
    const totalW = Math.max(8, (cat.total / maxTotal) * barMaxW);
    const laciW = cat.total > 0 ? (cat.cashDrawer / cat.total) * totalW : 0;
    const ownerW = Math.max(0, totalW - laciW);

    if (laciW > 0.5) {
      ctx.fillStyle = C.amber;
      roundRectPath(ctx, labelW, y + 2, Math.max(laciW, 5), 13, 6.5);
      ctx.fill();
    }
    if (ownerW > 0.5) {
      ctx.fillStyle = C.blue;
      const ox = labelW + laciW;
      roundRectPath(ctx, Math.max(labelW, ox - 2), y + 2, ownerW + (laciW > 0.5 ? 2 : 0), 13, 6.5);
      ctx.fill();
    }

    // Value label
    ctx.textAlign = 'right';
    ctx.fillStyle = C.espresso;
    ctx.font = 'bold 11px Arial, sans-serif';
    ctx.fillText(`${formatRp(cat.total)} (${formatPctId(cat.sharePct)})`, w - 12, y + 12);
  });

  // Compact mini legend at bottom
  const legY = logicalH - 6;
  ctx.textAlign = 'left';
  ctx.fillStyle = C.amber;
  roundRectPath(ctx, labelW, legY - 7, 8, 8, 2);
  ctx.fill();
  ctx.fillStyle = C.muted;
  ctx.font = '9.5px Arial, sans-serif';
  ctx.fillText('Laci Kasir (Tunai)', labelW + 12, legY);

  ctx.fillStyle = C.blue;
  roundRectPath(ctx, labelW + 115, legY - 7, 8, 8, 2);
  ctx.fill();
  ctx.fillStyle = C.muted;
  ctx.fillText('Uang Owner / Transfer', labelW + 127, legY);

  return canvas.toDataURL('image/png');
}

// ============================================================================
// PDF DRAWING HELPERS (Dynamic Page Flow & Anti-Orphan Guards)
// ============================================================================

function getLastTableY(doc: jsPDF, fallback: number): number {
  const anyDoc = doc as unknown as { lastAutoTable?: { finalY?: number } };
  return anyDoc.lastAutoTable?.finalY ?? fallback;
}

function drawSectionHeading(doc: jsPDF, y: number, title: string, subtitle?: string): number {
  doc.setFillColor(...rgb(C.crimson));
  doc.rect(MARGIN, y, 2.8, subtitle ? 8.8 : 5.8, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...rgb(C.espresso));
  doc.text(pdfText(title), MARGIN + 5, y + 4.2);

  if (subtitle) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    doc.setTextColor(...rgb(C.muted));
    doc.text(pdfText(subtitle), MARGIN + 5, y + 8.1);
    return y + 11.4;
  }
  return y + 8;
}

function drawCompactPageHeader(
  doc: jsPDF,
  settings: StoreSettings,
  analysis: ExecutiveAnalysis,
  sectionTitle: string
): number {
  doc.setFillColor(...rgb(C.maroonDeep));
  doc.rect(0, 0, PAGE_W, 16.5, 'F');
  doc.setFillColor(...rgb(C.gold));
  doc.rect(0, 16.5, PAGE_W, 1.4, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.2);
  doc.setTextColor(...rgb(C.white));
  doc.text(pdfText(settings.storeName || 'WARKOP PD 28 - WARMINDO'), MARGIN, 7.2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(...rgb('#FDE68A'));
  doc.text(
    pdfText(`Laporan ${analysis.bounds.displayTypeLabel} · ${analysis.bounds.label} (WIB)`),
    MARGIN,
    12.3
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(...rgb(C.white));
  doc.text(pdfText(sectionTitle), PAGE_W - MARGIN, 10.2, { align: 'right' });

  return 23.5;
}

function ensureSpace(
  doc: jsPDF,
  currentY: number,
  neededHeight: number,
  settings: StoreSettings,
  analysis: ExecutiveAnalysis,
  sectionTitle: string
): number {
  if (currentY + neededHeight <= SAFE_BOTTOM) return currentY;
  doc.addPage();
  return drawCompactPageHeader(doc, settings, analysis, sectionTitle);
}

function drawCorporateHeader(
  doc: jsPDF,
  settings: StoreSettings,
  analysis: ExecutiveAnalysis
): number {
  const storeName = settings.storeName || 'WARKOP PD 28 - WARMINDO';
  const address = settings.address || 'Alamat belum diatur di Pengaturan Profil';
  const metaParts = [
    settings.phone ? `WA: ${settings.phone}` : null,
    settings.operatingHours ? `Jam Buka: ${settings.operatingHours}` : null,
  ].filter(Boolean);

  doc.setFillColor(...rgb(C.maroonDeep));
  doc.rect(0, 0, PAGE_W, 38, 'F');
  doc.setFillColor(...rgb(C.gold));
  doc.rect(0, 38, PAGE_W, 2, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.4);
  doc.setTextColor(...rgb(C.goldBright));
  doc.text('LAPORAN EKSEKUTIF & KESEHATAN OPERASIONAL', MARGIN, 8.8);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16.5);
  doc.setTextColor(...rgb(C.white));
  doc.text(pdfText(storeName), MARGIN, 16.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(...rgb('#FCE7F3'));
  const addrLine = (doc.splitTextToSize(pdfText(address), 120) as string[])[0] ?? '';
  doc.text(addrLine, MARGIN, 22);
  if (metaParts.length > 0) {
    doc.text(pdfText(metaParts.join('  ·  ')), MARGIN, 26.6);
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...rgb(C.white));
  doc.text(
    pdfText(`Periode ${analysis.bounds.displayTypeLabel}: ${analysis.bounds.label} (WIB)`),
    MARGIN,
    33.6
  );

  // Right status badges
  const modeLabel = analysis.isDemoMode ? 'MODE DEMO (SIMULASI)' : 'MODE PRODUKSI (RIIL)';
  const modeBg = analysis.isDemoMode ? C.amber : C.emerald;
  doc.setFillColor(...rgb(modeBg));
  doc.roundedRect(PAGE_W - MARGIN - 45, 7.2, 45, 6, 2, 2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.6);
  doc.setTextColor(...rgb(C.white));
  doc.text(modeLabel, PAGE_W - MARGIN - 22.5, 11.2, { align: 'center' });

  const syncLabel =
    analysis.pendingSyncCount === 0
      ? 'DATABASE TERSINKRON'
      : `${analysis.pendingSyncCount} DATA OFFLINE PENDING`;
  const syncBg = analysis.pendingSyncCount === 0 ? '#1E3A5F' : '#92400E';
  doc.setFillColor(...rgb(syncBg));
  doc.roundedRect(PAGE_W - MARGIN - 45, 15, 45, 5.8, 2, 2, 'F');
  doc.setFontSize(6.2);
  doc.setTextColor(...rgb(C.white));
  doc.text(syncLabel, PAGE_W - MARGIN - 22.5, 18.8, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...rgb('#FDE68A'));
  doc.text(
    pdfText(`Dicetak: ${analysis.generatedAtWibLabel}`),
    PAGE_W - MARGIN,
    33.6,
    { align: 'right' }
  );

  return 44.5;
}

function drawExecutiveVerdict(
  doc: jsPDF,
  y: number,
  analysis: ExecutiveAnalysis,
  scoreRingImg: string
): number {
  const theme =
    analysis.healthStatus === 'OPTIMAL'
      ? { bg: C.emeraldSoft, border: C.emeraldBorder, accent: C.emerald }
      : analysis.healthStatus === 'WARNING'
        ? { bg: C.amberSoft, border: C.amberBorder, accent: C.amber }
        : analysis.healthStatus === 'CRITICAL'
          ? { bg: C.crimsonSoft, border: C.crimsonBorder, accent: C.crimson }
          : { bg: C.slateSoft, border: C.slateBorder, accent: C.slate };

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  const verdictLines = doc.splitTextToSize(pdfText(analysis.executiveVerdict), CONTENT_W - 42) as string[];
  const cardH = Math.max(31, 16 + verdictLines.length * 4.1);

  doc.setFillColor(...rgb(theme.bg));
  doc.setDrawColor(...rgb(theme.border));
  doc.setLineWidth(0.4);
  doc.roundedRect(MARGIN, y, CONTENT_W, cardH, 3, 3, 'FD');

  // Ring Gauge on left
  doc.addImage(scoreRingImg, 'PNG', MARGIN + 4, y + (cardH - 27) / 2, 27, 27);

  // Right status pill + heading + narrative
  const rx = MARGIN + 35;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.6);
  doc.setTextColor(...rgb(C.muted));
  doc.text('KEPUTUSAN CEPAT UNTUK PIMPINAN (EXECUTIVE VERDICT)', rx, y + 6.8);

  const badgeText = pdfText(analysis.healthStatusLabel);
  const badgeW = doc.getTextWidth(badgeText) + 7;
  doc.setFillColor(...rgb(theme.accent));
  doc.roundedRect(rx, y + 8.6, badgeW, 5.2, 2.5, 2.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(...rgb(C.white));
  doc.text(badgeText, rx + badgeW / 2, y + 12.2, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.1);
  doc.setTextColor(...rgb(C.espresso));
  doc.text(verdictLines, rx, y + 18.8);

  return y + cardH + 5;
}

// IIAG-Style 5-Pillar Scorecard (Dot-on-line sliders, 5 equal columns in 1 row)
function drawFivePillarScorecard(doc: jsPDF, y: number, analysis: ExecutiveAnalysis): number {
  const nextY = drawSectionHeading(
    doc,
    y,
    'Scorecard 5 Pilar Kesehatan Warung',
    `Total wajib cocok eksak: ${analysis.consistency.pillarSum} / ${analysis.consistency.pillarMaxSum} (bobot 30 + 20 + 20 + 15 + 15 = 100)`
  );

  const gap = 3;
  const cardW = (CONTENT_W - gap * 4) / 5; // 34mm each
  const cardH = 30.5;

  analysis.healthPillars.forEach((p, idx) => {
    const cx = MARGIN + idx * (cardW + gap);
    const accent = toneHex(p.tone);
    const softBg = toneSoftHex(p.tone);

    doc.setFillColor(...rgb(C.cream));
    doc.setDrawColor(...rgb(C.border));
    doc.setLineWidth(0.3);
    doc.roundedRect(cx, nextY, cardW, cardH, 2.2, 2.2, 'FD');

    // Top thin tone bar
    doc.setFillColor(...rgb(accent));
    doc.roundedRect(cx, nextY, cardW, 1.4, 0.7, 0.7, 'F');

    // Pillar label (max 2 lines)
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(...rgb(C.espresso));
    const lblLines = doc.splitTextToSize(pdfText(p.label), cardW - 4.5) as string[];
    doc.text(lblLines.slice(0, 2), cx + cardW / 2, nextY + 5.6, { align: 'center' });

    // Big score
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12.5);
    doc.setTextColor(...rgb(accent));
    doc.text(
      analysis.healthStatus === 'EMPTY' ? '--' : `${p.score}`,
      cx + cardW / 2 - 3.5,
      nextY + 15,
      { align: 'center' }
    );
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...rgb(C.muted));
    doc.text(`/${p.max}`, cx + cardW / 2 + 4.5, nextY + 15, { align: 'center' });

    // IIAG Dot-on-line slider
    const tx = cx + 4;
    const tw = cardW - 8;
    const ty = nextY + 19.2;
    doc.setDrawColor(...rgb(C.track));
    doc.setLineWidth(1.2);
    doc.line(tx, ty, tx + tw, ty);

    const ratio = p.max > 0 ? Math.max(0, Math.min(1, p.score / p.max)) : 0;
    const dx = tx + tw * ratio;
    if (ratio > 0) {
      doc.setDrawColor(...rgb(accent));
      doc.setLineWidth(1.2);
      doc.line(tx, ty, dx, ty);
    }
    doc.setFillColor(...rgb(accent));
    doc.circle(dx, ty, 1.55, 'F');
    doc.setFillColor(...rgb(C.white));
    doc.circle(dx, ty, 0.65, 'F');

    // Short status pill
    doc.setFillColor(...rgb(softBg));
    doc.roundedRect(cx + 3.5, nextY + 21.8, cardW - 7, 4.4, 2, 2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.9);
    doc.setTextColor(...rgb(accent));
    doc.text(pdfText(p.shortStatus), cx + cardW / 2, nextY + 24.9, { align: 'center' });

    // Tiny metric detail
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.5);
    doc.setTextColor(...rgb(C.muted));
    const detLine = (doc.splitTextToSize(pdfText(p.detail), cardW - 4) as string[])[0] ?? '';
    doc.text(detLine, cx + cardW / 2, nextY + 28.8, { align: 'center' });
  });

  return nextY + cardH + 5;
}

// Infografika 23 Style: "Ke Mana Setiap Rp 10.000 Penjualan Pergi?"
function drawRp10kInfographic(
  doc: jsPDF,
  y: number,
  analysis: ExecutiveAnalysis,
  tripleDonutImg: string
): number {
  const nextY = drawSectionHeading(
    doc,
    y,
    'Ke Mana Setiap Rp 10.000 Penjualan Pergi?',
    'Gambaran sederhana pembagian uang dari setiap Rp 10.000 penjualan bersih'
  );

  const cardH = 44;
  doc.setFillColor(...rgb(C.white));
  doc.setDrawColor(...rgb(C.border));
  doc.setLineWidth(0.35);
  doc.roundedRect(MARGIN, nextY, CONTENT_W, cardH, 2.5, 2.5, 'FD');

  // Left 65%: 3 Donut Rings
  const leftW = CONTENT_W * 0.65;
  doc.addImage(tripleDonutImg, 'PNG', MARGIN + 1.5, nextY + 1.5, leftW - 3, cardH - 3);

  // Subtle vertical divider
  doc.setDrawColor(...rgb(C.border));
  doc.setLineWidth(0.25);
  doc.line(MARGIN + leftW, nextY + 4, MARGIN + leftW, nextY + cardH - 4);

  // Right 35%: Plain-Indonesian Explanation Card
  const rx = MARGIN + leftW + 4;
  const rw = CONTENT_W - leftW - 8;

  doc.setFillColor(...rgb(C.goldSoft));
  doc.roundedRect(rx - 1, nextY + 4, rw + 2, cardH - 8, 2, 2, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(...rgb(C.goldText));
  doc.text('ARTINYA UNTUK WARUNG:', rx + 2, nextY + 9.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(...rgb(C.espresso));
  const narLines = doc.splitTextToSize(pdfText(analysis.per10kBreakdown.narrative), rw - 3.5) as string[];
  doc.text(narLines.slice(0, 5), rx + 2, nextY + 14.5);

  // Comparison mini note
  doc.setDrawColor(...rgb(C.goldBorder));
  doc.line(rx + 2, nextY + 30.5, rx + rw - 1, nextY + 30.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.4);
  doc.setTextColor(...rgb(C.muted));
  doc.text('Pembanding periode lalu:', rx + 2, nextY + 34.4);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(...rgb(C.espresso));
  const cmpText = `Omzet: ${analysis.growth.omzet.label}`;
  const cmpLines = doc.splitTextToSize(pdfText(cmpText), rw - 3) as string[];
  doc.text(cmpLines[0] ?? '', rx + 2, nextY + 38.2);

  return nextY + cardH + 5;
}

// 6 KPI Cards (2 rows x 3 cols, ZERO text truncation!) + 4-Metric Quick Strip
function drawKpiGridAndStrip(doc: jsPDF, y: number, analysis: ExecutiveAnalysis): number {
  const nextY = drawSectionHeading(
    doc,
    y,
    'Ringkasan Angka Utama (KPI)',
    `Pembanding periode sebelumnya: ${analysis.bounds.prevLabel}`
  );

  const cards = [
    {
      label: 'Uang Penjualan Masuk\n(Omzet Bersih)',
      value: formatRp(analysis.omzetBersih),
      sub:
        analysis.totalDiskon > 0
          ? `Kotor ${formatRp(analysis.omzetKotor)} · Diskon ${formatRp(analysis.totalDiskon)}`
          : `Pembanding: ${analysis.growth.omzet.label}`,
      accent: C.crimson,
      valColor: C.espresso,
    },
    {
      label: 'Modal Bahan Terpakai\n(HPP)',
      value: formatRp(analysis.totalHpp),
      sub: `${formatPctId(analysis.hppRatioPct)} dari total omzet bersih`,
      accent: C.hppBrown,
      valColor: C.espresso,
    },
    {
      label: 'Untung Jualan\n(Laba Kotor)',
      value: formatRp(analysis.labaKotor),
      sub: `Margin kotor: ${formatPctId(analysis.grossMarginPct)}`,
      accent: C.emerald,
      valColor: analysis.labaKotor < 0 ? C.crimson : C.emerald,
    },
    {
      label: 'Biaya Belanja & Operasional\n(Opex)',
      value: formatRp(analysis.totalExpense),
      sub: `${formatPctId(analysis.opexRatioPct)} omzet · Laci ${formatRp(analysis.expenseCashDrawer)}`,
      accent: C.amber,
      valColor: C.espresso,
    },
    {
      label: 'Untung Bersih Masuk Kantong\n(Laba Bersih)',
      value: formatRp(analysis.labaBersih),
      sub: `Margin ${formatPctId(analysis.netMarginPct)} · ${analysis.growth.labaBersih.label}`,
      accent: analysis.labaBersih < 0 ? C.crimson : C.emerald,
      valColor: analysis.labaBersih < 0 ? C.crimson : C.emerald,
    },
    {
      label: 'Uang Masih di Pelanggan\n(Kasbon Belum Lunas)',
      value: formatRp(analysis.unpaidKasbonTotal),
      sub: `${formatPctId(analysis.kasbonRatioPct)} dari omzet (batas aman < 10%)`,
      accent: analysis.kasbonRatioPct > 10 ? C.crimson : analysis.unpaidKasbonTotal > 0 ? C.amber : C.emerald,
      valColor: analysis.kasbonRatioPct > 10 ? C.crimson : analysis.unpaidKasbonTotal > 0 ? C.amber : C.espresso,
    },
  ];

  const gap = 3.5;
  const kpiW = (CONTENT_W - gap * 2) / 3;
  const kpiH = 26.5; // Generous height so wrapped subtitle NEVER clips

  cards.forEach((card, idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const cx = MARGIN + col * (kpiW + gap);
    const cy = nextY + row * (kpiH + gap);

    doc.setFillColor(...rgb(C.cream));
    doc.setDrawColor(...rgb(C.border));
    doc.setLineWidth(0.3);
    doc.roundedRect(cx, cy, kpiW, kpiH, 2.2, 2.2, 'FD');

    doc.setFillColor(...rgb(card.accent));
    doc.roundedRect(cx, cy, kpiW, 1.4, 0.7, 0.7, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(...rgb(C.muted));
    doc.text(pdfText(card.label), cx + 3.2, cy + 5.6);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(...rgb(card.valColor));
    doc.text(pdfText(card.value), cx + 3.2, cy + 15.2);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.2);
    doc.setTextColor(...rgb(C.muted));
    const subLines = doc.splitTextToSize(pdfText(card.sub), kpiW - 6.4) as string[];
    doc.text(subLines.slice(0, 2), cx + 3.2, cy + 20.3);
  });

  const stripY = nextY + kpiH * 2 + gap + 4;
  doc.setFillColor(...rgb(C.creamDark));
  doc.setDrawColor(...rgb(C.border));
  doc.roundedRect(MARGIN, stripY, CONTENT_W, 15.5, 2.2, 2.2, 'FD');

  const stripItems = [
    {
      k: 'TOTAL TRANSAKSI',
      v: `${analysis.txCount} trx`,
      s: `${analysis.activeDaysCount} hari aktif`,
    },
    {
      k: 'RATA-RATA BELANJA (AOV)',
      v: formatRp(analysis.aov),
      s: 'per pelanggan / struk',
    },
    {
      k: 'PORSI NON-TUNAI',
      v: formatPctId(analysis.digitalMetrics.nonCashOfOmzetPct),
      s: 'dari total omzet bersih',
    },
    {
      k: 'KELENGKAPAN MODAL HPP',
      v: formatPctId(analysis.digitalMetrics.hppCompletenessPct),
      s: `${analysis.digitalMetrics.itemsWithHpp}/${analysis.digitalMetrics.totalOrderItems} item terjual`,
    },
  ];
  const slotW = CONTENT_W / 4;
  stripItems.forEach((it, idx) => {
    const sx = MARGIN + idx * slotW + 3.5;
    if (idx > 0) {
      doc.setDrawColor(...rgb(C.border));
      doc.line(MARGIN + idx * slotW, stripY + 2.5, MARGIN + idx * slotW, stripY + 13);
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.8);
    doc.setTextColor(...rgb(C.muted));
    doc.text(pdfText(it.k), sx, stripY + 4.9);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(...rgb(C.espresso));
    doc.text(pdfText(it.v), sx, stripY + 10);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6);
    doc.setTextColor(...rgb(C.muted));
    doc.text(pdfText(it.s), sx, stripY + 13.5);
  });

  // Tiny internal consistency verification badge
  const auditY = stripY + 19.6;
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(6.2);
  doc.setTextColor(...rgb(analysis.consistency.isValid ? C.emerald : C.amber));
  const auditMsg = analysis.consistency.isValid
    ? `Audit internal otomatis: Skor 5 pilar (${analysis.consistency.pillarSum}/100), Laba Rugi, dan basis persentase pembayaran (${formatPctId(analysis.consistency.paymentPctSum)}) terverifikasi cocok.`
    : `Catatan audit internal: ${analysis.consistency.warnings.join(' ')}`;
  doc.text((doc.splitTextToSize(pdfText(auditMsg), CONTENT_W) as string[])[0] ?? '', MARGIN, auditY);

  return auditY + 4;
}

// Kasbon Visual Alarm Progress Bar (Envoplan Style with Floating Pill & 10% Threshold)
function drawKasbonAlarmCard(doc: jsPDF, y: number, analysis: ExecutiveAnalysis): number {
  const nextY = drawSectionHeading(
    doc,
    y,
    'Alarm Visual Uang Tertahan (Kasbon Belum Lunas)',
    'Perbandingan rasio kasbon terhadap omzet bersih dibanding batas aman ideal 10%'
  );

  const isSafe = analysis.kasbonRatioPct <= 10;
  const isWarn = analysis.kasbonRatioPct > 10 && analysis.kasbonRatioPct <= 25;
  const tone = isSafe ? C.emerald : isWarn ? C.amber : C.crimson;
  const bg = isSafe ? C.emeraldSoft : isWarn ? C.amberSoft : C.crimsonSoft;
  const border = isSafe ? C.emeraldBorder : isWarn ? C.amberBorder : C.crimsonBorder;

  const cardH = 26;
  doc.setFillColor(...rgb(bg));
  doc.setDrawColor(...rgb(border));
  doc.setLineWidth(0.35);
  doc.roundedRect(MARGIN, nextY, CONTENT_W, cardH, 2.5, 2.5, 'FD');

  // Bar scale 0% .. 40% (values >40% pin at right edge with true % in pill)
  const scaleMax = 40;
  const barX = MARGIN + 6;
  const barW = CONTENT_W - 12;
  const barY = nextY + 9.2;
  const barH = 4;

  doc.setFillColor(...rgb('#E5E7EB'));
  doc.roundedRect(barX, barY, barW, barH, 2, 2, 'F');

  const fillFrac = Math.max(0, Math.min(1, analysis.kasbonRatioPct / scaleMax));
  const fillW = fillFrac * barW;
  if (fillW > 0.5) {
    doc.setFillColor(...rgb(tone));
    doc.roundedRect(barX, barY, Math.max(3, fillW), barH, 2, 2, 'F');
  }

  // 10% safe threshold marker line
  const threshX = barX + (10 / scaleMax) * barW;
  doc.setDrawColor(...rgb(C.espresso));
  doc.setLineWidth(0.45);
  doc.line(threshX, barY - 2, threshX, barY + barH + 2);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5.7);
  doc.setTextColor(...rgb(C.espresso));
  doc.text('Batas Aman 10%', threshX, barY + barH + 4.8, { align: 'center' });

  // Floating pill badge showing exact percentage
  const pillText = pdfText(`${formatPctId(analysis.kasbonRatioPct)} (${formatRp(analysis.unpaidKasbonTotal)})`);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.2);
  const pillW = Math.min(54, doc.getTextWidth(pillText) + 6);
  const pillX = Math.max(barX, Math.min(barX + barW - pillW, barX + fillW - pillW / 2));
  doc.setFillColor(...rgb(tone));
  doc.roundedRect(pillX, nextY + 2.4, pillW, 5.2, 2.5, 2.5, 'F');
  doc.setTextColor(...rgb(C.white));
  doc.text(pillText, pillX + pillW / 2, nextY + 5.9, { align: 'center' });

  // Plain-language explanation
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(...rgb(C.espresso));
  const lines = doc.splitTextToSize(pdfText(analysis.kasbonCallout), barW) as string[];
  doc.text(lines.slice(0, 2), barX, nextY + 20.8);

  return nextY + cardH + 5;
}

function drawShiftAuditStrip(doc: jsPDF, y: number, analysis: ExecutiveAnalysis): number {
  const nextY = drawSectionHeading(
    doc,
    y,
    'Kontrol Kas Laci & Kedisiplinan Shift',
    'Rekonsiliasi uang fisik saat tutup shift dibanding catatan transaksi sistem'
  );

  const shiftTone =
    analysis.shiftAudit.statusLabel === 'Klop'
      ? C.emerald
      : analysis.shiftAudit.statusLabel === 'Minus'
        ? C.crimson
        : analysis.shiftAudit.statusLabel === 'Plus'
          ? C.blue
          : C.slate;

  const gap = 3;
  const cardW = (CONTENT_W - gap * 3) / 4;
  const cardH = 17.5;
  const items = [
    { k: 'SHIFT DITUTUP', v: `${analysis.shiftAudit.closedShiftCount} shift`, s: 'pada periode ini', c: C.espresso },
    { k: 'TOTAL SELISIH LACI', v: formatRp(analysis.shiftAudit.cumulativeVariance), s: 'kumulatif fisik vs sistem', c: shiftTone },
    { k: 'SHIFT KURANG (MINUS)', v: `${analysis.shiftAudit.negativeVarianceCount} shift`, s: formatRp(analysis.shiftAudit.totalNegativeVariance), c: analysis.shiftAudit.negativeVarianceCount > 0 ? C.crimson : C.emerald },
    { k: 'STATUS KEDISIPLINAN', v: analysis.shiftAudit.statusLabel.toUpperCase(), s: 'audit laci kasir', c: shiftTone },
  ];

  items.forEach((it, idx) => {
    const cx = MARGIN + idx * (cardW + gap);
    doc.setFillColor(...rgb(C.cream));
    doc.setDrawColor(...rgb(C.border));
    doc.setLineWidth(0.3);
    doc.roundedRect(cx, nextY, cardW, cardH, 2.2, 2.2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.8);
    doc.setTextColor(...rgb(C.muted));
    doc.text(pdfText(it.k), cx + 3.2, nextY + 5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.8);
    doc.setTextColor(...rgb(it.c));
    doc.text(pdfText(it.v), cx + 3.2, nextY + 10.6);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6);
    doc.setTextColor(...rgb(C.muted));
    doc.text(pdfText(it.s), cx + 3.2, nextY + 14.8);
  });

  return nextY + cardH + 5;
}

function drawPnlTable(doc: jsPDF, y: number, analysis: ExecutiveAnalysis): number {
  const nextY = drawSectionHeading(
    doc,
    y,
    'Laporan Laba Rugi (Profit & Loss)',
    'Bahasa mudah dibaca disertai istilah akuntansi di dalam kurung'
  );

  const pct = (v: number) => (analysis.omzetBersih > 0 ? formatPctId((v / analysis.omzetBersih) * 100) : '0,0%');
  const rows = [
    ['Penjualan Kotor (Sebelum Diskon)', formatRp(analysis.omzetKotor), analysis.omzetKotor > 0 ? '100,0%' : '0,0%', 'Total seluruh pesanan'],
    ['Potongan / Diskon Transaksi', analysis.totalDiskon > 0 ? `-${formatRp(analysis.totalDiskon)}` : 'Rp 0', analysis.omzetKotor > 0 ? formatPctId((analysis.totalDiskon / analysis.omzetKotor) * 100) : '0,0%', 'Promo atau potongan harga'],
    ['Uang Penjualan Masuk (Omzet Bersih)', formatRp(analysis.omzetBersih), analysis.omzetBersih > 0 ? '100,0%' : '0,0%', 'Penjualan Kotor - Diskon'],
    ['Modal Bahan Terpakai (HPP)', analysis.totalHpp > 0 ? `-${formatRp(analysis.totalHpp)}` : 'Rp 0', formatPctId(analysis.hppRatioPct), 'Snapshot modal bahan terjual'],
    ['Untung Jualan (Laba Kotor)', formatRp(analysis.labaKotor), formatPctId(analysis.grossMarginPct), 'Omzet Bersih - Modal Bahan'],
    ['Biaya dari Laci Kasir (Tunai)', analysis.expenseCashDrawer > 0 ? `-${formatRp(analysis.expenseCashDrawer)}` : 'Rp 0', pct(analysis.expenseCashDrawer), 'Belanja tunai dari laci'],
    ['Biaya dari Uang Owner / Transfer', analysis.expenseOwnerTransfer > 0 ? `-${formatRp(analysis.expenseOwnerTransfer)}` : 'Rp 0', pct(analysis.expenseOwnerTransfer), 'Belanja di luar laci kasir'],
    ['Total Biaya Belanja & Operasional', analysis.totalExpense > 0 ? `-${formatRp(analysis.totalExpense)}` : 'Rp 0', formatPctId(analysis.opexRatioPct), 'Total biaya harian (Opex)'],
    ['Untung Bersih Masuk Kantong (Laba Bersih)', formatRp(analysis.labaBersih), formatPctId(analysis.netMarginPct), 'Untung Jualan - Total Biaya'],
  ];

  autoTable(doc, {
    startY: nextY,
    margin: { left: MARGIN, right: MARGIN },
    head: [['Pos Keuangan', 'Nominal (Rp)', '% Omzet', 'Penjelasan Singkat']],
    body: rows.map((r) => r.map((c) => pdfText(c))),
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.9,
      cellPadding: { top: 2.5, right: 3, bottom: 2.5, left: 3 },
      lineColor: rgb(C.border),
      lineWidth: 0.2,
      textColor: rgb(C.espresso),
    },
    headStyles: {
      fillColor: rgb(C.maroonDeep),
      textColor: rgb(C.white),
      fontStyle: 'bold',
      fontSize: 7.8,
    },
    columnStyles: {
      0: { cellWidth: 78 },
      1: { cellWidth: 33, halign: 'right', fontStyle: 'bold' },
      2: { cellWidth: 20, halign: 'right' },
      3: { cellWidth: 51 },
    },
    didParseCell: (data) => {
      if (data.section === 'body') {
        if (data.row.index === 2) {
          data.cell.styles.fillColor = rgb(C.cream);
          data.cell.styles.fontStyle = 'bold';
        }
        if (data.row.index === 4) {
          data.cell.styles.fillColor = rgb(C.goldSoft);
          data.cell.styles.fontStyle = 'bold';
        }
        if (data.row.index === 8) {
          data.cell.styles.fillColor = analysis.labaBersih >= 0 ? rgb(C.emeraldSoft) : rgb(C.crimsonSoft);
          data.cell.styles.fontStyle = 'bold';
          data.cell.styles.textColor = analysis.labaBersih >= 0 ? rgb(C.emerald) : rgb(C.crimson);
        }
      }
    },
  });

  const endY = getLastTableY(doc, nextY) + 3.8;
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7.1);
  doc.setTextColor(...rgb(C.muted));
  const footnote = `Catatan Kas: Tambahan modal masuk tercatat ${formatRp(analysis.totalCashIn)} (bukan omzet penjualan). Penjualan melalui kasbon dalam periode ini: ${formatRp(analysis.periodKasbonSales)}.`;
  const lines = doc.splitTextToSize(pdfText(footnote), CONTENT_W) as string[];
  doc.text(lines, MARGIN, endY);
  return endY + lines.length * 3.2 + 3.5;
}

// Connected Dot Stepper (Envoplan Style, 3 Pillars)
function drawActionStepper(doc: jsPDF, y: number, analysis: ExecutiveAnalysis): number {
  const nextY = drawSectionHeading(
    doc,
    y,
    'Peta Aksi 3 Pilar (Ringkasan Dalam 1 Pandangan)',
    'Inti seluruh laporan dirangkum menjadi 3 langkah praktis untuk tim dan pimpinan'
  );

  const steps: ActionStep[] = [
    analysis.actionStepper.keep,
    analysis.actionStepper.improve,
    analysis.actionStepper.target,
  ];
  const colorMap = {
    emerald: { dot: C.emerald, bg: C.emeraldSoft, border: C.emeraldBorder },
    crimson: { dot: C.crimson, bg: C.crimsonSoft, border: C.crimsonBorder },
    gold: { dot: C.amber, bg: C.goldSoft, border: C.goldBorder },
  };

  const gap = 5;
  const colW = (CONTENT_W - gap * 2) / 3;
  const circleY = nextY + 6.5;

  // Connecting dashed line behind the 3 dots
  const xStart = MARGIN + colW / 2;
  const xEnd = MARGIN + colW * 2.5 + gap * 2;
  doc.setDrawColor(...rgb('#CBD5E1'));
  doc.setLineWidth(0.6);
  doc.setLineDashPattern([2, 2], 0);
  doc.line(xStart, circleY, xEnd, circleY);
  doc.setLineDashPattern([], 0);

  const cardTop = nextY + 14.5;
  const cardH = 22.5;

  steps.forEach((step, idx) => {
    const cx = MARGIN + idx * (colW + gap);
    const centerX = cx + colW / 2;
    const st = colorMap[step.tone];

    // Numbered circle node
    doc.setFillColor(...rgb(C.white));
    doc.circle(centerX, circleY, 5.4, 'F');
    doc.setFillColor(...rgb(st.dot));
    doc.circle(centerX, circleY, 4.4, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...rgb(C.white));
    doc.text(String(idx + 1), centerX, circleY + 2.9, { align: 'center' });

    // Card underneath
    doc.setFillColor(...rgb(st.bg));
    doc.setDrawColor(...rgb(st.border));
    doc.setLineWidth(0.35);
    doc.roundedRect(cx, cardTop, colW, cardH, 2.3, 2.3, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    doc.setTextColor(...rgb(st.dot));
    doc.text(pdfText(step.badge), centerX, cardTop + 5, { align: 'center' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(...rgb(C.espresso));
    const headLine = (doc.splitTextToSize(pdfText(step.headline), colW - 6) as string[])[0] ?? '';
    doc.text(headLine, centerX, cardTop + 10.6, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.9);
    doc.setTextColor(...rgb(C.muted));
    const detLines = doc.splitTextToSize(pdfText(step.detail), colW - 6) as string[];
    doc.text(detLines.slice(0, 2), centerX, cardTop + 15.6, { align: 'center' });
  });

  return cardTop + cardH + 5;
}

// Equal-height side-by-side Keep & Improve cards
function drawKeepImproveSideBySide(doc: jsPDF, y: number, analysis: ExecutiveAnalysis): number {
  const gap = 4;
  const colW = (CONTENT_W - gap) / 2;
  const innerW = colW - 11;
  const lineH = 3.7;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  const keepWrapped = analysis.keepPoints.map((pt) => doc.splitTextToSize(pdfText(pt), innerW) as string[]);
  const impWrapped = analysis.improvePoints.map((pt) => doc.splitTextToSize(pdfText(pt), innerW) as string[]);

  const keepH = 12 + keepWrapped.reduce((s, lines) => s + lines.length * lineH + 2.2, 0);
  const impH = 12 + impWrapped.reduce((s, lines) => s + lines.length * lineH + 2.2, 0);
  const cardH = Math.max(38, keepH, impH);

  const panels = [
    {
      x: MARGIN,
      title: 'YANG SUDAH BAGUS & HARUS DIJAGA',
      wrapped: keepWrapped,
      bg: C.emeraldSoft,
      border: C.emeraldBorder,
      accent: C.emerald,
    },
    {
      x: MARGIN + colW + gap,
      title: 'YANG PERLU DIPERBAIKI SEGERA',
      wrapped: impWrapped,
      bg: C.crimsonSoft,
      border: C.crimsonBorder,
      accent: C.crimson,
    },
  ];

  panels.forEach((p) => {
    doc.setFillColor(...rgb(p.bg));
    doc.setDrawColor(...rgb(p.border));
    doc.setLineWidth(0.35);
    doc.roundedRect(p.x, y, colW, cardH, 2.5, 2.5, 'FD');

    doc.setFillColor(...rgb(p.accent));
    doc.rect(p.x, y, colW, 1.5, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.4);
    doc.setTextColor(...rgb(p.accent));
    doc.text(p.title, p.x + 4.5, y + 6.4);

    let ty = y + 11.8;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...rgb(C.espresso));
    for (const lines of p.wrapped) {
      doc.setFillColor(...rgb(p.accent));
      doc.circle(p.x + 5.2, ty - 1.1, 0.85, 'F');
      doc.text(lines, p.x + 8, ty);
      ty += lines.length * lineH + 2.2;
    }
  });

  return y + cardH + 5;
}

function drawStrategyBox(doc: jsPDF, y: number, analysis: ExecutiveAnalysis): number {
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.7);
  const lineH = 3.8;
  const wrapped = analysis.strategyPoints.map(
    (pt) => doc.splitTextToSize(pdfText(pt), CONTENT_W - 14) as string[]
  );
  const boxH = 12 + wrapped.reduce((s, lines) => s + lines.length * lineH + 2, 0);

  doc.setFillColor(...rgb(C.goldSoft));
  doc.setDrawColor(...rgb(C.goldBorder));
  doc.setLineWidth(0.35);
  doc.roundedRect(MARGIN, y, CONTENT_W, boxH, 2.5, 2.5, 'FD');
  doc.setFillColor(...rgb(C.gold));
  doc.rect(MARGIN, y, 2.5, boxH, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(...rgb(C.goldText));
  doc.text(
    pdfText(`STRATEGI PENGEMBANGAN PERIODE BERIKUTNYA (${analysis.bounds.displayTypeLabel.toUpperCase()})`),
    MARGIN + 6,
    y + 6.4
  );

  let ty = y + 11.8;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(...rgb(C.espresso));
  wrapped.forEach((lines, idx) => {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...rgb(C.goldText));
    doc.text(`${idx + 1}.`, MARGIN + 6, ty);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...rgb(C.espresso));
    doc.text(lines, MARGIN + 10.5, ty);
    ty += lines.length * lineH + 2;
  });

  return y + boxH + 5;
}

function drawRoleMatrix(
  doc: jsPDF,
  y: number,
  analysis: ExecutiveAnalysis,
  settings: StoreSettings,
  sectionTag: string
): number {
  const safeY = ensureSpace(doc, y, 60, settings, analysis, sectionTag);
  const nextY = drawSectionHeading(
    doc,
    safeY,
    'Pembagian Tugas Per Level Manajemen',
    'Fokus kerja konkret sesuai angka riil untuk lapangan, pimpinan bisnis, dan teknologi'
  );

  const col1W = Math.round(CONTENT_W * 0.26); // 47mm
  const col2W = CONTENT_W - col1W;            // 135mm

  const rows = [
    [
      'Manajer Operasional\n(Lapangan & Shift)',
      analysis.roleBriefs.manajerOperasional.map((p) => `- ${p}`).join('\n'),
    ],
    [
      'Direktur Operasional\n& COO (Bisnis & Profit)',
      analysis.roleBriefs.direkturOperasionalCoo.map((p) => `- ${p}`).join('\n'),
    ],
    [
      'CTO\n(Teknologi & Data)',
      analysis.roleBriefs.cto.map((p) => `- ${p}`).join('\n'),
    ],
  ];

  autoTable(doc, {
    startY: nextY,
    margin: { left: MARGIN, right: MARGIN },
    head: [['Peran Manajemen', 'Fokus Kerja & Indikator Angka']],
    body: rows.map((r) => r.map((c) => pdfText(c))),
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.5,
      cellPadding: { top: 3, right: 3.2, bottom: 3, left: 3.2 },
      lineColor: rgb(C.border),
      lineWidth: 0.25,
      textColor: rgb(C.espresso),
      valign: 'top',
    },
    headStyles: {
      fillColor: rgb(C.maroonDeep),
      textColor: rgb(C.white),
      fontStyle: 'bold',
      fontSize: 7.7,
    },
    columnStyles: {
      0: { cellWidth: col1W, fontStyle: 'bold', fillColor: rgb(C.cream) },
      1: { cellWidth: col2W },
    },
  });

  return getLastTableY(doc, nextY) + 6;
}

// Titles-only signature block (confirmed user preference) with WIB timestamp
function drawSignatureBlock(
  doc: jsPDF,
  y: number,
  analysis: ExecutiveAnalysis,
  settings: StoreSettings,
  sectionTag: string
) {
  const blockH = 29;
  const safeY = ensureSpace(doc, y, blockH, settings, analysis, sectionTag);
  // Gently anchor near bottom only if plenty of room on current page
  const targetY = Math.max(safeY, SAFE_BOTTOM - blockH - 1);

  doc.setDrawColor(...rgb(C.border));
  doc.setFillColor(...rgb(C.cream));
  doc.setLineWidth(0.3);
  doc.roundedRect(MARGIN, targetY, CONTENT_W, blockH, 2.5, 2.5, 'FD');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(...rgb(C.muted));
  doc.text('Disusun oleh,', MARGIN + 45.5, targetY + 6.4, { align: 'center' });
  doc.text('Ditinjau & Disetujui oleh,', MARGIN + 136.5, targetY + 6.4, { align: 'center' });

  doc.setDrawColor(...rgb(C.muted));
  doc.setLineWidth(0.28);
  doc.line(MARGIN + 18, targetY + 20.5, MARGIN + 73, targetY + 20.5);
  doc.line(MARGIN + 109, targetY + 20.5, MARGIN + 164, targetY + 20.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(...rgb(C.espresso));
  doc.text('Manajer Operasional', MARGIN + 45.5, targetY + 24.8, { align: 'center' });
  doc.text('Direktur Operasional / COO', MARGIN + 136.5, targetY + 24.8, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.6);
  doc.setTextColor(...rgb(C.muted));
  doc.text(pdfText(analysis.generatedAtWibLabel), PAGE_W / 2, targetY + 24.8, { align: 'center' });
}

function drawClockIcon(doc: jsPDF, cx: number, cy: number, r: number, colorHex: string) {
  doc.setDrawColor(...rgb(colorHex));
  doc.setLineWidth(0.45);
  doc.circle(cx, cy, r, 'S');
  doc.line(cx, cy, cx, cy - r * 0.58);
  doc.line(cx, cy, cx + r * 0.45, cy + r * 0.2);
}

function applyFootersToAllPages(doc: jsPDF) {
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(...rgb(C.border));
    doc.setLineWidth(0.25);
    doc.line(MARGIN, PAGE_H - 12.5, PAGE_W - MARGIN, PAGE_H - 12.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(...rgb(C.muted));
    doc.text(
      pdfText('WARKOP PD 28 — Laporan Eksekutif POS & Keuangan (WIB)'),
      MARGIN,
      PAGE_H - 8
    );

    doc.setFont('helvetica', 'bold');
    doc.text(pdfText(`Halaman ${p} dari ${totalPages}`), PAGE_W - MARGIN, PAGE_H - 8, {
      align: 'right',
    });
  }
}

function yieldFrame(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 25));
}

// ============================================================================
// MAIN EXPORT
// ============================================================================

export async function generateExecutivePdf(
  analysis: ExecutiveAnalysis,
  settings: StoreSettings,
  onProgress?: (stepText: string) => void
): Promise<string> {
  onProgress?.('Memeriksa konsistensi angka laporan...');
  await yieldFrame();

  const verdictBg =
    analysis.healthStatus === 'OPTIMAL'
      ? C.emeraldSoft
      : analysis.healthStatus === 'WARNING'
        ? C.amberSoft
        : analysis.healthStatus === 'CRITICAL'
          ? C.crimsonSoft
          : C.slateSoft;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  onProgress?.('Menggambar infografik resolusi tinggi...');
  await yieldFrame();

  const scoreRingImg = renderScoreRingCanvas(analysis.healthScore, analysis.healthStatus, verdictBg);

  // =========================================================================
  // COMPACT 2-PAGE MODE WHEN 0 TRANSACTIONS (Confirmed User Choice)
  // =========================================================================
  if (analysis.txCount === 0) {
    let y = drawCorporateHeader(doc, settings, analysis);
    y = drawExecutiveVerdict(doc, y, analysis, scoreRingImg);
    y = drawFivePillarScorecard(doc, y, analysis);
    y = drawKpiGridAndStrip(doc, y, analysis);
    drawPnlTable(doc, y, analysis);

    onProgress?.('Menyusun halaman ringkas tindak lanjut...');
    await yieldFrame();

    doc.addPage();
    const sec2 = 'BAGIAN 2: AUDIT, PENGELUARAN & LANGKAH AWAL';
    y = drawCompactPageHeader(doc, settings, analysis, sec2);
    y = drawKasbonAlarmCard(doc, y, analysis);
    y = drawShiftAuditStrip(doc, y, analysis);

    if (analysis.expenseByCategory.length > 0) {
      const expH = 12 + analysis.expenseByCategory.length * 7 + 8;
      y = ensureSpace(doc, y, expH, settings, analysis, sec2);
      y = drawSectionHeading(doc, y, 'Catatan Pengeluaran Tercatat pada Periode Ini');
      autoTable(doc, {
        startY: y,
        margin: { left: MARGIN, right: MARGIN },
        head: [['Kategori Biaya', 'Laci Kasir (Tunai)', 'Transfer / Owner', 'Total', 'Porsi']],
        body: analysis.expenseByCategory.map((e) => [
          pdfText(e.category),
          formatRp(e.cashDrawer),
          formatRp(e.ownerTransfer),
          formatRp(e.total),
          formatPctId(e.sharePct),
        ]),
        theme: 'grid',
        styles: { font: 'helvetica', fontSize: 7.6, cellPadding: 2.4, lineColor: rgb(C.border), textColor: rgb(C.espresso) },
        headStyles: { fillColor: rgb(C.maroonDeep), textColor: rgb(C.white), fontStyle: 'bold' },
        columnStyles: {
          0: { cellWidth: 66, fontStyle: 'bold' },
          1: { cellWidth: 34, halign: 'right' },
          2: { cellWidth: 34, halign: 'right' },
          3: { cellWidth: 30, halign: 'right', fontStyle: 'bold' },
          4: { cellWidth: 18, halign: 'right' },
        },
      });
      y = getLastTableY(doc, y) + 6;
    }

    y = drawActionStepper(doc, y, analysis);
    y = drawRoleMatrix(doc, y, analysis, settings, sec2);
    drawSignatureBlock(doc, y, analysis, settings, sec2);

    applyFootersToAllPages(doc);
    onProgress?.('Mengunduh file PDF...');
    await yieldFrame();

    const filename = getExecutivePdfFilename(analysis.bounds);
    doc.save(filename);
    return filename;
  }

  // =========================================================================
  // FULL 4-PAGE INFOGRAPHIC REPORT (txCount > 0)
  // =========================================================================
  const tripleDonutImg = renderRp10kTripleDonutCanvas(analysis);
  const trendImg = renderTrendChartCanvas(analysis);
  const paymentDonutImg = renderPaymentDonutCanvas(analysis);
  const peakHoursImg = renderPeakHoursCanvas(analysis);
  const expenseBarImg = renderExpenseBarCanvas(analysis);

  // ---- BAGIAN 1: RINGKASAN EKSEKUTIF & SCORECARD 5 PILAR ----
  onProgress?.('Menyusun Bagian 1: Ringkasan & Scorecard 5 Pilar...');
  await yieldFrame();

  let y = drawCorporateHeader(doc, settings, analysis);
  y = drawExecutiveVerdict(doc, y, analysis, scoreRingImg);
  y = drawFivePillarScorecard(doc, y, analysis);
  y = drawRp10kInfographic(doc, y, analysis, tripleDonutImg);
  drawKpiGridAndStrip(doc, y, analysis);

  // ---- BAGIAN 2: VISUALISASI PENJUALAN, KASBON & JAM RAMAI ----
  onProgress?.('Menyusun Bagian 2: Grafik Penjualan, Kasbon & Jam Ramai...');
  await yieldFrame();

  doc.addPage();
  const sec2Title = 'BAGIAN 2: VISUALISASI PENJUALAN & ARUS KAS';
  y = drawCompactPageHeader(doc, settings, analysis, sec2Title);

  y = drawSectionHeading(
    doc,
    y,
    'Tren Penjualan Bersih vs Untung Bersih',
    'Angka di puncak batang menunjukkan nilai tertinggi atau ringkasan periode'
  );
  const trendH = 65;
  doc.setDrawColor(...rgb(C.border));
  doc.setLineWidth(0.32);
  doc.roundedRect(MARGIN, y, CONTENT_W, trendH, 2.5, 2.5, 'S');
  doc.addImage(trendImg, 'PNG', MARGIN + 1, y + 1, CONTENT_W - 2, trendH - 2);
  y += trendH + 3;

  // "Artinya untuk Warung:" box under Trend Chart
  doc.setFillColor(...rgb(C.goldSoft));
  doc.setDrawColor(...rgb(C.goldBorder));
  doc.roundedRect(MARGIN, y, CONTENT_W, 13.5, 2, 2, 'FD');
  doc.setFillColor(...rgb(C.gold));
  doc.rect(MARGIN, y, 2.5, 13.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(...rgb(C.goldText));
  doc.text('ARTINYA UNTUK WARUNG:', MARGIN + 5.5, y + 5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(...rgb(C.espresso));
  const trendLines = doc.splitTextToSize(pdfText(analysis.trendNarrative), CONTENT_W - 10) as string[];
  doc.text(trendLines.slice(0, 2), MARGIN + 5.5, y + 9.4);
  y += 19;

  // Side-by-side Payment Donut + Peak Hours Bar Chart
  const halfW = (CONTENT_W - 4) / 2;
  const miniChartH = 54;
  const calloutH = 19;

  // Left chart & callout
  doc.setDrawColor(...rgb(C.border));
  doc.roundedRect(MARGIN, y, halfW, miniChartH, 2.4, 2.4, 'S');
  doc.addImage(paymentDonutImg, 'PNG', MARGIN + 1, y + 1, halfW - 2, miniChartH - 2);

  doc.setFillColor(...rgb(C.blueSoft));
  doc.setDrawColor(...rgb('#BFDBFE'));
  doc.roundedRect(MARGIN, y + miniChartH + 2.5, halfW, calloutH, 2, 2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.6);
  doc.setTextColor(...rgb(C.blue));
  doc.text('ARTINYA UNTUK WARUNG:', MARGIN + 4, y + miniChartH + 7.2);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.1);
  doc.setTextColor(...rgb(C.espresso));
  const payLines = doc.splitTextToSize(pdfText(analysis.paymentCallout), halfW - 8) as string[];
  doc.text(payLines.slice(0, 3), MARGIN + 4, y + miniChartH + 11.4);

  // Right chart & Envoplan-style clock callout
  const rx = MARGIN + halfW + 4;
  doc.setDrawColor(...rgb(C.border));
  doc.roundedRect(rx, y, halfW, miniChartH, 2.4, 2.4, 'S');
  doc.addImage(peakHoursImg, 'PNG', rx + 1, y + 1, halfW - 2, miniChartH - 2);

  doc.setFillColor(...rgb(C.crimsonSoft));
  doc.setDrawColor(...rgb(C.crimsonBorder));
  doc.roundedRect(rx, y + miniChartH + 2.5, halfW, calloutH, 2, 2, 'FD');
  drawClockIcon(doc, rx + 6.8, y + miniChartH + 8.5, 2.6, C.crimson);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.6);
  doc.setTextColor(...rgb(C.crimson));
  doc.text('PENGINGAT JAM SIBUK (WIB):', rx + 11.5, y + miniChartH + 7.2);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.1);
  doc.setTextColor(...rgb(C.espresso));
  const peakLines = doc.splitTextToSize(pdfText(analysis.peakHoursCallout), halfW - 15) as string[];
  doc.text(peakLines.slice(0, 3), rx + 11.5, y + miniChartH + 11.4);

  y += miniChartH + 2.5 + calloutH + 7;

  // Kasbon Alarm Visual Bar + Shift Control Strip
  y = drawKasbonAlarmCard(doc, y, analysis);
  drawShiftAuditStrip(doc, y, analysis);

  // ---- BAGIAN 3: RINCIAN LABA RUGI, MENU & PENGELUARAN ----
  onProgress?.('Menyusun Bagian 3: Laba Rugi, Menu & Biaya...');
  await yieldFrame();

  doc.addPage();
  const sec3Title = 'BAGIAN 3: RINCIAN LABA RUGI, MENU & PENGELUARAN';
  y = drawCompactPageHeader(doc, settings, analysis, sec3Title);

  y = drawPnlTable(doc, y, analysis);

  // Menu Engineering Table (Top 10 by profit contribution)
  y = ensureSpace(doc, y, 52, settings, analysis, sec3Title);
  y = drawSectionHeading(
    doc,
    y,
    'Performa Menu — Menu Paling Menghasilkan Uang',
    'Diurutkan berdasarkan kontribusi untung terbesar (maksimal 10 menu teratas)'
  );

  const topMenus = analysis.menuPerformance.slice(0, 10);
  const maxProfitShare = Math.max(1, ...topMenus.map((m) => m.profitSharePct));
  const menuRows = topMenus.map((m) => [
    m.name,
    m.category,
    String(m.qty),
    formatRp(m.revenue),
    formatRp(m.hpp),
    formatRp(m.profit),
    formatPctId(m.marginPct),
    formatPctId(m.profitSharePct),
  ]);

  autoTable(doc, {
    startY: y,
    margin: { left: MARGIN, right: MARGIN },
    head: [['Nama Menu', 'Kategori', 'Qty', 'Penjualan', 'Modal HPP', 'Untung', 'Margin', 'Kontribusi']],
    body: menuRows.map((r) => r.map((c) => pdfText(c))),
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.2,
      cellPadding: { top: 2.1, right: 2, bottom: 2.1, left: 2 },
      lineColor: rgb(C.border),
      lineWidth: 0.2,
      textColor: rgb(C.espresso),
    },
    headStyles: {
      fillColor: rgb(C.maroonDeep),
      textColor: rgb(C.white),
      fontStyle: 'bold',
      fontSize: 7.1,
    },
    columnStyles: {
      0: { cellWidth: 44, fontStyle: 'bold' },
      1: { cellWidth: 22 },
      2: { cellWidth: 10, halign: 'center' },
      3: { cellWidth: 22, halign: 'right' },
      4: { cellWidth: 21, halign: 'right' },
      5: { cellWidth: 22, halign: 'right', fontStyle: 'bold' },
      6: { cellWidth: 14, halign: 'right' },
      7: { cellWidth: 27, halign: 'right' },
    },
    didDrawCell: (data) => {
      if (data.section === 'body' && data.column.index === 7) {
        const item = topMenus[data.row.index];
        if (!item) return;
        const barMaxW = Math.max(4, data.cell.width - 14.5);
        const barW = Math.max(1, (Math.max(0, item.profitSharePct) / maxProfitShare) * barMaxW);
        const bx = data.cell.x + 1.6;
        const by = data.cell.y + data.cell.height / 2 - 1.1;
        doc.setFillColor(...rgb(C.creamDark));
        doc.rect(bx, by, barMaxW, 2.2, 'F');
        doc.setFillColor(...rgb(item.marginPct < 35 ? C.amber : C.emerald));
        doc.rect(bx, by, barW, 2.2, 'F');
      }
    },
    didParseCell: (data) => {
      if (data.section === 'body' && data.column.index === 6) {
        const item = topMenus[data.row.index];
        if (item && item.marginPct < 35) {
          data.cell.styles.textColor = rgb(C.crimson);
          data.cell.styles.fontStyle = 'bold';
        }
      }
    },
  });

  y = getLastTableY(doc, y) + 3;

  // Two-line summary below Menu table
  const bestSellerSummary =
    analysis.top5BestSellers.length > 0
      ? `Menu Paling Sering Dibeli (Laris): ${analysis.top5BestSellers.slice(0, 4).map((m) => `${m.name} (${m.qty}x)`).join(', ')}.`
      : 'Menu Paling Sering Dibeli (Laris): Belum ada data.';
  const evalParts: string[] = [];
  if (analysis.lowMarginMenus.length > 0) {
    evalParts.push(`Margin tipis (< 35%): ${analysis.lowMarginMenus.slice(0, 3).map((m) => `${m.name} (${formatPctId(m.marginPct)})`).join(', ')}`);
  }
  if (analysis.slowMovingMenus.length > 0) {
    evalParts.push(`Kurang laku: ${analysis.slowMovingMenus.slice(0, 3).map((m) => `${m.name} (${m.qty}x)`).join(', ')}`);
  }
  const evalSummary =
    evalParts.length > 0
      ? `Perlu Evaluasi: ${evalParts.join(' · ')}.`
      : 'Perlu Evaluasi: Seluruh menu terjual memiliki margin sehat (>= 35%).';

  doc.setFillColor(...rgb(C.cream));
  doc.setDrawColor(...rgb(C.border));
  doc.roundedRect(MARGIN, y, CONTENT_W, 12.2, 2, 2, 'FD');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.9);
  doc.setTextColor(...rgb(C.espresso));
  doc.text((doc.splitTextToSize(pdfText(bestSellerSummary), CONTENT_W - 6) as string[])[0] ?? '', MARGIN + 3, y + 4.8);
  doc.setTextColor(...rgb(C.muted));
  doc.text((doc.splitTextToSize(pdfText(evalSummary), CONTENT_W - 6) as string[])[0] ?? '', MARGIN + 3, y + 9.4);
  y += 16.5;

  // UNBROKEN Expense Block (Heading + Horizontal Bar Chart + Table kept together!)
  const expCatsCount = Math.max(1, analysis.expenseByCategory.length);
  const expBarH = Math.min(34, Math.max(18, 8 + Math.min(5, expCatsCount) * 5.2));
  const estExpBlockH = 12 + expBarH + 4 + 9 + Math.min(8, expCatsCount) * 6.8;
  y = ensureSpace(doc, y, estExpBlockH, settings, analysis, sec3Title);

  y = drawSectionHeading(
    doc,
    y,
    'Rincian Pengeluaran Operasional',
    'Perbandingan belanja harian dari Laci Kasir (Tunai) vs Uang Owner / Transfer'
  );

  doc.setDrawColor(...rgb(C.border));
  doc.roundedRect(MARGIN, y, CONTENT_W, expBarH, 2.2, 2.2, 'S');
  doc.addImage(expenseBarImg, 'PNG', MARGIN + 1, y + 1, CONTENT_W - 2, expBarH - 2);
  y += expBarH + 3;

  const expRows =
    analysis.expenseByCategory.length > 0
      ? analysis.expenseByCategory.map((e) => [
          e.category,
          formatRp(e.cashDrawer),
          formatRp(e.ownerTransfer),
          formatRp(e.total),
          formatPctId(e.sharePct),
        ])
      : [['Belum ada pengeluaran operasional tercatat', 'Rp 0', 'Rp 0', 'Rp 0', '0,0%']];

  autoTable(doc, {
    startY: y,
    margin: { left: MARGIN, right: MARGIN },
    head: [['Kategori Pengeluaran', 'Laci Kasir (Tunai)', 'Uang Owner / Transfer', 'Total Biaya', 'Porsi']],
    body: expRows.map((r) => r.map((c) => pdfText(c))),
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.4,
      cellPadding: { top: 2.1, right: 2.6, bottom: 2.1, left: 2.6 },
      lineColor: rgb(C.border),
      lineWidth: 0.2,
      textColor: rgb(C.espresso),
    },
    headStyles: {
      fillColor: rgb(C.maroonDeep),
      textColor: rgb(C.white),
      fontStyle: 'bold',
      fontSize: 7.3,
    },
    columnStyles: {
      0: { cellWidth: 64, fontStyle: 'bold' },
      1: { cellWidth: 34, halign: 'right' },
      2: { cellWidth: 36, halign: 'right' },
      3: { cellWidth: 30, halign: 'right', fontStyle: 'bold' },
      4: { cellWidth: 18, halign: 'right' },
    },
    rowPageBreak: 'avoid',
  });

  // ---- BAGIAN 4: ARAH KEPUTUSAN & RENCANA TINDAK LANJUT ----
  onProgress?.('Menyusun Bagian 4: Peta Aksi & Tindak Lanjut...');
  await yieldFrame();

  doc.addPage();
  const sec4Title = 'BAGIAN 4: ARAH KEPUTUSAN & RENCANA TINDAK LANJUT';
  y = drawCompactPageHeader(doc, settings, analysis, sec4Title);

  y = drawActionStepper(doc, y, analysis);
  y = drawKeepImproveSideBySide(doc, y, analysis);
  y = drawStrategyBox(doc, y, analysis);
  y = drawRoleMatrix(doc, y, analysis, settings, sec4Title);
  drawSignatureBlock(doc, y, analysis, settings, sec4Title);

  // ---- DYNAMIC FOOTER ON EVERY FINAL PAGE ----
  applyFootersToAllPages(doc);

  onProgress?.('Mengunduh file PDF...');
  await yieldFrame();

  const filename = getExecutivePdfFilename(analysis.bounds);
  doc.save(filename);
  return filename;
}
