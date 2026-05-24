import { FileText } from "lucide-react";
import type { UploadedFile } from "@/store/useAppStore";

export function FileMessage({ file, variant = "dark" }: { file: UploadedFile; variant?: "dark" | "light" }) {
  const isDark = variant === "dark";
  return (
    <a
      href={file.file_url}
      target="_blank"
      rel="noopener"
      className={`flex items-center gap-3 p-2.5 rounded-lg transition-colors ${
        isDark
          ? "bg-doctor-bg border border-doctor-border hover:border-primary"
          : "bg-muted hover:bg-primary-pale"
      }`}
    >
      <div className={`w-9 h-9 rounded-md flex items-center justify-center shrink-0 ${isDark ? "bg-primary/20 text-primary-light" : "bg-primary/10 text-primary"}`}>
        <FileText size={18} />
      </div>
      <div className="flex-1 min-w-0">
        <div className={`text-sm truncate ${isDark ? "text-white" : "text-text-primary"}`}>{file.file_name}</div>
        {file.file_size && <div className="text-[11px] text-text-muted">{file.file_size}</div>}
      </div>
    </a>
  );
}
