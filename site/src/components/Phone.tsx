/** A real screen from the Joyrack player app, in a simple device frame. Depth from a surface step, not a glow. */
export function Phone({ src, alt, className = '' }: { src: string; alt: string; className?: string }) {
  return (
    <div className={`overflow-hidden rounded-[22px] border border-line bg-deck p-1.5 ${className}`}>
      <img src={src} alt={alt} loading="lazy" width={390} height={844} className="block h-auto w-full rounded-[16px]" />
    </div>
  );
}
