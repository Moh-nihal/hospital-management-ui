import {
  API_BASE, APPOINTMENT_FETCH_WORKFLOW_ID, GLOBAL_SEARCH_WORKFLOW_ID, LAB_ORDER_WORKFLOW_ID,
  USER_DETAILS_WORKFLOW_ID, WORKFLOW_HEADER_ID, WORKFLOW_URL,
} from "@/config";
import { CRM_LEADS_WORKFLOW_ID } from "@/lib/crmWorkflow";
import { INBOX_WORKFLOW_ID } from "@/lib/inboxWorkflow";
import { NETWORKS_LIST_WORKFLOW_ID } from "@/lib/networksListWorkflow";
import { WORKFLOW_PATIENT_360 } from "@/lib/patient360Workflow";
import { PATIENTS_LIST_WORKFLOW_ID } from "@/lib/patientsListWorkflow";
import { PAYMENTS_LIST_WORKFLOW_ID } from "@/lib/paymentsListWorkflow";
import { PHARMACY_SALES_SUMMARY_WORKFLOW_ID } from "@/lib/pharmacySalesSummaryWorkflow";
import * as db from "./demoData";

type Payload = Record<string, unknown>;
type Handler = (payload: Payload) => unknown;

/** Case-insensitive search plus `limit` / `upto` paging, as the real list endpoints do. */
function page<T extends object>(rows: readonly T[], p: Payload): T[] {
  const words = String(p.searchParams ?? p.SearchParams ?? "").trim().toLowerCase().split(/\s+/).filter(Boolean);
  const hits = rows.filter((row) => {
    const text = Object.values(row).join(" ").toLowerCase();
    return words.every((w) => text.includes(w));
  });
  const start = Number(p.upto) || 0;
  return hits.slice(start, start + (Number(p.limit) || 50));
}

/** Endpoints return `[{ Key: "<JSON string>" }]`. */
const wrap = (key: string, rows: unknown) => [{ [key]: JSON.stringify(rows) }];

const sum = (key: "SubTotal" | "DiscountAmount" | "TaxableAmount" | "TaxAmount" | "Total" | "ByCash" | "ByUPI" | "ByCard") =>
  db.sales.reduce((total, row) => total + row[key], 0);

const handlers: Record<string, Handler> = {
  [USER_DETAILS_WORKFLOW_ID]: () => [{
    UserName: "Demo Admin", Role: "Super Admin", GlobalRole: "",
    Menu: "Dashboard,Inbox,Patients,Appointments,Networks,Payment,Lab Order,Reports,CRM,Camp,Settings",
  }],
  [WORKFLOW_HEADER_ID]: () => wrap("HeaderDetails", [{ ...db.doctors[0], Organization_GDID: 1 }]),
  [INBOX_WORKFLOW_ID]: (p) => {
    if (p.action === "getNetworks") return wrap("Networks", db.doctors);
    if (p.action === "getAppointmentRequest") {
      return [{
        AppointmentRequests: JSON.stringify(db.appointmentRequests.slice(0, 5)),
        AppointmentScheduled: JSON.stringify(db.appointmentRequests.slice(5, 8)),
        AppointmentDeclined: JSON.stringify(db.appointmentRequests.slice(8)),
      }];
    }
    return [{}];
  },
  [APPOINTMENT_FETCH_WORKFLOW_ID]: (p) => {
    if (p.action === "getVisitedAppointments") return wrap("VisitedAppointments", page(db.appointments.slice(18), p));
    if (p.action === "getScheduledAppointments" || p.action === "getTodayAppointments") {
      return wrap("Appointments", page(db.appointments.slice(0, 18), p));
    }
    return [{}];
  },
  [PATIENTS_LIST_WORKFLOW_ID]: (p) => wrap("Patients", page(db.patients, p)),
  [PAYMENTS_LIST_WORKFLOW_ID]: (p) =>
    p.action === "getPayablePayments" ? wrap("PayablePayments", []) : wrap("ReceivablePayments", page(db.payments, p)),
  [NETWORKS_LIST_WORKFLOW_ID]: (p) => wrap("Networks", page(db.doctors, p)),
  [LAB_ORDER_WORKFLOW_ID]: (p) => wrap("LabOders", page(db.labOrders, p)),
  [CRM_LEADS_WORKFLOW_ID]: (p) => wrap("Leads", page(db.leads, p)),
  "wf-camp": (p) => wrap("camp", page(db.camps, p)),
  "wf-inventoryreports": (p) => [{ response: JSON.stringify(page(db.inventory, p)), TotalCount: db.inventory.length }],
  [PHARMACY_SALES_SUMMARY_WORKFLOW_ID]: (p) => {
    if (p.action === "getSummary") {
      const totals = [{
        SubTotal: sum("SubTotal"), Discount: sum("DiscountAmount"), TaxableAmount: sum("TaxableAmount"),
        Tax: sum("TaxAmount"), TotalAmount: sum("Total"), ByCash: sum("ByCash"), ByUPI: sum("ByUPI"), ByCard: sum("ByCard"),
      }];
      return [{ Summary: JSON.stringify(totals), response: JSON.stringify(totals) }];
    }
    return [{ response: JSON.stringify(page(db.sales, p)), TotalCount: db.sales.length }];
  },
  [WORKFLOW_PATIENT_360]: (p) => {
    if (p.action === "getVisitHistory") return wrap("VisitHistory", db.visitHistory);
    if (p.action === "getFilesDetails") return wrap("PatientFiles", []);
    const patient = db.patients.find((x) => String(x.Patient_GDID) === String(p.Patient_GDID)) ?? db.patients[0];
    return wrap("PatientDetails", [{
      ...patient, PatientSummary: "Synthetic patient profile for demonstration only.",
      RiskCategory: "Low", RiskScore: "2", PatientLastVisitedOn: db.demoDate(-20),
    }]);
  },
  [GLOBAL_SEARCH_WORKFLOW_ID]: (p) => {
    const action = String(p.action).toLowerCase();
    const rows = action.includes("appointment") ? db.appointments
      : action.includes("payment") ? db.payments
      : action.includes("lab") ? db.labOrders
      : action.includes("network") || action.includes("doctor") ? db.doctors
      : action.includes("crm") ? db.leads
      : db.patients;
    return wrap("response", page<object>(rows, p));
  },
};

function demoJwt(): string {
  const encode = (value: object) => btoa(JSON.stringify(value)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const exp = Math.floor(Date.now() / 1000) + 12 * 60 * 60;
  return [encode({ alg: "none" }), encode({ uid: 1, fname: "Demo", lname: "Admin", email: "demo@example.com", exp }), "demo"].join(".");
}

const json = (body: unknown) =>
  new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });

/** Replaces `fetch` for backend URLs. Backend requests never leave the browser in demo mode. */
export function installDemoBackend(): void {
  const realFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = input instanceof Request ? input.url : String(input);

    if (url.startsWith(`${WORKFLOW_URL}/`)) {
      const id = url.slice(WORKFLOW_URL.length + 1).split(/[?#]/)[0];
      let payload: Payload = {};
      const raw = init?.body instanceof FormData ? init.body.get("data") : null;
      if (typeof raw === "string") {
        const parsed = JSON.parse(raw);
        payload = (Array.isArray(parsed) ? parsed[0] : parsed) ?? {};
      }
      const handler = handlers[id];
      if (!handler) console.info(`[demo] no sample data for ${id}`, payload.action ?? "");
      return json(handler ? handler(payload) : []);
    }
    if (url.startsWith(`${API_BASE}/sys/api.v1`)) {
      return json({
        Status: [200, "OK"],
        Body: { Id: 1, FirstName: "Demo", LastName: "Admin", JWTtoken: demoJwt(), refresh_token: "demo" },
      });
    }
    if (url.startsWith(`${API_BASE}/user`)) return new Response("", { status: 200 });
    return realFetch(input, init);
  };
}
