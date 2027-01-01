import type { Appointment } from '@/types/appointment';
import AppointmentRow from './AppointmentRow';

type AppointmentTableVariant = 'scheduled' | 'visited';

interface AppointmentTableProps {
  appointments: Appointment[];
  variant: AppointmentTableVariant;
  onDelete: (appointment: Appointment) => void;
  onIpAdmission: (appointment: Appointment) => void;
  onAddVitals: (appointment: Appointment) => void;
  onViewIndent: (appointment: Appointment) => void;
  onViewBills: (appointment: Appointment) => void;
  onKioskRedirect: (appointment: Appointment) => void;
  /** When set, the matching row’s View Indent control shows a loading state. */
  viewIndentLoadingDealId?: string | null;
  kioskLoadingDealId?: string | null;
  /** When set, matching substrings in name / GDID / OP-IP number are highlighted yellow. */
  searchHighlight?: string;
}

const AppointmentTable = ({
  appointments,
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
}: AppointmentTableProps) => {


  return (
    <div className="h-full overflow-x-auto overflow-y-auto">
      <table className="w-full">
        <thead>
          <tr className="bg-table-header border-y border-border">
            <th className="table-header-cell min-w-[220px] max-w-[280px] w-[min(280px,28vw)]">Patient Info</th>
            <th className="table-header-cell w-[200px]">Contact Details</th>
            <th className="table-header-cell w-[200px]">{variant === 'visited' ? 'Consulted Doctor' : 'Scheduled To'}</th>
            <th className="table-header-cell min-w-[min(420px,90vw)] w-[420px] text-center">Action</th>
          </tr>
        </thead>
        <tbody>
          {appointments.map((appointment, index) => (
            <AppointmentRow
              key={`${appointment.id}_${index}`}
              appointment={appointment}
              variant={variant}
              onDelete={onDelete}
              onIpAdmission={onIpAdmission}
              onAddVitals={onAddVitals}
              onViewIndent={onViewIndent}
              onViewBills={onViewBills}
              onKioskRedirect={onKioskRedirect}
              viewIndentLoadingDealId={viewIndentLoadingDealId}
              kioskLoadingDealId={kioskLoadingDealId}
              searchHighlight={searchHighlight}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
};

export default AppointmentTable;
