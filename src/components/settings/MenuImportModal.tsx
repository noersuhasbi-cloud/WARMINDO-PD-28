import { useRef, useState } from 'react';
import { ModalPortal } from '../ModalPortal';
import {
  X,
  Download,
  Upload,
  FileSpreadsheet,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Loader2,
} from 'lucide-react';
import type { MenuItem } from '../../types';
import { formatRp } from '../../utils/format';
import {
  downloadMenuTemplate,
  EXCEL_TEMPLATE_COLUMNS,
  parseAndValidateMenuFile,
  type ParsedMenuImportResult,
} from '../../utils/menuExcel';

interface MenuImportModalProps {
  existingMenus: MenuItem[];
  existingCategories: string[];
  quickCheckoutMenuIds: string[];
  isDemoMode: boolean;
  isSubmitting: boolean;
  onClose: () => void;
  onConfirmImport: (params: {
    rows: ParsedMenuImportResult['validRows'];
    duplicateMode: 'update' | 'skip';
    newCategories: string[];
  }) => Promise<boolean>;
  onErrorToast: (title: string, desc?: string) => void;
}

export function MenuImportModal({
  existingMenus,
  existingCategories,
  quickCheckoutMenuIds,
  isDemoMode,
  isSubmitting,
  onClose,
  onConfirmImport,
  onErrorToast,
}: MenuImportModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [selectedFileName, setSelectedFileName] = useState('');
  const [parseResult, setParseResult] = useState<ParsedMenuImportResult | null>(null);
  const [duplicateMode, setDuplicateMode] = useState<'update' | 'skip'>('update');

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setParsing(true);
    setSelectedFileName(file.name);
    try {
      const result = await parseAndValidateMenuFile(file, existingMenus, existingCategories);
      setParseResult(result);
    } catch (err) {
      setParseResult(null);
      setSelectedFileName('');
      onErrorToast(
        'Gagal membaca file Excel',
        err instanceof Error ? err.message : 'Pastikan format file sesuai template.'
      );
    } finally {
      setParsing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDownloadTemplate = () => {
    try {
      downloadMenuTemplate(existingMenus, existingCategories, quickCheckoutMenuIds);
    } catch {
      onErrorToast('Gagal mengunduh template Excel');
    }
  };

  const validCount = parseResult?.validRows.length ?? 0;
  const errorCount = parseResult?.errorRows.length ?? 0;
  const duplicateCount = parseResult?.validRows.filter((r) => r.isDuplicate).length ?? 0;
  const effectiveImportCount =
    duplicateMode === 'skip' ? Math.max(0, validCount - duplicateCount) : validCount;

  const handleExecute = async () => {
    if (!parseResult || effectiveImportCount === 0 || isSubmitting) return;
    const ok = await onConfirmImport({
      rows: parseResult.validRows,
      duplicateMode,
      newCategories: parseResult.newCategories,
    });
    if (ok) onClose();
  };

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-[70] flex items-end md:items-center justify-center bg-espresso/55 backdrop-blur-[2px] p-0 md:p-4 animate-fade-in"
        onClick={onClose}
      >
        <div
          className="w-full md:max-w-3xl bg-white rounded-t-3xl md:rounded-2xl max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl animate-sheet-up"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="md:hidden w-10 h-1.5 bg-hairline rounded-full mx-auto mt-3 shrink-0" />

          {/* Header */}
          <div className="shrink-0 flex items-center justify-between gap-3 px-5 py-4 border-b border-hairline">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-crimson-soft text-crimson flex items-center justify-center shrink-0">
                <FileSpreadsheet className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-base md:text-lg font-bold text-espresso truncate">
                  Impor Menu via Excel / CSV
                </h3>
                <p className="text-xs text-espresso-muted truncate">
                  Target penyimpanan:{' '}
                  <strong className="text-espresso">
                    {isDemoMode ? 'Mode Demo (terisolasi)' : 'Mode Produksi'}
                  </strong>
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup modal impor"
              className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl text-espresso-muted hover:bg-cream-dark cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-4 space-y-5 scrollbar-subtle">
          {/* Bagian A: Unduh Template */}
          <section className="rounded-2xl border border-hairline bg-cream/70 p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <p className="text-xs font-extrabold uppercase tracking-wide text-crimson">
                  Langkah 1 · Unduh Template
                </p>
                <p className="text-sm font-bold text-espresso mt-0.5">
                  Gunakan struktur kolom resmi Warkop PD 28
                </p>
                <p className="text-xs text-espresso-muted mt-0.5">
                  {existingMenus.length > 0
                    ? `Berisi ${existingMenus.length} menu aktif saat ini agar mudah diedit atau ditambah baris baru.`
                    : 'Berisi 2 contoh baris sesuai kategori aktif saat ini.'}
                </p>
              </div>
              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="min-h-[42px] px-4 rounded-xl border border-crimson/40 bg-white hover:bg-crimson-soft text-crimson text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Unduh Template Excel (.xlsx)</span>
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {EXCEL_TEMPLATE_COLUMNS.map((col) => (
                <code
                  key={col}
                  className="px-2 py-0.5 rounded-md bg-white border border-hairline font-mono text-[11px] text-espresso"
                >
                  {col}
                </code>
              ))}
            </div>
          </section>

          {/* Bagian B: Upload & Preview */}
          <section className="space-y-3">
            <p className="text-xs font-extrabold uppercase tracking-wide text-crimson">
              Langkah 2 · Upload &amp; Pratinjau Validasi
            </p>

            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => void handleFile(e.target.files?.[0])}
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                void handleFile(e.dataTransfer.files?.[0]);
              }}
              className={`w-full rounded-2xl border-2 border-dashed p-6 text-center transition-colors cursor-pointer ${
                dragging
                  ? 'border-crimson bg-crimson-soft'
                  : 'border-hairline bg-cream/40 hover:border-crimson/50 hover:bg-cream'
              }`}
            >
              {parsing ? (
                <div className="flex flex-col items-center gap-2 text-crimson">
                  <Loader2 className="w-6 h-6 animate-spin" />
                  <p className="text-sm font-semibold">Membaca &amp; memvalidasi file...</p>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-2">
                  <div className="w-10 h-10 rounded-xl bg-white border border-hairline flex items-center justify-center text-crimson">
                    <Upload className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-espresso">
                      {selectedFileName
                        ? `File terpilih: ${selectedFileName}`
                        : 'Pilih file Excel / CSV atau seret ke sini'}
                    </p>
                    <p className="text-xs text-espresso-muted mt-0.5">
                      Mendukung format .xlsx, .xls, dan .csv
                    </p>
                  </div>
                </div>
              )}
            </button>

            {parseResult && (
              <div className="space-y-3 pt-1">
                {/* Summary Strip */}
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="rounded-xl border border-hairline bg-cream px-3 py-2.5">
                    <p className="text-[11px] text-espresso-muted">Total Baris</p>
                    <p className="font-mono text-base font-extrabold tabular-nums text-espresso">
                      {parseResult.totalRows}
                    </p>
                  </div>
                  <div className="rounded-xl border border-emerald-brand/30 bg-emerald-brand/5 px-3 py-2.5">
                    <p className="text-[11px] font-semibold text-emerald-brand">Valid</p>
                    <p className="font-mono text-base font-extrabold tabular-nums text-emerald-brand">
                      {validCount}
                    </p>
                  </div>
                  <div className="rounded-xl border border-crimson/30 bg-crimson-soft px-3 py-2.5">
                    <p className="text-[11px] font-semibold text-crimson">Error</p>
                    <p className="font-mono text-base font-extrabold tabular-nums text-crimson">
                      {errorCount}
                    </p>
                  </div>
                </div>

                {/* Notices */}
                {parseResult.newCategories.length > 0 && (
                  <div className="rounded-xl border border-blue-brand/25 bg-blue-brand/5 px-3.5 py-2.5 text-xs text-espresso">
                    <strong>Kategori baru akan ditambahkan otomatis:</strong>{' '}
                    {parseResult.newCategories.join(', ')}
                  </div>
                )}

                {parseResult.quickCheckoutCapped && (
                  <div className="flex items-start gap-2 rounded-xl border border-amber-brand/40 bg-gold-soft px-3.5 py-2.5 text-xs text-espresso">
                    <AlertTriangle className="w-4 h-4 text-amber-brand shrink-0 mt-0.5" />
                    <span>
                      Ditemukan <strong>{parseResult.quickCheckoutRequestedCount}</strong> menu
                      bertanda <code>tombol_cepat = YA</code>. Sistem otomatis mengambil{' '}
                      <strong>3 menu pertama</strong> dan mengabaikan sisanya.
                    </span>
                  </div>
                )}

                {/* Duplicate handling */}
                <div className="rounded-xl border border-hairline bg-cream/50 p-3.5 space-y-2">
                  <p className="text-xs font-bold text-espresso">
                    Penanganan Duplikat (Nama &amp; Kategori Sama)
                    {duplicateCount > 0 && (
                      <span className="ml-1.5 font-mono text-amber-brand">
                        ({duplicateCount} ditemukan)
                      </span>
                    )}
                  </p>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <label className="flex-1 flex items-center gap-2 rounded-lg border border-hairline bg-white px-3 py-2 text-xs font-medium cursor-pointer">
                      <input
                        type="radio"
                        name="duplicate-mode"
                        checked={duplicateMode === 'update'}
                        onChange={() => setDuplicateMode('update')}
                        className="accent-crimson"
                      />
                      <span>Perbarui (Update) menu jika nama &amp; kategori sama</span>
                    </label>
                    <label className="flex-1 flex items-center gap-2 rounded-lg border border-hairline bg-white px-3 py-2 text-xs font-medium cursor-pointer">
                      <input
                        type="radio"
                        name="duplicate-mode"
                        checked={duplicateMode === 'skip'}
                        onChange={() => setDuplicateMode('skip')}
                        className="accent-crimson"
                      />
                      <span>Lewati jika nama &amp; kategori sudah ada</span>
                    </label>
                  </div>
                </div>

                {/* Preview Table */}
                <div className="rounded-xl border border-hairline overflow-hidden">
                  <div className="max-h-64 overflow-auto scrollbar-subtle">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-cream border-b border-hairline text-espresso-muted sticky top-0">
                        <tr>
                          <th className="py-2 px-3 font-semibold">#</th>
                          <th className="py-2 px-3 font-semibold">Menu · Kategori</th>
                          <th className="py-2 px-3 font-semibold text-right">Harga</th>
                          <th className="py-2 px-3 font-semibold text-right">HPP</th>
                          <th className="py-2 px-3 font-semibold">Status &amp; Catatan</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-hairline bg-white">
                        {parseResult.allRows.map((row) => (
                          <tr
                            key={`${row.rowNumber}-${row.name}`}
                            className={row.status === 'error' ? 'bg-crimson-soft/40' : ''}
                          >
                            <td className="py-2 px-3 font-mono tabular-nums text-espresso-muted">
                              {row.rowNumber}
                            </td>
                            <td className="py-2 px-3">
                              <p className="font-bold text-espresso">
                                {row.name || <em className="text-crimson">(kosong)</em>}
                              </p>
                              <p className="text-[11px] text-espresso-muted">
                                {row.category || '(tanpa kategori)'}
                                {row.modifierGroup !== 'none' ? ` · ${row.modifierGroup}` : ''}
                                {row.isQuickCheckout ? ' · Cepat' : ''}
                              </p>
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                              {row.sellPrice > 0 ? formatRp(row.sellPrice) : '-'}
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums text-espresso-muted whitespace-nowrap">
                              {row.hpp >= 0 ? formatRp(row.hpp) : '-'}
                            </td>
                            <td className="py-2 px-3">
                              {row.status === 'error' ? (
                                <div className="flex items-start gap-1 text-crimson font-semibold">
                                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                  <span>{row.errors.join('; ')}</span>
                                </div>
                              ) : (
                                <div className="space-y-0.5">
                                  <div className="flex items-center gap-1 text-emerald-brand font-semibold">
                                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                    <span>
                                      {row.isDuplicate
                                        ? duplicateMode === 'skip'
                                          ? 'Duplikat (dilewati)'
                                          : 'Valid (update)'
                                        : 'Valid (baru)'}
                                    </span>
                                  </div>
                                  {row.warnings.length > 0 && (
                                    <p className="text-[11px] text-amber-brand font-medium">
                                      ⚠ {row.warnings.join('; ')}
                                    </p>
                                  )}
                                </div>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>

        {/* Bagian C: Footer Eksekusi */}
        <div className="shrink-0 bg-white border-t border-hairline p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] flex items-center gap-2.5">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="min-h-[46px] px-4 rounded-xl border border-hairline bg-cream text-sm font-semibold cursor-pointer disabled:opacity-50"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={effectiveImportCount === 0 || isSubmitting || parsing}
            onClick={() => void handleExecute()}
            className="flex-1 min-h-[46px] px-4 rounded-xl btn-warmindo disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Mengimpor Menu...</span>
              </>
            ) : (
              <span>Impor {effectiveImportCount} Menu Valid</span>
            )}
          </button>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
