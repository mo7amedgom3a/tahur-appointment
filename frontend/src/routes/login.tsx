import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { Mail, Lock, Eye, EyeOff, Loader2 } from "lucide-react";
import { useAppStore } from "@/store/useAppStore";
import { toast } from "sonner";

export const Route = createFileRoute("/login")({
  component: LoginPage,
});

function LoginPage() {
  const navigate = useNavigate();
  const login = useAppStore((s) => s.login);
  const user = useAppStore((s) => s.user);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (user) {
      navigate({ to: user.role === "DOCTOR" ? "/doctor/dashboard" : "/patient/request" });
    }
  }, [user, navigate]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const u = await login({ email, password });
      toast.success("مرحباً بك في طهور");
      navigate({ to: u.role === "DOCTOR" ? "/doctor/dashboard" : "/patient/request" });
    } catch {
      setError("بيانات غير صحيحة، حاول مجدداً");
      toast.error("البريد أو كلمة المرور غير صحيحة");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="min-h-screen flex items-center justify-center p-4"
      style={{ background: "linear-gradient(135deg, #0A7A6E 0%, #0F1F2E 100%)" }}
      dir="rtl"
    >
      <div className="w-full max-w-[420px]">
        <div className="text-center mb-6">
          <div className="text-white font-display font-black text-5xl">طهور</div>
          <div className="text-white/70 text-sm mt-2">استشارات طبية فورية</div>
        </div>

        <div className="bg-white rounded-2xl p-8 shadow-card-lg">
          <h1 className="text-2xl font-bold text-text-primary">تسجيل الدخول</h1>
          <p className="text-sm text-text-secondary mt-1 mb-6">أدخل بياناتك للمتابعة</p>

          <form onSubmit={submit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-text-secondary mb-1.5">البريد الإلكتروني</label>
              <div className="relative">
                <Mail className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted" size={18} />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full h-12 pr-10 pl-3 rounded-lg border border-border focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 transition-all"
                  placeholder="example@tahur.com"
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-text-secondary mb-1.5">كلمة المرور</label>
              <div className="relative">
                <Lock className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted" size={18} />
                <input
                  type={showPw ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full h-12 pr-10 pl-10 rounded-lg border border-border focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 transition-all"
                  placeholder="••••••"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPw(!showPw)}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-primary"
                >
                  {showPw ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            {error && (
              <div className="bg-danger/10 text-danger text-sm rounded-lg px-3 py-2 border border-danger/20">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full h-12 bg-primary hover:bg-primary-light text-white font-bold rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {loading ? (
                <>
                  <Loader2 size={18} className="animate-spin" />
                  جارٍ التحقق...
                </>
              ) : (
                "دخول"
              )}
            </button>
          </form>

          <div className="mt-6 p-4 bg-primary-pale rounded-lg border border-primary/10 text-xs space-y-1 text-text-secondary">
            <div className="font-bold text-primary mb-1">حسابات تجريبية:</div>
            <div>مريض: patient@tahur.com / 123456</div>
            <div>طبيب: doctor@tahur.com / 123456</div>
            <div>طبيب اخر doctor3@tahur.com / 123456</div>
          </div>
        </div>
      </div>
    </div>
  );
}
