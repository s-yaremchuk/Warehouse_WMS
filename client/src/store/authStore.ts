import { create } from 'zustand';
import { User } from '../types/index.js';

interface AuthState {
  user: User | null;
  token: string | null;
  setAuth: (user: User, token: string) => void;
  logout: () => void;
  isAuthenticated: () => boolean;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: localStorage.getItem('wms_user')
    ? JSON.parse(localStorage.getItem('wms_user')!)
    : null,
  token: localStorage.getItem('wms_access_token') || null,

  setAuth: (user, token) => {
    localStorage.setItem('wms_user', JSON.stringify(user));
    localStorage.setItem('wms_access_token', token);
    set({ user, token });
  },

  logout: () => {
    localStorage.removeItem('wms_user');
    localStorage.removeItem('wms_access_token');
    set({ user: null, token: null });
  },

  isAuthenticated: () => !!get().token,
}));
