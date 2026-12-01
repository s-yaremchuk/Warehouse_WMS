import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Warehouse, ArrowRight, AlertCircle } from 'lucide-react';
import { api } from '../api/client.js';
import { useAuthStore } from '../store/authStore.js';

export function LoginPage() {
  const [email, setEmail] = useState('operator@wms.local');
  const [password, setPassword] = useState('operator123');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const setAuth = useAuthStore((state) => state.setAuth);
  const handleLogin = async (event: FormEvent) => {
    event.preventDefault(); setError(''); setLoading(true);
    try {
      const response = await api.post('/auth/login', { email, password });
      queryClient.clear();
      setAuth(response.data.user, response.data.accessToken, response.data.refreshToken);
      navigate('/');
    } catch (err: unknown) {
      const message = (err as { response?: { data?: { error?: string } } }).response?.data?.error;
      setError(message || 'Не вдалося увійти. Перевірте дані та з’єднання із сервером.');
    } finally { setLoading(false); }
  };
  return (
    <div className="flex min-h-dvh flex-col bg-[#fafafa]">
      <header className="flex items-center gap-2.5 border-b border-neutral-200 bg-white px-6 py-5">
        <Warehouse size={21} strokeWidth={1.5} /><span className="text-sm font-semibold tracking-tight">WMS / Склад</span>
      </header>
      <main className="flex flex-1 items-center justify-center px-5 py-12">
        <div className="w-full max-w-[380px]">
          <p className="mb-3 text-[10px] font-medium uppercase tracking-[0.16em] text-neutral-500">Робочий простір складу</p>
          <h1 className="text-3xl font-semibold tracking-tight">Вхід у систему</h1>
          <p className="mb-8 mt-3 text-sm leading-relaxed text-neutral-500">Облік товарів, партій і складських операцій.</p>
          {error && <div role="alert" className="error-message mb-5"><AlertCircle size={17} className="mt-0.5 shrink-0" /><span>{error}</span></div>}
          <form onSubmit={handleLogin} className="space-y-5">
            <div><label htmlFor="email" className="field-label">Електронна пошта</label><input id="email" type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} className="field" /></div>
            <div><label htmlFor="password" className="field-label">Пароль</label><input id="password" type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} className="field" /></div>
            <button type="submit" disabled={loading} className="btn-primary w-full py-3">{loading ? 'Вхід…' : 'Увійти'}<ArrowRight size={15} /></button>
          </form>
          <div className="mt-8 border-t border-neutral-200 pt-5">
            <p className="mb-3 text-[11px] text-neutral-500">Демонстраційні облікові записи</p>
            <div className="flex flex-wrap gap-2">
              {[['Комірник', 'operator', 'operator123'], ['Менеджер', 'manager', 'manager123'], ['Адміністратор', 'admin', 'admin123'], ['Аудитор', 'auditor', 'admin123']].map(([label, account, pass]) => (
                <button key={account} type="button" disabled={loading} className="btn-secondary" onClick={() => { setEmail(account + '@wms.local'); setPassword(pass); setError(''); }}>{label}</button>
              ))}
            </div>
          </div>
        </div>
      </main>
      <footer className="px-6 py-5 text-center text-[11px] text-neutral-500">Курсовий проєкт · Система управління складом</footer>
    </div>
  );
}
