import { get, set } from 'idb-keyval';
import { API_VERSION, type InstalledPlugin, type PluginHealth, type PluginStatus } from '@/lib/types';

const HEALTH_KEY = 'spidy_plugin_health_v1';
const MAX_DIAGNOSTIC_ERRORS = 50;

export interface DiagnosticErrorEntry {
  ts: number;
  type: 'error' | 'unhandledrejection';
  message: string;
  source?: string;
  line?: number;
  col?: number;
  stack?: string;
}

let healthMemory: Record<string, PluginHealth> = {};
let hydrated = false;
const healthListeners = new Set<() => void>();
const runtimeErrors: DiagnosticErrorEntry[] = [];
let diagnosticsInstalled = false;

export const DEFAULT_PLUGIN_HEALTH: PluginHealth = {
  status: 'untested',
  fails: 0,
};

function notifyHealthListeners(): void {
  for (const listener of healthListeners) {
    try {
      listener();
    } catch {
      // ignore listener errors
    }
  }
}

export function subscribeHealthUpdates(cb: () => void): () => void {
  healthListeners.add(cb);
  return () => {
    healthListeners.delete(cb);
  };
}

export async function hydrateAllPluginHealth(): Promise<Record<string, PluginHealth>> {
  try {
    if (typeof indexedDB === 'undefined') {
      hydrated = true;
      return { ...healthMemory };
    }
    const stored = await get<Record<string, PluginHealth>>(HEALTH_KEY);
    if (stored && typeof stored === 'object' && !Array.isArray(stored)) {
      healthMemory = { ...stored };
    }
  } catch {
    // ignore storage errors
  }
  hydrated = true;
  notifyHealthListeners();
  return { ...healthMemory };
}

export function getAllPluginHealth(): Record<string, PluginHealth> {
  return { ...healthMemory };
}

export function isHealthHydrated(): boolean {
  return hydrated;
}

export function getPluginHealth(internalName: string): PluginHealth {
  const hit = healthMemory[internalName];
  if (!hit) return { ...DEFAULT_PLUGIN_HEALTH };
  return { ...hit };
}

export async function setPluginHealth(internalName: string, next: PluginHealth): Promise<PluginHealth> {
  const sanitized: PluginHealth = {
    status: next.status,
    detail: next.detail,
    fails: Number.isFinite(next.fails) && next.fails >= 0 ? next.fails : 0,
    lastTested: next.lastTested,
    itemCount: next.itemCount,
  };
  healthMemory = {
    ...healthMemory,
    [internalName]: sanitized,
  };
  notifyHealthListeners();
  try {
    if (typeof indexedDB !== 'undefined') {
      await set(HEALTH_KEY, healthMemory);
    }
  } catch {
    // ignore storage write failures
  }
  return sanitized;
}

export async function clearPluginHealth(internalName: string): Promise<void> {
  if (internalName in healthMemory) {
    const copy = { ...healthMemory };
    delete copy[internalName];
    healthMemory = copy;
    notifyHealthListeners();
    try {
      if (typeof indexedDB !== 'undefined') {
        await set(HEALTH_KEY, healthMemory);
      }
    } catch {
      // ignore
    }
  }
}

export async function clearAllPluginHealth(): Promise<void> {
  healthMemory = {};
  notifyHealthListeners();
  try {
    if (typeof indexedDB !== 'undefined') {
      await set(HEALTH_KEY, {});
    }
  } catch {
    // ignore
  }
}

export function getStatusBadgeMeta(status: PluginStatus): {
  emoji: string;
  label: string;
  toneClass: string;
} {
  switch (status) {
    case 'ok':
      return {
        emoji: '✅',
        label: 'ok',
        toneClass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
      };
    case 'import_fail':
      return {
        emoji: '⚠️',
        label: 'import fail',
        toneClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
      };
    case 'api_too_new':
      return {
        emoji: '🔵',
        label: 'app too old',
        toneClass: 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30',
      };
    case 'proxy':
      return {
        emoji: '🟠',
        label: 'proxy',
        toneClass: 'bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/30',
      };
    case 'crash':
      return {
        emoji: '🔴',
        label: 'crash',
        toneClass: 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30',
      };
    case 'disabled':
      return {
        emoji: '⛔',
        label: 'disabled',
        toneClass: 'bg-slate-500/15 text-slate-600 dark:text-neutral-300 border-slate-500/30',
      };
    case 'unknown':
    case 'untested':
    default:
      return {
        emoji: '❓',
        label: status === 'unknown' ? 'unknown' : 'untested',
        toneClass: 'bg-slate-500/10 text-slate-600 dark:text-neutral-400 border-slate-400/25',
      };
  }
}

export function recordDiagnosticError(entry: DiagnosticErrorEntry): void {
  runtimeErrors.unshift(entry);
  if (runtimeErrors.length > MAX_DIAGNOSTIC_ERRORS) {
    runtimeErrors.length = MAX_DIAGNOSTIC_ERRORS;
  }
}

export function getDiagnosticErrors(): DiagnosticErrorEntry[] {
  return [...runtimeErrors];
}

export function installDiagnosticsListeners(): void {
  if (diagnosticsInstalled || typeof window === 'undefined') return;
  diagnosticsInstalled = true;

  window.addEventListener('error', (ev) => {
    const errObj = ev.error instanceof Error ? ev.error : null;
    recordDiagnosticError({
      ts: Date.now(),
      type: 'error',
      message: ev.message || errObj?.message || 'Uncaught window error',
      source: ev.filename || undefined,
      line: ev.lineno || undefined,
      col: ev.colno || undefined,
      stack: errObj?.stack,
    });
  });

  window.addEventListener('unhandledrejection', (ev) => {
    const reason = ev.reason;
    const message = reason instanceof Error ? reason.message : String(reason);
    recordDiagnosticError({
      ts: Date.now(),
      type: 'unhandledrejection',
      message: message || 'Unhandled promise rejection',
      stack: reason instanceof Error ? reason.stack : undefined,
    });
  });
}

export function buildDiagnosticsExport(installedPlugins: InstalledPlugin[]): string {
  const payload = {
    exportedAt: new Date().toISOString(),
    appVersion: API_VERSION,
    health: getAllPluginHealth(),
    plugins: installedPlugins.map((p) => ({
      internalName: p.internalName,
      name: p.name,
      version: p.version,
      apiVersion: p.apiVersion,
      enabled: p.enabled,
      url: p.url,
    })),
    runtimeErrors: getDiagnosticErrors(),
  };
  return JSON.stringify(payload, null, 2);
}
