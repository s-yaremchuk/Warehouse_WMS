import { create } from 'zustand';
import { User } from '../types/index.js';

interface AuthState {
  user: User | null;
  token: string | null;
  refreshToken: string | null;
  setAuth: (user: User, token: string, refreshToken: string) => void;
  refreshSession: (token: string, user?: User) => void;
  logout: () => void;
  isAuthenticated: () => boolean;
}

function storedUser(): User | null {
  try { return JSON.parse(localStorage.getItem('wms_user') || 'null'); }
  catch { return null; }
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: storedUser(),
  token: localStorage.getItem('wms_access_token') || null,
  refreshToken: localStorage.getItem('wms_refresh_token') || null,

  setAuth: (user, token, refreshToken) => {
    localStorage.setItem('wms_user', JSON.stringify(user));
    localStorage.setItem('wms_access_token', token);
    localStorage.setItem('wms_refresh_token', refreshToken);
    set({ user, token, refreshToken });
  },

  refreshSession: (token, user) => {
    localStorage.setItem('wms_access_token', token);
    if (user) localStorage.setItem('wms_user', JSON.stringify(user));
    set({ token, ...(user ? { user } : {}) });
  },

  logout: () => {
    localStorage.removeItem('wms_user');
    localStorage.removeItem('wms_access_token');
    localStorage.removeItem('wms_refresh_token');
    set({ user: null, token: null, refreshToken: null });
  },

  isAuthenticated: () => !!get().token && !!get().user,
}));
