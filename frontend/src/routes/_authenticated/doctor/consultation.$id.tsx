import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Paperclip, Send, LogOut, Loader2 } from "lucide-react";
import { DoctorLayout } from "@/components/doctor/DoctorLayout";
import { ChatBubble } from "@/components/shared/ChatBubble";
import { FileMessage } from "@/components/shared/FileMessage";
import { useAppStore } from "@/store/useAppStore";
import { useSessionTimer } from "@/hooks/useSessionTimer";
import { translateSpecialty } from "@/lib/utils";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/doctor/consultation/$id")({
  component: DoctorConsultationPage,
});

function DoctorConsultationPage() {
  const { id } = Route.useParams();
  const roomId = Number(id);
  const navigate = useNavigate();
  const user = useAppStore((s) => s.user);
  const activeRoom = useAppStore((s) => s.activeRoom);
  const messages = useAppStore((s) => s.chatMessages);
  const files = useAppStore((s) => s.uploadedFiles);
  const sendMessage = useAppStore((s) => s.sendChatMessage);
  const uploadFile = useAppStore((s) => s.uploadFile);
  const addMessage = useAppStore((s) => s.addMessage);
  const setActiveRoom = useAppStore((s) => s.setActiveRoom);
  const resetSession = useAppStore((s) => s.resetSession);

  const patientName = activeRoom?.patient_name || "أحمد منصور";
  const patientInitials = patientName.split(" ").map((p) => p[0]).slice(0, 2).join("") || "أ";
  const patientSpecialty = activeRoom?.specialty ? translateSpecialty(activeRoom.specialty) : "طب القلب";

  const [input, setInput] = useState("");
  const [uploading, setUploading] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [startedAt] = useState(Date.now());
  const timer = useSessionTimer(startedAt);
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const seedRef = useRef(false);

  useEffect(() => {
    if (seedRef.current) return;
    seedRef.current = true;
    const t = setTimeout(() => {
      addMessage({
        room_id: roomId,
        sender_id: 1,
        sender_role: "PATIENT",
        content: "السلام عليكم دكتور، أعاني من خفقان في القلب منذ يومين.",
        type: "TEXT",
      });
    }, 2500);
    return () => clearTimeout(t);
  }, [addMessage, roomId]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages.length]);

  const send = () => {
    if (!input.trim()) return;
    sendMessage(input.trim(), roomId);
    setInput("");
  };

  const onUpload = async (f: File) => {
    setUploading(true);
    try {
      await uploadFile(f, roomId);
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const endNow = () => {
    setActiveRoom(null);
    resetSession();
    toast.info("انتهت الاستشارة. شكراً");
    navigate({ to: "/doctor/dashboard" });
  };

  return (
    <DoctorLayout>
      <div className="h-screen flex" dir="rtl">
        <aside className="w-[320px] bg-doctor-bg border-l border-doctor-border flex flex-col shrink-0">
          <div className="p-5 border-b border-doctor-border">
            <span className="inline-flex items-center gap-2 text-xs font-semibold text-success bg-success/10 px-3 py-1 rounded-full">
              <span className="w-2 h-2 rounded-full bg-success pulse-dot" /> جلسة نشطة
            </span>
          </div>
          <div className="p-5 border-b border-doctor-border">
            <div className="flex items-center gap-3">
              <div className="w-14 h-14 rounded-full bg-gold text-doctor-bg flex items-center justify-center font-bold text-lg">
                {patientInitials}
              </div>
              <div>
                <div className="font-bold text-white">{patientName}</div>
                <div className="text-xs text-text-muted">{patientSpecialty}</div>
                <div className="text-[11px] text-text-muted mt-0.5">المعلومات الطبية</div>
              </div>
            </div>
          </div>
          <div className="p-5 border-b border-doctor-border grid grid-cols-3 gap-2 text-center text-white">
            <Stat label="المدة" value={timer.slice(3)} />
            <Stat label="الرسائل" value={String(messages.length)} />
            <Stat label="الملفات" value={String(files.length)} />
          </div>
          <div className="p-5 flex-1 overflow-auto">
            <h3 className="text-sm font-bold mb-3 text-white">ملفات المريض</h3>
            {files.length === 0 ? (
              <p className="text-xs text-text-muted">لا توجد ملفات بعد</p>
            ) : (
              <div className="space-y-2">
                {files.map((f, i) => (
                  <FileMessage key={i} file={f} />
                ))}
              </div>
            )}
          </div>
          <div className="p-4 border-t border-doctor-border">
            <button
              onClick={() => setConfirmEnd(true)}
              className="w-full h-11 bg-danger hover:bg-danger/90 text-white rounded-lg font-bold text-sm flex items-center justify-center gap-2"
            >
              <LogOut size={16} /> إنهاء الاستشارة
            </button>
          </div>
        </aside>

        <section className="flex-1 flex flex-col bg-background min-w-0">
          <div className="h-16 px-6 bg-white border-b border-border flex items-center justify-between">
            <div>
              <div className="font-bold text-text-primary">الاستشارة الطبية</div>
              <div className="text-xs text-text-muted">جلسة #{roomId}</div>
            </div>
            <div className="text-sm text-text-secondary tabular-nums">{timer}</div>
          </div>

          <div ref={scrollRef} className="flex-1 overflow-y-auto p-6">
            {messages.map((m) => (
              <ChatBubble key={m.id} message={m} isOwn={m.sender_id === user?.id} />
            ))}
          </div>

          <div className="bg-white border-t border-border p-4">
            <div className="flex items-center gap-2">
              <input
                ref={fileRef}
                type="file"
                hidden
                onChange={(e) => e.target.files?.[0] && onUpload(e.target.files[0])}
              />
              <button
                onClick={() => fileRef.current?.click()}
                disabled={uploading}
                className="w-11 h-11 rounded-lg border border-border hover:border-primary hover:text-primary flex items-center justify-center text-text-secondary"
              >
                {uploading ? <Loader2 size={18} className="animate-spin" /> : <Paperclip size={18} />}
              </button>
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && send()}
                placeholder="اكتب ردك للمريض..."
                className="flex-1 h-11 px-4 rounded-lg border border-border focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
              <button
                onClick={send}
                disabled={!input.trim()}
                className="h-11 px-5 bg-primary hover:bg-primary-light disabled:bg-border text-white rounded-lg font-bold flex items-center gap-2"
              >
                <Send size={16} /> إرسال
              </button>
            </div>
          </div>
        </section>
      </div>

      <AlertDialog open={confirmEnd} onOpenChange={setConfirmEnd}>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle>هل أنت متأكد من إنهاء الجلسة؟</AlertDialogTitle>
            <AlertDialogDescription>
              سيتم إغلاق المحادثة وتوجيهك للوحة التحكم.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>إلغاء</AlertDialogCancel>
            <AlertDialogAction onClick={endNow} className="bg-danger hover:bg-danger/90">
              تأكيد الإنهاء
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </DoctorLayout>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-base font-bold tabular-nums">{value}</div>
      <div className="text-[10px] text-text-muted mt-0.5">{label}</div>
    </div>
  );
}
