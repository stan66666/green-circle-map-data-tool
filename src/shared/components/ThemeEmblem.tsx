/** Original UI emblems; decoration only, never an object identity. */
export function ThemeEmblem({ theme }: { theme: 'minimal' | 'technology' | 'anime' }) {
  return <svg viewBox="0 0 40 40" width="36" height="36" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
    {theme === 'minimal' ? <><path d="M9 8h22v24H9zM14 14h12M14 20h12M14 26h7" /><path d="M6 11v24h22" opacity=".4" /></>
      : theme === 'technology' ? <><path d="M6 6h11v11H6zM23 6h11v11H23zM6 23h11v11H6zM23 23h11v11H23zM17 11h6M11 17v6M29 17v6M17 29h6" /><path d="M17 17h6v6h-6z" fill="currentColor" stroke="none" /></>
      : <><circle cx="20" cy="20" r="15" /><path d="M20 2v7M20 31v7M2 20h7M31 20h7M20 11l4 9-4 9-4-9z" /><path d="M8 31c5-5 18-5 24-17" opacity=".5" /></>}
  </svg>;
}
