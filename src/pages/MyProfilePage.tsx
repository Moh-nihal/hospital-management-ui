import { useCallback, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Calendar,
  Edit,
  KeyRound,
  Linkedin,
  Mail,
  Smartphone,
  User,
} from "lucide-react";
import { toast } from "sonner";
import MainLayout from "@/components/layout/MainLayout";
import { ChangePasswordDialog } from "@/components/auth/ChangePasswordDialog";
import { Button } from "@/components/ui/button";
import { fetchMyProfile, revokeConnectedDevice, type MyProfileDevice } from "@/lib/myProfileService";
import { API_BASE } from "@/config";

function ProfileOutlineButton({
  children,
  onClick,
}: {
  children: ReactNode;
  onClick?: () => void;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      onClick={onClick}
      className="h-8 rounded-md border-primary px-4 text-sm font-normal text-primary hover:bg-primary/5"
    >
      {children}
    </Button>
  );
}

function ProfileRow({
  icon: Icon,
  label,
  children,
}: {
  icon: typeof User;
  label: string;
  children: ReactNode;
}) {
  return (
    <li className="flex items-start gap-3 border-b border-border/80 px-5 py-4 last:border-b-0">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
      <div className="min-w-0 flex-1">
        <span className="font-semibold text-foreground">{label}</span>
        <span className="text-foreground"> : </span>
        <span className="text-foreground">{children}</span>
      </div>
    </li>
  );
}

function DeviceRow({
  device,
  onRevoke,
  revoking,
}: {
  device: MyProfileDevice;
  onRevoke: (device: MyProfileDevice) => void;
  revoking: boolean;
}) {
  return (
    <tr className="group border-t border-border/80">
      <td className="w-10 px-4 py-3 text-muted-foreground">{device.index}</td>
      <td className="px-4 py-3">
        <div className="font-semibold text-foreground">{device.name}</div>
        {device.lastUsed ? (
          <div className="mt-1 text-sm text-muted-foreground">Last used on : {device.lastUsed}</div>
        ) : null}
      </td>
      <td className="w-32 px-4 py-3 text-right">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={revoking || !device.sid}
          onClick={() => onRevoke(device)}
          className="opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100"
        >
          Log Out
        </Button>
      </td>
    </tr>
  );
}

const MyProfilePage = () => {
  const queryClient = useQueryClient();
  const [changePasswordOpen, setChangePasswordOpen] = useState(false);
  const [revokingSid, setRevokingSid] = useState<string | null>(null);

  const { data: profile, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["my-profile"],
    queryFn: fetchMyProfile,
    staleTime: 30_000,
  });

  const handleEditProfile = () => {
    const root = API_BASE?.trim().replace(/\/+$/, "");
    if (root) {
      window.open(`${root}/user/myprofile.modify`, "_blank", "noopener,noreferrer");
      return;
    }
    toast.error("Profile edit is not available.");
  };

  const handleLinkedInConnect = () => {
    toast.message("LinkedIn connect opens from the legacy profile screen.");
  };

  const handleGoogleSync = () => {
    if (profile?.googleSyncUrl) {
      window.open(profile.googleSyncUrl, "GoogleApi", "width=450,height=650,noopener");
      return;
    }
    toast.error("Google sync is not available.");
  };

  const handleRevokeDevice = useCallback(
    async (device: MyProfileDevice) => {
      const label = device.name.trim() || "this device";
      if (!window.confirm(`Are you sure you want to log out from ${label}?`)) {
        return;
      }
      setRevokingSid(device.sid);
      try {
        await revokeConnectedDevice(device.sid);
        toast.success("Signed out from device.");
        await queryClient.invalidateQueries({ queryKey: ["my-profile"] });
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Could not sign out from device.");
      } finally {
        setRevokingSid(null);
      }
    },
    [queryClient],
  );

  return (
    <MainLayout activeNavItem="inbox" showTopSearch={false}>
      <div className="flex flex-1 flex-col bg-muted/30 p-6">
        <div className="mx-auto w-full max-w-3xl">
          <h1 className="mb-4 text-lg font-semibold text-foreground">My Profile</h1>

          {isLoading || isFetching ? (
            <div className="rounded-lg border border-border bg-card px-5 py-10 text-center text-sm text-muted-foreground">
              Loading profile…
            </div>
          ) : isError ? (
            <div className="rounded-lg border border-border bg-card px-5 py-10 text-center">
              <p className="text-sm text-destructive">
                {error instanceof Error ? error.message : "Could not load profile."}
              </p>
              <Button type="button" variant="outline" className="mt-4" onClick={() => void refetch()}>
                Retry
              </Button>
            </div>
          ) : profile ? (
            <div className="overflow-hidden rounded-lg border border-border bg-card shadow-sm">
              <div className="flex gap-2 border-b border-border/80 px-4 py-3">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="h-9 w-9 shrink-0"
                  title="Edit User Profile"
                  onClick={handleEditProfile}
                >
                  <Edit className="h-4 w-4" />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="h-9 w-9 shrink-0"
                  title="Change Password"
                  onClick={() => setChangePasswordOpen(true)}
                >
                  <KeyRound className="h-4 w-4" />
                </Button>
              </div>

              <ul className="list-none p-0">
                <ProfileRow icon={User} label="Name">
                  {profile.name || "—"}
                </ProfileRow>
                <ProfileRow icon={Mail} label="Email">
                  {profile.email || "—"}
                </ProfileRow>
                <ProfileRow icon={Calendar} label="Created On">
                  {profile.createdOn || "—"}
                </ProfileRow>
                <ProfileRow icon={Linkedin} label="Linkedin Profile">
                  <ProfileOutlineButton onClick={handleLinkedInConnect}>Connect</ProfileOutlineButton>
                </ProfileRow>
                <li className="flex items-start gap-3 border-b border-border/80 px-5 py-4 last:border-b-0">
                  <span
                    className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-sm border border-muted-foreground/40 text-[10px] font-bold text-muted-foreground"
                    aria-hidden
                  >
                    G
                  </span>
                  <div className="min-w-0 flex-1">
                    <span className="font-semibold text-foreground">Sync With Google</span>
                    <span className="text-foreground"> : </span>
                    <ProfileOutlineButton onClick={handleGoogleSync}>Sync now</ProfileOutlineButton>
                  </div>
                </li>
              </ul>

              <div className="border-t border-border/80 px-5 py-5">
                <h3 className="flex flex-wrap items-center gap-2 text-base font-normal text-foreground">
                  <Smartphone className="h-5 w-5 text-muted-foreground" aria-hidden />
                  <span>Connected Devices</span>
                  <span className="text-sm font-normal text-muted-foreground">
                    ( Where You&apos;re Logged In other than Web browsers )
                  </span>
                </h3>

                <div className="mt-3 overflow-hidden rounded-md border border-border">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border bg-muted/40">
                        <th colSpan={2} className="px-4 py-2.5 text-left font-medium text-foreground">
                          Devices {profile.deviceCount}
                        </th>
                        <th className="w-32 px-4 py-2.5" />
                      </tr>
                    </thead>
                    <tbody>
                      {profile.devices.length > 0 ? (
                        profile.devices.map((device) => (
                          <DeviceRow
                            key={`${device.sid}-${device.index}`}
                            device={device}
                            onRevoke={handleRevokeDevice}
                            revoking={revokingSid === device.sid}
                          />
                        ))
                      ) : (
                        <tr>
                          <td colSpan={3} className="px-4 py-6 text-center text-muted-foreground">
                            No external devices found in active session list
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </div>

      <ChangePasswordDialog open={changePasswordOpen} onOpenChange={setChangePasswordOpen} />
    </MainLayout>
  );
};

export default MyProfilePage;
