interface Oct8MarkProps {
  size?: 'sm' | 'md';
  showPrefix?: boolean;
  className?: string;
}

export function Oct8Mark({ size = 'sm', showPrefix = false, className = '' }: Oct8MarkProps) {
  const textSize = size === 'md' ? 'text-[15px]' : 'text-[12.5px]';
  const starSize = size === 'md' ? 11 : 9;

  return (
    <span className={`inline-flex items-baseline gap-1.5 select-none ${textSize} ${className}`}>
      {showPrefix && (
        <span className="font-bold tracking-tight wb-muted">
          <span className="wb-ink">patch</span>
          <span className="text-[#FF5500]">UP</span>
          <span className="mx-1 font-medium">by</span>
        </span>
      )}
      <span className="inline-flex items-start font-black tracking-tight leading-none">
        <span className="text-[#111111] dark:text-white">OCT</span>
        <span className="oct8-accent text-[#FF5500]">8</span>
        <svg
          width={starSize}
          height={starSize}
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className="ml-0.5 -mt-0.5 shrink-0"
        >
          <line x1="12" y1="2.5" x2="12" y2="21.5" stroke="#FF5500" strokeWidth="3.6" strokeLinecap="round" className="oct8-accent" />
          <line x1="3.8" y1="7.25" x2="20.2" y2="16.75" stroke="#FF5500" strokeWidth="3.6" strokeLinecap="round" className="oct8-accent" />
          <line x1="20.2" y1="7.25" x2="3.8" y2="16.75" stroke="#FF5500" strokeWidth="3.6" strokeLinecap="round" className="oct8-accent" />
        </svg>
      </span>
    </span>
  );
}
