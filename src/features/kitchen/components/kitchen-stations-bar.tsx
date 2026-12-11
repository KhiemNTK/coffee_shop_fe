import { Filter } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '../../../shared/ui/utils'
import type { KitchenStation } from '../kitchen.api'

interface KitchenStationsBarProps {
  stations: Pick<KitchenStation, 'id' | 'name' | 'code'>[]
  selectedStationId: string
  onSelectStation: (id: string) => void
  includeCompleted: boolean
  onToggleIncludeCompleted: (val: boolean) => void
  includeScheduled: boolean
  onToggleIncludeScheduled: (val: boolean) => void
}

export function KitchenStationsBar({
  stations,
  selectedStationId,
  onSelectStation,
  includeCompleted,
  onToggleIncludeCompleted,
  includeScheduled,
  onToggleIncludeScheduled,
}: KitchenStationsBarProps) {
  const { t: translate } = useTranslation()
  return (
    <section
      aria-label={translate('ops.kitchen.station')}
      className="space-y-3 rounded-2xl border border-border bg-card p-4 shadow-xs"
    >
      <div className="space-y-2">
          <span className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Filter className="h-3.5 w-3.5" aria-hidden="true" /> {translate('ops.kitchen.station')}
          </span>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onSelectStation('')}
            aria-pressed={selectedStationId === ''}
            className={cn(
              'min-h-11 rounded-lg border px-3 py-2 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring',
              selectedStationId === ''
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border bg-card text-foreground hover:bg-muted',
            )}
          >
            {translate('ops.kitchen.allStations')}
          </button>
          {stations.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => onSelectStation(s.id)}
              aria-label={`${s.name} (${s.code})`}
              aria-pressed={selectedStationId === s.id}
              className={cn(
                'min-h-11 max-w-full break-words rounded-lg border px-3 py-2 text-left text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring',
                selectedStationId === s.id
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-card text-foreground hover:bg-muted',
              )}
            >
              {s.name} <span className={cn('ml-1 rounded px-1.5 py-0.5 text-xs', selectedStationId === s.id ? 'bg-white/15' : 'bg-muted text-muted-foreground')}>{s.code}</span>
            </button>
          ))}
        </div>
      </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-border pt-2">
          <label className="flex min-h-10 min-w-0 cursor-pointer items-center gap-2 text-sm text-foreground">
            <input
              type="checkbox"
              checked={includeScheduled}
              onChange={(event) => onToggleIncludeScheduled(event.target.checked)}
              className="size-4 shrink-0 accent-primary"
            />
            {translate('ops.kitchen.showScheduled')}
          </label>
          <label className="flex min-h-10 min-w-0 cursor-pointer items-center gap-2 text-sm text-foreground">
            <input
              type="checkbox"
              checked={includeCompleted}
              onChange={(e) => onToggleIncludeCompleted(e.target.checked)}
              className="size-4 shrink-0 accent-primary"
            />
            {translate('ops.kitchen.showFinished')}
          </label>
        </div>
    </section>
  )
}
