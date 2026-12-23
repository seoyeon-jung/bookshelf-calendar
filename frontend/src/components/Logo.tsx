import mark from "../assets/logo-mark.svg";

export function Logo({ size = 24 }: { size?: number }) {
  return (
    <span
      role="img"
      aria-label="독서잉"
      style={{ display: "flex", alignItems: "center", gap: 6 }}
    >
      <img src={mark} width={size} height={size} alt="" />
      <span
        style={{
          fontFamily: "var(--font-logo)",
          fontSize: size * 0.88,
          fontWeight: 900,
          letterSpacing: "-0.5px",
          lineHeight: 1,
        }}
      >
        독서<span style={{ color: "var(--color-accent)" }}>잉</span>
      </span>
    </span>
  );
}
