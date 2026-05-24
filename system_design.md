# Tahur On-Demand Medical Consultation System: System Design & Integration Workflow

This document provides a comprehensive system design and technical walkthrough of the **Tahur** medical matching prototype. It delineates the interactions between the React SPA frontend, the FastAPI backend, SQLite relational storage, Redis transient caches, and live WebSocket duplex protocols.

![High-level Tahur architecture](img/high-level.png)

---

## 1. System Architecture Overview

The system utilizes a low-latency, full-duplex event architecture to achieve real-time doctor presence registration, sequential matching loops, secure sandbox payments, and active text/file consultation rooms.

```mermaid
flowchart TB
    %% Client Tier
    subgraph Clients ["Client Tier (React SPA)"]
        Patient["Patient Browser Tab\n(Isolated sessionStorage)"]
        Doctor["Doctor Browser Tab\n(Isolated sessionStorage)"]
    end

    %% API Gateway & Backend
    subgraph Backend ["Application Tier (FastAPI)"]
        API["FastAPI App Server"]
        WS["WebSocket Connection Gateway"]
        MatchLoop["Asynchronous Matching Loop\n(asyncio Background Tasks)"]
    end

    %% Cache & Persistence
    subgraph Data ["Storage & Cache Tier"]
        SQLite[("SQLite Relational DB\n(Users, Appointments, Rooms, Messages)")]
        Redis[("Redis Transient Cache\n(Doctor Presence & Matching Queues)")]
    end

    %% Interactions
    Patient -->|1. HTTP POST /appointments/request| API
    API -->|2. Spawn fire-and-forget task| MatchLoop
    MatchLoop -->|3. Query online matching specialty| Redis
    MatchLoop -->|4. Fetch & rank available profiles| SQLite
    
    Doctor -->|Presence: WS HEARTBEAT / ws://| WS
    WS -->|Record doctor online status| Redis

    MatchLoop -->|5. Send APPOINTMENT_INVITATION| WS
    WS -->|Broadcast invite| Doctor
    
    Doctor -->|6. WS INVITATION_RESPONSE (ACCEPT)| WS
    WS -->|Notify and unblock matching loop| MatchLoop
    
    MatchLoop -->|7. Set temporary doctor reservation| Redis
    MatchLoop -->|8. Push PAYMENT_PENDING state| WS
    WS -->|Redirect to checkout| Patient
    
    Patient -->|9. HTTP POST confirm sandbox payment| API
    API -->|10. Create room, save database, delete cache| SQLite
    API -->|11. Broadcast room open signallers| WS
    WS -->|CONSULTATION_STARTED| Patient
    WS -->|CONSULTATION_STARTED| Doctor
```

![End-to-end consultation workflow](img/end2end-workflow.png)

---

## 2. Storage & Cache Tier Schemas

### A. Redis Cache Structures
Redis acts as a high-speed, volatile presence and state-tracking layer. 

![Storage layer: Redis and SQLite integration](img/storage-layer.png)

1. **Doctor Online Pool**
   * **Key**: `doctors:online`
   * **Type**: Set (`SADD` / `SREM`)
   * **Value**: Doctor User IDs (e.g., `["3", "4"]`)

2. **Individual Presence TTL**
   * **Key**: `doctor:presence:{doctor_id}`
   * **Type**: String
   * **Value**: `"ONLINE"`
   * **TTL**: `15` seconds (updated via 10-second client WebSocket `HEARTBEAT` pulses)

3. **Active Matching Loop Index**
   * **Key**: `matching:active:{appointment_id}`
   * **Type**: Hash (`HSET`)
   * **Fields**:
     * `index`: Current index in ranked doctor sequence (e.g., `"0"`)
     * `doctors`: JSON array of ranked candidate doctor IDs (e.g., `"[3, 4]"`)
     * `current_doctor`: Active doctor candidate ID currently being invited (e.g., `"3"`)

4. **Temporary Doctor Payment Reservation**
   * **Key**: `appointment:reservation:{appointment_id}`
   * **Type**: String
   * **Value**: Reserved Doctor ID (e.g., `"3"`)
   * **TTL**: `300` seconds (5 minutes) to protect checkout from race conditions.

---

### B. SQLite Relational Tables (SQLAlchemy Models)

```mermaid
erDiagram
    USERS {
        int id PK
        string name
        string email
        string password
        string role "PATIENT | DOCTOR"
        string specialty "Nullable"
        float rating "Nullable"
    }

    APPOINTMENTS {
        int id PK
        int patient_id FK
        int doctor_id FK "Nullable"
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
    }

    MESSAGES {
        int id PK
        int room_id FK
        int sender_id FK
        string sender_role "PATIENT | DOCTOR"
        string content
        string type "TEXT | FILE"
        string file_url "Nullable"
        string file_name "Nullable"
        datetime created_at
    }

    USERS ||--o{ APPOINTMENTS : "requests/performs"
    APPOINTMENTS ||--|| CONSULTATION_ROOMS : "generates"
    CONSULTATION_ROOMS ||--o{ MESSAGES : "contains"
```

---

## 3. End-to-End Real-Time Lifecycle Flow

```mermaid
sequenceDiagram
    autonumber
    actor P as Patient (Client)
    actor D as Doctor (Client)
    participant B as FastAPI Server
    participant R as Redis Cache
    participant DB as SQLite DB

    %% Step 1: Doctor goes online
    Note over D, R: Doctor registers presence
    D->>B: Establish WebSocket Gateway (/ws/doctor_id?token=JWT)
    B->>R: Add doctor to "doctors:online" and set presence TTL (15s)
    loop Every 10 seconds
        D->>B: Send frame: {"type": "HEARTBEAT"}
        B->>R: Refresh presence TTL (15s)
    Loop End

    %% Step 2: Patient submits appointment request
    Note over P, B: Consultation request lifecycle starts
    P->>B: HTTP POST /appointments/request {"specialty": "Cardiology"}
    B->>DB: Insert Appointment (Status: REQUESTED)
    B-->>P: Return 200 {"appointment_id": X, "status": "REQUESTED"}
    B->>B: Spawn background task: run_matching_loop()

    %% Step 3: Sequential Matching
    Note over B, R: Match Loop Worker Searches Candidates
    B->>R: Fetch online doctor IDs from "doctors:online"
    R-->>B: Return User IDs [3, 4]
    B->>DB: Query User profiles matching IDs, role=DOCTOR, specialty="Cardiology"
    DB-->>B: Return Ranked Doctors (sorted by descending Rating)
    B->>R: HSET matching:active:X (track current ranked doctor)
    
    %% Loop invitations
    Note over B, D: Inviting Doctor index 0
    B->>B: Dispatch WebSocket: "APPOINTMENT_INVITATION" to Doctor
    B->>B: Dispatch WebSocket: "MATCHING_UPDATE" (INVITATION_SENT) to Patient
    D->>D: Play notification sound & render accept/reject overlay (20s countdown)

    alt Doctor ACCEPTS Invitation
        D->>B: Send frame: {"type": "INVITATION_RESPONSE", "payload": {"appointment_id": X, "response": "ACCEPT"}}
        B->>R: Set doctor reservation key: appointment:reservation:X (TTL 5m)
        B->>DB: Update Appointment Status to PAYMENT_PENDING
        B->>B: Dispatch WebSocket: "MATCHING_UPDATE" (PAYMENT_PENDING) to Patient
        D->>D: Route to /doctor/awaiting-payment (Stripe checkout lock)
        P->>P: Redirect to /patient/payment
    else Doctor REJECTS Invitation or Timer Expires
        Note over B, D: Fallback to next doctor in ranked sequence...
    end

    %% Step 4: Payment Simulation & Room Activation
    Note over P, B: Patient Sandbox Checkout Flow
    P->>B: HTTP POST /payments/create-session {"appointment_id": X}
    B->>DB: Verify appointment belongs to patient and is PAYMENT_PENDING
    B->>DB: Retrieve assigned dynamic doctor profile details
    B-->>P: Return Checkout URL & matched Doctor info (Name, Specialty, Rating)
    P->>B: HTTP POST /webhooks/payment {"appointment_id": X, "status": "succeeded"}
    
    B->>R: Retrieve reserved doctor from Redis key "appointment:reservation:X"
    B->>DB: Update Appointment Status to CONFIRMED
    B->>DB: Insert Consultation Room (status: ACTIVE)
    B->>R: Clean up matching tracking keys in Redis
    
    B->>B: Broadcast WebSocket: "CONSULTATION_STARTED" to Patient and Doctor
    Note over P, D: Direct connection established
    P->>P: Route to /patient/consultation/room_id
    D->>D: Route to /doctor/consultation/room_id

    %% Step 5: Real-time Communication
    Note over P, D: Live consultation room chat
    P->>B: Send frame: {"type": "CHAT_MESSAGE", "payload": {"room_id": Z, "message": "Hello Doctor"}}
    B->>DB: Save Message in Relational Store
    B->>B: Broadcast WebSocket frame "CHAT_MESSAGE" to Doctor
    D->>D: Renders chat bubble in real-time
```

---

## 4. WebSocket Use Cases

The system uses WebSocket events for doctor presence, appointment invitations, invitation responses, consultation start signaling, and live chat messages during active sessions.

![WebSocket use cases and event flows](img/websocket-cases.png)

---

## 5. WebSocket Signalling Frame Protocol

To prevent frame serialization overhead, the gateway uses a standardized envelope format:

```json
{
  "type": "EVENT_TYPE_IDENTIFIER",
  "payload": {
    "field1": "value1",
    "field2": "value2"
  }
}
```

### Key Signalling Message Schemas

#### A. Presence Heartbeat (Doctor $\rightarrow$ Backend)
Sent every 10 seconds to maintain presence state in the matching pool.
```json
{
  "type": "HEARTBEAT"
}
```

#### B. Appointment Invitation (Backend $\rightarrow$ Doctor)
Dispatched when the sequential loop matches a doctor. Triggers a countdown ring in the UI.
```json
{
  "type": "APPOINTMENT_INVITATION",
  "payload": {
    "appointment_id": 12,
    "patient_name": "Ahmed Mansour",
    "specialty": "Cardiology",
    "timeout_seconds": 20
  }
}
```

#### C. Invitation Response (Doctor $\rightarrow$ Backend)
Doctor accepts or rejects the invitation. Unblocks the asynchronous loop worker.
```json
{
  "type": "INVITATION_RESPONSE",
  "payload": {
    "appointment_id": 12,
    "response": "ACCEPT"
  }
}
```

#### D. Matching Update (Backend $\rightarrow$ Patient)
Notifies the patient's browser about the progress of the matching engine.
```json
{
  "type": "MATCHING_UPDATE",
  "payload": {
    "status": "PAYMENT_PENDING"
  }
}
```

#### E. Consultation Started (Backend $\rightarrow$ Both Parties)
Sent to both clients upon successful payment confirmation. Signals the clients to route to the consultation room.
```json
{
  "type": "CONSULTATION_STARTED",
  "payload": {
    "room_id": 45,
    "appointment_id": 12,
    "patient_name": "Ahmed Mansour",
    "doctor_name": "Dr. Mohamed Al-Ahmadi",
    "specialty": "Cardiology"
  }
}
```

#### F. Chat Message (Bi-directional)
Used for live chat communication during active consultations.
```json
{
  "type": "CHAT_MESSAGE",
  "payload": {
    "room_id": 45,
    "message": "Hello Doctor, I have been experiencing heart palpitations for two days.",
    "sender_id": 1,
    "sender_role": "PATIENT",
    "type": "TEXT"
  }
}
```

---

## 5. Tab Isolation Architecture (`sessionStorage`)

To avoid credentials overwrite issues when developers run multi-role simulations on a single computer, the client uses **`sessionStorage`** instead of the shared `localStorage`:

```
                 [ Browser Instance ]
                 
       Tab 1 (Doctor Portal)        Tab 2 (Patient Portal)
      +----------------------+     +----------------------+
      | sessionStorage:      |     | sessionStorage:      |
      |   user: {role: DOC}  |     |   user: {role: PAT}  |
      |   token: "doc_jwt..."|     |   token: "pat_jwt..."|
      +----------------------+     +----------------------+
                 |                             |
         WS Gateway (Doc)              WS Gateway (Pat)
                 |                             |
      ws://localhost:8000/ws/3      ws://localhost:8000/ws/1
```

* **No Tab Conflicts**: Each browser tab maintains a fully isolated `sessionStorage` scope under the same origin (`http://localhost:8080`).
* **Clean State Transitions**: Pages can be safely refreshed without losing authentication states, while guaranteeing that doctor heartbeat operations do not affect the patient's checkout flow.
