# Tahur — Frontend Generation Prompt
## نظام الاستشارات الطبية الفورية | Real-Time Doctor-Patient Consultation Platform

---

## 🎯 Project Overview

Build a **full React SPA** for **Tahur** — an on-demand medical consultation platform that matches patients with doctors in real time. The platform has **two distinct user portals**: one for **patients** and one for **doctors**. All UI text, labels, buttons, and messages must be in **Arabic (RTL layout)**. The app targets Arabic-speaking users in **Saudi Arabia**.

---

## 🌐 Tech Stack & Architecture

- **Framework**: React 18+ with TypeScript
- **Routing**: React Router v6
- **State Management**: Zustand
- **Styling**: Tailwind CSS
- **Real-time**: WebSocket (native browser API, auto-reconnect with exponential backoff)
- **HTTP Client**: Axios with JWT interceptors
- **Forms**: React Hook Form
- **Icons**: Lucide React
- **Animations**: Framer Motion
- **Direction**: RTL everywhere (`dir="rtl"`, `direction: rtl`)

---

## 🎨 Design System

### Aesthetic Direction
**Medical-grade luxury meets modern Saudi digital design.** Think clean whites and deep teals, with gold accents that echo the Saudi palette. The UI should feel authoritative yet approachable — a trustworthy medical system, not a cold clinical tool. Generous whitespace, soft-radius cards, smooth micro-animations.

### Color Palette (CSS Variables)
```css
:root {
  /* Primary */
  --color-primary:        #0A7A6E;  /* Deep teal — brand anchor */
  --color-primary-light:  #12A898;  /* Interactive teal */
  --color-primary-pale:   #E6F4F2;  /* Teal wash backgrounds */

  /* Accent */
  --color-gold:           #C8A84B;  /* Saudi gold accent */
  --color-gold-light:     #F0E2B0;  /* Gold hover tint */

  /* Status Colors */
  --color-success:        #16A34A;
  --color-warning:        #D97706;  /* Amber — urgent alerts */
  --color-danger:         #DC2626;
  --color-info:           #2563EB;

  /* Neutrals */
  --color-bg:             #F7F9FB;  /* App background */
  --color-surface:        #FFFFFF;  /* Card/panel surface */
  --color-border:         #E2E8F0;
  --color-text-primary:   #0F1F2E;
  --color-text-secondary: #4A6074;
  --color-text-muted:     #94A3B8;

  /* Doctor Portal Overlay */
  --color-doctor-bg:      #0F1F2E;  /* Dark navy for doctor portal */
  --color-doctor-surface: #1A2F42;
  --color-doctor-border:  #2A4157;
}
```

### Typography
- **Display Font**: `Cairo` (Google Fonts) — Arabic-optimized, strong personality
- **Body Font**: `IBM Plex Sans Arabic` (Google Fonts) — clean, readable
- Use `font-feature-settings: "liga" 1` for Arabic ligatures
- Base size: 16px, line-height: 1.7 (Arabic readability)

### Spacing & Shape
- Border radius: `12px` for cards, `8px` for inputs, `999px` for pills/badges
- Card shadow: `0 2px 12px rgba(10, 122, 110, 0.08)`
- Focus ring: `2px solid var(--color-primary)` offset 2px

### Layout
- All layouts are **RTL** (`dir="rtl"`)
- Max content width: `1200px`, centered
- Sidebar width (doctor dashboard): `260px`
- Mobile-first, responsive at `md` (768px) and `lg` (1024px)

---

## 🗂️ Routing Structure

```
/                          → Redirect to /login
/login                     → Shared login page

── Patient Portal ──────────────────────────────
/patient/request           → Specialty selection & consultation request
/patient/waiting           → Live matching progress dashboard
/patient/payment           → Fake Stripe sandbox checkout
/patient/consultation/:id  → Active consultation room

── Doctor Portal ────────────────────────────────
/doctor/dashboard          → Doctor hub with online toggle & stats
/doctor/invitation         → Full-screen invitation alert
/doctor/consultation/:id   → Active consultation room (doctor view)
```

### Route Guards
- All `/patient/*` and `/doctor/*` routes require authentication (JWT in Zustand store)
- Role-based redirect: patients → `/patient/request`, doctors → `/doctor/dashboard`
- Unauthenticated users redirect to `/login`

---

## 🔐 Authentication Page — `/login`

### Layout
Full-screen centered card on a teal gradient background (`linear-gradient(135deg, #0A7A6E 0%, #0F1F2E 100%)`). The Tahur logo (text-based: **"طهور"** in Cairo font, white, size 2.5rem) at the top of the card.

### UI Elements
- **Card**: White, `max-width: 420px`, `border-radius: 16px`, large padding
- **Title**: `تسجيل الدخول` (Login)
- **Subtitle**: `أدخل بياناتك للمتابعة`
- **Email field**: `البريد الإلكتروني` — with icon (Mail icon, right-aligned in RTL)
- **Password field**: `كلمة المرور` — with show/hide toggle
- **Submit button**: Full-width, teal primary, text: `دخول`
- **Loading state**: Button shows spinner + `جارٍ التحقق...`
- **Error state**: Red banner below fields: `بيانات غير صحيحة، حاول مجدداً`

### Demo Credentials (Mocked)
Show a hint box below the form:
```
حسابات تجريبية:
مريض: patient@tahur.com / 123456
طبيب: doctor@tahur.com / 123456
```

### Mock API
```ts
POST /auth/login
Body: { email, password }
Response: { user: { id, name, email, role, specialty?, rating? }, token: "mock-jwt-xxx" }
```

Simulate with a 800ms delay. Role determines redirect target.

---

## 👤 Shared Zustand Store

Define this store and use it across all pages:

```typescript
interface User {
  id: number;
  name: string;
  email: string;
  role: 'PATIENT' | 'DOCTOR';
  specialty?: string;
  rating?: number;
}

interface Appointment {
  id: number;
  specialty: string;
  status: 'REQUESTED' | 'MATCHING' | 'PAYMENT_PENDING' | 'CONFIRMED' | 'REJECTED' | 'EXPIRED' | 'COMPLETED';
  doctor_id?: number;
}

interface ConsultationRoom {
  id: number;
  appointment_id: number;
  status: 'ACTIVE' | 'CLOSED';
}

interface Message {
  id: number;
  room_id: number;
  sender_id: number;
  sender_role: 'PATIENT' | 'DOCTOR';
  content: string;
  type: 'TEXT' | 'FILE';
  created_at: string;
}

interface UploadedFile {
  file_url: string;
  file_name: string;
  uploader_id: number;
}

interface AppState {
  user: User | null;
  token: string | null;
  wsConnected: boolean;
  currentAppointment: Appointment | null;
  matchingStatus: 'IDLE' | 'MATCHING' | 'ACCEPTED' | 'TIMEOUT' | 'PAYMENT_PENDING';
  activeRoom: ConsultationRoom | null;
  chatMessages: Message[];
  uploadedFiles: UploadedFile[];
  pendingInvitation: {
    appointment_id: number;
    patient_name: string;
    specialty: string;
    timeout_seconds: number;
  } | null;

  // Actions
  login: (credentials: { email: string; password: string }) => Promise<void>;
  logout: () => void;
  startMatching: (specialty: string) => Promise<void>;
  acceptInvitation: (appointmentId: number) => void;
  rejectInvitation: (appointmentId: number) => void;
  sendChatMessage: (content: string) => void;
  uploadFile: (file: File) => Promise<void>;
  connectWebSocket: () => void;
  disconnectWebSocket: () => void;
}
```

### WebSocket Mock
Simulate WebSocket events using `setTimeout` inside a custom `useWebSocket` hook. The hook should:
1. Connect on mount, set `wsConnected = true`
2. Emit events as if coming from the server (simulate realistic delays)
3. Expose a `send(event)` method used by the UI

---

## 🏥 Patient Portal

### Page 1 — Request Page `/patient/request`

**Purpose**: Patient selects a medical specialty and requests an immediate consultation.

#### Layout
Two-column layout on desktop (info panel left 40% + form right 60%). Single column on mobile.

**Left Info Panel** (teal background `var(--color-primary)`, white text):
- Large icon: stethoscope SVG (white, 64px)
- Heading: `استشارة طبية فورية`
- Subtext: `تواصل مع أطباء متخصصين خلال دقائق من أي مكان في المملكة`
- 3 feature bullets with checkmark icons:
  - `أطباء معتمدون ومرخصون`
  - `متاحون على مدار الساعة`
  - `سري وآمن تماماً`

**Right Form Panel** (white surface):
- Section heading: `ما التخصص الذي تحتاجه؟`
- **Specialty Selector**: Grid of specialty cards (not a dropdown). 6 cards, each with:
  - Icon (relevant emoji or Lucide icon)
  - Arabic specialty name
  - Subtle hover animation (scale + teal border)
  - Selected state: teal background, white text, checkmark
  
  Specialties:
  | Icon | Arabic | Value |
  |------|--------|-------|
  | 🫀 | طب القلب | Cardiology |
  | 🧒 | طب الأطفال | Pediatrics |
  | 🧠 | طب الأعصاب | Neurology |
  | 🦴 | العظام والمفاصل | Orthopedics |
  | 🩺 | طب عام | General Medicine |
  | 🌡️ | الأمراض الباطنية | Internal Medicine |

- **Notes field** (optional): `أي ملاحظات تود إضافتها للطبيب؟` — textarea, 3 rows
- **CTA Button**: Full-width, large (height 56px), primary teal
  - Text: `طلب استشارة فورية الآن`
  - Disabled state when no specialty selected
  - Loading state: spinner + `جارٍ البحث عن طبيب...`

#### Mock API
```ts
POST /appointments/request
Body: { specialty: string }
Response: { appointment_id: number, status: "REQUESTED" }
// Simulate 600ms delay, then navigate to /patient/waiting
```

---

### Page 2 — Waiting Dashboard `/patient/waiting`

**Purpose**: Show the patient live matching progress while the system finds a doctor.

#### Layout
Centered single column, max-width 560px, full viewport height, vertically centered content.

#### UI Elements

**Top**: Appointment info chip — `طلب #123 • طب القلب` (teal pill badge)

**Center Animation**:
- 4 concentric circles with pulsing animation (CSS keyframes: scale + opacity)
- Center: Tahur logo mark or stethoscope icon
- Animation: rings ripple outward every 2 seconds
- Color: `var(--color-primary)` with decreasing opacity per ring

**Status Steps** (vertical stepper below animation):
Each step has: colored dot indicator + label + optional sub-text
```
● جارٍ البحث عن طبيب متاح...   [active, animated pulse dot]
○ في انتظار قبول الطبيب        [pending]
○ تأكيد الدفع                  [pending]
○ بدء الاستشارة                [pending]
```

**Status Messages** (dynamic, changes based on WebSocket events):
- `MATCHING`: `يتم الآن البحث عن أفضل طبيب متاح في تخصص طب القلب`
- `INVITATION_SENT`: `تم إرسال دعوة للطبيب، بانتظار الرد...`
- `ACCEPTED`: `✓ قبل الطبيب الطلب! جارٍ توجيهك لصفحة الدفع...`
- `TIMEOUT`/`EXPIRED`: Show error state

**Error State** (if matching fails / `EXPIRED`):
- Red icon (X circle)
- Heading: `لم نتمكن من إيجاد طبيب متاح حالياً`
- Subtext: `يمكنك إعادة المحاولة أو اختيار تخصص آخر`
- Two buttons: `إعادة المحاولة` (primary) | `تغيير التخصص` (outline)

#### WebSocket Events to Handle
```ts
// Simulate these events with timeouts after component mounts:
// After 2s: { type: "STATUS_UPDATE", payload: { status: "MATCHING" } }
// After 5s: { type: "STATUS_UPDATE", payload: { status: "INVITATION_SENT" } }
// After 9s: { type: "STATUS_UPDATE", payload: { status: "PAYMENT_PENDING" } }
// On PAYMENT_PENDING: navigate to /patient/payment
```

---

### Page 3 — Checkout Sandbox `/patient/payment`

**Purpose**: Simulated Stripe payment page. Fake but visually credible.

#### Layout
Two-column on desktop: Receipt left (40%) + Payment form right (60%). Single column mobile.

**Left — Consultation Receipt**:
- Badge: `محمي وآمن 🔒`
- Section title: `ملخص الاستشارة`
- Doctor card (inside receipt):
  - Avatar: circular placeholder with teal background + initials
  - Doctor name: `د. محمد الأحمدي`
  - Specialty: `طب القلب`
  - Rating: ★★★★☆ `4.8`
  - Badge: `معتمد من الهيئة السعودية للتخصصات الصحية`
- Price breakdown:
  - `رسوم الاستشارة` — `150 ر.س`
  - `ضريبة القيمة المضافة (15%)` — `22.5 ر.س`
  - Divider
  - `الإجمالي` — **`172.5 ر.س`** (bold, large)
- Guarantee text: `ضمان استرداد كامل إذا لم يتوفر الطبيب`

**Right — Payment Form**:
- Title: `بيانات الدفع`
- Subtitle: `🧪 بيئة اختبارية — لن يتم خصم أي مبلغ حقيقي`
- Fake card number field: `**** **** **** 4242` (pre-filled, read-only, styled as Visa card)
- Fake name field: `اسم حامل البطاقة` — pre-filled `مستخدم تجريبي`
- Fake expiry: `12/28` | CVV: `***`
- All fields have card-like styling with Visa logo placeholder

**Action Buttons**:
1. **Primary** — `✓ تأكيد الدفع التجريبي` (teal, full width, large)
   - On click: simulate 1.5s processing → trigger payment webhook → navigate to `/patient/consultation/:id`
2. **Secondary** — `✗ محاكاة رفض الدفع` (red outline)
   - On click: show error toast + stay on page

**Loading state**: Full button replaced with progress bar animation + `جارٍ معالجة الدفع...`

#### Mock APIs
```ts
POST /payments/create-session
Body: { appointment_id: number }
Response: { payment_url: "/fake-checkout/123" }

POST /webhooks/payment
Body: { appointment_id: number, status: "succeeded" | "failed" }
Response: { status: "processed" }
// On success: navigate to /patient/consultation/:id
```

---

### Page 4 — Patient Consultation Room `/patient/consultation/:id`

**Purpose**: Active consultation interface with real-time chat and file sharing.

#### Layout
Fixed-height viewport layout (no page scroll). Two panels:
- **Left panel** (30%, dark navy `#0F1F2E`): Doctor info & session stats
- **Right panel** (70%, white): Chat interface

#### Left Panel — Session Info
- Status badge: `● الجلسة نشطة` (green pulsing dot + text)
- **Doctor Card**:
  - Circular avatar (teal background, white initials)
  - Name: `د. محمد الأحمدي`
  - Specialty tag
  - Rating stars
  - `متصل الآن` indicator
- **Session Stats**:
  - `مدة الجلسة` — live timer counting up `00:05:23`
  - `المرسلة` — message count
  - `الملفات` — uploaded files count
- **Uploaded Files Section**:
  - Title: `الملفات المشتركة`
  - File list: each item shows file icon + name + download link
  - If empty: `لا توجد ملفات مشتركة بعد`
- **End Button** (bottom): `إنهاء الاستشارة` — red/danger outlined button

#### Right Panel — Chat
- **Chat header**: `الاستشارة الطبية` + session ID
- **Messages area** (scrollable, flex-end, newest at bottom):
  - **Patient messages**: aligned right (RTL natural), teal bubble
  - **Doctor messages**: aligned left (RTL), white bubble with border + "د." prefix label
  - File messages: show file icon + clickable filename
  - Timestamp below each bubble (HH:mm format)
  - Scroll to bottom automatically on new message
- **Input area** (sticky bottom):
  - Text input: `اكتب رسالتك هنا...` (fills width)
  - Upload button: paperclip icon — triggers `<input type="file">` hidden
  - Send button: teal arrow icon (or `إرسال`)
  - Show file preview badge when a file is selected before sending

#### WebSocket Events
```ts
// Incoming:
{ type: "CHAT_MESSAGE", payload: { room_id, message, sender_id, sender_role } }
{ type: "FILE_UPLOADED", payload: { room_id, file_url, file_name, uploader_id } }

// Outgoing (on send):
{ type: "CHAT_MESSAGE", payload: { room_id, content, sender_id, sender_role: "PATIENT" } }
```

#### Mock API
```ts
POST /uploads
Body: FormData { file, room_id }
Response: { file_url: string, file_name: string }
// Simulate upload with 1.2s delay
```

---

## 👨‍⚕️ Doctor Portal

The doctor portal uses the **dark theme**: `var(--color-doctor-bg)` as app background.

### Shared Doctor Layout
Persistent sidebar (dark navy `#0F1F2E`) with:
- **Top**: Tahur logo `طهور` (teal, small)
- **Nav items** (icon + Arabic label):
  - `لوحة التحكم` (Home icon) — `/doctor/dashboard`
  - `الاستشارة الحالية` (MessageSquare icon) — `/doctor/consultation/:id` (only shown when room active)
- **Bottom**: 
  - Doctor name + avatar initials
  - `تسجيل الخروج` button

---

### Page 1 — Doctor Hub `/doctor/dashboard`

**Purpose**: Doctor's home base. Toggle availability, see stats, monitor incoming status.

#### Layout
Sidebar layout. Main content area has:

**Top Row — Online Status Toggle**:
- Large card spanning full width
- Left: Status info:
  - Heading: `حالة التوفر`
  - Status text (dynamic): `أنت متصل الآن ومرئي للمرضى` (green) OR `أنت غير متصل حالياً` (gray)
- Right: Toggle switch (large, custom-styled)
  - ON: teal background, `متصل`
  - OFF: gray, `غير متصل`
- When toggled ON: start 10-second heartbeat interval sending `{ type: "HEARTBEAT" }` via WebSocket

**Stats Row** — 3 metric cards:
| Card | Icon | Value | Label |
|------|------|-------|-------|
| 1 | CheckCircle (green) | `24` | `جلسة مكتملة` |
| 2 | Star (gold) | `4.8` | `تقييم المرضى` |
| 3 | Clock (blue) | `0` | `في قائمة الانتظار` |

Cards: dark surface `var(--color-doctor-surface)`, rounded, with subtle left border in accent color.

**Recent Activity Section**:
- Title: `آخر الجلسات`
- Table or list of 3 mock past consultations:
  ```
  أحمد منصور | طب القلب | منذ ساعتين | مكتمل ✓
  سارة الخالد | طب عام   | أمس         | مكتمل ✓
  محمد العتيبي| الأعصاب  | 3 أيام      | مكتمل ✓
  ```
- Each row: light divider, status badge

**Standby Indicator** (visible when online):
- Pulsing subtle animation on the card border
- Text: `بانتظار طلبات المرضى...`
- Small spinning indicator (CSS animation)

#### WebSocket Trigger
When an `APPOINTMENT_INVITATION` event is received:
- Save invitation to Zustand `pendingInvitation`
- Navigate to `/doctor/invitation`
- (Simulate: auto-trigger invitation after 8 seconds when doctor is "Online")

---

### Page 2 — Invitation Alert `/doctor/invitation`

**Purpose**: Full-screen urgent alert when a patient requests a consultation. Doctor has 20 seconds to decide.

#### Layout
Full-screen overlay on dark background (`rgba(0,0,0,0.85)` blur over dashboard, or its own route). Content centered.

#### Visual Design
**Urgency treatment**: Amber (`#D97706`) as the dominant accent. Pulsing amber glow around the central card.

**Central Card** (dark surface, max-width 480px, large border-radius):

**Top Strip**: Amber bar with text `طلب استشارة طارئة جديد`

**Countdown Timer** (most prominent element):
- Large circular progress ring (SVG-based)
- Ring color: starts amber, turns red as time runs out
- Center: large countdown number (starts at `20`, counts down to `0`)
- Below ring: `ثانية متبقية`
- Animation: ring depletes clockwise in 20 seconds

**Patient Info Section**:
- Label: `المريض`
- Name (large): `أحمد منصور`
- Label: `التخصص المطلوب`
- Specialty badge: `طب القلب` (teal pill)
- Label: `وقت الطلب`
- Time: `منذ لحظات`

**Action Buttons** (large, equal-width, stacked or side-by-side):
1. `✓ قبول الطلب` — green/teal, large
2. `✗ رفض الطلب` — red outline, large

**Countdown behavior**:
- When timer reaches 0: auto-reject, show toast `انتهت المهلة. تم رفض الطلب تلقائياً`, navigate back to dashboard
- On Accept: send `INVITATION_RESPONSE: ACCEPT`, show success toast `تم قبول الطلب!`, navigate to `/doctor/consultation/:id`
- On Decline: send `INVITATION_RESPONSE: REJECT`, show info toast `تم رفض الطلب`, navigate back to dashboard

#### WebSocket Events
```ts
// Received to trigger this page:
{ type: "APPOINTMENT_INVITATION", payload: { appointment_id, patient_name, specialty, timeout_seconds: 20 } }

// Sent on decision:
{ type: "INVITATION_RESPONSE", payload: { appointment_id, response: "ACCEPT" | "REJECT" } }
```

---

### Page 3 — Doctor Consultation Room `/doctor/consultation/:id`

**Purpose**: Mirror of patient consultation room, from the doctor's perspective.

#### Layout
Same split layout as patient room (sidebar layout preserved):
- **Left panel** (30%): Patient info & controls
- **Right panel** (70%): Chat interface

#### Left Panel — Patient Info
- Status badge: `● جلسة نشطة` (green)
- **Patient Card**:
  - Avatar (amber/gold background, white initials)
  - Name: `أحمد منصور`
  - Specialty tag: `طب القلب`
  - Age placeholder: `المعلومات الطبية`
- **Session Stats**:
  - `مدة الجلسة` — live timer
  - `عدد الرسائل`
  - `الملفات المستلمة`
- **Uploaded Files**:
  - Same file list component as patient side
  - Labeled: `ملفات المريض`
- **End Consultation Button** (prominent, bottom):
  - `إنهاء الاستشارة` — red filled button
  - On click: confirmation dialog `هل أنت متأكد من إنهاء الجلسة؟` with confirm/cancel
  - On confirm: send close event, navigate to `/doctor/dashboard`, update room status

#### Right Panel — Chat
- Identical to patient chat panel
- **Doctor messages** appear on the right (they are the current user)
- **Patient messages** appear on the left
- Input placeholder: `اكتب ردك للمريض...`
- File upload supported (same `POST /uploads` mock)

#### WebSocket Events
Same as patient room, with `sender_role: "DOCTOR"` for outgoing messages.

---

## 🔔 Toast Notifications

Use a toast/notification system (e.g. react-hot-toast or custom). Toasts appear top-center, RTL layout.

| Event | Type | Arabic Message |
|-------|------|----------------|
| Login success | success | `مرحباً بك في طهور` |
| Login failed | error | `البريد أو كلمة المرور غير صحيحة` |
| Matching started | info | `جارٍ البحث عن طبيب متخصص...` |
| Doctor found | success | `تم إيجاد طبيب! جارٍ توجيهك للدفع` |
| No doctors | warning | `لا يوجد أطباء متاحون في الوقت الحالي` |
| Payment success | success | `تم الدفع بنجاح! بدأت الاستشارة` |
| Payment failed | error | `فشل الدفع. يرجى المحاولة مجدداً` |
| Consultation ended | info | `انتهت الاستشارة. شكراً لاستخدامك طهور` |
| Invitation received | warning | `طلب استشارة جديد — استجب الآن!` |
| Invitation accepted | success | `تم قبول الطلب` |
| Connection lost | error | `انقطع الاتصال. جارٍ إعادة الاتصال...` |
| Reconnected | success | `تم استعادة الاتصال` |

---

## 🔄 Mock Backend Simulation

Since this is a frontend-only build with mocked APIs, implement all API calls as **simulated async functions** with realistic delays. Create a `src/api/mock.ts` file:

```typescript
// Simulated delay helper
const delay = (ms: number) => new Promise(res => setTimeout(res, ms));

// Mock user store (in-memory)
const MOCK_USERS = [
  { id: 1, name: "أحمد منصور", email: "patient@tahur.com", password: "123456", role: "PATIENT" as const },
  { id: 2, name: "د. محمد الأحمدي", email: "doctor@tahur.com", password: "123456", role: "DOCTOR" as const, specialty: "طب القلب", rating: 4.8 }
];

export const mockLogin = async (email: string, password: string) => {
  await delay(800);
  const user = MOCK_USERS.find(u => u.email === email && u.password === password);
  if (!user) throw new Error("بيانات غير صحيحة");
  const { password: _, ...safeUser } = user;
  return { user: safeUser, token: `mock-jwt-${user.id}-${Date.now()}` };
};

export const mockRequestAppointment = async (specialty: string) => {
  await delay(600);
  return { appointment_id: Math.floor(Math.random() * 900) + 100, status: "REQUESTED" };
};

export const mockCreatePaymentSession = async (appointmentId: number) => {
  await delay(400);
  return { payment_url: `/fake-checkout/${appointmentId}` };
};

export const mockConfirmPayment = async (appointmentId: number, status: "succeeded" | "failed") => {
  await delay(1500);
  if (status === "failed") throw new Error("فشل الدفع");
  return { 
    status: "processed", 
    room_id: Math.floor(Math.random() * 900) + 100,
    appointment_id: appointmentId 
  };
};

export const mockUploadFile = async (file: File, roomId: number) => {
  await delay(1200);
  return {
    file_url: `/uploads/mock-${Date.now()}-${file.name}`,
    file_name: file.name,
    file_size: `${(file.size / 1024).toFixed(1)} KB`
  };
};

export const mockGetAppointment = async (id: number) => {
  await delay(300);
  return { id, status: "CONFIRMED", specialty: "طب القلب", doctor_id: 2 };
};
```

### WebSocket Simulation Hook

Create `src/hooks/useWebSocketSimulator.ts`:

```typescript
// Simulate WebSocket events for the demo flow
// Each simulation scenario is triggered by the current route/state

// Patient flow simulation:
// /patient/waiting mount → emit matching events after delays
// PAYMENT_PENDING → router.push('/patient/payment')
// CONSULTATION_STARTED → router.push('/patient/consultation/1')

// Doctor flow simulation:
// /doctor/dashboard + online=true → after 8s emit APPOINTMENT_INVITATION
// → router.push('/doctor/invitation')
// On accept → emit CONSULTATION_STARTED → router.push('/doctor/consultation/1')

// Chat simulation:
// /patient/consultation/:id → after 3s emit first doctor message
// { type: "CHAT_MESSAGE", payload: { sender_role: "DOCTOR", content: "مرحباً، كيف يمكنني مساعدتك اليوم؟" } }
```

---

## 📐 Component Library

Build these reusable components in `src/components/`:

### `<StatusBadge status="..." />`
Pill badge with color-coded status:
- `MATCHING` → blue + `جارٍ المطابقة`
- `PAYMENT_PENDING` → amber + `بانتظار الدفع`
- `CONFIRMED` → green + `مؤكد`
- `ACTIVE` → green pulsing dot + `نشط`
- `EXPIRED` → gray + `منتهي`
- `COMPLETED` → teal + `مكتمل`

### `<DoctorCard doctor={...} />`
Reusable doctor info card with avatar, name, specialty, rating stars.

### `<ChatBubble message={...} isOwn={boolean} />`
RTL-aware chat bubble. Own messages align right (teal), other messages align left (white with border).

### `<FileMessage file={...} />`
File message with icon, name, size, download link.

### `<CountdownRing seconds={20} onComplete={() => {}} />`
SVG circular countdown timer. Depletes clockwise. Color shifts amber → red in last 5 seconds.

### `<PulseAnimation />`
Concentric circle pulse animation (used in waiting page). Pure CSS keyframes.

### `<OnlineToggle isOnline={boolean} onToggle={() => {}} />`
Large pill toggle switch with animation. Used in doctor dashboard.

### `<SpecialtyCard specialty={...} selected={boolean} onSelect={() => {}} />`
Card for specialty selection grid. Selected state with teal border and checkmark.

---

## 📁 Project Structure

```
src/
├── api/
│   └── mock.ts                    # All mocked API functions
├── components/
│   ├── shared/
│   │   ├── StatusBadge.tsx
│   │   ├── DoctorCard.tsx
│   │   ├── ChatBubble.tsx
│   │   ├── FileMessage.tsx
│   │   ├── CountdownRing.tsx
│   │   ├── PulseAnimation.tsx
│   │   ├── OnlineToggle.tsx
│   │   └── SpecialtyCard.tsx
│   ├── patient/
│   │   └── PatientLayout.tsx
│   └── doctor/
│       └── DoctorLayout.tsx       # Persistent sidebar
├── hooks/
│   ├── useWebSocketSimulator.ts
│   └── useSessionTimer.ts         # Counts up HH:MM:SS
├── pages/
│   ├── LoginPage.tsx
│   ├── patient/
│   │   ├── RequestPage.tsx
│   │   ├── WaitingPage.tsx
│   │   ├── PaymentPage.tsx
│   │   └── ConsultationPage.tsx
│   └── doctor/
│       ├── DashboardPage.tsx
│       ├── InvitationPage.tsx
│       └── ConsultationPage.tsx
├── store/
│   └── useAppStore.ts             # Zustand store
├── router/
│   └── index.tsx                  # All routes + guards
├── styles/
│   └── globals.css                # CSS variables + RTL base
└── main.tsx
```

---

## 🌍 Localization Notes

- **All text must be Arabic**
- Set `<html lang="ar" dir="rtl">` on the root HTML element
- Add `direction: rtl; text-align: right;` to body
- Tailwind: use `rtl:` variants where needed; enable RTL plugin or manually handle flex direction
- Numbers: use Arabic-Indic numerals (`١٢٣`) OR Western (`123`) — **be consistent, pick one**. Western (123) recommended for technical values (timer, IDs)
- Dates/Times: format as `HH:mm` (24-hour) for chat timestamps
- Currency: `ر.س` suffix (Saudi Riyal)
- Font loading: preload Cairo and IBM Plex Sans Arabic from Google Fonts

---

## ✅ Final Checklist

Before considering the build complete, verify:

- [ ] RTL layout works correctly on all pages (no LTR content bleeding)
- [ ] Login → role-based redirect works (patient vs doctor)
- [ ] Patient: full flow from `/request` → `/waiting` → `/payment` → `/consultation/:id`
- [ ] Doctor: full flow from `/dashboard` → `/invitation` → `/consultation/:id`
- [ ] WebSocket simulation drives both portals (invitation arrives, chat messages arrive)
- [ ] Countdown timer on invitation page correctly auto-rejects at 0
- [ ] File upload mock works with preview in chat and file panel
- [ ] Online toggle triggers heartbeat simulation
- [ ] Session timer counts up in consultation rooms
- [ ] All toast notifications appear in Arabic
- [ ] Dark doctor theme is consistent across doctor portal pages
- [ ] Consultation room is fixed-height (no page scroll), chat scrolls internally
- [ ] Mobile layout is functional (single column, no overflow)
- [ ] Loading/error states on every async action
- [ ] Route guards redirect unauthenticated users to `/login`
