import { useEffect, useState } from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { isAuthenticated } from "@/lib/auth";
import { AUTH_STATE_CHANGED_EVENT } from "@/lib/authService";

/** Requires a valid session (JWT or platform sign-in + `hms_session`). */
export function ProtectedRoute() {
  const location = useLocation();
  const [authed, setAuthed] = useState(() => isAuthenticated());

  useEffect(() => {
    const sync = () => setAuthed(isAuthenticated());
    sync();
    window.addEventListener(AUTH_STATE_CHANGED_EVENT, sync);
    return () => window.removeEventListener(AUTH_STATE_CHANGED_EVENT, sync);
  }, []);

  if (!authed) {
    return <Navigate to="/auth" replace state={{ from: location }} />;
  }
  return <Outlet />;
}
