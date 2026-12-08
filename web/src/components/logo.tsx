import { SITE } from "@/config/site";

/** The Backers mark: three rising bars (coral) for a goal met in parts, with a flag (blue) on the last. Drawn on a 64 grid. */
export const CORAL = "#FF7A66";
export const BLUE = "#7DA2FF";
export const CUT = "#0A0D10";
export const MARK: [string, string][] = [
  ["M6 40h14v18H6z", CORAL],
  ["M25 29h14v29H25z", CORAL],
  ["M44 18h14v40H44z", CORAL],
  ["M47.5 3h3v15h-3z", BLUE],
  ["M50.5 3l11 4.5-11 4.5z", BLUE],
];

export function LogoMark({ size = 32, glow = false }: { size?: number; glow?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true" style={glow ? { filter: "drop-shadow(0 0 10px rgba(255,122,102,0.4))" } : undefined}>
      {MARK.map(([d, fill], i) => (
        <path key={i} d={d} fill={fill} />
      ))}
    </svg>
  );
}

/** The brand name as a logo, in coral. */
export function Wordmark({ className = "" }: { className?: string }) {
  return <span className={`font-semibold tracking-tight text-gold ${className}`}>{SITE.brand.name}</span>;
}
