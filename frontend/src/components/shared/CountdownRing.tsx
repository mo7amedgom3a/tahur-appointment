import { useEffect, useRef, useState } from "react";

export function CountdownRing({
  seconds,
  onComplete,
  size = 200,
}: {
  seconds: number;
  onComplete?: () => void;
  size?: number;
}) {
  const [remaining, setRemaining] = useState(seconds);
  const startRef = useRef(Date.now());
  const calledRef = useRef(false);

  useEffect(() => {
    const total = seconds * 1000;
    const id = setInterval(() => {
      const elapsed = Date.now() - startRef.current;
      const r = Math.max(0, Math.ceil((total - elapsed) / 1000));
      setRemaining(r);
      if (r <= 0 && !calledRef.current) {
        calledRef.current = true;
        clearInterval(id);
        onComplete?.();
      }
    }, 100);
    return () => clearInterval(id);
  }, [seconds, onComplete]);

  const radius = (size - 16) / 2;
  const circumference = 2 * Math.PI * radius;
  const progress = remaining / seconds;
  const offset = circumference * (1 - progress);
  const color = remaining <= 5 ? "var(--danger)" : "var(--warning)";

  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth={8} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={8}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={{ transition: "stroke-dashoffset 0.1s linear, stroke 0.3s" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <div className="text-5xl font-bold text-white tabular-nums">{remaining}</div>
        <div className="text-xs text-text-muted mt-1">ثانية متبقية</div>
      </div>
    </div>
  );
}
