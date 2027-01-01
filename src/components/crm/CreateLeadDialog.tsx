import { useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ChevronUp } from 'lucide-react';
import { postToWorkflow, readLoggedInUserEmail } from '@/lib/api';
import { CRM_LEADS_WORKFLOW_ID } from '@/lib/crmWorkflow';
import { useToast } from '@/hooks/use-toast';

interface CreateLeadDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved?: () => void;
  lead?: any;
}

export function CreateLeadDialog({ open, onOpenChange, onSaved, lead }: CreateLeadDialogProps) {
  const { toast } = useToast();
  const [isSaving, setIsSaving] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    leadSource: '',
    company: '',
    stage: '',
    phoneNumber: '',
    status: '',
    email: '',
    appointmentType: '',
    notes: '',
    lastFollowUp: '',
    nextFollowUp: '',
    address: '',
    owner: '',
  });

  const [stages, setStages] = useState<string[]>([]);
  const [statuses, setStatuses] = useState<string[]>([]);
  const [appointmentTypes, setAppointmentTypes] = useState<string[]>([]);
  const [owners, setOwners] = useState<string[]>([]);
  const [isLoadingDropdowns, setIsLoadingDropdowns] = useState(false);

  const handleChange = (field: string, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  useEffect(() => {
    if (open) {
      if (lead && lead.raw) {
        const raw = lead.raw;
        // Function to parse dd/mm/yyyy to yyyy-mm-dd for input type="date"
        const parseDate = (dateStr: string) => {
          if (!dateStr || dateStr === '-') return '';
          const parts = dateStr.split('/');
          if (parts.length === 3) {
            return `${parts[2]}-${parts[1]}-${parts[0]}`;
          }
          return dateStr;
        };
        
        setFormData({
          name: raw.Name || raw.name || '',
          leadSource: raw.LeadSource || raw.leadSource || '',
          company: raw.Company || raw.company || '',
          stage: raw.Stage || raw.stage || '',
          phoneNumber: raw.PhoneNumber || raw.Phone_Number || raw.phone || '',
          status: raw.Status || raw.status || '',
          email: raw.Email || raw.email || '',
          appointmentType: raw.AppointmentType || raw.Type || raw.type || '',
          notes: raw.Notes || raw.notes || '',
          lastFollowUp: parseDate(raw.LastFollowUp || raw.Last_Updated || raw.lastUpdated || ''),
          nextFollowUp: parseDate(raw.NextFollowUp || raw.Next_Update || raw.nextUpdate || ''),
          address: raw.Address || raw.address || '',
          owner: raw.Owner || raw.Sales_Representative || raw.salesRep || '',
        });
      } else {
        setFormData({
          name: '',
          leadSource: '',
          company: '',
          stage: '',
          phoneNumber: '',
          status: '',
          email: '',
          appointmentType: '',
          notes: '',
          lastFollowUp: '',
          nextFollowUp: '',
          address: '',
          owner: '',
        });
      }
      fetchDropdownData();
    }
  }, [open, lead]);

  const fetchDropdownData = async () => {
    setIsLoadingDropdowns(true);
    try {
      const { data, error } = await postToWorkflow<any>("wf-crm-newleadformdata", {});
      if (error) {
        console.error("Failed to fetch dropdown data:", error);
        return;
      }
      
      let parsed = [];
      if (data && typeof data === 'object' && typeof data.data === 'string') {
        try { parsed = JSON.parse(data.data); } catch(e){}
      } else if (Array.isArray(data)) {
        parsed = data;
      } else if (data && typeof data === 'object' && Array.isArray(data.data)) {
        parsed = data.data;
      }
      
      if (parsed && parsed.length > 0) {
        const newStages = new Set<string>();
        const newStatuses = new Set<string>();
        const newAppointmentTypes = new Set<string>();
        const newOwners = new Set<string>();
        
        parsed.forEach((item: any) => {
          if (item.Stage) newStages.add(item.Stage);
          if (item.Status) newStatuses.add(item.Status);
          if (item.AppointmentType) newAppointmentTypes.add(item.AppointmentType);
          if (item.Staff) newOwners.add(item.Staff);
        });
        
        setStages(Array.from(newStages));
        setStatuses(Array.from(newStatuses));
        setAppointmentTypes(Array.from(newAppointmentTypes));
        setOwners(Array.from(newOwners));
      }
    } catch(err) {
      console.error(err);
    } finally {
      setIsLoadingDropdowns(false);
    }
  };

  const handleSave = async () => {
    // Basic required validation
    const missingFields: string[] = [];
    if (!formData.name?.trim()) missingFields.push("Name");
    if (!formData.stage?.trim()) missingFields.push("Stage");
    if (!formData.phoneNumber?.trim()) missingFields.push("Phone Number");
    if (!formData.appointmentType?.trim()) missingFields.push("Appointment Type");

    if (missingFields.length > 0) {
      toast({
        title: "Required Fields Missing",
        description: `Please fill in the following required field${missingFields.length > 1 ? 's' : ''}: ${missingFields.join(", ")}.`,
        variant: "destructive"
      });
      return;
    }

    const phoneRegex = /^\d{10}$/;
    if (!phoneRegex.test(formData.phoneNumber.trim())) {
      toast({
        title: "Invalid Phone Number",
        description: "Please enter a valid 10-digit phone number.",
        variant: "destructive"
      });
      return;
    }

    setIsSaving(true);
    try {
      // Convert yyyy-mm-dd to dd/mm/yyyy
      const formatDate = (dateStr: string) => {
        if (!dateStr) return '';
        const [year, month, day] = dateStr.split('-');
        if (!year || !month || !day) return dateStr;
        // User requested dd/mm/yy format (using full year typically for standard dates)
        return `${day}/${month}/${year}`;
      };

      const payload = {
        action: lead ? "update" : "create",
        rowID: lead ? lead.id : undefined,
        Name: formData.name,
        LeadSource: formData.leadSource,
        Company: formData.company,
        Stage: formData.stage,
        PhoneNumber: formData.phoneNumber,
        Status: formData.status,
        Email: formData.email,
        AppointmentType: formData.appointmentType,
        Notes: formData.notes,
        LastFollowUp: formatDate(formData.lastFollowUp),
        NextFollowUp: formatDate(formData.nextFollowUp),
        Address: formData.address,
        Owner: formData.owner,
        userEmail: readLoggedInUserEmail(),
      };

      console.log('Sending payload to CRM_LEADS_WORKFLOW_ID:', payload);

      const { error } = await postToWorkflow<any>(
        CRM_LEADS_WORKFLOW_ID,
        payload
      );

      if (error) {
        toast({
          title: "Failed to create lead",
          description: error,
          variant: "destructive"
        });
        return;
      }

      toast({
        title: lead ? "Lead Updated" : "Lead Created",
        description: lead ? "The lead was updated successfully." : "The lead was added successfully.",
      });

      // Reset and close
      setFormData({
        name: '',
        leadSource: '',
        company: '',
        stage: '',
        phoneNumber: '',
        status: '',
        email: '',
        appointmentType: '',
        notes: '',
        lastFollowUp: '',
        nextFollowUp: '',
        address: '',
        owner: '',
      });
      onSaved?.();
      onOpenChange(false);
    } catch (e: any) {
      console.error(e);
      toast({
        title: "Error",
        description: "An unexpected error occurred.",
        variant: "destructive"
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[92vh] w-[calc(100vw-1.5rem)] max-w-4xl flex-col gap-0 overflow-hidden p-0 sm:rounded-xl">
        <DialogHeader className="flex-shrink-0 space-y-0 border-b border-border px-6 py-4 pr-14 text-left">
          <DialogTitle className="registration-form-title">{lead ? "Update Lead" : "Create Lead"}</DialogTitle>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* Lead Details Section */}
          <div className="space-y-4">
            <div className="flex items-center justify-between bg-muted/50 p-2 px-4 rounded-md border border-border/50">
              <span className="font-medium text-sm text-foreground">Lead Details</span>
              <ChevronUp className="h-4 w-4 text-muted-foreground" />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 px-2">
              <div className="space-y-2">
                <Label className="text-sm font-medium">Name<span className="text-destructive">*</span></Label>
                <Input 
                  value={formData.name}
                  onChange={(e) => handleChange('name', e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label className="text-sm font-medium">LeadSource</Label>
                <Input 
                  value={formData.leadSource}
                  onChange={(e) => handleChange('leadSource', e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label className="text-sm font-medium">Company</Label>
                <Input 
                  value={formData.company}
                  onChange={(e) => handleChange('company', e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label className="text-sm font-medium">Stage<span className="text-destructive">*</span></Label>
                <Select value={formData.stage} onValueChange={(val) => handleChange('stage', val)}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select" />
                  </SelectTrigger>
                  <SelectContent>
                    {isLoadingDropdowns ? (
                      <SelectItem value="loading" disabled>Loading...</SelectItem>
                    ) : stages.length > 0 ? (
                      stages.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)
                    ) : (
                      <>
                        <SelectItem value="New Lead">New Lead</SelectItem>
                        <SelectItem value="Attempted to contact">Attempted to contact</SelectItem>
                        <SelectItem value="Contacted">Contacted</SelectItem>
                        <SelectItem value="Follow-up">Follow-up</SelectItem>
                        <SelectItem value="Closed-Won">Closed-Won</SelectItem>
                        <SelectItem value="Closed-Lost">Closed-Lost</SelectItem>
                      </>
                    )}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label className="text-sm font-medium">Phone Number<span className="text-destructive">*</span></Label>
                <Input 
                  placeholder="Phone Number"
                  value={formData.phoneNumber}
                  onChange={(e) => handleChange('phoneNumber', e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label className="text-sm font-medium">Status</Label>
                <Select value={formData.status} onValueChange={(val) => handleChange('status', val)}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select" />
                  </SelectTrigger>
                  <SelectContent>
                    {isLoadingDropdowns ? (
                      <SelectItem value="loading" disabled>Loading...</SelectItem>
                    ) : statuses.length > 0 ? (
                      statuses.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)
                    ) : (
                      <>
                        <SelectItem value="Hot">Hot</SelectItem>
                        <SelectItem value="Warm">Warm</SelectItem>
                        <SelectItem value="Cold">Cold</SelectItem>
                      </>
                    )}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label className="text-sm font-medium">Email</Label>
                <Input 
                  type="email"
                  value={formData.email}
                  onChange={(e) => handleChange('email', e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label className="text-sm font-medium">Appointment Type<span className="text-destructive">*</span></Label>
                <Select value={formData.appointmentType} onValueChange={(val) => handleChange('appointmentType', val)}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select" />
                  </SelectTrigger>
                  <SelectContent>
                    {isLoadingDropdowns ? (
                      <SelectItem value="loading" disabled>Loading...</SelectItem>
                    ) : appointmentTypes.length > 0 ? (
                      appointmentTypes.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)
                    ) : (
                      <>
                        <SelectItem value="In Patient">In Patient</SelectItem>
                        <SelectItem value="Out Patient">Out Patient</SelectItem>
                        <SelectItem value="Lab Order">Lab Order</SelectItem>
                        <SelectItem value="Surgery">Surgery</SelectItem>
                      </>
                    )}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2 md:col-span-2">
                <Label className="text-sm font-medium">Notes</Label>
                <Textarea 
                  className="min-h-[100px]"
                  value={formData.notes}
                  onChange={(e) => handleChange('notes', e.target.value)}
                />
              </div>
            </div>
          </div>

          {/* Contact Details Section */}
          <div className="space-y-4">
            <div className="flex items-center justify-between bg-muted/50 p-2 px-4 rounded-md border border-border/50">
              <span className="font-medium text-sm text-foreground">Contact Details</span>
              <ChevronUp className="h-4 w-4 text-muted-foreground" />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 px-2">
              <div className="space-y-2">
                <Label className="text-sm font-medium">Last Follow Up</Label>
                <Input 
                  type="date"
                  placeholder="DD/MM/YYYY"
                  value={formData.lastFollowUp}
                  onChange={(e) => handleChange('lastFollowUp', e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label className="text-sm font-medium">Next Follow Up</Label>
                <Input 
                  type="date"
                  placeholder="DD/MM/YYYY"
                  value={formData.nextFollowUp}
                  onChange={(e) => handleChange('nextFollowUp', e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label className="text-sm font-medium">Address</Label>
                <Textarea 
                  className="min-h-[80px]"
                  value={formData.address}
                  onChange={(e) => handleChange('address', e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label className="text-sm font-medium">Owner</Label>
                <Select value={formData.owner} onValueChange={(val) => handleChange('owner', val)}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select" />
                  </SelectTrigger>
                  <SelectContent>
                    {isLoadingDropdowns ? (
                      <SelectItem value="loading" disabled>Loading...</SelectItem>
                    ) : owners.length > 0 ? (
                      owners.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)
                    ) : (
                      <>
                        <SelectItem value="Sathish">Sathish</SelectItem>
                        <SelectItem value="Megala">Megala</SelectItem>
                        <SelectItem value="Sneka">Sneka</SelectItem>
                        <SelectItem value="Prabhakar">Prabhakar</SelectItem>
                        <SelectItem value="Gowtham">Gowtham</SelectItem>
                        <SelectItem value="Karthipan">Karthipan</SelectItem>
                      </>
                    )}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-shrink-0 justify-end gap-3 border-t border-border bg-background px-6 py-4">
          <Button
            type="button"
            variant="outline"
            className="btn-coral-outline min-w-[100px] text-sm"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            className="btn-coral min-w-[100px] text-sm"
            onClick={handleSave}
            disabled={isSaving}
          >
            {isSaving ? (lead ? "Updating..." : "Saving...") : (lead ? "Update" : "Save")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
