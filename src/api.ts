import type { Analysis, AppState, Drill, Settings } from './types';

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...options,
    headers: options?.body ? { 'Content-Type': 'application/json', ...(options.headers || {}) } : options?.headers,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `请求失败 (${response.status})`);
  return data as T;
}

export const api = {
  state: () => request<AppState>('/api/state'),
  health: () => request<{ ok: boolean; dataDir: string }>('/api/health'),
  saveSettings: (patch: Partial<Settings>) =>
    request<Settings>('/api/settings', { method: 'POST', body: JSON.stringify(patch) }),
  analyze: (payload: Record<string, unknown>) =>
    request<Analysis>('/api/ai/analyze', { method: 'POST', body: JSON.stringify(payload) }),
  transcribe: (audioBase64: string, mimeType: string) =>
    request<{ text: string }>('/api/ai/transcribe', {
      method: 'POST',
      body: JSON.stringify({ audioBase64, mimeType }),
    }),
  testAI: () => request<{ ok: boolean; text?: string }>('/api/ai/test', { method: 'POST' }),
  saveRecord: (payload: Record<string, unknown>) =>
    request<{ id: string }>('/api/records', { method: 'POST', body: JSON.stringify(payload) }),
  deleteRecord: (id: string) =>
    request<{ ok: boolean }>(`/api/records/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  drills: () => request<{ drills: Drill[] }>('/api/drills'),
  setMastered: (id: string, mastered: boolean) =>
    request<{ ok: boolean }>(`/api/vocabulary/${encodeURIComponent(id)}/mastered`, {
      method: 'POST',
      body: JSON.stringify({ mastered }),
    }),
  addExpression: (text: string, context: string) =>
    request<{ profile: AppState['expressionProfile'] }>('/api/profile/expressions', {
      method: 'POST',
      body: JSON.stringify({ text, context }),
    }),
};
