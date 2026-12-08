import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { LoadingScreen } from '../components/common/LoadingScreen';
import { useAuth } from '../hooks/useAuth';

export function ProtectedRoute() {
  const { isAuthenticated, loading, profile } = useAuth();
  const location = useLocation();

  if (loading) {
    return <LoadingScreen />;
  }

  if (!isAuthenticated || !profile?.is_active) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  return <Outlet />;
}

