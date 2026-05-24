export function OnlineToggle({ isOnline, onToggle }: { isOnline: boolean; onToggle: () => void }) {
  return (
    <button
      onClick={onToggle}
      className={`relative inline-flex items-center h-12 w-44 rounded-full px-2 transition-colors ${
        isOnline ? "bg-primary" : "bg-doctor-border"
      }`}
    >
      <span
        className={`absolute top-1 h-10 w-10 rounded-full bg-white shadow-card transition-all ${
          isOnline ? "right-1" : "right-[7.5rem]"
        }`}
      />
      <span className={`text-sm font-bold w-full text-center ${isOnline ? "text-white pr-8" : "text-text-muted pl-8"}`}>
        {isOnline ? "متصل" : "غير متصل"}
      </span>
    </button>
  );
}
