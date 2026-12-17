import { BRAND_LOGO_URL, BRAND_MARK, BRAND_NAME } from '../lib/brand.ts';

/** The company logo (or the "AP" mark while no logo is set). */
export function BrandMark({ size = 36 }: { size?: number }) {
  if (BRAND_LOGO_URL) {
    return (
      <img
        src={BRAND_LOGO_URL}
        alt={BRAND_NAME}
        width={size}
        height={size}
        className="rounded-xl object-contain bg-white"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className="grid place-items-center rounded-xl font-display font-bold text-on-brand shadow-brand"
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * 0.38),
        background: 'linear-gradient(135deg, var(--t-brand), var(--t-violet))',
      }}
    >
      {BRAND_MARK}
    </span>
  );
}
