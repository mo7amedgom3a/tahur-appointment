import { Link, useNavigate, useLocation } from "@tanstack/react-router";
import { LayoutDashboard, MessageSquare, LogOut } from "lucide-react";
import { useAppStore } from "@/store/useAppStore";
import type { ReactNode } from "react";

export function DoctorLayout({ children }: { children: ReactNode }) {
  const user = useAppStore((s) => s.user);
  const activeRoom = useAppStore((s) => s.activeRoom);
  const logout = useAppStore((s) => s.logout);
  const navigate = useNavigate();
  const location = useLocation();

  const handleLogout = () => {
    logout();
    navigate({ to: "/login" });
  };

  const initials = user?.name.split(" ").map((p) => p[0]).slice(0, 2).join("") ?? "د";

  return (
    <div className="min-h-screen bg-doctor-bg text-white flex" dir="rtl">
      <aside className="w-[260px] bg-doctor-bg border-l border-doctor-border flex flex-col shrink-0">
        <div className="p-6 border-b border-doctor-border">
          <div className="text-primary-light font-display font-bold text-2xl">طهور</div>
          <div className="text-[11px] text-text-muted mt-1">بوابة الأطباء</div>
        </div>
        <nav className="flex-1 p-4 space-y-1">
          <Link
            to="/doctor/dashboard"
            className={`flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${
              location.pathname === "/doctor/dashboard"
                ? "bg-primary text-white"
                : "text-text-muted hover:bg-doctor-surface hover:text-white"
            }`}
          >
            <LayoutDashboard size={20} />
            <span className="text-sm font-medium">لوحة التحكم</span>
          </Link>
          {activeRoom && (
            <Link
              to="/doctor/consultation/$id"
              params={{ id: String(activeRoom.id) }}
              className={`flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${
                location.pathname.startsWith("/doctor/consultation")
                  ? "bg-primary text-white"
                  : "text-text-muted hover:bg-doctor-surface hover:text-white"
              }`}
            >
              <MessageSquare size={20} />
              <span className="text-sm font-medium">الاستشارة الحالية</span>
              <span className="mr-auto w-2 h-2 rounded-full bg-success pulse-dot" />
            </Link>
          )}
        </nav>
        <div className="p-4 border-t border-doctor-border">
          <div className="flex items-center gap-3 mb-3 p-2">
            <div className="w-10 h-10 rounded-full bg-gold text-doctor-bg flex items-center justify-center font-bold">
              {initials}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-bold truncate">{user?.name}</div>
              <div className="text-[11px] text-text-muted truncate">{user?.specialty}</div>
            </div>
          </div>
          <button
            onClick={handleLogout}
            className="flex items-center gap-2 w-full px-3 py-2 text-sm text-danger hover:bg-danger/10 rounded-lg transition-colors"
          >
            <LogOut size={16} />
            تسجيل الخروج
          </button>
        </div>
      </aside>
      <main className="flex-1 min-w-0 overflow-auto">{children}</main>
    </div>
  );
}
