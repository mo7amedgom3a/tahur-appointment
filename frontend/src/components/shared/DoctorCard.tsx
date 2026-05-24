import { Star } from "lucide-react";

interface Props {
  name: string;
  specialty: string;
  rating?: number;
  initials?: string;
  variant?: "light" | "dark";
  badge?: string;
}

export function DoctorCard({ name, specialty, rating = 4.8, initials, variant = "light", badge }: Props) {
  const init = initials ?? name.split(" ").map((p) => p[0]).slice(0, 2).join("");
  const isDark = variant === "dark";
  return (
    <div className={`flex items-start gap-3 p-4 rounded-xl ${isDark ? "bg-doctor-surface border border-doctor-border" : "bg-primary-pale"}`}>
      <div className="w-14 h-14 rounded-full bg-primary text-white flex items-center justify-center font-bold text-lg shrink-0">
        {init}
      </div>
      <div className="flex-1 min-w-0">
        <div className={`font-bold ${isDark ? "text-white" : "text-text-primary"}`}>{name}</div>
        <div className={`text-sm ${isDark ? "text-text-muted" : "text-text-secondary"}`}>{specialty}</div>
        <div className="flex items-center gap-1 mt-1">
          {[1, 2, 3, 4, 5].map((i) => (
            <Star
              key={i}
              size={14}
              className={i <= Math.round(rating) ? "fill-gold text-gold" : "text-border"}
            />
          ))}
          <span className={`text-xs mr-1 ${isDark ? "text-text-muted" : "text-text-secondary"}`}>{rating}</span>
        </div>
        {badge && (
          <div className="mt-2 text-[11px] text-primary bg-white border border-primary/20 rounded-md px-2 py-1 inline-block">
            {badge}
          </div>
        )}
      </div>
    </div>
  );
}
