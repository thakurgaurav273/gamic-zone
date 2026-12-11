/** A real screen from the Joyrack player app, in a simple device frame. */
export function Phone({ src, alt, className = '' }: { src: string; alt: string; className?: string }) {
  return (
    <div className={`overflow-hidden rounded-[22px] border border-line bg-night p-1.5 shadow-[0_24px_60px_-28px_rgba(0,0,0,0.9)] ${className}`}>
      <img src={src} alt={alt} loading="lazy" width={390} height={844} className="block h-auto w-full rounded-[16px]" />
    </div>
  );
}
