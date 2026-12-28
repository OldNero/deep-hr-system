export type Row = Record<string, any>;

export const requestLanguage = () => ({ 'x-lang': (localStorage.getItem('deep-hr-language') || 'ar') === 'ar' ? 'ar' : 'en' });

export async function api(path: string, options: RequestInit = {}) {
  const r = await fetch(path, { credentials: 'same-origin', headers: { 'Content-Type': 'application/json', ...requestLanguage(), ...(options.headers || {}) }, ...options });
  const text = await r.text();
  let body: any;
  try { body = JSON.parse(text); } catch { body = { message: text }; }
  if (!r.ok) throw new Error(body.message || body.error || `Request failed (${r.status})`);
  return body;
}

export const post = (path: string, body: Row = {}) => api(path, { method: 'POST', body: JSON.stringify(body) });
