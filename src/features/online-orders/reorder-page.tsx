import { formatLineAmount, formatPrice } from '@/shared/lib/format'
import { useTranslation } from 'react-i18next'
import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Banknote, CircleAlert, MapPin, ShoppingBag } from 'lucide-react'
import { SiteHeader } from '@/features/storefront/site-header'
import { buttonVariants } from '@/shared/ui/button-variants'
import {
  getReorderTemplate,
  createOnlineOrder,
  recoverOnlineOrder,
  findPendingOnlineOrderKey,
  revokeReorderKey,
  getOnlineAvailability,
  type CreateOnlineOrderPayload,
} from './online-orders.api'
import { ApiError, errorMessage } from '../../shared/api/client'
import { customerKey, useCustomer } from '../customers/customers.api'
import { getCustomerReorderTemplate } from '../customers/customer-orders.api'
import { CustomerSignIn } from '../customers/customer-sign-in'
import { OrderTrackingView } from '@/features/online-orders/order-tracking-view'
import { rememberOrder } from './order-access-storage'
import { Button, Input } from '../../shared/ui'
import { authConfig } from '../auth/auth.config'
import { Turnstile } from '../auth/turnstile'

export default function ReorderPage() {
  const { t: translate } = useTranslation()
  const customer = useCustomer()
  const client = useQueryClient()
  const { orderId } = useParams()
  const customerId = !customer.isError ? (customer.data?.id ?? '') : ''
  const customerTemplate = useQuery({
    queryKey: ['customer', customerId, 'reorder', orderId],
    queryFn: ({ signal }) => getCustomerReorderTemplate(customerId, orderId!, signal),
    enabled: Boolean(customerId && orderId),
    retry: false,
    staleTime: 0,
    gcTime: 60000,
  })
  useEffect(() => {
    const error = customerTemplate.error
    if (
      error instanceof ApiError &&
      (error.status === 401 || error.code === 'CUSTOMER_SESSION_CHANGED')
    )
      void client.invalidateQueries({ queryKey: customerKey })
  }, [client, customerTemplate.error])
  const initial = new URLSearchParams(window.location.hash.slice(1))
  const [requestId, setRequestId] = useState(() => initial.get('requestId') ?? '')
  const [reorderToken, setReorderToken] = useState(() => initial.get('key') ?? '')
  const [captcha, setCaptcha] = useState('')
  const [captchaAttempt, setCaptchaAttempt] = useState(0)
  const [submitted, setSubmitted] = useState<CreateOnlineOrderPayload | null>(null)
  const [recoveryMissing, setRecoveryMissing] = useState(false)
  const recovering = Boolean(submitted) && !recoveryMissing
  const [formError, setFormError] = useState<string | null>(null)
  const [storageWarning, setStorageWarning] = useState(false)
  const flight = useRef(false)
  const uncertain = useRef(false)
  const navigate = useNavigate()
  const template = useMutation({
    mutationFn: () => getReorderTemplate(requestId.trim(), reorderToken.trim()),
  })
  const templateData = orderId ? customerTemplate.data : template.data
  const templatePending = orderId ? customerTemplate.isFetching : template.isPending
  const templateError = orderId ? customerTemplate.error : template.error
  const revoke = useMutation({
    mutationFn: () => revokeReorderKey(requestId.trim(), reorderToken.trim()),
    onSuccess: () => {
      template.reset()
      setReorderToken('')
      window.history.replaceState(window.history.state, '', '/reorder')
    },
  })
  const order = useMutation({
    mutationFn: ({ payload, recoverOnly }: { payload: CreateOnlineOrderPayload; recoverOnly: boolean }) =>
      recoverOnly ? recoverOnlineOrder(payload) : createOnlineOrder(payload),
    onSuccess: (result, { payload }) => {
      if (payload.expectedCustomerId)
        void client.invalidateQueries({
          queryKey: ['customer', payload.expectedCustomerId, 'orders'],
        })
      if (payload.expectedCustomerId) {
        navigate(`/account/orders/${result.requestId}`)
        return
      }
      try {
        rememberOrder({
          requestId: result.requestId,
          accessToken: result.accessToken,
          accessExpiresAt: result.accessExpiresAt,
        })
      } catch {
        setStorageWarning(true)
        return
      }
      navigate('/order')
    },
    onError: (error) => {
      setRecoveryMissing(error instanceof ApiError && error.code === 'ONLINE_ORDER_RECOVERY_NOT_FOUND')
      if (
        error instanceof ApiError &&
        (error.status === 401 || error.code === 'CUSTOMER_SESSION_CHANGED')
      )
        void client.invalidateQueries({ queryKey: customerKey })
      if (
        !uncertain.current &&
        error instanceof ApiError &&
        error.status >= 400 &&
        error.status < 500 &&
        error.status !== 408 &&
        error.status !== 429
      )
        setSubmitted(null)
      else uncertain.current = true
    },
    onSettled: () => {
      flight.current = false
      setCaptcha('')
      setCaptchaAttempt((attempt) => attempt + 1)
    },
  })
  const unavailable = import.meta.env.PROD && !authConfig.turnstileSiteKey
  const locked = order.isPending || Boolean(submitted)
  const availability = useQuery({
    queryKey: ['online-availability'],
    queryFn: ({ signal }) => getOnlineAvailability(signal),
    enabled: !locked,
    staleTime: 0,
    refetchInterval: 30_000,
  })
  const intakeReady =
    availability.isSuccess &&
    !availability.isError &&
    availability.data.acceptingOrders &&
    availability.data.acceptingAsap
  async function submit(values: FormData) {
    if (
      flight.current ||
      customer.isPending ||
      customer.isError ||
      (!recovering && unavailable) ||
      !templateData?.quote.canSubmit ||
      (!recovering && authConfig.turnstileSiteKey && !captcha)
    )
      return
    flight.current = true
    setFormError(null)
    const payload = submitted ?? {
      ...(customer.data ? { expectedCustomerId: customer.data.id } : {}),
      pickupName: String(values.get('name')).trim(),
      phoneNumber: String(values.get('phone')).trim(),
      items: templateData.items,
      maxSubtotal: templateData.quote.currentSubtotal!,
    }
    try {
      if ((payload.expectedCustomerId ?? null) !== (customer.data?.id ?? null))
        throw new ApiError(409, 'CUSTOMER_SESSION_CHANGED')
      const pendingKey = await findPendingOnlineOrderKey(payload)
      uncertain.current ||= Boolean(pendingKey)
      if (!uncertain.current && !intakeReady) {
        setFormError(translate('takeaway.intakePaused'))
        flight.current = false
        return
      }
      const intent = {
        ...payload,
        clientRequestId: pendingKey ?? payload.clientRequestId ?? crypto.randomUUID(),
      }
      setSubmitted(intent)
      order.mutate({
        payload: { ...intent, ...(captcha ? { turnstileToken: captcha } : {}) },
        recoverOnly: recovering,
      })
    } catch (error) {
      setFormError(errorMessage(error))
      flight.current = false
    }
  }
  if (orderId && !customerId && !customer.isError)
    return (
      <main className="mx-auto max-w-xl px-4 py-8">
        <CustomerSignIn returnTo={`/account/orders/${orderId}/reorder`} />
      </main>
    )
  if (storageWarning && order.data)
    return (
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-8">
        <p role="alert">{translate('takeaway.reorderStorageWarning')}</p>
        <OrderTrackingView orderAuth={order.data} onNewOrder={() => navigate('/order')} />
      </main>
    )
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-9">
        <header className="space-y-3">
          <Link
            to={orderId ? `/account/orders/${orderId}` : '/menu'}
            className={buttonVariants({ variant: 'ghost', size: 'sm', className: 'min-h-10 text-primary' })}
          >
            <ArrowLeft size={16} aria-hidden="true" />
            {translate(orderId ? 'customer.orderDetail' : 'nav.menu')}
          </Link>
          <h1 className="flex items-center gap-3 text-2xl font-bold tracking-tight sm:text-3xl">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary dark:text-emerald-300">
              <ShoppingBag size={22} aria-hidden="true" />
            </span>
            {translate('takeaway.reorderHeading')}
          </h1>
        </header>
        {!orderId && (
          <form
            className="max-w-xl space-y-4 rounded-2xl border border-border bg-card p-4 shadow-xs sm:p-5"
            onSubmit={(event) => {
              event.preventDefault()
              if (!flight.current && !locked && !templatePending && !revoke.isPending)
                template.mutate()
            }}
          >
            <label className="block space-y-1.5 text-sm font-medium">
              {translate('takeaway.orderCode')}
              <Input
                value={requestId}
                required
                disabled={locked || templatePending || revoke.isPending}
                onChange={(event) => {
                  setRequestId(event.target.value)
                  template.reset()
                }}
              />
            </label>
            <label className="block space-y-1.5 text-sm font-medium">
              {translate('takeaway.reorderKey')}
              <Input
                value={reorderToken}
                required
                type="password"
                autoComplete="off"
                pattern="[0-9a-f]{64}"
                disabled={locked || templatePending || revoke.isPending}
                onChange={(event) => {
                  setReorderToken(event.target.value)
                  template.reset()
                }}
              />
            </label>
            <Button type="submit" isLoading={templatePending} disabled={locked || revoke.isPending}>
              {translate('takeaway.checkCurrentPrices')}
            </Button>
          </form>
        )}
        {(customer.isPending || (orderId && customerTemplate.isPending)) && (
          <p role="status" className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">{translate('common.loading')}</p>
        )}
        {customer.isError && (
          <>
            <p role="alert">{errorMessage(customer.error)}</p>
            <Button onClick={() => void customer.refetch()}>{translate('common.retry')}</Button>
          </>
        )}
        {orderId && customerTemplate.isError && (
          <Button
            disabled={customerTemplate.isFetching}
            onClick={() => void customerTemplate.refetch()}
          >
            {translate('common.retry')}
          </Button>
        )}
        {(templateError || order.error || revoke.error) && (
          <p role="alert" className="rounded-xl border border-destructive/20 bg-destructive/5 p-4 text-sm text-destructive">
            {errorMessage(templateError || order.error || revoke.error)}
          </p>
        )}
        {formError && (
          <p role="alert" className="rounded-xl border border-destructive/20 bg-destructive/5 p-4 text-sm text-destructive">
            {formError}
          </p>
        )}
        {submitted && !order.isPending && (
          <p role="status" className="rounded-xl border border-border bg-card p-4 text-sm">{translate('takeaway.reorderUncertain')}</p>
        )}
        {templateData && (
          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(21rem,0.8fr)] lg:gap-6">
            <section className="min-w-0 overflow-hidden rounded-2xl border border-border bg-card shadow-xs" aria-labelledby="reorder-summary">
              <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-4 sm:px-5">
                <h2 id="reorder-summary" className="text-lg font-semibold">{translate('takeaway.reorderSummary')}</h2>
                <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">
                  {templateData.items.reduce((count, item) => count + item.quantity, 0)} {translate('takeaway.selectedItems')}
                </span>
              </header>
              {templateData.quote.stockAvailable === false && templateData.quote.lines.every(line => line.available) && (
                <p role="status" className="mx-4 mt-4 flex items-start gap-2 rounded-lg bg-destructive/5 p-3 text-sm text-destructive sm:mx-5">
                  <CircleAlert size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
                  {translate('takeaway.reorderStockUnavailable')}
                </p>
              )}
              <ul className="divide-y divide-border">
                {templateData.quote.lines.map((line, index) => {
                  const item = templateData.items[index]
                  const currentPrice = line.currentUnitPrice
                  const priceChanged = currentPrice !== null && currentPrice !== line.previousUnitPrice
                  return (
                    <li key={line.lineNumber} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 px-4 py-4 sm:px-5">
                      <div className="flex min-w-0 items-start gap-3">
                        <span className="grid min-h-9 min-w-9 shrink-0 place-items-center rounded-lg bg-muted px-1.5 text-sm font-semibold tabular-nums">
                          &times;{item?.quantity ?? 1}
                        </span>
                        <div className="min-w-0 space-y-1">
                          <h3 className="break-words font-semibold leading-snug">{line.currentName ?? line.previousName}</h3>
                          {!line.available && (
                            <p className="text-xs font-medium text-destructive">
                              {translate(line.reason === 'SELECTION_UNAVAILABLE'
                                ? 'takeaway.reorderSelectionUnavailable'
                                : 'takeaway.unavailableItem')}
                            </p>
                          )}
                          {line.available && currentPrice !== null && item && item.quantity > 1 && (
                            <p className="text-xs text-muted-foreground">{translate('customer.cartUnitPrice', { price: formatPrice(currentPrice) })}</p>
                          )}
                          {item?.note && <p className="break-words text-sm text-muted-foreground">{item.note}</p>}
                          {line.available && priceChanged && (
                            <p className="text-xs text-muted-foreground">{translate('takeaway.previousPrice')} {formatPrice(line.previousUnitPrice)}</p>
                          )}
                        </div>
                      </div>
                      {line.available && currentPrice !== null && (
                        <p className="text-right text-sm font-semibold tabular-nums sm:text-base">
                          {formatLineAmount(currentPrice, item?.quantity ?? 1)}
                        </p>
                      )}
                    </li>
                  )
                })}
              </ul>
              {templateData.quote.currentSubtotal !== null && (
                <dl className="border-t border-border bg-muted/30 px-4 py-4 sm:px-5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <dt className="font-medium">{translate('takeaway.currentTotal')}</dt>
                    <dd className="text-xl font-bold tabular-nums text-primary dark:text-emerald-300">{formatPrice(templateData.quote.currentSubtotal)}</dd>
                  </div>
                </dl>
              )}
            </section>
            <div className="min-w-0 space-y-4">
              {templateData.quote.canSubmit ? (
                <form
                  className="min-w-0 space-y-4 rounded-2xl border border-border bg-card p-4 shadow-xs sm:p-5"
                  onSubmit={(event) => {
                    event.preventDefault()
                    void submit(new FormData(event.currentTarget))
                  }}
                >
                  <div className="flex items-start gap-3 border-b border-border pb-4">
                    <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary dark:text-emerald-300">
                      <MapPin size={18} aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <h2 className="text-lg font-semibold">{translate('takeaway.pickupDetails')}</h2>
                      <p className="mt-0.5 text-sm text-muted-foreground">{translate('takeaway.asapFull')}</p>
                    </div>
                  </div>
                  <label className="block space-y-1.5 text-sm font-medium">
                    {translate('common.recipient')}
                    <Input
                      name="name"
                      minLength={2}
                      maxLength={80}
                      required
                      autoComplete="name"
                      disabled={locked}
                    />
                  </label>
                  <label className="block space-y-1.5 text-sm font-medium">
                    {translate('common.phoneShort')}
                    <Input
                      name="phone"
                      type="tel"
                      autoComplete="tel"
                      pattern="[+]?[0-9]{8,15}"
                      required
                      disabled={locked}
                    />
                  </label>
                  {authConfig.turnstileSiteKey && (
                    <Turnstile
                      key={captchaAttempt}
                      siteKey={authConfig.turnstileSiteKey}
                      action="online_order"
                      onToken={setCaptcha}
                    />
                  )}
                  {unavailable && !recovering && <p role="alert">{translate('takeaway.orderingUnavailable')}</p>}
                  {availability.isError && (
                    <p role="alert">
                      {errorMessage(availability.error)}{' '}
                      <Button
                        type="button"
                        variant="link"
                        disabled={availability.isFetching}
                        onClick={() => void availability.refetch()}
                      >
                        {translate('common.retry')}
                      </Button>
                    </p>
                  )}
                  {availability.data && !intakeReady && !locked && (
                    <p role="status">
                      {availability.data.acceptingOrders
                        ? translate('takeaway.asapClosed', {
                            open: availability.data.asapOpenLocal,
                            close: availability.data.asapCloseLocal,
                          })
                        : translate('takeaway.intakePaused')}{' '}
                      <Link to="/order" className="underline">
                        {translate('takeaway.schedule')}
                      </Link>
                    </p>
                  )}
                  <div className="flex items-center gap-2 rounded-lg bg-muted/50 px-3 py-2.5 text-sm text-muted-foreground">
                    <Banknote size={17} aria-hidden="true" className="shrink-0 text-primary dark:text-emerald-300" />
                    {translate('takeaway.cashOnPickup')}
                  </div>
                  <Button
                    type="submit"
                    className="min-h-12 w-full whitespace-normal"
                    isLoading={order.isPending}
                    disabled={
                      customer.isPending ||
                      customer.isError ||
                      (!recovering && unavailable) ||
                      (!locked && !intakeReady) ||
                      templatePending ||
                      revoke.isPending ||
                      Boolean(!recovering && authConfig.turnstileSiteKey && !captcha)
                    }
                  >
                    {submitted
                      ? translate('takeaway.checkSubmitted')
                      : translate('takeaway.reorderCod')}
                    <ArrowRight size={17} aria-hidden="true" />
                  </Button>
                </form>
              ) : (
                <div className="space-y-3 rounded-2xl border border-border bg-card p-4 shadow-xs sm:p-5">
                  <p className="text-sm text-muted-foreground">{translate('takeaway.reorderCannotSubmit')}</p>
                  <Link to="/order" className={buttonVariants({ className: 'min-h-11' })}>
                    {translate('takeaway.chooseOther')}
                    <ArrowRight size={16} aria-hidden="true" />
                  </Link>
                </div>
              )}
              {!orderId && (
                <Button
                  variant="outline"
                  isLoading={revoke.isPending}
                  disabled={locked || templatePending}
                  onClick={() => {
                    if (!flight.current && window.confirm(translate('takeaway.revokeReorderInfo')))
                      revoke.mutate()
                  }}
                >
                  {translate('takeaway.revokeReorder')}
                </Button>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
