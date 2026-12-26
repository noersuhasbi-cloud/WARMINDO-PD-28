import { useState } from 'react';
import { Store, UtensilsCrossed, FlaskConical, Database } from 'lucide-react';
import { SettingsProfileTab } from './settings/SettingsProfileTab';
import { SettingsMenuTab } from './settings/SettingsMenuTab';
import { SettingsDemoTab } from './settings/SettingsDemoTab';
import { SettingsSyncTab } from './settings/SettingsSyncTab';
import { useWarkop } from '../store/useWarkopStore';
import { BauhausPatternSvg } from './BauhausPattern';

type SettingsTabKey = 'profile' | 'menu' | 'demo' | 'sync';

export function SettingsView() {
  const { syncQueue, isDemoMode } = useWarkop();
  const [activeTab, setActiveTab] = useState<SettingsTabKey>('profile');

  const tabs: { key: SettingsTabKey; label: string; desc: string; icon: typeof Store; badge?: number }[] = [
    { key: 'profile', label: 'Profil, Meja & Struk', desc: 'Identitas warung & thermal', icon: Store },
    { key: 'menu', label: 'Menu, Topping & HPP', desc: 'Kategori, kalkulator & quick', icon: UtensilsCrossed },
    { key: 'demo', label: 'Data Demo', desc: isDemoMode ? 'Aktif (terisolasi)' : 'Mode uji coba', icon: FlaskConical },
    {
      key: 'sync',
      label: 'Cloud SQL & Sync',
      desc: 'Koneksi & antrean offline',
      icon: Database,
      badge: syncQueue.length > 0 ? syncQueue.length : undefined,
    },
  ];

  return (
    <div className="min-h-screen px-4 md:px-6 lg:px-8 pt-4 md:pt-6 pb-24 md:pb-8 max-w-7xl mx-auto space-y-5 overflow-x-hidden">
      <div className="relative overflow-hidden rounded-2xl border border-hairline bg-warmindo-banner/85 p-4 md:p-5 shadow-xs">
        <BauhausPatternSvg opacityClass="opacity-[0.18]" className="absolute inset-0 w-full h-full" />
        <div className="relative z-10">
          <h1 className="text-xl md:text-2xl font-extrabold text-espresso tracking-tight">
            Pengaturan
          </h1>
          <p className="text-xs md:text-sm text-espresso/80 font-medium mt-0.5">
            Profil warung, manajemen menu &amp; HPP, isolasi data demo, serta sinkronisasi Cloud SQL offline-first
          </p>
        </div>
      </div>

      {/* Mobile horizontal scrollable 4 tabs */}
      <div className="lg:hidden flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setActiveTab(t.key)}
              className={`min-h-[42px] px-3.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                active
                  ? 'btn-warmindo border-crimson text-white shadow-xs'
                  : 'bg-white border-hairline text-espresso-muted hover:text-espresso'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{t.label}</span>
              {t.badge !== undefined && (
                <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-gold text-espresso tabular-nums">
                  {t.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Desktop sub-tab sidebar */}
        <aside className="hidden lg:block lg:col-span-3 rounded-2xl border border-hairline bg-white p-2 space-y-1 sticky top-6">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setActiveTab(t.key)}
                className={`w-full px-3.5 py-3 rounded-xl text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                  active
                    ? 'bg-crimson-soft text-crimson'
                    : 'text-espresso hover:bg-cream'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-bold truncate leading-tight">{t.label}</p>
                    <p className="text-[11px] text-espresso-muted truncate mt-0.5">{t.desc}</p>
                  </div>
                </div>
                {t.badge !== undefined && (
                  <span className="font-mono text-[11px] font-extrabold px-1.5 py-0.5 rounded bg-gold text-espresso tabular-nums shrink-0">
                    {t.badge}
                  </span>
                )}
              </button>
            );
          })}
        </aside>

        {/* Active Tab Content */}
        <div className="lg:col-span-9 min-w-0">
          {activeTab === 'profile' && <SettingsProfileTab />}
          {activeTab === 'menu' && <SettingsMenuTab />}
          {activeTab === 'demo' && <SettingsDemoTab />}
          {activeTab === 'sync' && <SettingsSyncTab />}
        </div>
      </div>
    </div>
  );
}
