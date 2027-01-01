export interface Lead {
  id: string;
  name: string;
  type: string;
  leadId: string;
  calledOn: string;
  status: string[];
  address: string;
  phone: string;
  email: string;
  salesRep: string;
  repEmail: string;
  lastUpdated: string;
  nextUpdate: string;
  notes: string;
  raw?: any;
}
