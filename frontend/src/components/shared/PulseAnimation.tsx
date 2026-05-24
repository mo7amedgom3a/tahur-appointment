import { Stethoscope } from "lucide-react";

export function PulseAnimation() {
  return (
    <div className="relative w-56 h-56 flex items-center justify-center">
      {[0, 0.5, 1, 1.5].map((d, i) => (
        <span
          key={i}
          className="absolute inset-0 rounded-full bg-primary/30 pulse-ring"
          style={{ animationDelay: `${d}s` }}
        />
      ))}
      <div className="relative w-24 h-24 rounded-full bg-primary text-white flex items-center justify-center shadow-card-lg">
        <Stethoscope size={40} />
      </div>
    </div>
  );
}
