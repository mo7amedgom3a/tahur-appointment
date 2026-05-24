import { Link, useNavigate } from "@tanstack/react-router";
import { LogOut } from "lucide-react";
import { useAppStore } from "@/store/useAppStore";
import type { ReactNode } from "react";

export function PatientLayout({ children, hideHeader }: { children: ReactNode; hideHeader?: boolean }) {
  const user = useAppStore((s) => s.user);
  const logout = useAppStore((s) => s.logout);
  const navigate = useNavigate();
  const handleLogout = () => {
    logout();
    navigate({ to: "/login" });
  };

  return (
    <div className="min-h-screen bg-background" dir="rtl">
      {!hideHeader && (
        <header className="bg-white border-b border-border">
          <div className="max-w-[1200px] mx-auto px-6 h-16 flex items-center justify-between">
            <Link to="/patient/request" className="text-primary font-display font-bold text-2xl">
              طهور
            </Link>
            <div className="flex items-center gap-4">
              <div className="text-sm text-text-secondary">مرحباً، {user?.name}</div>
              <button
                onClick={handleLogout}
                className="flex items-center gap-1.5 text-sm text-text-secondary hover:text-danger transition-colors"
              >
                <LogOut size={16} />
                خروج
              </button>
            </div>
          </div>
        </header>
      )}
      {children}
    </div>
  );
}
