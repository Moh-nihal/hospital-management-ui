# HMS Portal: hospital management UI

A React + TypeScript front end for running a hospital or clinic: appointments, patient records, lab orders, billing, pharmacy reports, CRM and health camps.

![Walkthrough of the demo](docs/demo.gif)

> **About this repository.** This is a sanitized copy of a product front end built by a team. Branding, credentials, internal hosts, internal identifiers and git history have been removed. The backend is not included. Every name, phone number and amount you see is synthetic.

## Try it in two minutes

You need Node.js 20 or newer. No backend, account or key is required.

```sh
npm install
npm run demo
```

Open <http://localhost:8080/app/hms/> and sign in with **any email and password**, for example `demo@example.com` / `demo`.

## What's inside

| Area | Screens |
| --- | --- |
| Front desk | Appointment request inbox, scheduled and visited appointments, IP admission |
| Patients | Patient list, Patient 360 profile with visit history and file upload |
| Lab | Lab orders, worklists, result entry, approvals |
| Billing | Receivables and payables, bill creation, consolidated bills, refunds |
| Reports | Sales, purchase, returns, inventory, tax and payment reports with CSV export |
| Outreach | CRM leads, WhatsApp templates, health camps |
| Administration | Doctor, user and organisation onboarding, product catalogue, stock adjustment |

Access is role based: the menu and routes come from the signed-in user's permissions.

## Screenshots

| Inbox | Appointments |
| --- | --- |
| ![Inbox](docs/screenshots/inbox.png) | ![Appointments](docs/screenshots/appointments.png) |
| **Patients** | **Patient 360** |
| ![Patients](docs/screenshots/patients.png) | ![Patient 360](docs/screenshots/patient-profile.png) |
| **Lab orders** | **Payments** |
| ![Lab orders](docs/screenshots/lab-orders.png) | ![Payments](docs/screenshots/payments.png) |
| **Sales report** | **Inventory report** |
| ![Sales report](docs/screenshots/sales-report.png) | ![Inventory report](docs/screenshots/inventory-report.png) |
| **CRM** | **Health camps** |
| ![CRM](docs/screenshots/crm.png) | ![Health camps](docs/screenshots/camps.png) |
| **Networks** | **Sign in** |
| ![Networks](docs/screenshots/networks.png) | ![Sign in](docs/screenshots/login.png) |

## My role

I was the lead developer. I created the application from scratch and led it through to the full version. Other developers joined later and contributed features and bug fixes.

## Tech stack

React 18, TypeScript, Vite, Tailwind CSS, shadcn/ui (Radix), TanStack Query, React Router, React Hook Form, Zod, TipTap, Socket.IO client and Vitest.

## Guides

- [Architecture](docs/ARCHITECTURE.md): folders, data flow, auth and access control
- [Setup and configuration](docs/SETUP.md): scripts, environment variables, connecting a backend
- [Demo mode](docs/DEMO_MODE.md): how it works, what it covers, how to add data

## Known limitations

- Demo mode covers the main list, profile and report screens. Saving, file previews and some detail screens need a real backend.
- `tsc` reports 11 type errors that predate this copy. They do not block the Vite build.
- Automated test coverage is minimal.

## License

No open-source license is granted. All rights remain with their respective owners.
