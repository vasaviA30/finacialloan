import { cn } from '../lib/utils';

/**
 * TrustLend Brand Emblem & Wordmark
 * Dedicated swappable SVG component combining a security shield, academic
 * graduation cap, and linked trust node mark in navy, teal, emerald, and gold.
 */
export function TrustLendLogo({
  variant = 'dark',
  className,
  showWordmark = true,
  size = 'md',
}: {
  variant?: 'dark' | 'light';
  className?: string;
  showWordmark?: boolean;
  size?: 'sm' | 'md' | 'lg';
}) {
  const iconDim = size === 'sm' ? 'h-8 w-8' : size === 'lg' ? 'h-12 w-12' : 'h-9 w-9';
  const textCls =
    size === 'sm' ? 'text-lg' : size === 'lg' ? 'text-2xl' : 'text-xl';

  return (
    <span className={cn('inline-flex items-center gap-2.5 shrink-0 select-none', className)}>
      <svg
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={cn(iconDim, 'shrink-0')}
        aria-hidden="true"
      >
        <path
          d="M24 3L6 10.5V23.2C6 33.9 13.7 42.4 24 45C34.3 42.4 42 33.9 42 23.2V10.5L24 3Z"
          fill={variant === 'light' ? '#132C52' : '#0B1D39'}
          stroke="#C8962E"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <path
          d="M24 7.5L10.5 13.2V23.1C10.5 31.3 16.2 38 24 40.3C31.8 38 37.5 31.3 37.5 23.1V13.2L24 7.5Z"
          fill="#0F766E"
          fillOpacity="0.28"
        />
        {/* Graduation cap */}
        <path
          d="M24 13L13.5 18L24 23L34.5 18L24 13Z"
          fill="#C8962E"
        />
        <path
          d="M17.5 20.6V25.2C17.5 26.8 20.4 28.4 24 28.4C27.6 28.4 30.5 26.8 30.5 25.2V20.6"
          stroke="#FFFFFF"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M33.5 18.6V25" stroke="#C8962E" strokeWidth="1.8" strokeLinecap="round" />
        {/* Ledger verification check */}
        <path
          d="M18.5 32.5L22.2 36L30 28.8"
          stroke="#14B8A6"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {showWordmark && (
        <span
          className={cn(
            'font-display font-bold tracking-tight whitespace-nowrap',
            textCls,
            variant === 'light' ? 'text-white' : 'text-[#0B1D39]',
          )}
        >
          Trust<span className={variant === 'light' ? 'text-[#14B8A6]' : 'text-[#0F766E]'}>Lend</span>
        </span>
      )}
    </span>
  );
}

/**
 * Academic institution emblem for About page and Footer (never used inside top-bar brand mark).
 */
export function LbrceEmblem({ variant = 'dark' }: { variant?: 'dark' | 'light' }) {
  return (
    <div className="inline-flex items-center gap-3">
      <div
        className={cn(
          'flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border font-display text-xs font-extrabold tracking-wider',
          variant === 'light'
            ? 'border-[#C8962E]/60 bg-[#132C52] text-[#FAF3E3]'
            : 'border-[#0B1D39]/20 bg-[#0B1D39] text-[#FAF3E3]',
        )}
      >
        LBRCE
      </div>
      <div className="leading-snug">
        <p className={cn('text-sm font-semibold', variant === 'light' ? 'text-white' : 'text-[#0B1D39]')}>
          Lakireddy Bali Reddy College of Engineering
        </p>
        <p className={cn('text-xs', variant === 'light' ? 'text-slate-300' : 'text-slate-600')}>
          Department of Computer Science and Engineering
        </p>
      </div>
    </div>
  );
}
