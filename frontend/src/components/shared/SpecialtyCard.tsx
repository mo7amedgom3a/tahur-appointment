import { Check } from "lucide-react";

interface Props {
  icon: string;
  label: string;
  value: string;
  selected: boolean;
  onSelect: (v: string) => void;
}

export function SpecialtyCard({ icon, label, value, selected, onSelect }: Props) {
  return (
    <button
      type="button"
      onClick={() => onSelect(value)}
      className={`relative p-5 rounded-xl border-2 text-right transition-all hover:scale-[1.02] ${
        selected
          ? "bg-primary text-white border-primary shadow-card-lg"
          : "bg-white text-text-primary border-border hover:border-primary"
      }`}
    >
      {selected && (
        <span className="absolute top-2 left-2 w-6 h-6 rounded-full bg-white text-primary flex items-center justify-center">
          <Check size={14} strokeWidth={3} />
        </span>
      )}
      <div className="text-3xl mb-2">{icon}</div>
      <div className="font-bold text-sm">{label}</div>
    </button>
  );
}
