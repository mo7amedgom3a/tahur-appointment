import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Lock, CreditCard, Loader2, ShieldCheck } from "lucide-react";
import { PatientLayout } from "@/components/patient/PatientLayout";
import { DoctorCard } from "@/components/shared/DoctorCard";
import { useAppStore } from "@/store/useAppStore";
import { confirmPaymentApi, createPaymentSessionApi } from "@/api/client";
import { toast } from "sonner";
import { translateSpecialty } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/patient/payment")({
  component: PaymentPage,
});

function PaymentPage() {
  const navigate = useNavigate();
  const appointment = useAppStore((s) => s.currentAppointment);
  const activeRoom = useAppStore((s) => s.activeRoom);
  const resetSession = useAppStore((s) => s.resetSession);
  const [processing, setProcessing] = useState(false);

  const [doctorInfo, setDoctorInfo] = useState<{ name: string; specialty: string; rating: number } | null>(null);
  const [loadingDoctor, setLoadingDoctor] = useState(true);

  // Guard: redirect back to check-in if there is no active appointment
  useEffect(() => {
    if (!appointment) navigate({ to: "/patient/request" });
  }, [appointment, navigate]);

  // Fetch dynamic doctor details assigned to this payment session
  useEffect(() => {
    if (!appointment) return;
    setLoadingDoctor(true);
    createPaymentSessionApi(appointment.id)
      .then((res: any) => {
        setDoctorInfo({
          name: res.doctor_name,
          specialty: res.doctor_specialty,
          rating: res.doctor_rating,
        });
      })
      .catch((err) => {
        console.error("Failed to load doctor details", err);
      })
      .finally(() => {
        setLoadingDoctor(false);
      });
  }, [appointment]);

  // Reactive listener: The second the backend confirms payment via WS, route to room
  useEffect(() => {
    if (activeRoom && appointment && activeRoom.appointment_id === appointment.id) {
      toast.success("تم الدفع بنجاح! بدأت الاستشارة");
      navigate({ to: "/patient/consultation/$id", params: { id: String(activeRoom.id) } });
    }
  }, [activeRoom, appointment, navigate]);

  const pay = async (status: "succeeded" | "failed") => {
    if (!appointment) return;
    setProcessing(true);
    try {
      // Trigger real simulated payment webhook REST call on FastAPI
      await confirmPaymentApi(appointment.id, status);
      
      if (status === "failed") {
        toast.error("تمت محاكاة فشل الدفع — إلغاء الجلسة");
        resetSession();
        navigate({ to: "/patient/request" });
      }
    } catch (err: any) {
      toast.error(err.message || "فشل الدفع. يرجى المحاولة مجدداً");
      setProcessing(false);
    }
  };

  return (
    <PatientLayout>
      <div className="max-w-[1100px] mx-auto p-6">
        <div className="grid lg:grid-cols-5 gap-6">
          <aside className="lg:col-span-2 bg-white rounded-2xl p-6 shadow-card">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-success bg-success/10 px-3 py-1 rounded-full">
              <ShieldCheck size={14} /> محمي وآمن
            </div>
            <h2 className="text-lg font-bold mt-4 mb-4">ملخص الاستشارة</h2>
            {loadingDoctor ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="animate-spin text-primary" size={24} />
              </div>
            ) : doctorInfo ? (
              <DoctorCard
                name={doctorInfo.name}
                specialty={translateSpecialty(doctorInfo.specialty)}
                rating={doctorInfo.rating}
                badge="معتمد من الهيئة السعودية للتخصصات الصحية"
              />
            ) : (
              <p className="text-sm text-danger text-center">تعذر تحميل معلومات الطبيب</p>
            )}
            <div className="mt-6 space-y-3 text-sm">
              <Row label="رسوم الاستشارة" value="150 ر.س" />
              <Row label="ضريبة القيمة المضافة (15%)" value="22.5 ر.س" />
              <div className="border-t border-border pt-3 flex justify-between items-center">
                <span className="font-bold">الإجمالي</span>
                <span className="font-bold text-2xl text-primary">172.5 ر.س</span>
              </div>
            </div>
            <p className="text-[11px] text-text-muted mt-4 leading-relaxed">
              ضمان استرداد كامل إذا لم يتوفر الطبيب
            </p>
          </aside>

          <div className="lg:col-span-3 bg-white rounded-2xl p-6 shadow-card">
            <h2 className="text-lg font-bold">بيانات الدفع</h2>
            <p className="text-sm text-warning bg-warning/10 px-3 py-2 rounded-lg mt-3 inline-block">
              🧪 بيئة اختبارية — لن يتم خصم أي مبلغ حقيقي
            </p>

            <div className="mt-6 space-y-4">
              <FieldRow label="رقم البطاقة">
                <div className="relative">
                  <CreditCard className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted" size={18} />
                  <input
                    readOnly
                    value="•••• •••• •••• 4242"
                    className="w-full h-12 pr-10 pl-16 rounded-lg border border-border bg-muted tracking-widest font-mono"
                  />
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-info bg-info/10 px-2 py-1 rounded">
                    VISA
                  </span>
                </div>
              </FieldRow>
              <FieldRow label="اسم حامل البطاقة">
                <input readOnly value="مستخدم تجريبي" className="w-full h-12 px-3 rounded-lg border border-border bg-muted" />
              </FieldRow>
              <div className="grid grid-cols-2 gap-3">
                <FieldRow label="تاريخ الانتهاء">
                  <input readOnly value="12/28" className="w-full h-12 px-3 rounded-lg border border-border bg-muted font-mono" />
                </FieldRow>
                <FieldRow label="CVV">
                  <input readOnly value="•••" className="w-full h-12 px-3 rounded-lg border border-border bg-muted font-mono" />
                </FieldRow>
              </div>
            </div>

            <div className="mt-6 space-y-3">
              {processing ? (
                <div className="h-12 bg-primary/10 rounded-lg overflow-hidden relative flex items-center justify-center">
                  <div className="absolute inset-0 bg-primary/20 animate-pulse" />
                  <span className="relative flex items-center gap-2 text-primary font-bold">
                    <Loader2 size={18} className="animate-spin" /> جارٍ معالجة الدفع...
                  </span>
                </div>
              ) : (
                <>
                  <button
                    onClick={() => pay("succeeded")}
                    className="w-full h-12 bg-primary hover:bg-primary-light text-white font-bold rounded-lg flex items-center justify-center gap-2"
                  >
                    <Lock size={16} /> ✓ تأكيد الدفع التجريبي
                  </button>
                  <button
                    onClick={() => pay("failed")}
                    className="w-full h-12 border border-danger text-danger hover:bg-danger/5 font-bold rounded-lg"
                  >
                    ✗ محاكاة رفض الدفع
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </PatientLayout>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between text-text-secondary">
      <span>{label}</span>
      <span className="font-semibold text-text-primary">{value}</span>
    </div>
  );
}

function FieldRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-sm font-medium text-text-secondary mb-1.5">{label}</label>
      {children}
    </div>
  );
}
