import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { toast } from "sonner";
import {
  loginApi,
  getMeApi,
  requestAppointmentApi,
  createPaymentSessionApi,
  confirmPaymentApi,
  uploadFileApi,
  closeRoomApi
} from "@/api/client";

export interface User {
  id: number;
  name: string;
  email: string;
  role: "PATIENT" | "DOCTOR";
  specialty?: string;
  rating?: number;
}

export interface Appointment {
  id: number;
  specialty: string;
  status: "REQUESTED" | "MATCHING" | "PAYMENT_PENDING" | "CONFIRMED" | "REJECTED" | "EXPIRED" | "COMPLETED";
  doctor_id?: number;
}

export interface ConsultationRoom {
  id: number;
  appointment_id: number;
  status: "ACTIVE" | "CLOSED";
  patient_name?: string;
  doctor_name?: string;
  specialty?: string;
}

export interface Message {
  id: number;
  room_id: number;
  sender_id: number;
  sender_role: "PATIENT" | "DOCTOR";
  content: string;
  type: "TEXT" | "FILE";
  file_url?: string;
  file_name?: string;
  created_at: string;
}

export interface UploadedFile {
  file_url: string;
  file_name: string;
  uploader_id: number;
  file_size?: string;
}

export interface PendingInvitation {
  appointment_id: number;
  patient_name: string;
  specialty: string;
  timeout_seconds: number;
}

export interface AwaitingPayment {
  appointment_id: number;
  patient_name: string;
  specialty: string;
  accepted_at: number;
}

interface AppState {
  user: User | null;
  token: string | null;
  wsConnected: boolean;
  currentAppointment: Appointment | null;
  matchingStatus: "IDLE" | "MATCHING" | "INVITATION_SENT" | "ACCEPTED" | "TIMEOUT" | "PAYMENT_PENDING" | "EXPIRED";
  activeRoom: ConsultationRoom | null;
  chatMessages: Message[];
  uploadedFiles: UploadedFile[];
  pendingInvitation: PendingInvitation | null;
  awaitingPayment: AwaitingPayment | null;
  doctorOnline: boolean;

  // Actions
  login: (credentials: { email: string; password: string }) => Promise<User>;
  logout: () => void;
  startMatching: (specialty: string) => Promise<void>;
  setMatchingStatus: (s: AppState["matchingStatus"]) => void;
  setActiveRoom: (room: ConsultationRoom | null) => void;
  addMessage: (m: Omit<Message, "id" | "created_at">) => void;
  addUploadedFile: (f: UploadedFile) => void;
  
  // Real-time Communications
  connectWebSocket: () => void;
  disconnectWebSocket: () => void;
  sendChatMessage: (content: string, roomId: number) => void;
  uploadFile: (file: File, roomId: number) => Promise<void>;
  acceptInvitation: (appointmentId: number) => void;
  rejectInvitation: (appointmentId: number) => void;
  closeRoom: (roomId: number) => Promise<void>;
  
  setPendingInvitation: (i: PendingInvitation | null) => void;
  setAwaitingPayment: (a: AwaitingPayment | null) => void;
  setDoctorOnline: (online: boolean) => void;
  setWsConnected: (c: boolean) => void;
  resetSession: () => void;
}

// Module-level WebSocket descriptor to prevent serialization side-effects in persist state
let socket: WebSocket | null = null;
let heartbeatTimer: any = null;
let reconnectTimer: any = null;

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      user: null,
      token: null,
      wsConnected: false,
      currentAppointment: null,
      matchingStatus: "IDLE",
      activeRoom: null,
      chatMessages: [],
      uploadedFiles: [],
      pendingInvitation: null,
      awaitingPayment: null,
      doctorOnline: false,

      login: async ({ email, password }) => {
        // Authenticate over real HTTP endpoints
        const res = await loginApi(email, password);
        set({ user: res.user as User, token: res.token });
        
        // Connect WS gateway automatically on login
        if (res.user.role === "DOCTOR") {
          get().setDoctorOnline(true);
        } else {
          get().connectWebSocket();
        }
        
        return res.user as User;
      },

      logout: () => {
        // Clean up heartbeats & WebSocket connections on logout
        get().disconnectWebSocket();
        if (heartbeatTimer) {
          clearInterval(heartbeatTimer);
          heartbeatTimer = null;
        }
        
        set({
          user: null,
          token: null,
          currentAppointment: null,
          matchingStatus: "IDLE",
          activeRoom: null,
          chatMessages: [],
          uploadedFiles: [],
          pendingInvitation: null,
          awaitingPayment: null,
          doctorOnline: false,
          wsConnected: false,
        });
      },

      startMatching: async (specialty) => {
        // Create appointment in SQLite
        const res = await requestAppointmentApi(specialty);
        set({
          currentAppointment: { id: res.appointment_id, specialty, status: "REQUESTED" },
          matchingStatus: "MATCHING",
        });
      },

      setMatchingStatus: (s) => set({ matchingStatus: s }),
      setActiveRoom: (room) => set({ activeRoom: room }),

      addMessage: (m) => {
        const msg: Message = {
          ...m,
          id: Date.now() + Math.random(),
          created_at: new Date().toISOString(),
        };
        set({ chatMessages: [...get().chatMessages, msg] });
      },

      addUploadedFile: (f) => set({ uploadedFiles: [...get().uploadedFiles, f] }),

      connectWebSocket: () => {
        const { user, token } = get();
        if (!user || !token || socket) return;

        const wsUrl = `ws://localhost:8000/ws/${user.id}?token=${token}`;
        socket = new WebSocket(wsUrl);

        socket.onopen = () => {
          set({ wsConnected: true });
          
          // Send an immediate heartbeat to register presence in Redis without waiting 10 seconds
          if (get().user?.role === "DOCTOR" && get().doctorOnline) {
            socket?.send(JSON.stringify({ type: "HEARTBEAT" }));
          }
          
          if (reconnectTimer) {
            clearTimeout(reconnectTimer);
            reconnectTimer = null;
          }
        };

        socket.onclose = () => {
          set({ wsConnected: false });
          socket = null;
          
          // Reconnect with 3-second delay on unexpected closures
          if (get().token) {
            reconnectTimer = setTimeout(() => {
              get().connectWebSocket();
            }, 3000);
          }
        };

        socket.onerror = (e) => {
          console.error("WebSocket connection error:", e);
        };

        socket.onmessage = (event) => {
          try {
            const envelope = JSON.parse(event.data);
            const { type, payload } = envelope;

            switch (type) {
              case "APPOINTMENT_INVITATION":
                // Doctor receives incoming patient match
                set({
                  pendingInvitation: {
                    appointment_id: payload.appointment_id,
                    patient_name: payload.patient_name,
                    specialty: payload.specialty,
                    timeout_seconds: payload.timeout_seconds || 20,
                  },
                });
                toast.warning("طلب استشارة جديد طارئ — استجب الآن!");
                break;

              case "MATCHING_UPDATE":
                // Patient receives matching iteration updates
                set({ matchingStatus: payload.status });
                if (payload.status === "PAYMENT_PENDING") {
                  toast.success("✓ تم إيجاد طبيب! بانتظار إتمام الدفع");
                }
                break;

              case "CONSULTATION_STARTED":
                // Both parties notified when room is generated
                set({
                  activeRoom: {
                    id: payload.room_id,
                    appointment_id: payload.appointment_id,
                    status: "ACTIVE",
                    patient_name: payload.patient_name,
                    doctor_name: payload.doctor_name,
                    specialty: payload.specialty,
                  },
                  matchingStatus: "ACCEPTED",
                  pendingInvitation: null,
                  awaitingPayment: null,
                });
                toast.success("بدأت الجلسة الاستشارية!");
                break;

              case "CHAT_MESSAGE":
                // Real-time chat sync
                get().addMessage({
                  room_id: payload.room_id,
                  sender_id: payload.sender_id,
                  sender_role: payload.sender_role,
                  content: payload.message,
                  type: payload.type || "TEXT",
                });
                break;

              case "FILE_UPLOADED":
                // Real-time uploaded asset sync
                get().addUploadedFile({
                  file_url: payload.file_url,
                  file_name: payload.file_name,
                  uploader_id: payload.uploader_id,
                });
                get().addMessage({
                  room_id: payload.room_id,
                  sender_id: payload.uploader_id,
                  sender_role: payload.uploader_id === get().user?.id ? get().user.role : (get().user?.role === "DOCTOR" ? "PATIENT" : "DOCTOR"),
                  content: payload.file_url,
                  type: "FILE",
                  file_url: payload.file_url,
                  file_name: payload.file_name,
                });
                break;

              case "CONSULTATION_ENDED":
                // Session closed
                toast.info("انتهت الجلسة الاستشارية من قبل الطرف الآخر");
                get().resetSession();
                break;

              case "PAYMENT_EXPIRED":
                toast.error("انتهت مهلة الدفع للاستشارة");
                get().resetSession();
                break;

              case "MATCHING_EXPIRED":
                toast.error("لم نتمكن من العثور على أطباء متاحين حالياً");
                set({ matchingStatus: "EXPIRED" });
                break;

              default:
                break;
            }
          } catch (err) {
            console.error("Error parsing WebSocket event:", err);
          }
        };
      },

      disconnectWebSocket: () => {
        if (socket) {
          socket.close();
          socket = null;
        }
        set({ wsConnected: false });
      },

      sendChatMessage: (content, roomId) => {
        if (socket && socket.readyState === WebSocket.OPEN) {
          socket.send(
            JSON.stringify({
              type: "CHAT_MESSAGE",
              payload: { room_id: roomId, message: content },
            })
          );
        } else {
          toast.error("حدث خطأ في الاتصال بالخادم، يرجى إعادة المحاولة");
        }
      },

      uploadFile: async (file, roomId) => {
        const user = get().user;
        if (!user) return;
        
        // Execute real REST multipart file upload
        const res = await uploadFileApi(file, roomId);
        
        // Note: The backend will broadcast the FILE_UPLOADED WebSocket event,
        // which socket.onmessage catches and automatically appends to chatMessages!
        // So we don't need to manually insert it here to prevent duplicates.
      },

      acceptInvitation: (appointmentId) => {
        if (socket && socket.readyState === WebSocket.OPEN) {
          socket.send(
            JSON.stringify({
              type: "INVITATION_RESPONSE",
              payload: { appointment_id: appointmentId, response: "ACCEPT" },
            })
          );
        }
      },

      rejectInvitation: (appointmentId) => {
        if (socket && socket.readyState === WebSocket.OPEN) {
          socket.send(
            JSON.stringify({
              type: "INVITATION_RESPONSE",
              payload: { appointment_id: appointmentId, response: "REJECT" },
            })
          );
        }
      },

      closeRoom: async (roomId) => {
        await closeRoomApi(roomId);
        get().resetSession();
      },

      setPendingInvitation: (i) => set({ pendingInvitation: i }),
      
      setAwaitingPayment: (a) => set({ awaitingPayment: a }),

      setDoctorOnline: (online) => {
        set({ doctorOnline: online });
        if (online) {
          get().connectWebSocket();
          
          // Doctor presence Heartbeat scheduler (runs every 10 seconds)
          if (!heartbeatTimer) {
            heartbeatTimer = setInterval(() => {
              if (socket && socket.readyState === WebSocket.OPEN) {
                socket.send(JSON.stringify({ type: "HEARTBEAT" }));
              }
            }, 10000);
          }
        } else {
          if (heartbeatTimer) {
            clearInterval(heartbeatTimer);
            heartbeatTimer = null;
          }
          get().disconnectWebSocket();
        }
      },

      setWsConnected: (c) => set({ wsConnected: c }),

      resetSession: () =>
        set({
          currentAppointment: null,
          matchingStatus: "IDLE",
          activeRoom: null,
          chatMessages: [],
          uploadedFiles: [],
          pendingInvitation: null,
          awaitingPayment: null,
        }),
    }),
    {
      name: "tahur-store",
      storage: createJSONStorage(() => sessionStorage),
      partialize: (s) => ({ user: s.user, token: s.token }),
    }
  )
);
