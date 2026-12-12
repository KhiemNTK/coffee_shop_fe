import { formatPrice, formatLineAmount } from '@/shared/lib/format'
import { useEffect } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, ArrowRight, Clock3, Heart, LogOut, RefreshCw, ShoppingBag, Ticket, UserRound } from 'lucide-react'
import { SiteHeader } from '@/features/storefront/site-header'
import { ApiError, errorMessage } from '../../shared/api/client'
import { Badge, Button } from '../../shared/ui'
import { buttonVariants } from '@/shared/ui/button-variants'
import { cn } from '@/shared/ui/utils'
import { formatStoreDateTime } from '../../shared/lib/store-time'
import { OrderOptions } from '../../shared/ui/order-options'
import { OrderStatusBadge } from '@/features/online-orders/order-tracking-view'
import { customerKey, useCustomer, useCustomerLogout } from './customers.api'
import { customerOrderDetailKey, getCustomerOrder, getCustomerOrders } from './customer-orders.api'
import { CustomerSignIn } from './customer-sign-in'
import { CustomerPickupCode } from './customer-pickup-code'
import { FeedbackResponse } from '@/features/online-orders/feedback-response'
import { OrderTotals } from '@/features/online-orders/order-totals'
import { CustomerOrderFeedback } from './customer-order-feedback'

const invoiceStatusKeys = {
  UNPAID: 'ops.queue.unpaid',
  PAID: 'common.paid',
  VOIDED: 'common.cancelled',
  PARTIALLY_REFUNDED: 'customer.partialRefund',
  REFUNDED: 'customer.fullRefund',
} as const

const accountNavClass = 'inline-flex min-h-11 min-w-0 items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary'
const orderColumns = 'grid-cols-[minmax(0,1fr)_auto_auto] sm:grid-cols-[minmax(0,1fr)_minmax(7rem,0.55fr)_minmax(6rem,0.45fr)_1.25rem]'

type CustomerOrder = Awaited<ReturnType<typeof getCustomerOrder>>

function CustomerOrderDetail({
  order,
  orderId,
  customerId,
}: {
  order: CustomerOrder
  orderId: string
  customerId: string
}) {
  const { t } = useTranslation()
  const canShowPickupCode = Boolean(
    order.pickupAccessToken &&
      order.accessExpiresAt &&
      order.status === 'ACCEPTED' &&
      order.fulfillmentStatus !== 'COLLECTED' &&
      !order.noShowAt,
  )

  return (
    <div className="space-y-5 p-4 sm:p-6">
      <Link to="/account" className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-primary hover:underline">
        <ArrowLeft size={16} aria-hidden="true" />
        {t('customer.orders')}
      </Link>

      <div className="rounded-2xl border border-border bg-muted/20 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm text-muted-foreground">{t('takeaway.reference')}</p>
            <code className="mt-1 block break-all font-mono text-sm font-semibold tracking-wide text-foreground">{order.requestId}</code>
          </div>
          <OrderStatusBadge
            status={order.status}
            fulfillmentStatus={order.fulfillmentStatus}
            waitingForPreparation={order.orderItems.length > 0 && order.orderItems.every(item => item.serveStatus === 'PENDING')}
          />
        </div>
        {order.pickupAt && (
          <p className="mt-4 flex items-center gap-2 border-t border-border pt-3 text-sm text-muted-foreground">
            <Clock3 size={16} aria-hidden="true" className="shrink-0" />
            <span>{t('takeaway.pickupTime')}:</span>
            <time dateTime={order.pickupAt} className="font-medium text-foreground">{formatStoreDateTime(order.pickupAt)}</time>
          </p>
        )}
      </div>

      {order.feedbackEligibleInvoiceIds.map(invoiceId => (
        <CustomerOrderFeedback
          key={`${customerId}:${orderId}:${invoiceId}`}
          customerId={customerId}
          orderId={orderId}
          invoiceId={invoiceId}
          invoiceNumber={order.invoices.length > 1
            ? order.invoices.find(invoice => invoice.id === invoiceId)?.invoiceNumber
            : undefined}
        />
      ))}
      {order.feedback.map(feedback => (
        <FeedbackResponse key={feedback.id} feedback={feedback} heading={t('customer.feedbackSubmitted')} />
      ))}

      {canShowPickupCode && order.pickupAccessToken && order.accessExpiresAt && (
        <CustomerPickupCode
          key={`${customerId}:${orderId}:${order.pickupAccessToken}`}
          token={order.pickupAccessToken}
          expiresAt={order.accessExpiresAt}
        />
      )}

      <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(17rem,0.85fr)] lg:items-start">
        <section className="min-w-0 rounded-xl border border-border p-4 sm:p-5" aria-label={t('takeaway.itemsPrefix')}>
          <div className="mb-2 border-b border-border pb-3">
            <h3 className="font-semibold">{t('takeaway.itemsPrefix')}{order.items.length})</h3>
          </div>
          <ul className="divide-y divide-border">
            {order.items.map((line) => (
              <li key={line.lineNumber} className="flex min-w-0 items-start justify-between gap-4 py-4 first:pt-3 last:pb-3">
                <div className="min-w-0 space-y-1.5">
                  <h4 className="break-words font-medium">{line.quantity} &times; {line.quotedName}</h4>
                  <OrderOptions options={line.quotedOptions} />
                  {line.note && <p className="break-words text-sm text-muted-foreground">{line.note}</p>}
                </div>
                <p className="shrink-0 text-sm font-semibold tabular-nums">{formatLineAmount(line.quotedUnitPrice, line.quantity)}</p>
              </li>
            ))}
          </ul>
        </section>

        <aside className="min-w-0 space-y-4 lg:sticky lg:top-4">
          <section className="rounded-xl border border-border bg-muted/15 p-4 sm:p-5" aria-label={t('takeaway.quotedTotal')}>
            <h3 className="mb-4 font-semibold">{t('customer.orderDetail')}</h3>
            <OrderTotals {...order} />
            <div className="mt-4 border-t border-border pt-4">
              <p className="text-xs text-muted-foreground">{t('takeaway.paymentMethod')}</p>
              <p className="mt-1 font-medium">{t(order.isPaid ? 'common.paid' : 'ops.queue.unpaid')}</p>
            </div>
            <Link
              to={`/account/orders/${orderId}/reorder`}
              className={cn(buttonVariants({ variant: 'default' }), 'mt-5 flex min-h-11 w-full items-center justify-center gap-2')}
            >
              <ShoppingBag size={16} aria-hidden="true" />
              {t('takeaway.reorderThis')}
            </Link>
            <p className="mt-3 text-xs leading-relaxed text-muted-foreground">{t('customer.reorderNotice')}</p>
          </section>

          {order.invoices.length > 0 && (
            <section className="rounded-xl border border-border p-4" aria-label={t('pos.invoiceNumber')}>
              <h3 className="mb-3 text-sm font-semibold">{t('pos.invoiceNumber')}</h3>
              <ul className="space-y-3">
                {order.invoices.map((invoice) => (
                  <li key={invoice.id} className="flex min-w-0 flex-wrap justify-between gap-2 border-t border-border pt-3 text-sm first:border-0 first:pt-0">
                    <span className="min-w-0 break-all font-mono text-xs">{invoice.invoiceNumber}</span>
                    <span className="flex shrink-0 gap-2 font-medium tabular-nums">
                      {formatPrice(invoice.totalAmount)}
                      <span className="font-normal text-muted-foreground">{t(invoiceStatusKeys[invoice.paymentStatus as keyof typeof invoiceStatusKeys] ?? 'common.unknown')}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>

      {(order.rejectionReason || order.cancellationReason) && (
        <p className="rounded-lg border border-destructive/20 bg-destructive/5 p-4 text-sm leading-relaxed text-destructive">
          <span className="font-semibold">{t('common.reasonPrefix')}</span>{' '}
          {order.rejectionReason ?? order.cancellationReason}
        </p>
      )}
    </div>
  )
}

export default function CustomerAccountPage() {
  const { t } = useTranslation()
  const customer = useCustomer()
  const client = useQueryClient()
  const logout = useCustomerLogout()
  const { orderId } = useParams()
  const [params, setParams] = useSearchParams()
  const page = Math.min(1000, Math.max(1, Math.trunc(Number(params.get('page'))) || 1))
  const id = !customer.isError ? (customer.data?.id ?? '') : ''
  const orders = useQuery({
    queryKey: ['customer', id, 'orders', page],
    queryFn: ({ signal }) => getCustomerOrders(id, page, signal),
    enabled: Boolean(id) && !orderId,
    retry: false,
    staleTime: 10000,
    gcTime: 60000,
  })
  const detail = useQuery({
    queryKey: customerOrderDetailKey(id, orderId),
    queryFn: ({ signal }) => getCustomerOrder(id, orderId!, signal),
    enabled: Boolean(id && orderId),
    retry: false,
    staleTime: 10000,
    gcTime: 0,
    refetchInterval: (query) => {
      const data = query.state.data
      return data &&
        ['PENDING', 'ACCEPTED'].includes(data.status) &&
        data.fulfillmentStatus !== 'COLLECTED' &&
        !query.state.error
        ? 15000
        : false
    },
  })
  const active = orderId ? detail : orders
  const error = customer.error ?? active.error ?? logout.error
  useEffect(() => {
    if (
      error instanceof ApiError &&
      (error.status === 401 || error.code === 'CUSTOMER_SESSION_CHANGED')
    )
      void client.invalidateQueries({ queryKey: customerKey })
  }, [client, error])

  if (customer.isSuccess && !id) {
    return (
      <div className="min-h-screen bg-background">
        <SiteHeader />
        <main className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 sm:py-10">
          <div className="grid overflow-hidden rounded-2xl border border-border bg-card shadow-xs md:grid-cols-[minmax(0,0.85fr)_minmax(0,1fr)]">
            <aside className="relative hidden overflow-hidden bg-emerald-950 text-white md:flex md:flex-col">
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-cover bg-center md:bg-[url('/hero-coffee-640.webp')]"
              />
              <div aria-hidden="true" className="absolute inset-0 bg-linear-to-t from-emerald-950 via-emerald-950/55 to-emerald-950/5" />
              <div className="relative mt-auto space-y-4 p-6 lg:p-8">
                <p className="text-xl font-semibold tracking-tight">{t('customer.account')}</p>
                <ul className="space-y-2.5 text-sm font-medium text-white/95">
                  <li className="flex items-center gap-2.5"><ShoppingBag size={17} aria-hidden="true" />{t('customer.orders')}</li>
                  <li className="flex items-center gap-2.5"><Heart size={17} aria-hidden="true" />{t('wishlist.title')}</li>
                  <li className="flex items-center gap-2.5"><Ticket size={17} aria-hidden="true" />{t('voucher.wallet')}</li>
                </ul>
              </div>
            </aside>
            <CustomerSignIn accountPanel returnTo={orderId ? `/account/orders/${orderId}` : '/account'} />
          </div>
        </main>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <main className="mx-auto w-full max-w-5xl space-y-5 px-4 py-6 sm:space-y-6 sm:px-6 sm:py-9">
        <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-card p-4 shadow-xs sm:p-6">
          <div className="flex min-w-0 items-center gap-3.5">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary dark:text-emerald-300 sm:size-13">
              <UserRound size={24} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h1 className="break-words text-xl font-bold tracking-tight sm:text-2xl">{t('customer.account')}</h1>
              {id && (
                <p className="mt-1 text-sm text-muted-foreground [overflow-wrap:anywhere]">{customer.data?.email}</p>
              )}
            </div>
          </div>
          {id && (
            <Button variant="outline" size="sm" className="min-h-11 max-w-full whitespace-normal" isLoading={logout.isPending} onClick={() => logout.mutate()}>
              <LogOut size={16} aria-hidden="true" />
              {t('customer.signOut')}
            </Button>
          )}
        </header>
        {customer.isPending ? (
          <p role="status">{t('common.loading')}</p>
        ) : customer.isError ? (
          <>
            <p role="alert">{errorMessage(customer.error)}</p>
            <Button variant="outline" onClick={() => void customer.refetch()}>
              {t('common.retry')}
            </Button>
          </>
        ) : (
          <>
            <nav
              className="flex flex-wrap gap-1.5 rounded-xl border border-border bg-card p-1.5"
              aria-label={t('customer.account')}
            >
              <Link to="/account" aria-current={orderId ? 'location' : 'page'} className={cn(accountNavClass, 'bg-primary/10 font-semibold text-primary hover:bg-primary/15 dark:text-emerald-300')}>
                <ShoppingBag size={18} className="shrink-0" aria-hidden="true" />
                {t('customer.orders')}
              </Link>
              <Link to="/wishlist" className={accountNavClass}>
                <Heart size={18} className="shrink-0" aria-hidden="true" />
                {t('wishlist.title')}
              </Link>
              <Link to="/account/vouchers" className={accountNavClass}>
                <Ticket size={18} className="shrink-0" aria-hidden="true" />
                {t('voucher.wallet')}
              </Link>
            </nav>
            <section aria-labelledby="customer-orders-title" className="min-w-0 rounded-2xl border border-border bg-card shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-4 sm:px-6">
                <h2 id="customer-orders-title" className="text-lg font-bold">
                  {t(orderId ? 'customer.orderDetail' : 'customer.orders')}
                </h2>
                <Button
                  variant="outline"
                  size="sm"
                  className="min-h-10"
                  disabled={active.isFetching}
                  onClick={() => void active.refetch()}
                >
                  <RefreshCw size={16} aria-hidden="true" className={cn(active.isFetching && 'motion-safe:animate-spin')} />
                  {t('common.refresh')}
                </Button>
              </div>
              {error ? (
                <p role="alert" className="break-words p-4 text-sm text-destructive sm:p-6">
                  {errorMessage(error)}
                </p>
              ) : active.isPending ? (
                <p role="status" className="p-4 text-sm text-muted-foreground sm:p-6">{t('common.loading')}</p>
              ) : orderId && detail.data ? (
                <CustomerOrderDetail order={detail.data} orderId={orderId} customerId={id} />
              ) : orders.data?.list.length ? (
                <>
                  <div aria-hidden="true" className={cn('hidden gap-3 border-b border-border bg-muted/30 px-6 py-3 text-xs font-semibold text-muted-foreground sm:grid', orderColumns)}>
                    <span>{t('takeaway.reference')}</span>
                    <span>{t('takeaway.orderStatus')}</span>
                    <span className="text-right">{t('common.total')}</span>
                  </div>
                  <ul className="divide-y divide-border">
                    {orders.data.list.map((order) => (
                      <li key={order.id}>
                        <Link
                          to={`/account/orders/${order.id}`}
                          className={cn('group grid items-center gap-x-3 gap-y-2 px-4 py-4 transition-colors hover:bg-muted/40 focus-visible:z-10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary sm:px-6', orderColumns)}
                        >
                          <div className="col-span-2 min-w-0 space-y-1 sm:col-span-1">
                            <p className="font-mono text-sm font-semibold text-foreground group-hover:text-primary">
                              #{order.id.slice(0, 8).toUpperCase()}
                            </p>
                            <time dateTime={order.createdAt} className="block text-xs leading-relaxed tabular-nums text-muted-foreground">
                              {formatStoreDateTime(order.createdAt)}
                            </time>
                          </div>
                          <div className="col-start-1 row-start-2 min-w-0 sm:col-start-auto sm:row-start-auto">
                          {order.status === 'ACCEPTED' ? (
                            <Badge variant="success">{t('takeaway.accepted')}</Badge>
                          ) : (
                            <OrderStatusBadge status={order.status} />
                          )}
                          </div>
                          <span className="col-start-2 row-start-2 text-right text-sm font-semibold tabular-nums sm:col-start-auto sm:row-start-auto">{formatPrice(order.quotedTotal)}</span>
                          <ArrowRight size={18} className="col-start-3 row-span-2 row-start-1 text-muted-foreground group-hover:text-primary sm:col-start-auto sm:row-span-1 sm:row-start-auto" aria-hidden="true" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                  {(page > 1 || orders.data.totalPages > 1) && <nav
                    className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-4 sm:px-6"
                    aria-label={t('customer.orders')}
                  >
                    <Button
                      variant="outline"
                      disabled={page <= 1}
                      onClick={() => setParams({ page: String(page - 1) })}
                    >
                      {t('common.previousPage')}
                    </Button>
                    <span className="text-sm tabular-nums">
                      {orders.data.currentPage} / {orders.data.totalPages}
                    </span>
                    <Button
                      variant="outline"
                      disabled={page >= orders.data.totalPages}
                      onClick={() => setParams({ page: String(page + 1) })}
                    >
                      {t('common.nextPage')}
                    </Button>
                  </nav>}
                </>
              ) : (
                <div className="flex flex-col items-center gap-4 p-6 text-center sm:p-10">
                  <span className="grid size-12 place-items-center rounded-xl bg-muted text-muted-foreground"><ShoppingBag size={22} aria-hidden="true" /></span>
                  <p className="max-w-md text-sm leading-relaxed text-muted-foreground">{t('customer.noOrders')}</p>
                  <Link to="/menu" className={buttonVariants({ variant: 'outline', className: 'min-h-11' })}>{t('storefront.menu')}<ArrowRight size={16} aria-hidden="true" /></Link>
                </div>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  )
}
