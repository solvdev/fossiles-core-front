import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from 'contexts/AuthContext';
import AccessDenied from './AccessDenied';
import { resolveDefaultLandingRoute } from 'utils/defaultLandingRoute';
import { roleNamesIncludeAny } from 'utils/routePermissionAccess';

/**
 * Higher Order Component para proteger rutas basándose en permisos
 * 
 * @param {Object} props
 * @param {React.Component} props.children - Componente a renderizar si tiene permisos
 * @param {string|string[]} props.permission - Código(s) de permiso requerido(s)
 * @param {boolean} props.requireAll - Si es true, requiere todos los permisos; si es false, requiere al menos uno
 * @param {string} props.redirectTo - Ruta a la que redirigir si no está autenticado (default: '/auth/login')
 * @param {boolean} props.showAccessDenied - Si es true, muestra AccessDenied en lugar de redirigir
 */
const ProtectedRoute = ({
  children,
  permission,
  requireAll = false,
  redirectTo = '/auth/login',
  showAccessDenied = true,
  roleNameIncludes = null,
  payrollRuns = false,
}) => {
  const { hasPermission, hasAnyPermission, hasAllPermissions, loading, initialized, user, permissions, roles, refreshUserData, hasRole, payrollAccess } = useAuth();
  const location = useLocation();
  const payrollPath = '/admin/payroll';
  const isPayrollPath = location.pathname.toLowerCase().replace(/\/+$/, '') === payrollPath;
  const hasPayrollSections = Boolean(payrollAccess?.groups?.length);
  // El layout debe mostrar el menú a las cuentas asignadas aunque sus roles no tengan permisos.
  const isPayrollLayout = permission === undefined && !roleNameIncludes &&
    (hasPayrollSections || isPayrollPath);
  const waitsForRolePermissions = !payrollRuns && !isPayrollLayout;
  const [retryCount, setRetryCount] = React.useState(0);
  const [isRetrying, setIsRetrying] = React.useState(false);
  const maxRetries = 5; // Aumentar reintentos

  // Si hay usuario pero no hay permisos cargados y ya se inicializó, intentar recargar
  React.useEffect(() => {
    if (waitsForRolePermissions && user && initialized && !loading && permissions.length === 0 && retryCount < maxRetries && !isRetrying) {
      setIsRetrying(true);
      const timer = setTimeout(async () => {
        console.log(`Reintentando cargar permisos (intento ${retryCount + 1}/${maxRetries})...`);
        try {
          await refreshUserData();
        } catch (error) {
          console.error('Error al recargar permisos:', error);
        } finally {
          setRetryCount(prev => prev + 1);
          setIsRetrying(false);
        }
      }, 1000);
      return () => clearTimeout(timer);
    }
  }, [waitsForRolePermissions, user, initialized, loading, permissions.length, retryCount, maxRetries, isRetrying, refreshUserData]);

  // Si aún se están cargando los datos, mostrar loading
  if (loading || !initialized) {
    return (
      <div className="d-flex justify-content-center align-items-center" style={{ minHeight: '100vh' }}>
        <div className="text-center">
          <div className="spinner-border text-primary" role="status">
            <span className="sr-only">Cargando...</span>
          </div>
          <p className="mt-3 text-muted">Verificando permisos...</p>
        </div>
      </div>
    );
  }

  // El inicio tradicional cae en el dashboard cuando la cuenta solo tiene asignaciones de planilla.
  if (isPayrollLayout && hasPayrollSections && !isPayrollPath && permissions.length === 0 &&
    location.pathname === resolveDefaultLandingRoute(permissions)) {
    return <Navigate to={payrollPath} replace />;
  }

  // Si hay usuario pero los permisos aún están vacíos y estamos en proceso de reintentos, mostrar loading
  if (waitsForRolePermissions && user && permissions.length === 0 && (retryCount < maxRetries || isRetrying)) {
    return (
      <div className="d-flex justify-content-center align-items-center" style={{ minHeight: '100vh' }}>
        <div className="text-center">
          <div className="spinner-border text-primary" role="status">
            <span className="sr-only">Cargando...</span>
          </div>
          <p className="mt-3 text-muted">Cargando permisos...</p>
        </div>
      </div>
    );
  }

  const restrictsByRoleName = Array.isArray(roleNameIncludes) && roleNameIncludes.length > 0;

  if (payrollRuns) {
    return hasPayrollSections ? children : <AccessDenied message="Tu cuenta no tiene acceso a planillas." />;
  }

  // Si no hay permiso ni restricción de rol, permitir acceso
  if (!permission && !restrictsByRoleName) {
    return children;
  }

  // Verificar permisos
  let hasAccess = !permission;
  if (permission) {
    if (Array.isArray(permission)) {
      hasAccess = requireAll
        ? hasAllPermissions(permission)
        : hasAnyPermission(permission);
    } else {
      hasAccess = hasPermission(permission);
    }
  }
  if (hasAccess && restrictsByRoleName && !roleNamesIncludeAny(roles, roleNameIncludes)) {
    hasAccess = false;
  }

  // Si no tiene acceso, redirigir al inicio permitido o mostrar AccessDenied
  if (!hasAccess) {
    const landingRoute = resolveDefaultLandingRoute(permissions, {
      isEncargada: hasRole('ENCARGADA'),
    });
    if (location.pathname !== landingRoute) {
      return <Navigate to={landingRoute} replace />;
    }
    if (showAccessDenied) {
      const deniedLabel = Array.isArray(permission) ? permission.join(', ') : permission;
      return <AccessDenied requiredPermission={deniedLabel} landingRoute={landingRoute} />;
    }
    return <Navigate to={redirectTo} state={{ from: location }} replace />;
  }

  // Si tiene acceso, renderizar el componente
  return children;
};

export default ProtectedRoute;
