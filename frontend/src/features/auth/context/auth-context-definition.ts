import { createContext } from 'react';
import type { AuthContextType } from '../types';

export const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AUTH_QUERY_KEY = ['currentUser'] as const;

/** Marks login, registration and logout, which change who this tab's session belongs to. */
export const AUTH_MUTATION_KEY = ['auth'] as const;
