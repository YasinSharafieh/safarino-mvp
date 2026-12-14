import Image from "next/image";

/**
 * The Safarino mark — the blue road that folds into an S, the pin on it and the
 * orange paper plane leaving it.
 *
 * The artwork is the designer's own PNG (transparent), never a redrawn SVG: the
 * curves of the road are the brand. It ships at three sizes so a 32 px header
 * never downloads the 512 px file.
 */
const SIZES = { 32: "/brand/safarino-mark-96.png", 48: "/brand/safarino-mark-96.png", 96: "/brand/safarino-mark-192.png", 192: "/brand/safarino-mark-512.png" } as const;

export default function BrandMark({
  size = 40,
  className = "",
  priority = false,
}: {
  size?: number;
  className?: string;
  priority?: boolean;
}) {
  const src = size <= 48 ? SIZES[32] : size <= 96 ? SIZES[96] : SIZES[192];
  return (
    <Image
      src={src}
      alt=""
      width={size}
      height={size}
      priority={priority}
      aria-hidden
      className={className}
      style={{ width: size, height: size, objectFit: "contain" }}
    />
  );
}
