import { createContext } from 'react';

export type Role = 'MEMBER' | 'INSTRUCTOR' | 'HELPDESK' | 'MANAGER' | 'ADMIN';

export interface AuthUser {
  userId: number;
  email: string;
  fullName: string;
  role: Role;
  avatarUrl: string | null;
  createdAt: string;
}

export interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (fullName: string, email: string, password: string) => Promise<void>;
  refreshUser: () => Promise<void>;
  logout: () => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);