import { create } from 'zustand';
import { authApi } from '../lib/api';
import { supabase } from '../lib/supabase';

interface User {
  id: string;
  email: string;
  name: string;
  role: string;
}

interface AuthState {
  user: User | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  checkAuth: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  isLoading: true,

  login: async (email, password) => {
    const { user } = await authApi.login(email, password);
    set({ user });
  },

  logout: async () => {
    await authApi.logout();
    set({ user: null });
  },

  checkAuth: async () => {
    try {
      const result = await authApi.getSession();
      if (result) {
        set({ user: result.user, isLoading: false });
      } else {
        set({ user: null, isLoading: false });
      }
    } catch {
      set({ user: null, isLoading: false });
    }
  },
}));

// Keep auth state in sync with Supabase session changes
supabase.auth.onAuthStateChange(async (event, session) => {
  if (event === 'SIGNED_OUT' || !session) {
    useAuthStore.setState({ user: null });
  }
});
