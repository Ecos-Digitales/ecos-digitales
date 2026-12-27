import { createContext, useContext, useEffect, useState, useCallback } from "react";
import { adminRequest } from "@/lib/api";
import { ADMIN_BASE_PATH } from "@/config/admin";

// La autenticación la hace Cloudflare Access (correo de un solo uso) antes de llegar a la app.
// Aquí solo se consulta quién es la sesión que la API ya verificó.
export interface AdminUser {
  email: string;
}

interface Author {
  id: string;
  name: string;
  email: string | null;
  role: string;
  avatar_url: string | null;
}

interface AuthContextValue {
  user: AdminUser | null;
  author: Author | null;
  loading: boolean;
  signOut: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

interface MeResponse {
  user: AdminUser;
  author: Author | null;
}

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<AdminUser | null>(null);
  const [author, setAuthor] = useState<Author | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // El provider envuelve toda la app: los lectores no deben consultar la API de admin.
    if (!window.location.pathname.startsWith(ADMIN_BASE_PATH)) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    adminRequest<MeResponse>("GET", "/me")
      .then((me) => {
        if (cancelled) return;
        setUser(me.user);
        setAuthor(me.author);
      })
      .catch(() => {
        if (cancelled) return;
        setUser(null);
        setAuthor(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const signOut = useCallback(() => {
    // Cierra la sesión de Cloudflare Access; el borde vuelve a pedir el código al entrar.
    window.location.href = "/cdn-cgi/access/logout";
  }, []);

  return (
    <AuthContext.Provider value={{ user, author, loading, signOut }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within AuthProvider");
  return context;
};
