import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { LoadingScreen } from '../components/common/LoadingScreen';
import { useAuth } from '../hooks/useAuth';
import { hasAnyRole } from '../utils/rolePermissions';

export function RoleProtectedRoute({ allowedRoles }) {
  const { isAuthenticated, role, profile, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return <LoadingScreen />;
  }

  if (!isAuthenticated || !profile?.is_active) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  if (!hasAnyRole(role, allowedRoles)) {
    return <Navigate to="/unauthorized" replace state={{ attemptedPath: location.pathname }} />;
  }

  return <Outlet />;
}

