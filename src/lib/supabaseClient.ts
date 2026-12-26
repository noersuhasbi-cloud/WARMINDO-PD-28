import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { ConnectionConfig } from '../types';

const CONFIG_STORAGE_KEY = 'warkop_pd28_connection_config_v1';

export interface SupabaseHealthResult {
  connected: boolean;
  database: 'connected' | 'disconnected' | 'offline';
  latencyMs: number;
  timestamp: string;
  message: string;
}

export interface EffectiveSupabaseConfig {
  supabaseUrl: string;
  supabaseAnonKey: string;
  autoSync: boolean;
  urlFromEnv: boolean;
  keyFromEnv: boolean;
  configured: boolean;
}

export function getEnvSupabaseCredentials() {
  const envUrl = String(import.meta.env.VITE_SUPABASE_URL ?? '').trim().replace(/\/$/, '');
  const envKey = String(import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();
  return { envUrl, envKey };
}

export function loadConnectionConfig(): ConnectionConfig {
  try {
    const raw = window.localStorage.getItem(CONFIG_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ConnectionConfig>;
      return {
        supabaseUrl: typeof parsed.supabaseUrl === 'string' ? parsed.supabaseUrl : '',
        supabaseAnonKey: typeof parsed.supabaseAnonKey === 'string' ? parsed.supabaseAnonKey : '',
        autoSync: parsed.autoSync !== false,
      };
    }
  } catch {
    // ignore storage read error
  }
  return {
    supabaseUrl: '',
    supabaseAnonKey: '',
    autoSync: true,
  };
}

export function saveConnectionConfig(config: ConnectionConfig): void {
  try {
    const clean: ConnectionConfig = {
      supabaseUrl: config.supabaseUrl.trim().replace(/\/$/, ''),
      supabaseAnonKey: config.supabaseAnonKey.trim(),
      autoSync: config.autoSync !== false,
    };
    window.localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // ignore storage write error
  }
  // Reset cached client so next call uses updated credentials immediately
  cachedClient = null;
  cachedSignature = '';
}

/**
 * Resolves effective Supabase credentials with strict priority:
 * Priority 1 (Production Vercel Automatic): VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY
 * Priority 2 (Manual UI Fallback): Saved settings from Pengaturan -> Database & Sync
 */
export function getEffectiveSupabaseConfig(): EffectiveSupabaseConfig {
  const { envUrl, envKey } = getEnvSupabaseCredentials();
  const saved = loadConnectionConfig();

  const manualUrl = saved.supabaseUrl.trim().replace(/\/$/, '');
  const manualKey = saved.supabaseAnonKey.trim();

  const supabaseUrl = envUrl || manualUrl;
  const supabaseAnonKey = envKey || manualKey;

  return {
    supabaseUrl,
    supabaseAnonKey,
    autoSync: saved.autoSync !== false,
    urlFromEnv: Boolean(envUrl),
    keyFromEnv: Boolean(envKey),
    configured: Boolean(supabaseUrl && supabaseAnonKey),
  };
}

export function isValidSupabaseUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

let cachedClient: SupabaseClient | null = null;
let cachedSignature = '';

export function getSupabaseClient(): SupabaseClient | null {
  const cfg = getEffectiveSupabaseConfig();
  if (!cfg.supabaseUrl || !cfg.supabaseAnonKey) return null;
  if (!isValidSupabaseUrl(cfg.supabaseUrl)) return null;

  const signature = `${cfg.supabaseUrl}::${cfg.supabaseAnonKey}`;
  if (cachedClient && cachedSignature === signature) {
    return cachedClient;
  }

  cachedClient = createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      headers: {
        'x-application-name': 'warkop-pd28-pos',
      },
    },
  });
  cachedSignature = signature;
  return cachedClient;
}

export function formatSupabaseError(err: unknown): string {
  if (!err) return 'Kesalahan tidak diketahui dari Supabase.';
  const raw =
    typeof err === 'string'
      ? err
      : typeof (err as { message?: unknown }).message === 'string'
        ? String((err as { message?: string }).message)
        : 'Gagal menghubungi PostgreSQL Cloud.';
  const code = typeof (err as { code?: unknown }).code === 'string'
    ? String((err as { code?: string }).code)
    : '';
  const lower = raw.toLowerCase();

  if (
    code === 'PGRST205' ||
    code === '42P01' ||
    lower.includes('could not find the table') ||
    (lower.includes('relation') && lower.includes('does not exist'))
  ) {
    return 'Tabel belum dibuat — jalankan supabase/schema.sql di SQL Editor Supabase';
  }
  if (
    code === '42501' ||
    lower.includes('row-level security') ||
    lower.includes('permission denied')
  ) {
    return `Akses ditolak oleh RLS Supabase (${raw}). Jalankan ulang policy di supabase/schema.sql.`;
  }
  if (
    lower.includes('invalid api key') ||
    lower.includes('jwt') ||
    lower.includes('apikey')
  ) {
    return 'Supabase Anon Public Key tidak valid. Periksa kembali di Project Settings → API.';
  }
  if (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('load failed') ||
    lower.includes('network request failed')
  ) {
    return 'Tidak dapat menjangkau server Supabase (jaringan offline atau URL salah).';
  }
  return code ? `${raw} (${code})` : raw;
}

export function isNetworkOfflineError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  const msg =
    typeof err === 'string'
      ? err.toLowerCase()
      : typeof (err as { message?: unknown })?.message === 'string'
        ? String((err as { message?: string }).message).toLowerCase()
        : '';
  return (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('load failed') ||
    msg.includes('network request failed') ||
    msg.includes('timeout') ||
    msg.includes('offline')
  );
}

/**
 * Performs a real lightweight SELECT count(*) query against `store_settings`
 * and returns honest latency & status feedback.
 */
export async function testSupabaseConnection(): Promise<SupabaseHealthResult> {
  const started = performance.now();
  const nowIso = new Date().toISOString();

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      connected: false,
      database: 'offline',
      latencyMs: 0,
      timestamp: nowIso,
      message: 'Perangkat sedang offline. Sambungkan internet untuk menguji koneksi.',
    };
  }

  const cfg = getEffectiveSupabaseConfig();
  if (!cfg.supabaseUrl || !cfg.supabaseAnonKey) {
    return {
      connected: false,
      database: 'disconnected',
      latencyMs: 0,
      timestamp: nowIso,
      message: 'Kredensial Supabase belum diisi',
    };
  }

  if (!isValidSupabaseUrl(cfg.supabaseUrl)) {
    return {
      connected: false,
      database: 'disconnected',
      latencyMs: 0,
      timestamp: nowIso,
      message: 'Format Supabase Project URL tidak valid (contoh: https://xxxx.supabase.co)',
    };
  }

  const client = getSupabaseClient();
  if (!client) {
    return {
      connected: false,
      database: 'disconnected',
      latencyMs: 0,
      timestamp: nowIso,
      message: 'Kredensial Supabase belum diisi',
    };
  }

  try {
    const { error } = await client
      .from('store_settings')
      .select('id', { count: 'exact', head: true });

    const latencyMs = Math.max(1, Math.round(performance.now() - started));

    if (error) {
      return {
        connected: false,
        database: isNetworkOfflineError(error) ? 'offline' : 'disconnected',
        latencyMs,
        timestamp: nowIso,
        message: formatSupabaseError(error),
      };
    }

    return {
      connected: true,
      database: 'connected',
      latencyMs,
      timestamp: nowIso,
      message: `Terhubung ke PostgreSQL Cloud • ${latencyMs} ms`,
    };
  } catch (err) {
    const latencyMs = Math.max(1, Math.round(performance.now() - started));
    return {
      connected: false,
      database: isNetworkOfflineError(err) ? 'offline' : 'disconnected',
      latencyMs,
      timestamp: nowIso,
      message: formatSupabaseError(err),
    };
  }
}
