import { CheckCircle2, AlertTriangle, Info, XCircle, X } from 'lucide-react';
import { useWarkop } from '../store/useWarkopStore';

export function ToastHost() {
  const { toasts, dismissToast } = useWarkop();
  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed top-4 right-4 z-[90] flex flex-col gap-2 w-[calc(100%-2rem)] max-w-sm pointer-events-none"
      aria-live="polite"
    >
      {toasts.map((toast) => {
        const tone =
          toast.variant === 'success'
            ? 'border-emerald-brand/30 bg-white text-espresso'
            : toast.variant === 'error'
              ? 'border-crimson/40 bg-white text-espresso'
              : toast.variant === 'warning'
                ? 'border-amber-brand/40 bg-white text-espresso'
                : 'border-hairline bg-white text-espresso';

        const iconColor =
          toast.variant === 'success'
            ? 'text-emerald-brand'
            : toast.variant === 'error'
              ? 'text-crimson'
              : toast.variant === 'warning'
                ? 'text-amber-brand'
                : 'text-blue-brand';

        const Icon =
          toast.variant === 'success'
            ? CheckCircle2
            : toast.variant === 'error'
              ? XCircle
              : toast.variant === 'warning'
                ? AlertTriangle
                : Info;

        return (
          <div
            key={toast.id}
            className={`pointer-events-auto animate-fade-in flex items-start gap-3 rounded-xl border px-3.5 py-3 shadow-lg ${tone}`}
          >
            <Icon className={`w-5 h-5 shrink-0 mt-0.5 ${iconColor}`} />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold leading-tight">{toast.title}</p>
              {toast.description && (
                <p className="text-xs text-espresso-muted mt-0.5 truncate">{toast.description}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Tutup notifikasi"
              className="p-1 -m-1 text-espresso-muted hover:text-espresso transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
