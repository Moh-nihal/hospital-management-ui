import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Eye, KeyRound, LogOut, Sparkles, User, UserPlus, UserX } from "lucide-react";
import { ChangePasswordDialog } from "@/components/auth/ChangePasswordDialog";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { getCurrentUser, logout } from "@/lib/auth";
import { useUserMenuAccess } from "@/contexts/UserMenuAccessContext";
import {
  clearImpersonatedEmail,
  getImpersonatedEmail,
  getImpersonatorRole,
  IMPERSONATION_ENABLED,
  setImpersonatedEmail,
  setImpersonatorRole,
} from "@/lib/impersonation";
import { impersonateUser, unimpersonateUser } from "@/lib/impersonationApi";

function initials(first: string, last: string, email: string): string {
  const a = first.trim().charAt(0);
  const b = last.trim().charAt(0);
  if (a && b) return (a + b).toUpperCase();
  if (a) return a.toUpperCase();
  const e = email.trim().charAt(0);
  return e ? e.toUpperCase() : "?";
}

function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

function prettifyEmailName(email: string): string {
  const local = email.split("@")[0] ?? "";
  const tokens = local
    .split(/[._-]+/)
    .map((token) => token.trim())
    .filter(Boolean);
  if (tokens.length === 0) return email;
  return tokens.map((token) => token.charAt(0).toUpperCase() + token.slice(1)).join(" ");
}

export function UserProfileMenu({ variant = 'icon' }: { variant?: 'icon' | 'full' }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { globalRole, role, userName } = useUserMenuAccess();
  const user = getCurrentUser();
  const [changePasswordDialogOpen, setChangePasswordDialogOpen] = useState(false);
  const [impersonationDialogOpen, setImpersonationDialogOpen] = useState(false);
  const [impersonationEmailInput, setImpersonationEmailInput] = useState("");
  const [impersonationSubmitting, setImpersonationSubmitting] = useState(false);
  const [impersonatedEmail, setImpersonatedEmailState] = useState<string | null>(() => getImpersonatedEmail());
  const [impersonatorRole, setImpersonatorRoleState] = useState<string | null>(() => getImpersonatorRole());

  if (!user) {
    return null;
  }

  const sessionDisplay = [user.firstName, user.lastName].filter(Boolean).join(" ").trim() || user.email;
  const display = userName?.trim() || sessionDisplay;
  const nameForInitials = userName?.trim() || sessionDisplay;
  const nameParts = nameForInitials.split(/\s+/).filter(Boolean);
  const ini = initials(
    nameParts[0] ?? user.firstName,
    nameParts.slice(1).join(" ") || user.lastName,
    user.email,
  );
  const impersonatedName = impersonatedEmail ? prettifyEmailName(impersonatedEmail) : "";
  const impersonatedInitials = impersonatedEmail ? initials(impersonatedName, "", impersonatedEmail) : "";

  const handleLogout = async () => {
    await logout();
    navigate("/auth", { replace: true });
  };

  const canImpersonate =
    IMPERSONATION_ENABLED && (globalRole ?? "").trim().toLowerCase() === "tenant admin";
  const canUnimpersonate = IMPERSONATION_ENABLED && Boolean(impersonatedEmail);
  const loggedInRole = canUnimpersonate ? impersonatorRole : role;

  const handleUnimpersonate = async () => {
    const { ok, error } = await unimpersonateUser();
    if (!ok) {
      toast.error(error ?? "Could not end impersonation.");
      await logout();
      navigate("/auth", { replace: true });
      return;
    }
    clearImpersonatedEmail();
    setImpersonatedEmailState(null);
    setImpersonatorRoleState(null);
    toast.success("Impersonation ended.");
    await queryClient.invalidateQueries();
    window.location.reload();
  };

  const handleImpersonateSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const email = impersonationEmailInput.trim();
    if (!email) {
      toast.error("Enter the user's email address.");
      return;
    }
    if (!isValidEmail(email)) {
      toast.error("Enter a valid email address.");
      return;
    }

    setImpersonationSubmitting(true);
    try {
      const { ok, error } = await impersonateUser(email);
      if (!ok) {
        toast.error(error ?? "Impersonation failed.");
        return;
      }
      if (role?.trim()) {
        setImpersonatorRole(role);
        setImpersonatorRoleState(role);
      }
      setImpersonatedEmail(email);
      setImpersonatedEmailState(email);
      setImpersonationDialogOpen(false);
      setImpersonationEmailInput("");
      toast.success(`Now impersonating ${email}`);
      await queryClient.invalidateQueries();
      window.location.reload();
    } finally {
      setImpersonationSubmitting(false);
    }
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          {variant === 'full' ? (
            <button className="group flex h-[38px] shrink-0 items-center gap-[9px] rounded-lg border border-transparent px-2 pl-1 transition-colors hover:border-white/10 hover:bg-[#1b2a54]">
              <div className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#3b6df0] to-[#7b5cf0] text-[12.5px] font-bold text-white">
                {ini}
              </div>
              <div className="flex flex-col text-left leading-[1.25]">
                <div className="text-[12.5px] font-semibold text-[#f4f6f9]">{display}</div>
              </div>
              <svg className="h-[13px] w-[13px] text-[#aab4d1]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="6 9 12 15 18 9"/></svg>
            </button>
          ) : (
            <Button variant="ghost" size="icon" className="h-9 w-9 rounded-full shrink-0" aria-label="Account menu">
              <Avatar className="h-8 w-8">
                <AvatarFallback className="text-xs font-medium bg-primary/15 text-primary">{ini}</AvatarFallback>
              </Avatar>
            </Button>
          )}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-[304px] rounded-xl border bg-popover p-0 shadow-xl overflow-hidden">
          {!canUnimpersonate ? (
            <>
              <DropdownMenuLabel className="font-normal px-2.5 pt-2.5 pb-2">
                <div className="flex items-center gap-2.5">
                  <Avatar className="h-10 w-10 border shadow-sm">
                    <AvatarFallback className="text-base font-semibold bg-primary/10 text-primary">{ini}</AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex flex-col gap-1">
                    <p className="text-base leading-none font-semibold text-foreground truncate">{display}</p>
                    <p className="text-xs leading-none text-muted-foreground truncate">{user.email}</p>
                    {loggedInRole ? <p className="text-xs leading-none text-primary truncate">{loggedInRole}</p> : null}
                  </div>
                </div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <div className="px-2 py-2 space-y-1">
                {canImpersonate ? (
                  <DropdownMenuItem onClick={() => setImpersonationDialogOpen(true)} className="h-10 rounded-md gap-2 px-2.5 text-sm">
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                      <UserPlus className="h-4 w-4" />
                    </span>
                    Impersonate User
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuItem
                  onClick={() => navigate("/profile")}
                  className="h-10 rounded-md gap-2 px-2.5 text-sm"
                >
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                    <User className="h-4 w-4" />
                  </span>
                  Profile
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => setChangePasswordDialogOpen(true)}
                  className="h-10 rounded-md gap-2 px-2.5 text-sm"
                >
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                    <KeyRound className="h-4 w-4" />
                  </span>
                  Change Password
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={handleLogout}
                  className="h-10 rounded-md gap-2 px-2.5 text-sm text-destructive focus:text-destructive"
                >
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-destructive/10 text-destructive">
                    <LogOut className="h-4 w-4" />
                  </span>
                  Log out
                </DropdownMenuItem>
              </div>
            </>
          ) : (
            <>
              <div className="bg-primary px-2.5 py-2 text-primary-foreground">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-primary-foreground/15">
                      <Eye className="h-3.5 w-3.5" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs leading-none opacity-90">Viewing as</p>
                      <p className="text-base font-semibold leading-tight truncate">{impersonatedName || impersonatedEmail}</p>
                    </div>
                  </div>
                  <Sparkles className="h-3.5 w-3.5 opacity-90" />
                </div>
              </div>

              <div className="px-2.5 py-2.5 bg-card">
                <div className="flex items-center gap-2.5">
                  <Avatar className="h-10 w-10 border shadow-sm">
                    <AvatarFallback className="text-base font-semibold bg-primary text-primary-foreground">
                      {impersonatedInitials || "I"}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0">
                    <p className="text-base leading-none font-semibold truncate">{impersonatedName || impersonatedEmail}</p>
                    <p className="text-xs leading-none text-muted-foreground truncate mt-1">{impersonatedEmail}</p>
                    {role ? <p className="text-xs leading-none text-primary truncate mt-1">{role}</p> : null}
                  </div>
                </div>

                <div className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-primary/15 px-2 py-1 text-[11px] text-primary">
                  <span className="h-2 w-2 rounded-full bg-primary" />
                  Impersonation Active
                </div>

                <div className="mt-2.5 rounded-xl border border-primary/30 border-dashed bg-muted/40 p-2">
                  <p className="text-xs text-muted-foreground mb-2">Logged in as</p>
                  <div className="flex items-center gap-2.5">
                    <Avatar className="h-8 w-8 border">
                      <AvatarFallback className="text-xs font-medium bg-primary/10 text-primary">{ini}</AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <p className="text-xs leading-none font-medium truncate">{display}</p>
                      <p className="text-[11px] leading-none text-muted-foreground truncate mt-1">{user.email}</p>
                      {loggedInRole ? <p className="text-[11px] leading-none text-primary truncate mt-1">{loggedInRole}</p> : null}
                    </div>
                  </div>
                </div>
              </div>

              <DropdownMenuSeparator />
              <div className="px-2 py-2 space-y-1">
                <DropdownMenuItem
                  onClick={() => navigate("/profile")}
                  className="h-10 rounded-md gap-2 px-2.5 text-sm"
                >
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                    <User className="h-4 w-4" />
                  </span>
                  Profile
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => setChangePasswordDialogOpen(true)}
                  className="h-10 rounded-md gap-2 px-2.5 text-sm"
                >
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                    <KeyRound className="h-4 w-4" />
                  </span>
                  Change Password
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => void handleUnimpersonate()} className="h-12 rounded-md gap-2 px-2.5 text-sm">
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-primary/15 text-primary">
                    <UserX className="h-4 w-4" />
                  </span>
                  <span className="flex flex-col leading-tight">
                    <span>Stop Impersonating</span>
                    <span className="text-[11px] text-muted-foreground mt-1">Return to your account</span>
                  </span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={handleLogout}
                  className="h-10 rounded-md gap-2 px-2.5 text-sm text-destructive focus:text-destructive"
                >
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-destructive/10 text-destructive">
                    <LogOut className="h-4 w-4" />
                  </span>
                  Log out
                </DropdownMenuItem>
              </div>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <ChangePasswordDialog open={changePasswordDialogOpen} onOpenChange={setChangePasswordDialogOpen} />

      {IMPERSONATION_ENABLED ? (
        <Dialog open={impersonationDialogOpen} onOpenChange={setImpersonationDialogOpen}>
          <DialogContent className="sm:max-w-2xl">
            <DialogHeader>
              <DialogTitle>HMS Portal</DialogTitle>
              <DialogDescription>Enter the user's email address and submit</DialogDescription>
            </DialogHeader>
            <form onSubmit={handleImpersonateSubmit} className="space-y-4">
              <Input
                value={impersonationEmailInput}
                onChange={(event) => setImpersonationEmailInput(event.target.value)}
                placeholder="Enter the user's email address and submit"
                autoFocus
                disabled={impersonationSubmitting}
              />
              <DialogFooter>
                <Button type="submit" disabled={impersonationSubmitting}>
                  {impersonationSubmitting ? "Submitting..." : "Submit"}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  );
}
