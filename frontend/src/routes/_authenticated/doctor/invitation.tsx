import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect } from "react";
import { AlertCircle } from "lucide-react";
import { CountdownRing } from "@/components/shared/CountdownRing";
import { useAppStore } from "@/store/useAppStore";
import { toast } from "sonner";
import { translateSpecialty } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/doctor/invitation")({
  component: InvitationPage,
});

function InvitationPage() {
  const navigate = useNavigate();
  const invitation = useAppStore((s) => s.pendingInvitation);
  const setInvitation = useAppStore((s) => s.setPendingInvitation);
  const setAwaitingPayment = useAppStore((s) => s.setAwaitingPayment);
  const setDoctorOnline = useAppStore((s) => s.setDoctorOnline);
  const acceptInvitation = useAppStore((s) => s.acceptInvitation);
  const rejectInvitation = useAppStore((s) => s.rejectInvitation);

  useEffect(() => {
    if (!invitation) navigate({ to: "/doctor/dashboard" });
  }, [invitation, navigate]);

  const onTimeout = useCallback(() => {
    if (invitation) {
      rejectInvitation(invitation.appointment_id);
    }
    setInvitation(null);
    toast.info("انتهت المهلة. تم رفض الطلب تلقائياً");
    navigate({ to: "/doctor/dashboard" });
  }, [navigate, invitation, setInvitation, rejectInvitation]);

  const accept = () => {
    if (!invitation) return;
    
    // Dispatch real WebSocket acceptance response to backend matching engine
    acceptInvitation(invitation.appointment_id);
    
    setAwaitingPayment({
      appointment_id: invitation.appointment_id,
      patient_name: invitation.patient_name,
      specialty: invitation.specialty,
      accepted_at: Date.now(),
    });
    
    setInvitation(null);
    setDoctorOnline(false); // Stop sending heartbeats while occupied
    toast.success("تم قبول الطلب — بانتظار دفع المريض");
    navigate({ to: "/doctor/awaiting-payment" });
  };

  const reject = () => {
    if (invitation) {
      // Dispatch real WebSocket reject response
      rejectInvitation(invitation.appointment_id);
    }
    setInvitation(null);
    toast.info("تم رفض الطلب");
    navigate({ to: "/doctor/dashboard" });
  };

  if (!invitation) return null;

  return (
    <div className="fixed inset-0 bg-black/85 backdrop-blur-sm flex items-center justify-center z-50 p-4" dir="rtl">
      <div className="w-full max-w-[480px] bg-doctor-surface rounded-2xl overflow-hidden shadow-[0_0_80px_-10px_rgba(217,119,6,0.6)] border border-warning/40">
        <div className="bg-warning text-white font-bold text-center py-2.5 flex items-center justify-center gap-2 text-sm">
          <AlertCircle size={16} />
          طلب استشارة طارئة جديد
        </div>

        <div className="p-8 text-white text-center">
          <div className="flex justify-center mb-6">
            <CountdownRing seconds={20} onComplete={onTimeout} />
          </div>

          <div className="space-y-4 text-right bg-doctor-bg/50 rounded-xl p-5 mb-6">
            <Field label="المريض" value={invitation.patient_name} bold />
            <Field label="التخصص المطلوب" value={translateSpecialty(invitation.specialty)} pill />
            <Field label="وقت الطلب" value="منذ لحظات" />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <button
              onClick={accept}
              className="h-14 bg-success hover:bg-success/90 text-white font-bold rounded-xl text-base"
            >
              ✓ قبول الطلب
            </button>
            <button
              onClick={reject}
              className="h-14 border border-danger text-danger hover:bg-danger/10 font-bold rounded-xl text-base"
            >
              ✗ رفض الطلب
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function Field({ label, value, bold, pill }: { label: string; value: string; bold?: boolean; pill?: boolean }) {
  return (
    <div className="flex justify-between items-center">
      <span className="text-xs text-text-muted">{label}</span>
      {pill ? (
        <span className="px-3 py-1 rounded-full bg-primary text-white text-xs font-semibold">{value}</span>
      ) : (
        <span className={`text-white ${bold ? "text-lg font-bold" : "text-sm"}`}>{value}</span>
      )}
    </div>
  );
}
