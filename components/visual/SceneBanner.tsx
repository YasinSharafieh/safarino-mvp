import type { ReactNode } from "react";
import { SCENES, type SceneName } from "./Scenes";

/**
 * A photographic banner that behaves like a card.
 *
 * Used at the top of a phase (and on the home hero) to give the step a place
 * before it gives it a form: a photo, a short line, and the phase's own
 * controls underneath. The picture is `priority`-free and lazy by default, so it
 * never delays the first paint of a page whose real job is a search form.
 */
export default function SceneBanner({
  scene,
  eyebrow,
  title,
  subtitle,
  children,
  className = "",
  tall = false,
  as: Heading = "h2",
}: {
  scene: SceneName;
  eyebrow?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  children?: ReactNode;
  className?: string;
  tall?: boolean;
  /**
   * The banner is normally a section heading (`h2`). On a page whose banner is
   * the page's own title — `/start`, for instance — there is no other heading
   * above it, so the document had no `h1` at all: bad for screen readers and for
   * search engines. A page says `as="h1"` and keeps exactly one real title.
   */
  as?: "h1" | "h2";
}) {
  const image = SCENES[scene];
  return (
    <section
      className={`scene grain relative flex w-full flex-col justify-end overflow-hidden rounded-[28px] border border-white/10 ${tall ? "min-h-[19rem] sm:min-h-[23rem]" : "min-h-[13rem] sm:min-h-[15rem]"} ${className}`}
    >
      <picture>
        <source media="(max-width: 640px)" srcSet={image.small} />
        <img src={image.src} alt={image.alt} loading="lazy" decoding="async" />
      </picture>
      <div className="relative z-[2] flex flex-col gap-2 p-5 sm:p-7">
        {eyebrow ? <span className="eyebrow w-fit">{eyebrow}</span> : null}
        <Heading className="max-w-2xl text-2xl font-black leading-tight text-white drop-shadow-[0_2px_14px_rgba(6,2,18,0.9)] sm:text-4xl">
          {title}
        </Heading>
        {subtitle ? (
          <p className="max-w-xl text-[11.5px] leading-6 text-white/80 drop-shadow-[0_1px_10px_rgba(6,2,18,0.9)] sm:text-sm sm:leading-7">
            {subtitle}
          </p>
        ) : null}
        {children ? <div className="mt-2 flex flex-wrap items-center gap-2">{children}</div> : null}
      </div>
    </section>
  );
}
