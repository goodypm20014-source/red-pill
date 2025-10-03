import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";

interface User {
  id: string;
  email: string;
  phoneNumber: string;
  name: string;
  subscriptionTier: string;
  subscriptionExpiresAt: Date | null;
}

interface AuthContextType {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isPaidUser: boolean;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const { data: session, isLoading, refetch } = useQuery<{
    authenticated: boolean;
    user?: User;
  }>({
    queryKey: ['/api/auth/session'],
    retry: false,
  });

  const user = session?.authenticated ? session.user! : null;
  const isPaidUser = user?.subscriptionTier === 'paid';

  const logout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    refetch();
  };

  const refreshSession = async () => {
    await refetch();
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: !!user,
        isLoading,
        isPaidUser,
        logout,
        refreshSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
}
