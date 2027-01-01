/** Synthetic records for demo mode. Every person, phone number and amount here is invented. */

const FIRST = ["Asha", "Rohan", "Meera", "Kabir", "Leela", "Arun", "Nisha", "Dev", "Tara", "Vivek", "Isha", "Manoj"];
const LAST = ["Sample", "Example", "Demo", "Test"];
const SUMMARIES = [
  "Routine follow-up", "Persistent cough", "Blood pressure review", "Knee pain", "Annual health check",
  "Migraine review", "Diabetes follow-up", "Skin rash",
];

const pad = (n: number) => String(n).padStart(2, "0");

/** `DD-MM-YYYY HH:mm`, offset from today so the demo never looks stale. */
export function demoDate(dayOffset: number, hour = 10, minute = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + dayOffset);
  return `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()} ${pad(hour)}:${pad(minute)}`;
}

export const doctors = [
  { Title: "Dr", Name: "Anika", Surname: "Demo", Specialization: "General Medicine" },
  { Title: "Dr", Name: "Farhan", Surname: "Example", Specialization: "Cardiology" },
  { Title: "Dr", Name: "Grace", Surname: "Sample", Specialization: "Orthopaedics" },
  { Title: "Dr", Name: "Samir", Surname: "Test", Specialization: "Dermatology" },
  { Title: "Dr", Name: "Nora", Surname: "Demo", Specialization: "Paediatrics" },
].map((d, i) => ({
  ...d,
  rowID: `doctor-${i + 1}`,
  Network_GDID: 501 + i,
  Organization: "Demo City Hospital",
  Type: "Doctor",
  ContactPhoneNumber: `90000 1000${i + 1}`,
  ContactEmailID: `doctor${i + 1}@example.com`,
}));

const doctorName = (i: number) => {
  const d = doctors[i % doctors.length];
  return `${d.Title} ${d.Name} ${d.Surname}`;
};

export const patients = Array.from({ length: 36 }, (_, i) => {
  const female = i % 2 === 0;
  const Name = FIRST[i % FIRST.length];
  const Surname = LAST[(i + Math.floor(i / FIRST.length)) % LAST.length];
  return {
    rowID: `patient-${i + 1}`,
    Patient_GDID: 1001 + i,
    Title: female ? "Ms" : "Mr",
    Name,
    PatientName: Name,
    Surname,
    PatientSurname: Surname,
    PatientFullName: `${Name} ${Surname}`,
    Age: 22 + ((i * 7) % 55),
    AgeType: "Year",
    Gender: female ? "Female" : "Male",
    ContactPhoneNumber: `90000 ${String(20001 + i)}`,
    ContactEmailID: `patient${i + 1}@example.com`,
  };
});

export const appointments = patients.map((p, i) => ({
  ...p,
  rowID: `appointment-${i + 1}`,
  Deal_ID: 3001 + i,
  AppointmentType: i % 4 === 3 ? "Inpatient" : "Outpatient",
  ScheduledOn: demoDate(0, 9 + (i % 8), (i % 4) * 15),
  AppointmentSummary: SUMMARIES[i % SUMMARIES.length],
  RefferedTo_NetworkName: doctorName(i),
}));

export const appointmentRequests = patients.slice(0, 9).map((p, i) => {
  const d = doctors[i % doctors.length];
  return {
    ...p,
    rowID: `request-${i + 1}`,
    AppReq_GDID: 7001 + i,
    MobileNumber: p.ContactPhoneNumber,
    AppointmentSummary: SUMMARIES[i % SUMMARIES.length],
    RefferedTo_NetworkGDID: d.Network_GDID,
    RefferedTo_NetworkTitle: d.Title,
    RefferedTo_NetworkName: d.Name,
    RefferedTo_NetworkSurname: d.Surname,
    RefferedTo_Specialization: d.Specialization,
    RefferedOn: demoDate(0, 8, i * 5),
    RequestedOn: demoDate(0, 8, i * 5),
    CreatedDate: demoDate(0, 8, i * 5),
    ScheduledOn: demoDate(1, 9 + i, 30),
  };
});

export const payments = patients.map((p, i) => {
  const Total = 450 + ((i * 385) % 9200);
  const state = i % 3;
  const AmountPaid = state === 0 ? Total : state === 1 ? Math.round(Total / 2) : 0;
  return {
    rowID: `payment-${i + 1}`,
    Payment_GDID: 4001 + i,
    PaymentType: "Receivable",
    PartyType: "Patient",
    Party_GDID: p.Patient_GDID,
    AppointmentType: i % 4 === 3 ? "Inpatient" : "Outpatient",
    IPNumber: "",
    ConsolidateBillNumber: "",
    Title: p.Title,
    FirstName: p.Name,
    Surname: p.Surname,
    PartyOrganizationName: "",
    SubTotal: Total,
    TotalPrice: Total,
    TotalItem: String(1 + (i % 5)),
    TotalQuantity: String(1 + (i % 9)),
    TaxAmount: 0,
    Total,
    PaymentMode: ["Cash", "UPI", "Card"][i % 3],
    AmountPaid,
    CashPaid: 0, CreditPaid: 0, UPIPaid: 0, BankPaid: 0,
    PaymentStatus: state === 0 ? "Paid full" : state === 1 ? "Partially paid" : "Pending",
    RemainingBalance: Total - AmountPaid,
    ReferenceID: String(3001 + i),
    ReferenceType: ["Consultation", "Lab Order", "Pharmacy"][i % 3],
    CreatedOn: demoDate(-Math.floor(i / 6), 9 + (i % 9), 15),
  };
});

const TESTS = ["Complete Blood Count", "Lipid Profile", "HbA1c", "Thyroid Panel", "Liver Function Test"];
export const labOrders = patients.map((p, i) => ({
  ...p,
  rowID: `lab-${i + 1}`,
  WorkOrder_GDID: 6001 + i,
  Deal_GDID: 3001 + i,
  OrderDateTime: demoDate(-Math.floor(i / 8), 8 + (i % 9), 20),
  OrderStatus: ["Ordered", "In Progress", "Completed"][i % 3],
  RefferedBy_NetworkTitle: doctors[i % doctors.length].Title,
  RefferedBy_NetworkName: doctors[i % doctors.length].Name,
  RefferedBy_NetworkSurname: doctors[i % doctors.length].Surname,
  Department: doctors[i % doctors.length].Specialization,
  SelectedTests: [TESTS[i % 5], TESTS[(i + 2) % 5]].join(", "),
  LabPrice: 350 + ((i * 130) % 1900),
}));

export const leads = patients.slice(0, 24).map((p, i) => ({
  rowID: `lead-${i + 1}`,
  LeadID: 801 + i,
  Name: `${p.Name} ${p.Surname}`,
  AppointmentType: i % 4 === 3 ? "In Patient" : "Out Patient",
  Stage: ["Hot", "Warm", "Cold"][i % 3],
  Status: ["New Lead", "Attempted to contact", "Converted"][i % 3],
  CalledOn: demoDate(-(i % 6)).split(" ")[0],
  Address: "Demo City",
  PhoneNumber: p.ContactPhoneNumber,
  Email: p.ContactEmailID,
  Owner: "Demo Coordinator",
  OwnerEmail: "coordinator@example.com",
  LastFollowUp: demoDate(-(i % 6)).split(" ")[0],
  NextFollowUp: demoDate(2 + (i % 5)).split(" ")[0],
  Notes: SUMMARIES[i % SUMMARIES.length],
}));

export const camps = ["Heart Health Camp", "Diabetes Screening", "Eye Check-up Camp", "Women's Wellness Day"].map(
  (name, i) => ({
    rowID: `camp-${i + 1}`,
    CampCode: `CAMP-${101 + i}`,
    CampName: name,
    DateFrom: demoDate(3 + i * 7).split(" ")[0],
    DateTo: demoDate(4 + i * 7).split(" ")[0],
    Venue: "Demo Community Hall",
    InCharge: doctorName(i),
    Description: "Free screening and consultation",
    Email: "coordinator@example.com",
  }),
);

const MEDICINES = ["Paracetamol 500mg", "Amoxicillin 250mg", "Cetirizine 10mg", "Metformin 500mg", "Atorvastatin 10mg", "Omeprazole 20mg"];
export const inventory = Array.from({ length: 30 }, (_, i) => ({
  Name: MEDICINES[i % MEDICINES.length],
  Manufacturer: `Demo Pharma ${1 + (i % 3)}`,
  BatchNumber: `BATCH-${100 + i}`,
  ExpiryDate: demoDate(120 + i * 20).split(" ")[0],
  UnitPerPack: 10,
  MRPAfterTax: 2.5 + (i % 8),
  Stock: (i * 37) % 420,
  HsnCode: "3004",
  Rack: `R${1 + (i % 6)}`,
  SalesTaxPercentage: 12,
  CostPerUnit: 1.5 + (i % 8),
  VendorName: "Demo Distributors",
  Category: "Medicine",
  DosageForm: "Tablet",
  MedicineType: "Generic",
  Organization_GDID: 1,
}));

export const sales = patients.map((p, i) => {
  const SubTotal = 180 + ((i * 167) % 2400);
  const DiscountAmount = Math.round(SubTotal * 0.05);
  const TaxAmount = Math.round((SubTotal - DiscountAmount) * 0.12);
  const Total = SubTotal - DiscountAmount + TaxAmount;
  return {
    rowID: `sale-${i + 1}`,
    Sale_ID: 9001 + i,
    InvoiceNumber: `INV-${5001 + i}`,
    InvoiceDate: demoDate(-Math.floor(i / 8), 9 + (i % 9), 10),
    PatientType: ["Counter", "Outpatient", "Inpatient"][i % 3],
    IPNumber: String(3001 + i),
    PatientTitle: p.Title,
    PatientName: p.Name,
    PatientSurname: p.Surname,
    PatientPhone: p.ContactPhoneNumber,
    NetworkTitle: doctors[i % doctors.length].Title,
    NetworkName: doctors[i % doctors.length].Name,
    NetworkSurname: doctors[i % doctors.length].Surname,
    TotalItem: 1 + (i % 5),
    TotalQuantity: 5 + (i % 20),
    SubTotal,
    DiscountAmount,
    TaxableAmount: SubTotal - DiscountAmount,
    TaxAmount,
    Total,
    ByCash: i % 3 === 0 ? Total : 0,
    ByUPI: i % 3 === 1 ? Total : 0,
    ByCard: i % 3 === 2 ? Total : 0,
    Organization_GDID: 1,
  };
});

export const visitHistory = [0, 1, 2].map((i) => ({
  rowID: `visit-${i + 1}`,
  TxID: `demo-visit-${i + 1}`,
  NetworkTitle: doctors[i].Title,
  NetworkName: doctors[i].Name,
  NetworkSurname: doctors[i].Surname,
  NetworkRole: doctors[i].Specialization,
  Organisation_Name: "Demo City Hospital",
  Findings: ["Vitals stable. Mild seasonal allergy.", "Blood pressure within target range.", "Recovering well after a minor sprain."][i],
  Recommendations: ["Complete Blood Count", "Lipid Profile", "Physiotherapy, two sessions"][i],
  Medication: ["Cetirizine 10mg", "No change", "Paracetamol 500mg as needed"][i],
  AISummary: "Synthetic summary for demonstration only.",
  VisitedOn: demoDate(-20 * (i + 1)),
  CreatedOn: demoDate(-20 * (i + 1)),
  AttachmentsJson: "[]",
}));
