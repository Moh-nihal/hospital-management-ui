import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { QrCode, Plus } from 'lucide-react';
import { toast } from 'sonner';
import {
  absolutizeWorkflowHtml,
  fetchHeaderDetails,
  fetchQrCodeOverlay,
  formatHeaderDisplayName,
  getCachedHeaderDetails,
  type HeaderDetailsRow,
} from '@/lib/headerWorkflow';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import SearchBar from '@/components/header/SearchBar';
import { UserProfileMenu } from '@/components/header/UserProfileMenu';

export interface GradientHeaderProps {
  /** Small label above the name (e.g. "Inbox for", "Payments for") */
  title: string;
  /** Fallback name line if getHeaderDetails fails or is empty */
  subtitle?: string;
  onNewAppointmentClick?: () => void;
  /** Optional hook when user opens QR (after validation); QR fetch runs in this component */
  onQrCodeClick?: () => void;
  /** Shown on the right, before the New Appointment column (e.g. inbox filters). */
  headerToolbar?: ReactNode;
  /** Whether to show the QR code button in header (defaults to false) */
  showQrCode?: boolean;
}

const GradientHeader = ({
  title,
  subtitle = '',
  onNewAppointmentClick,
  onQrCodeClick,
  headerToolbar,
  showQrCode = false,
}: GradientHeaderProps) => {
  const cached = getCachedHeaderDetails();

  /** Do not show `subtitle` until getHeaderDetails finishes — avoids flashing stale placeholder text. */
  const [displayName, setDisplayName] = useState(() => {
    return cached ? (formatHeaderDisplayName(cached) || subtitle) : '';
  });
  const [headerReady, setHeaderReady] = useState(() => !!cached);
  const [headerRow, setHeaderRow] = useState<HeaderDetailsRow | null>(cached);

  const [qrOpen, setQrOpen] = useState(false);
  const [qrLoading, setQrLoading] = useState(false);
  const [qrHtml, setQrHtml] = useState<string | null>(null);
  const [qrError, setQrError] = useState<string | null>(null);
  const qrAbortRef = useRef<AbortController | null>(null);

  // Clear previous page header values before paint to avoid one-frame stale flashes on route switch.
  useLayoutEffect(() => {
    const cachedDetails = getCachedHeaderDetails();
    if (cachedDetails) {
      setHeaderReady(true);
      setHeaderRow(cachedDetails);
      setDisplayName(formatHeaderDisplayName(cachedDetails) || subtitle);
    } else {
      setHeaderReady(false);
      setDisplayName('');
      setHeaderRow(null);
    }
  }, [title, subtitle]);

  useEffect(() => {
    const ac = new AbortController();
    void (async () => {
      const row = await fetchHeaderDetails(ac.signal);
      if (ac.signal.aborted) return;
      setHeaderRow(row);
      const fromApi = row ? formatHeaderDisplayName(row) : '';
      setDisplayName(fromApi || subtitle);
      setHeaderReady(true);
    })();
    return () => ac.abort();
  }, [subtitle]);

  const trimmedTitle = title.trim();
  const organizationName = (headerRow?.Organization ?? '').trim();
  const pageName = useMemo(() => trimmedTitle.replace(/\s+for\s*$/i, '').trim() || trimmedTitle, [trimmedTitle]);
  const titleLine = organizationName || trimmedTitle;
  const headingLine = organizationName ? pageName : displayName;

  const handleQrDialogChange = (open: boolean) => {
    setQrOpen(open);
    if (!open) {
      qrAbortRef.current?.abort();
      qrAbortRef.current = null;
      setQrHtml(null);
      setQrError(null);
      setQrLoading(false);
    }
  };

  const handleShowQr = () => {
    onQrCodeClick?.();
    const gdid = headerRow?.Network_GDID;
    if (gdid == null || Number.isNaN(Number(gdid))) {
      toast.error('Profile not loaded yet. Try again in a moment.');
      return;
    }
    if (Number(gdid) === 0) {
      toast.error('Unable to show QR code for this profile.');
      return;
    }

    setQrOpen(true);
    setQrLoading(true);
    setQrError(null);
    setQrHtml(null);
    qrAbortRef.current?.abort();
    const ac = new AbortController();
    qrAbortRef.current = ac;

    void (async () => {
      try {
        const row = await fetchQrCodeOverlay(Number(gdid), ac.signal);
        if (ac.signal.aborted) return;
        if (!row?.content) {
          setQrError('Could not load QR code. Please try again.');
          toast.error('Could not load QR code');
          return;
        }
        setQrHtml(absolutizeWorkflowHtml(row.content));
      } catch {
        if (ac.signal.aborted) return;
        setQrError('Could not load QR code. Please try again.');
        toast.error('Could not load QR code');
      } finally {
        if (!ac.signal.aborted) {
          setQrLoading(false);
        }
      }
    })();
  };

  return (
    <>
      <div className="flex w-full min-w-0 items-center justify-between gap-4 border-b border-white/10 bg-[#0e1a3a] px-7 py-4 relative z-10">
        <div className="flex min-w-0 flex-col gap-[2px]">
          <div className="text-[12px] text-[#aab4d1]">
            {headerReady ? (
              titleLine || '\u00A0'
            ) : (
              <span className="inline-block h-4 w-32 animate-pulse rounded bg-white/10" aria-hidden />
            )}
          </div>
          <h1 className="truncate text-[21px] font-semibold tracking-[-0.01em] text-[#f4f6f9]">
            {headerReady ? (
              headingLine || '\u00A0'
            ) : (
              <span className="mt-1 inline-block h-6 w-48 animate-pulse rounded bg-white/10" aria-hidden />
            )}
          </h1>
        </div>

        <div className="flex shrink-0 items-center gap-2.5">
          {headerToolbar ? (
            <div className="flex items-center">
              {headerToolbar}
            </div>
          ) : null}

          <div className="w-[200px] shrink-0">
            <SearchBar />
          </div>

          {showQrCode && (
            <button
              type="button"
              onClick={() => void handleShowQr()}
              disabled={qrLoading && qrOpen}
              title="Show my QR code"
              className="group relative flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#1b2a54] text-[#aab4d1] transition-colors hover:border-[#3b6df0] hover:bg-[#233769] hover:text-[#f4f6f9] disabled:opacity-60"
            >
              <QrCode className="h-[17px] w-[17px]" aria-hidden />
            </button>
          )}

          <div className="mx-0.5 h-6 w-px shrink-0 bg-white/10" />

          <button
            type="button"
            onClick={() => onNewAppointmentClick?.()}
            disabled={!onNewAppointmentClick}
            className="flex h-[38px] shrink-0 items-center gap-[7px] whitespace-nowrap rounded-lg bg-[#3b6df0] px-4 text-[13.5px] font-semibold text-white transition-colors hover:bg-[#2f5bd6] disabled:pointer-events-none disabled:opacity-50"
          >
            <Plus className="h-[15px] w-[15px]" strokeWidth={2.5} aria-hidden />
            New Appointment
          </button>

          <UserProfileMenu variant="full" />
        </div>
      </div>

      <Dialog open={qrOpen} onOpenChange={handleQrDialogChange}>
        <DialogContent className="max-h-[90vh] max-w-[90vw] overflow-y-auto border bg-card p-0 shadow-xl sm:max-w-[360px] sm:rounded-xl">
          <DialogTitle className="sr-only">My QR code</DialogTitle>
          <div className="relative px-6 pb-6 pt-10 min-h-[120px]">
            {qrLoading && (
              <div className="flex flex-col items-center justify-center gap-3 py-16">
                <div className="h-10 w-10 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                <p className="text-sm text-muted-foreground">Loading QR code…</p>
              </div>
            )}
            {qrError && !qrLoading && (
              <p className="text-center text-sm text-destructive px-2 py-10">{qrError}</p>
            )}
            {qrHtml && !qrLoading && (
              <div
                className="hms-qr-html"
                // Trusted HTML from same-origin workflow (.QRCODE)
                dangerouslySetInnerHTML={{ __html: qrHtml }}
              />
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default GradientHeader;
