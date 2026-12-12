import { useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { authAPI } from '@/lib/api';
import { Skeleton } from '@/components/ui/skeleton';

interface ProtectedRouteProps {
  children: React.ReactNode;
  allowedRoles?: string[];
  redirectTo?: string;
}

export function ProtectedRoute({ 
  children, 
  allowedRoles = ['admin', 'staff', 'chef'],
  redirectTo 
}: ProtectedRouteProps) {
  const location = useLocation();
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null);
  const [userRole, setUserRole] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const checkAuth = async () => {
      const token = localStorage.getItem('authToken');
      
      if (!token) {
        setIsAuthenticated(false);
        setLoading(false);
        return;
      }

      try {
        const profile = await authAPI.getProfile();
        setUserRole(profile.role);
        
        if (allowedRoles.includes(profile.role)) {
          setIsAuthenticated(true);
        } else {
          setIsAuthenticated(false);
        }
      } catch (error) {
        setIsAuthenticated(false);
        localStorage.removeItem('authToken');
      } finally {
        setLoading(false);
      }
    };

    checkAuth();
  }, [allowedRoles]);

  if (loading) {
    return (
      // Same frame as the signed-in screens, so nothing jumps when the check finishes.
      <div className="min-h-screen bg-background" aria-busy="true" aria-label="Checking your sign-in">
        <div className="fixed inset-y-0 left-0 hidden w-60 border-r border-border bg-card/60 px-6 pt-6 lg:block">
          <Skeleton className="h-6 w-28" />
          <Skeleton className="mt-4 h-4 w-36" />
          <div className="mt-10 space-y-3">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-4 w-32" />
            ))}
          </div>
        </div>
        <div className="lg:pl-60">
          <div className="h-14 border-b border-border" />
          <div className="mx-auto max-w-[1400px] px-6 py-8">
            <Skeleton className="h-7 w-48" />
            <Skeleton className="mt-3 h-4 w-80 max-w-full" />
            <div className="mt-8 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-40" />
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    const defaultRedirect = redirectTo || (allowedRoles.includes('chef') && !allowedRoles.includes('admin') ? '/chef/login' : '/admin/login');
    return <Navigate to={defaultRedirect} state={{ from: location }} replace />;
  }

  return <>{children}</>;
}
