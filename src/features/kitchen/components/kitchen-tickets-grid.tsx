import { useTranslation } from 'react-i18next'
import { CheckCircle2, ClipboardList, Clock, Flame } from 'lucide-react'
import { Button } from '../../../shared/ui/button'
import { errorMessage } from '../../../shared/api/client'
import type { KitchenTicket, KitchenTicketItem } from '../kitchen.api'
import { KitchenTicketCard } from './kitchen-ticket-card'

interface KitchenTicketsGridProps {
  tickets: KitchenTicket[]
  isLoading: boolean
  isError: boolean
  error: unknown
  onRetry: () => void
  onResetFilters?: () => void
  nowMs: number
  dueSoonWindowSeconds?: number
  onAdvanceItemStatus: (item: KitchenTicketItem) => void
  isUpdatingStatus?: boolean
}

export function KitchenTicketsGrid({
  tickets,
  isLoading,
  isError,
  error,
  onRetry,
  onResetFilters,
  nowMs,
  dueSoonWindowSeconds,
  onAdvanceItemStatus,
  isUpdatingStatus = false,
}: KitchenTicketsGridProps) {
  const { t: translate } = useTranslation()
  if (isLoading) {
    return (
      <div
        className="flex min-h-48 items-center justify-center rounded-2xl border border-border bg-card p-6 text-sm text-muted-foreground"
        role="status"
      >
        <p className="motion-safe:animate-pulse">{translate('ops.kitchen.loadingTickets')}</p>
      </div>
    )
  }

  if (isError && tickets.length === 0) {
    return (
      <div className="space-y-3 rounded-2xl border border-destructive/20 bg-card p-6 text-center">
        <p className="font-semibold text-destructive" role="alert">
          {errorMessage(error)}
        </p>
        <Button variant="outline" onClick={onRetry}>{translate('common.retry')}</Button>
      </div>
    )
  }

  if (tickets.length === 0) {
    return (
      <div className="flex min-h-48 flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-border bg-card p-6 text-center">
        <span className="grid size-11 place-items-center rounded-xl bg-primary/10 text-primary dark:text-emerald-300"><ClipboardList size={22} aria-hidden="true" /></span>
        <p role="status" className="text-sm font-medium">{translate('ops.kitchen.emptyTickets')}</p>
        {onResetFilters && <Button variant="outline" size="sm" className="min-h-10" onClick={onResetFilters}>{translate('ops.kitchen.resetFilters')}</Button>}
      </div>
    )
  }

  const lanes = [
    {
      key: 'waiting',
      label: translate('ops.kitchen.waiting'),
      icon: Clock,
      tickets: tickets.filter((ticket) => !ticket.isScheduled && ticket.state === 'PENDING'),
      color: 'bg-muted/60',
    },
    {
      key: 'cooking',
      label: translate('ops.kitchen.cooking'),
      icon: Flame,
      tickets: tickets.filter((ticket) => !ticket.isScheduled && ticket.state === 'IN_PROGRESS'),
      color: 'bg-sky-50/70 dark:bg-sky-950/30',
    },
    {
      key: 'ready',
      label: translate('ops.kitchen.ready'),
      icon: CheckCircle2,
      tickets: tickets.filter(
        (ticket) =>
          !ticket.isScheduled &&
          ticket.state === 'COMPLETED' &&
          ticket.items.some((item) => item.serveStatus === 'READY'),
      ),
      color: 'bg-emerald-50/60 dark:bg-emerald-950/30',
    },
  ]
  const finished = tickets.filter(
    (ticket) =>
      !ticket.isScheduled &&
      (ticket.state === 'CANCELLED' ||
        (ticket.state === 'COMPLETED' &&
          !ticket.items.some((item) => item.serveStatus === 'READY'))),
  )
  const scheduled = tickets.filter((ticket) => ticket.isScheduled)
  const card = (ticket: KitchenTicket) => (
    <KitchenTicketCard
      key={ticket.id}
      ticket={ticket}
      nowMs={nowMs}
      dueSoonWindowSeconds={dueSoonWindowSeconds}
      onAdvanceItemStatus={onAdvanceItemStatus}
      isUpdatingStatus={isUpdatingStatus || isError}
    />
  )
  return (
    <div className="operations-board space-y-5">
      {isError && (
        <div role="alert" className="space-y-2 border-l-4 border-amber-600 bg-amber-50 p-3 text-sm text-amber-950 dark:bg-amber-950/40 dark:text-amber-100">
          <p>{translate('ops.kitchen.staleTickets')}</p>
          {error != null && <p>{errorMessage(error)}</p>}
          <Button variant="outline" onClick={onRetry}>{translate('common.retry')}</Button>
        </div>
      )}
      {scheduled.length > 0 && (
        <section
          aria-label={translate('ops.kitchen.scheduled')}
          className="space-y-3 rounded-2xl border border-border bg-muted/25 p-3 sm:p-4"
        >
          <h2 className="text-sm font-semibold">
            {translate('ops.kitchen.scheduled')} ({scheduled.length})
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{scheduled.map(card)}</div>
        </section>
      )}
      <div className="operations-lanes">
        {lanes.map(({ key, label, icon: Icon, tickets: list, color }) => (
          <section key={key} aria-label={label} className={`min-w-0 space-y-3 rounded-2xl border border-border p-3 ${color}`}>
            <h2 className="flex min-h-10 items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm font-semibold">
              <span className="flex items-center gap-2">
                <Icon size={16} aria-hidden="true" />
                {label}
              </span>
              <span
                className="rounded-full bg-muted px-2 py-1 text-xs tabular-nums"
                title={translate('ops.queue.page')}
              >
                {list.length}
              </span>
            </h2>
            {list.length ? (
              list.map(card)
            ) : (
              <p className="rounded-xl border border-dashed border-border py-6 text-center text-sm text-muted-foreground">
                {translate('ops.kitchen.emptyLane')}
              </p>
            )}
          </section>
        ))}
      </div>
      {finished.length > 0 && (
        <section
          aria-label={translate('ops.kitchen.finished')}
          className="border-t border-border pt-4"
        >
          <h2 className="mb-3 text-sm font-semibold">{translate('ops.kitchen.finished')}</h2>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{finished.map(card)}</div>
        </section>
      )}
    </div>
  )
}
