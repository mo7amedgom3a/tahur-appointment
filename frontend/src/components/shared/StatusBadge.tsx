type Status = "MATCHING" | "PAYMENT_PENDING" | "CONFIRMED" | "ACTIVE" | "EXPIRED" | "COMPLETED";

const MAP: Record<Status, { label: string; cls: string; dot?: boolean }> = {
  MATCHING: { label: "جارٍ المطابقة", cls: "bg-info/10 text-info" },
  PAYMENT_PENDING: { label: "بانتظار الدفع", cls: "bg-warning/10 text-warning" },
  CONFIRMED: { label: "مؤكد", cls: "bg-success/10 text-success" },
  ACTIVE: { label: "نشط", cls: "bg-success/10 text-success", dot: true },
  EXPIRED: { label: "منتهي", cls: "bg-muted text-text-muted" },
  COMPLETED: { label: "مكتمل", cls: "bg-primary-pale text-primary" },
};

export function StatusBadge({ status }: { status: Status }) {
  const s = MAP[status];
  return (
    <span className={`inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold ${s.cls}`}>
      {s.dot && <span className="w-2 h-2 rounded-full bg-success pulse-dot" />}
      {s.label}
    </span>
  );
}
