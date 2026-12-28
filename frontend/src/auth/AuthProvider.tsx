import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { api } from '../api';
import { AuthContext } from './auth-context';
import type { AuthUser } from './auth-context';

interface TokenResponse {
  access_token: string;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  // Cât timp verificăm un token deja salvat, nu știm încă dacă ești logat
  const [loading, setLoading] = useState(() => !!localStorage.getItem('token'));

  useEffect(() => {
    if (!localStorage.getItem('token')) return;
    api<AuthUser>('/auth/me')
      .then(setUser)
      .catch(() => localStorage.removeItem('token'))
      .finally(() => setLoading(false));
  }, []);

  async function finishAuth(accessToken: string) {
    localStorage.setItem('token', accessToken);
    setUser(await api<AuthUser>('/auth/me'));
  }

  async function login(email: string, password: string) {
    const { access_token } = await api<TokenResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    await finishAuth(access_token);
  }

  async function register(fullName: string, email: string, password: string) {
    const { access_token } = await api<TokenResponse>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, fullName, password }),
    });
    await finishAuth(access_token);
  }

  async function refreshUser() {
    if (!localStorage.getItem('token')) return;
    setUser(await api<AuthUser>('/auth/me'));
  }

  function logout() {
    localStorage.removeItem('token');
    setUser(null);
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, register, refreshUser, logout }}>
      {children}
    </AuthContext.Provider>
  );
}