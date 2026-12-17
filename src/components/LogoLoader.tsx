import { BrandMark } from './BrandMark.tsx';

/** Company logo with an orange ring running round it: shown while data loads. */
export function LogoLoader({ size = 72, label = 'Loading…' }: { size?: number; label?: string }) {
  return (
    <div role="status" aria-live="polite" className="flex flex-col items-center gap-3">
      <div className="logo-loader" style={{ width: size, height: size }}>
        <div className="track" />
        <div className="ring" />
        <BrandMark size={Math.round(size * 0.58)} />
      </div>
      {label && <span className="text-xs font-medium tracking-wide text-slate-500">{label}</span>}
    </div>
  );
}

/** Covers its (relative) parent with a soft veil and the logo loader. */
export function LoaderOverlay({ show, label }: { show: boolean; label?: string }) {
  if (!show) return null;
  return (
    <div className="absolute inset-0 z-20 rounded-[inherit] bg-slate-50/70 backdrop-blur-[2px]">
      <div className="sticky top-[30vh] flex justify-center py-10">
        <LogoLoader label={label} />
      </div>
    </div>
  );
}
