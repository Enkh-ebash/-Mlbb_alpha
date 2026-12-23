/** Hero character art that sits behind the page content (dark enough for text to stay readable). */
export function ArtBackground({ src = "/art/home.jpg", className = "" }: { src?: string; className?: string }) {
  return (
    <div aria-hidden="true" className={`pointer-events-none absolute inset-0 -z-0 overflow-hidden ${className}`}>
      <div
        className="absolute inset-0 bg-cover bg-[position:70%_20%] bg-no-repeat opacity-70"
        style={{ backgroundImage: `url(${src})` }}
      />
      <div className="absolute inset-0 bg-gradient-to-r from-bg via-bg/60 to-transparent" />
      <div className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-bg" />
    </div>
  );
}
