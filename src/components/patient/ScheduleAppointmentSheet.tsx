import { useState } from 'react';
import type { Appointment } from '@/types/appointment';
import {
  Sheet,
  SheetContent,
} from '@/components/ui/sheet';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Calendar } from '@/components/ui/calendar';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { SCHEDULING_APPOINTMENT_TYPE_OPTIONS } from '@/lib/appointmentTypes';
import { postToWorkflow } from '@/lib/api';
import { useToast } from '@/hooks/use-toast';
import { getDefaultScheduleTimeSlot } from '@/components/scheduling/ScheduleDateTimePicker';
import { formatPatientListName } from '@/lib/patientDisplay';
import SelectSpecialistSheet from './SelectSpecialistSheet';

interface Network {
  Network_GDID: number;
  Title: string;
  Name: string;
  Surname: string;
  Bio: string;
  Specialization: string;
}

interface ScheduleAppointmentSheetProps {
  open: boolean;
  appointment: Appointment | null;
  onOpenChange: (open: boolean) => void;
  /** Fired after confirmSchedule succeeds (e.g. refetch patients list). */
  onScheduled?: () => void;
}

const timeSlots = [
  '9:00 AM', '9:30 AM', '10:00 AM', '10:30 AM', '11:00 AM', '11:30 AM',
  '12:00 PM', '12:30 PM', '1:00 PM', '1:30 PM', '2:00 PM', '2:30 PM',
  '3:00 PM', '3:30 PM', '4:00 PM', '4:30 PM', '5:00 PM', '5:30 PM',
  '6:00 PM', '6:30 PM', '7:00 PM', '7:30 PM', '8:00 PM', '8:30 PM',
];

const formatDate = (date?: Date) => {
  if (!date) return '';
  return date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

// Convert 12h time to 24h (e.g. "4:30 PM" -> "16:30")
const to24h = (t: string): string => {
  const match = t.match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
  if (!match) return t;
  let h = parseInt(match[1]);
  const m = match[2];
  const period = match[3].toUpperCase();
  if (period === 'PM' && h !== 12) h += 12;
  if (period === 'AM' && h === 12) h = 0;
  return `${String(h).padStart(2, '0')}:${m}`;
};

const ScheduleAppointmentSheet = ({
  open,
  appointment,
  onOpenChange,
  onScheduled,
}: ScheduleAppointmentSheetProps) => {
  const { toast } = useToast();
  const [isDateTimeDialogOpen, setIsDateTimeDialogOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState<Date | undefined>(new Date());
  const [selectedTime, setSelectedTime] = useState(() => getDefaultScheduleTimeSlot());
  const [appointmentType, setAppointmentType] = useState(appointment?.appointment?.type || '');
  const [clinicalInfo, setClinicalInfo] = useState(appointment?.appointment?.condition || '');
  const [whatsappNotification, setWhatsappNotification] = useState(true);

  // Network / Specialist sheet
  const [loadingNetworks, setLoadingNetworks] = useState(false);
  const [showSpecialistSheet, setShowSpecialistSheet] = useState(false);
  const [myselfNetwork, setMyselfNetwork] = useState<Network | null>(null);
  const [networks, setNetworks] = useState<Network[]>([]);

  const displayDateTime =
    selectedDate && selectedTime ? `${formatDate(selectedDate)} ${selectedTime}` : '';

  const hasScheduleDateTime = Boolean(selectedDate && selectedTime.trim());
  const hasClinicalInfo = clinicalInfo.trim().length > 0;
  const hasAppointmentType = appointmentType.trim().length > 0;
  const canContinueSchedule =
    hasScheduleDateTime && hasClinicalInfo && hasAppointmentType;

  const handleCloseSheet = (openState: boolean) => {
    if (!openState) {
      setIsDateTimeDialogOpen(false);
      const now = new Date();
      setSelectedDate(now);
      setSelectedTime(getDefaultScheduleTimeSlot(now));
    }
    onOpenChange(openState);
  };

  const handleContinueToNetworks = async () => {
    if (!hasScheduleDateTime) {
      toast({
        title: 'Date and time required',
        description: 'Please open the schedule picker and choose a date and time.',
        variant: 'destructive',
      });
      return;
    }
    if (!hasClinicalInfo) {
      toast({
        title: 'Clinical information required',
        description: 'Please enter clinical details before continuing.',
        variant: 'destructive',
      });
      return;
    }
    if (!hasAppointmentType) {
      toast({
        title: 'Appointment type required',
        description: 'Please select an appointment type before continuing.',
        variant: 'destructive',
      });
      return;
    }

    setLoadingNetworks(true);
    try {
      const { data, error } = await postToWorkflow<any>('wf-patientscheduling', {
        action: 'getNetworks',
      });
      if (error) {
        console.error('Error fetching networks:', error);
        return;
      }
      if (data && Array.isArray(data) && data.length > 0) {
        const myselfStr = data[0]?.Myself;
        if (myselfStr && typeof myselfStr === 'string') {
          try {
            const parsed = JSON.parse(myselfStr);
            if (Array.isArray(parsed) && parsed.length > 0) setMyselfNetwork(parsed[0]);
          } catch (e) { console.error('Error parsing Myself', e); }
        }
        const networksStr = data[0]?.Networks;
        if (networksStr && typeof networksStr === 'string') {
          try {
            const parsed = JSON.parse(networksStr);
            if (Array.isArray(parsed)) setNetworks(parsed);
          } catch (e) { console.error('Error parsing Networks', e); }
        }
      }
      setShowSpecialistSheet(true);
    } catch (err) {
      console.error('Error fetching networks', err);
    } finally {
      setLoadingNetworks(false);
    }
  };

  // Build schedule payload for SelectSpecialistSheet
  const buildSchedulePayload = () => {
    const dateStr = selectedDate
      ? `${String(selectedDate.getDate()).padStart(2, '0')}-${String(selectedDate.getMonth() + 1).padStart(2, '0')}-${selectedDate.getFullYear()}`
      : '';
    const timeStr = selectedTime ? to24h(selectedTime) : '';
    return {
      scheduledon: `${dateStr} ${timeStr}`.trim(),
      details: clinicalInfo,
      appointmenttype: appointmentType,
      patientgdid: Number(appointment?.patient?.gdid) || 0,
      whatsappalert: whatsappNotification ? '1' : '',
    };
  };

  if (!appointment) return null;

  const nameParts = appointment.patient.name.trim().split(/\s+/);
  const firstName = nameParts[0] || '';
  const surname = nameParts.slice(1).join(' ') || '';
  const ageDisplay = appointment.patient.age;

  return (
    <>
      <Sheet open={open} onOpenChange={handleCloseSheet}>
        <SheetContent side="right" className="w-full sm:max-w-md lg:max-w-lg p-0 overflow-hidden bg-white">
          <div className="h-full flex flex-col">
            {/* Header */}
            <div className="text-lg font-medium pb-4 pl-8 pt-4 border-b bg-white">
              New Patient
            </div>

            {/* Patient badge */}
            <div className="bg-slate-50 p-4 mt-2 mb-4 flex rounded-md w-full border-b border-slate-100">
              <div className="flex flex-1 items-center">
                <img
                  src={`${import.meta.env.BASE_URL}images/male-user.svg`}
                  alt="Patient"
                  width={45}
                  height={45}
                  className="flex-shrink-0"
                />
                <div className="pl-3">
                  <span className="block font-medium text-base">
                    {formatPatientListName(appointment.patient)}
                  </span>
                  <span className="flex items-center text-base text-gray-700">
                    {ageDisplay} - {appointment.patient.gender}
                  </span>
                </div>
              </div>
            </div>

            {/* Main content */}
            <div className="flex-1 overflow-y-auto px-8 pb-8 pt-4 space-y-6">
              <span className="block text-base font-medium text-gray-800">Patient Details</span>

              <div className="space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div className="relative">
                    <label className="absolute -top-2 left-3 bg-white px-1.5 text-xs font-medium text-gray-600 z-10">
                      First Name <span className="text-destructive">*</span>
                    </label>
                    <input readOnly className="w-full rounded border border-slate-400 px-4 py-3 text-sm bg-slate-100 text-gray-500 cursor-not-allowed" value={firstName} />
                  </div>
                  <div className="relative">
                    <label className="absolute -top-2 left-3 bg-white px-1.5 text-xs font-medium text-gray-600 z-10">
                      Surname
                    </label>
                    <input readOnly className="w-full rounded border border-slate-400 px-4 py-3 text-sm bg-slate-100 text-gray-500 cursor-not-allowed" value={surname} />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div className="relative">
                    <label className="absolute -top-2 left-3 bg-white px-1.5 text-xs font-medium text-gray-600 z-10">
                      Age <span className="text-destructive">*</span>
                    </label>
                    <input readOnly className="w-full rounded border border-slate-400 px-4 py-3 text-sm bg-slate-100 text-gray-500 cursor-not-allowed" value={ageDisplay} />
                  </div>
                  <div className="relative">
                    <label className="absolute -top-2 left-3 bg-white px-1.5 text-xs font-medium text-gray-600 z-10">
                      Gender <span className="text-destructive">*</span>
                    </label>
                    <input readOnly className="w-full rounded border border-slate-400 px-4 py-3 text-sm bg-slate-100 text-gray-500 cursor-not-allowed" value={appointment.patient.gender} />
                  </div>
                </div>

                <div className="relative">
                  <label className="absolute -top-2 left-3 bg-white px-1.5 text-xs font-medium text-gray-600 z-10">
                    E-mail
                  </label>
                  <input
                    readOnly
                    className="w-full rounded border border-slate-400 px-4 py-3 text-sm bg-slate-100 text-gray-500 cursor-not-allowed placeholder:text-gray-400"
                    value={appointment.contact.email ?? ''}
                    placeholder="No email on file"
                  />
                </div>

                <div className="relative">
                  <label className="absolute -top-2 left-3 bg-white px-1.5 text-xs font-medium text-gray-600 z-10">
                    Additional Patient ID
                  </label>
                  <input
                    readOnly
                    className="w-full rounded border border-slate-400 px-4 py-3 text-sm bg-slate-100 text-gray-500 cursor-not-allowed placeholder:text-gray-400"
                    value={appointment.patient.additionalPatientId ?? ''}
                    placeholder="No additional patient ID on file"
                  />
                </div>

                {/* Appointment Type */}
                <div className="relative">
                  <label className="absolute -top-2 left-3 bg-white px-1.5 text-xs font-medium text-gray-600 z-10">
                    Appointment Type <span className="text-destructive">*</span>
                  </label>
                  <select
                    required
                    aria-required
                    className="w-full rounded border border-slate-400 px-4 py-3 text-sm bg-white appearance-none focus:border-primary focus:outline-none focus:ring-1 focus:ring-ring/30"
                    value={appointmentType}
                    onChange={(e) => setAppointmentType(e.target.value)}
                  >
                    <option value="" disabled>Select Appointment Type</option>
                    {SCHEDULING_APPOINTMENT_TYPE_OPTIONS.map((type) => (
                      <option key={type} value={type}>
                        {type}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Schedule Time */}
                <div className="space-y-2">
                  <span className="block text-lg font-medium text-primary">Schedule Time</span>

                  <div className="relative">
                    <label className="absolute -top-2 left-3 bg-white px-1.5 text-xs font-medium text-gray-600 z-10">
                      Date and Time <span className="text-destructive">*</span>
                    </label>
                    <input
                      readOnly
                      className="w-full rounded border border-slate-400 px-4 py-3 text-sm cursor-pointer bg-white placeholder:text-gray-400 focus:border-primary focus:outline-none focus:ring-1 focus:ring-ring/20"
                      onClick={() => setIsDateTimeDialogOpen(true)}
                      value={displayDateTime || ''}
                      placeholder="Tap to select date and time"
                    />
                  </div>

                  <div className="relative mt-6">
                    <label className="absolute -top-2 left-3 bg-white px-1.5 text-xs font-medium text-gray-600 z-10">
                      Clinical Information <span className="text-destructive">*</span>
                    </label>
                    <textarea
                      className="w-full rounded border border-slate-400 px-4 py-3 text-sm bg-white resize-none min-h-[80px] focus:border-primary focus:outline-none focus:ring-1 focus:ring-ring/30"
                      value={clinicalInfo}
                      onChange={(e) => setClinicalInfo(e.target.value)}
                      placeholder="Enter clinical details..."
                    />
                  </div>

                  {/* WhatsApp checkbox */}
                  <div className="relative mt-4">
                    <label className="flex items-center gap-3 cursor-pointer text-sm text-gray-700 select-none">
                      <input
                        type="checkbox"
                        checked={whatsappNotification}
                        onChange={(e) => setWhatsappNotification(e.target.checked)}
                        className="h-4 w-4 rounded border-gray-300 accent-primary"
                      />
                      Enable Whatsapp Notification
                    </label>
                  </div>
                </div>
              </div>

              {/* Continue button */}
              <Button
                className="w-full bg-primary hover:bg-primary/90 text-primary-foreground py-3 text-base font-medium rounded mt-6"
                onClick={handleContinueToNetworks}
                disabled={loadingNetworks || !canContinueSchedule}
              >
                {loadingNetworks ? (
                  <span className="flex items-center gap-2">
                    <span className="animate-spin inline-block w-4 h-4 border-2 border-white/30 border-t-white rounded-full"></span>
                    Loading...
                  </span>
                ) : (
                  'Continue'
                )}
              </Button>
            </div>
          </div>
        </SheetContent>
      </Sheet>

      {/* Date & Time Dialog */}
      <Dialog open={isDateTimeDialogOpen} onOpenChange={setIsDateTimeDialogOpen}>
        <DialogContent className="max-w-xl sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Select Date & Time</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-1 md:grid-cols-[1fr,auto] gap-6 mt-4">
            <div className="border rounded-lg p-3">
              <Calendar
                mode="single"
                selected={selectedDate}
                onSelect={setSelectedDate}
                className="w-full"
                disabled={(date) => date < new Date(new Date().setHours(0, 0, 0, 0))}
              />
            </div>
            <div className="min-w-[280px] space-y-5">
              <div>
                <p className="text-xs font-semibold text-gray-600 mb-2.5">Select Time</p>
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                  {timeSlots.map((time) => (
                    <button
                      key={time}
                      type="button"
                      className={cn(
                        'h-10 rounded border text-sm font-medium transition-colors',
                        selectedTime === time
                          ? 'bg-primary text-primary-foreground border-primary'
                          : 'bg-white border-gray-300 hover:bg-gray-100'
                      )}
                      onClick={() => setSelectedTime(time)}
                    >
                      {time}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
          <DialogFooter className="mt-6">
            <Button variant="outline" size="sm" onClick={() => setIsDateTimeDialogOpen(false)}>
              Close
            </Button>
            <Button
              size="sm"
              disabled={!selectedDate || !selectedTime}
              className="bg-primary hover:bg-primary/90 text-primary-foreground min-w-24"
              onClick={() => setIsDateTimeDialogOpen(false)}
            >
              Select
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Select Specialist Sheet */}
      <SelectSpecialistSheet
        open={showSpecialistSheet}
        onOpenChange={setShowSpecialistSheet}
        myself={myselfNetwork}
        networks={networks}
        schedulePayload={buildSchedulePayload()}
        onConfirmed={() => {
          setShowSpecialistSheet(false);
          onOpenChange(false);
          onScheduled?.();
        }}
      />
    </>
  );
};

export default ScheduleAppointmentSheet;