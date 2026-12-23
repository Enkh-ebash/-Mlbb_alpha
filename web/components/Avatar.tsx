import { resolveImage } from "@/lib/api";

interface AvatarProps {
  name: string;
  src?: string | null;
  /** Tailwind size / shape / text-size classes, e.g. "h-10 w-10 rounded-xl text-lg". */
  className?: string;
}

export function Avatar({ name, src, className = "h-10 w-10 rounded-xl text-lg" }: AvatarProps) {
  const url = resolveImage(src);
  if (url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt={name} className={`${className} shrink-0 object-cover`} />;
  }
  return (
    <span
      aria-label={name}
      className={`${className} flex shrink-0 items-center justify-center bg-gradient-to-br from-primary to-azure font-display font-bold text-white`}
    >
      {name.charAt(0).toUpperCase()}
    </span>
  );
}
