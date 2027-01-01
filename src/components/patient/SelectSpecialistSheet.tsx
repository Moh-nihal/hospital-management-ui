import { useState } from 'react';
import {
  Sheet,
  SheetContent,
} from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { postToWorkflow } from '@/lib/api';

export interface Network {
  Network_GDID: number;
  Title: string;
  Name: string;
  Surname: string;
  Bio: string;
  Specialization: string;
}

export interface SchedulePayload {
  scheduledon: string;
  details: string;
  appointmenttype: string;
  patientgdid: number;
  whatsappalert: string;
}

interface SelectSpecialistSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  myself: Network | null;
  networks: Network[];
  schedulePayload?: SchedulePayload | null;
  onConfirmed?: () => void;
}

const SelectSpecialistSheet = ({
  open,
  onOpenChange,
  myself,
  networks,
  schedulePayload,
  onConfirmed,
}: SelectSpecialistSheetProps) => {
  const [selectedNetwork, setSelectedNetwork] = useState<number | null>(
    myself?.Network_GDID ?? null
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [confirming, setConfirming] = useState(false);

  const filteredNetworks = networks.filter((n) => {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return (
      n.Name.toLowerCase().includes(q) ||
      n.Surname.toLowerCase().includes(q) ||
      n.Specialization.toLowerCase().includes(q)
    );
  });

  const handleConfirm = async () => {
    if (selectedNetwork === null || !schedulePayload) return;
    setConfirming(true);
    try {
      const payload = {
        action: 'confirmSchedule',
        nextaction: 'Save',
        whatsappalert: schedulePayload.whatsappalert,
        scheduledon: schedulePayload.scheduledon,
        details: schedulePayload.details,
        appointmenttype: schedulePayload.appointmenttype,
        patientgdid: schedulePayload.patientgdid,
        follow: true,
        NetworkGDID: String(selectedNetwork),
      };

      const { data, error } = await postToWorkflow<any>(
        'wf-patientscheduling',
        payload
      );
      if (error) {
        console.error('Error confirming schedule:', error);
        alert('Failed to confirm schedule. Please try again.');
      } else {
        console.log('Schedule confirmed:', data);
        onOpenChange(false);
        onConfirmed?.();
      }
    } catch (err) {
      console.error('Error confirming schedule:', err);
      alert('Failed to confirm schedule. Please try again.');
    } finally {
      setConfirming(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-md lg:max-w-lg p-0 overflow-hidden bg-white">
        <div className="h-full flex flex-col">
          {/* Header */}
          <div className="h-12 flex items-center justify-between px-6 border-b border-border bg-card">
            <h2 className="text-sm font-semibold text-foreground">New Patient</h2>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
            {/* Scheduled to a specialist / My Self pill */}
            {myself && (
              <div className="bg-accent/40 rounded-md px-4 py-3 mt-1 flex flex-col">
                <p className="text-xs font-semibold text-muted-foreground mb-2">
                  Scheduled to a specialist
                </p>
                <div className="flex items-center">
                  <div className="flex items-center flex-1">
                    <input
                      className="h-4 w-4 accent-primary"
                      type="radio"
                      id="myself-specialist"
                      name="NetworkGDID"
                      checked={selectedNetwork === myself.Network_GDID}
                      onChange={() => setSelectedNetwork(myself.Network_GDID)}
                    />
                    <label
                      htmlFor="myself-specialist"
                      className="ml-3 flex items-center cursor-pointer"
                    >
                      <img
                        src={`${import.meta.env.BASE_URL}images/male-user.svg`}
                        width={30}
                        height={30}
                        className="rounded-full"
                        alt="My Self"
                      />
                      <span className="ml-2 text-sm font-medium text-foreground">
                        {myself.Title} {myself.Name} {myself.Surname}
                      </span>
                    </label>
                  </div>
                  <span className="ml-4 inline-block rounded-sm bg-primary/15 px-4 py-1 text-xs font-semibold text-primary">
                    My Self
                  </span>
                </div>
              </div>
            )}

            {/* Search specialist */}
            <div className="space-y-2">
              <label className="block text-xs font-medium text-muted-foreground">
                Search a Specialist
              </label>
              <input
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                placeholder="Find"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            {/* Networks list */}
            <div className="space-y-3">
              <p className="text-xs font-semibold text-muted-foreground">Suggested</p>
              <div className="space-y-2">
                {filteredNetworks.length > 0 ? (
                  filteredNetworks.map((doc) => (
                    <button
                      key={doc.Network_GDID}
                      type="button"
                      className={`w-full text-left rounded-md border px-4 py-3 transition-colors ${selectedNetwork === doc.Network_GDID
                          ? 'border-primary bg-accent'
                          : 'border-border bg-white hover:bg-muted'
                        }`}
                      onClick={() => setSelectedNetwork(doc.Network_GDID)}
                    >
                      <div className="flex justify-between items-center">
                        <div className="flex items-center flex-1">
                          <img
                            src={`${import.meta.env.BASE_URL}images/male-user.svg`}
                            width={35}
                            height={35}
                            className="rounded-full"
                            alt={doc.Name}
                          />
                          <div className="flex flex-col pl-3 min-w-0">
                            <span className="text-sm font-medium text-foreground">
                              {doc.Title} {doc.Name} {doc.Surname}
                            </span>
                            {doc.Specialization && (
                              <span className="text-xs text-muted-foreground">
                                {doc.Specialization}
                              </span>
                            )}
                            {doc.Bio && (
                              <span 
                                className={`mt-1 text-[11px] leading-snug text-muted-foreground ${selectedNetwork === doc.Network_GDID ? '' : 'line-clamp-2'}`}
                                title={doc.Bio}
                              >
                                {doc.Bio}
                              </span>
                            )}
                          </div>
                        </div>
                        <input
                          type="radio"
                          name="NetworkGDID"
                          className="h-4 w-4 accent-primary ml-3 flex-shrink-0"
                          checked={selectedNetwork === doc.Network_GDID}
                          onChange={() => setSelectedNetwork(doc.Network_GDID)}
                        />
                      </div>
                    </button>
                  ))
                ) : (
                  <p className="text-sm text-muted-foreground py-4 text-center">
                    No specialists found.
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Footer buttons */}
          <div className="flex items-center justify-between gap-3 px-6 py-4 border-t border-border bg-card">
            <Button
              className="flex-1 bg-primary hover:bg-primary/90 text-primary-foreground"
              disabled={selectedNetwork === null || confirming}
              onClick={handleConfirm}
            >
              {confirming ? (
                <span className="flex items-center gap-2">
                  <span className="animate-spin inline-block w-4 h-4 border-2 border-white/30 border-t-white rounded-full"></span>
                  Confirming...
                </span>
              ) : (
                'Confirm'
              )}
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
};

export default SelectSpecialistSheet;
