import { createContext, useContext, useState } from 'react';
import { api } from '../api';

const AuthContext = createContext(null);

function readStored() {
  try {
    return JSON.parse(localStorage.getItem('hcns_auth')) || null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }) {
  const [auth, setAuth] = useState(readStored);

  const login = async (email, password) => {
    const data = await api.login(email, password);
    localStorage.setItem('hcns_auth', JSON.stringify(data));
    setAuth(data);
    return data;
  };

  const logout = () => {
    localStorage.removeItem('hcns_auth');
    sessionStorage.clear();
    setAuth(null);
  };

  return (
    <AuthContext.Provider value={{ user: auth?.user || null, token: auth?.access_token || null, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
