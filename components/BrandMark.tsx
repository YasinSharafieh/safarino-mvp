import Image from "next/image";

/**
 * The Safarino mark — the blue road that folds into an S, the pin on it and the
 * orange paper plane leaving it.
 *
 * The artwork is the designer's own PNG (transparent), never a redrawn SVG: the
 * curves of the road are the brand. It ships at three sizes so a 32 px header
 * never downloads the 512 px file.
 */
const SIZES = { small: "/brand/mark-96.png", medium: "/brand/mark-192.png", large: "/brand/mark-512.png" } as const;

export default function BrandMark({
  size = 40,
  className = "",
  priority = false,
}: {
  size?: number;
  className?: string;
  priority?: boolean;
}) {
  /* The cropped mark — the wordmark and the tagline are not baked into the
     artwork any more (they read as noise at 26 px), so the icon is only the road. */
  const src = size <= 48 ? SIZES.small : size <= 96 ? SIZES.medium : SIZES.large;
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
