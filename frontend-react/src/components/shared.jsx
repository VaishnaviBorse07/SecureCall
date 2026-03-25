export function formatTime(ts) {
  if (!ts) return "—";
  try {
    return new Date(ts + "Z").toLocaleString();
  } catch { return ts; }
}

export function Badge({ level }) {
  const emojis = { safe: "✅", warning: "⚠️", danger: "🚨" };
  return <span className={`badge ${level}`}>{emojis[level] || ""} {level}</span>;
}
