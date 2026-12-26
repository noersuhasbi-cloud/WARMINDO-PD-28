import { useState } from 'react';
import { FlaskConical, Download, Trash2, AlertTriangle, X, ShieldCheck } from 'lucide-react';
import { useWarkop } from '../../store/useWarkopStore';
import { ModalPortal } from '../ModalPortal';

export function SettingsDemoTab() {
  const {
    isDemoMode,
    isSubmitting,
    isOnline,
    setDemoMode,
    seedDemoData,
    deleteDemoData,
  } = useWarkop();

  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [confirmText, setConfirmText] = useState('');

  const handleConfirmDelete = async () => {
    if (confirmText.trim() !== 'HAPUS DEMO' || isSubmitting) return;
    const ok = await deleteDemoData();
    if (ok) {
      setShowDeleteModal(false);
      setConfirmText('');
    }
  };

  return (
    <div className="space-y-5">
      {/* Control 1: Mode Demo Switch */}
      <section className="rounded-2xl border border-hairline bg-white p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <FlaskConical className="w-4 h-4 text-amber-brand" />
              <h2 className="text-base font-bold text-espresso">Mode Demo (Terisolasi Penuh)</h2>
            </div>
            <p className="text-xs text-espresso-muted leading-relaxed max-w-xl">
              Saat ON, seluruh layar hanya menampilkan data berflag <span className="tabular-nums font-semibold">is_demo = true</span> dengan banner kuning di atas aplikasi. Saat OFF, aplikasi kembali ke pembukuan asli (<span className="tabular-nums font-semibold">is_demo = false</span>).
            </p>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => void setDemoMode(!isDemoMode)}
            className={`min-h-[44px] px-5 rounded-xl text-sm font-bold whitespace-nowrap transition-colors shrink-0 cursor-pointer ${
              isDemoMode
                ? 'bg-gold text-espresso hover:bg-gold-bright'
                : 'border border-hairline bg-cream text-espresso hover:bg-cream-dark'
            }`}
          >
            {isDemoMode ? 'Mode Demo: ON' : 'Mode Demo: OFF'}
          </button>
        </div>

        <div className="rounded-xl border border-emerald-brand/25 bg-emerald-brand/5 px-4 py-3 flex items-start gap-2.5 text-xs text-espresso">
          <ShieldCheck className="w-4 h-4 text-emerald-brand shrink-0 mt-0.5" />
          <span>
            Status saat ini: <strong>{isDemoMode ? 'DATA DEMO (Uji Coba)' : 'DATA PRODUKSI (Asli)'}</strong> · Penyimpanan demo: {isOnline ? 'PostgreSQL Supabase (is_demo = true) & cache lokal terisolasi' : 'Cache lokal terisolasi (offline)'}.
          </span>
        </div>
      </section>

      {/* Control 2: Seed Demo Data */}
      <section className="rounded-2xl border border-hairline bg-white p-5 space-y-3.5">
        <h3 className="text-base font-bold text-espresso">Muat Data Demo Warkop PD 28</h3>
        <p className="text-xs text-espresso-muted leading-relaxed">
          Mengisi paket simulasi lengkap bertanda <span className="font-medium">is_demo = true</span>: 15 menu khas Warkop PD 28 (Indomie Goreng/Rebus/Double, Telur 1/2 Matang, Bubur Kacang Hijau, Ketan Hitam, Roti Bakar, Kopi, Es Teh Manis, Es Jeruk, Es Soda Susu, Es Temu Lawak, Gorengan, Kerupuk, Nasi Putih), modifier standar, 1 shift aktif, 5 transaksi contoh (Tunai, QRIS, Kasbon), dan 2 pengeluaran operasional.
        </p>
        <button
          type="button"
          disabled={isSubmitting}
          onClick={() => void seedDemoData()}
          className="min-h-[46px] px-5 rounded-xl bg-amber-brand hover:bg-gold text-white hover:text-espresso text-sm font-bold inline-flex items-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
        >
          <Download className="w-4 h-4" />
          <span>{isSubmitting ? 'Memuat Data Demo...' : 'Muat Data Demo Warkop PD 28'}</span>
        </button>
      </section>

      {/* Control 3: Danger Delete Demo Data */}
      <section className="rounded-2xl border border-crimson/30 bg-crimson-soft/40 p-5 space-y-3.5">
        <div className="flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-crimson" />
          <h3 className="text-base font-bold text-crimson-deep">Hapus Semua Data Demo</h3>
        </div>
        <p className="text-xs text-espresso-muted leading-relaxed">
          Menghapus seluruh menu, topping, shift, transaksi, dan pengeluaran yang berflag <span className="tabular-nums font-semibold">is_demo = true</span> dari database &amp; cache lokal. Data produksi (<span className="tabular-nums font-semibold">is_demo = false</span>) 100% aman dan tidak ikut terhapus.
        </p>
        <button
          type="button"
          disabled={isSubmitting}
          onClick={() => {
            setConfirmText('');
            setShowDeleteModal(true);
          }}
          className="min-h-[46px] px-5 rounded-xl bg-crimson hover:bg-crimson-deep text-white text-sm font-bold inline-flex items-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
        >
          <Trash2 className="w-4 h-4" />
          <span>Hapus Semua Data Demo</span>
        </button>
      </section>

      {/* Confirmation Modal requiring exact "HAPUS DEMO" */}
      {showDeleteModal && (
        <ModalPortal>
          <div
            className="fixed inset-0 z-[70] flex items-end md:items-center justify-center bg-espresso/60 p-0 md:p-4 animate-fade-in"
            onClick={() => setShowDeleteModal(false)}
          >
            <div
              className="w-full md:max-w-md bg-white rounded-t-3xl md:rounded-2xl max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl animate-sheet-up"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="md:hidden w-10 h-1.5 bg-hairline rounded-full mx-auto mt-3 shrink-0" />
              <div className="shrink-0 flex items-center justify-between px-5 py-3.5 border-b border-hairline">
                <h3 className="text-lg font-bold text-crimson-deep">Konfirmasi Hapus Data Demo</h3>
                <button
                  type="button"
                  onClick={() => setShowDeleteModal(false)}
                  className="p-2 rounded-xl text-espresso-muted hover:bg-cream-dark cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto overscroll-contain p-5 space-y-4">
                <p className="text-sm text-espresso leading-relaxed">
                  Seluruh data uji coba (<span className="tabular-nums font-semibold">is_demo = true</span>) akan dihapus permanen. Data produksi Anda tetap aman.
                </p>
                <div>
                  <label htmlFor="confirm-demo-del" className="block text-xs font-semibold text-espresso mb-1.5">
                    Ketik <span className="tabular-nums font-bold text-crimson">HAPUS DEMO</span> untuk melanjutkan:
                  </label>
                  <input
                    id="confirm-demo-del"
                    type="text"
                    autoComplete="off"
                    value={confirmText}
                    onChange={(e) => setConfirmText(e.target.value)}
                    placeholder="HAPUS DEMO"
                    className="w-full min-h-[44px] rounded-xl border border-hairline px-3.5 tabular-nums text-sm font-bold text-espresso focus:border-crimson"
                  />
                </div>
              </div>
              <div className="shrink-0 bg-white border-t border-hairline p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] flex gap-2.5">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setShowDeleteModal(false)}
                  className="min-h-[46px] px-4 rounded-xl border border-hairline bg-cream text-sm font-semibold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={confirmText.trim() !== 'HAPUS DEMO' || isSubmitting}
                  onClick={() => void handleConfirmDelete()}
                  className="flex-1 min-h-[46px] rounded-xl bg-crimson hover:bg-crimson-deep disabled:opacity-40 disabled:cursor-not-allowed text-white text-sm font-bold cursor-pointer"
                >
                  {isSubmitting ? 'Menghapus...' : 'Konfirmasi Hapus Demo'}
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}
