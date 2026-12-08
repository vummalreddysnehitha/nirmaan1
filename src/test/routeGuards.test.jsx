import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AuthContext } from '../contexts/AuthContext';
import { ProtectedRoute } from '../routes/ProtectedRoute';
import { RoleProtectedRoute } from '../routes/RoleProtectedRoute';
import { DashboardRedirect } from '../routes/DashboardRedirect';
import { ROLES } from '../utils/rolePermissions';

afterEach(() => {
  cleanup();
});

function renderWithAuth(authValue, initialPath) {
  return render(
    <AuthContext.Provider value={authValue}>
      <MemoryRouter initialEntries={[initialPath]}>
        <Routes>
          <Route path="/login" element={<div>Login Page</div>} />
          <Route element={<ProtectedRoute />}>
            <Route path="/unauthorized" element={<div>Unauthorized Page</div>} />
          </Route>
          <Route
            element={
              <RoleProtectedRoute
                allowedRoles={[ROLES.SUPER_ADMIN, ROLES.PROGRAM_MANAGER, ROLES.COORDINATOR]}
              />
            }
          >
            <Route path="/admin" element={<div>Admin Dashboard</div>} />
          </Route>
          <Route element={<RoleProtectedRoute allowedRoles={[ROLES.BENEFICIARY]} />}>
            <Route path="/student" element={<div>Student Dashboard</div>} />
          </Route>
          <Route
            element={<RoleProtectedRoute allowedRoles={[ROLES.DATA_ANALYST, ROLES.EXECUTIVE]} />}
          >
            <Route path="/analytics" element={<div>Analytics Dashboard</div>} />
          </Route>
          <Route path="/" element={<DashboardRedirect />} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>
  );
}

describe('Route Guards & Role Redirection', () => {
  it('shows loading state while auth initializes without flickering dashboards', () => {
    renderWithAuth({ loading: true, isAuthenticated: false, role: null, profile: null }, '/admin');
    expect(screen.getByText(/Verifying your Nirmaan One session/i)).toBeInTheDocument();
    expect(screen.queryByText('Admin Dashboard')).not.toBeInTheDocument();
  });

  it('redirects unauthenticated users to /login', () => {
    renderWithAuth(
      { loading: false, isAuthenticated: false, role: null, profile: null },
      '/admin'
    );
    expect(screen.getByText('Login Page')).toBeInTheDocument();
  });

  it('blocks inactive accounts even if session exists', () => {
    renderWithAuth(
      {
        loading: false,
        isAuthenticated: false,
        role: ROLES.SUPER_ADMIN,
        profile: { id: '1', role: ROLES.SUPER_ADMIN, is_active: false },
      },
      '/admin'
    );
    expect(screen.getByText('Login Page')).toBeInTheDocument();
  });

  it.each([
    [ROLES.SUPER_ADMIN, 'Admin Dashboard'],
    [ROLES.PROGRAM_MANAGER, 'Admin Dashboard'],
    [ROLES.COORDINATOR, 'Admin Dashboard'],
    [ROLES.BENEFICIARY, 'Student Dashboard'],
    [ROLES.DATA_ANALYST, 'Analytics Dashboard'],
    [ROLES.EXECUTIVE, 'Analytics Dashboard'],
  ])('redirects role %s to %s', (role, expectedText) => {
    renderWithAuth(
      {
        loading: false,
        isAuthenticated: true,
        role,
        profile: { id: '1', role, is_active: true },
      },
      '/'
    );
    expect(screen.getByText(expectedText)).toBeInTheDocument();
  });

  it('redirects unauthorized role access to /unauthorized', () => {
    renderWithAuth(
      {
        loading: false,
        isAuthenticated: true,
        role: ROLES.BENEFICIARY,
        profile: { id: '1', role: ROLES.BENEFICIARY, is_active: true },
      },
      '/admin'
    );
    expect(screen.getByText('Unauthorized Page')).toBeInTheDocument();
  });
});
