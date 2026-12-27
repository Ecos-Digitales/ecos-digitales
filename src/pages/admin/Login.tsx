import { Navigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { ADMIN_BASE_PATH } from "@/config/admin";

// Cloudflare Access ya pide el código por correo antes de servir esta ruta.
// Esta pantalla solo cubre el caso en que la API no reconoce la sesión.
const Login = () => {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  if (user) {
    return <Navigate to={`${ADMIN_BASE_PATH}/articulos`} replace />;
  }

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="w-full max-w-sm text-center space-y-4">
        <h1 className="text-2xl font-bold text-foreground">Sesión no válida</h1>
        <p className="text-sm text-muted-foreground">
          Recarga la página para volver a iniciar sesión con tu correo de administrador.
        </p>
        <a
          href={ADMIN_BASE_PATH}
          className="inline-block h-10 leading-10 px-6 rounded-lg bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90"
        >
          Reintentar
        </a>
      </div>
    </div>
  );
};

export default Login;
