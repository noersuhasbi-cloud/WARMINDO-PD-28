import type { CashEntry, MenuItem, ShiftRecord, Transaction } from '../types';
import {
  formatDateShort,
  formatRp,
  getLineUnitHpp,
  getLineUnitPrice,
  getTodayKey,
  shiftWibDateKey,
  toLocalDateKey,
  wibHourFromIso,
  WIB_TIMEZONE,
} from './format';

export type ExecutivePeriodType = 'daily' | 'weekly' | 'monthly' | 'yearly' | 'active_filter';

export interface ExecutivePeriodBounds {
  type: ExecutivePeriodType;
  displayTypeLabel: 'Harian' | 'Mingguan' | 'Bulanan' | 'Tahunan';
  label: string;
  fileSlug: string;
  startKey: string; // YYYY-MM-DD (empty string means all time)
  endKey: string;   // YYYY-MM-DD (empty string means all time)
  prevStartKey: string;
  prevEndKey: string;
  prevLabel: string;
  trendGranularity: 'hour' | 'day' | 'month';
}

export interface GrowthMetric {
  pct: number | null;
  label: string;
  direction: 'up' | 'down' | 'flat' | 'na';
}

export interface MenuPerfItem {
  name: string;
  category: string;
  qty: number;
  revenue: number;
  hpp: number;
  profit: number;
  marginPct: number;
  profitSharePct: number;
}

export interface ExpenseCategoryBreakdown {
  category: string;
  total: number;
  cashDrawer: number;
  ownerTransfer: number;
  sharePct: number;
}

export interface TrendBucket {
  key: string;
  label: string;
  omzet: number;
  labaBersih: number;
  txCount: number;
}

export interface HourStat {
  hour: number;
  label: string;
  txCount: number;
  omzet: number;
}

export type HealthStatusCode = 'OPTIMAL' | 'WARNING' | 'CRITICAL' | 'EMPTY';
export type PillarTone = 'emerald' | 'amber' | 'crimson' | 'slate';

export interface HealthPillar {
  id: 'profit' | 'opex' | 'kasbon' | 'shift' | 'activity';
  label: string;
  shortLabel: string;
  score: number;
  max: number;
  pct: number;
  shortStatus: 'Sangat Baik' | 'Cukup Baik' | 'Waspada' | 'Kritis' | 'Belum Dinilai';
  tone: PillarTone;
  detail: string;
}

export interface PaymentItemBreakdown {
  key: 'tunai' | 'qris' | 'transfer' | 'kasbon';
  label: string;
  color: string;
  amount: number;
  count: number;
  pct: number; // ALWAYS based on Total Omzet Bersih
}

export interface Per10kBreakdown {
  hppAmount: number;
  opexAmount: number;
  netProfitAmount: number;
  hppPct: number;
  opexPct: number;
  netProfitPct: number;
  narrative: string;
}

export interface ActionStep {
  badge: string;
  headline: string;
  detail: string;
  tone: 'emerald' | 'crimson' | 'gold';
}

export interface ConsistencyAuditResult {
  isValid: boolean;
  pillarSum: number;
  pillarMaxSum: number;
  healthScoreMatches: boolean;
  pnlMatches: boolean;
  paymentPctSum: number;
  paymentPctMatches: boolean;
  warnings: string[];
}

export interface ExecutiveAnalysis {
  bounds: ExecutivePeriodBounds;
  isDemoMode: boolean;
  pendingSyncCount: number;
  generatedAtIso: string;
  generatedAtWibLabel: string; // e.g. "26 Des 2026, 01.21 WIB"

  // Core Financial Metrics
  omzetKotor: number;     // Penjualan kotor sebelum diskon (subtotal)
  totalDiskon: number;    // Diskon transaksi
  omzetBersih: number;    // Uang penjualan masuk bersih (Penjualan Kotor - Diskon)
  totalHpp: number;       // Modal bahan terpakai (HPP)
  hppRatioPct: number;
  labaKotor: number;      // Untung jualan (Omzet Bersih - Total HPP)
  grossMarginPct: number;
  totalExpense: number;   // Biaya belanja & operasional
  expenseCashDrawer: number;
  expenseOwnerTransfer: number;
  opexRatioPct: number;
  labaBersih: number;     // Untung bersih (Laba Kotor - Total Pengeluaran)
  netMarginPct: number;
  totalCashIn: number;    // Tambahan modal masuk (bukan omzet)

  // Volume & Cashflow
  txCount: number;
  aov: number;            // Rata-rata belanja per pelanggan (AOV)
  activeDaysCount: number;
  unpaidKasbonTotal: number;    // Total kasbon belum lunas (aktif di mode berjalan)
  periodKasbonSales: number;    // Penjualan via kasbon dalam periode terpilih
  kasbonRatioPct: number;       // unpaidKasbonTotal / omzetBersih * 100

  // Payment Breakdown (Unified basis: Total Omzet Bersih)
  paymentBreakdown: {
    tunai: { amount: number; count: number; pct: number };
    qris: { amount: number; count: number; pct: number };
    transfer: { amount: number; count: number; pct: number };
    kasbon: { amount: number; count: number; pct: number };
  };
  paymentItems: PaymentItemBreakdown[]; // Transfer included ONLY if amount > 0

  // Period Comparison
  previous: {
    omzetBersih: number;
    labaBersih: number;
    txCount: number;
  };
  growth: {
    omzet: GrowthMetric;
    labaBersih: GrowthMetric;
    txCount: GrowthMetric;
  };

  // Peak Hours
  hourlyStats: HourStat[];
  top3PeakHours: HourStat[];
  peakWindowLabel: string;
  quietestActiveHour: HourStat | null;

  // Trend Series
  trendSeries: TrendBucket[];
  trendNarrative: string;

  // Plain-language Callouts
  per10kBreakdown: Per10kBreakdown;
  paymentCallout: string;
  peakHoursCallout: string;
  kasbonCallout: string;

  // Menu Engineering
  menuPerformance: MenuPerfItem[];
  top5BestSellers: MenuPerfItem[];
  top5MostProfitable: MenuPerfItem[];
  lowMarginMenus: MenuPerfItem[];
  slowMovingMenus: { name: string; category: string; qty: number; marginPct: number }[];

  // Expense Breakdown
  expenseByCategory: ExpenseCategoryBreakdown[];

  // Shift & Cash Discipline Audit
  shiftAudit: {
    closedShiftCount: number;
    cumulativeVariance: number;
    negativeVarianceCount: number;
    totalNegativeVariance: number;
    statusLabel: 'Klop' | 'Minus' | 'Plus' | 'Belum ada shift';
  };

  // Digital & Data Integrity (Consistent single basis!)
  digitalMetrics: {
    nonCashAmount: number;
    cashAmount: number;
    nonCashTxCount: number;
    settledAmount: number;
    nonCashOfOmzetPct: number;    // PRIMARY: nonCashAmount / omzetBersih * 100
    nonCashOfSettledPct: number;  // SECONDARY (explicitly labeled): nonCashAmount / (tunai+qris+transfer) * 100
    nonCashAdoptionPct: number;   // Alias of primary basis (nonCashOfOmzetPct) for zero ambiguity
    hppCompletenessPct: number;
    totalOrderItems: number;
    itemsWithHpp: number;
  };

  // Health Score & EXACT 5 Pillars (30 + 20 + 20 + 15 + 15 = 100)
  healthScore: number;
  healthStatus: HealthStatusCode;
  healthStatusLabel: string;
  healthPillars: HealthPillar[];
  healthComponents: { label: string; score: number; max: number }[];
  executiveVerdict: string;

  // Consistency Audit
  consistency: ConsistencyAuditResult;

  // Strategic Insights & Stepper
  actionStepper: {
    keep: ActionStep;
    improve: ActionStep;
    target: ActionStep;
  };
  keepPoints: string[];
  improvePoints: string[];
  strategyPoints: string[];
  roleBriefs: {
    manajerOperasional: string[];
    direkturOperasionalCoo: string[];
    cto: string[];
  };
}

const MONTH_NAMES_ID = [
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
];

const MONTH_NAMES_FULL_ID = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

/**
 * Format percentage consistently with 1 decimal and Indonesian comma, e.g. "57,8%".
 */
export function formatPctId(value: number): string {
  const safe = Number.isFinite(value) ? round1(value) : 0;
  return `${safe.toFixed(1).replace('.', ',')}%`;
}

/**
 * Format ISO timestamp strictly as "DD MMM YYYY, HH.mm WIB" (e.g. "26 Des 2026, 01.21 WIB").
 */
export function formatWibDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: WIB_TIMEZONE,
    day: '2-digit',
    month: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(d);

  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  const monthNum = Number(parts.find((p) => p.type === 'month')?.value ?? '1');
  const year = parts.find((p) => p.type === 'year')?.value ?? '';
  const hour = parts.find((p) => p.type === 'hour')?.value ?? '00';
  const minute = parts.find((p) => p.type === 'minute')?.value ?? '00';
  const monthName = MONTH_NAMES_ID[Math.max(0, Math.min(11, monthNum - 1))] ?? 'Jan';

  return `${day} ${monthName} ${year}, ${hour}.${minute} WIB`;
}

function round1(val: number): number {
  return Number.isFinite(val) ? Math.round(val * 10) / 10 : 0;
}

function daysBetweenInclusive(startKey: string, endKey: string): number {
  const s = new Date(`${startKey}T12:00:00+07:00`).getTime();
  const e = new Date(`${endKey}T12:00:00+07:00`).getTime();
  if (!Number.isFinite(s) || !Number.isFinite(e) || e < s) return 1;
  return Math.round((e - s) / 86_400_000) + 1;
}

function lastDayOfMonth(year: number, month1To12: number): number {
  return new Date(Date.UTC(year, month1To12, 0)).getUTCDate();
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function resolveExecutivePeriodBounds(params: {
  type: ExecutivePeriodType;
  dailyDate?: string;      // YYYY-MM-DD
  weeklyEndDate?: string;  // YYYY-MM-DD (7-day window ending here)
  monthlyValue?: string;   // YYYY-MM
  yearlyValue?: string;    // YYYY
  activeStartKey?: string;
  activeEndKey?: string;
}): ExecutivePeriodBounds {
  const today = getTodayKey();

  if (params.type === 'daily') {
    const d =
      params.dailyDate && /^\d{4}-\d{2}-\d{2}$/.test(params.dailyDate) ? params.dailyDate : today;
    const prev = shiftWibDateKey(d, -1);
    return {
      type: 'daily',
      displayTypeLabel: 'Harian',
      label: formatDateShort(`${d}T12:00:00+07:00`),
      fileSlug: d,
      startKey: d,
      endKey: d,
      prevStartKey: prev,
      prevEndKey: prev,
      prevLabel: formatDateShort(`${prev}T12:00:00+07:00`),
      trendGranularity: 'hour',
    };
  }

  if (params.type === 'weekly') {
    const endKey =
      params.weeklyEndDate && /^\d{4}-\d{2}-\d{2}$/.test(params.weeklyEndDate)
        ? params.weeklyEndDate
        : today;
    const startKey = shiftWibDateKey(endKey, -6);
    const prevEndKey = shiftWibDateKey(startKey, -1);
    const prevStartKey = shiftWibDateKey(prevEndKey, -6);
    return {
      type: 'weekly',
      displayTypeLabel: 'Mingguan',
      label: `${formatDateShort(`${startKey}T12:00:00+07:00`)} - ${formatDateShort(`${endKey}T12:00:00+07:00`)}`,
      fileSlug: `${startKey}_sd_${endKey}`,
      startKey,
      endKey,
      prevStartKey,
      prevEndKey,
      prevLabel: `${formatDateShort(`${prevStartKey}T12:00:00+07:00`)} - ${formatDateShort(`${prevEndKey}T12:00:00+07:00`)}`,
      trendGranularity: 'day',
    };
  }

  if (params.type === 'monthly') {
    const raw =
      params.monthlyValue && /^\d{4}-\d{2}$/.test(params.monthlyValue)
        ? params.monthlyValue
        : today.slice(0, 7);
    const [yStr, mStr] = raw.split('-');
    const year = Number(yStr);
    const month = Number(mStr);
    const startKey = `${year}-${pad2(month)}-01`;
    const endKey = `${year}-${pad2(month)}-${pad2(lastDayOfMonth(year, month))}`;

    const prevMonth = month === 1 ? 12 : month - 1;
    const prevYear = month === 1 ? year - 1 : year;
    const prevStartKey = `${prevYear}-${pad2(prevMonth)}-01`;
    const prevEndKey = `${prevYear}-${pad2(prevMonth)}-${pad2(lastDayOfMonth(prevYear, prevMonth))}`;

    return {
      type: 'monthly',
      displayTypeLabel: 'Bulanan',
      label: `${MONTH_NAMES_FULL_ID[month - 1] ?? mStr} ${year}`,
      fileSlug: `${year}-${pad2(month)}`,
      startKey,
      endKey,
      prevStartKey,
      prevEndKey,
      prevLabel: `${MONTH_NAMES_FULL_ID[prevMonth - 1] ?? pad2(prevMonth)} ${prevYear}`,
      trendGranularity: 'day',
    };
  }

  if (params.type === 'yearly') {
    const year =
      params.yearlyValue && /^\d{4}$/.test(params.yearlyValue)
        ? Number(params.yearlyValue)
        : Number(today.slice(0, 4));
    const prevYear = year - 1;
    return {
      type: 'yearly',
      displayTypeLabel: 'Tahunan',
      label: `Tahun ${year}`,
      fileSlug: `${year}`,
      startKey: `${year}-01-01`,
      endKey: `${year}-12-31`,
      prevStartKey: `${prevYear}-01-01`,
      prevEndKey: `${prevYear}-12-31`,
      prevLabel: `Tahun ${prevYear}`,
      trendGranularity: 'month',
    };
  }

  // active_filter
  const startKey = params.activeStartKey || '';
  const endKey = params.activeEndKey || '';
  if (!startKey || !endKey) {
    return {
      type: 'active_filter',
      displayTypeLabel: 'Tahunan',
      label: 'Seluruh Periode Tercatat',
      fileSlug: `Semua_${today}`,
      startKey: '',
      endKey: '',
      prevStartKey: '',
      prevEndKey: '',
      prevLabel: 'Belum ada pembanding',
      trendGranularity: 'month',
    };
  }

  const span = daysBetweenInclusive(startKey, endKey);
  const prevEndKey = shiftWibDateKey(startKey, -1);
  const prevStartKey = shiftWibDateKey(prevEndKey, -(span - 1));
  const displayTypeLabel: ExecutivePeriodBounds['displayTypeLabel'] =
    span === 1 ? 'Harian' : span <= 7 ? 'Mingguan' : span <= 35 ? 'Bulanan' : 'Tahunan';
  const trendGranularity: ExecutivePeriodBounds['trendGranularity'] =
    span === 1 ? 'hour' : span <= 90 ? 'day' : 'month';

  return {
    type: 'active_filter',
    displayTypeLabel,
    label:
      startKey === endKey
        ? formatDateShort(`${startKey}T12:00:00+07:00`)
        : `${formatDateShort(`${startKey}T12:00:00+07:00`)} - ${formatDateShort(`${endKey}T12:00:00+07:00`)}`,
    fileSlug: startKey === endKey ? startKey : `${startKey}_sd_${endKey}`,
    startKey,
    endKey,
    prevStartKey,
    prevEndKey,
    prevLabel:
      prevStartKey === prevEndKey
        ? formatDateShort(`${prevStartKey}T12:00:00+07:00`)
        : `${formatDateShort(`${prevStartKey}T12:00:00+07:00`)} - ${formatDateShort(`${prevEndKey}T12:00:00+07:00`)}`,
    trendGranularity,
  };
}

export function getExecutivePdfFilename(bounds: ExecutivePeriodBounds): string {
  const safeSlug = bounds.fileSlug.replace(/[^A-Za-z0-9_-]/g, '_');
  return `Laporan_Eksekutif_Warkop_PD_28_${bounds.displayTypeLabel}_${safeSlug}.pdf`;
}

function inDateBounds(iso: string, startKey: string, endKey: string): boolean {
  const key = toLocalDateKey(iso);
  if (!key) return false;
  if (startKey && key < startKey) return false;
  if (endKey && key > endKey) return false;
  return true;
}

function computeGrowth(current: number, previous: number, hasPrevBounds: boolean): GrowthMetric {
  if (!hasPrevBounds || previous === 0) {
    return {
      pct: null,
      label: 'Belum ada data pembanding',
      direction: 'na',
    };
  }
  const pct = round1(((current - previous) / Math.abs(previous)) * 100);
  const sign = pct > 0 ? '+' : '';
  return {
    pct,
    label: `${sign}${pct.toFixed(1).replace('.', ',')}%`,
    direction: pct > 0 ? 'up' : pct < 0 ? 'down' : 'flat',
  };
}

function scoreTone(score: number, max: number): { status: HealthPillar['shortStatus']; tone: PillarTone } {
  const ratio = max > 0 ? score / max : 0;
  if (ratio >= 0.8) return { status: 'Sangat Baik', tone: 'emerald' };
  if (ratio >= 0.6) return { status: 'Cukup Baik', tone: 'amber' };
  if (ratio >= 0.4) return { status: 'Waspada', tone: 'amber' };
  return { status: 'Kritis', tone: 'crimson' };
}

/**
 * Mandatory internal mathematical consistency audit run BEFORE rendering Page 1.
 */
export function validateReportConsistency(
  analysis: Omit<ExecutiveAnalysis, 'consistency'>
): ConsistencyAuditResult {
  const warnings: string[] = [];

  const pillarSum = analysis.healthPillars.reduce((s, p) => s + p.score, 0);
  const pillarMaxSum = analysis.healthPillars.reduce((s, p) => s + p.max, 0);
  const hasFivePillars = analysis.healthPillars.length === 5;
  const maxSumValid = pillarMaxSum === 100;
  const healthScoreMatches =
    hasFivePillars && maxSumValid && pillarSum === analysis.healthScore;

  if (!hasFivePillars) {
    warnings.push(`Jumlah pilar skor (${analysis.healthPillars.length}) tidak tepat 5.`);
  }
  if (!maxSumValid) {
    warnings.push(`Total bobot maksimal pilar (${pillarMaxSum}) tidak sama dengan 100.`);
  }
  if (pillarSum !== analysis.healthScore) {
    warnings.push(`Penjumlahan pilar (${pillarSum}) berbeda dengan total skor (${analysis.healthScore}).`);
  }

  // Verify P&L arithmetic
  const calcOmzetBersih = analysis.omzetKotor - analysis.totalDiskon;
  const calcLabaKotor = analysis.omzetBersih - analysis.totalHpp;
  const calcLabaBersih = analysis.labaKotor - analysis.totalExpense;
  const pnlMatches =
    Math.abs(calcOmzetBersih - analysis.omzetBersih) <= 1 &&
    Math.abs(calcLabaKotor - analysis.labaKotor) <= 1 &&
    Math.abs(calcLabaBersih - analysis.labaBersih) <= 1;

  if (!pnlMatches) {
    warnings.push('Terdapat selisih aritmatika pada Laporan Laba Rugi.');
  }

  // Verify unified payment percentage basis (all divided by omzetBersih)
  const paymentPctSum = round1(
    analysis.paymentItems.reduce((s, item) => s + item.pct, 0)
  );
  const paymentPctMatches =
    analysis.omzetBersih === 0
      ? paymentPctSum === 0
      : Math.abs(paymentPctSum - 100) <= 0.25;

  if (!paymentPctMatches) {
    warnings.push(`Total persentase metode pembayaran (${formatPctId(paymentPctSum)}) melampaui toleransi 100%.`);
  }

  return {
    isValid: warnings.length === 0,
    pillarSum,
    pillarMaxSum,
    healthScoreMatches,
    pnlMatches,
    paymentPctSum,
    paymentPctMatches,
    warnings,
  };
}

export function computeExecutiveAnalysis(input: {
  bounds: ExecutivePeriodBounds;
  transactions: Transaction[];
  cashEntries: CashEntry[];
  shifts: ShiftRecord[];
  menus: MenuItem[];
  isDemoMode: boolean;
  pendingSyncCount: number;
}): ExecutiveAnalysis {
  const { bounds, transactions, cashEntries, shifts, menus, isDemoMode, pendingSyncCount } = input;
  const hasPrevBounds = Boolean(bounds.prevStartKey && bounds.prevEndKey);
  const generatedAtIso = new Date().toISOString();
  const generatedAtWibLabel = formatWibDateTime(generatedAtIso);

  // Filter current period
  const curTx = transactions.filter((t) => inDateBounds(t.createdAt, bounds.startKey, bounds.endKey));
  const curCash = cashEntries.filter((e) => inDateBounds(e.createdAt, bounds.startKey, bounds.endKey));
  const curExpenses = curCash.filter((e) => e.type === 'expense');
  const curCashIn = curCash.filter((e) => e.type === 'cash_in');
  const curClosedShifts = shifts.filter(
    (s) => s.closedAt !== null && inDateBounds(s.closedAt, bounds.startKey, bounds.endKey)
  );

  // Filter previous period for comparison
  const prevTx = hasPrevBounds
    ? transactions.filter((t) => inDateBounds(t.createdAt, bounds.prevStartKey, bounds.prevEndKey))
    : [];
  const prevExpenses = hasPrevBounds
    ? cashEntries.filter(
        (e) => e.type === 'expense' && inDateBounds(e.createdAt, bounds.prevStartKey, bounds.prevEndKey)
      )
    : [];

  // Financial aggregates (strictly consistent formulas)
  const omzetKotor = curTx.reduce((s, t) => s + t.subtotal, 0);
  const totalDiskon = curTx.reduce((s, t) => s + t.discountAmount, 0);
  const omzetBersih = omzetKotor - totalDiskon;
  const totalHpp = curTx.reduce((s, t) => s + t.totalHpp, 0);
  const labaKotor = omzetBersih - totalHpp;
  const hppRatioPct = omzetBersih > 0 ? round1((totalHpp / omzetBersih) * 100) : 0;
  const grossMarginPct = omzetBersih > 0 ? round1((labaKotor / omzetBersih) * 100) : 0;

  const totalExpense = curExpenses.reduce((s, e) => s + e.amount, 0);
  const expenseCashDrawer = curExpenses
    .filter((e) => e.paymentSource === 'tunai')
    .reduce((s, e) => s + e.amount, 0);
  const expenseOwnerTransfer = curExpenses
    .filter((e) => e.paymentSource === 'transfer')
    .reduce((s, e) => s + e.amount, 0);
  const opexRatioPct = omzetBersih > 0 ? round1((totalExpense / omzetBersih) * 100) : 0;

  const totalCashIn = curCashIn.reduce((s, e) => s + e.amount, 0);
  const labaBersih = labaKotor - totalExpense;
  const netMarginPct = omzetBersih > 0 ? round1((labaBersih / omzetBersih) * 100) : 0;

  const txCount = curTx.length;
  const aov = txCount > 0 ? Math.round(omzetBersih / txCount) : 0;
  const activeDaysSet = new Set(curTx.map((t) => toLocalDateKey(t.createdAt)).filter(Boolean));
  const activeDaysCount = activeDaysSet.size;

  // Kasbon (active unpaid across current mode)
  const unpaidKasbonTotal = transactions
    .filter((t) => t.paymentMethod === 'kasbon')
    .reduce((s, t) => s + Math.max(0, t.total - t.paidAmount), 0);
  const periodKasbonSales = curTx
    .filter((t) => t.paymentMethod === 'kasbon')
    .reduce((s, t) => s + t.total, 0);
  const kasbonRatioPct =
    omzetBersih > 0
      ? round1((unpaidKasbonTotal / omzetBersih) * 100)
      : unpaidKasbonTotal > 0
        ? 100
        : 0;

  // Payment breakdown (SINGLE UNIFIED BASIS: nilai_metode / omzetBersih * 100)
  const payMap = {
    tunai: { amount: 0, count: 0 },
    qris: { amount: 0, count: 0 },
    transfer: { amount: 0, count: 0 },
    kasbon: { amount: 0, count: 0 },
  };
  for (const t of curTx) {
    const method = String(t.paymentMethod).toLowerCase();
    const txNet = t.subtotal - t.discountAmount;
    if (method === 'tunai') {
      payMap.tunai.amount += txNet;
      payMap.tunai.count += 1;
    } else if (method === 'qris') {
      payMap.qris.amount += txNet;
      payMap.qris.count += 1;
    } else if (method === 'transfer') {
      payMap.transfer.amount += txNet;
      payMap.transfer.count += 1;
    } else if (method === 'kasbon') {
      payMap.kasbon.amount += txNet;
      payMap.kasbon.count += 1;
    }
  }

  const pctOfOmzet = (amount: number) =>
    omzetBersih > 0 ? round1((amount / omzetBersih) * 100) : 0;

  const paymentBreakdown = {
    tunai: { ...payMap.tunai, pct: pctOfOmzet(payMap.tunai.amount) },
    qris: { ...payMap.qris, pct: pctOfOmzet(payMap.qris.amount) },
    transfer: { ...payMap.transfer, pct: pctOfOmzet(payMap.transfer.amount) },
    kasbon: { ...payMap.kasbon, pct: pctOfOmzet(payMap.kasbon.amount) },
  };

  // Transfer is included ONLY if amount > 0 (confirmed user preference)
  const paymentItems: PaymentItemBreakdown[] = [
    {
      key: 'tunai',
      label: 'Tunai',
      color: '#15803D',
      ...paymentBreakdown.tunai,
    },
    {
      key: 'qris',
      label: 'QRIS',
      color: '#1D4ED8',
      ...paymentBreakdown.qris,
    },
    ...(paymentBreakdown.transfer.amount > 0
      ? [
          {
            key: 'transfer' as const,
            label: 'Transfer',
            color: '#0284C7',
            ...paymentBreakdown.transfer,
          },
        ]
      : []),
    {
      key: 'kasbon',
      label: 'Kasbon',
      color: '#D97706',
      ...paymentBreakdown.kasbon,
    },
  ];

  // Previous period comparison
  const prevOmzet = prevTx.reduce((s, t) => s + (t.subtotal - t.discountAmount), 0);
  const prevHpp = prevTx.reduce((s, t) => s + t.totalHpp, 0);
  const prevExp = prevExpenses.reduce((s, e) => s + e.amount, 0);
  const prevLabaBersih = prevOmzet - prevHpp - prevExp;
  const prevTxCount = prevTx.length;

  const growth = {
    omzet: computeGrowth(omzetBersih, prevOmzet, hasPrevBounds),
    labaBersih: computeGrowth(labaBersih, prevLabaBersih, hasPrevBounds),
    txCount: computeGrowth(txCount, prevTxCount, hasPrevBounds),
  };

  // Peak Hours WIB
  const hourBuckets: HourStat[] = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    label: `${pad2(hour)}:00`,
    txCount: 0,
    omzet: 0,
  }));
  for (const t of curTx) {
    const h = wibHourFromIso(t.createdAt);
    if (h >= 0 && h <= 23) {
      hourBuckets[h].txCount += 1;
      hourBuckets[h].omzet += t.subtotal - t.discountAmount;
    }
  }
  const activeHours = hourBuckets.filter((h) => h.txCount > 0);
  const top3PeakHours = [...activeHours]
    .sort((a, b) => b.txCount - a.txCount || b.omzet - a.omzet)
    .slice(0, 3);
  const quietestActiveHour =
    activeHours.length > 1
      ? [...activeHours].sort((a, b) => a.txCount - b.txCount || a.omzet - b.omzet)[0]
      : null;

  let peakWindowLabel = 'Belum ada';
  if (top3PeakHours.length > 0) {
    const hMin = Math.min(...top3PeakHours.map((p) => p.hour));
    const hMax = Math.max(...top3PeakHours.map((p) => p.hour)) + 1;
    peakWindowLabel = `${pad2(hMin)}:00 - ${pad2(hMax % 24)}:00 WIB`;
  }

  // Trend series
  const trendMap = new Map<string, { label: string; omzet: number; hpp: number; biaya: number; txCount: number }>();
  if (bounds.trendGranularity === 'hour') {
    for (const t of curTx) {
      const h = wibHourFromIso(t.createdAt);
      const k = pad2(h);
      const bucket = trendMap.get(k) ?? { label: `${k}:00`, omzet: 0, hpp: 0, biaya: 0, txCount: 0 };
      bucket.omzet += t.subtotal - t.discountAmount;
      bucket.hpp += t.totalHpp;
      bucket.txCount += 1;
      trendMap.set(k, bucket);
    }
    for (const e of curExpenses) {
      const h = wibHourFromIso(e.createdAt);
      const k = pad2(h);
      const bucket = trendMap.get(k) ?? { label: `${k}:00`, omzet: 0, hpp: 0, biaya: 0, txCount: 0 };
      bucket.biaya += e.amount;
      trendMap.set(k, bucket);
    }
  } else if (bounds.trendGranularity === 'month') {
    for (const t of curTx) {
      const dKey = toLocalDateKey(t.createdAt);
      const mKey = dKey.slice(0, 7);
      const mIdx = Number(mKey.slice(5, 7)) - 1;
      const bucket = trendMap.get(mKey) ?? {
        label: `${MONTH_NAMES_ID[mIdx] ?? mKey} ${mKey.slice(2, 4)}`,
        omzet: 0,
        hpp: 0,
        biaya: 0,
        txCount: 0,
      };
      bucket.omzet += t.subtotal - t.discountAmount;
      bucket.hpp += t.totalHpp;
      bucket.txCount += 1;
      trendMap.set(mKey, bucket);
    }
    for (const e of curExpenses) {
      const dKey = toLocalDateKey(e.createdAt);
      const mKey = dKey.slice(0, 7);
      const mIdx = Number(mKey.slice(5, 7)) - 1;
      const bucket = trendMap.get(mKey) ?? {
        label: `${MONTH_NAMES_ID[mIdx] ?? mKey} ${mKey.slice(2, 4)}`,
        omzet: 0,
        hpp: 0,
        biaya: 0,
        txCount: 0,
      };
      bucket.biaya += e.amount;
      trendMap.set(mKey, bucket);
    }
  } else {
    for (const t of curTx) {
      const dKey = toLocalDateKey(t.createdAt);
      const bucket = trendMap.get(dKey) ?? {
        label: `${dKey.slice(8, 10)}/${dKey.slice(5, 7)}`,
        omzet: 0,
        hpp: 0,
        biaya: 0,
        txCount: 0,
      };
      bucket.omzet += t.subtotal - t.discountAmount;
      bucket.hpp += t.totalHpp;
      bucket.txCount += 1;
      trendMap.set(dKey, bucket);
    }
    for (const e of curExpenses) {
      const dKey = toLocalDateKey(e.createdAt);
      const bucket = trendMap.get(dKey) ?? {
        label: `${dKey.slice(8, 10)}/${dKey.slice(5, 7)}`,
        omzet: 0,
        hpp: 0,
        biaya: 0,
        txCount: 0,
      };
      bucket.biaya += e.amount;
      trendMap.set(dKey, bucket);
    }
  }

  const trendSeries: TrendBucket[] = Array.from(trendMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, v]) => ({
      key,
      label: v.label,
      omzet: v.omzet,
      labaBersih: v.omzet - v.hpp - v.biaya,
      txCount: v.txCount,
    }));

  // Plain-language trend narrative
  let trendNarrative = 'Belum ada penjualan pada periode ini sehingga pola naik-turun belum terlihat.';
  if (trendSeries.length > 0) {
    const unitWord =
      bounds.trendGranularity === 'hour'
        ? 'jam'
        : bounds.trendGranularity === 'month'
          ? 'bulan'
          : 'hari';
    const sortedByOmzet = [...trendSeries].sort((a, b) => b.omzet - a.omzet);
    const highest = sortedByOmzet[0];
    const lowest = sortedByOmzet[sortedByOmzet.length - 1];
    const avgPerDay = activeDaysCount > 0 ? Math.round(omzetBersih / activeDaysCount) : 0;

    if (trendSeries.length === 1) {
      trendNarrative = `Aktivitas baru tercatat pada ${highest.label} (${formatRp(highest.omzet)} dari ${highest.txCount} transaksi). Lanjutkan pencatatan rutin agar tren antar ${unitWord} mulai terbaca.`;
    } else {
      trendNarrative = `Puncak penjualan terjadi pada ${highest.label} (${formatRp(highest.omzet)}), sedangkan titik terendah pada ${lowest.label} (${formatRp(lowest.omzet)}). Rata-rata penjualan per hari aktif adalah ${formatRp(avgPerDay)}.`;
    }
  }

  // Menu Engineering
  const menuAgg = new Map<string, { name: string; category: string; qty: number; revenue: number; hpp: number }>();
  let totalOrderItems = 0;
  let itemsWithHpp = 0;

  for (const tx of curTx) {
    for (const item of tx.items) {
      totalOrderItems += 1;
      const unitPrice = item.unitPriceSnapshot ?? getLineUnitPrice(item);
      const unitHpp = item.unitHppSnapshot ?? getLineUnitHpp(item);
      if (unitHpp > 0) itemsWithHpp += 1;
      const revenue = unitPrice * item.qty;
      const hpp = item.totalHppSnapshot ?? unitHpp * item.qty;
      const key = item.name.trim().toLowerCase();
      const prev = menuAgg.get(key) ?? {
        name: item.name,
        category: item.category || 'Umum',
        qty: 0,
        revenue: 0,
        hpp: 0,
      };
      prev.qty += item.qty;
      prev.revenue += revenue;
      prev.hpp += hpp;
      menuAgg.set(key, prev);
    }
  }

  const totalMenuProfit = Array.from(menuAgg.values()).reduce(
    (s, m) => s + (m.revenue - m.hpp),
    0
  );

  const menuPerformance: MenuPerfItem[] = Array.from(menuAgg.values())
    .map((m) => {
      const profit = m.revenue - m.hpp;
      const marginPct = m.revenue > 0 ? round1((profit / m.revenue) * 100) : 0;
      const profitSharePct =
        totalMenuProfit > 0 ? round1((Math.max(0, profit) / totalMenuProfit) * 100) : 0;
      return {
        name: m.name,
        category: m.category,
        qty: m.qty,
        revenue: m.revenue,
        hpp: m.hpp,
        profit,
        marginPct,
        profitSharePct,
      };
    })
    .sort((a, b) => b.profit - a.profit || b.qty - a.qty);

  const top5MostProfitable = [...menuPerformance].slice(0, 5);
  const top5BestSellers = [...menuPerformance]
    .sort((a, b) => b.qty - a.qty || b.revenue - a.revenue)
    .slice(0, 5);
  const lowMarginMenus = [...menuPerformance]
    .filter((m) => m.marginPct < 35)
    .sort((a, b) => a.marginPct - b.marginPct);

  const qtyByMenuLower = new Map(
    menuPerformance.map((m) => [m.name.trim().toLowerCase(), m.qty])
  );
  const slowMovingMenus = menus
    .filter((m) => m.isAvailable)
    .map((m) => ({
      name: m.name,
      category: m.category,
      qty: qtyByMenuLower.get(m.name.trim().toLowerCase()) ?? 0,
      marginPct: m.sellPrice > 0 ? round1(((m.sellPrice - m.hpp) / m.sellPrice) * 100) : 0,
    }))
    .sort((a, b) => a.qty - b.qty || a.marginPct - b.marginPct)
    .slice(0, 5);

  // Expense Breakdown by Category
  const expCatMap = new Map<string, { cashDrawer: number; ownerTransfer: number }>();
  for (const e of curExpenses) {
    const prev = expCatMap.get(e.category) ?? { cashDrawer: 0, ownerTransfer: 0 };
    if (e.paymentSource === 'tunai') prev.cashDrawer += e.amount;
    else prev.ownerTransfer += e.amount;
    expCatMap.set(e.category, prev);
  }
  const expenseByCategory: ExpenseCategoryBreakdown[] = Array.from(expCatMap.entries())
    .map(([category, v]) => {
      const total = v.cashDrawer + v.ownerTransfer;
      return {
        category,
        total,
        cashDrawer: v.cashDrawer,
        ownerTransfer: v.ownerTransfer,
        sharePct: totalExpense > 0 ? round1((total / totalExpense) * 100) : 0,
      };
    })
    .sort((a, b) => b.total - a.total);

  // Shift & Cash Discipline Audit
  const cumulativeVariance = curClosedShifts.reduce((s, sh) => s + (sh.difference ?? 0), 0);
  const negativeShifts = curClosedShifts.filter((sh) => (sh.difference ?? 0) < 0);
  const totalNegativeVariance = negativeShifts.reduce((s, sh) => s + (sh.difference ?? 0), 0);
  const shiftStatusLabel: ExecutiveAnalysis['shiftAudit']['statusLabel'] =
    curClosedShifts.length === 0
      ? 'Belum ada shift'
      : cumulativeVariance === 0
        ? 'Klop'
        : cumulativeVariance < 0
          ? 'Minus'
          : 'Plus';

  // Digital & Data Integrity (SINGLE UNIFIED BASIS: % of Total Omzet Bersih)
  const nonCashAmount = payMap.qris.amount + payMap.transfer.amount;
  const nonCashTxCount = payMap.qris.count + payMap.transfer.count;
  const cashAmount = payMap.tunai.amount;
  const settledAmount = nonCashAmount + cashAmount;
  const nonCashOfOmzetPct = omzetBersih > 0 ? round1((nonCashAmount / omzetBersih) * 100) : 0;
  const nonCashOfSettledPct = settledAmount > 0 ? round1((nonCashAmount / settledAmount) * 100) : 0;
  const hppCompletenessPct =
    totalOrderItems > 0 ? round1((itemsWithHpp / totalOrderItems) * 100) : 0;

  // --- "Ke Mana Setiap Rp 10.000 Penjualan Pergi?" ---
  const hppPer10k = omzetBersih > 0 ? Math.round((totalHpp / omzetBersih) * 10_000) : 0;
  const opexPer10k = omzetBersih > 0 ? Math.round((totalExpense / omzetBersih) * 10_000) : 0;
  const netPer10k = omzetBersih > 0 ? 10_000 - hppPer10k - opexPer10k : 0;

  const per10kNarrative =
    omzetBersih <= 0
      ? 'Belum ada penjualan masuk pada periode ini untuk membagi setiap Rp 10.000 omzet.'
      : netPer10k >= 0
        ? `Dari setiap Rp 10.000 penjualan, ${formatRp(hppPer10k)} dipakai beli bahan, ${formatRp(opexPer10k)} untuk biaya harian, dan ${formatRp(netPer10k)} menjadi untung bersih.`
        : `Perhatian: setiap Rp 10.000 penjualan memerlukan ${formatRp(hppPer10k)} bahan dan ${formatRp(opexPer10k)} biaya harian sehingga masih kurang ${formatRp(Math.abs(netPer10k))}.`;

  const per10kBreakdown: Per10kBreakdown = {
    hppAmount: hppPer10k,
    opexAmount: opexPer10k,
    netProfitAmount: netPer10k,
    hppPct: hppRatioPct,
    opexPct: opexRatioPct,
    netProfitPct: netMarginPct,
    narrative: per10kNarrative,
  };

  // --- Plain-language Callouts ---
  const nonCashPer10 = txCount > 0 ? Math.round((nonCashTxCount / txCount) * 10) : 0;
  const paymentCallout =
    txCount === 0
      ? 'Belum ada transaksi tercatat untuk membaca kebiasaan bayar pelanggan.'
      : nonCashTxCount === 0
        ? `Seluruh ${txCount} transaksi masih memakai uang tunai atau kasbon. Ajak pelanggan memakai QRIS agar kas lebih rapi.`
        : `${nonCashPer10} dari 10 transaksi dibayar tanpa uang tunai (${formatPctId(nonCashOfOmzetPct)} dari total omzet${settledAmount > 0 ? ` · ${formatPctId(nonCashOfSettledPct)} dari transaksi lunas` : ''}).`;

  const peakHoursCallout =
    top3PeakHours.length === 0
      ? 'Belum ada pola jam ramai karena transaksi pada periode ini masih kosong.'
      : `Jam paling sibuk: ${peakWindowLabel} (puncak ${top3PeakHours[0].label} dengan ${top3PeakHours[0].txCount} transaksi). Pastikan stok dan tenaga siap 30 menit sebelumnya.`;

  const kasbonCallout =
    unpaidKasbonTotal <= 0
      ? 'Sangat baik: tidak ada uang penjualan yang tertahan di kasbon pelanggan (0,0% dari omzet). Batas aman ideal adalah di bawah 10%.'
      : kasbonRatioPct <= 10
        ? `Terkendali: masih ada ${formatRp(unpaidKasbonTotal)} uang penjualan (${formatPctId(kasbonRatioPct)}) belum dibayar pelanggan — masih di bawah batas aman 10%.`
        : `Perhatian: saat ini ada ${formatRp(unpaidKasbonTotal)} uang penjualan (${formatPctId(kasbonRatioPct)}) yang belum dibayar pelanggan — batas aman ideal adalah di bawah 10%. Segera jadwalkan penagihan.`;

  // --- 5-PILLAR OPERATIONAL HEALTH SCORECARD (EXACT SUM: 30+20+20+15+15 = 100) ---
  let healthPillars: HealthPillar[] = [];
  let healthScore = 0;
  let healthStatus: HealthStatusCode = 'EMPTY';
  let healthStatusLabel = 'BELUM ADA AKTIVITAS TRANSAKSI';

  if (txCount === 0) {
    healthPillars = [
      {
        id: 'profit',
        label: 'Keuntungan Usaha',
        shortLabel: 'Profitabilitas',
        score: 0,
        max: 30,
        pct: 0,
        shortStatus: 'Belum Dinilai',
        tone: 'slate',
        detail: '0 transaksi',
      },
      {
        id: 'opex',
        label: 'Kendali Biaya Harian',
        shortLabel: 'Biaya Harian',
        score: 0,
        max: 20,
        pct: 0,
        shortStatus: 'Belum Dinilai',
        tone: 'slate',
        detail: 'Belum dinilai',
      },
      {
        id: 'kasbon',
        label: 'Kelancaran Uang Masuk',
        shortLabel: 'Kasbon',
        score: 0,
        max: 20,
        pct: 0,
        shortStatus: 'Belum Dinilai',
        tone: 'slate',
        detail: unpaidKasbonTotal > 0 ? formatRp(unpaidKasbonTotal) : 'Rp 0',
      },
      {
        id: 'shift',
        label: 'Disiplin Laci Kas',
        shortLabel: 'Laci Kas',
        score: 0,
        max: 15,
        pct: 0,
        shortStatus: 'Belum Dinilai',
        tone: 'slate',
        detail: `${curClosedShifts.length} shift tutup`,
      },
      {
        id: 'activity',
        label: 'Aktivitas & Nilai Belanja',
        shortLabel: 'Aktivitas',
        score: 0,
        max: 15,
        pct: 0,
        shortStatus: 'Belum Dinilai',
        tone: 'slate',
        detail: '0 trx',
      },
    ];
  } else {
    // Pillar 1: Keuntungan Usaha / Profitabilitas (max 30 = GM 15 + NM 15)
    const gmScore =
      grossMarginPct >= 55 ? 15 : grossMarginPct >= 50 ? 13 : grossMarginPct >= 40 ? 9 : grossMarginPct >= 30 ? 5 : 2;
    const nmScore =
      netMarginPct >= 30 ? 15 : netMarginPct >= 25 ? 13 : netMarginPct >= 15 ? 9 : netMarginPct >= 5 ? 5 : 1;
    const p1 = gmScore + nmScore;

    // Pillar 2: Kendali Biaya Harian / Opex (max 20)
    const p2 =
      opexRatioPct <= 15 ? 20 : opexRatioPct <= 22 ? 17 : opexRatioPct <= 30 ? 12 : opexRatioPct <= 40 ? 7 : 3;

    // Pillar 3: Kelancaran Uang Masuk / Kasbon (max 20)
    const p3 =
      kasbonRatioPct === 0 ? 20 : kasbonRatioPct <= 5 ? 17 : kasbonRatioPct <= 10 ? 13 : kasbonRatioPct <= 25 ? 7 : 2;

    // Pillar 4: Kejujuran & Disiplin Laci Kas (max 15)
    const p4 =
      curClosedShifts.length === 0
        ? 10
        : negativeShifts.length === 0 && cumulativeVariance === 0
          ? 15
          : negativeShifts.length === 0
            ? 12
            : Math.abs(totalNegativeVariance) <= 20_000
              ? 8
              : 4;

    // Pillar 5: Aktivitas & Nilai Belanja Pelanggan (max 15 = AOV 10 + Volume 5)
    const aovScore = aov >= 25_000 ? 10 : aov >= 18_000 ? 8 : aov >= 15_000 ? 6 : aov >= 10_000 ? 4 : 2;
    const volScore = txCount >= 20 ? 5 : txCount >= 10 ? 4 : txCount >= 5 ? 3 : 2;
    const p5 = aovScore + volScore;

    const p1Tone = scoreTone(p1, 30);
    const p2Tone = scoreTone(p2, 20);
    const p3Tone = scoreTone(p3, 20);
    const p4Tone = scoreTone(p4, 15);
    const p5Tone = scoreTone(p5, 15);

    healthPillars = [
      {
        id: 'profit',
        label: 'Keuntungan Usaha',
        shortLabel: 'Profitabilitas',
        score: p1,
        max: 30,
        pct: round1((p1 / 30) * 100),
        shortStatus: p1Tone.status,
        tone: p1Tone.tone,
        detail: `Untung Bersih ${formatPctId(netMarginPct)}`,
      },
      {
        id: 'opex',
        label: 'Kendali Biaya Harian',
        shortLabel: 'Biaya Harian',
        score: p2,
        max: 20,
        pct: round1((p2 / 20) * 100),
        shortStatus: p2Tone.status,
        tone: p2Tone.tone,
        detail: `Rasio ${formatPctId(opexRatioPct)} omzet`,
      },
      {
        id: 'kasbon',
        label: 'Kelancaran Uang Masuk',
        shortLabel: 'Kasbon',
        score: p3,
        max: 20,
        pct: round1((p3 / 20) * 100),
        shortStatus: p3Tone.status,
        tone: p3Tone.tone,
        detail: `Tertahan ${formatPctId(kasbonRatioPct)}`,
      },
      {
        id: 'shift',
        label: 'Disiplin Laci Kas',
        shortLabel: 'Laci Kas',
        score: p4,
        max: 15,
        pct: round1((p4 / 15) * 100),
        shortStatus: p4Tone.status,
        tone: p4Tone.tone,
        detail:
          curClosedShifts.length === 0
            ? 'Belum ada tutup shift'
            : `Selisih ${formatRp(cumulativeVariance)}`,
      },
      {
        id: 'activity',
        label: 'Aktivitas & Nilai Belanja',
        shortLabel: 'Aktivitas',
        score: p5,
        max: 15,
        pct: round1((p5 / 15) * 100),
        shortStatus: p5Tone.status,
        tone: p5Tone.tone,
        detail: `AOV ${formatRp(aov)}`,
      },
    ];

    // Exact sum of the 5 pillars (guaranteed 0..100)
    healthScore = healthPillars.reduce((sum, p) => sum + p.score, 0);

    if (healthScore >= 80) {
      healthStatus = 'OPTIMAL';
      healthStatusLabel = 'SEHAT & OPTIMAL';
    } else if (healthScore >= 60) {
      healthStatus = 'WARNING';
      healthStatusLabel = 'CUKUP BAIK — PERLU OPTIMASI';
    } else {
      healthStatus = 'CRITICAL';
      healthStatusLabel = 'PERLU PERHATIAN SERIUS';
    }
  }

  const healthComponents = healthPillars.map((p) => ({
    label: p.shortLabel,
    score: p.score,
    max: p.max,
  }));

  // Most urgent attention sentence (NO hardcoded page number!)
  const urgentNote =
    txCount === 0
      ? 'Langkah terpenting sekarang adalah memastikan setiap transaksi dan belanja dicatat rutin di Kasir POS.'
      : kasbonRatioPct > 10
        ? `Hal paling mendesak: tagih piutang kasbon ${formatRp(unpaidKasbonTotal)} (${formatPctId(kasbonRatioPct)} dari omzet) agar uang masuk kembali lancar.`
        : hppRatioPct > 45
          ? `Hal paling mendesak: tekan porsi modal bahan (${formatPctId(hppRatioPct)}) dengan meninjau resep, porsi topping, atau harga jual menu margin tipis.`
          : opexRatioPct > 30
            ? `Hal paling mendesak: kendalikan biaya harian (${formatPctId(opexRatioPct)} dari omzet) terutama pada pos belanja terbesar.`
            : negativeShifts.length > 0
              ? `Hal paling mendesak: periksa ulang hitung fisik tutup shift karena terdapat ${negativeShifts.length} shift selisih minus (${formatRp(totalNegativeVariance)}).`
              : aov < 15_000
                ? `Hal paling mendesak: dorong rata-rata belanja pelanggan dari ${formatRp(aov)} lewat penawaran paket/topping sederhana.`
                : 'Tidak ada masalah besar — fokus berikutnya adalah memperbesar jumlah transaksi di jam ramai.';

  let executiveVerdict = '';
  if (txCount === 0) {
    executiveVerdict = `Belum ada transaksi tercatat pada periode ${bounds.label} sehingga kesehatan operasional belum dapat dinilai. ${urgentNote}`;
  } else if (healthStatus === 'OPTIMAL') {
    executiveVerdict = `Operasional ${bounds.displayTypeLabel.toLowerCase()} berjalan sehat dengan skor ${healthScore}/100. Dari ${txCount} transaksi, uang penjualan masuk ${formatRp(omzetBersih)} dengan untung bersih ${formatRp(labaBersih)} (${formatPctId(netMarginPct)}). ${urgentNote}`;
  } else if (healthStatus === 'WARNING') {
    executiveVerdict = `Operasional berjalan cukup baik dengan skor ${healthScore}/100, namun masih ada celah perbaikan. Penjualan bersih tercatat ${formatRp(omzetBersih)} dan untung bersih ${formatRp(labaBersih)} (${formatPctId(netMarginPct)}). ${urgentNote}`;
  } else {
    executiveVerdict = `Perhatian serius diperlukan karena skor kesehatan berada di ${healthScore}/100. Dari penjualan bersih ${formatRp(omzetBersih)}, untung bersih tercatat ${formatRp(labaBersih)} (${formatPctId(netMarginPct)}). ${urgentNote}`;
  }

  // --- RULE-BASED KEEP / IMPROVE / STRATEGY ---
  const keepPoints: string[] = [];
  const improvePoints: string[] = [];

  if (txCount === 0) {
    keepPoints.push(
      `Periode ${bounds.label} belum memiliki catatan penjualan (0 transaksi, Rp 0). Mulailah mencatat seluruh pesanan di Kasir POS agar kekuatan usaha terlihat jelas.`
    );
    improvePoints.push(
      `Pastikan kasir membuka shift dengan modal awal yang tepat, mencatat setiap transaksi masuk, dan menginput belanja harian dari laci maupun transfer owner.`
    );
  } else {
    // KEEP
    if (grossMarginPct >= 50) {
      keepPoints.push(
        `Untung jualan (Gross Margin) sangat sehat di ${formatPctId(grossMarginPct)} (${formatRp(labaKotor)} dari ${formatRp(omzetBersih)}). Pertahankan takaran bahan baku dan porsi saji saat ini.`
      );
    }
    if (netMarginPct >= 25) {
      keepPoints.push(
        `Untung bersih masuk kantong terjaga kuat di ${formatPctId(netMarginPct)} (${formatRp(labaBersih)}) dengan biaya harian terkendali (${formatPctId(opexRatioPct)} dari omzet).`
      );
    }
    if (top5MostProfitable.length > 0) {
      const topList = top5MostProfitable
        .slice(0, 3)
        .map((m) => `${m.name} (${formatRp(m.profit)} / ${formatPctId(m.profitSharePct)})`)
        .join(', ');
      keepPoints.push(
        `Menu penghasil untung terbesar wajib selalu tersedia stoknya: ${topList}.`
      );
    }
    if (curClosedShifts.length > 0 && cumulativeVariance === 0 && negativeShifts.length === 0) {
      keepPoints.push(
        `Disiplin laci kasir sangat baik: ${curClosedShifts.length} shift yang ditutup memiliki selisih kas Rp 0 (Klop 100%).`
      );
    }
    if (nonCashOfOmzetPct >= 25) {
      keepPoints.push(
        `Pembayaran non-tunai (QRIS/Transfer) menyumbang ${formatPctId(nonCashOfOmzetPct)} dari total omzet (${formatRp(nonCashAmount)}), membantu pencatatan kas lebih transparan.`
      );
    }
    if (keepPoints.length === 0) {
      keepPoints.push(
        `Penjualan sudah tercatat digital sebanyak ${txCount} transaksi dengan omzet bersih ${formatRp(omzetBersih)}. Jaga konsistensi pencatatan setiap shift.`
      );
    }

    // IMPROVE
    if (unpaidKasbonTotal > omzetBersih || kasbonRatioPct > 10) {
      const prefix = unpaidKasbonTotal > omzetBersih ? 'Prioritas Kritis Arus Kas: ' : 'Piutang kasbon di atas batas aman 10%: ';
      improvePoints.push(
        `${prefix}Ada ${formatRp(unpaidKasbonTotal)} (${formatPctId(kasbonRatioPct)} dari omzet periode ini) belum dibayar pelanggan. Batasi kasbon baru dan jadwalkan penagihan rutin.`
      );
    }
    if (hppRatioPct > 45) {
      const lowest = [...menuPerformance].sort((a, b) => a.marginPct - b.marginPct)[0];
      const menuHint = lowest
        ? ` Menu margin paling tipis: ${lowest.name} (${formatPctId(lowest.marginPct)}).`
        : '';
      improvePoints.push(
        `Modal bahan (HPP) menyedot ${formatPctId(hppRatioPct)} dari omzet (${formatRp(totalHpp)}).${menuHint} Cek ulang harga supplier, porsi topping, atau harga jual.`
      );
    }
    if (opexRatioPct > 30) {
      const topExp = expenseByCategory[0];
      const expHint = topExp
        ? ` Pos terbesar: ${topExp.category} (${formatRp(topExp.total)} / ${formatPctId(topExp.sharePct)} dari total biaya).`
        : '';
      improvePoints.push(
        `Biaya belanja & operasional mencapai ${formatPctId(opexRatioPct)} dari omzet (${formatRp(totalExpense)}).${expHint} Lakukan penghematan rutin dan pisahkan belanja modal.`
      );
    }
    if (aov < 15_000) {
      improvePoints.push(
        `Rata-rata belanja per pelanggan (AOV) masih ${formatRp(aov)}. Latih kasir menawarkan tambahan topping telur/kornet/keju, paket Indomie + Es Teh, atau gorengan saat checkout.`
      );
    }
    if (negativeShifts.length > 0) {
      improvePoints.push(
        `Terdapat ${negativeShifts.length} shift dengan laci kas minus (total kurang ${formatRp(totalNegativeVariance)}). Terapkan hitung fisik bersama saat buka dan tutup shift.`
      );
    }
    if (totalExpense === 0 && activeDaysCount >= 2) {
      improvePoints.push(
        `Biaya operasional masih tercatat Rp 0 selama ${activeDaysCount} hari aktif. Pastikan belanja gas, es batu, sayur, dan bahan lainnya dicatat agar angka untung bersih tidak terlalu tinggi dari kondisi nyata.`
      );
    }
    if (lowMarginMenus.length > 0 && hppRatioPct <= 45) {
      const names = lowMarginMenus
        .slice(0, 3)
        .map((m) => `${m.name} (${formatPctId(m.marginPct)})`)
        .join(', ');
      improvePoints.push(
        `Ada ${lowMarginMenus.length} menu dengan margin di bawah 35%: ${names}. Pertimbangkan penyesuaian HPP atau harga jual Rp 1.000-Rp 2.000.`
      );
    }
    if (improvePoints.length === 0) {
      improvePoints.push(
        `Tidak ada kebocoran besar saat ini (Margin Kotor ${formatPctId(grossMarginPct)}, Biaya ${formatPctId(opexRatioPct)}, Kasbon ${formatPctId(kasbonRatioPct)}). Dorong pertumbuhan lewat paket bundling hemat dan penawaran topping di kasir.`
      );
    }
  }

  // Strategy tailored to report period type
  const peakText =
    top3PeakHours.length > 0
      ? top3PeakHours.map((h) => `${h.label} (${h.txCount} trx)`).join(', ')
      : 'belum teridentifikasi';

  const nextTargetAov = Math.max(15_000, Math.round((aov || 15_000) * 1.15 / 500) * 500);
  const nextTargetOmzet = omzetBersih > 0 ? Math.round(omzetBersih * 1.15) : 0;

  const strategyPoints: string[] = [];
  if (bounds.displayTypeLabel === 'Harian') {
    strategyPoints.push(
      `Siapkan Stok Besok Lebih Awal: Perbanyak bahan menu favorit 30 menit sebelum jam ramai (${peakText} WIB) agar antrean tetap cepat.`
    );
    strategyPoints.push(
      `Amankan Arus Kas Harian: Tindak lanjuti piutang kasbon (${formatRp(unpaidKasbonTotal)}) dan pastikan uang kembalian laci sesuai modal awal shift.`
    );
    strategyPoints.push(
      `Target Belanja Pelanggan Besok: Ajak pelanggan menambah minuman/topping untuk menaikkan rata-rata struk dari ${formatRp(aov)} ke sekitar ${formatRp(nextTargetAov)}.`
    );
  } else if (bounds.displayTypeLabel === 'Mingguan') {
    strategyPoints.push(
      `Atur Jadwal Penjaga Shift: Sesuaikan tenaga Shift Pagi dan Malam mengikuti puncak trafik WIB (${peakText}).`
    );
    strategyPoints.push(
      `Paket Bundling Mingguan: Pasangkan menu laris dengan menu kurang laku atau margin tinggi agar stok berputar rata dan AOV naik menuju ${formatRp(nextTargetAov)}.`
    );
    strategyPoints.push(
      `Rekonsiliasi Tutup Buku Mingguan: Cocokkan selisih kas laci kumulatif (${formatRp(cumulativeVariance)}) serta pisahkan belanja tunai laci vs transfer owner.`
    );
  } else if (bounds.displayTypeLabel === 'Bulanan') {
    strategyPoints.push(
      `Jaga Stabilitas Untung Bulanan: Kunci rasio biaya harian maksimal 25% (saat ini ${formatPctId(opexRatioPct)}) agar untung bersih (${formatPctId(netMarginPct)}) tetap tebal.`
    );
    strategyPoints.push(
      `Cek Ulang Harga Bahan & HPP: Evaluasi supplier bahan utama dan perbarui angka HPP di menu Pengaturan bila harga pasar berubah.`
    );
    strategyPoints.push(
      `Target Bulan Berikutnya: ${
        nextTargetOmzet > 0
          ? `Kejar pertumbuhan omzet +15% ke ${formatRp(nextTargetOmzet)} sekaligus jaga uang kasbon di bawah 10% omzet.`
          : 'Kumpulkan minimal 14 hari transaksi konsisten untuk menetapkan target omzet bulanan yang realistis.'
      }`
    );
  } else {
    strategyPoints.push(
      `Cadangan Modal Musiman: Gunakan pola tren bulanan untuk menyiapkan dana operasional cadangan pada bulan yang cenderung sepi.`
    );
    strategyPoints.push(
      `Standarisasi Porsi & Resep: Pastikan untung jualan (Gross Margin) stabil di atas 50% (saat ini ${formatPctId(grossMarginPct)}) sebelum membuka jam/titik jual baru.`
    );
    strategyPoints.push(
      `Kesiapan Ekspansi: Targetkan skor kesehatan konsisten minimal 80/100 (saat ini ${healthScore}/100) dengan kas laci klop dan kasbon di bawah 10%.`
    );
  }

  // Connected Dot Stepper (3-Pillar Executive Summary)
  const keepHighlight =
    grossMarginPct >= 50 && txCount > 0
      ? {
          headline: `Untung Jualan ${formatPctId(grossMarginPct)}`,
          detail: `Tersisa ${formatRp(labaKotor)} sebelum biaya harian. Jaga takaran resep & stok menu juara.`,
        }
      : top5MostProfitable.length > 0
        ? {
            headline: `Menu Juara: ${top5MostProfitable[0].name}`,
            detail: `Menyumbang untung ${formatRp(top5MostProfitable[0].profit)} (${formatPctId(top5MostProfitable[0].profitSharePct)}).`,
          }
        : {
            headline: txCount > 0 ? `${txCount} Transaksi Tercatat` : 'Siap Mulai Mencatat',
            detail: txCount > 0 ? `Omzet bersih ${formatRp(omzetBersih)} terpantau rapi.` : 'Data periode ini masih kosong (Rp 0).',
          };

  const improveHighlight =
    kasbonRatioPct > 10
      ? {
          headline: `Tagih Kasbon ${formatRp(unpaidKasbonTotal)}`,
          detail: `Sudah ${formatPctId(kasbonRatioPct)} dari omzet (batas aman ideal < 10%).`,
        }
      : hppRatioPct > 45 && txCount > 0
        ? {
            headline: `Tekan HPP (${formatPctId(hppRatioPct)})`,
            detail: `Modal bahan memakan hampir separuh omzet. Cek harga & porsi menu.`,
          }
        : negativeShifts.length > 0
          ? {
              headline: `Audit ${negativeShifts.length} Shift Minus`,
              detail: `Total selisih kurang ${formatRp(totalNegativeVariance)} pada laci kasir.`,
            }
          : aov < 15_000 && txCount > 0
            ? {
                headline: `Naikkan AOV ${formatRp(aov)}`,
                detail: `Tawarkan topping & paket minuman sederhana saat checkout.`,
              }
            : {
                headline: txCount > 0 ? 'Jaga Disiplin Rutin' : 'Catat Harian POS',
                detail: txCount > 0 ? 'Tidak ada risiko kritis; cek catatan belanja & tutup shift.' : 'Buka shift & catat seluruh penjualan serta belanja.',
              };

  const targetHighlight =
    nextTargetOmzet > 0
      ? {
          headline: `Target ${formatRp(nextTargetOmzet)}`,
          detail: `Dorong omzet +15%, AOV ${formatRp(nextTargetAov)}, & kasbon < 10%.`,
        }
      : {
          headline: 'Bangun Data Awal',
          detail: 'Catat penjualan & biaya harian rutin untuk membaca tren akurat.',
        };

  const actionStepper: ExecutiveAnalysis['actionStepper'] = {
    keep: { badge: 'JAGA (KEKUATAN)', ...keepHighlight, tone: 'emerald' },
    improve: { badge: 'PERBAIKI (PRIORITAS)', ...improveHighlight, tone: 'crimson' },
    target: { badge: 'TARGETKAN (NEXT)', ...targetHighlight, tone: 'gold' },
  };

  // Role-specific briefs (CTO uses UNIFIED payment basis with explicit settled % in parentheses!)
  const roleBriefs: ExecutiveAnalysis['roleBriefs'] = {
    manajerOperasional: [
      `Stok & Kesiapan Jam Sibuk: Siapkan bahan menu favorit 30 menit sebelum jam puncak (${peakText} WIB).`,
      `Disiplin Laci & Belanja: Tercatat ${curExpenses.length} catatan biaya (${formatRp(expenseCashDrawer)} dari laci tunai) dan ${curClosedShifts.length} shift tutup (selisih kumulatif ${formatRp(cumulativeVariance)}).`,
      `Target Belanja Pelanggan: Dorong rata-rata struk dari ${formatRp(aov)} menuju ${formatRp(nextTargetAov)} lewat upselling topping & gorengan.`,
    ],
    direkturOperasionalCoo: [
      `Status Kesehatan Usaha: ${healthStatusLabel} (${txCount > 0 ? `${healthScore}/100` : 'Belum dinilai'}) — Omzet bersih ${formatRp(omzetBersih)}, untung bersih ${formatRp(labaBersih)} (${formatPctId(netMarginPct)}).`,
      `Kontrol Piutang Kasbon: Uang tertahan di pelanggan ${formatRp(unpaidKasbonTotal)} (${formatPctId(kasbonRatioPct)} dari omzet) — ${kasbonRatioPct > 10 ? 'di atas batas aman 10%, perlu penagihan & limit kredit' : 'masih dalam batas aman'}.`,
      `Arah Periode Berikutnya: ${
        growth.omzet.pct !== null
          ? `Omzet bergerak ${growth.omzet.label} dibanding ${bounds.prevLabel}.`
          : `Belum ada data pembanding pada ${bounds.prevLabel}.`
      } Jaga modal bahan (${formatPctId(hppRatioPct)}) dan biaya harian (${formatPctId(opexRatioPct)}).`,
    ],
    cto: [
      `Porsi Pembayaran Digital: Non-tunai (QRIS${paymentBreakdown.transfer.amount > 0 ? ' + Transfer' : ''}) mencapai ${formatPctId(nonCashOfOmzetPct)} dari total omzet${settledAmount > 0 ? ` (${formatPctId(nonCashOfSettledPct)} dari transaksi lunas)` : ''}, senilai ${formatRp(nonCashAmount)}.`,
      `Keamanan Data & Cloud SQL: ${
        pendingSyncCount === 0
          ? 'Seluruh transaksi sudah tersimpan aman di database Cloud SQL (0 data tertunda).'
          : `Ada ${pendingSyncCount} catatan lokal menunggu dikirim otomatis ke Cloud SQL saat internet stabil.`
      }`,
      `Kelengkapan Catatan Modal (HPP): ${formatPctId(hppCompletenessPct)} item terjual (${itemsWithHpp}/${totalOrderItems}) sudah memiliki modal HPP. ${
        hppCompletenessPct < 95 && totalOrderItems > 0
          ? 'Lengkapi angka HPP menu yang masih Rp 0 agar perhitungan untung akurat 100%.'
          : totalOrderItems > 0
            ? 'Catatan modal HPP sudah rapi dan akurat.'
            : 'Belum ada item terjual untuk diaudit.'
      }`,
    ],
  };

  const baseAnalysis: Omit<ExecutiveAnalysis, 'consistency'> = {
    bounds,
    isDemoMode,
    pendingSyncCount,
    generatedAtIso,
    generatedAtWibLabel,
    omzetKotor,
    totalDiskon,
    omzetBersih,
    totalHpp,
    hppRatioPct,
    labaKotor,
    grossMarginPct,
    totalExpense,
    expenseCashDrawer,
    expenseOwnerTransfer,
    opexRatioPct,
    labaBersih,
    netMarginPct,
    totalCashIn,
    txCount,
    aov,
    activeDaysCount,
    unpaidKasbonTotal,
    periodKasbonSales,
    kasbonRatioPct,
    paymentBreakdown,
    paymentItems,
    previous: {
      omzetBersih: prevOmzet,
      labaBersih: prevLabaBersih,
      txCount: prevTxCount,
    },
    growth,
    hourlyStats: hourBuckets,
    top3PeakHours,
    peakWindowLabel,
    quietestActiveHour,
    trendSeries,
    trendNarrative,
    per10kBreakdown,
    paymentCallout,
    peakHoursCallout,
    kasbonCallout,
    menuPerformance,
    top5BestSellers,
    top5MostProfitable,
    lowMarginMenus,
    slowMovingMenus,
    expenseByCategory,
    shiftAudit: {
      closedShiftCount: curClosedShifts.length,
      cumulativeVariance,
      negativeVarianceCount: negativeShifts.length,
      totalNegativeVariance,
      statusLabel: shiftStatusLabel,
    },
    digitalMetrics: {
      nonCashAmount,
      cashAmount,
      nonCashTxCount,
      settledAmount,
      nonCashOfOmzetPct,
      nonCashOfSettledPct,
      nonCashAdoptionPct: nonCashOfOmzetPct,
      hppCompletenessPct,
      totalOrderItems,
      itemsWithHpp,
    },
    healthScore,
    healthStatus,
    healthStatusLabel,
    healthPillars,
    healthComponents,
    executiveVerdict,
    actionStepper,
    keepPoints,
    improvePoints,
    strategyPoints,
    roleBriefs,
  };

  const consistency = validateReportConsistency(baseAnalysis);
  return {
    ...baseAnalysis,
    consistency,
  };
}
