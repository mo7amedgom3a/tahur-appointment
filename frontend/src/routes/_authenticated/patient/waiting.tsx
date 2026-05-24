import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { XCircle } from "lucide-react";
import { PatientLayout } from "@/components/patient/PatientLayout";
import { PulseAnimation } from "@/components/shared/PulseAnimation";
import { useAppStore } from "@/store/useAppStore";
import { translateSpecialty } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/patient/waiting")({
  component: WaitingPage,
});

const STEPS = [
  { key: "MATCHING", label: "جارٍ البحث عن طبيب متاح..." },
  { key: "INVITATION_SENT", label: "في انتظار قبول الطبيب" },
  { key: "PAYMENT_PENDING", label: "تأكيد الدفع" },
  { key: "ACCEPTED", label: "بدء الاستشارة" },
];

const STATUS_MSG: Record<string, string> = {
  MATCHING: "يتم الآن البحث عن أفضل طبيب متاح",
  INVITATION_SENT: "تم إرسال دعوة للطبيب، بانتظار الرد...",
  PAYMENT_PENDING: "✓ قبل الطبيب الطلب! جارٍ توجيهك لصفحة الدفع...",
  IDLE: "جارٍ التحضير...",
};

function WaitingPage() {
  const navigate = useNavigate();
  const status = useAppStore((s) => s.matchingStatus);
  const setStatus = useAppStore((s) => s.setMatchingStatus);
  const appointment = useAppStore((s) => s.currentAppointment);
  const connectWebSocket = useAppStore((s) => s.connectWebSocket);
  const [expired, setExpired] = useState(false);

  useEffect(() => {
    if (!appointment) {
      navigate({ to: "/patient/request" });
      return;
    }
    
    // Ensure patient socket is actively listening to match loop events
    connectWebSocket();

    if (status === "PAYMENT_PENDING") {
      navigate({ to: "/patient/payment" });
    } else if (status === "EXPIRED") {
      setExpired(true);
    }
  }, [appointment, status, navigate, connectWebSocket]);

  const activeIdx = STEPS.findIndex((s) => s.key === status);

  if (expired) {
    return (
      <PatientLayout>
        <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center p-6">
          <div className="text-center max-w-md">
            <XCircle size={64} className="text-danger mx-auto" />
            <h2 className="text-2xl font-bold text-text-primary mt-4">لم نتمكن من إيجاد طبيب متاح حالياً</h2>
            <p className="text-text-secondary mt-2">يمكنك إعادة المحاولة أو اختيار تخصص آخر</p>
            <div className="flex gap-3 justify-center mt-6">
              <button
                onClick={() => {
                  setExpired(false);
                  setStatus("MATCHING");
                  navigate({ to: "/patient/request" });
                }}
                className="px-6 h-11 bg-primary text-white rounded-lg font-bold hover:bg-primary-light"
              >
                إعادة المحاولة
              </button>
              <button
                onClick={() => navigate({ to: "/patient/request" })}
                className="px-6 h-11 border border-primary text-primary rounded-lg font-bold hover:bg-primary-pale"
              >
                تغيير التخصص
              </button>
            </div>
          </div>
        </div>
      </PatientLayout>
    );
  }

  return (
    <PatientLayout>
      <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center p-6">
        <div className="w-full max-w-[560px] text-center">
          {appointment && (
            <span className="inline-block px-4 py-1.5 rounded-full bg-primary-pale text-primary text-sm font-semibold">
              طلب #{appointment.id} • {translateSpecialty(appointment.specialty)}
            </span>
          )}
          <div className="flex justify-center mt-8 mb-8">
            <PulseAnimation />
          </div>
          <p className="text-text-secondary mb-8">{STATUS_MSG[status] ?? STATUS_MSG.IDLE}</p>

          <div className="bg-white rounded-2xl p-6 shadow-card text-right">
            <ol className="space-y-4">
              {STEPS.map((step, i) => {
                const isActive = i === activeIdx;
                const isDone = i < activeIdx;
                return (
                  <li key={step.key} className="flex items-center gap-3">
                    <span
                      className={`w-3 h-3 rounded-full shrink-0 ${
                        isDone ? "bg-success" : isActive ? "bg-primary pulse-dot" : "bg-border"
                      }`}
                    />
                    <span
                      className={`text-sm ${
                        isDone ? "text-success" : isActive ? "text-text-primary font-bold" : "text-text-muted"
                      }`}
                    >
                      {step.label}
                    </span>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      </div>
    </PatientLayout>
  );
}
