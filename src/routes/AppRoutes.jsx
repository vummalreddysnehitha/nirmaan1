import { Route, Routes } from 'react-router-dom';
import { LoginPage } from '../pages/auth/LoginPage';
import { RegisterPage } from '../pages/auth/RegisterPage';
import { ActivateBeneficiaryPage } from '../pages/auth/ActivateBeneficiaryPage';
import { ForgotPasswordPage } from '../pages/auth/ForgotPasswordPage';
import { ResetPasswordPage } from '../pages/auth/ResetPasswordPage';
import { AdminDashboard } from '../pages/admin/AdminDashboard';
import { StudentDashboard } from '../pages/student/StudentDashboard';
import { AnalyticsDashboard } from '../pages/analytics/AnalyticsDashboard';
import { UnauthorizedPage } from '../pages/Unauthorized';
import { ProtectedRoute } from './ProtectedRoute';
import { RoleProtectedRoute } from './RoleProtectedRoute';
import { DashboardRedirect } from './DashboardRedirect';
import { ROLES } from '../utils/rolePermissions';

export function AppRoutes() {
  return (
    <Routes>
      {/* Public Authentication Routes */}
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/activate" element={<ActivateBeneficiaryPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />

      {/* Protected Utility Routes */}
      <Route element={<ProtectedRoute />}>
        <Route path="/unauthorized" element={<UnauthorizedPage />} />
      </Route>

      {/* Dashboard 1: Admin Dashboard */}
      <Route
        element={
          <RoleProtectedRoute
            allowedRoles={[ROLES.SUPER_ADMIN, ROLES.PROGRAM_MANAGER, ROLES.COORDINATOR]}
          />
        }
      >
        <Route path="/admin/*" element={<AdminDashboard />} />
      </Route>

      {/* Dashboard 2: Student / Beneficiary Dashboard */}
      <Route element={<RoleProtectedRoute allowedRoles={[ROLES.BENEFICIARY]} />}>
        <Route path="/student/*" element={<StudentDashboard />} />
      </Route>

      {/* Dashboard 3: Analytics Dashboard */}
      <Route
        element={
          <RoleProtectedRoute allowedRoles={[ROLES.DATA_ANALYST, ROLES.EXECUTIVE]} />
        }
      >
        <Route path="/analytics/*" element={<AnalyticsDashboard />} />
      </Route>

      {/* Root & Fallback Role-Aware Redirect */}
      <Route path="/" element={<DashboardRedirect />} />
      <Route path="*" element={<DashboardRedirect />} />
    </Routes>
  );
}

