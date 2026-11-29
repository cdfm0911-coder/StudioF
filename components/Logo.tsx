export function Logo({ size = "md" }: { size?: "sm" | "md" | "lg" }) {
  const cls =
    size === "lg" ? "h-28 w-auto max-w-[260px]" : size === "sm" ? "h-10 w-auto" : "h-14 w-auto";
  // El logo es un JPG con el fondo blanco incrustado (sin transparencia):
  // sobre el fondo negro se invierte para que el emblema plateado se integre
  // sin dejar un rectángulo blanco. La solución definitiva sería un PNG con
  // fondo transparente; el archivo public/logo.jpg no se ha modificado.
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/logo.jpg"
      alt="Studio Functional Fitness"
      className={`${cls} object-contain [filter:invert(1)_brightness(1.6)]`}
    />
  );
}
