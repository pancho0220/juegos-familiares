import type { Difficulty } from '@shared/types';

interface SegmentedDifficultyProps {
  value: Difficulty;
  onChange: (value: Difficulty) => void;
  easyBonusSec?: number;
}

const OPTIONS: Array<{ value: Difficulty; label: string }> = [
  { value: 'nino', label: 'Niño' },
  { value: 'adulto', label: 'Adulto' },
];

export function SegmentedDifficulty({ value, onChange, easyBonusSec }: SegmentedDifficultyProps) {
  const activeIndex = Math.max(
    0,
    OPTIONS.findIndex((o) => o.value === value),
  );

  return (
    <div className="seg-2a" role="radiogroup" aria-label="Selector de modo">
      <div
        className="seg-2a-pill"
        style={{ transform: `translateX(${activeIndex * 100}%)` }}
        aria-hidden="true"
      />
      {OPTIONS.map((opt) => {
        const isActive = opt.value === value;
        const suffix = opt.value === 'nino' && easyBonusSec && easyBonusSec > 0 ? ` (+${easyBonusSec}s)` : '';
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={isActive}
            className={`seg-2a-btn ${isActive ? 'active' : ''}`}
            onClick={() => onChange(opt.value)}
          >
            {opt.label}
            {suffix}
          </button>
        );
      })}
    </div>
  );
}
