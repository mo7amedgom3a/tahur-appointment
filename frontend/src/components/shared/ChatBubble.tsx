import { FileText, Download } from "lucide-react";
import type { Message } from "@/store/useAppStore";

export function ChatBubble({ message, isOwn }: { message: Message; isOwn: boolean }) {
  const time = new Date(message.created_at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  return (
    <div className={`flex flex-col ${isOwn ? "items-end" : "items-start"} mb-3`}>
      {!isOwn && message.sender_role === "DOCTOR" && (
        <span className="text-xs text-text-muted mb-1 px-2">د. الطبيب</span>
      )}
      <div
        className={`max-w-[75%] px-4 py-2.5 rounded-2xl ${
          isOwn
            ? "bg-primary text-white rounded-bl-sm"
            : "bg-white border border-border text-text-primary rounded-br-sm"
        }`}
      >
        {message.type === "FILE" ? (
          <a
            href={message.file_url}
            className={`flex items-center gap-2 ${isOwn ? "text-white" : "text-primary"}`}
            target="_blank"
            rel="noopener"
          >
            <FileText size={18} />
            <span className="text-sm font-medium">{message.file_name}</span>
            <Download size={14} />
          </a>
        ) : (
          <div className="text-sm whitespace-pre-wrap break-words">{message.content}</div>
        )}
      </div>
      <span className="text-[10px] text-text-muted mt-1 px-2">{time}</span>
    </div>
  );
}
