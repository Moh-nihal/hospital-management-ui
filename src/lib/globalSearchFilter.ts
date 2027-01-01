/** Client-side match for the top-bar global search. */
export function matchesGlobalSearch(
  query: string,
  parts: Array<string | number | undefined | null>,
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const haystack = parts.map((p) => String(p ?? '').toLowerCase()).join(' ');
  if (haystack.includes(q)) return true;
  const words = q.split(/\s+/).filter(Boolean);
  return words.length > 0 && words.every((w) => haystack.includes(w));
}

/** Known response keys returned by the global search workflow (`wf-globalsearch`). */
export const GLOBAL_SEARCH_RESULT_KEYS = [
  'meddata',
  'MedData',
  'medData',
  'networkdata',
  'NetworkData',
  'networkData',
  'doctordata',
  'DoctorData',
  'doctorData',
  'testdata',
  'TestData',
  'gdiddata',
  'GDIDData',
  'namedata',
  'NameData',
  'emaildata',
  'EmailData',
  'phonedata',
  'PhoneData',
  'mobilenodata',
  'MobileNoData',
  'mobilenumberdata',
  'MobileNumberData',
  'phonenumberdata',
  'PhoneNumberData',
  'patientiddata',
  'PatientIDData',
  'dealiddata',
  'DealIDData',
  'ipopdata',
  'IPOPData',
  'opdata',
  'OPData',
  'ipdata',
  'IPData',
  'opnumberdata',
  'OPNumberData',
  'ipnumberdata',
  'IPNumberData',
  'dealdata',
  'DealData',
  'patientdata',
  'PatientData',
  'contactdata',
  'ContactData',
  'contactemaildata',
  'ContactEmailData',
  'contactphonedata',
  'ContactPhoneData',
  'TodayAppointments',
  'todayAppointments',
  'Appointments',
  'appointments',
  'VisitedAppointments',
  'visitedAppointments',
  'VisitedAppointment',
  'visitedAppointment',
  'searchAppointmentVisited',
  'searchappointmentvisited',
  'Patients',
  'patients',
  'Networks',
  'networks',
  'Doctors',
  'doctors',
  'Availability',
  'availability',
  'DoctorAvailability',
  'doctorAvailability',
  'availabilitydata',
  'AvailabilityData',
  'doctoravailabilitydata',
  'DoctorAvailabilityData',
  'crmdata',
  'CRMData',
  'crmData',
  'leadsdata',
  'LeadsData',
  'leadsData',
  'Leads',
  'leads',
  'CRM',
  'crm',
  'crmpatientdata',
  'CRMPatientData',
  'crmPatientData',
  'crmpatient',
  'CRMPatient',
  'crmPatient',
  'crmpatients',
  'CRMPatients',
  'crmPatients',
  'crmpatientsearchdata',
  'CRMPatientSearchData',
  'crmPatientSearchData',
  'patientsearchdata',
  'PatientSearchData',
  'patientSearchData',
  'searchCRMPatient',
  'whatsappdata',
  'WhatsAppdata',
  'whatsAppData',
  'WhatsApp',
  'whatsapp',
  'whatsapptemplatedata',
  'WhatsAppTemplateData',
  'whatsAppTemplateData',
  'templatedata',
  'TemplateData',
  'templateData',
  'Templates',
  'templates',
  'inchargedata',
  'InChargeData',
  'inchargeData',
  'venuedata',
  'VenueData',
  'venueData',
  'codedata',
  'CodeData',
  'codeData',
  'campdata',
  'CampData',
  'campData',
  'campsdata',
  'CampsData',
  'campsData',
  'Camps',
  'camps',
  'campRegistration',
  'CampRegistration',
  'campregistration',
  'campregistrationdata',
  'CampRegistrationData',
  'campRegistrationData',
  'registrationdata',
  'RegistrationData',
  'campPatientData',
  'camppatientdata',
  'CampPatientData',
  'paymentdata',
  'PaymentData',
  'paymentData',
  'consolidatedata',
  'ConsolidateData',
  'consolidateData',
  'consolidatedbilldata',
  'ConsolidatedBillData',
  'refdata',
  'RefData',
  'refData',
  'referencedata',
  'ReferenceData',
  'referenceData',
  'partygdiddata',
  'PartyGDIDData',
  'partyGDIDdata',
  'partyGdidData',
  'receivabledata',
  'ReceivableData',
  'receivableData',
  'payabledata',
  'PayableData',
  'payableData',
  'receivablepayments',
  'ReceivablePayments',
  'payablepayments',
  'PayablePayments',
  'MessageData',
  'messagedata',
  'messageData',
  'MessageLogData',
  'messagelogdata',
  'messageLog',
  'MessageLog',
  'Logs',
  'logs',
  'SalesSummary',
  'salesSummary',
  'SalesDetails',
  'salesDetails',
  'TaxCollection',
  'taxCollection',
  'HsnDetails',
  'hsnDetails',
  'HSNDetails',
  'hsnWiseDetails',
  'HsnWiseDetails',
  'WorkOrderSummary',
  'workOrderSummary',
  'WorkOrderDetails',
  'workOrderDetails',
  'ConsolidateSummary',
  'consolidateSummary',
  'ConsolidatedBillSummary',
  'consolidatedBillSummary',
  'LabOders',
  'LabOrders',
  'labOrders',
  'LabOrderList',
  'labOrderList',
  'response',
  'Response',
  'data',
  'Data',
  'rows',
  'Rows',
  'records',
  'Records',
  'list',
  'List',
  'details',
  'Details',
  'registrations',
  'Registrations',
  'PurchaseSummary',
  'purchaseSummary',
  'PurchaseDetails',
  'purchaseDetails',
  'PurchaseHeader',
  'purchaseHeader',
  'PurchaseDetailItems',
  'purchaseDetailItems',
  'PurchaseReturnSummary',
  'purchaseReturnSummary',
  'PurchaseReturnDetails',
  'purchaseReturnDetails',
  'PurchaseReturnHeader',
  'purchaseReturnHeader',
  'SalesReturnSummary',
  'salesReturnSummary',
  'SalesReturnDetails',
  'salesReturnDetails',
  'SalesReturnHeader',
  'salesReturnHeader',
  'PaymentRequest',
  'paymentRequest',
  'PaymentCollection',
  'paymentCollection',
  'PaymentReport',
  'paymentReport',
  'PaymentRequestSummary',
  'paymentRequestSummary',
  'PaymentCollectionSummary',
  'paymentCollectionSummary',
  'PaymentSummary',
  'paymentSummary',
] as const;

const SKIP_BUCKET_KEYS = new Set([
  'jscodes',
  'actions',
  'workflow_log_id',
  'action',
  'searchparams',
  'statuscode',
  'message',
  'error',
]);

/** Parse a raw value that may be a JSON string array or an actual array into an unknown array. */
export function parseJsonArrayField(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw;
  if (typeof raw !== 'string') {
    if (raw && typeof raw === 'object') return [raw];
    return [];
  }
  const trimmed = raw.trim();
  if (
    !trimmed ||
    trimmed === '[]' ||
    trimmed === '{}' ||
    trimmed.toLowerCase() === 'no data found' ||
    trimmed.toLowerCase() === 'null' ||
    trimmed.toLowerCase() === 'undefined'
  ) {
    return [];
  }
  try {
    let parsed = JSON.parse(trimmed);
    if (typeof parsed === 'string') {
      try {
        parsed = JSON.parse(parsed.trim());
      } catch {
        // use parsed as-is if second parse fails
      }
    }
    if (Array.isArray(parsed)) return parsed;
    if (parsed && typeof parsed === 'object') return [parsed];
    return [];
  } catch {
    return [];
  }
}

/** Check if an object looks like an actual data row rather than a workflow envelope/status wrapper. */
export function isLikelyRowObject(obj: unknown): boolean {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
  const rec = obj as Record<string, unknown>;
  return Boolean(
    rec.rowID ||
    rec.Patient_GDID ||
    rec.patient_gdid ||
    rec.GDID ||
    rec.gdid ||
    rec.PatientName ||
    rec.PatientFullName ||
    rec.PatientSurname ||
    rec.Deal_ID ||
    rec.deal_id ||
    rec.Sale_ID ||
    rec.InvoiceNumber ||
    rec.WorkOrderID ||
    rec.WorkorderID ||
    rec.Workorder_Id ||
    rec.WorkOrder_GDID ||
    rec.workOrder_GDID ||
    rec.WorkOrderGDID ||
    rec.SelectedTests ||
    rec.selectedTests ||
    rec.Tests ||
    rec.OrderStatus ||
    rec.orderStatus ||
    rec.ConsolidateBillNumber ||
    rec.ContactEmailID ||
    rec.ContactPhoneNumber ||
    rec.MobileNo ||
    rec.Phone ||
    rec.phone ||
    rec.email ||
    rec.Name ||
    rec.name ||
    rec.FullName ||
    rec.fullName ||
    rec.Network_GDID ||
    rec.network_gdid ||
    rec.NetworkRegistrationID ||
    rec.RegistrationID ||
    rec.registrationID ||
    rec.MedicalRegNumber ||
    rec.medicalRegNumber ||
    rec.MedRegNo ||
    rec.Specialization ||
    rec.specialization ||
    rec.Department ||
    rec.department ||
    rec.Organization ||
    rec.organization ||
    rec.OrganizationName ||
    rec.DoctorID ||
    rec.doctorId ||
    rec.DoctorName ||
    rec.doctorname ||
    rec.SlotDurationMinutes ||
    rec.SlotDuration ||
    rec.CapacityPerSlot ||
    rec.Weekday ||
    rec.StartTime ||
    rec.EndTime ||
    rec.Is_Active ||
    rec.LeadID ||
    rec.leadId ||
    rec.Lead_ID ||
    rec.CalledOn ||
    rec.Called_On ||
    rec.Sales_Representative ||
    rec.Owner ||
    rec.LastFollowUp ||
    rec.NextFollowUp ||
    rec.CallStatus ||
    rec.Stage ||
    rec.AppointmentDate ||
    rec.AppointmentType ||
    rec.ScheduledOn ||
    rec.VisitedTxID ||
    rec.AppReq_GDID ||
    rec.Message ||
    rec.message ||
    rec.MessageType ||
    rec.messageType ||
    rec.MessageStatus ||
    rec.messageStatus ||
    rec.SentOn ||
    rec.sentOn ||
    rec.TemplateName ||
    rec.templatename ||
    rec.TemplateType ||
    rec.templateType ||
    rec.TemplateID ||
    rec.templateid ||
    rec.CampPatientID ||
    rec.campPatientId ||
    rec.camppatientid ||
    rec.CampCode ||
    rec.campcode ||
    rec.Camp_GDID ||
    rec.camp_gdid ||
    rec.CampName ||
    rec.campname ||
    rec.InCharge ||
    rec.incharge ||
    rec.Venue ||
    rec.venue ||
    rec.DateFrom ||
    rec.datefrom ||
    rec.DateTo ||
    rec.dateto ||
    rec.Payment_GDID ||
    rec.payment_gdid ||
    rec.Party_GDID ||
    rec.party_gdid ||
    rec.PartyType ||
    rec.partyType ||
    rec.PaymentType ||
    rec.paymentType ||
    rec.PaymentStatus ||
    rec.paymentStatus ||
    rec.PaymentMode ||
    rec.paymentMode ||
    rec.AmountPaid ||
    rec.amountPaid ||
    rec.PartyOrganizationName ||
    rec.partyOrganizationName ||
    rec.GRNID ||
    rec.GRN_ID ||
    rec.grnId ||
    rec.BillNumber ||
    rec.billNumber ||
    rec.VendorName ||
    rec.vendorName ||
    rec.ReturnID ||
    rec.returnId ||
    rec.ReturnDate ||
    rec.returnDate ||
    rec.ReturnedBy ||
    rec.returnedBy
  );
}

/** Merge all known search bucket keys (namedata, gdiddata, emaildata, ipopdata, etc.). */
export function collectGlobalSearchRows(first: Record<string, unknown>): unknown[] {
  const rows: unknown[] = [];
  const entries = Object.entries(first);
  const matchedKeys = new Set<string>();

  // 1. Check known keys in GLOBAL_SEARCH_RESULT_KEYS or keys ending with 'data'
  for (const [key, val] of entries) {
    if (val === undefined || val === null || val === '') continue;
    const lowerKey = key.toLowerCase();

    if (SKIP_BUCKET_KEYS.has(lowerKey)) continue;

    const isKnownResultKey =
      GLOBAL_SEARCH_RESULT_KEYS.some((k) => k.toLowerCase() === lowerKey) ||
      lowerKey.endsWith('data');

    if (isKnownResultKey) {
      matchedKeys.add(key);
      const parsed = parseJsonArrayField(val);
      if (parsed.length > 0) {
        rows.push(...parsed);
      }
    }
  }

  // 2. Fallback: check any remaining unparsed JSON-string / array properties that contain objects
  if (rows.length === 0) {
    for (const [key, val] of entries) {
      if (matchedKeys.has(key)) continue;
      const lowerKey = key.toLowerCase();
      if (SKIP_BUCKET_KEYS.has(lowerKey)) continue;
      if (lowerKey === 'response' || lowerKey === 'status') continue;

      const parsed = parseJsonArrayField(val);
      if (parsed.length > 0 && typeof parsed[0] === 'object' && parsed[0] !== null) {
        rows.push(...parsed);
      }
    }
  }

  return rows;
}

/**
 * Universal extractor for global search workflow responses.
 * Handles nested JSON strings, multi-key buckets, object wrappers, and fallback row objects.
 */
export function extractGlobalSearchRawRows(data: unknown): unknown[] {
  if (!data) return [];

  const rawList: unknown[] = Array.isArray(data) ? data : [data];
  const allRows: unknown[] = [];

  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;

    const record = item as Record<string, unknown>;

    // 1. Try to extract from known buckets or any JSON-array / array properties
    const bucketRows = collectGlobalSearchRows(record);
    if (bucketRows.length > 0) {
      allRows.push(...bucketRows);
      continue;
    }

    // 2. Check if the object itself is a single row object
    if (isLikelyRowObject(record)) {
      allRows.push(record);
    }
  }

  return allRows;
}

