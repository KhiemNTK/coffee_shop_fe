import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useOutletContext, useSearchParams } from 'react-router-dom'
import {
  ArrowRight,
  Banknote,
  CheckCircle2,
  ChefHat,
  Clock,
  CreditCard,
  ExternalLink,
  Printer,
  RefreshCw,
  Repeat2,
  TriangleAlert,
  MessageSquare,
} from 'lucide-react'
import { z } from 'zod'
import {
  operationsApi,
  ManagementExceptionKindSchema,
  type ManagementExceptionsSummary,
  type ManagementExceptionItem,
} from './operations.api'
import type { Session } from '../auth/session'
import { closeIncident, resolveFeedback } from '../reconciliation/reconciliation.api'
import { reconcilePaymentAttempt } from '../invoices/invoices.api'
import { ApiError } from '@/shared/api/client'
import { useRetryAfter } from '@/shared/api/use-retry-after'
import { formatVnd } from '@/shared/lib/format'
import { formatStoreDateTime } from '@/shared/lib/store-time'
import {
  Button,
  Badge,
  Dialog,
  Input,
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
  ApiErrorAlert,
  cn,
} from '@/shared/ui'
import { Pagination } from '@/shared/ui/pagination'

const exceptionKinds = [
  { id: 'PAYMENT', label: 'Đối soát Cổng TT', icon: CreditCard },
  { id: 'CASH_EXPENSE', label: 'Chi quỹ tiền mặt', icon: Banknote },
  { id: 'CASH_HANDOVER', label: 'Bàn giao ca', icon: Repeat2 },
  { id: 'FEEDBACK', label: 'Khiếu nại khách', icon: MessageSquare },
  { id: 'KITCHEN_OVERDUE', label: 'Phiếu bếp trễ', icon: ChefHat },
  { id: 'ONLINE_PICKUP_LATE', label: 'Đơn quá giờ hẹn', icon: Clock },
  { id: 'OUTBOX_DEAD_LETTER', label: 'Event lỗi', icon: TriangleAlert },
  { id: 'PRINT_REVIEW', label: 'Phiếu in cần kiểm tra', icon: Printer },
] as const

const readablePaymentTitles: Partial<Record<string, string>> = {
  'VNPay IPN amount does not match the payment attempt': 'Số tiền VNPAY báo về không khớp với số tiền yêu cầu',
  'VNPay payment succeeded after invoice state changed': 'VNPAY báo thanh toán thành công sau khi hóa đơn đã đổi trạng thái',
  'VNPay notification conflicts with confirmed payment': 'Thông báo VNPAY mâu thuẫn với giao dịch đã xác nhận',
  'Payment attempt could not be reconciled automatically': 'Giao dịch cần được đối soát thủ công',
}

const statusLabels: Partial<Record<string, string>> = {
  PENDING: 'Chờ xử lý',
  OPEN: 'Cần xử lý',
  DEAD_LETTER: 'Cần phục hồi',
}

const queueColumns = '@min-[56rem]:grid-cols-[minmax(0,2.5fr)_minmax(7.5rem,1fr)_minmax(8rem,1fr)_minmax(9rem,1fr)_6.25rem]'

function itemTitle(item: ManagementExceptionItem) {
  return (
    item.title ||
    item.eventName ||
    item.description ||
    item.comment ||
    item.device?.name ||
    (item.station
      ? item.station.code + '-' + item.sequence + ' · ' + item.station.name
      : 'Phiếu ' + item.id)
  )
}

export function ManagementExceptionsTab({ summary }: { summary?: ManagementExceptionsSummary }) {
  const { t } = useTranslation()
  const { employee, access } = useOutletContext<Session>()
  const can = access.has
  const client = useQueryClient()
  const flight = useRef(false)
  const [queuedMessage, setQueuedMessage] = useState('')
  const [params, setParams] = useSearchParams()
  const kind = ManagementExceptionKindSchema.safeParse(params.get('kind')).data ?? 'PAYMENT'
  const page =
    z.coerce
      .number()
      .int()
      .min(1)
      .max(100_000)
      .safeParse(params.get('page') ?? 1).data ?? 1
  const selectedId = params.get('exception')
  const query = useQuery({
    queryKey: ['management-exceptions-list', employee.id, kind, page],
    queryFn: ({ signal }) =>
      operationsApi.getManagementExceptions({ kind, page, itemPerPage: 20 }, signal),
    refetchInterval: query => query.state.error || (selectedId && kind === 'OUTBOX_DEAD_LETTER') ? false : 30_000,
    refetchOnWindowFocus: query => !query.state.error && (!selectedId || kind !== 'OUTBOX_DEAD_LETTER'),
    refetchOnReconnect: query => !query.state.error,
  })
  const selected = query.data?.list.find((item) => item.id === selectedId)
  function update(changes: Record<string, string | null>, replace = false) {
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous)
        for (const [key, value] of Object.entries(changes)) {
          if (value === null) next.delete(key)
          else next.set(key, value)
        }
        return next
      },
      { replace }
    )
  }
  const action = useMutation({
    retry: false,
    mutationFn: async ({
      command,
      note = '',
      customerReply,
      outbox,
    }: {
      command: 'RESOLVE' | 'IGNORE' | 'RECONCILE' | 'RETRY_EVENT'
      note?: string
      customerReply?: string
      outbox?: { id: string; expectedAvailableAt: string }
    }) => {
      if (command === 'RETRY_EVENT') {
        if (!outbox || !can('/outbox-events_retry'))
          throw new Error('Bạn không có quyền phục hồi event này.')
        return operationsApi.retryOutboxEvent(outbox.id, {
          reason: note.trim(),
          expectedAvailableAt: outbox.expectedAvailableAt,
        })
      }
      if (!selected || query.isError || query.isFetching)
        throw new Error('Cần tải lại ngoại lệ trước khi xử lý.')
      if (command === 'RECONCILE') {
        if (
          kind !== 'PAYMENT' ||
          !can('/payment-reconciliation_manage') ||
          !selected.paymentAttemptId ||
          selected.paymentRefundId
        )
          throw new Error('Không thể đối soát ngoại lệ này.')
        return reconcilePaymentAttempt(selected.paymentAttemptId)
      }
      if (note.trim().length < 3) throw new Error('Cần ghi chú xử lý.')
      if (kind === 'FEEDBACK' && can('/feedback_resolve'))
        return resolveFeedback(selected.id, note.trim(), customerReply)
      if (kind === 'PAYMENT' && can('/payment-reconciliation_manage'))
        return closeIncident(selected.id, command === 'IGNORE' ? 'IGNORE' : 'RESOLVE', note.trim())
      throw new Error('Bạn không có quyền xử lý ngoại lệ này.')
    },
    onSuccess: (_data, { command }) => {
      if (command === 'RETRY_EVENT')
        setQueuedMessage('Đã đưa event lại vào hàng đợi. Đang chờ worker xử lý.')
      if (command !== 'RECONCILE') update({ exception: null }, true)
    },
    onSettled: (_data, error, variables) => {
      flight.current = false
      if (variables.command === 'RETRY_EVENT' && error) return
      void client.invalidateQueries({
        queryKey: ['management-exceptions-list'],
      })
      void client.invalidateQueries({
        queryKey: ['management-exceptions-summary'],
      })
      void client.invalidateQueries({
        queryKey: ['private', employee.id, 'reconciliation'],
      })
    },
  })
  const retryWait = useRetryAfter(action.error ?? query.error)
  const blocked =
    retryWait > 0 || action.isPending || action.isError || query.isFetching || query.isError
  const close = () => {
    if (!action.isPending) {
      update({ exception: null }, true)
      action.reset()
    }
  }
  return (
    <section className="@container min-w-0 space-y-4" aria-label="Hàng đợi ngoại lệ">
      {queuedMessage && <p role="status" className="rounded-lg border border-primary/20 bg-primary/5 p-3 text-sm">{queuedMessage}</p>}
      <Tabs
        value={kind}
        onValueChange={(value) => {
          if (!action.isPending) {
            update({ kind: value, page: null, exception: null })
            action.reset()
          }
        }}
      >
        <TabsList aria-label="Loại ngoại lệ" className="grid w-full items-stretch gap-1 rounded-xl border border-border bg-muted/45 p-1.5 @min-[17rem]:grid-cols-2 @min-[56rem]:grid-cols-4">
          {exceptionKinds.map(({ id, label, icon: Icon }) => {
            const count = summary?.counts[id]
            return (
              <TabsTrigger
                key={id}
                value={id}
                disabled={action.isPending}
                className="min-h-11 min-w-0 justify-start gap-2 whitespace-normal px-2.5 text-left leading-tight @min-[40rem]:px-3"
              >
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{label}</span>
                <Badge
                  variant={count ? 'warning' : 'secondary'}
                  className="shrink-0 px-1.5 tabular-nums"
                >
                  {count ?? '—'}
                </Badge>
              </TabsTrigger>
            )
          })}
        </TabsList>
        <TabsContent value={kind} className="rounded-xl border border-border bg-card shadow-xs">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4 sm:px-5">
            <div>
              <h2 className="text-base font-semibold">Danh sách cần xử lý</h2>
              {query.isSuccess && (
                <p className="mt-1 text-xs text-muted-foreground">
                  <span className="font-medium tabular-nums">{query.data.totalItems} việc</span>
                  {' · Cập nhật '}
                  <time dateTime={new Date(query.dataUpdatedAt).toISOString()} className="tabular-nums">
                    {formatStoreDateTime(new Date(query.dataUpdatedAt).toISOString())}
                  </time>
                </p>
              )}
            </div>
            <Button
              variant="outline"
              size="sm"
              aria-label="Làm mới danh sách"
              disabled={query.isFetching || action.isPending || retryWait > 0}
              onClick={() => {
                action.reset()
                void query.refetch()
              }}
            >
              <RefreshCw className={cn('size-4', query.isFetching && 'animate-spin motion-reduce:animate-none')} aria-hidden="true" />
              Làm mới danh sách
            </Button>
          </header>
          {query.isError ? (
            <div className="space-y-3 p-4 sm:p-5">
              <ApiErrorAlert error={query.error} />
              <Button variant="outline" disabled={query.isFetching || retryWait > 0} onClick={() => void query.refetch()}>
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                Thử lại
              </Button>
            </div>
          ) : query.isPending ? (
            <p role="status" className="p-6 text-center text-sm text-muted-foreground">Đang tải danh sách ngoại lệ quản trị...</p>
          ) : query.data.list.length === 0 && query.data.totalItems > 0 ? (
            <p className="p-6 text-center text-sm text-muted-foreground">Không có ngoại lệ trên trang này.</p>
          ) : query.data.list.length === 0 ? (
            <div className="grid justify-items-center gap-3 p-8 text-center">
              <span className="grid size-11 place-items-center rounded-full bg-primary/10 text-primary">
                <CheckCircle2 className="size-5" aria-hidden="true" />
              </span>
              <p className="text-sm font-medium">Không có ngoại lệ tồn đọng</p>
            </div>
          ) : (
            <>
              <div aria-hidden="true" className={cn('hidden gap-4 border-b border-border bg-muted/45 px-4 py-3 text-xs font-semibold text-muted-foreground sm:px-5 @min-[56rem]:grid', queueColumns)}>
                <span>Vấn đề / Sự cố</span>
                <span>Trạng thái</span>
                <span>Mã tham chiếu</span>
                <span>Mốc thời gian</span>
                <span className="text-right">Thao tác</span>
              </div>
              <ul role="list" aria-label="Hàng đợi ngoại lệ quản trị" className="divide-y divide-border">
                {query.data.list.map((item) => {
                  const originalTitle = itemTitle(item)
                  const title = kind === 'PAYMENT' ? readablePaymentTitles[originalTitle] ?? originalTitle : originalTitle
                  const date =
                    item.updatedAt ||
                    item.occurredAt ||
                    item.dueAt ||
                    item.pickupAt ||
                    item.createdAt ||
                    item.detectedAt
                  return (
                    <li key={item.id} className={cn('grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2 px-4 py-3.5 transition-colors hover:bg-muted/25 sm:px-5 @min-[56rem]:items-center @min-[56rem]:gap-x-4', queueColumns)}>
                      <div className="col-span-full min-w-0 @min-[35rem]:col-span-1">
                        <p className="text-sm font-semibold leading-snug [overflow-wrap:anywhere]">{title}</p>
                        {item.description && item.description !== originalTitle && (
                          <p
                            className="mt-1 line-clamp-2 text-xs text-muted-foreground [overflow-wrap:anywhere]"
                            title={item.description}
                          >
                            {item.description}
                          </p>
                        )}
                        {item.amount !== undefined && (
                          <p className="mt-1 text-sm font-medium tabular-nums">{formatVnd(item.amount)}</p>
                        )}
                      </div>
                      <div className="col-span-full min-w-0 @min-[35rem]:col-span-1 @min-[35rem]:justify-self-end @min-[56rem]:justify-self-start">
                        <Badge
                          variant={item.rating ? 'outline' : 'warning'}
                          className="max-w-full whitespace-normal text-left [overflow-wrap:anywhere]"
                          title={item.status}
                        >
                          {item.status === 'REQUIRES_REVIEW'
                            ? t('printing.review')
                            : item.status
                              ? statusLabels[item.status] ?? item.status
                              : item.rating ? item.rating + ' sao' : 'Cần xử lý'}
                        </Badge>
                      </div>
                      <div className="min-w-0 text-xs text-muted-foreground">
                        <span className="break-all font-mono" title={item.id}>
                          <span className="sr-only">Mã sự cố </span>
                          #{item.id.slice(-8).toUpperCase()}
                        </span>
                        {item.paymentAttemptId && (
                          <p className="mt-1 break-all" title={item.paymentAttemptId}>
                            Giao dịch {item.paymentAttemptId.slice(-8)}
                          </p>
                        )}
                      </div>
                      <div className="col-start-1 text-xs tabular-nums text-muted-foreground @min-[56rem]:col-start-auto">
                        {date ? <time dateTime={date}>{formatStoreDateTime(date)}</time> : '—'}
                      </div>
                      <div className="col-start-2 row-span-2 row-start-3 self-center justify-self-end @min-[35rem]:row-start-2 @min-[56rem]:col-start-auto @min-[56rem]:row-span-1 @min-[56rem]:row-start-auto">
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={action.isPending}
                          onClick={() => {
                            update({ exception: item.id })
                            action.reset()
                          }}
                        >
                          Chi tiết
                          <ArrowRight className="size-4" aria-hidden="true" />
                        </Button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            </>
          )}
          {query.isSuccess && (page > 1 || query.data.totalPages > 1) && (
            <div className="border-t border-border px-4 sm:px-5">
              <Pagination
                page={page}
                totalPages={query.data.totalPages}
                onPage={(value) => {
                  update({ page: String(value), exception: null })
                  action.reset()
                }}
                disabled={query.isFetching || action.isPending}
              />
            </div>
          )}
          {query.isSuccess && page > Math.max(1, query.data.totalPages) && (
            <Button
              variant="outline"
              className="m-4"
              disabled={action.isPending || query.isFetching}
              onClick={() => update({ page: null, exception: null })}
            >
              Về trang đầu
            </Button>
          )}
          {selectedId && query.isSuccess && !selected && (
            <p role="status" className="px-4 pb-4 text-sm">
              Ngoại lệ không còn trong trang hiện tại.
              <Button variant="ghost" onClick={close}>
                Đóng chi tiết
              </Button>
            </p>
          )}
          {selected && (
            <Dialog open onClose={close} label="Chi tiết ngoại lệ" maxWidth="lg" className="rounded-xl p-4 sm:p-6">
              <div className="space-y-4">
                <header className="space-y-2 border-b border-border pb-4 pr-8">
                  <h2 className="text-lg font-bold">Chi tiết ngoại lệ</h2>
                  <p className="text-sm [overflow-wrap:anywhere]">{itemTitle(selected)}</p>
                </header>
                {selected.description && selected.description !== itemTitle(selected) && (
                  <pre className="whitespace-pre-wrap rounded-lg bg-muted/45 p-3 text-xs [overflow-wrap:anywhere]">
                    {selected.description}
                  </pre>
                )}
                <dl className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-x-4 gap-y-2 rounded-lg border border-border bg-muted/30 p-3 text-sm [&>dt]:font-medium [&>dt]:text-muted-foreground">
                  <dt>Mã phiếu</dt>
                  <dd className="select-all break-all font-mono text-xs">{selected.id}</dd>
                  {selected.amount !== undefined && (
                    <>
                      <dt>Số tiền</dt>
                      <dd>{formatVnd(selected.amount)}</dd>
                    </>
                  )}
                  {selected.varianceAmount !== undefined && (
                    <>
                      <dt>Chênh lệch</dt>
                      <dd>{formatVnd(selected.varianceAmount)}</dd>
                    </>
                  )}
                  {selected.shiftId && (
                    <>
                      <dt>Ca</dt>
                      <dd className="break-all">{selected.shiftId}</dd>
                    </>
                  )}
                  {selected.paymentAttemptId && (
                    <>
                      <dt>Mã giao dịch thanh toán</dt>
                      <dd className="select-all break-all font-mono text-xs">{selected.paymentAttemptId}</dd>
                    </>
                  )}
                  {selected.paymentRefundId && (
                    <>
                      <dt>{t('operations.refundId')}</dt>
                      <dd className="select-all break-all font-mono">{selected.paymentRefundId}</dd>
                    </>
                  )}
                  {selected.invoiceId && (
                    <>
                      <dt>Hóa đơn</dt>
                      <dd className="break-all">{selected.invoiceId}</dd>
                    </>
                  )}
                  {selected.eventName && (
                    <>
                      <dt>Đối tượng</dt>
                      <dd className="break-all">
                        {selected.aggregateType} · {selected.aggregateId}
                      </dd>
                      <dt>Số lần lỗi</dt>
                      <dd>{selected.attempts}</dd>
                      <dt>Phát sinh</dt>
                      <dd>
                        {selected.occurredAt ? formatStoreDateTime(selected.occurredAt) : '—'}
                      </dd>
                      <dt>{t('outbox.failureCode')}</dt>
                      <dd className="break-words">
                        <code>{selected.lastErrorCode ?? 'UNKNOWN'}</code>
                        <p>{t(`outbox.failure.${selected.lastErrorCode ?? 'UNKNOWN'}`, { defaultValue: t('outbox.failure.UNKNOWN') })}</p>
                      </dd>
                      <dt>{t('outbox.failedAt')}</dt>
                      <dd>{selected.lastFailedAt ? formatStoreDateTime(selected.lastFailedAt) : '—'}</dd>
                      <dt>{t('outbox.requestId')}</dt>
                      <dd className="select-all break-all font-mono">{selected.requestId ?? '—'}</dd>
                    </>
                  )}
                  {kind === 'PRINT_REVIEW' && (
                    <>
                      <dt>{t('operations.printDevice')}</dt>
                      <dd className="break-words">{selected.device?.name ?? '—'}</dd>
                    </>
                  )}
                </dl>
                {kind === 'PRINT_REVIEW' && <p className="text-sm">{t('operations.printReviewHint')}</p>}
                {kind === 'PAYMENT' && selected.paymentRefundId && (
                  <p role="status" className="border-l-2 border-warning p-3 text-sm">{t('operations.refundManualHint')}</p>
                )}
                {(action.isError || query.isError) && (
                  <div className="space-y-2">
                    <ApiErrorAlert error={action.error ?? query.error} />
                    <Button
                      variant="outline"
                      disabled={retryWait > 0 || query.isFetching || action.isPending}
                      onClick={async () => {
                        const result = await query.refetch()
                        if (result.isSuccess) action.reset()
                      }}
                    >
                      <RefreshCw className="h-4 w-4" aria-hidden="true" />
                      Kiểm tra lại ngoại lệ
                    </Button>
                  </div>
                )}
                {action.isSuccess && action.variables.command === 'RECONCILE' && (
                  <p role="status">Đã kiểm tra lại trạng thái thanh toán.</p>
                )}
                {kind === 'OUTBOX_DEAD_LETTER' &&
                  selected.availableAt &&
                  can('/outbox-events_retry') && (
                    <OutboxRetryForm
                      key={selected.id + selected.availableAt}
                      pending={action.isPending}
                      blocked={retryWait > 0 || query.isFetching || query.isError}
                      error={action.error}
                      onSubmit={(note) => {
                        if (retryWait || flight.current) return
                        flight.current = true
                        setQueuedMessage('')
                        action.mutate({
                          command: 'RETRY_EVENT',
                          note,
                          outbox: {
                            id: selected.id,
                            expectedAvailableAt: selected.availableAt!,
                          },
                        })
                      }}
                    />
                  )}
                {kind === 'PAYMENT' &&
                  selected.paymentAttemptId &&
                  !selected.paymentRefundId &&
                  can('/payment-reconciliation_manage') && (
                    <Button
                      variant="outline"
                      disabled={blocked}
                      onClick={() => action.mutate({ command: 'RECONCILE' })}
                    >
                      <RefreshCw className="h-4 w-4" aria-hidden="true" />
                      Đối soát lại giao dịch
                    </Button>
                  )}
                {((kind === 'PAYMENT' && can('/payment-reconciliation_manage')) ||
                  (kind === 'FEEDBACK' && can('/feedback_resolve'))) && (
                  <ResolutionForm
                    key={kind + selected.id}
                    allowIgnore={kind === 'PAYMENT'}
                    isFeedback={kind === 'FEEDBACK'}
                    blocked={blocked}
                    pending={action.isPending}
                    onSubmit={(command, note, customerReply) =>
                      action.mutate({ command, note, customerReply })
                    }
                  />
                )}
                {((kind === 'CASH_EXPENSE' && can('/cashier-shifts_expenses-review')) ||
                  (kind === 'CASH_HANDOVER' && can('/cash-handovers_read'))) && (
                  <Link
                    className="inline-flex items-center gap-2 underline"
                    to={'/staff/shifts?tab=' + (kind === 'CASH_EXPENSE' ? 'expenses' : 'handovers')}
                  >
                    <ExternalLink className="h-4 w-4" aria-hidden="true" />
                    Mở nghiệp vụ ca và quỹ
                  </Link>
                )}
                {kind === 'PAYMENT' && can('/payment-reconciliation_read') && (
                  <Link className="block underline" to="/staff/reconciliation?tab=payments">
                    Mở danh sách đối soát
                  </Link>
                )}
                {kind === 'FEEDBACK' && can('/reports_read') && (
                  <Link className="block underline" to="/staff/reconciliation?tab=feedback">
                    Mở phản hồi khách
                  </Link>
                )}
                {kind === 'KITCHEN_OVERDUE' && can('/kitchen-tickets_read') && (
                  <Link
                    className="block underline"
                    to={'/staff/kitchen?stationId=' + selected.stationId}
                  >
                    Mở trạm bếp
                  </Link>
                )}
                {kind === 'ONLINE_PICKUP_LATE' && can('/online-orders_read') && (
                  <Link
                    className="block underline"
                    to="/staff/online-orders?tab=fulfillment&overdueOnly=true"
                  >
                    Mở đơn quá giờ hẹn
                  </Link>
                )}
                {selected.orderSessionId && can('/orders_sessions_read') && (
                  <Link
                    className="block underline"
                    to={'/staff/pos/sessions/' + selected.orderSessionId}
                  >
                    Mở đơn hàng
                  </Link>
                )}
                {kind === 'PRINT_REVIEW' && can('/print-jobs_read') && (
                  <Link className="block underline" to={'/staff/printing?tab=JOBS&job=' + encodeURIComponent(selected.id)}>
                    {t('operations.openPrintJob')}
                  </Link>
                )}
              </div>
            </Dialog>
          )}
        </TabsContent>
      </Tabs>
    </section>
  )
}

function ResolutionForm({
  allowIgnore,
  isFeedback,
  blocked,
  pending,
  onSubmit,
}: {
  allowIgnore: boolean
  isFeedback: boolean
  blocked: boolean
  pending: boolean
  onSubmit: (command: 'RESOLVE' | 'IGNORE', note: string, customerReply?: string) => void
}) {
  const { t } = useTranslation()
  const [note, setNote] = useState('')
  const [customerReply, setCustomerReply] = useState('')
  const [confirm, setConfirm] = useState<'RESOLVE' | 'IGNORE' | null>(null)
  return (
    <div className="space-y-3">
      <label className="block text-sm">
        Ghi chú xử lý
        <Input
          value={note}
          maxLength={500}
          disabled={pending}
          onChange={(event) => {
            setNote(event.target.value)
            setConfirm(null)
          }}
        />
      </label>
      {isFeedback && (
        <label className="block text-sm">
          {t('feedback.customerReply')}
          <Input
            value={customerReply}
            maxLength={500}
            disabled={pending}
            onChange={(event) => {
              setCustomerReply(event.target.value)
              setConfirm(null)
            }}
          />
        </label>
      )}
      {confirm ? (
        <div className="space-y-2 border-t pt-3">
          <p>Xác nhận {confirm === 'IGNORE' ? 'bỏ qua' : 'đóng'} ngoại lệ này?</p>
          <Button
            disabled={blocked || note.trim().length < 3}
            onClick={() => onSubmit(confirm, note, customerReply)}
          >
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            Xác nhận
          </Button>
          <Button variant="outline" disabled={pending} onClick={() => setConfirm(null)}>
            Quay lại
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={note.trim().length < 3 || blocked}
            onClick={() => setConfirm('RESOLVE')}
          >
            Đánh dấu đã xử lý
          </Button>
          {allowIgnore && (
            <Button
              variant="outline"
              disabled={note.trim().length < 3 || blocked}
              onClick={() => setConfirm('IGNORE')}
            >
              Bỏ qua có lý do
            </Button>
          )}
        </div>
      )}
    </div>
  )
}

function OutboxRetryForm({
  pending,
  blocked,
  error,
  onSubmit,
}: {
  pending: boolean
  blocked: boolean
  error: Error | null
  onSubmit: (reason: string) => void
}) {
  const [reason, setReason] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const rejected =
    error instanceof ApiError &&
    error.status >= 400 &&
    error.status < 500 &&
    error.status !== 408 &&
    error.status !== 429
  const uncertain = error !== null && !rejected
  return (
    <form
      className="space-y-3 border-t pt-3"
      onSubmit={(event) => {
        event.preventDefault()
        if (pending || blocked || rejected || reason.trim().length < 3) return
        if (!confirmed) {
          setConfirmed(true)
          return
        }
        onSubmit(reason.trim())
      }}
    >
      <label className="block space-y-1 text-sm">
        <span>Lý do phục hồi</span>
        <Input
          required
          minLength={3}
          maxLength={500}
          value={reason}
          disabled={pending || uncertain}
          onChange={(event) => {
            setReason(event.target.value)
            setConfirmed(false)
          }}
        />
      </label>
      {confirmed && (
        <p className="text-sm">Xác nhận đã xử lý nguyên nhân lỗi và đưa event lại vào hàng đợi?</p>
      )}
      {uncertain && (
        <p role="status" className="text-sm">
          Chưa xác nhận được kết quả. Gửi lại cùng lệnh hoặc kiểm tra lại ngoại lệ.
        </p>
      )}
      <Button type="submit" disabled={pending || blocked || rejected || reason.trim().length < 3}>
        <RefreshCw className={pending ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} aria-hidden="true" />
        {pending
          ? 'Đang gửi…'
          : uncertain
            ? 'Gửi lại lệnh chưa xác nhận'
            : confirmed
              ? 'Xác nhận phục hồi'
              : 'Đưa lại vào hàng đợi'}
      </Button>
    </form>
  )
}
