import { registerUser, type RegisterData } from '../../../services/authService';
import type { ReactNode } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { getCurrentUser, loginApi, logoutApi } from '../api/auth.api';
import type { AuthContextType, LoginCredentials } from '../types';
import { AuthContext, AUTH_MUTATION_KEY, AUTH_QUERY_KEY } from './auth-context-definition';
import { boardKeys } from '../../boards/queries/board-queries';
import { useSessionSync } from '../session/use-session-sync';

export interface AuthProviderProps {
  children: ReactNode;
}

export function AuthProvider({ children }: AuthProviderProps) {
  const queryClient = useQueryClient();
  const announceSessionChange = useSessionSync(queryClient);

  const {
    data: user,
    isLoading,
    isError,
  } = useQuery({
    queryKey: AUTH_QUERY_KEY,
    queryFn: getCurrentUser,
    retry: false,
    staleTime: 1000 * 60 * 15,
  });

  const loginMutation = useMutation({
    mutationKey: AUTH_MUTATION_KEY,
    mutationFn: loginApi,
    onSuccess: (userData) => {
      // A new session never inherits another account's boards.
      queryClient.removeQueries({ queryKey: boardKeys.all });
      queryClient.setQueryData(AUTH_QUERY_KEY, userData);
      announceSessionChange();
    },
  });

  const registerMutation = useMutation({
    mutationKey: AUTH_MUTATION_KEY,
    mutationFn: registerUser,
    onSuccess: (userData) => {
      // A new session never inherits another account's boards.
      queryClient.removeQueries({ queryKey: boardKeys.all });
      queryClient.setQueryData(AUTH_QUERY_KEY, userData);
      announceSessionChange();
    },
  });

  const logoutMutation = useMutation({
    mutationKey: AUTH_MUTATION_KEY,
    mutationFn: logoutApi,
    onSuccess: () => {
      queryClient.setQueryData(AUTH_QUERY_KEY, null);
      queryClient.clear();
      announceSessionChange();
    },
  });

  const login = async (credentials: LoginCredentials) => {
    await loginMutation.mutateAsync(credentials);
  };

  const register = async (data: RegisterData) => {
    await registerMutation.mutateAsync(data);
  };

  const logout = async () => {
    await logoutMutation.mutateAsync();
  };

  const contextValue: AuthContextType = {
    user: user ?? null,
    isLoading,
    isAuthenticated: Boolean(user) && !isError,
    login,
    register,
    logout,
  };

  return <AuthContext value={contextValue}>{children}</AuthContext>;
}
