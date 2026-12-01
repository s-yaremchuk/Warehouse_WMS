import { useState } from 'react';
import { Outlet, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { LayoutDashboard, Boxes, Package, ArrowDownToLine, ArrowUpFromLine, ClipboardCheck, ScanBarcode, MapPin, History, LogOut, Warehouse, Menu, X, ArrowUpRight } from 'lucide-react';
import { useAuthStore } from '../store/authStore.js';
import { useQueryClient } from '@tanstack/react-query';
import { roleLabels } from '../lib/warehouse.js';

const navGroups = [
  { label: 'Робочий простір', items: [
    { to: '/', label: 'Огляд складу', icon: LayoutDashboard },
    { to: '/products', label: 'Каталог товарів', icon: Package },
    { to: '/inventory', label: 'Залишки та партії', icon: Boxes },
    { to: '/locations', label: 'Комірки', icon: MapPin },
  ] },
  { label: 'Операції', items: [
    { to: '/inbound', label: 'Приймання', icon: ArrowDownToLine },
    { to: '/picking', label: 'Відбір і відвантаження', icon: ArrowUpFromLine },
    { to: '/quality', label: 'Контроль якості', icon: ClipboardCheck },
    { to: '/scanner', label: 'Сканер', icon: ScanBarcode },
    { to: '/movements', label: 'Журнал операцій', icon: History },
  ] },
];

export function AppLayout() {
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const current = navGroups.flatMap((group) => group.items).find((item) => item.to === location.pathname);
  return (
    <div className="flex h-dvh overflow-hidden bg-[#fafafa] text-neutral-900">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[70] focus:bg-white focus:p-3">Перейти до вмісту</a>
      {menuOpen && <button aria-label="Закрити меню" onClick={() => setMenuOpen(false)} className="fixed inset-0 z-30 bg-black/30 lg:hidden" />}
      <aside className={`fixed inset-y-0 left-0 z-40 w-60 flex-col border-r border-neutral-200 bg-white lg:static lg:flex ${menuOpen ? 'flex' : 'hidden'}`}>
        <div className="flex h-20 items-center gap-3 border-b border-neutral-200 px-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-md bg-neutral-900 text-white"><Warehouse size={20} strokeWidth={1.5} /></div>
          <div><p className="text-base font-semibold tracking-tight">WMS / Склад</p><p className="mt-0.5 text-[11px] text-neutral-500">Управління запасами</p></div>
          <button onClick={() => setMenuOpen(false)} aria-label="Закрити меню" className="ml-auto lg:hidden"><X size={18} /></button>
        </div>
        <nav aria-label="Основна навігація" className="flex-1 space-y-7 overflow-y-auto px-3 py-6">
          {navGroups.map((group) => (
            <div key={group.label}>
              <p className="mb-2 px-3 text-[10px] font-medium uppercase tracking-[0.12em] text-neutral-500">{group.label}</p>
              <div className="space-y-1">{group.items.map(({ to, label, icon: Icon }) => (
                <NavLink key={to} to={to} end={to === '/'} onClick={() => setMenuOpen(false)}
                  className={({ isActive }) => `flex items-center gap-3 rounded-md px-3 py-2.5 text-[13px] transition-colors ${isActive ? 'bg-neutral-900 font-medium text-white' : 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900'}`}>
                  <Icon size={17} strokeWidth={1.6} aria-hidden="true" /><span>{label}</span>
                </NavLink>
              ))}</div>
            </div>
          ))}
        </nav>
        <div className="border-t border-neutral-200 p-4">
          <div className="mb-3 flex items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-neutral-200 text-xs font-medium" aria-hidden="true">{user?.fullName?.split(' ').slice(0, 2).map((name) => name[0]).join('')}</div>
            <div className="min-w-0"><p className="truncate text-xs font-medium">{user?.fullName}</p><p className="mt-0.5 text-[11px] text-neutral-500">{user ? roleLabels[user.role] : ''}</p></div>
          </div>
          <button onClick={() => { void queryClient.cancelQueries(); queryClient.clear(); logout(); navigate('/login'); }} className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-xs text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"><LogOut size={14} />Вийти з облікового запису</button>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="flex h-16 shrink-0 items-center justify-between gap-3 border-b border-neutral-200 bg-white px-4 sm:px-7">
          <div className="flex min-w-0 items-center gap-3">
            <button aria-label="Відкрити меню" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)} className="p-1 lg:hidden"><Menu size={20} /></button>
            <span className="hidden text-xs text-neutral-400 sm:inline">Склад</span><span className="hidden text-neutral-300 sm:inline">/</span><span className="truncate text-xs font-medium">{current?.label}</span>
          </div>
          <div className="flex items-center gap-5 text-xs text-neutral-500">
            <time className="hidden sm:inline" dateTime={new Date().toISOString()}>{new Date().toLocaleDateString('uk-UA', { day: 'numeric', month: 'long', year: 'numeric' })}</time>
            <NavLink to="/scanner" className="flex items-center gap-1.5 text-neutral-700 hover:text-black"><ScanBarcode size={15} /><span className="hidden sm:inline">Відкрити сканер</span><ArrowUpRight size={13} /></NavLink>
          </div>
        </header>
        <main id="main-content" tabIndex={-1} className="flex-1 overflow-y-auto p-4 outline-none sm:p-7 lg:p-8"><div className="mx-auto w-full max-w-[1600px]"><Outlet /></div></main>
      </div>
    </div>
  );
}
