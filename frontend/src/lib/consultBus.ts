// Cross-tab event bus for simulating real-time sync between
// patient and doctor browsers/tabs during the demo.

export type ConsultEvent =
  | {
      type: "PAYMENT_COMPLETED";
      appointment_id: number;
      room_id: number;
      patient_name: string;
      specialty: string;
    }
  | {
      type: "PAYMENT_FAILED";
      appointment_id: number;
    }
  | {
      type: "INVITATION_ACCEPTED";
      appointment_id: number;
      doctor_name: string;
    };

const CHANNEL_NAME = "tahur-consult-bus";
const STORAGE_KEY = "tahur-consult-bus-last";

type Listener = (e: ConsultEvent) => void;

let channel: BroadcastChannel | null = null;
const listeners = new Set<Listener>();

function ensureChannel() {
  if (typeof window === "undefined") return null;
  if (channel) return channel;
  if (typeof BroadcastChannel !== "undefined") {
    channel = new BroadcastChannel(CHANNEL_NAME);
    channel.onmessage = (msg) => {
      listeners.forEach((l) => l(msg.data as ConsultEvent));
    };
  }
  // Storage event fallback for browsers without BroadcastChannel
  window.addEventListener("storage", (ev) => {
    if (ev.key !== STORAGE_KEY || !ev.newValue) return;
    try {
      const parsed = JSON.parse(ev.newValue) as { event: ConsultEvent };
      listeners.forEach((l) => l(parsed.event));
    } catch {
      /* ignore */
    }
  });
  return channel;
}

export function publishConsultEvent(event: ConsultEvent) {
  if (typeof window === "undefined") return;
  ensureChannel();
  channel?.postMessage(event);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ event, ts: Date.now() }));
  } catch {
    /* ignore */
  }
}

export function subscribeConsultEvent(listener: Listener) {
  ensureChannel();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
