# Architecture

```
src/
  pages/        one file per route, loaded lazily from App.tsx
  components/   feature folders (appointments, billing, laborder, reports, ...) and ui/ primitives
  lib/          API client, one module per backend workflow, parsing and formatting helpers
  context/      per-page filter state and global search
  contexts/     menu access and realtime socket providers
  demo/         synthetic data and the in-browser demo backend
  config.ts     base URLs and workflow identifiers
```

## Data flow

1. A page calls a helper in `src/lib`, or `postToWorkflow` directly.
2. `postToWorkflow` (`src/lib/api.ts`) posts a form field named `data` to `{VITE_WORKFLOW_URL}/{workflowId}`. The field holds a JSON array with one payload object, which usually has an `action`.
3. The response is normally an array with one object whose values are JSON strings, such as `[{ "Patients": "[...]" }]`.
4. The page or its `lib` module maps those rows to typed UI models.

`postToWorkflow` also recognises PDF, image and Office responses, and ends the session on authentication errors.

## Authentication and access

- `src/lib/authService.ts` handles sign-in, token refresh and sign-out. `src/lib/auth.ts` manages the local session.
- `ProtectedRoute` guards every route except `/auth`.
- `UserMenuAccessContext` loads the user's role and menu. `MenuAccessBoundary` and `src/lib/menuAccess.ts` decide which routes and sidebar items are available.

These checks only shape the interface. The backend must enforce permissions itself.

## Routing

The app uses `HashRouter` and is served from `/app/hms/`, set by `base` in `vite.config.ts`.
