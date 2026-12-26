import { useEffect, useMemo, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts';
import { Download, FileSpreadsheet, FileBarChart2, TrendingUp, BarChart3, Loader2, CloudOff, Clock } from 'lucide-react';
import { useWarkop } from '../store/useWarkopStore';
import type { ApiReportSummary } from '../services/cloudSqlApi';
import { buildLocalReportSummary } from '../services/syncEngine';
import { ExecutivePdfModal } from './ExecutivePdfModal';
import { BauhausPatternSvg } from './BauhausPattern';
import {
  exportCsv,
  formatDateShort,
  formatDateTime,
  formatRp,
  getTodayKey,
  shiftWibDateKey,
  toLocalDateKey,
  wibDayEndIso,
  wibDayStartIso,
} from '../utils/format';

type RangeKey = 'today' | '7d' | 'month' | 'all' | 'custom';

const PAYMENT_COLORS = {
  tunai: '#15803D',
  qris: '#1D4ED8',
  kasbon: '#D97706',
};

export function KeuanganView() {
  const { state, fetchReportSummary, pushToast, syncQueue, syncVersion, isDemoMode } = useWarkop();
  const [range, setRange] = useState<RangeKey>('today');
  const [customStart, setCustomStart] = useState(getTodayKey());
  const [customEnd, setCustomEnd] = useState(getTodayKey());
  const [remoteSummary, setRemoteSummary] = useState<{
    key: string;
    data: ApiReportSummary;
  } | null>(null);
  const [loadingReport, setLoadingReport] = useState(false);
  const [showExecutivePdf, setShowExecutivePdf] = useState(false);

  const pendingLocalCount = useMemo(
    () => syncQueue.filter((q) => q.isDemo === isDemoMode).length,
    [syncQueue, isDemoMode]
  );

  const dateBounds = useMemo(() => {
    const todayKey = getTodayKey();
    if (range === 'today') return { start: todayKey, end: todayKey };
    if (range === '7d') return { start: shiftWibDateKey(todayKey, -6), end: todayKey };
    if (range === 'month') {
      const monthStart = `${todayKey.slice(0, 7)}-01`;
      return { start: monthStart, end: todayKey };
    }
    if (range === 'custom') {
      return {
        start: customStart <= customEnd ? customStart : customEnd,
        end: customEnd >= customStart ? customEnd : customStart,
      };
    }
    return { start: '', end: '' };
  }, [range, customStart, customEnd]);

  const localSummary = useMemo(
    () =>
      buildLocalReportSummary({
        transactions: state.transactions,
        cashEntries: state.cashEntries,
        startKey: dateBounds.start,
        endKey: dateBounds.end,
        isDemo: isDemoMode,
      }),
    [state.transactions, state.cashEntries, dateBounds.start, dateBounds.end, isDemoMode]
  );

  const reportVersionKey = `${dateBounds.start}_${dateBounds.end}_${syncVersion}_${state.transactions.length}_${state.cashEntries.length}_${state.kasbonPayments.length}_${isDemoMode}`;

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoadingReport(true);
      const res = await fetchReportSummary({
        start: dateBounds.start ? wibDayStartIso(dateBounds.start) : undefined,
        end: dateBounds.end ? wibDayEndIso(dateBounds.end) : undefined,
        startKey: dateBounds.start || undefined,
        endKey: dateBounds.end || undefined,
      });
      if (active) {
        if (res) {
          setRemoteSummary({ key: reportVersionKey, data: res });
        }
        setLoadingReport(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [
    dateBounds,
    reportVersionKey,
    fetchReportSummary,
  ]);

  // Real-time instant summary: uses live localSummary immediately on any mutation,
  // and upgrades cleanly to authoritative remoteSummary when online & version-matched.
  const summary: ApiReportSummary =
    pendingLocalCount === 0 && remoteSummary?.key === reportVersionKey
      ? remoteSummary.data
      : localSummary;

  const filteredTx = useMemo(() => {
    return state.transactions.filter((t) => {
      const key = toLocalDateKey(t.createdAt);
      if (!key) return false;
      if (dateBounds.start && key < dateBounds.start) return false;
      if (dateBounds.end && key > dateBounds.end) return false;
      return true;
    });
  }, [state.transactions, dateBounds]);

  const metrics = useMemo(() => {
    const omzet = summary?.omzet ?? 0;
    const totalHpp = summary?.total_hpp ?? 0;
    const labaKotor = summary?.laba_kotor ?? 0;
    const totalExpense = summary?.total_expense ?? 0;
    const labaBersih = summary?.laba_bersih ?? 0;
    const unpaidKasbonAll = summary?.unpaid_kasbon ?? 0;
    const txCount = summary?.tx_count ?? 0;
    const avgTicket = txCount > 0 ? Math.round(omzet / txCount) : 0;
    const marginPct = omzet > 0 ? Math.round((labaBersih / omzet) * 100) : 0;
    return {
      omzet,
      totalHpp,
      labaKotor,
      totalExpense,
      labaBersih,
      unpaidKasbonAll,
      avgTicket,
      marginPct,
      txCount,
    };
  }, [summary]);

  const dailySeries = useMemo(() => {
    return (summary?.daily_series ?? []).map((d) => ({
      key: d.key,
      label: formatDateShort(`${d.key}T12:00:00+07:00`).slice(0, 6),
      omzet: d.omzet,
      labaBersih: d.laba_bersih,
      biaya: d.biaya,
    }));
  }, [summary]);

  const paymentSeries = useMemo(() => {
    const pb = summary?.payment_breakdown ?? { tunai: 0, qris: 0, kasbon: 0 };
    return [
      { name: 'Tunai', value: pb.tunai, color: PAYMENT_COLORS.tunai },
      { name: 'QRIS', value: pb.qris, color: PAYMENT_COLORS.qris },
      { name: 'Kasbon', value: pb.kasbon, color: PAYMENT_COLORS.kasbon },
    ].filter((s) => s.value > 0);
  }, [summary]);

  const topMenu = useMemo(
    () => (summary?.menu_recap ?? []).slice(0, 8),
    [summary]
  );

  const hourlySeries = useMemo(() => {
    return (summary?.hourly_traffic ?? []).map((h) => ({
      hourLabel: `${String(h.hour).padStart(2, '0')}:00`,
      count: h.count,
      omzet: h.omzet,
    }));
  }, [summary]);

  const reportExpenses = summary?.expenses ?? [];

  const handleExportTransactionsCsv = () => {
    if (filteredTx.length === 0) {
      pushToast('Belum ada transaksi untuk diekspor', 'warning');
      return;
    }
    const headers = [
      'No Struk',
      'Waktu (WIB)',
      'Pelanggan / Meja',
      'Layanan',
      'Metode',
      'Status Kasbon',
      'Item',
      'Subtotal',
      'Diskon',
      'Total Omzet',
      'Total HPP',
      'Laba Kotor',
    ];
    const rows = filteredTx.map((tx) => [
      tx.invoiceNo,
      formatDateTime(tx.createdAt),
      tx.customerOrTable,
      tx.orderType === 'dine_in' ? 'Makan Sini' : 'Bungkus',
      tx.paymentMethod.toUpperCase(),
      tx.paymentMethod === 'kasbon' ? tx.kasbonStatus : 'lunas',
      tx.items
        .map((i) => `${i.qty}x ${i.name}${i.modifierLabel ? ` (${i.modifierLabel})` : ''}`)
        .join('; '),
      tx.subtotal,
      tx.discountAmount,
      tx.total,
      tx.totalHpp,
      tx.total - tx.totalHpp,
    ]);
    exportCsv(`warkop-pd28-transaksi-${range}-${getTodayKey()}.csv`, headers, rows);
    pushToast('CSV Transaksi berhasil diunduh', 'success');
  };

  const handleExportSummaryCsv = () => {
    const headers = ['Komponen Laporan', 'Nominal (Rp)', 'Keterangan'];
    const rows: (string | number)[][] = [
      [
        'Periode (WIB)',
        range === 'all' ? 'Semua Waktu' : `${dateBounds.start} s/d ${dateBounds.end}`,
        'Warkop PD 28',
      ],
      ['Jumlah Transaksi', metrics.txCount, 'Transaksi tercatat'],
      ['Omzet Kotor', metrics.omzet, 'Total penjualan setelah diskon'],
      ['Total HPP', metrics.totalHpp, 'Modal bahan baku terjual'],
      ['Laba Kotor', metrics.labaKotor, 'Omzet - HPP'],
      ['Pengeluaran Operasional', metrics.totalExpense, 'Biaya gas, stok, dll'],
      ['Laba Bersih', metrics.labaBersih, `Margin bersih ${metrics.marginPct}%`],
      ['Piutang Kasbon Aktif', metrics.unpaidKasbonAll, 'Belum lunas (seluruh waktu)'],
      ...reportExpenses.map((e) => [
        `Biaya: ${e.category}`,
        -e.amount,
        `${e.description} (${formatDateShort(e.created_at)})`,
      ]),
    ];
    exportCsv(`warkop-pd28-laba-rugi-${range}-${getTodayKey()}.csv`, headers, rows);
    pushToast('CSV Laba Rugi berhasil diunduh', 'success');
  };

  const rangeTabs: { k: RangeKey; label: string }[] = [
    { k: 'today', label: 'Hari Ini' },
    { k: '7d', label: '7 Hari' },
    { k: 'month', label: 'Bulan Ini' },
    { k: 'all', label: 'Semua' },
    { k: 'custom', label: 'Kustom' },
  ];

  return (
    <div className="min-h-screen px-4 md:px-6 lg:px-8 pt-4 md:pt-6 pb-24 md:pb-8 max-w-7xl mx-auto space-y-5 overflow-x-hidden">
      {/* Header & Exports */}
      <div className="relative overflow-hidden rounded-2xl border border-hairline bg-warmindo-banner p-4 md:p-5 shadow-xs">
        <BauhausPatternSvg opacityClass="opacity-[0.18]" />
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-xl md:text-2xl font-extrabold text-espresso tracking-tight">
              Laporan Keuangan
            </h1>
            <p className="text-xs md:text-sm text-espresso-muted mt-0.5 flex items-center gap-2">
              <span>
                {metrics.txCount} transaksi · Rata-rata struk {formatRp(metrics.avgTicket)}
              </span>
              {loadingReport && <Loader2 className="w-3.5 h-3.5 animate-spin text-crimson" />}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportTransactionsCsv}
              className="min-h-[40px] px-3.5 rounded-xl border border-hairline bg-white hover:bg-cream-dark text-espresso text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-all"
            >
              <Download className="w-4 h-4" />
              <span>CSV Transaksi</span>
            </button>
            <button
              type="button"
              onClick={handleExportSummaryCsv}
              className="btn-warmindo min-h-[40px] px-3.5 rounded-xl text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-all"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Export Laba Rugi</span>
            </button>
            <button
              type="button"
              onClick={() => setShowExecutivePdf(true)}
              className="min-h-[40px] px-3.5 rounded-xl bg-gold hover:bg-gold-bright text-espresso border border-crimson-deep/20 text-xs font-extrabold flex items-center gap-1.5 whitespace-nowrap shadow-sm transition-all cursor-pointer"
            >
              <FileBarChart2 className="w-4 h-4 text-crimson-deep" />
              <span>Export PDF Eksekutif</span>
            </button>
          </div>
        </div>
      </div>

      {/* Range filter */}
      {pendingLocalCount > 0 && (
        <div className="inline-flex items-center gap-2 rounded-xl border border-amber-brand/35 bg-gold-soft px-3.5 py-2 text-xs font-semibold text-espresso">
          <CloudOff className="w-4 h-4 text-amber-brand shrink-0" />
          <span>
            Termasuk +{pendingLocalCount} data lokal (menunggu sync ke PostgreSQL Cloud)
          </span>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
        <div className="inline-flex p-1 bg-cream-dark rounded-xl overflow-x-auto max-w-full self-start">
          {rangeTabs.map((t) => (
            <button
              key={t.k}
              type="button"
              onClick={() => setRange(t.k)}
              className={`min-h-[36px] px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                range === t.k
                  ? 'bg-white text-crimson shadow-sm'
                  : 'text-espresso-muted hover:text-espresso'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {range === 'custom' && (
          <div className="flex items-center gap-2 text-xs">
            <input
              type="date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              className="min-h-[38px] rounded-lg border border-hairline bg-white px-2.5 tabular-nums text-xs text-espresso"
            />
            <span className="text-espresso-muted">s/d</span>
            <input
              type="date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="min-h-[38px] rounded-lg border border-hairline bg-white px-2.5 tabular-nums text-xs text-espresso"
            />
          </div>
        )}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
        <div className="rounded-2xl border border-hairline bg-white p-4">
          <p className="text-xs text-espresso-muted">Omzet Kotor</p>
          <p className="text-lg font-extrabold tabular-nums text-espresso mt-1">
            {formatRp(metrics.omzet)}
          </p>
        </div>
        <div className="rounded-2xl border border-hairline bg-white p-4">
          <p className="text-xs text-espresso-muted">Total HPP</p>
          <p className="text-lg font-extrabold tabular-nums text-espresso-muted mt-1">
            {formatRp(metrics.totalHpp)}
          </p>
        </div>
        <div className="rounded-2xl border border-hairline bg-white p-4">
          <p className="text-xs text-espresso-muted">Laba Kotor</p>
          <p className="text-lg font-extrabold tabular-nums text-espresso mt-1">
            {formatRp(metrics.labaKotor)}
          </p>
        </div>
        <div className="rounded-2xl border border-hairline bg-white p-4">
          <p className="text-xs text-espresso-muted">Pengeluaran</p>
          <p className="text-lg font-extrabold tabular-nums text-crimson mt-1">
            {formatRp(metrics.totalExpense)}
          </p>
        </div>
        <div className="rounded-2xl border border-emerald-brand/30 bg-emerald-brand/5 p-4">
          <p className="text-xs font-semibold text-emerald-brand">
            Laba Bersih · {metrics.marginPct}%
          </p>
          <p
            className={`text-lg font-extrabold tabular-nums mt-1 ${
              metrics.labaBersih >= 0 ? 'text-emerald-brand' : 'text-crimson'
            }`}
          >
            {formatRp(metrics.labaBersih)}
          </p>
        </div>
        <div className="rounded-2xl border border-amber-brand/30 bg-gold-soft/70 p-4">
          <p className="text-xs font-semibold text-amber-brand">Kasbon Belum Lunas</p>
          <p className="text-lg font-extrabold tabular-nums text-amber-brand mt-1">
            {formatRp(metrics.unpaidKasbonAll)}
          </p>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 rounded-2xl border border-hairline bg-white p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-bold text-espresso">Omzet vs Laba Bersih Harian</h2>
              <p className="text-xs text-espresso-muted">
                Perbandingan penjualan dan keuntungan setelah dikurangi HPP &amp; pengeluaran (WIB)
              </p>
            </div>
            <BarChart3 className="w-4 h-4 text-espresso-muted shrink-0" />
          </div>
          {dailySeries.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-center bg-cream/50 rounded-xl border border-dashed border-hairline">
              <TrendingUp className="w-7 h-7 text-espresso-muted mb-2" />
              <p className="text-sm font-semibold text-espresso">Belum ada data pada periode ini</p>
              <p className="text-xs text-espresso-muted mt-0.5 max-w-xs">
                Grafik akan terisi otomatis segera setelah transaksi pertama dicatat dari Kasir.
              </p>
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dailySeries} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E7DCCB" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#6B574C' }}
                    axisLine={{ stroke: '#E7DCCB' }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#6B574C' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v: number) =>
                      v >= 1000 ? `${Math.round(v / 1000)}k` : String(v)
                    }
                  />
                  <Tooltip
                    formatter={(val, name) => [
                      formatRp(Number(val ?? 0)),
                      name === 'omzet' ? 'Omzet' : 'Laba Bersih',
                    ]}
                    contentStyle={{
                      borderRadius: 12,
                      borderColor: '#E7DCCB',
                      fontSize: 12,
                      fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
                      fontVariantNumeric: 'tabular-nums lining-nums',
                    }}
                  />
                  <Legend
                    formatter={(value: string) => (value === 'omzet' ? 'Omzet' : 'Laba Bersih')}
                    wrapperStyle={{ fontSize: 12 }}
                  />
                  <Bar dataKey="omzet" fill="#B91C1C" radius={[6, 6, 0, 0]} maxBarSize={38} />
                  <Bar dataKey="labaBersih" fill="#15803D" radius={[6, 6, 0, 0]} maxBarSize={38} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-hairline bg-white p-5">
          <h2 className="text-sm font-bold text-espresso">Metode Pembayaran</h2>
          <p className="text-xs text-espresso-muted mb-4">
            Porsi nilai transaksi berdasarkan pembayaran
          </p>
          {paymentSeries.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-center bg-cream/50 rounded-xl border border-dashed border-hairline px-4">
              <p className="text-xs text-espresso-muted">
                Distribusi Tunai, QRIS, dan Kasbon akan tampil setelah ada transaksi.
              </p>
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={paymentSeries}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="46%"
                    innerRadius={52}
                    outerRadius={80}
                    paddingAngle={2}
                  >
                    {paymentSeries.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(val) => formatRp(Number(val ?? 0))}
                    contentStyle={{
                      borderRadius: 12,
                      borderColor: '#E7DCCB',
                      fontSize: 12,
                      fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
                      fontVariantNumeric: 'tabular-nums lining-nums',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Jam Ramai (WIB) */}
      <div className="rounded-2xl border border-hairline bg-white p-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-sm font-bold text-espresso">Jam Ramai Warkop (WIB)</h2>
            <p className="text-xs text-espresso-muted">
              Distribusi jumlah transaksi per jam dalam waktu Indonesia Barat
            </p>
          </div>
          <Clock className="w-4 h-4 text-espresso-muted shrink-0" />
        </div>
        {hourlySeries.length === 0 ? (
          <div className="h-48 flex flex-col items-center justify-center text-center bg-cream/50 rounded-xl border border-dashed border-hairline px-4">
            <p className="text-xs text-espresso-muted">
              Grafik jam ramai akan muncul setelah ada transaksi pada periode ini.
            </p>
          </div>
        ) : (
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={hourlySeries} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E7DCCB" vertical={false} />
                <XAxis
                  dataKey="hourLabel"
                  tick={{ fontSize: 11, fill: '#6B574C' }}
                  axisLine={{ stroke: '#E7DCCB' }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: '#6B574C' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(val, name) =>
                    name === 'count'
                      ? [`${Number(val ?? 0)} trx`, 'Jumlah Transaksi']
                      : [formatRp(Number(val ?? 0)), 'Omzet']
                  }
                  contentStyle={{
                    borderRadius: 12,
                    borderColor: '#E7DCCB',
                    fontSize: 12,
                    fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
                    fontVariantNumeric: 'tabular-nums lining-nums',
                  }}
                />
                <Bar dataKey="count" fill="#F59E0B" radius={[6, 6, 0, 0]} maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Top Menu & Recent Expenses */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-hairline bg-white overflow-hidden">
          <div className="px-5 py-3.5 border-b border-hairline">
            <h2 className="text-sm font-bold text-espresso">Menu Terlaris &amp; Kontribusi Profit</h2>
          </div>
          {topMenu.length === 0 ? (
            <p className="px-5 py-10 text-sm text-espresso-muted text-center">
              Belum ada menu terjual pada periode ini.
            </p>
          ) : (
            <>
              {/* Mobile Vertical Card List */}
              <div className="md:hidden divide-y divide-hairline">
                {topMenu.map((item, idx) => (
                  <div key={item.name} className="px-4 py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0 flex items-center gap-2.5">
                      <span className="w-6 h-6 rounded-lg bg-gold-soft border border-gold/50 text-espresso text-[11px] font-extrabold flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-espresso truncate">{item.name}</p>
                        <p className="text-[11px] text-espresso-muted tabular-nums">
                          {item.qty} terjual · Omzet {formatRp(item.revenue)}
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-[10px] text-espresso-muted font-medium">Laba Kotor</p>
                      <p className="text-xs font-extrabold tabular-nums text-emerald-brand">
                        {formatRp(item.profit)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-cream border-b border-hairline text-espresso-muted">
                    <tr>
                      <th className="py-2.5 px-4 font-semibold">Menu</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Qty</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Omzet</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Laba Kotor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {topMenu.map((item) => (
                      <tr key={item.name}>
                        <td className="py-2.5 px-4 font-semibold text-espresso">{item.name}</td>
                        <td className="py-2.5 px-4 text-right tabular-nums">{item.qty}</td>
                        <td className="py-2.5 px-4 text-right tabular-nums">
                          {formatRp(item.revenue)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-bold tabular-nums text-emerald-brand">
                          {formatRp(item.profit)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        <div className="rounded-2xl border border-hairline bg-white overflow-hidden">
          <div className="px-5 py-3.5 border-b border-hairline">
            <h2 className="text-sm font-bold text-espresso">Rincian Pengeluaran Periode Ini</h2>
          </div>
          {reportExpenses.length === 0 ? (
            <p className="px-5 py-10 text-sm text-espresso-muted text-center">
              Tidak ada pengeluaran operasional tercatat pada periode ini.
            </p>
          ) : (
            <div className="divide-y divide-hairline max-h-[340px] overflow-y-auto scrollbar-subtle">
              {reportExpenses.map((e) => (
                <div key={e.id} className="px-5 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-espresso truncate">{e.description}</p>
                    <p className="text-[11px] text-espresso-muted">
                      {e.category} · {formatDateShort(e.created_at)}
                    </p>
                  </div>
                  <span className="text-xs font-bold tabular-nums text-crimson shrink-0">
                    -{formatRp(e.amount)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {showExecutivePdf && (
        <ExecutivePdfModal
          transactions={state.transactions}
          cashEntries={state.cashEntries}
          shifts={state.shifts}
          menus={state.menu}
          settings={state.settings}
          isDemoMode={isDemoMode}
          pendingSyncCount={pendingLocalCount}
          activeStartKey={dateBounds.start}
          activeEndKey={dateBounds.end}
          onClose={() => setShowExecutivePdf(false)}
          onSuccessToast={(msg) => pushToast(msg, 'success')}
          onErrorToast={(msg) => pushToast(msg, 'error')}
        />
      )}
    </div>
  );
}
