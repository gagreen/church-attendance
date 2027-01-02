import type { AppNavKey } from '@/lib/navigation';

const NAV_PATHS: Record<AppNavKey, string> = {
  attendance: 'M5 4h14v17H5z M9 3h6v3H9z M8 13l3 3 5-6',
  'weekly-report': 'M3 4q5-2 9 1 4-3 9-1v16q-5-2-9 1-4-3-9-1z M12 5v16',
  statistics: 'M4 20V10h4v10z M10 20V4h4v16z M16 20V8h4v12z',
  settings: 'M3 6h18M3 12h18M3 18h18M7 4v4M16 10v4M9 16v4',
};

export function NavIcon({ name }: { name: AppNavKey }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-[21px] w-[21px] fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.8]"
    >
      <path d={NAV_PATHS[name]} />
    </svg>
  );
}

export function ChurchLogo({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 90 60" fill="none" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <circle cx="68" cy="16" r="10" fill="#f9d795" />
      <path fill="#8eb580" d="M0 54Q12 0 27 49Q38 18 50 49Q68 20 90 54Z" />
      <path fill="#ffe0ad" d="M26 51V30L44 14 62 30V51Z" />
      <path stroke="#c26939" strokeWidth="4" d="M22 32L44 13 66 32M44 14V3M39 7H49M41 51V39H47V51" />
      <path fill="#b9cd84" d="M0 55Q40 42 90 55Z" />
    </svg>
  );
}
