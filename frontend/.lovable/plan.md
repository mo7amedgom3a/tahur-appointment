# Tahur — Implementation Plan

A full RTL Arabic React app for real-time doctor-patient consultations with two portals, mocked APIs, and a simulated WebSocket-driven flow.

## Stack adaptations

The spec asks for React Router + Vite, but this template uses **TanStack Start (file-based routing)**. I'll adapt 1:1 — same UX, same routes, same logic — using TanStack Router instead of React Router. Everything else (Zustand, Tailwind, Framer Motion, Lucide, React Hook Form) stays as specified.

- Routing: TanStack Router file routes under `src/routes/` (not `src/pages/`)
- Auth guard: `_authenticated` pathless layout route with `beforeLoad` redirect
- No backend / Lovable Cloud — all APIs mocked in-memory per spec

## Routes

```
src/routes/
  __root.tsx               (RTL <html dir="rtl" lang="ar">, fonts, Toaster)
  index.tsx                (redirect → /login or role home)
  login.tsx
  _authenticated.tsx       (guard: redirect to /login if no token)
  _authenticated/patient/request.tsx
  _authenticated/patient/waiting.tsx
  _authenticated/patient/payment.tsx
  _authenticated/patient/consultation.$id.tsx
  _authenticated/doctor.tsx                    (sidebar layout w/ <Outlet/>)
  _authenticated/doctor/dashboard.tsx
  _authenticated/doctor/invitation.tsx
  _authenticated/doctor/consultation.$id.tsx
```

## Design system

Inject the spec's palette as CSS variables in `src/styles.css` and map them into the Tailwind v4 `@theme inline` block as semantic tokens (`--color-primary`, `--color-gold`, `--color-doctor-bg`, etc.) — converted to oklch where needed but preserving the spec's exact hex values via `--primary: #0A7A6E` form (Tailwind v4 accepts any color). Cairo + IBM Plex Sans Arabic loaded via Google Fonts `<link>` in root head.

## State (Zustand)

`src/store/useAppStore.ts` — single store exactly matching the spec's `AppState` interface: user/token, currentAppointment, matchingStatus, activeRoom, chatMessages, uploadedFiles, pendingInvitation, plus all listed actions. Persist token+user to localStorage for refresh survival.

## Mock backend & WebSocket simulator

- `src/api/mock.ts` — verbatim from spec (login, requestAppointment, payment, upload, etc.)
- `src/hooks/useWebSocketSimulator.ts` — central event emitter; route-aware scenarios:
  - patient `/waiting` mount → MATCHING (2s) → INVITATION_SENT (5s) → PAYMENT_PENDING (9s) → navigate
  - doctor dashboard online=true → 8s → APPOINTMENT_INVITATION → navigate to `/doctor/invitation`
  - consultation rooms → seed doctor greeting message at 3s

## Pages (all Arabic RTL)

**Login** — gradient card, demo creds hint, role-based redirect.

**Patient flow**
1. Request: split panel (teal info left, specialty grid right with 6 cards), submit → mock API → push `/patient/waiting`.
2. Waiting: pulsing concentric rings + 4-step stepper, driven by simulator events.
3. Payment: receipt + fake Visa card form, success/fail buttons.
4. Consultation: dark left info panel (timer, file list, end button) + white chat panel.

**Doctor flow**
1. Dashboard: online toggle (starts heartbeat + invitation simulator), 3 stat cards, recent sessions list.
2. Invitation: full-screen amber alert, SVG circular 20s countdown, accept/reject.
3. Consultation: mirror of patient room with patient info on left, confirm-on-end dialog.

## Reusable components (`src/components/shared/`)

`StatusBadge`, `DoctorCard`, `ChatBubble`, `FileMessage`, `CountdownRing` (SVG stroke-dashoffset), `PulseAnimation` (CSS keyframes), `OnlineToggle`, `SpecialtyCard`. Plus `PatientLayout`, `DoctorLayout` (sidebar).

Hooks: `useSessionTimer` (HH:MM:SS counting up), `useWebSocketSimulator`.

Toasts: use existing shadcn `sonner` with `position="top-center"` and `dir="rtl"` for the Arabic messages table.

## Out of scope (matches spec)

- No real backend; no Supabase/Lovable Cloud
- No real WebSocket server — simulated
- No real Stripe — fake sandbox UI only
