import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useQuery } from "@tanstack/react-query";
import { postToWorkflow } from "@/lib/api";
import { USER_DETAILS_WORKFLOW_ID } from "@/config";
import {
  parseGlobalRoleFromUserDetails,
  parseMenuTokensFromUserDetails,
  parseUserNameFromUserDetails,
  parseUserRoleFromUserDetails,
} from "@/lib/menuAccess";
import { isAuthenticated } from "@/lib/auth";
import { AUTH_STATE_CHANGED_EVENT } from "@/lib/authService";

export type UserMenuAccessState = {
  /** `null` = unrestricted (fetch error). Non-null = restrict to these menu tokens. */
  menuTokens: Set<string> | null;
  role: string | null;
  globalRole: string | null;
  /** Onboarded display name from workflow `UserName`. */
  userName: string | null;
  isLoading: boolean;
  error: string | null;
};

const UserMenuAccessContext = createContext<UserMenuAccessState | null>(null);

export function UserMenuAccessProvider({ children }: { children: ReactNode }) {
  const [authed, setAuthed] = useState<boolean>(() => isAuthenticated());

  useEffect(() => {
    const sync = () => {
      setAuthed((prev) => {
        const next = isAuthenticated();
        return prev === next ? prev : next;
      });
    };
    sync();
    window.addEventListener(AUTH_STATE_CHANGED_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(AUTH_STATE_CHANGED_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const query = useQuery({
    queryKey: ["userMenuAccess", USER_DETAILS_WORKFLOW_ID],
    queryFn: async () => {
      const { data, error } = await postToWorkflow<unknown[]>(
        USER_DETAILS_WORKFLOW_ID,
        {},
      );
      if (error) throw new Error(error);
      return data;
    },
    enabled: authed,
    staleTime: 30 * 60 * 1000,
    retry: 1,
  });

  const value = useMemo((): UserMenuAccessState => {
    if (!authed) {
      return {
        menuTokens: null,
        role: null,
        globalRole: null,
        userName: null,
        isLoading: false,
        error: null,
      };
    }
    if (query.isPending) {
      return {
        menuTokens: null,
        role: null,
        globalRole: null,
        userName: null,
        isLoading: true,
        error: null,
      };
    }
    if (query.isError) {
      return {
        menuTokens: null,
        role: null,
        globalRole: null,
        userName: null,
        isLoading: false,
        error: query.error instanceof Error ? query.error.message : "Menu load failed",
      };
    }
    const tokens = parseMenuTokensFromUserDetails(query.data);
    const role = parseUserRoleFromUserDetails(query.data);
    const globalRole = parseGlobalRoleFromUserDetails(query.data);
    const userName = parseUserNameFromUserDetails(query.data);
    return { menuTokens: tokens, role, globalRole, userName, isLoading: false, error: null };
  }, [authed, query.isPending, query.isError, query.error, query.data]);

  return (
    <UserMenuAccessContext.Provider value={value}>
      {children}
    </UserMenuAccessContext.Provider>
  );
}

export function useUserMenuAccess(): UserMenuAccessState {
  const ctx = useContext(UserMenuAccessContext);
  if (!ctx) {
    throw new Error("useUserMenuAccess must be used within UserMenuAccessProvider");
  }
  return ctx;
}
