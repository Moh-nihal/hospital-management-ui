import { useState, useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { User, PlusCircle, Building2, FilePenLine, Users, Sparkles, X } from 'lucide-react';
import {
  Tabs as UiTabs,
  TabsList,
  TabsTrigger,
  TabsContent,
} from '@/components/ui/tabs';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Calendar } from '@/components/ui/calendar';
import { formatPatientAge } from '@/lib/patientAge';
import { cn } from '@/lib/utils';
import { postToWorkflow } from '@/lib/api';
import { SCHEDULING_APPOINTMENT_TYPE_OPTIONS } from '@/lib/appointmentTypes';
import {
  buildSchedulingPhoneSearchQueries,
  extractSavedPatientFromWorkflowResponse,
  parseKnowExactDobFromSchedulingRow,
  parsePatientGdidFromSchedulingRow,
  parsePatientsFromGetAllPatientsResponse,
  patientDetailString,
  patientDetailYesNo,
  pickPatientFromSearchList,
} from '@/lib/patientSchedulingDetails';
import { getDefaultScheduleTimeSlot } from '@/components/scheduling/ScheduleDateTimePicker';
import SelectSpecialistSheet, {
  type Network as SpecialistNetwork,
  type SchedulePayload as SpecialistSchedulePayload,
} from './SelectSpecialistSheet';

interface EditPatientFormProps {
  initialPhone?: string;
  editData?: Record<string, any> | null;
  /** When true, hides "Back to search" (e.g. opened from Patients list edit). */
  hideBackToSearch?: boolean;
  onBackToSearch: () => void;
  onClose: () => void;
  /** Called after a successful create/update so the parent can refetch (e.g. `fetchAllPatients`). */
  onPatientSaved?: () => void;
  /**
   * When set, Continue on the schedule step passes networks + payload to the parent and does not open
   * specialist selection inline — use so the parent can close the Patient Info sheet first.
   */
  onHandoffToSpecialistSelection?: (args: {
    myself: SpecialistNetwork | null;
    networks: SpecialistNetwork[];
    payload: SpecialistSchedulePayload;
  }) => void;
}

/** Estimated DOB from age when exact DOB is unknown (local calendar, noon). */
function computeEstimatedDobFromAge(ageNum: number, unit: 'Year' | 'Month' | 'Days'): Date {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  if (unit === 'Year') {
    d.setFullYear(d.getFullYear() - ageNum);
  } else if (unit === 'Month') {
    d.setMonth(d.getMonth() - ageNum);
  } else {
    d.setDate(d.getDate() - ageNum);
  }
  return d;
}

function formatDobDdMmYyyy(dt: Date): string {
  const dd = String(dt.getDate()).padStart(2, '0');
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const yyyy = dt.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

/** Empty is allowed; any non-empty value must match a normal email shape. */
function isOptionalEmailValid(value: string): boolean {
  const t = value.trim();
  if (!t) return true;
  // Practical pattern: local@domain.tld (rejects "asd", spaces, missing @, etc.)
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t);
}

function parseDobToDate(value: string): Date | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.includes('/')) {
    const parts = trimmed.split('/');
    if (parts.length !== 3) return null;
    const dd = parseInt(parts[0], 10);
    const mm = parseInt(parts[1], 10) - 1;
    const yyyy = parseInt(parts[2], 10);
    if (Number.isNaN(dd) || Number.isNaN(mm) || Number.isNaN(yyyy)) return null;
    const dt = new Date(yyyy, mm, dd, 12, 0, 0, 0);
    if (dt.getFullYear() !== yyyy || dt.getMonth() !== mm || dt.getDate() !== dd) return null;
    return dt;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [yyyy, mm, dd] = trimmed.split('-').map((p) => parseInt(p, 10));
    if (Number.isNaN(dd) || Number.isNaN(mm) || Number.isNaN(yyyy)) return null;
    const dt = new Date(yyyy, mm - 1, dd, 12, 0, 0, 0);
    if (dt.getFullYear() !== yyyy || dt.getMonth() !== mm - 1 || dt.getDate() !== dd) return null;
    return dt;
  }
  if (/^\d{2}-\d{2}-\d{4}$/.test(trimmed)) {
    const parts = trimmed.split('-');
    const dd = parseInt(parts[0], 10);
    const mm = parseInt(parts[1], 10) - 1;
    const yyyy = parseInt(parts[2], 10);
    if (Number.isNaN(dd) || Number.isNaN(mm) || Number.isNaN(yyyy)) return null;
    const dt = new Date(yyyy, mm, dd, 12, 0, 0, 0);
    if (dt.getFullYear() !== yyyy || dt.getMonth() !== mm || dt.getDate() !== dd) return null;
    return dt;
  }
  const iso = new Date(trimmed);
  if (Number.isNaN(iso.getTime())) return null;
  return iso;
}

/** API / display DOB (DD/MM/YYYY) → `YYYY-MM-DD` for `<input type="date">`. */
function dobToDateInputValue(dob: string): string {
  const parsed = parseDobToDate(dob);
  if (!parsed) return '';
  const yyyy = parsed.getFullYear();
  const mm = String(parsed.getMonth() + 1).padStart(2, '0');
  const dd = String(parsed.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/** Workflow field for “Do you know the patient's exact Date of birth”. */
const KNOW_EXACT_DOB_FIELD = 'KnowExactDOB';

function knowExactDobPayloadValue(know: 'yes' | 'no'): 'Yes' | 'No' {
  return know === 'yes' ? 'Yes' : 'No';
}

/** Date picker value (`YYYY-MM-DD`) or DD/MM/YYYY → API payload format DD/MM/YYYY. */
function dobToApiFormat(dob: string): string {
  const trimmed = dob.trim();
  if (!trimmed) return '';
  if (trimmed.includes('/')) return trimmed;
  const parsed = parseDobToDate(trimmed);
  if (parsed) return formatDobDdMmYyyy(parsed);
  return trimmed;
}

const SCHEDULING_WORKFLOW_ID = 'wf-patientscheduling';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

const EditPatientForm = ({
  initialPhone,
  editData,
  hideBackToSearch = false,
  onBackToSearch,
  onClose,
  onPatientSaved,
  onHandoffToSpecialistSelection,
}: EditPatientFormProps) => {
  const { toast } = useToast();
  const [isDirty, setIsDirty] = useState(false);
  const isPrefilling = useRef(false);

  const createDirtySetter = <T,>(rawSetter: React.Dispatch<React.SetStateAction<T>>) => {
    return (val: React.SetStateAction<T>) => {
      rawSetter(val);
      if (!isPrefilling.current) {
        setIsDirty(true);
      }
    };
  };

  // --- Personal ---
  const [title, rawSetTitle] = useState('');
  const setTitle = createDirtySetter(rawSetTitle);

  const [firstName, rawSetFirstName] = useState('');
  const setFirstName = createDirtySetter(rawSetFirstName);

  const [surname, rawSetSurname] = useState('');
  const setSurname = createDirtySetter(rawSetSurname);

  const [knowDob, rawSetKnowDob] = useState<'yes' | 'no'>('yes');
  const setKnowDob = createDirtySetter(rawSetKnowDob);

  /** Exact DOB (`YYYY-MM-DD`) when KnowExactDOB is Yes — date picker only. */
  const [exactDob, rawSetExactDob] = useState('');
  const setExactDob = createDirtySetter(rawSetExactDob);

  /** Approximate DOB (`DD/MM/YYYY`) when KnowExactDOB is No — optional text field. */
  const [approxDob, rawSetApproxDob] = useState('');
  const setApproxDob = createDirtySetter(rawSetApproxDob);

  const [age, rawSetAge] = useState('');
  const setAge = createDirtySetter(rawSetAge);

  const [ageMonths, rawSetAgeMonths] = useState('');
  const setAgeMonths = createDirtySetter(rawSetAgeMonths);

  const [ageDays, rawSetAgeDays] = useState('');
  const setAgeDays = createDirtySetter(rawSetAgeDays);

  const [ageIn, rawSetAgeIn] = useState<'Year' | 'Month' | 'Days'>('Year');
  const setAgeIn = createDirtySetter(rawSetAgeIn);

  // Auto-calculate age from DOB
  const calculateAgeFromDob = (dobValue: string) => {
    if (!dobValue) return;
    const endOfToday = new Date();
    endOfToday.setHours(23, 59, 59, 999);
    let birthDate: Date;

    // Handle both YYYY-MM-DD (date input) and DD/MM/YYYY (text input) formats
    if (dobValue.includes('/')) {
      const parts = dobValue.split('/');
      if (parts.length !== 3) return;
      birthDate = new Date(parseInt(parts[2]), parseInt(parts[1]) - 1, parseInt(parts[0]));
    } else {
      birthDate = new Date(dobValue);
    }

    if (isNaN(birthDate.getTime()) || birthDate > endOfToday) return;

    const today = new Date();

    let years = today.getFullYear() - birthDate.getFullYear();
    let months = today.getMonth() - birthDate.getMonth();
    let days = today.getDate() - birthDate.getDate();

    if (days < 0) {
      months--;
      const prevMonth = new Date(today.getFullYear(), today.getMonth(), 0);
      days += prevMonth.getDate();
    }
    if (months < 0) {
      years--;
      months += 12;
    }

    setAge(String(years));
    setAgeMonths(String(months));
    setAgeDays(String(days));
  };

  const handleExactDobChange = (value: string) => {
    setExactDob(value);
    if (value.trim()) calculateAgeFromDob(value);
  };

  const handleApproxDobChange = (value: string) => {
    setApproxDob(value);
    if (value.trim()) calculateAgeFromDob(value);
  };

  const handleKnowDobChange = (next: 'yes' | 'no') => {
    if (next === knowDob) return;
    if (next === 'no') {
      setApproxDob('');
      setKnowDob('no');
      return;
    }
    setKnowDob('yes');
    if (exactDob.trim()) {
      calculateAgeFromDob(exactDob);
    } else {
      setAge('');
      setAgeMonths('');
      setAgeDays('');
    }
  };

  const [email, rawSetEmail] = useState('');
  const setEmail = createDirtySetter(rawSetEmail);

  const [gender, rawSetGender] = useState('');
  const setGender = createDirtySetter(rawSetGender);

  const [bloodGroup, rawSetBloodGroup] = useState('');
  const setBloodGroup = createDirtySetter(rawSetBloodGroup);

  const [phone, setPhone] = useState(initialPhone || '');
  const [countryCode, setCountryCode] = useState('91');

  const [additionalPatientId, rawSetAdditionalPatientId] = useState('');
  const setAdditionalPatientId = createDirtySetter(rawSetAdditionalPatientId);

  const [nationalIdNumber, rawSetNationalIdNumber] = useState('');
  const setNationalIdNumber = createDirtySetter(rawSetNationalIdNumber);

  const [rowID, setRowID] = useState('');
  const [patientGDID, setPatientGDID] = useState<number | null>(null);
  const [resolvingPatientId, setResolvingPatientId] = useState(false);
  /** True after a successful create so Schedule stays available even if GDID resolves late. */
  const [scheduleEnabledAfterSave, setScheduleEnabledAfterSave] = useState(false);
  const isEditMode = Boolean(editData) || (patientGDID != null && patientGDID > 0) || scheduleEnabledAfterSave;
  const canSchedule = patientGDID != null && patientGDID > 0;
  const showScheduleButton = canSchedule || scheduleEnabledAfterSave;

  const lookupPatientGdidByPhone = async (): Promise<{
    patientGdid: number | null;
    rowId: string;
  }> => {
    if (!phone.trim()) return { patientGdid: null, rowId: '' };

    const queries = buildSchedulingPhoneSearchQueries(phone, countryCode, initialPhone);
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt > 0) await sleep(500);
      for (const phoneQuery of queries) {
        try {
          const { data: searchData } = await postToWorkflow<unknown>(SCHEDULING_WORKFLOW_ID, {
            action: 'getAllPatients',
            phone: phoneQuery,
          });
          const patients = parsePatientsFromGetAllPatientsResponse(searchData);
          const picked = pickPatientFromSearchList(patients, firstName, surname);
          if (picked.patientGdid) return picked;
        } catch {
          /* try next query */
        }
      }
    }
    return { patientGdid: null, rowId: '' };
  };

  const resetScheduleToNow = () => {
    const now = new Date();
    setScheduleDate(now);
    setScheduleTime(getDefaultScheduleTimeSlot(now));
  };

  const openScheduleOverlay = async () => {
    const validationError = validateMandatoryFields();
    if (validationError) {
      setActiveFormTab('personal');
      const isEmailMsg =
        validationError.includes('Email ID') || validationError.includes('emergency contact email');
      toast({
        title: isEmailMsg ? 'Invalid email' : 'Required fields',
        description: validationError,
        variant: 'destructive',
      });
      return;
    }

    if (patientGDID != null && patientGDID > 0) {
      resetScheduleToNow();
      setShowScheduleOverlay(true);
      return;
    }
    setResolvingPatientId(true);
    try {
      const looked = await lookupPatientGdidByPhone();
      if (looked.patientGdid) {
        setPatientGDID(looked.patientGdid);
        if (looked.rowId) setRowID(looked.rowId);
        resetScheduleToNow();
        setShowScheduleOverlay(true);
        return;
      }
      toast({
        title: 'Could not open scheduling',
        description: 'Patient was saved but the system id is not available yet. Try again in a moment.',
        variant: 'destructive',
      });
    } finally {
      setResolvingPatientId(false);
    }
  };

  // --- Medical ---
  const [medicalInfo, rawSetMedicalInfo] = useState<Record<string, string>>({
    Allergic: 'No', 'Kidney Disease': 'No', Pregnant: 'No',
    'High Blood Pressure': 'No', Asthma: 'No', 'Breast feeding': 'No', Diabetes: 'No',
  });
  const setMedicalInfo = createDirtySetter(rawSetMedicalInfo);

  const [medicalOther, rawSetMedicalOther] = useState('');
  const setMedicalOther = createDirtySetter(rawSetMedicalOther);

  // --- Insurance ---
  const [insuranceFunder, rawSetInsuranceFunder] = useState('');
  const setInsuranceFunder = createDirtySetter(rawSetInsuranceFunder);

  const [schemeName, rawSetSchemeName] = useState('');
  const setSchemeName = createDirtySetter(rawSetSchemeName);

  const [policyNumber, rawSetPolicyNumber] = useState('');
  const setPolicyNumber = createDirtySetter(rawSetPolicyNumber);

  const [policyHolderName, rawSetPolicyHolderName] = useState('');
  const setPolicyHolderName = createDirtySetter(rawSetPolicyHolderName);

  const [relationshipToPolicyHolder, rawSetRelationshipToPolicyHolder] = useState('');
  const setRelationshipToPolicyHolder = createDirtySetter(rawSetRelationshipToPolicyHolder);

  const [memberId, rawSetMemberId] = useState('');
  const setMemberId = createDirtySetter(rawSetMemberId);

  const [effectiveDate, rawSetEffectiveDate] = useState('');
  const setEffectiveDate = createDirtySetter(rawSetEffectiveDate);

  const [expiryDate, rawSetExpiryDate] = useState('');
  const setExpiryDate = createDirtySetter(rawSetExpiryDate);

  const [coverageStartDate, rawSetCoverageStartDate] = useState('');
  const setCoverageStartDate = createDirtySetter(rawSetCoverageStartDate);

  const [coverageEndDate, rawSetCoverageEndDate] = useState('');
  const setCoverageEndDate = createDirtySetter(rawSetCoverageEndDate);

  // --- Other ---
  const [addressLine1, rawSetAddressLine1] = useState('');
  const setAddressLine1 = createDirtySetter(rawSetAddressLine1);

  const [addressLine2, rawSetAddressLine2] = useState('');
  const setAddressLine2 = createDirtySetter(rawSetAddressLine2);

  const [addressLine3, rawSetAddressLine3] = useState('');
  const setAddressLine3 = createDirtySetter(rawSetAddressLine3);

  const [country, rawSetCountry] = useState('');
  const setCountry = createDirtySetter(rawSetCountry);

  const [stateProvince, rawSetStateProvince] = useState('');
  const setStateProvince = createDirtySetter(rawSetStateProvince);

  const [cityRegion, rawSetCityRegion] = useState('');
  const setCityRegion = createDirtySetter(rawSetCityRegion);

  const [zip, rawSetZip] = useState('');
  const setZip = createDirtySetter(rawSetZip);

  const [emergencyName, rawSetEmergencyName] = useState('');
  const setEmergencyName = createDirtySetter(rawSetEmergencyName);

  const [emergencyRelationship, rawSetEmergencyRelationship] = useState('');
  const setEmergencyRelationship = createDirtySetter(rawSetEmergencyRelationship);

  const [emergencyContact, rawSetEmergencyContact] = useState('');
  const setEmergencyContact = createDirtySetter(rawSetEmergencyContact);

  const [emergencyEmail, rawSetEmergencyEmail] = useState('');
  const setEmergencyEmail = createDirtySetter(rawSetEmergencyEmail);

  const [maritalStatus, rawSetMaritalStatus] = useState('');
  const setMaritalStatus = createDirtySetter(rawSetMaritalStatus);

  const [occupation, rawSetOccupation] = useState('');
  const setOccupation = createDirtySetter(rawSetOccupation);

  const [language, rawSetLanguage] = useState('');
  const setLanguage = createDirtySetter(rawSetLanguage);

  // --- Referral ---
  const [referralSource, rawSetReferralSource] = useState('No Referral');
  const setReferralSource = createDirtySetter(rawSetReferralSource);

  // Pre-fill form from editData when in edit mode
  useEffect(() => {
    setIsAutoGenEmail(false);
    if (!editData) return;
    isPrefilling.current = true;
    setTitle(patientDetailString(editData, 'Title'));
    setFirstName(patientDetailString(editData, 'PatientName', 'Name'));
    setSurname(patientDetailString(editData, 'PatientSurname', 'Surname'));
    setGender(patientDetailString(editData, 'Gender'));
    setBloodGroup(patientDetailString(editData, 'BloodGroup'));
    setPhone(patientDetailString(editData, 'ContactPhoneNumber') || initialPhone || '');
    setCountryCode(patientDetailString(editData, 'CountryCode') || '91');
    setEmail(patientDetailString(editData, 'ContactEmailID'));
    setAdditionalPatientId(patientDetailString(editData, 'Patient_ID'));
    setNationalIdNumber(patientDetailString(editData, 'NationalIDNumber'));
    setRowID(patientDetailString(editData, 'rowID', 'RowID'));
    setPatientGDID(parsePatientGdidFromSchedulingRow(editData));

    // DOB / exact-DOB flag
    const editDob = patientDetailString(editData, 'DOB');
    const knowExact = parseKnowExactDobFromSchedulingRow(editData);
    if (knowExact === 'no') {
      setKnowDob('no');
      setExactDob('');
      if (editDob) {
        setApproxDob(dobToApiFormat(editDob) || editDob);
        calculateAgeFromDob(editDob);
      } else {
        setApproxDob('');
      }
    } else {
      setKnowDob('yes');
      setApproxDob('');
      if (editDob) {
        setExactDob(dobToDateInputValue(editDob));
        calculateAgeFromDob(editDob);
      } else {
        setExactDob('');
      }
    }
    const editAge = editData.Age ?? editData.age;
    setAge(editAge != null && String(editAge).trim() !== '' ? String(editAge) : '');
    const editMonth = editData.Month ?? editData.month;
    setAgeMonths(editMonth != null && String(editMonth).trim() !== '' ? String(editMonth) : '');
    const editDays = editData.Days ?? editData.days;
    setAgeDays(editDays != null && String(editDays).trim() !== '' ? String(editDays) : '');
    const editAgeType = patientDetailString(editData, 'AgeType');
    if (editAgeType === 'Month' || editAgeType === 'Days' || editAgeType === 'Year') {
      setAgeIn(editAgeType);
    }

    // Medical
    setMedicalInfo({
      Allergic: patientDetailYesNo(editData, 'Allergic'),
      'Kidney Disease': patientDetailYesNo(editData, 'KidneyDisease'),
      Pregnant: patientDetailYesNo(editData, 'Pregnant'),
      'High Blood Pressure': patientDetailYesNo(editData, 'HighBloodPressure'),
      Asthma: patientDetailYesNo(editData, 'Asthma'),
      'Breast feeding': patientDetailYesNo(editData, 'Breastfeeding'),
      Diabetes: patientDetailYesNo(editData, 'Diabetes'),
    });
    setMedicalOther(patientDetailString(editData, 'OtherMedical'));

    // Insurance
    setInsuranceFunder(patientDetailString(editData, 'InsuranceOrganization'));
    setSchemeName(patientDetailString(editData, 'MedicalAidSchemeName'));
    setPolicyNumber(patientDetailString(editData, 'MedicalAidNumber'));
    setPolicyHolderName(patientDetailString(editData, 'PolicyHolderName'));
    setRelationshipToPolicyHolder(patientDetailString(editData, 'RelationshipToPolicyHolder'));
    setMemberId(patientDetailString(editData, 'MedicalAidMemberID'));
    setEffectiveDate(patientDetailString(editData, 'MedicalAidEffectiveDate'));
    setExpiryDate(patientDetailString(editData, 'MedicalAidExpiryDate'));
    setCoverageStartDate(patientDetailString(editData, 'MedicalAidCoverageStartDate'));
    setCoverageEndDate(patientDetailString(editData, 'MedicalAidCoverageEndDate'));

    // Address
    setAddressLine1(patientDetailString(editData, 'AddressLine1'));
    setAddressLine2(patientDetailString(editData, 'AddressLine2'));
    setAddressLine3(patientDetailString(editData, 'AddressLine3'));
    setCountry(patientDetailString(editData, 'Country'));
    setStateProvince(patientDetailString(editData, 'State'));
    setCityRegion(patientDetailString(editData, 'Region'));
    setZip(patientDetailString(editData, 'ZipCode'));

    // Emergency
    setEmergencyName(patientDetailString(editData, 'EmergencyFullName'));
    setEmergencyRelationship(patientDetailString(editData, 'EmergencyRelationship'));
    setEmergencyContact(patientDetailString(editData, 'EmergencyPhoneNumber'));
    setEmergencyEmail(patientDetailString(editData, 'EmergencyEmailAddress'));

    // Additional
    setMaritalStatus(patientDetailString(editData, 'MaritalStatus'));
    setOccupation(patientDetailString(editData, 'Occupation'));
    setLanguage(patientDetailString(editData, 'Language'));

    // Referral
    setReferralSource(
      patientDetailString(editData, 'ExistingDocOrNot', 'ExistingDoctorOrNot') || 'No Referral',
    );
    isPrefilling.current = false;
    setIsDirty(false);
  }, [editData]);

  // --- Saving ---
  const [saving, setSaving] = useState(false);
  const [activeFormTab, setActiveFormTab] = useState('personal');

  // --- Schedule Overlay ---
  const [showScheduleOverlay, setShowScheduleOverlay] = useState(false);
  const [isDateTimeDialogOpen, setIsDateTimeDialogOpen] = useState(false);
  const [scheduleDate, setScheduleDate] = useState<Date | undefined>(new Date());
  const [scheduleTime, setScheduleTime] = useState(() => getDefaultScheduleTimeSlot());
  const [appointmentType, setAppointmentType] = useState('');
  const [clinicalInfo, setClinicalInfo] = useState('');
  const [whatsappNotification, setWhatsappNotification] = useState(true);

  // --- Network Selection / Specialist Sheet ---
  const [loadingNetworks, setLoadingNetworks] = useState(false);
  const [showSpecialistSheet, setShowSpecialistSheet] = useState(false);
  const [myselfNetwork, setMyselfNetwork] = useState<{ Network_GDID: number; Title: string; Name: string; Surname: string; Bio: string; Specialization: string } | null>(null);
  const [networksList, setNetworksList] = useState<{ Network_GDID: number; Title: string; Name: string; Surname: string; Bio: string; Specialization: string }[]>([]);

  const timeSlots = [
    '9:00 AM', '9:30 AM', '10:00 AM', '10:30 AM', '11:00 AM', '11:30 AM',
    '12:00 PM', '12:30 PM', '1:00 PM', '1:30 PM', '2:00 PM', '2:30 PM',
    '3:00 PM', '3:30 PM', '4:00 PM', '4:30 PM', '5:00 PM', '5:30 PM',
    '6:00 PM', '6:30 PM', '7:00 PM', '7:30 PM', '8:00 PM', '8:30 PM',
  ];

  const formatScheduleDate = (date?: Date) => {
    if (!date) return '';
    return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  };

  const displayScheduleDateTime = scheduleDate && scheduleTime
    ? `${formatScheduleDate(scheduleDate)} ${scheduleTime}`
    : '';

  const hasScheduleDateTime = Boolean(scheduleDate && scheduleTime.trim());
  const hasClinicalInfo = clinicalInfo.trim().length > 0;
  const hasAppointmentType = appointmentType.trim().length > 0;
  const canContinueSchedule =
    hasScheduleDateTime && hasClinicalInfo && hasAppointmentType;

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
      let parsedMyself: { Network_GDID: number; Title: string; Name: string; Surname: string; Bio: string; Specialization: string } | null = null;
      let parsedNetworks: { Network_GDID: number; Title: string; Name: string; Surname: string; Bio: string; Specialization: string }[] = [];
      if (data && Array.isArray(data) && data.length > 0) {
        const myselfStr = data[0]?.Myself;
        if (myselfStr && typeof myselfStr === 'string') {
          try {
            const parsed = JSON.parse(myselfStr);
            if (Array.isArray(parsed) && parsed.length > 0) {
              parsedMyself = parsed[0];
            }
          } catch (e) { console.error('Error parsing Myself', e); }
        }
        const networksStr = data[0]?.Networks;
        if (networksStr && typeof networksStr === 'string') {
          try {
            const parsed = JSON.parse(networksStr);
            if (Array.isArray(parsed)) {
              parsedNetworks = parsed;
            }
          } catch (e) { console.error('Error parsing Networks', e); }
        }
      }
      setMyselfNetwork(parsedMyself);
      setNetworksList(parsedNetworks);
      const payload = buildSchedulePayload();
      if (onHandoffToSpecialistSelection) {
        onHandoffToSpecialistSelection({
          myself: parsedMyself,
          networks: parsedNetworks,
          payload,
        });
        setShowScheduleOverlay(false);
        return;
      }
      setShowSpecialistSheet(true);
    } catch (err) {
      console.error('Error fetching networks', err);
    } finally {
      setLoadingNetworks(false);
    }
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

  const buildSchedulePayload = () => {
    const dateStr = scheduleDate
      ? `${String(scheduleDate.getDate()).padStart(2, '0')}-${String(scheduleDate.getMonth() + 1).padStart(2, '0')}-${scheduleDate.getFullYear()}`
      : '';
    const timeStr = scheduleTime ? to24h(scheduleTime) : '';

    return {
      scheduledon: `${dateStr} ${timeStr}`.trim(),
      details: clinicalInfo,
      appointmenttype: appointmentType,
      patientgdid: Number(patientGDID) || 0,
      whatsappalert: whatsappNotification ? '1' : '',
    };
  };

  const renderAgeDisplay = (): string =>
    formatPatientAge(
      {
        ageType: knowDob === 'no' ? ageIn : 'Year',
        age,
        month: ageMonths,
        days: ageDays,
      },
      'short',
    );

  /** Validates fields marked required on the Personal tab before save. */
  const validateMandatoryFields = (): string | null => {
    if (!title.trim()) {
      return 'Please select a title.';
    }
    if (!firstName.trim()) {
      return 'Please enter first name.';
    }
    if (!gender.trim()) {
      return 'Please select gender.';
    }
    const endOfToday = new Date();
    endOfToday.setHours(23, 59, 59, 999);

    if (knowDob === 'yes') {
      if (!exactDob.trim()) {
        return 'Please enter date of birth.';
      }
      const parsed = parseDobToDate(exactDob);
      if (!parsed || parsed > endOfToday) {
        return 'Please enter a valid date of birth (not in the future).';
      }
    } else {
      const ageNum = Number(age.trim());
      const hasValidAge = age.trim() !== '' && !Number.isNaN(ageNum) && ageNum >= 0;
      if (!hasValidAge) {
        return 'Please enter age.';
      }
      const est = computeEstimatedDobFromAge(ageNum, ageIn);
      if (est > endOfToday) {
        return 'Please enter a valid age.';
      }
      if (approxDob.trim()) {
        const parsed = parseDobToDate(approxDob);
        if (!parsed || Number.isNaN(parsed.getTime()) || parsed > endOfToday) {
          return 'Please enter a valid approximate date of birth (DD/MM/YYYY).';
        }
      }
    }
    if (!isOptionalEmailValid(email)) {
      return 'Please enter a valid Email ID, or leave it blank.';
    }
    if (!isOptionalEmailValid(emergencyEmail)) {
      return 'Please enter a valid emergency contact email, or leave it blank.';
    }
    return null;
  };

  const handleSave = async () => {
    const validationError = validateMandatoryFields();
    if (validationError) {
      setActiveFormTab('personal');
      const isEmailMsg =
        validationError.includes('Email ID') || validationError.includes('emergency contact email');
      toast({
        title: isEmailMsg ? 'Invalid email' : 'Required fields',
        description: validationError,
        variant: 'destructive',
      });
      return;
    }

    setSaving(true);
    try {
      const resolveDobForPayload = (): string => {
        if (knowDob === 'yes') {
          return dobToApiFormat(exactDob);
        }
        const ageNum = Number(age.trim());
        const hasValidAge = age.trim() !== '' && !Number.isNaN(ageNum) && ageNum >= 0;
        if (hasValidAge) {
          return formatDobDdMmYyyy(computeEstimatedDobFromAge(ageNum, ageIn));
        }
        return dobToApiFormat(approxDob);
      };

      const isUpdateSave =
        isEditMode || Boolean(rowID.trim()) || (patientGDID != null && patientGDID > 0);

      const resolvedPatientGdid =
        patientGDID != null && patientGDID > 0
          ? patientGDID
          : isEditMode && editData
            ? parsePatientGdidFromSchedulingRow(editData)
            : null;

      if (isUpdateSave && !resolvedPatientGdid) {
        setSaving(false);
        toast({
          title: 'Patient ID missing',
          description: 'Could not determine Patient_GDID for this update. Reload the patient and try again.',
          variant: 'destructive',
        });
        return;
      }

      const payload: Record<string, any> = {
        action: isUpdateSave ? 'editPatientDetails' : 'addNewPatient',
        // Personal
        Title: title,
        PatientName: firstName,
        PatientSurname: surname,
        Patient_ID: additionalPatientId,
        NationalIDNumber: nationalIdNumber,
        ContactEmailID: email,
        DOB: resolveDobForPayload(),
        [KNOW_EXACT_DOB_FIELD]: knowExactDobPayloadValue(knowDob),
        ContactPhoneNumber: phone,
        CountryCode: countryCode,
        Gender: gender,
        Age: age || '0',
        AgeType: knowDob === 'yes' ? 'Year' : ageIn,
        Month: knowDob === 'no' && ageIn === 'Month' ? age : (ageMonths || '0'),
        Days: knowDob === 'no' && ageIn === 'Days' ? age : (ageDays || '0'),
        // Medical
        Allergic: medicalInfo['Allergic'] === 'Yes' ? 'Yes' : '',
        KidneyDisease: medicalInfo['Kidney Disease'] === 'Yes' ? 'Yes' : '',
        Pregnant: medicalInfo['Pregnant'] === 'Yes' ? 'Yes' : '',
        HighBloodPressure: medicalInfo['High Blood Pressure'] === 'Yes' ? 'Yes' : '',
        Asthma: medicalInfo['Asthma'] === 'Yes' ? 'Yes' : '',
        Breastfeeding: medicalInfo['Breast feeding'] === 'Yes' ? 'Yes' : '',
        Diabetes: medicalInfo['Diabetes'] === 'Yes' ? 'Yes' : '',
        OtherMedical: medicalOther,
        BloodGroup: bloodGroup,
        // Insurance
        InsuranceOrganization: insuranceFunder,
        MedicalAidSchemeName: schemeName,
        MedicalAidNumber: policyNumber,
        PolicyHolderName: policyHolderName,
        RelationshipToPolicyHolder: relationshipToPolicyHolder,
        MedicalAidMemberID: memberId,
        MedicalAidEffectiveDate: effectiveDate,
        MedicalAidExpiryDate: expiryDate,
        MedicalAidCoverageStartDate: coverageStartDate,
        MedicalAidCoverageEndDate: coverageEndDate,
        // Address
        AddressLine1: addressLine1,
        AddressLine2: addressLine2,
        AddressLine3: addressLine3,
        Country: country,
        State: stateProvince,
        Region: cityRegion,
        ZipCode: zip,
        // Emergency Contact
        EmergencyFullName: emergencyName,
        EmergencyRelationship: emergencyRelationship,
        EmergencyPhoneNumber: emergencyContact,
        EmergencyEmailAddress: emergencyEmail,
        // Additional Details
        MaritalStatus: maritalStatus,
        Occupation: occupation,
        Language: language,
        // Referral
        ExistingDoctorOrNot: referralSource,
        ExistingDoctorList: '',
        RefferedBy_NetworkTitle: '',
        RefferedBy_Initials: '',
        RefferedBy_PracticeNo: '',
        RefferedBy_NetworkName: '',
        RefferedBy_MobileNumber: '',
        RefferedBy_PracticePhoneNumber: '',
        RefferedBy_NetworkSurname: '',
        RefferedBy_EmailAddress: '',
        RefferedBy_Bio: '',
        RefferedBy_Specialization: '',
        RefferedBy_Country: '',
        RefferedBy_AddressLine1: '',
        RefferedBy_AddressLine2: '',
        RefferedBy_AddressLine3: '',
        RefferedBy_SelfPracticerFlag: 'Yes',
        RefferedBy_OrganisationList: '',
        RefferedBy_Region: '',
        RefferedBy_State: '',
        ReferralNotes: '',
        ButtonType: isUpdateSave ? 'Update' : 'Save',
      };

      if (rowID.trim()) {
        payload.rowID = rowID.trim();
      }
      if (resolvedPatientGdid) {
        payload.Patient_GDID = resolvedPatientGdid;
      }

      const { data, error } = await postToWorkflow<unknown>(SCHEDULING_WORKFLOW_ID, payload);
      if (error) {
        console.error('Error adding patient:', error);
        toast({
          title: 'Could not save patient',
          description: typeof error === 'string' ? error : 'Please try again.',
          variant: 'destructive',
        });
      } else {
        let resolvedGdid: number | null = null;
        let resolvedRowId = '';

        const saved = extractSavedPatientFromWorkflowResponse(data);
        resolvedGdid = saved.patientGdid;
        resolvedRowId = saved.rowId;

        if (!resolvedGdid && phone.trim()) {
          const looked = await lookupPatientGdidByPhone();
          resolvedGdid = looked.patientGdid;
          if (looked.rowId) resolvedRowId = looked.rowId;
        }

        if (resolvedGdid) setPatientGDID(resolvedGdid);
        if (resolvedRowId) setRowID(resolvedRowId);
        if (!isUpdateSave) setScheduleEnabledAfterSave(true);
        setIsDirty(false);

        toast({
          title: isUpdateSave ? 'Patient updated' : 'Patient saved',
          description: resolvedGdid
            ? 'You can schedule an appointment now.'
            : 'Your changes have been submitted.',
        });
        onPatientSaved?.();
      }
    } catch (err) {
      console.error('Error adding patient:', err);
      toast({
        title: 'Could not save patient',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'destructive',
      });
    } finally {
      setSaving(false);
    }
  };

  const inputClass = "w-full rounded-md border border-slate-400 bg-white px-3 py-2 text-sm transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15";
  const readOnlyClass = "w-full rounded-md border border-slate-400 bg-slate-100 px-3 py-2 text-sm cursor-not-allowed";
  const labelClass = "block text-xs font-medium text-muted-foreground mb-1";

  /** Auto-generate email from phone number as phonenumber@example.com */
  const [isAutoGenEmail, setIsAutoGenEmail] = useState(false);

  const handleAutoGenEmail = () => {
    const trimmedPhone = phone.trim();
    if (!trimmedPhone || !/^\d{5,}$/.test(trimmedPhone)) {
      toast({
        title: 'Phone number required',
        description: 'Please enter a valid phone number in the Phone Number field before auto-generating an email.',
        variant: 'destructive',
      });
      return;
    }
    setEmail(`${trimmedPhone}@example.com`);
    setIsAutoGenEmail(true);
  };

  const handleCancelAutoGenEmail = () => {
    setEmail('');
    setIsAutoGenEmail(false);
  };

  return (
    <div className="flex h-full flex-col">
      {!hideBackToSearch ? (
        <div className="flex justify-between items-center">
          <button
            type="button"
            className="text-xs text-muted-foreground hover:text-foreground"
            onClick={onBackToSearch}
          >
            &larr; Back to search
          </button>
        </div>
      ) : null}

      <UiTabs
        value={activeFormTab}
        onValueChange={setActiveFormTab}
        className={cn('flex-1 overflow-y-auto space-y-4', hideBackToSearch ? 'mt-0' : 'mt-4')}
      >
        <TabsList className="w-full flex justify-start md:justify-center gap-4 md:gap-8 border-b border-border bg-transparent h-auto rounded-none px-2 md:px-4 mb-4">
          <TabsTrigger value="personal" className="inline-flex items-center gap-1.5 px-3 py-2 text-xs md:text-sm rounded-none data-[state=active]:border-b-2 data-[state=active]:border-pink-500 data-[state=active]:text-foreground">
            <User className="h-3.5 w-3.5 md:h-4 md:w-4" />
            <span>Personal</span>
          </TabsTrigger>
          <TabsTrigger value="medical" className="inline-flex items-center gap-1.5 px-3 py-2 text-xs md:text-sm rounded-none data-[state=active]:border-b-2 data-[state=active]:border-pink-500 data-[state=active]:text-foreground">
            <PlusCircle className="h-3.5 w-3.5 md:h-4 md:w-4" />
            <span>Medical</span>
          </TabsTrigger>
          <TabsTrigger value="insurance" className="inline-flex items-center gap-1.5 px-3 py-2 text-xs md:text-sm rounded-none data-[state=active]:border-b-2 data-[state=active]:border-pink-500 data-[state=active]:text-foreground">
            <Building2 className="h-3.5 w-3.5 md:h-4 md:w-4" />
            <span>Insurance</span>
          </TabsTrigger>
          <TabsTrigger value="other" className="inline-flex items-center gap-1.5 px-3 py-2 text-xs md:text-sm rounded-none data-[state=active]:border-b-2 data-[state=active]:border-pink-500 data-[state=active]:text-foreground">
            <FilePenLine className="h-3.5 w-3.5 md:h-4 md:w-4" />
            <span>Other</span>
          </TabsTrigger>
          <TabsTrigger value="referral" className="inline-flex items-center gap-1.5 px-3 py-2 text-xs md:text-sm rounded-none data-[state=active]:border-b-2 data-[state=active]:border-pink-500 data-[state=active]:text-foreground">
            <Users className="h-3.5 w-3.5 md:h-4 md:w-4" />
            <span>Referral</span>
          </TabsTrigger>
        </TabsList>

        {/* ─── Personal ─── */}
        <TabsContent value="personal" className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className={labelClass}>Title<span className="text-destructive">*</span></label>
              {isEditMode ? (
                <input className={readOnlyClass} value={title} readOnly />
              ) : (
                <select className={inputClass} value={title} onChange={(e) => {
                  const selectedTitle = e.target.value;
                  setTitle(selectedTitle);
                  if (['Mr', 'Master'].includes(selectedTitle)) {
                    setGender('Male');
                  } else if (['Mrs', 'Miss', 'Ms', 'Kumari'].includes(selectedTitle)) {
                    setGender('Female');
                  }
                }}>
                  <option value="">Select</option>
                  <option value="Mr">Mr</option>
                  <option value="Mrs">Mrs</option>
                  <option value="Miss">Miss</option>
                  <option value="Ms">Ms</option>
                  <option value="Master">Master</option>
                  <option value="Kumari">Kumari</option>
                  <option value="Dr">Dr</option>
                  <option value="Baby of">Baby of</option>
                </select>
              )}
            </div>
            <div>
              <label className={labelClass}>First Name<span className="text-destructive">*</span></label>
              <input className={isEditMode ? readOnlyClass : inputClass} value={firstName} onChange={(e) => setFirstName(e.target.value)} readOnly={isEditMode} />
            </div>
            <div>
              <label className={labelClass}>Surname</label>
              <input className={isEditMode ? readOnlyClass : inputClass} value={surname} onChange={(e) => setSurname(e.target.value)} readOnly={isEditMode} />
            </div>
          </div>

          {/* DOB toggle */}
          <div className="space-y-2">
            <p className="text-xs font-medium text-muted-foreground">
              Do you know the patient&apos;s exact Date of birth
            </p>
            <div className="flex gap-6 text-xs text-muted-foreground">
              <label className="flex items-center gap-1">
                <input
                  type="radio"
                  name="knowDob"
                  className="h-3 w-3"
                  checked={knowDob === 'yes'}
                  onChange={() => handleKnowDobChange('yes')}
                />
                <span>Yes</span>
              </label>
              <label className="flex items-center gap-1">
                <input
                  type="radio"
                  name="knowDob"
                  className="h-3 w-3"
                  checked={knowDob === 'no'}
                  onChange={() => handleKnowDobChange('no')}
                />
                <span>No</span>
              </label>
            </div>
          </div>

          {/* Main Grid for DOB, Age, and all subsequent Personal details */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {knowDob === 'yes' ? (
              <>
                <div>
                  <label className={labelClass}>Date of birth<span className="text-destructive">*</span></label>
                  <input className={inputClass} type="date" value={exactDob} onChange={(e) => handleExactDobChange(e.target.value)} />
                </div>
                {exactDob ? (
                  <div>
                    <label className={labelClass}>Age</label>
                    <input className={readOnlyClass} value={renderAgeDisplay()} readOnly />
                  </div>
                ) : null}
              </>
            ) : (
              <>
                <div>
                  <label className={labelClass}>
                    Date of birth
                    <span className="font-normal text-muted-foreground"> (optional if age is entered)</span>
                  </label>
                  <input
                    className={inputClass}
                    placeholder="DD/MM/YYYY"
                    value={approxDob}
                    onChange={(e) => handleApproxDobChange(e.target.value)}
                  />
                </div>
                <div>
                  <label className={labelClass}>Age<span className="text-destructive">*</span></label>
                  <input
                    className={inputClass}
                    type="number"
                    min="0"
                    value={age}
                    onChange={(e) => {
                      const v = e.target.value;
                      setAge(v);
                      setAgeMonths('');
                      setAgeDays('');
                    }}
                  />
                </div>
                <div className="md:col-span-2">
                  <label className={labelClass}>Age in</label>
                  <div className="flex gap-6 text-xs text-muted-foreground mt-1">
                    {(['Year', 'Month', 'Days'] as const).map((unit) => (
                      <label key={unit} className="flex items-center gap-1">
                        <input
                          type="radio"
                          name="ageIn"
                          className="h-3 w-3"
                          checked={ageIn === unit}
                          onChange={() => {
                            setAgeIn(unit);
                            setAgeMonths('');
                            setAgeDays('');
                          }}
                        />
                        <span>{unit}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </>
            )}

            <div>
              <label className={labelClass}>Email ID</label>
              <input className={inputClass} type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div>
              <label className={labelClass}>Gender<span className="text-destructive">*</span></label>
              <select className={inputClass} value={gender} onChange={(e) => setGender(e.target.value)}>
                <option value="">Select</option>
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Blood Group</label>
              <select className={inputClass} value={bloodGroup} onChange={(e) => setBloodGroup(e.target.value)}>
                <option value="">Select</option>
                <option value="A+">A+</option>
                <option value="A-">A-</option>
                <option value="B+">B+</option>
                <option value="B-">B-</option>
                <option value="AB+">AB+</option>
                <option value="AB-">AB-</option>
                <option value="O+">O+</option>
                <option value="O-">O-</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Phone Number</label>
              <input className={readOnlyClass} value={phone} readOnly />
            </div>
            <div>
              <label className={labelClass}>Country Code</label>
              <input className={readOnlyClass} value={countryCode} readOnly />
            </div>
            <div>
              <label className={labelClass}>Additional Patient ID</label>
              <input className={inputClass} value={additionalPatientId} onChange={(e) => setAdditionalPatientId(e.target.value)} />
            </div>
            <div>
              <label className={labelClass}>National ID Number</label>
              <input className={inputClass} value={nationalIdNumber} onChange={(e) => setNationalIdNumber(e.target.value)} />
            </div>
          </div>
        </TabsContent>

        {/* ─── Medical ─── */}
        <TabsContent value="medical" className="space-y-4">
          <div className="rounded-md bg-muted px-4 py-2 text-xs font-semibold text-muted-foreground">
            Medical Info
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-xs text-muted-foreground">
            {Object.keys(medicalInfo).map((label) => (
              <div key={label} className="space-y-1">
                <p>{label}</p>
                <div className="flex gap-4">
                  <label className="flex items-center gap-1">
                    <input type="radio" name={label} className="h-3 w-3" checked={medicalInfo[label] === 'Yes'} onChange={() => setMedicalInfo(prev => ({ ...prev, [label]: 'Yes' }))} />
                    <span>Yes</span>
                  </label>
                  <label className="flex items-center gap-1">
                    <input type="radio" name={label} className="h-3 w-3" checked={medicalInfo[label] === 'No'} onChange={() => setMedicalInfo(prev => ({ ...prev, [label]: 'No' }))} />
                    <span>No</span>
                  </label>
                </div>
              </div>
            ))}
          </div>
          <div>
            <label className={labelClass}>Other</label>
            <textarea className="w-full min-h-[96px] rounded-md border border-slate-400 bg-white px-3 py-2 text-sm resize-none transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15" value={medicalOther} onChange={(e) => setMedicalOther(e.target.value)} />
          </div>
        </TabsContent>

        {/* ─── Insurance ─── */}
        <TabsContent value="insurance" className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>Insurance Funder</label>
              <select className={inputClass} value={insuranceFunder} onChange={(e) => setInsuranceFunder(e.target.value)}>
                <option value="">Select</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Scheme Name</label>
              <select className={inputClass} value={schemeName} onChange={(e) => setSchemeName(e.target.value)}>
                <option value="">Select</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Policy Number</label>
              <input className={inputClass} value={policyNumber} onChange={(e) => setPolicyNumber(e.target.value)} />
            </div>
            <div>
              <label className={labelClass}>Policy Holder Name</label>
              <input className={inputClass} value={policyHolderName} onChange={(e) => setPolicyHolderName(e.target.value)} />
            </div>
            <div>
              <label className={labelClass}>Relationship To Policy Holder</label>
              <select className={inputClass} value={relationshipToPolicyHolder} onChange={(e) => setRelationshipToPolicyHolder(e.target.value)}>
                <option value="">Select</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Member ID</label>
              <input className={inputClass} value={memberId} onChange={(e) => setMemberId(e.target.value)} />
            </div>
            <div>
              <label className={labelClass}>Effective Date</label>
              <input className={inputClass} type="date" value={effectiveDate} onChange={(e) => setEffectiveDate(e.target.value)} />
            </div>
            <div>
              <label className={labelClass}>Expiry Date</label>
              <input className={inputClass} type="date" value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} />
            </div>
            <div>
              <label className={labelClass}>Coverage Start Date</label>
              <input className={inputClass} type="date" value={coverageStartDate} onChange={(e) => setCoverageStartDate(e.target.value)} />
            </div>
            <div>
              <label className={labelClass}>Coverage End Date</label>
              <input className={inputClass} type="date" value={coverageEndDate} onChange={(e) => setCoverageEndDate(e.target.value)} />
            </div>
          </div>
        </TabsContent>

        {/* ─── Other ─── */}
        <TabsContent value="other" className="space-y-6">
          <div>
            <div className="rounded-md bg-muted px-4 py-2 text-xs font-semibold text-muted-foreground">
              Address
            </div>
            <div className="mt-4 space-y-3">
              <div>
                <label className={labelClass}>Address Line 1</label>
                <input className={inputClass} value={addressLine1} onChange={(e) => setAddressLine1(e.target.value)} />
              </div>
              <div>
                <label className={labelClass}>Address Line 2</label>
                <input className={inputClass} value={addressLine2} onChange={(e) => setAddressLine2(e.target.value)} />
              </div>
              <div>
                <label className={labelClass}>Address Line 3</label>
                <input className={inputClass} value={addressLine3} onChange={(e) => setAddressLine3(e.target.value)} />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className={labelClass}>Country</label>
                  <select className={inputClass} value={country} onChange={(e) => setCountry(e.target.value)}>
                    <option value="">Select</option>
                  </select>
                </div>
                <div>
                  <label className={labelClass}>State/Province</label>
                  <select className={inputClass} value={stateProvince} onChange={(e) => setStateProvince(e.target.value)}>
                    <option value="">Select</option>
                  </select>
                </div>
                <div>
                  <label className={labelClass}>City/Region</label>
                  <input className={inputClass} value={cityRegion} onChange={(e) => setCityRegion(e.target.value)} />
                </div>
                <div>
                  <label className={labelClass}>ZIP</label>
                  <input className={inputClass} value={zip} onChange={(e) => setZip(e.target.value)} />
                </div>
              </div>
            </div>
          </div>

          <div>
            <div className="rounded-md bg-muted px-4 py-2 text-xs font-semibold text-muted-foreground">
              Emergency Contact
            </div>
            <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className={labelClass}>Name</label>
                <input className={inputClass} value={emergencyName} onChange={(e) => setEmergencyName(e.target.value)} />
              </div>
              <div>
                <label className={labelClass}>Relationship</label>
                <input className={inputClass} value={emergencyRelationship} onChange={(e) => setEmergencyRelationship(e.target.value)} />
              </div>
              <div>
                <label className={labelClass}>Contact Number</label>
                <input className={inputClass} value={emergencyContact} onChange={(e) => setEmergencyContact(e.target.value)} />
              </div>
              <div>
                <label className={labelClass}>Email Address</label>
                <input className={inputClass} value={emergencyEmail} onChange={(e) => setEmergencyEmail(e.target.value)} />
              </div>
            </div>
          </div>

          <div>
            <div className="rounded-md bg-muted px-4 py-2 text-xs font-semibold text-muted-foreground">
              Additional Details
            </div>
            <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className={labelClass}>Marital Status</label>
                <select className={inputClass} value={maritalStatus} onChange={(e) => setMaritalStatus(e.target.value)}>
                  <option value="">Select</option>
                  <option value="Single">Single</option>
                  <option value="Married">Married</option>
                  <option value="Divorced">Divorced</option>
                  <option value="Widowed">Widowed</option>
                </select>
              </div>
              <div>
                <label className={labelClass}>Occupation</label>
                <input className={inputClass} value={occupation} onChange={(e) => setOccupation(e.target.value)} />
              </div>
              <div>
                <label className={labelClass}>Language</label>
                <select className={inputClass} value={language} onChange={(e) => setLanguage(e.target.value)}>
                  <option value="">Select</option>
                  <option value="English">English</option>
                  <option value="Hindi">Hindi</option>
                  <option value="Malayalam">Malayalam</option>
                  <option value="Tamil">Tamil</option>
                  <option value="Telugu">Telugu</option>
                  <option value="Kannada">Kannada</option>
                  <option value="Arabic">Arabic</option>
                </select>
              </div>
            </div>
          </div>
        </TabsContent>

        {/* ─── Referral ─── */}
        <TabsContent value="referral" className="space-y-4">
          <div>
            <label className={labelClass}>Referral Source</label>
            <div className="flex flex-wrap gap-6 text-xs text-muted-foreground">
              {['No Referral', 'HMS Network Doctor', 'Other Doctor'].map((label) => (
                <label key={label} className="flex items-center gap-1">
                  <input
                    type="radio"
                    name="referralSource"
                    className="h-3 w-3"
                    checked={referralSource === label}
                    onChange={() => setReferralSource(label)}
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </div>
        </TabsContent>
      </UiTabs>

      <div className="shrink-0 border-t border-border bg-background py-3 px-0">
        <div className="flex flex-col sm:flex-row justify-between items-center gap-3">
          <div className="text-xs text-destructive font-medium pl-1 flex items-center gap-1.5">
            {isDirty && showScheduleButton ? (
              <span>⚠️ Please update details to schedule the appointment.</span>
            ) : null}
          </div>
          <div className="flex justify-end gap-3 w-full sm:w-auto">
            <Button
              variant="outline"
              size="sm"
              className="min-w-[96px] px-6"
              onClick={onClose}
            >
              Cancel
            </Button>
            {showScheduleButton ? (
              <Button
                variant={isDirty ? "outline" : "default"}
                size="sm"
                className={cn(
                  "min-w-[96px] px-6",
                  isDirty ? "border-primary text-primary hover:bg-accent" : ""
                )}
                onClick={() => void openScheduleOverlay()}
                disabled={resolvingPatientId || isDirty}
              >
                {resolvingPatientId ? 'Loading…' : 'Schedule'}
              </Button>
            ) : null}
            <Button
              variant={(!canSchedule || isDirty) ? "default" : "outline"}
              size="sm"
              className="min-w-[96px] px-6"
              onClick={handleSave}
              disabled={saving || (canSchedule && !isDirty)}
            >
              {saving ? (
                <span className="flex items-center gap-2">
                  <span className="animate-spin inline-block w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full"></span>
                  Saving...
                </span>
              ) : (
                canSchedule ? 'Update' : 'Save'
              )}
            </Button>
          </div>
        </div>
      </div>

      {/* ─── Schedule Overlay ─── */}
      {showScheduleOverlay && (
        <>
          <style>{`
            @keyframes slideInRight {
              from { transform: translateX(100%); opacity: 0; }
              to { transform: translateX(0); opacity: 1; }
            }
          `}</style>
          <div
            className="fixed inset-0 z-[60] flex justify-end"
            style={{ background: 'rgba(0,0,0,0.3)' }}
            onClick={() => setShowScheduleOverlay(false)}
          >
            <div
              className="h-full w-full sm:max-w-[45vw] bg-white shadow-xl flex flex-col"
              style={{ animation: 'slideInRight 0.25s ease forwards' }}
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="text-lg font-medium pb-4 pl-8 pt-4 border-b bg-white flex justify-between items-center pr-6">
                <span>New Patient</span>
                <button
                  onClick={() => setShowScheduleOverlay(false)}
                  className="text-gray-400 hover:text-gray-600 text-xl leading-none"
                >
                  &times;
                </button>
              </div>

              {/* Patient badge */}
              <div className="bg-slate-50 p-4 mt-2 mb-4 flex rounded-md w-full border-b border-slate-100">
                <div className="flex flex-1 items-center">
                  <img
                    src={`${import.meta.env.BASE_URL}images/${gender === 'Female' ? 'female-user' : 'male-user'}.svg`}
                    alt="Patient"
                    width={45}
                    height={45}
                    className="flex-shrink-0"
                  />
                  <div className="pl-3">
                    <span className="block font-medium text-base">
                      {title} {firstName} {surname}
                    </span>
                    <span className="flex items-center text-base text-gray-700">
                      {renderAgeDisplay()} - {gender}
                    </span>
                  </div>
                </div>
              </div>

              {/* Content */}
              <div className="flex-1 overflow-y-auto px-8 pb-8 pt-4 space-y-6">
                <span className="block text-base font-medium text-gray-800">Patient Details</span>

                <div className="space-y-6">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                    <div className="relative">
                      <label className="absolute -top-2 left-3 bg-white px-1.5 text-xs font-medium text-gray-600 z-10">
                        First Name <span className="text-destructive">*</span>
                      </label>
                      <input readOnly className="w-full rounded border border-slate-400 px-4 py-3 text-sm bg-slate-100 cursor-not-allowed" value={firstName} />
                    </div>
                    <div className="relative">
                      <label className="absolute -top-2 left-3 bg-white px-1.5 text-xs font-medium text-gray-600 z-10">
                        Surname
                      </label>
                      <input readOnly className="w-full rounded border border-slate-400 px-4 py-3 text-sm bg-slate-100 cursor-not-allowed" value={surname} />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                    <div className="relative">
                      <label className="absolute -top-2 left-3 bg-white px-1.5 text-xs font-medium text-gray-600 z-10">
                        Age <span className="text-destructive">*</span>
                      </label>
                      <input readOnly className="w-full rounded border border-slate-400 px-4 py-3 text-sm bg-slate-100 cursor-not-allowed" value={renderAgeDisplay()} />
                    </div>
                    <div className="relative">
                      <label className="absolute -top-2 left-3 bg-white px-1.5 text-xs font-medium text-gray-600 z-10">
                        Gender <span className="text-destructive">*</span>
                      </label>
                      <input readOnly className="w-full rounded border border-slate-400 px-4 py-3 text-sm bg-slate-100 cursor-not-allowed" value={gender} />
                    </div>
                  </div>

                  <div className="relative">
                    <label className="absolute -top-2 left-3 bg-white px-1.5 text-xs font-medium text-gray-600 z-10">
                      E-mail
                    </label>
                    <input
                      readOnly
                      className="w-full rounded border border-slate-400 px-4 py-3 text-sm bg-slate-100 cursor-not-allowed placeholder:text-gray-400"
                      value={email ?? ''}
                      placeholder="No email on file"
                    />
                  </div>

                  <div className="relative">
                    <label className="absolute -top-2 left-3 bg-white px-1.5 text-xs font-medium text-gray-600 z-10">
                      Additional Patient ID
                    </label>
                    <input readOnly className="w-full rounded border border-slate-400 px-4 py-3 text-sm bg-slate-100 cursor-not-allowed" value={additionalPatientId} placeholder="Eg : PID-1234" />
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
                        value={displayScheduleDateTime || ''}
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

              </div>
              <div className="shrink-0 border-t border-gray-200 bg-white px-8 py-4">
                <Button
                  className="w-full bg-primary hover:bg-primary/90 text-primary-foreground py-3 text-base font-medium rounded"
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
          </div>
        </>
      )}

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
                selected={scheduleDate}
                onSelect={setScheduleDate}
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
                        scheduleTime === time
                          ? 'bg-primary text-primary-foreground border-primary'
                          : 'bg-white border-gray-300 hover:bg-gray-100'
                      )}
                      onClick={() => setScheduleTime(time)}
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
              disabled={!scheduleDate || !scheduleTime}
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
        networks={networksList}
        schedulePayload={buildSchedulePayload()}
        onConfirmed={() => {
          setShowSpecialistSheet(false);
          setShowScheduleOverlay(false);
          onClose(); // Optional: close the entire New Patient panel as well
        }}
      />
    </div>
  );
};

export default EditPatientForm;
