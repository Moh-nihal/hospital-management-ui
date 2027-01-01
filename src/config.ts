const DEFAULT_WORKFLOW_URL = '/workflow.exec';

// const DEFAULT_WORKFLOW_URL = 'https://api.example.com/workflow.exec';


/** Base workflow URL for {@link postToWorkflow} and most workflow calls (no trailing slash). Override with `VITE_WORKFLOW_URL`. */
export const WORKFLOW_URL = (() => {
    const fromEnv = import.meta.env.VITE_WORKFLOW_URL;
    if (typeof fromEnv === 'string' && fromEnv.trim() !== '') {
        return fromEnv.trim().replace(/\/+$/, '');
    }
    return DEFAULT_WORKFLOW_URL;    
})();

/**
 * Host root for `/sys/api.v1` (JWT login / refresh). Override with `VITE_API_BASE`.
 * Default: same host as {@link WORKFLOW_URL} with `/workflow.exec` stripped; if that is empty
 * (e.g. relative `VITE_WORKFLOW_URL=/workflow.exec` on a hosted SPA), use `window.location.origin`.
 */
export const API_BASE = (() => {
    const fromEnv = import.meta.env.VITE_API_BASE;
    if (typeof fromEnv === 'string' && fromEnv.trim() !== '') {
        return fromEnv.trim().replace(/\/+$/, '');
    }
    let derived = WORKFLOW_URL.replace(/\/workflow\.exec\/?$/i, '').replace(/\/+$/, '');
    if (derived) return derived;
    try {
        if (/^https?:\/\//i.test(WORKFLOW_URL)) {
            const u = new URL(WORKFLOW_URL);
            return `${u.protocol}//${u.host}`.replace(/\/+$/, '');
        }
    } catch {
        /* ignore */
    }
    if (typeof window !== 'undefined' && window.location?.origin) {
        return window.location.origin.replace(/\/+$/, '');
    }
    return '';
})();

const DEFAULT_WORKFLOW_exec_URL = '/workflow.exec';

/**
 * Base URL for patient-360 multipart upload workflow only (no trailing slash).
 * Bearer token still comes from user-details on {@link WORKFLOW_URL}. Override with `VITE_WORKFLOW_exec_URL`.
 */
export const WORKFLOW_exec_URL = (() => {
    const fromEnv = import.meta.env.VITE_WORKFLOW_exec_URL;
    if (typeof fromEnv === 'string' && fromEnv.trim() !== '') {
        return fromEnv.trim().replace(/\/+$/, '');
    }
    return DEFAULT_WORKFLOW_exec_URL;
})();

/**
 * Base URL for Bearer multipart workflow posts (e.g. patient 360 visit files).
 * Same value as {@link WORKFLOW_exec_URL}; kept as a separate export for modules that import this name.
 * Override with `VITE_WORKFLOW_exec_URL` or `VITE_WORKFLOW_TRIGGER_URL` (either wins if set).
 */
export const WORKFLOW_TRIGGER_URL = (() => {
    const fromTrigger = import.meta.env.VITE_WORKFLOW_TRIGGER_URL;
    if (typeof fromTrigger === 'string' && fromTrigger.trim() !== '') {
        return fromTrigger.trim().replace(/\/+$/, '');
    }
    return WORKFLOW_exec_URL;
})();

/** Logged-in user menu / route access (`Menu` CSV on first row). Also returns `Token` for Bearer uploads. */
export const USER_DETAILS_WORKFLOW_ID = 'wf-getuserdetails';

/** Tenant-admin impersonation lookup (payload: `impersonateEmail`). */
export const IMPERSONATE_USER_WORKFLOW_ID = 'wf-impersonateuser';

/** Patient 360: multipart visit + one file per request (Bearer auth; not {@link postToWorkflow}). */
export const PATIENT_360_MULTIFILE_VISIT_WORKFLOW_ID = 'wf-recieviemultiplefilehits';

/** Workflow id for header / profile strip (getHeaderDetails, QR, etc.) */
export const WORKFLOW_HEADER_ID = 'wf-header';

/** Unified payment workflow: details, confirm, cancel, generate bill, etc. */
export const WORKFLOW_PAYMENT_ID = 'wf-payment';

/** Appointment list / vitals (fetchScheduledAppointments, fetchVitals, saveVitals, …). */
export const APPOINTMENT_FETCH_WORKFLOW_ID = 'wf-appointmentfetching';

/** Indent actions: `getIndents` (payload `dealID`), etc. */
export const INDENT_ACTIONS_WORKFLOW_ID = 'wf-indentactions';

/** Lab order list workflow (`fetchLabOrders`, `searchParams`, `limit`, `upto`). */
export const LAB_ORDER_WORKFLOW_ID = 'wf-laborder';

/** List payload `action` for {@link LAB_ORDER_WORKFLOW_ID}. */
export const LAB_ORDER_LIST_ACTION = 'fetchLabOrders';

/** Update referral details payload `action` for {@link LAB_ORDER_WORKFLOW_ID}. */
export const LAB_ORDER_UPDATE_REFERRED_BY_ACTION = 'updateReferredBy';

/** Fetch result details payload `action` for {@link LAB_ORDER_WORKFLOW_ID}. */
export const LAB_ORDER_FETCH_RESULT_ACTION = 'fetchResult';

/** Lab worklist details workflow (fetch results, save results). */
export const LAB_WORKLIST_DETAILS_WORKFLOW_ID = 'wf-worklistdetails';

export const LAB_WORKLIST_FETCH_ACTION = 'getWorklistDetails';

export const LAB_WORKLIST_SAVE_ACTION = 'saveWorklist';

export const LAB_WORKLIST_UPDATE_SPECIMEN_COMPLETE_ACTION = 'updateSpecimenComplete';

/** IP admission dialog dropdowns on {@link APPOINTMENT_FETCH_WORKFLOW_ID}. */
export const IP_ADMISSION_DROPDOWN_ACTION = 'getIpDropdown';

/** Load existing IP admission row(s) for the deal (`ExistingIP` JSON string on response). */
export const IP_ADMISSION_GET_DETAILS_ACTION = 'getIpDetails';

/** IP admission persist on {@link APPOINTMENT_FETCH_WORKFLOW_ID}. */
export const IP_ADMISSION_SAVE_ACTION = 'saveIpAdmission';

/** Health packages list workflow. */
export const HEALTH_PACKAGES_WORKFLOW_ID = 'wf-healthpackages';

export const HEALTH_PACKAGES_FETCH_ACTION = 'getHealthPackages';

export const HEALTH_PACKAGES_DETAIL_ACTION = 'getPackageDetail';

export const HEALTH_PACKAGES_SAVE_ACTION = 'savePackage';

export const HEALTH_PACKAGES_GET_ALL_GROUPS_ACTION = 'getAllGroups';

export const HEALTH_PACKAGES_SAVE_GROUPS_ACTION = 'saveGroupsToPackage';

/** Doctor registration list (fetchDoctors, searchParam by name). */
export const DOCTOR_REGISTRATION_WORKFLOW_ID = 'wf-doctorregistration';

export const DOCTOR_REGISTRATION_FETCH_ACTION = 'fetchDoctors';

/** Load one doctor for the registration form (payload: `rowID`). */
export const DOCTOR_REGISTRATION_EDIT_MODE_ACTION = 'editMode';

/** Persist doctor registration (`vizmode` add/edit, optional `rowID` when editing). */
export const DOCTOR_REGISTRATION_SAVE_ACTION = 'saveDoctor';

/** MOU PDF/binary preview (payload: `rowID`). */
export const DOCTOR_REGISTRATION_GENERATE_MOU_ACTION = 'generateMOU';

/** User onboarding list (getExistingUsers, searchParam by name). */
export const USER_ONBOARDING_WORKFLOW_ID = 'wf-useronboarding';

export const USER_ONBOARDING_GET_EXISTING_USERS_ACTION = 'getExistingUsers';

/** Load one user for the registration form (payload: `rowID`). */
export const USER_ONBOARDING_GET_USER_DETAILS_ACTION = 'getUserDetails';

/** Persist user (`vizmode` add/edit, `rowID` when editing). */
export const USER_ONBOARDING_SAVE_USER_ACTION = 'saveUser';

/** Organisation onboarding list (`getExistingOrg`, optional `searchParam`). */
export const ORGANIZATION_ONBOARDING_WORKFLOW_ID = 'wf-organizationonboarding';

export const ORGANIZATION_ONBOARDING_GET_EXISTING_ORG_ACTION = 'getExistingOrg';

/** Load one organisation for the registration form (payload: `rowID`). */
export const ORGANIZATION_ONBOARDING_GET_ORG_DETAILS_ACTION = 'getOrgDetails';

/** Persist organisation (`vizmode` add/edit, `rowID` when editing). */
export const ORGANIZATION_ONBOARDING_SAVE_ORG_ACTION = 'saveOrg';

/** Product group list workflow (search / list groups). */
export const PRODUCT_GROUP_WORKFLOW_ID = 'wf-productgroup';

export const PRODUCT_GROUP_GET_PRODUCT_ACTION = 'getProduct';

/** Load one product group for editing (payload: `groupgdid`). */
export const PRODUCT_GROUP_GET_EDIT_DETAILS_ACTION = 'getEditDetails';

/** Persist new / updated product group on {@link PRODUCT_GROUP_WORKFLOW_ID}. */
export const PRODUCT_GROUP_SAVE_ACTION = 'saveProductGroup';

/** Add-products modal: group header (payload: `group_GDID`). */
export const PRODUCT_GROUP_GET_HEADER_DETAILS_ACTION = 'getHeaderDetails';

/** Add-products modal: catalog rows (payload: `group_GDID`). */
export const PRODUCT_GROUP_ADD_PRODUCT_CATALOG_ACTION = 'addProductCatalog';

/** Add-products modal: persist selection (`checkedIds`, `checkedOrder`, `Group_GDID`). */
export const PRODUCT_GROUP_SAVE_PRODUCTS_ACTION = 'saveProducts';

/** Bulk product group file upload (multipart `upload_file[]`). */
export const PRODUCT_GROUP_FILE_UPLOAD_WORKFLOW_ID = 'wf-groupfileupload';

/** Product catalog list / form workflow. */
export const PRODUCT_CATALOG_WORKFLOW_ID = 'wf-productcatalog';

export const PRODUCT_CATALOG_FETCH_ACTION = 'getExistingProductCatalogue';

/** Load one product for editing (adjust payload keys to match your workflow). */
export const PRODUCT_CATALOG_GET_DETAIL_ACTION = 'getProductDetails';

export const PRODUCT_CATALOG_SAVE_ACTION = 'saveProduct';

/** Stock adjustment process workflow. */
export const STOCK_ADJUSTMENT_WORKFLOW_ID = 'wf-stockadjustment';

/** Global search workflow (top search bar on Today's Appointments, Appointments, Patients). */
export const GLOBAL_SEARCH_WORKFLOW_ID = 'wf-globalsearch';

/** Global search workflow for Reports. */
export const GLOBAL_SEARCH_REPORTS_WORKFLOW_ID = 'wf-reportsglobalsearch';

/** Global search workflow for Inventory Report and Open Stock Entry Report. */
export const GLOBAL_SEARCH_INVENTORY_OPEN_STOCK_WORKFLOW_ID = 'wf-gsinventoryopenstockreport';

/** Global search workflow for Purchase Reports (Purchase Summary and Purchase Details). */
export const GLOBAL_SEARCH_PURCHASE_REPORT_WORKFLOW_ID = 'wf-gspurchasereport';

/** Action for searching Purchase Summary Report via global search. */
export const GLOBAL_SEARCH_PURCHASE_SUMMARY_REPORT_ACTION = 'globalsearchpurchasesummaryreport';

/** Action for searching Purchase Details Report via global search. */
export const GLOBAL_SEARCH_PURCHASE_DETAILS_REPORT_ACTION = 'globalsearchpurchasedetailsreport';

/** Global search workflow for Purchase Return Reports (Purchase Return Summary and Purchase Return Details). */
export const GLOBAL_SEARCH_PURCHASE_RETURN_REPORT_WORKFLOW_ID = 'wf-gspurchasereturn';

/** Action for searching Purchase Return Summary via global search. */
export const GLOBAL_SEARCH_PURCHASE_RETURN_SUMMARY_ACTION = 'globalsearchpurchasereturnsummary';

/** Action for searching Purchase Return Details via global search. */
export const GLOBAL_SEARCH_PURCHASE_RETURN_DETAILS_ACTION = 'globalsearchpurchasereturndetails';

/** Global search workflow for Sales Return Reports (Sales Return Summary and Sales Return Details). */
export const GLOBAL_SEARCH_SALES_RETURN_REPORT_WORKFLOW_ID = 'wf-gssalesreturnreport';

/** Action for searching Sales Return Summary via global search. */
export const GLOBAL_SEARCH_SALES_RETURN_SUMMARY_ACTION = 'globalsearchsalesreturnsummary';

/** Action for searching Sales Return Details via global search. */
export const GLOBAL_SEARCH_SALES_RETURN_DETAILS_ACTION = 'globalsearchsalesreturndetails';

/** Global search workflow for Payment Reports (Payment Request and Payment Collection). */
export const GLOBAL_SEARCH_PAYMENT_REPORT_WORKFLOW_ID = 'wf-gspaymentreport';

/** Action for searching Payment Request via global search. */
export const GLOBAL_SEARCH_PAYMENT_REQUEST_ACTION = 'globalsearchpaymentrequest';

/** Action for searching Payment Collection via global search. */
export const GLOBAL_SEARCH_PAYMENT_COLLECTION_ACTION = 'globalsearchpaymentcollection';

/** Action for searching Today's Appointments via global search. */
export const GLOBAL_SEARCH_TODAYS_APPOINTMENT_ACTION = 'searchTodaysappointment';

/** Action for searching Appointments via global search. */
export const GLOBAL_SEARCH_APPOINTMENT_ACTION = 'searchappointment';

/** Action for searching Visited Appointments via global search. */
export const GLOBAL_SEARCH_VISITED_APPOINTMENT_ACTION = 'searchAppointmentVisited';

/** Action for searching Patients via global search. */
export const GLOBAL_SEARCH_PATIENT_ACTION = 'patientgloblasearch';

/** Action for searching Pharmacy Sales Summary via global search. */
export const GLOBAL_SEARCH_PHARMACY_SALES_SUMMARY_ACTION = 'pharmacySalesSummaryGlobalSearch';

/** Action for searching Pharmacy Sales Details via global search. */
export const GLOBAL_SEARCH_PHARMACY_SALES_DETAILS_ACTION = 'pharmacySalesDetailsGlobalSearch';

/** Action for searching Pharmacy Tax Collection via global search. */
export const GLOBAL_SEARCH_PHARMACY_TAX_COLLECTION_ACTION = 'pharmacyTaxCollectionGlobalSearch';

/** Action for searching Work Order Summary via global search. */
export const GLOBAL_SEARCH_WORK_ORDER_SUMMARY_ACTION = 'workOrderSummaryGlobalSearch';

/** Action for searching Work Order Details via global search. */
export const GLOBAL_SEARCH_WORK_ORDER_DETAILS_ACTION = 'workOrderDetailsGlobalSearch';

/** Action for searching Consolidated Bill Summary via global search. */
export const GLOBAL_SEARCH_CONSOLIDATED_BILL_SUMMARY_ACTION = 'consolidatedBillSummaryGlobalSearch';

/** Action for searching Lab Orders via global search. */
export const GLOBAL_SEARCH_LAB_ORDER_ACTION = 'searchlaborder';

/** Action for searching Networks via global search. */
export const GLOBAL_SEARCH_NETWORK_ACTION = 'searchnetwork';

/** Action for searching Doctor Registration via global search. */
export const GLOBAL_SEARCH_DOCTOR_ACTION = 'searchdoctor';

/** Action for searching Doctor Availability via global search. */
export const GLOBAL_SEARCH_DOCTOR_AVAILABILITY_ACTION = 'searchdoctoravailability';

/** Action for searching CRM / Leads via global search. */
export const GLOBAL_SEARCH_CRM_ACTION = 'searchCRM';

/** Action for searching CRM Patients via global search. */
export const GLOBAL_SEARCH_CRM_PATIENT_ACTION = 'searchCRMPatient';

/** Action for searching WhatsApp via global search. */
export const GLOBAL_SEARCH_WHATSAPP_ACTION = 'searchwhatsapp';

/** Action for searching WhatsApp Templates via global search. */
export const GLOBAL_SEARCH_WHATSAPP_TEMPLATE_ACTION = 'searchwhatsapptemplate';

/** Action for searching Camps via global search. */
export const GLOBAL_SEARCH_CAMP_ACTION = 'searchcamp';

/** Action for searching Camp Registrations via global search. */
export const GLOBAL_SEARCH_CAMP_REGISTRATION_ACTION = 'campRegistration';

/** Action for searching Receivable Payments via global search. */
export const GLOBAL_SEARCH_PAYMENT_RECEIVABLE_ACTION = 'searchpaymentreceive';

/** Action for searching Payable Payments via global search. */
export const GLOBAL_SEARCH_PAYMENT_PAYABLE_ACTION = 'searchpaymentpayable';

/** Check per-log WhatsApp delivery status after a CRM bulk send. Payload: Tlogs (CSV), Totalmessages. Returns Fcount. */
export const CRM_WA_MESSAGE_STATUS_WORKFLOW_ID = 'wf-crm-whatsappmessagestatus';

/** Appointment redirect to kiosk workflow (payload: `Organization_GDID`, `DealID`, `PatientType`). */
export const KIOSK_REDIRECT_WORKFLOW_ID = 'wf-appoinmenttokioskredirection';
