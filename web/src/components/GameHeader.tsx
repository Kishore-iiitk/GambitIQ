function clean(value: string | undefined): string | null {
  if (!value || value === "?" || value.startsWith("????")) return null;
  return value;
}

export function playerLabel(headers: Record<string, string>, side: "White" | "Black"): string {
  const name = clean(headers[side]) ?? side;
  const elo = clean(headers[`${side}Elo`]);
  return elo ? `${name} (${elo})` : name;
}

export default function GameHeader({ headers }: { headers: Record<string, string> }) {
  const details = [clean(headers.Event), clean(headers.Date)?.replaceAll(".??", ""), clean(headers.Opening)]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="flex flex-col gap-1">
      <h2 className="text-lg font-semibold text-zinc-100">
        {playerLabel(headers, "White")} <span className="text-zinc-500">vs</span> {playerLabel(headers, "Black")}
        {clean(headers.Result) && clean(headers.Result) !== "*" && (
          <span className="ml-2 rounded bg-zinc-800 px-2 py-0.5 font-mono text-sm text-zinc-300">{headers.Result}</span>
        )}
      </h2>
      {details && <p className="text-sm text-zinc-500">{details}</p>}
    </div>
  );
}
