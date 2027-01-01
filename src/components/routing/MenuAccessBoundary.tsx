import { Loader2 } from "lucide-react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useUserMenuAccess } from "@/contexts/UserMenuAccessContext";
import {
  canAccessPathname,
  getFirstAllowedPath,
} from "@/lib/menuAccess";
import { useEffect, useRef } from "react";
import { useSocket } from "@/contexts/SocketContext";
import { getCurrentUser } from "@/lib/authService";
import { STORAGE_KEYS } from "@/lib/storageKeys";
import { fetchExistingOrganizations } from "@/lib/organizationOnboardingWorkflow";
import { useToast } from "@/hooks/use-toast";
import { Progress } from "@/components/ui/progress";

function FullScreenLoading() {
  return (
    <div className="flex h-screen w-full flex-col items-center justify-center gap-3 bg-background text-muted-foreground">
      <Loader2 className="h-10 w-10 animate-spin text-coral" aria-hidden />
      <p className="text-sm font-medium text-foreground">Loading workspace…</p>
    </div>
  );
}

function NoMenuAccess() {
  return (
    <div className="flex h-screen w-full flex-col items-center justify-center gap-2 bg-background px-6 text-center">
      <p className="text-lg font-semibold text-foreground">No menu access</p>
      <p className="max-w-md text-sm text-muted-foreground">
        Your account has no HMS Portal screens assigned. Contact an administrator if this is a mistake.
      </p>
    </div>
  );
}

/**
 * Blocks rendering routed pages until user menu access is loaded, then enforces route allow-list.
 */
export function MenuAccessBoundary() {
  const { menuTokens, role, isLoading } = useUserMenuAccess();
  const location = useLocation();
  const { toast } = useToast();
  const { addListener, removeListener } = useSocket();
  const onboardingToastRef = useRef<{ id: string; update: (props: any) => void; dismiss: () => void } | null>(null);

  useEffect(() => {
    const handleOnboardingProgress = (data: any) => {
      console.log('[Global/MenuAccessBoundary] Received OnboardingProgress event:', data);
      
      // Validate that the event matches the current logged-in user
      const currentUserId = localStorage.getItem(STORAGE_KEYS.USER_ID) || getCurrentUser()?.id;
      if (data?.USER_ID && currentUserId && String(data.USER_ID) !== String(currentUserId)) {
        console.log('[Global/MenuAccessBoundary] OnboardingProgress event is for a different user:', data.USER_ID);
        return;
      }

      const statusVal = data?.status != null ? Number(data.status) : null;
      if (statusVal === null || isNaN(statusVal)) return;

      if (statusVal === 0) {
        // Fetch getExistingOrg in background
        void fetchExistingOrganizations('');

        // Dismiss any existing onboarding toast
        if (onboardingToastRef.current) {
          onboardingToastRef.current.dismiss();
        }

        // Show a progress bar on the toast area with a smooth animation
        const toastInstance = toast({
          title: 'Onboarding Organisation',
          description: (
            <div className="mt-2 w-full space-y-2">
              <Progress value={0} className="h-2 w-full bg-slate-100" />
              <div className="flex justify-between text-xs text-muted-foreground font-semibold">
                <span>Starting registration...</span>
                <span>0%</span>
              </div>
            </div>
          ),
          duration: 300000, // Keep open for up to 5 minutes during progress
        });
        onboardingToastRef.current = toastInstance;
      } else if (statusVal > 0 && statusVal < 100) {
        // If toast wasn't initialized yet (e.g. status 0 was missed), initialize it now
        if (!onboardingToastRef.current) {
          const toastInstance = toast({
            title: 'Onboarding Organisation',
            description: (
              <div className="mt-2 w-full space-y-2">
                <Progress value={statusVal} className="h-2 w-full bg-slate-100" />
                <div className="flex justify-between text-xs text-muted-foreground font-semibold">
                  <span>Processing...</span>
                  <span>{statusVal}%</span>
                </div>
              </div>
            ),
            duration: 300000,
          });
          onboardingToastRef.current = toastInstance;
        } else {
          // Move the status bar
          let statusText = 'Processing...';
          if (statusVal === 25) statusText = 'Setting up database...';
          if (statusVal === 50) statusText = 'Configuring keys and services...';
          if (statusVal === 75) statusText = 'Finalizing onboarding...';

          onboardingToastRef.current.update({
            title: 'Onboarding Organisation',
            description: (
              <div className="mt-2 w-full space-y-2">
                <Progress value={statusVal} className="h-2 w-full bg-slate-100" />
                <div className="flex justify-between text-xs text-muted-foreground font-semibold">
                  <span>{statusText}</span>
                  <span>{statusVal}%</span>
                </div>
              </div>
            ),
          });
        }
      } else if (statusVal === 100) {
        // Fetch getExistingOrg in background
        void fetchExistingOrganizations('');

        if (onboardingToastRef.current) {
          onboardingToastRef.current.update({
            title: 'Success',
            description: 'Organisation registration has been completed successfully',
          });

          // Dismiss after a short delay
          const currentToast = onboardingToastRef.current;
          setTimeout(() => {
            currentToast.dismiss();
          }, 4000);
          onboardingToastRef.current = null;
        } else {
          toast({
            title: 'Success',
            description: 'Organisation registration has been completed successfully',
            duration: 4000,
          });
        }
      }
    };

    addListener('OnboardingProgress', handleOnboardingProgress);
    return () => {
      removeListener('OnboardingProgress', handleOnboardingProgress);
    };
  }, [addListener, removeListener, toast]);

  if (isLoading) {
    return <FullScreenLoading />;
  }

  if (menuTokens && menuTokens.size === 0) {
    return <NoMenuAccess />;
  }

  if (menuTokens && !canAccessPathname(location.pathname, menuTokens, role)) {
    const next = getFirstAllowedPath(menuTokens, role);
    if (!next) {
      return <NoMenuAccess />;
    }
    return <Navigate to={next} replace />;
  }

  return <Outlet />;
}
