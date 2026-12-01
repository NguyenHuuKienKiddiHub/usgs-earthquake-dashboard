import type { ReactNode } from 'react';

interface Props {
  tone: 'info' | 'warn' | 'error';
  children: ReactNode;
}

const ICON = { info: 'i', warn: '!', error: '!' } as const;

/** Banner over the map: icon, one sentence, optional action. Error uses role="alert", the others role="status". */
export function Banner({ tone, children }: Props) {
  return (
    <div className={`banner banner-${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      <svg className="b-icon" width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
        <circle cx="9" cy="9" r="8" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <text x="9" y="13" textAnchor="middle" fontSize="11" fontWeight="700" fill="currentColor">
          {ICON[tone]}
        </text>
      </svg>
      <span>{children}</span>
    </div>
  );
}
