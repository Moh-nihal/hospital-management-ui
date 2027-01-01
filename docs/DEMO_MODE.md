# Demo mode

`npm run demo` loads `.env.demo`, which sets `VITE_DEMO_MODE=true`. At startup `src/main.tsx` then installs `src/demo/installDemoBackend.ts`, which replaces `window.fetch` for backend URLs and answers from `src/demo/demoData.ts`. Backend requests never leave the browser. The page still loads its fonts from Google Fonts.

## Coverage

Sign-in, inbox, appointments, patients, Patient 360, payments list, lab orders, networks, CRM leads, camps, the pharmacy sales summary, inventory and global search.

Other calls return an empty result and log `[demo] no sample data for ...` in the console. Changes are not saved.

## Adding data

1. Find the workflow ID the page calls.
2. Add synthetic rows to `demoData.ts`, using the field names the page reads.
3. Add a handler for that ID in `installDemoBackend.ts`.

Use invented names, `example.com` addresses and obviously fake phone numbers. Never paste records from a real system.
