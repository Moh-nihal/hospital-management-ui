import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Eye, EyeOff, Mail } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { login } from "@/lib/authService";
import { createSession } from "@/lib/auth";
import { hydrateAuthFromPlatform } from "@/lib/socialAuth";
import { SocialLoginSection } from "@/components/auth/SocialLoginSection";
import { USER_DETAILS_WORKFLOW_ID } from "@/config";
import { STORAGE_KEYS } from "@/lib/storageKeys";
import { cn } from "@/lib/utils";

function validateEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

const inputClass =
  "h-12 rounded-lg border-0 bg-[#eef2f7] pr-11 text-slate-900 shadow-none placeholder:text-slate-500 focus-visible:bg-[#e8edf5] focus-visible:ring-2 focus-visible:ring-[#1d4ed8]/25";

type LoginFormProps = {
  onForgotPassword?: () => void;
};

export function LoginForm({ onForgotPassword }: LoginFormProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const completeSignIn = async (user: { id: string; email: string; firstName: string; lastName: string }) => {
    const fullName = [user.firstName, user.lastName].filter(Boolean).join(" ").trim() || user.email;
    createSession({
      username: user.email,
      email: user.email,
      fullName,
      id: user.id,
    });
    try {
      localStorage.setItem(STORAGE_KEYS.USER_ID, user.id || "");
      localStorage.setItem(STORAGE_KEYS.USER_EMAIL, user.email || "");
    } catch {
      /* ignore */
    }
    await queryClient.invalidateQueries({ queryKey: ["userMenuAccess", USER_DETAILS_WORKFLOW_ID] });
    toast.success("Signed in");
    const from = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname;
    const target =
      from && from !== "/auth" && !from.startsWith("/auth") ? `${from}${location.search ?? ""}` : "/";
    navigate(target, { replace: true });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const em = email.trim();
    if (!em && !password) {
      toast.error("Please enter email and password.");
      return;
    }
    if (!em) {
      toast.error("Please enter your email.");
      return;
    }
    if (!password) {
      toast.error("Please enter your password.");
      return;
    }
    if (!validateEmail(em)) {
      toast.error("Enter a valid email address.");
      return;
    }

    setSubmitting(true);
    try {
      const user = await login(em, password);
      if (typeof window !== "undefined" && "PasswordCredential" in window) {
        try {
          const cred = new (window as any).PasswordCredential({
            id: em,
            password: password,
          });
          await navigator.credentials.store(cred);
        } catch (credErr) {
          console.warn("Credential storage error:", credErr);
        }
      }
      const hydrated = await hydrateAuthFromPlatform();
      await completeSignIn(hydrated ?? user);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Sign in failed";
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="relative">
          <Input
            id="auth-email"
            name="username"
            type="email"
            autoComplete="username"
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            readOnly={submitting}
            className={cn(inputClass, "pl-4")}
          />
          <Mail
            className="pointer-events-none absolute right-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400"
            aria-hidden
          />
        </div>

        <div className="space-y-2">
          <div className="relative">
            <Input
              id="auth-password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              readOnly={submitting}
              className={cn(inputClass, "pl-4 pr-11")}
            />
            <button
              type="button"
              tabIndex={-1}
              onClick={() => setShowPassword((v) => !v)}
              disabled={submitting}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-slate-400 outline-none transition-colors hover:text-slate-600 focus-visible:ring-2 focus-visible:ring-[#1d4ed8]/30 disabled:opacity-50"
              aria-label={showPassword ? "Hide password" : "Show password"}
            >
              {showPassword ? <EyeOff className="h-5 w-5" aria-hidden /> : <Eye className="h-5 w-5" aria-hidden />}
            </button>
          </div>
          {onForgotPassword ? (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onForgotPassword}
                disabled={submitting}
                className="text-sm font-medium text-[#2563eb] hover:text-[#1d4ed8] hover:underline disabled:opacity-50"
              >
                Forgot Password?
              </button>
            </div>
          ) : null}
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="inline-flex h-12 w-full items-center justify-center rounded-lg bg-[#1e3a8a] text-base font-semibold text-white shadow-sm transition-colors hover:bg-[#1e40af] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1e3a8a]/40 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-60"
        >
          {submitting ? "Signing in…" : "Sign In"}
        </button>
      </form>
      <SocialLoginSection disabled={submitting} onGoogleSuccess={(user) => completeSignIn(user)} />
    </>
  );
}
