import { useQuery } from '@tanstack/react-query'
import { useOutletContext } from 'react-router-dom'
import { Activity, ChefHat, Clock, CreditCard, MessageSquare, RefreshCw } from 'lucide-react'
import type { Session } from '../auth/session'
import { useRetryAfter } from '@/shared/api/use-retry-after'
import { formatStoreDateTime } from '@/shared/lib/store-time'
import { ApiErrorAlert, Badge, Button, OperationsSummary, cn } from '@/shared/ui'
import { operationsApi } from './operations.api'
import { ManagementExceptionsTab } from './exception-queue'

export default function OperationsPage() {
  const { employee } = useOutletContext<Session>()
  const summary = useQuery({
    queryKey: ['management-exceptions-summary', employee.id],
    queryFn: ({ signal }) => operationsApi.getManagementExceptionsSummary(signal),
    refetchInterval: query => query.state.error ? false : 30_000,
    refetchOnWindowFocus: query => !query.state.error,
    refetchOnReconnect: query => !query.state.error,
  })
  const retryWait = useRetryAfter(summary.error)
  const data = summary.isSuccess ? summary.data : undefined
  return (
    <div className="admin-page min-w-0 space-y-5 pb-6">
      <header className="rounded-xl border border-border bg-card p-4 shadow-xs sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-3">
            <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
              <Activity className="size-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h1 className="text-2xl font-bold tracking-tight">Trung tâm vận hành</h1>
              {data && (
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                  <Badge variant={data.total > 0 ? 'warning' : 'success'} className="tabular-nums">
                    {data.total} việc cần xử lý
                  </Badge>
                  <p className="text-xs text-muted-foreground">
                    Cập nhật <time dateTime={data.asOf} className="tabular-nums">{formatStoreDateTime(data.asOf)}</time> · Giờ Việt Nam
                  </p>
                </div>
              )}
            </div>
          </div>
          <Button
            variant="outline"
            aria-label="Làm mới tổng quan"
            className="min-h-10"
            disabled={summary.isFetching || retryWait > 0}
            onClick={() => void summary.refetch()}
          >
            <RefreshCw className={cn('size-4', summary.isFetching && 'animate-spin motion-reduce:animate-none')} aria-hidden="true" />
            Làm mới tổng quan
          </Button>
        </div>
        {summary.isPending && <p role="status" className="mt-4 text-sm text-muted-foreground">Đang tải tổng quan vận hành...</p>}
        {summary.isError && <div className="mt-4"><ApiErrorAlert error={summary.error} /></div>}
      </header>
      <OperationsSummary
        label="Tổng quan ngoại lệ"
        variant="cards"
        className="min-[360px]:max-sm:grid-cols-2"
        metrics={[
          {
            label: 'Đối soát cổng thanh toán',
            value: data?.counts.PAYMENT ?? '—',
            icon: CreditCard,
            tone: data?.counts.PAYMENT ? 'warning' : undefined,
          },
          {
            label: 'Khiếu nại khách',
            value: data?.counts.FEEDBACK ?? '—',
            icon: MessageSquare,
            tone: data?.counts.FEEDBACK ? 'warning' : undefined,
          },
          {
            label: 'Phiếu bếp trễ',
            value: data?.counts.KITCHEN_OVERDUE ?? '—',
            icon: ChefHat,
            tone: data?.counts.KITCHEN_OVERDUE ? 'warning' : undefined,
          },
          {
            label: 'Đơn quá giờ hẹn',
            value: data?.counts.ONLINE_PICKUP_LATE ?? '—',
            icon: Clock,
            tone: data?.counts.ONLINE_PICKUP_LATE ? 'warning' : undefined,
          },
        ]}
      />
      <ManagementExceptionsTab summary={data} />
    </div>
  )
}
