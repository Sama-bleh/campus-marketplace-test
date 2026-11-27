// Shares "who is logged in" with every component (instead of passing props everywhere).
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { authApi, tokenStore } from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true); // true while we check a saved token on page load

  const logout = useCallback(() => {
    tokenStore.clear();
    setUser(null);
  }, []);

  // On page load: if a token was saved, ask the API who it belongs to (GET /api/users/me).
  useEffect(() => {
    if (!tokenStore.get()) { setLoading(false); return; }
    authApi.me()
      .then(setUser)
      .catch(() => tokenStore.clear())
      .finally(() => setLoading(false));
  }, []);

  // api/client.js fires this when any request answers 401 (token expired).
  useEffect(() => {
    window.addEventListener('auth:expired', logout);
    return () => window.removeEventListener('auth:expired', logout);
  }, [logout]);

  const saveSession = ({ token, user: loggedIn }) => {
    tokenStore.set(token);
    setUser(loggedIn);
  };

  const login = async (email, password) => saveSession(await authApi.login({ email, password }));
  const register = async (data, turnstileToken) => saveSession(await authApi.register(data, turnstileToken));
  const refresh = async () => setUser(await authApi.me());

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout, refresh }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
