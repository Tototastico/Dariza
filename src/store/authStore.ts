import { create } from 'zustand';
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

async function fetchProfile(userId: string): Promise<User | null> {
  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, name, role')
      .eq('id', userId)
      .maybeSingle(); // maybeSingle avoids 406 when 0 rows

    if (error || !data) return null;

    const { data: { user: authUser } } = await supabase.auth.getUser();

    return {
      id: data.id,
      email: authUser?.email || '',
      name: data.name || '',
      role: data.role || 'tecnico',
    };
  } catch {
    return null;
  }
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  isLoading: true,

  login: async (email, password) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw new Error(error.message);

    const profile = await fetchProfile(data.user.id);
    if (!profile) throw new Error('No se encontró el perfil del usuario');
    set({ user: profile, isLoading: false });
  },

  logout: async () => {
    await supabase.auth.signOut();
    set({ user: null, isLoading: false });
  },

  checkAuth: async () => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        set({ user: null, isLoading: false });
        return;
      }
      const profile = await fetchProfile(session.user.id);
      set({ user: profile, isLoading: false });
    } catch {
      set({ user: null, isLoading: false });
    }
  },
}));

// Listen only for sign-out to clear state (no re-fetching on token refresh)
supabase.auth.onAuthStateChange((event) => {
  if (event === 'SIGNED_OUT') {
    useAuthStore.setState({ user: null, isLoading: false });
  }
});
