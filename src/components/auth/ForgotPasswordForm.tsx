import { useState } from "react";
import { Mail } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { requestPasswordReset } from "@/lib/authService";
import { cn } from "@/lib/utils";

function validateEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

const inputClass =
  "h-12 rounded-lg border-0 bg-[#eef2f7] pr-11 text-slate-900 shadow-none placeholder:text-slate-500 focus-visible:bg-[#e8edf5] focus-visible:ring-2 focus-visible:ring-[#1d4ed8]/25";

type ForgotPasswordFormProps = {
  onBackToLogin: () => void;
};

export function ForgotPasswordForm({ onBackToLogin }: ForgotPasswordFormProps) {
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const em = email.trim();
    if (!em) {
      toast.error("Enter your email address.");
      return;
    }
    if (!validateEmail(em)) {
      toast.error("Enter a valid email address.");
      return;
    }

    setSubmitting(true);
    try {
      await requestPasswordReset(em);
      toast.success("Successfully send Reset password link as email");
      onBackToLogin();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not send reset link.";
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="relative">
          <Input
            id="forgot-email"
            type="email"
            autoComplete="email"
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={submitting}
            className={cn(inputClass, "pl-4")}
          />
          <Mail
            className="pointer-events-none absolute right-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400"
            aria-hidden
          />
        </div>
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex h-12 w-full items-center justify-center rounded-lg bg-[#1e3a8a] text-base font-semibold text-white shadow-sm transition-colors hover:bg-[#1e40af] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1e3a8a]/40 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-60"
        >
          {submitting ? "Submitting…" : "Submit"}
        </button>
      </form>
      <div className="flex justify-center">
        <button
          type="button"
          onClick={onBackToLogin}
          disabled={submitting}
          className="text-sm font-medium text-[#2563eb] hover:text-[#1d4ed8] hover:underline disabled:opacity-50"
        >
          Back to Sign in
        </button>
      </div>
    </div>
  );
}
