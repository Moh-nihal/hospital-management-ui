import { useState } from 'react';
import { ChevronLeft, X, Check, Search } from 'lucide-react';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { SCHEDULING_APPOINTMENT_TYPE_OPTIONS } from '@/lib/appointmentTypes';
import type { Appointment } from '@/types/appointment';

interface EditAppointmentSheetProps {
  appointment: Appointment | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const EditAppointmentSheet = ({ appointment, open, onOpenChange }: EditAppointmentSheetProps) => {
  const [appointmentType, setAppointmentType] = useState('Outpatient');
  const [whatsappEnabled, setWhatsappEnabled] = useState(true);

  if (!appointment) return null;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-[400px] sm:w-[450px] p-0 bg-card overflow-y-auto">
        {/* Header with navigation */}
        <div className="flex items-center justify-between p-4 border-b border-border">
          <button 
            onClick={() => onOpenChange(false)}
            className="p-1 hover:bg-muted rounded-md transition-colors"
          >
            <ChevronLeft className="w-5 h-5 text-muted-foreground" />
          </button>
          <button 
            onClick={() => onOpenChange(false)}
            className="p-1 hover:bg-muted rounded-md transition-colors"
          >
            <X className="w-5 h-5 text-muted-foreground" />
          </button>
        </div>

        {/* Patient Info Header */}
        <div className="p-6 bg-secondary text-secondary-foreground">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-full bg-muted flex items-center justify-center">
              <span className="text-2xl text-muted-foreground">👤</span>
            </div>
            <div>
              <h3 className="text-lg font-semibold text-white">{appointment.patient.name}</h3>
              <p className="text-sm text-white/80">{appointment.patient.age} - {appointment.patient.gender}</p>
            </div>
          </div>
        </div>

        {/* Form Content */}
        <div className="p-6 space-y-6">
          {/* Schedule Time */}
          <div>
            <h4 className="text-coral font-semibold mb-4">Schedule Time</h4>
            <div className="space-y-2">
              <label className="text-sm text-muted-foreground">Date and Time*</label>
              <Input 
                value={appointment.appointment.date + ' ' + appointment.appointment.time}
                className="bg-background border-border"
                readOnly
              />
            </div>
          </div>

          {/* Clinical Information */}
          <div className="space-y-2">
            <label className="text-sm text-muted-foreground">Clinical Information*</label>
            <Input 
              value={appointment.appointment.condition}
              className="bg-background border-border text-coral"
              readOnly
            />
          </div>

          {/* Appointment Type */}
          <div className="space-y-2">
            <label className="text-sm text-muted-foreground">Appointment Type</label>
            <Select value={appointmentType} onValueChange={setAppointmentType}>
              <SelectTrigger className="bg-background border-border">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="bg-popover">
                {SCHEDULING_APPOINTMENT_TYPE_OPTIONS.map((type) => (
                  <SelectItem key={type} value={type}>
                    {type}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* WhatsApp Notification */}
          <div className="flex items-center gap-3">
            <Checkbox 
              checked={whatsappEnabled} 
              onCheckedChange={(checked) => setWhatsappEnabled(checked === true)}
              className="border-muted-foreground data-[state=checked]:bg-muted-foreground"
            />
            <span className="text-sm text-foreground">Enable Whatsapp Notification</span>
          </div>

          {/* Scheduled to a specialist */}
          <div>
            <h4 className="text-coral font-semibold mb-4">Scheduled to a specialist</h4>
            <div className="bg-coral-light p-4 rounded-lg flex items-center gap-3">
              <div className="relative">
                <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center">
                  <span className="text-lg text-muted-foreground">👤</span>
                </div>
                <div className="absolute -top-1 -left-1 w-5 h-5 bg-coral rounded-full flex items-center justify-center">
                  <Check className="w-3 h-3 text-white" />
                </div>
              </div>
              <span className="font-medium text-foreground">{appointment.scheduledTo}</span>
            </div>
          </div>

          {/* Suggested */}
          <div>
            <h4 className="text-coral font-semibold mb-4">Suggested</h4>
            <div className="relative mb-4">
              <Input 
                placeholder="Find"
                className="bg-background border-border"
              />
            </div>
            
            {/* Suggested Doctor */}
            <div className="flex items-start gap-3 p-3 border border-border rounded-lg">
              <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center">
                <span className="text-lg text-muted-foreground">👤</span>
              </div>
              <div className="flex-1">
                <h5 className="font-medium text-foreground">Shobanaa</h5>
                <p className="text-xs text-muted-foreground">Cardiologist</p>
                <p className="text-xs text-muted-foreground mt-2 leading-relaxed">
                  A skilled cardiologist specializing in the diagnosis, treatment, and prevention of heart diseases. With expertise in interventional and preventive cardiology, he/she provides patient-centered care for conditions such as coronary...
                </p>
              </div>
            </div>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
};

export default EditAppointmentSheet;
