import { createContext, useContext, useState } from 'react';

export const API_BASE = "http://127.0.0.1:8000";

const AuthContext = createContext();
const STORAGE_KEY = 'securecall_user';

export function AuthProvider({ children }) {
  const [currentUser, setCurrentUser] = useState(() => {
    // Support migrating from old key
    const saved = localStorage.getItem(STORAGE_KEY) || localStorage.getItem('srijan_user');
    return saved ? JSON.parse(saved) : null;
  });

  const login = async (username, password) => {
    const res = await fetch(`${API_BASE}/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || "Login failed");
    
    const user = { user_id: data.user_id, username: data.username };
    setCurrentUser(user);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(user));
    return user;
  };

  const signup = async (username, password) => {
    if (password.length < 6) throw new Error("Password must be at least 6 characters.");
    const res = await fetch(`${API_BASE}/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || "Signup failed");

    const user = { user_id: data.user_id, username: data.username };
    setCurrentUser(user);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(user));
    return user;
  };

  const logout = () => {
    setCurrentUser(null);
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem('srijan_user');
  };

  return (
    <AuthContext.Provider value={{ currentUser, login, signup, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
