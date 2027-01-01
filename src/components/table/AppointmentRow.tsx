import { Phone, Mail, Trash2, Loader2, Info, MoreVertical, User } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { type Appointment, isIndentStatusTruthy } from '@/types/appointment';
import { formatPatientListName } from '@/lib/patientDisplay';
import { cn } from '@/lib/utils';
import HighlightText from '@/components/ui/HighlightText';
import { HoverCard, HoverCardTrigger, HoverCardContent } from '@/components/ui/hover-card';
import { useToast } from '@/hooks/use-toast';

type AppointmentRowVariant = 'scheduled' | 'visited';

const primaryActionButtonClass =
  'h-9 min-w-[118px] max-w-[118px] px-2 shrink-0 inline-flex items-center justify-center text-xs font-medium rounded-md border border-ip-border text-ip-text bg-ip-bg hover:bg-coral-light transition-colors';

/** Same width as primary column so rows stay column-aligned when indent is missing. */
const INDENT_COL_W = 'w-[108px]';

const indentButtonClass =
  'h-9 min-w-[108px] max-w-[108px] px-2 shrink-0 inline-flex items-center justify-center text-xs font-semibold rounded-md border-0 bg-coral-light/50 text-coral hover:bg-coral-light/80 transition-colors';

const getAppointmentTypeBadgeClass = (type?: string) => {
  const t = String(type ?? '').toLowerCase().replace(/[\s_-]+/g, '');
  switch (t) {
    case 'inpatient':
      return 'bg-blue-50 text-blue-700 ring-1 ring-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:ring-blue-800';
    case 'laborder':
      return 'bg-amber-50 text-amber-700 ring-1 ring-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:ring-amber-800';
    case 'virtualconsultation':
      return 'bg-purple-50 text-purple-700 ring-1 ring-purple-200 dark:bg-purple-950/40 dark:text-purple-300 dark:ring-purple-800';
    case 'counter':
      return 'bg-cyan-50 text-cyan-700 ring-1 ring-cyan-200 dark:bg-cyan-950/40 dark:text-cyan-300 dark:ring-cyan-800';
    case 'outpatient':
    default:
      return 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:ring-emerald-800';
  }
};

interface AppointmentRowProps {
  appointment: Appointment;
  variant: AppointmentRowVariant;
  onDelete: (appointment: Appointment) => void;
  onIpAdmission: (appointment: Appointment) => void;
  onAddVitals: (appointment: Appointment) => void;
  onViewIndent: (appointment: Appointment) => void;
  onViewBills: (appointment: Appointment) => void;
  onKioskRedirect: (appointment: Appointment) => void;
  viewIndentLoadingDealId?: string | null;
  kioskLoadingDealId?: string | null;
  /** When set, matching substrings in name / GDID / phone / email / OP-IP number are highlighted yellow. */
  searchHighlight?: string;
}

const AppointmentRow = ({
  appointment,
  variant,
  onDelete,
  onIpAdmission,
  onAddVitals,
  onViewIndent,
  onViewBills,
  onKioskRedirect,
  viewIndentLoadingDealId = null,
  kioskLoadingDealId = null,
  searchHighlight,
}: AppointmentRowProps) => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { patient, contact, appointment: appt, scheduledTo, isHighlighted } = appointment;
  const isInpatient = String(appt.type ?? 'Outpatient').toLowerCase() === 'inpatient';
  const showIndent = isIndentStatusTruthy(appointment.indentStatus);
  const indentLoading = viewIndentLoadingDealId != null && viewIndentLoadingDealId === appointment.id;

  const conditionText = appt.condition?.trim() || '';



  const handleViewBills = () => {
    navigate(`/bills?id=${appointment.id}`);
  };

  return (
    <tr className={cn(
      'border-b border-border hover:bg-table-hover transition-colors',
      isHighlighted && 'bg-table-highlight'
    )}>
      {/* Patient Info */}
      <td className="px-6 py-4 align-top max-w-[240px]">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span
            className="text-sm font-semibold text-foreground hover:text-coral cursor-pointer hover:underline whitespace-normal break-words"
            onClick={() => {
              const gdid = appointment.patient.gdid?.trim();
              if (!gdid || gdid === '-') {
                toast({
                  title: 'Missing patient',
                  description: 'Patient GDID is not available for this appointment.',
                  variant: 'destructive',
                });
                return;
              }
              navigate(`/patients/${encodeURIComponent(gdid)}`, {
                state: { sidebarNav: 'appointments' as const },
              });
            }}
          >
            <HighlightText
              text={formatPatientListName({
                title: appointment.patient.title,
                name: appointment.patient.name,
              })}
              highlight={searchHighlight}
            />
          </span>
          <span className="text-xs text-muted-foreground">
            {appointment.patient.age} | {appointment.patient.gender}
          </span>
          <span className="text-xs text-muted-foreground">
            <span className="font-medium text-foreground">GDID</span>{' '}
            <HighlightText text={appointment.patient.gdid} highlight={searchHighlight} />
          </span>
        </div>
      </td>

      {/* Contact Details */}
      <td className="table-cell">
        <div className="space-y-1">
          {contact.phone && (
            <div className="flex items-center gap-2 text-muted-foreground">
              <Phone className="w-3.5 h-3.5 text-green-600" />
              <span className="text-sm">
                <HighlightText text={contact.phone} highlight={searchHighlight} />
              </span>
            </div>
          )}
          {contact.email && (
            <div className="flex items-center gap-2 text-muted-foreground">
              <Mail className="w-3.5 h-3.5" />
              <span className="text-sm">
                <HighlightText text={contact.email} highlight={searchHighlight} />
              </span>
            </div>
          )}
        </div>
      </td>

      {/* Scheduled To / Consulted Doctor */}
      <td className="table-cell">
        <div className="flex flex-col gap-0.5">
          {/* Appointment Summary tooltip */}
          <HoverCard openDelay={150} closeDelay={100}>
            <HoverCardTrigger asChild>
              <div
                className="inline-flex items-center gap-1.5 cursor-pointer max-w-fit select-none"
                role="button"
                tabIndex={0}
                aria-label="Appointment summary"
              >
                <span className="text-sm text-foreground">
                  <HighlightText text={scheduledTo} highlight={searchHighlight} />
                </span>
                <span className="shrink-0 text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 transition-colors inline-flex items-center justify-center">
                  <Info className="w-3.5 h-3.5" />
                </span>
              </div>
            </HoverCardTrigger>
            <HoverCardContent side="bottom" align="start" className="w-80 p-3.5 shadow-lg border border-slate-200 dark:border-slate-800">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-foreground uppercase tracking-wide">Appointment Summary</p>
                  <span className={cn(
                    'inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide',
                    getAppointmentTypeBadgeClass(appt.type)
                  )}>
                    {appt.type || 'Outpatient'}
                  </span>
                </div>
                <div>
                  <p className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wide">Reason for visit</p>
                  <p className="text-sm text-foreground mt-0.5 whitespace-normal break-words">{conditionText || '-'}</p>
                </div>
              </div>
            </HoverCardContent>
          </HoverCard>
          {appt.date && (
            <p className="text-muted-foreground text-xs">
              {appt.date} {appt.time ? appt.time.split(':').slice(0, 2).join(':') : ''}
            </p>
          )}
          {appt.number?.trim() && appt.number.trim() !== '-' ? (
            <p className="text-xs text-muted-foreground">
              <HighlightText text={appt.number} highlight={searchHighlight} />
            </p>
          ) : null}
        </div>
      </td>

      {/* Action — fixed slots so View Indent does not shift IP/OP buttons between rows */}
      <td className="table-cell align-middle">
        <div className="flex items-center justify-center gap-2 whitespace-nowrap">
          {variant === 'scheduled' ? (
            <>
              <div className={cn('flex h-9 shrink-0 items-center justify-end', INDENT_COL_W)}>
                {showIndent ? (
                  <button
                    type="button"
                    className={cn(indentButtonClass, indentLoading && 'pointer-events-none opacity-80')}
                    onClick={() => onViewIndent(appointment)}
                    disabled={indentLoading}
                    aria-busy={indentLoading}
                  >
                    {indentLoading ? (
                      <span className="inline-flex items-center gap-1.5">
                        <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden />
                        <span>Loading</span>
                      </span>
                    ) : (
                      'View Indent'
                    )}
                  </button>
                ) : null}
              </div>
              <div className="flex h-9 w-[118px] shrink-0 items-center justify-center">
                {isInpatient ? (
                  <button type="button" className={primaryActionButtonClass} onClick={() => onIpAdmission(appointment)}>
                    IP Admission
                  </button>
                ) : (
                  <button type="button" className={primaryActionButtonClass} onClick={() => onAddVitals(appointment)}>
                    Add Vitals
                  </button>
                )}
              </div>
            </>
          ) : null}
          <button
            type="button"
            className={
              variant === 'visited'
                ? 'btn-coral-outline h-9 min-w-[110px] max-w-[110px] shrink-0 px-3 inline-flex items-center justify-center text-xs rounded-md'
                : 'btn-coral h-9 min-w-[110px] max-w-[110px] shrink-0 px-3 inline-flex items-center justify-center text-xs rounded-md'
            }
            onClick={() => onViewBills(appointment)}
          >
            {variant === 'visited' ? 'View Bill' : 'View Bills'}
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="h-9 w-9 shrink-0 inline-flex items-center justify-center rounded-full border border-slate-200/80 bg-slate-50/50 text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors focus:outline-none focus:ring-2 focus:ring-primary/20"
                aria-label="More actions"
                title="More actions"
              >
                {kioskLoadingDealId === appointment.id ? (
                  <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                ) : (
                  <MoreVertical className="w-4 h-4" />
                )}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-40 p-1">
              <DropdownMenuItem
                className="cursor-pointer gap-2 py-2 text-xs font-medium"
                onClick={() => onKioskRedirect(appointment)}
                disabled={kioskLoadingDealId === appointment.id}
              >
                <User className="w-4 h-4 text-blue-600" />
                <span>View Appointment</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                className="cursor-pointer gap-2 py-2 text-xs font-medium text-destructive focus:text-destructive focus:bg-destructive/10"
                onClick={() => onDelete(appointment)}
              >
                <Trash2 className="w-4 h-4 text-destructive" />
                <span>Delete</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </td>
    </tr>
  );
};

export default AppointmentRow;
