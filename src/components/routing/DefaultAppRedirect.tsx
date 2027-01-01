import { Navigate } from "react-router-dom";
import { useUserMenuAccess } from "@/contexts/UserMenuAccessContext";
import { getFirstAllowedPath } from "@/lib/menuAccess";

/** Hash route `/` → first screen the user is allowed to open. */
export function DefaultAppRedirect() {
  const { menuTokens, role } = useUserMenuAccess();

  if (!menuTokens) {
    return <Navigate to="/inbox" replace />;
  }

  const next = getFirstAllowedPath(menuTokens, role);
  if (!next) {
    return <Navigate to="/inbox" replace />;
  }
  return <Navigate to={next} replace />;
}
