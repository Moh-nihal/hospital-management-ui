# Setup and configuration

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run demo` | Development server with synthetic data, no backend |
| `npm run dev` | Development server against a real backend |
| `npm run build` | Production build into `dist/` |
| `npm run build:demo` | Static build of the demo |
| `npm run preview` | Serve the last build |
| `npm test` | Run tests |
| `npm run lint` | Run ESLint |

## Environment variables

Copy `.env.example` to `.env.local` and edit it. `.env.local` is ignored by git.

| Variable | Purpose |
| --- | --- |
| `VITE_WORKFLOW_URL` | Base URL for workflow calls. Default: `/workflow.exec` |
| `VITE_API_BASE` | Host for sign-in and token calls. Derived from the workflow URL if unset |
| `VITE_SOCKET_URL` | Realtime chat server. Chat is off if unset |
| `VITE_EXTERNAL_SOCKET_TOKEN` | Token for a secondary chat server |
| `VITE_GOOGLE_CLIENT_ID` | Google sign-in client ID |
| `VITE_PLATFORM_FORM_TOKEN`, `VITE_IMPERSONATION_FORM_TOKEN` | Fallback form identifiers for the legacy platform |

Vite puts every `VITE_` value into the browser bundle, so **never store a real secret in one**.

## Connecting a backend

The workflow identifiers in this copy (`wf-...`) are placeholders. Replace them with your own in `src/config.ts` and the modules in `src/lib`, `src/pages` and `src/components`.

To avoid CORS problems in development, copy `vite.proxy.local.json.example` to `vite.proxy.local.json` and set `target` to your backend. Leave `VITE_WORKFLOW_URL` unset so that requests go through the proxy.
