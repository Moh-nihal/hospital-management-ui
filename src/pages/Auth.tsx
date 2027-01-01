import { useState } from "react";
import { Navigate } from "react-router-dom";
import { isAuthenticated } from "@/lib/auth";
import { ForgotPasswordForm } from "@/components/auth/ForgotPasswordForm";
import { LoginForm } from "@/components/auth/LoginForm";

const heroImageSrc = `${import.meta.env.BASE_URL}images/auth-side.svg`;
const logoSrc = `${import.meta.env.BASE_URL}images/hms-logo.svg`;

export default function Auth() {
  const [view, setView] = useState<"login" | "forgot">("login");

  if (isAuthenticated()) {
    return <Navigate to="/" replace />;
  }

  return (
    <div className="flex min-h-screen flex-col bg-white lg:flex-row">
      {/* Left: hero */}
      <div className="relative hidden min-h-[240px] flex-1 lg:block">
        <img
          src={heroImageSrc}
          alt=""
          className="absolute inset-0 h-full w-full object-cover object-[50%_15%]"
        />
        <div className="absolute inset-0 bg-black/45" aria-hidden />
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center px-10 text-center">
          <h2 className="text-4xl font-bold leading-tight tracking-tight text-white xl:text-5xl">
            Your Health,
          </h2>
          <p className="mt-1 text-4xl font-bold leading-tight tracking-tight text-[#f97316] xl:text-5xl">
            Upgraded
          </p>
        </div>
      </div>

      {/* Right: sign-in form */}
      <div className="flex flex-1 flex-col justify-center px-6 py-12 sm:px-12 lg:w-1/2 lg:max-w-none lg:px-16 xl:px-24">
        <div className="mx-auto w-full max-w-[400px] space-y-8">
          <div className="flex flex-col items-center space-y-6">
            <img src={logoSrc} alt="HMS Portal" className="h-11 w-auto object-contain sm:h-12" />
            {view === "login" ? (
              <h1 className="text-xl font-medium text-slate-800 sm:text-2xl">Sign in</h1>
            ) : (
              <h1 className="text-xl font-medium text-slate-800 sm:text-2xl">Forgot password</h1>
            )}
          </div>

          {view === "login" ? (
            <LoginForm onForgotPassword={() => setView("forgot")} />
          ) : (
            <ForgotPasswordForm onBackToLogin={() => setView("login")} />
          )}
        </div>
      </div>
    </div>
  );
}
