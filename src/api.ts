/**
 * Latch Mobile — orchestrator client. Same contract as the web surface
 * (docs/API.md): Bearer token auth, REST task fleet, offline action queue.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

export interface ClusterConfig {
  endpoint: string;
  apiKey: string;
  authMode: 'signin' | 'operator';
}

export interface Task {
  id: string;
  title: string;
  objective: string;
  status: string;
  progress: number;
  priority: string;
  harnessType: string;
  updatedAt: string;
  steps?: { id: string; title: string; status: string }[];
  logs?: { level: string; source: string; message: string; timestamp?: string }[];
  artifacts?: { type: string; title: string; content: string }[];
}

export interface PendingAction {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  createdAt: number;
}

const KEYS = { config: '@latch/config', queue: '@latch/queue' };

export const DEFAULT_ENDPOINT = 'https://latch.gridframes.app/api/v1';

export async function loadConfig(): Promise<ClusterConfig> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.config);
    return raw ? { endpoint: DEFAULT_ENDPOINT, apiKey: '', authMode: 'signin', ...JSON.parse(raw) } : { endpoint: DEFAULT_ENDPOINT, apiKey: '', authMode: 'signin' };
  } catch {
    return { endpoint: DEFAULT_ENDPOINT, apiKey: '', authMode: 'signin' };
  }
}

export async function saveConfig(cfg: ClusterConfig): Promise<void> {
  await AsyncStorage.setItem(KEYS.config, JSON.stringify(cfg));
}

/** Validate credentials against the live cluster BEFORE storing them. */
export async function validateCredentials(endpoint: string, token: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`${endpoint.replace(/\/+$/, '')}/cluster`, {
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8000) as unknown as AbortSignal,
    });
    if (res.ok) return { ok: true };
    return { ok: false, error: res.status === 401 ? 'Token rejected (401) — check the operator token.' : `Cluster answered ${res.status}.` };
  } catch (e) {
    return { ok: false, error: `Cannot reach cluster — ${e instanceof Error ? e.message : 'network error'}` };
  }
}

async function headers(cfg: ClusterConfig): Promise<Record<string, string>> {
  const h: Record<string, string> = { 'content-type': 'application/json' };
  if (cfg.apiKey) h.authorization = `Bearer ${cfg.apiKey}`;
  return h;
}

export async function apiGet<T>(cfg: ClusterConfig, path: string): Promise<T> {
  const res = await fetch(`${cfg.endpoint.replace(/\/+$/, '')}${path}`, { headers: await headers(cfg) });
  if (!res.ok) throw new Error(`GET ${path} → ${res.status}`);
  return res.json() as Promise<T>;
}

export async function apiPost<T>(cfg: ClusterConfig, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${cfg.endpoint.replace(/\/+$/, '')}${path}`, {
    method: 'POST',
    headers: await headers(cfg),
    body: JSON.stringify(body ?? {}),
  });
  if (!res.ok) {
    const detail = await res.json().catch(() => ({} as { error?: string }));
    throw new Error(`POST ${path} → ${res.status} ${detail.error ?? ''}`.trim());
  }
  return res.json() as Promise<T>;
}

// ---- offline queue (replayed through POST /sync when online) -----------------

export async function loadQueue(): Promise<PendingAction[]> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.queue);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export async function saveQueue(q: PendingAction[]): Promise<void> {
  await AsyncStorage.setItem(KEYS.queue, JSON.stringify(q));
}

export async function enqueue(action: Omit<PendingAction, 'id' | 'createdAt'>): Promise<void> {
  const q = await loadQueue();
  q.push({ ...action, id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, createdAt: Date.now() });
  await saveQueue(q);
}

/** Replay queued actions; keeps failures queued (idempotent server contract). */
export async function syncQueue(cfg: ClusterConfig): Promise<number> {
  const q = await loadQueue();
  if (q.length === 0) return 0;
  try {
    await apiPost(cfg, '/sync', { actions: q.map(a => ({ type: a.type, payload: a.payload })) });
    await saveQueue([]);
    return q.length;
  } catch {
    return 0;
  }
}
