import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Loader2, Stethoscope, CheckCircle2 } from "lucide-react";
import { PatientLayout } from "@/components/patient/PatientLayout";
import { SpecialtyCard } from "@/components/shared/SpecialtyCard";
import { useAppStore } from "@/store/useAppStore";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/patient/request")({
  component: RequestPage,
});

const SPECIALTIES = [
  { icon: "🫀", label: "طب القلب", value: "Cardiology" },
  { icon: "🧒", label: "طب الأطفال", value: "Pediatrics" },
  { icon: "🧠", label: "طب الأعصاب", value: "Neurology" },
  { icon: "🦴", label: "العظام والمفاصل", value: "Orthopedics" },
  { icon: "🩺", label: "طب عام", value: "General Medicine" },
  { icon: "🌡️", label: "الأمراض الباطنية", value: "Internal Medicine" },
];

const ARABIC_NAMES: Record<string, string> = {
  Cardiology: "طب القلب",
  Pediatrics: "طب الأطفال",
  Neurology: "طب الأعصاب",
  Orthopedics: "العظام والمفاصل",
  "General Medicine": "طب عام",
  "Internal Medicine": "الأمراض الباطنية",
};

function RequestPage() {
  const [selected, setSelected] = useState<string>("");
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(false);
  const startMatching = useAppStore((s) => s.startMatching);
  const navigate = useNavigate();

  const submit = async () => {
    if (!selected) return;
    setLoading(true);
    try {
      await startMatching(selected);
      toast.info("جارٍ البحث عن طبيب متخصص...");
      navigate({ to: "/patient/waiting" });
    } catch {
      toast.error("حدث خطأ، حاول مجدداً");
      setLoading(false);
    }
  };

  return (
    <PatientLayout>
      <div className="max-w-[1200px] mx-auto p-6">
        <div className="grid lg:grid-cols-5 gap-6">
          <aside className="lg:col-span-2 bg-primary text-white rounded-2xl p-8 shadow-card-lg">
            <Stethoscope size={64} strokeWidth={1.5} />
            <h2 className="text-3xl font-bold mt-6">استشارة طبية فورية</h2>
            <p className="text-white/80 mt-3 leading-relaxed">
              تواصل مع أطباء متخصصين خلال دقائق من أي مكان في المملكة
            </p>
            <ul className="mt-8 space-y-4">
              {["أطباء معتمدون ومرخصون", "متاحون على مدار الساعة", "سري وآمن تماماً"].map((t) => (
                <li key={t} className="flex items-center gap-3">
                  <CheckCircle2 size={20} className="text-gold shrink-0" />
                  <span className="text-sm">{t}</span>
                </li>
              ))}
            </ul>
          </aside>

          <div className="lg:col-span-3 bg-white rounded-2xl p-8 shadow-card">
            <h1 className="text-xl font-bold text-text-primary mb-6">ما التخصص الذي تحتاجه؟</h1>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {SPECIALTIES.map((s) => (
                <SpecialtyCard key={s.value} {...s} selected={selected === s.value} onSelect={setSelected} />
              ))}
            </div>

            <div className="mt-6">
              <label className="block text-sm font-medium text-text-secondary mb-2">
                أي ملاحظات تود إضافتها للطبيب؟
              </label>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={3}
                placeholder="اختياري..."
                className="w-full rounded-lg border border-border focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 p-3 resize-none"
              />
            </div>

            <button
              onClick={submit}
              disabled={!selected || loading}
              className="w-full h-14 mt-6 bg-primary hover:bg-primary-light disabled:bg-border disabled:text-text-muted text-white font-bold rounded-xl transition-colors flex items-center justify-center gap-2 text-base"
            >
              {loading ? (
                <>
                  <Loader2 size={20} className="animate-spin" />
                  جارٍ البحث عن طبيب...
                </>
              ) : (
                "طلب استشارة فورية الآن"
              )}
            </button>
          </div>
        </div>
      </div>
    </PatientLayout>
  );
}
