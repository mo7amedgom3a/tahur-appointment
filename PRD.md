# Product Requirements Document (PRD)
## Project: Tahur Real-Time Doctor-Patient Matching & Consultation System
### Version: 1.0 (MVP Prototype)

---

## 1. Executive Summary & Goal
The **Tahur Appointment System** is a real-time, on-demand medical consultation platform designed to match patients with qualified doctors instantly. This MVP prototype demonstrates a high-performance, resilient, and responsive architecture capable of handling presence tracking, sequential doctor invitations, temporary reservations, simulated Stripe payments, and interactive real-time consultation rooms (chat & file uploads).

### Core Goals
- **On-Demand Matching**: Allow patients to request urgent consultations and match them sequentially with available online doctors based on specific criteria.
- **Low-Latency Signaling**: Facilitate instant feedback loops for invitations, payment confirmations, and chat using WebSockets.
- **Robust Presence Tracking**: Maintain an accurate list of online, active doctors using Redis heartbeats.
- **Simulated Payment Lifecycle**: Secure appointment reservations during simulated checkout with webhook-driven room activation.
- **State-Driven Integrity**: Ensure strict linear progression of appointments via a robust state machine.

---

## 2. High-Level System Architecture
The prototype is built as a **Modular Monolith** for simplicity and performance, utilizing a single **FastAPI** application backed by **SQLite** for relational persistence and **Redis** for sub-millisecond presence tracking and session management.

```mermaid
graph TD
    subgraph Client Layer
        P[Patient Frontend - React]
        D[Doctor Frontend - React]
    end

    subgraph Application Layer (FastAPI Monolith)
        API[REST HTTP API]
        WS[WebSocket Manager]
        Matcher[Matching & Invitation Engine]
        PaySim[Payment Simulator]
    end

    subgraph Data & Cache Layer
        SQLite[(SQLite DB)]
        Redis[(Redis Cache)]
        LocalFS[(Local Storage)]
    end

    P -->|HTTP REST| API
    P <-->|WebSockets| WS
    D -->|HTTP REST| API
    D <-->|WebSockets| WS

    API --> SQLite
    WS --> Redis
    Matcher --> Redis
    Matcher --> SQLite
    API --> LocalFS
```

---

## 3. Data Models & Database Schemas

### SQLite Relational Schema
SQLite handles relational and persistent states (users, appointment logs, room logs, message histories, and upload metadata).

```mermaid
erDiagram
    USERS {
        int id PK
        string name
        string email
        string role "PATIENT | DOCTOR"
        string specialty "nullable"
        float rating "nullable"
        datetime created_at
    }
    APPOINTMENTS {
        int id PK
        int patient_id FK
        int doctor_id FK "nullable"
        string specialty
        string status "REQUESTED | MATCHING | PAYMENT_PENDING | CONFIRMED | REJECTED | EXPIRED | COMPLETED"
        datetime created_at
        datetime updated_at
    }
    CONSULTATION_ROOMS {
        int id PK
        int appointment_id FK
        string status "ACTIVE | CLOSED"
        datetime created_at
        datetime closed_at "nullable"
    }
    MESSAGES {
        int id PK
        int room_id FK
        int sender_id FK
        string content
        string type "TEXT | FILE"
        datetime created_at
    }
    UPLOADS {
        int id PK
        int room_id FK
        int uploader_id FK
        string file_name
        string file_path
        string file_url
        string file_size
        datetime created_at
    }

    USERS ||--o{ APPOINTMENTS : "acts as patient or doctor"
    APPOINTMENTS ||--o| CONSULTATION_ROOMS : "spawns"
    CONSULTATION_ROOMS ||--o{ MESSAGES : "contains"
    CONSULTATION_ROOMS ||--o{ UPLOADS : "contains"
```

### Redis Key Structure
Redis is the source of truth for dynamic, transient states requiring high-frequency updates and automatic expirations.

| Redis Key Pattern | Type | Value / Structure | Description / TTL |
| :--- | :--- | :--- | :--- |
| `doctor:presence:{doctor_id}` | String | `"ONLINE"` | Set by heartbeat. Expires in 15 seconds. |
| `doctors:online` | Set | Set of online `doctor_id`s | Maintained by adding on login/heartbeat, pruned by presence scans. |
| `appointment:reservation:{appointment_id}` | String | `doctor_id` | Holds the reserved doctor. Expires in 300s (5m) if payment isn't completed. |
| `matching:active:{appointment_id}` | Hash | `{ "index": 0, "doctors": "[3, 5, 8]", "current_doctor": 3 }` | Tracks active matching iteration state. |

---

## 4. State Machines

### Appointment Status Transitions
Strict state transitions prevent race conditions and illegal system transitions.

```mermaid
stateDiagram-v2
    [*] --> REQUESTED : Patient creates request
    REQUESTED --> MATCHING : System starts matching
    
    MATCHING --> MATCHING : Doctor rejects / Times out (next doctor invited)
    MATCHING --> EXPIRED : No online doctors or all rejected
    MATCHING --> PAYMENT_PENDING : Doctor accepts invitation

    PAYMENT_PENDING --> CONFIRMED : Simulated payment webhook succeeds
    PAYMENT_PENDING --> REJECTED : Payment window expires (5m timeout)
    
    CONFIRMED --> COMPLETED : Consultation closed by doctor/patient
    
    EXPIRED --> [*]
    REJECTED --> [*]
    COMPLETED --> [*]
```

---

## 5. Core Sequential Matching Flow

This is the central matching engine. It ensures doctors are invited sequentially to avoid overbooking and guarantees patient request priority.

```mermaid
sequenceDiagram
    autonumber
    actor Patient
    participant Backend as Backend Engine
    participant Redis as Redis Cache
    actor Doctor1 as Doctor A (Top Rank)
    actor Doctor2 as Doctor B (Second Rank)

    Patient->>Backend: POST /appointments/request
    activate Backend
    Backend->>Redis: Fetch online doctors (doctors:online)
    Redis-->>Backend: [Doctor A, Doctor B]
    Backend->>Backend: Rank doctors (Rating / Active Load)
    Backend->>Backend: Set status to MATCHING
    
    Note over Backend, Doctor1: Loop Iteration 1: Invite Doctor A
    Backend->>Doctor1: WebSocket [APPOINTMENT_INVITATION]
    Backend->>Backend: Start timeout check (20 seconds)
    
    alt Doctor A Rejects or Times Out (20s elapsed)
        Doctor1-->>Backend: WebSocket [INVITATION_RESPONSE: REJECT] or Timeout
        Backend->>Backend: Move to next doctor
    else Doctor A Accepts
        Doctor1->>Backend: WebSocket [INVITATION_RESPONSE: ACCEPT]
        Backend->>Redis: Set reservation appointment:reservation:{id} = A (TTL 5m)
        Backend->>Backend: Transition status to PAYMENT_PENDING
        Backend-->>Patient: Match Found! Payment Required.
    end
    deactivate Backend

    Note over Backend, Doctor2: Loop Iteration 2 (Only if A fails)
    Backend->>Doctor2: WebSocket [APPOINTMENT_INVITATION]
```

---

## 6. Payment & Consultation Room Activation Flow

The system simulates a Stripe payment loop using a sandbox environment. Once payment succeeds, the consultation room instantly activates for both parties.

```mermaid
sequenceDiagram
    autonumber
    actor Patient
    participant Frontend as Patient UI
    participant Backend as Backend Engine
    participant Redis as Redis Cache
    actor Doctor

    Patient->>Frontend: Click "Pay Now"
    Frontend->>Backend: POST /payments/create-session
    Backend-->>Frontend: { "payment_url": "/fake-checkout/123" }
    
    Frontend->>Frontend: Redirect to Fake Checkout Page
    Patient->>Frontend: Clicks "Confirm Sandbox Payment"
    
    Frontend->>Backend: POST /webhooks/payment (Simulated Webhook)
    activate Backend
    Backend->>Redis: Get Reserved Doctor for Appointment
    Redis-->>Backend: Doctor ID
    Backend->>Backend: Transition status to CONFIRMED
    Backend->>Backend: Create sqlite record for consultation_room
    Backend->>Redis: Delete reservation key (release lock)
    
    Backend-->>Patient: WebSocket [CONSULTATION_STARTED] (Room ID: 1)
    Backend-->>Doctor: WebSocket [CONSULTATION_STARTED] (Room ID: 1)
    deactivate Backend
```

---

## 7. WebSocket Events & Specifications

All real-time coordination runs over a single, secure WebSocket gateway. Events carry a uniform JSON envelope format.

### Envelope Structure
```json
{
  "type": "EVENT_TYPE_STRING",
  "payload": {}
}
```

### Event Reference Catalog

#### 1. Doctor Presence Heartbeat
*   **Direction**: Doctor $\rightarrow$ Backend
*   **Interval**: Every 10 seconds
*   **Purpose**: Keeps the doctor marked as "ONLINE" in Redis.
```json
{
  "type": "HEARTBEAT"
}
```

#### 2. Appointment Invitation
*   **Direction**: Backend $\rightarrow$ Doctor
*   **Purpose**: Requests a doctor to accept an incoming patient match.
```json
{
  "type": "APPOINTMENT_INVITATION",
  "payload": {
    "appointment_id": 123,
    "patient_name": "Ahmed Mansour",
    "specialty": "Cardiology",
    "timeout_seconds": 20
  }
}
```

#### 3. Invitation Response
*   **Direction**: Doctor $\rightarrow$ Backend
*   **Purpose**: Explicit accept or reject decision by the doctor.
```json
{
  "type": "INVITATION_RESPONSE",
  "payload": {
    "appointment_id": 123,
    "response": "ACCEPT" // or "REJECT"
  }
}
```

#### 4. Consultation Started Notification
*   **Direction**: Backend $\rightarrow$ Patient & Doctor
*   **Purpose**: Signals both clients that payment completed and the room is open.
```json
{
  "type": "CONSULTATION_STARTED",
  "payload": {
    "room_id": 1,
    "appointment_id": 123,
    "patient_name": "Ahmed Mansour",
    "doctor_name": "Dr. Sarah Jenkins"
  }
}
```

#### 5. Chat Message Event
*   **Direction**: Bidirectional (Patient $\leftrightarrow$ Backend $\leftrightarrow$ Doctor)
*   **Purpose**: Delivers chat messages in real time.
```json
{
  "type": "CHAT_MESSAGE",
  "payload": {
    "room_id": 1,
    "message": "Hello Doctor, I've been feeling chest tightness.",
    "sender_id": 4,
    "sender_role": "PATIENT"
  }
}
```

#### 6. File Upload Notification
*   **Direction**: Backend $\rightarrow$ Room Participants
*   **Purpose**: Alerts users that a file was successfully uploaded to the room.
```json
{
  "type": "FILE_UPLOADED",
  "payload": {
    "room_id": 1,
    "file_url": "/uploads/x_ray_report.png",
    "file_name": "x_ray_report.png",
    "uploader_id": 4
  }
}
```

---

## 8. Backend REST API Endpoints

### 1. Auth & Profiles (Mocked JWT)
*   `POST /auth/login`: Authenticate as a Patient or Doctor. Returns user model and simulated JWT.
*   `GET /auth/me`: Get current authenticated user details.

### 2. Appointment Matching
*   `POST /appointments/request`:
    *   **Description**: Patient creates a matching request.
    *   **Payload**: `{ "specialty": "Cardiology" }`
    *   **Response**: `{ "appointment_id": 123, "status": "REQUESTED" }`
*   `GET /appointments/{id}`: Fetch status details of an appointment.

### 3. Payment Simulation
*   `POST /payments/create-session`:
    *   **Description**: Creates fake Stripe checkout session for a `PAYMENT_PENDING` appointment.
    *   **Payload**: `{ "appointment_id": 123 }`
    *   **Response**: `{ "payment_url": "/fake-checkout/123" }`
*   `POST /webhooks/payment`:
    *   **Description**: Simulates the Stripe webhook event confirming payment completion.
    *   **Payload**: `{ "appointment_id": 123, "status": "succeeded" }`
    *   **Response**: `{ "status": "processed" }`

### 4. File Room Uploads
*   `POST /uploads`:
    *   **Description**: Multipart/form-data upload endpoint.
    *   **Payload**: `file` (Binary), `room_id` (Integer)
    *   **Response**: `{ "file_url": "/uploads/uuid-name.png", "file_name": "report.png" }`

---

## 9. Frontend Pages & UI Flows

### Patient Experience Flows

```mermaid
graph LR
    Req[/patient/request] --> Wait[/patient/waiting]
    Wait -->|Match Found| Pay[/patient/payment]
    Pay -->|Simulated Success| Room[/patient/consultation/:id]
```

1.  **Request Page (`/patient/request`)**:
    *   **UI/UX**: Minimalist medical check-in dashboard. Dropdown for selecting medical specialties (General Medicine, Cardiology, Pediatrics). Large primary "Request Immediate Consultation" action button.
    *   **Interaction**: Submits matching post request, redirects to Waiting.
2.  **Waiting Dashboard (`/patient/waiting`)**:
    *   **UI/UX**: Glowing concentric pulse animations. A step-by-step progress indicator ("Connecting with doctors...", "Waiting for response...").
    *   **Interaction**: Listens to WebSocket events. If matching times out, offers to try again. If accepted, routes to Payment.
3.  **Checkout Sandbox (`/patient/payment`)**:
    *   **UI/UX**: A fake Stripe checkout interface. Visual receipt showcasing the consultation price and doctor credentials. Large "Pay with Sandbox Account" and "Simulate Decline" buttons.
    *   **Interaction**: Clicking pay sends the simulated webhook, activating the room.
4.  **Consultation Suite (`/patient/consultation/:id`)**:
    *   **UI/UX**: Interactive split layout. Right side: real-time secure messaging room and file upload tray. Left side: active call statistics and doctor status summary.

---

### Doctor Experience Flows

```mermaid
graph LR
    Dash[/doctor/dashboard] -->|Receive Invite| Inv[/doctor/invitation]
    Inv -->|Accept| Room[/doctor/consultation/:id]
    Inv -->|Timeout/Decline| Dash
```

1.  **Doctor Hub (`/doctor/dashboard`)**:
    *   **UI/UX**: Active status toggle switches ("Online / Offline"). Live metric cards demonstrating completed sessions, patient satisfaction rating, and current active queues.
    *   **Interaction**: Triggers background heartbeat when set to "Online".
2.  **Interactive Alert (`/doctor/invitation`)**:
    *   **UI/UX**: Full-screen modal overlay with high-urgency amber alert. Real-time circular countdown timer visual (20 seconds remaining). Details patient's name and primary medical complaint.
    *   **Interaction**: "Accept" or "Decline" actions. Accepting triggers temporary reservation block.
3.  **Consultation Room (`/doctor/consultation/:id`)**:
    *   **UI/UX**: Companion to patient's interface. Access to real-time chat, upload history, and patient notes. Primary "End Consultation" button to close the room.

---

## 10. Frontend State Management (Zustand Store)

A centralized Zustand store guarantees consistent updates across dynamic WebSocket layers.

```typescript
interface AppState {
  // Authentication
  user: User | null;
  role: 'PATIENT' | 'DOCTOR' | null;
  
  // Realtime WS Status
  wsConnected: boolean;
  
  // Appointment Matching
  currentAppointment: Appointment | null;
  matchingStatus: 'IDLE' | 'MATCHING' | 'ACCEPTED' | 'TIMEOUT' | 'PAYMENT_PENDING';
  
  // Consultation
  activeRoom: ConsultationRoom | null;
  chatMessages: Message[];
  uploadedFiles: UploadedFile[];
  
  // Actions
  login: (credentials: LoginInfo) => Promise<void>;
  startMatching: (specialty: string) => Promise<void>;
  acceptInvitation: (appointmentId: number) => void;
  rejectInvitation: (appointmentId: number) => void;
  sendChatMessage: (content: string) => void;
  uploadFile: (file: File) => Promise<void>;
  connectWebSocket: () => void;
}
```

---

## 11. Failure Modes & Resiliency Handling

| Failure Scenario | Impact | System Action & Resolution |
| :--- | :--- | :--- |
| **Doctor Invitation Timeout** | Delay in patient matching | If no `INVITATION_RESPONSE` arrives within 20s, matching loop cancels invite, marks doctor as "busy/declined" in loop scope, and immediately initiates invitation to next ranked doctor. |
| **Payment Timeout / Drop-off** | Idle reserved doctor | Redis key `appointment:reservation:{id}` automatically expires after 300 seconds (5 mins). If expired, the backend transitions the appointment to `REJECTED`, releases doctor, and alerts the patient. |
| **WebSocket Connection Drops** | Real-time communication cut | Clients implement exponential backoff reconnection. If a doctor disconnects, heartbeats stop. After 15 seconds, the doctor is pruned from the Redis online pool. |
| **No Doctors Available** | Patient left stranded | If Redis contains 0 doctors for the specialty or all matching attempts fail, the appointment transitions to `EXPIRED`. The frontend informs the patient and prompts a re-request. |

---

## 12. Recommended Development Phases

```mermaid
gantt
    title Tahur MVP Development Phases
    dateFormat  YYYY-MM-DD
    section Phase 1: Foundation
    FastAPI Core Setup & SQLite Schema :2026-05-24, 2d
    Redis & Presence Heartbeat System :2026-05-26, 1d
    section Phase 2: Core Matching
    WebSocket Gateway & Matching Loop :2026-05-27, 2d
    section Phase 3: Financials
    Payment Simulation & Webhooks   :2026-05-29, 1d
    section Phase 4: Room & Comms
    Chat Engine & Local Uploads       :2026-05-30, 2d
    Zustand Store & UI Assembly      :2026-06-01, 2d
```

### Phase 1: Core Backend & Presence Infrastructure
- Scaffold FastAPI modular structure.
- Define SQLite relational models and repository layers.
- Build the Redis presence integration, including `/auth/login` online registrations and periodic heartbeat validation hooks.

### Phase 2: Real-time WebSocket Messaging & Signaling
- Standardize the WebSocket event gateway structure.
- Set up connection pooling for patients and doctors.
- Connect background event handlers to dispatch `HEARTBEAT` notifications.

### Phase 3: The Matching Loop
- Implement `POST /appointments/request`.
- Build the background asynchronous sequential loop worker that retrieves online doctors, ranks them, dispatches invitation events over WebSockets, and handles the 20-second timeout/decline branch.

### Phase 4: Payment Simulation
- Scaffold `/payments/create-session` and `/webhooks/payment` endpoints.
- Build temporary reservation locks in Redis with automatic TTL values.
- Code the webhook handler that transitions appointments from `PAYMENT_PENDING` to `CONFIRMED` and spawns `consultation_rooms`.

### Phase 5: Interactive Consultation Room & File Uploads
- Add real-time chat message broadcast routing.
- Integrate multipart-file storage with SQLite metadata indexes.
- Package client-side Zustands store configurations and wire up patient and doctor UI pages.
