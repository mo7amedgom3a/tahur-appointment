import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { CheckCircle, Star, Clock } from "lucide-react";
import { DoctorLayout } from "@/components/doctor/DoctorLayout";
import { OnlineToggle } from "@/components/shared/OnlineToggle";
import { useAppStore } from "@/store/useAppStore";

export const Route = createFileRoute("/_authenticated/doctor/dashboard")({
  component: DashboardPage,
});

const RECENT = [
  { name: "أحمد منصور", specialty: "طب القلب", when: "منذ ساعتين" },
  { name: "سارة الخالد", specialty: "طب عام", when: "أمس" },
  { name: "محمد العتيبي", specialty: "الأعصاب", when: "3 أيام" },
];

function DashboardPage() {
  const navigate = useNavigate();
  const isOnline = useAppStore((s) => s.doctorOnline);
  const setOnline = useAppStore((s) => s.setDoctorOnline);
  const pendingInvitation = useAppStore((s) => s.pendingInvitation);
  const connectWebSocket = useAppStore((s) => s.connectWebSocket);

  useEffect(() => {
    // Reconnect socket on dashboard mount if logged in as online doctor
    if (isOnline) {
      connectWebSocket();
    }
  }, [isOnline, connectWebSocket]);

  useEffect(() => {
    // Direct doctor to invitation alert page if real-time invite triggers
    if (pendingInvitation) {
      navigate({ to: "/doctor/invitation" });
    }
  }, [pendingInvitation, navigate]);

  return (
    <DoctorLayout>
      <div className="p-8 max-w-[1100px] mx-auto">
        <h1 className="text-2xl font-bold mb-1">لوحة التحكم</h1>
        <p className="text-text-muted text-sm mb-6">إدارة حالة التوفر والإحصائيات</p>

        <div
          className={`bg-doctor-surface border rounded-2xl p-6 transition-all ${
            isOnline ? "border-primary/40 shadow-[0_0_40px_-10px_rgba(18,168,152,0.5)]" : "border-doctor-border"
          }`}
        >
          <div className="flex items-center justify-between flex-wrap gap-4">
            <div>
              <h2 className="font-bold mb-1">حالة التوفر</h2>
              <p className={`text-sm ${isOnline ? "text-success" : "text-text-muted"}`}>
                {isOnline ? "أنت متصل الآن ومرئي للمرضى" : "أنت غير متصل حالياً"}
              </p>
              {isOnline && (
                <div className="flex items-center gap-2 mt-3 text-xs text-text-muted">
                  <span className="w-2 h-2 rounded-full bg-primary pulse-dot" />
                  بانتظار طلبات المرضى...
                </div>
              )}
            </div>
            <OnlineToggle isOnline={isOnline} onToggle={() => setOnline(!isOnline)} />
          </div>
        </div>

        <div className="grid sm:grid-cols-3 gap-4 mt-6">
          <StatCard icon={<CheckCircle className="text-success" size={22} />} value="24" label="جلسة مكتملة" accent="success" />
          <StarCard icon={<Star className="text-gold" size={22} />} value="4.8" label="تقييم المرضى" accent="gold" />
          <StatCard icon={<Clock className="text-info" size={22} />} value="0" label="في قائمة الانتظار" accent="info" />
        </div>

        <div className="mt-8 bg-doctor-surface border border-doctor-border rounded-2xl p-6">
          <h3 className="font-bold mb-4">آخر الجلسات</h3>
          <div className="divide-y divide-doctor-border">
            {RECENT.map((r, i) => (
              <div key={i} className="flex items-center justify-between py-3">
                <div>
                  <div className="font-bold text-sm">{r.name}</div>
                  <div className="text-xs text-text-muted">{r.specialty} • {r.when}</div>
                </div>
                <span className="text-xs font-semibold text-success bg-success/10 px-3 py-1 rounded-full">
                  مكتمل ✓
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </DoctorLayout>
  );
}

function StatCard({
  icon,
  value,
  label,
  accent,
}: {
  icon: React.ReactNode;
  value: string;
  label: string;
  accent: "success" | "gold" | "info";
}) {
  const border = { success: "border-r-success", gold: "border-r-gold", info: "border-r-info" }[accent];
  return (
    <div className={`bg-doctor-surface border border-doctor-border ${border} border-r-4 rounded-xl p-5`}>
      <div className="flex items-center justify-between mb-2">
        {icon}
      </div>
      <div className="text-3xl font-bold tabular-nums">{value}</div>
      <div className="text-xs text-text-muted mt-1">{label}</div>
    </div>
  );
}

function StarCard({
  icon,
  value,
  label,
  accent,
}: {
  icon: React.ReactNode;
  value: string;
  label: string;
  accent: "success" | "gold" | "info";
}) {
  const border = "border-r-gold";
  return (
    <div className={`bg-doctor-surface border border-doctor-border ${border} border-r-4 rounded-xl p-5`}>
      <div className="flex items-center justify-between mb-2">
        {icon}
      </div>
      <div className="text-3xl font-bold tabular-nums">{value}</div>
      <div className="text-xs text-text-muted mt-1">{label}</div>
    </div>
  );
}
