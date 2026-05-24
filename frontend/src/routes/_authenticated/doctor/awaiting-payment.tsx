import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Loader2, CreditCard, ShieldCheck, XCircle } from "lucide-react";
import { DoctorLayout } from "@/components/doctor/DoctorLayout";
import { useAppStore } from "@/store/useAppStore";
import { toast } from "sonner";
import { translateSpecialty } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/doctor/awaiting-payment")({
  component: AwaitingPaymentPage,
});

const PAYMENT_TIMEOUT_SECONDS = 300; // Match 5 minutes backend reservation TTL

function AwaitingPaymentPage() {
  const navigate = useNavigate();
  const awaiting = useAppStore((s) => s.awaitingPayment);
  const setAwaiting = useAppStore((s) => s.setAwaitingPayment);
  const activeRoom = useAppStore((s) => s.activeRoom);
  const setDoctorOnline = useAppStore((s) => s.setDoctorOnline);
  const [secondsLeft, setSecondsLeft] = useState(PAYMENT_TIMEOUT_SECONDS);

  // Guard: redirect home if there is no pending awaiting state
  useEffect(() => {
    if (!awaiting) navigate({ to: "/doctor/dashboard" });
  }, [awaiting, navigate]);

  // Reactive listener: The second the backend confirms payment via WS, route to room
  useEffect(() => {
    if (activeRoom && awaiting && activeRoom.appointment_id === awaiting.appointment_id) {
      setAwaiting(null);
      toast.success("اكتمل الدفع — بدء الاستشارة الآن");
      navigate({ to: "/doctor/consultation/$id", params: { id: String(activeRoom.id) } });
    }
  }, [activeRoom, awaiting, navigate, setAwaiting]);

  // Countdown timer matching backend reservation window
  useEffect(() => {
    if (!awaiting) return;
    const i = setInterval(() => setSecondsLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(i);
  }, [awaiting]);

  useEffect(() => {
    if (secondsLeft === 0 && awaiting) {
      setAwaiting(null);
      toast.warning("انتهت مهلة الدفع — تم إلغاء الجلسة");
      setDoctorOnline(true);
      navigate({ to: "/doctor/dashboard" });
    }
  }, [secondsLeft, awaiting, navigate, setAwaiting, setDoctorOnline]);

  const cancel = () => {
    setAwaiting(null);
    setDoctorOnline(true);
    toast.info("تم إلغاء انتظار الدفع");
    navigate({ to: "/doctor/dashboard" });
  };

  if (!awaiting) return null;

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const ss = String(secondsLeft % 60).padStart(2, "0");
  const progressPct = (secondsLeft / PAYMENT_TIMEOUT_SECONDS) * 100;

  return (
    <DoctorLayout>
      <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center p-6">
        <div className="w-full max-w-[560px]">
          <div className="bg-doctor-surface border border-doctor-border rounded-2xl overflow-hidden">
            <div className="bg-primary/15 text-primary text-center py-2.5 text-sm font-semibold flex items-center justify-center gap-2">
              <ShieldCheck size={16} />
              تم قبول الطلب — بانتظار إتمام المريض للدفع
            </div>

            <div className="p-8 text-white text-center">
              <div className="relative w-28 h-28 mx-auto mb-6">
                <div className="absolute inset-0 rounded-full border-4 border-doctor-border" />
                <div className="absolute inset-0 rounded-full border-4 border-primary border-t-transparent animate-spin" />
                <CreditCard className="absolute inset-0 m-auto text-primary" size={36} />
              </div>

              <h2 className="text-xl font-bold mb-2">جارٍ معالجة الدفع من المريض</h2>
              <p className="text-text-muted text-sm mb-6">
                سيتم فتح غرفة الاستشارة فور إتمام الدفع تلقائياً
              </p>

              <div className="bg-doctor-bg/60 rounded-xl p-5 text-right space-y-3 mb-6">
                <Field label="المريض" value={awaiting.patient_name} bold />
                <Field label="التخصص" value={translateSpecialty(awaiting.specialty)} pill />
                <Field label="رقم الموعد" value={`#${awaiting.appointment_id}`} />
              </div>

              <div className="mb-6">
                <div className="flex items-center justify-between text-xs text-text-muted mb-2">
                  <span className="flex items-center gap-1.5">
                    <Loader2 size={12} className="animate-spin" />
                    بانتظار تأكيد بوابة الدفع
                  </span>
                  <span className="font-mono tabular-nums text-white">{mm}:{ss}</span>
                </div>
                <div className="h-1.5 bg-doctor-border rounded-full overflow-hidden">
                  <div
                    className="h-full bg-primary transition-[width] duration-1000 ease-linear"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>

              <button
                onClick={cancel}
                className="w-full h-11 border border-danger/60 text-danger hover:bg-danger/10 font-semibold rounded-lg flex items-center justify-center gap-2 text-sm"
              >
                <XCircle size={16} />
                إلغاء وانتظار طلب آخر
              </button>
            </div>
          </div>

          <p className="text-center text-xs text-text-muted mt-4">
            لا تغلق هذه الصفحة — سيتم توجيهك إلى غرفة الاستشارة تلقائياً
          </p>
        </div>
      </div>
    </DoctorLayout>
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
