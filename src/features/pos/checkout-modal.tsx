import { formatPrice } from '@/shared/lib/format'
import { moneySchema } from '@/shared/api/money'
import { decimalAmount, minorAmount } from '@/shared/lib/money'
import { useTranslation } from 'react-i18next'
import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useOutletContext } from 'react-router-dom'
import type { Session } from '../auth/session'
import { PaymentGatewayPanel } from '@/features/invoices/payment-gateway-panel'
import { CheckoutReceipt } from '@/features/printing/checkout-receipt'
import { PrecheckPrint } from '@/features/printing/precheck-print'
import { ShiftRequiredLink } from '@/features/cashier-shifts/shift-required-link'
import { Banknote, CheckCircle2, CreditCard, DollarSign, QrCode } from 'lucide-react'
import { ApiError, errorMessage } from '../../shared/api/client'
import { useRetryAfter } from '../../shared/api/use-retry-after'
import { ApiErrorAlert } from '../../shared/ui/api-error-alert'
import {
  checkoutInvoice,
  checkoutInputSchema,
  quoteInvoice,
  type Invoice,
  type SessionItem,
} from './pos.api'
import {
  pendingIntentKey,
  readPendingIntent,
  writePendingIntent,
  isPendingIntentExpired,
} from '../../shared/api/pending-intent'
import { WorkflowPermissions } from '@/shared/auth/workflow-permissions'
import { getActivePromotions, promotionKeys } from '../promotions/promotions.api'
import { OrderOptions } from '../../shared/ui/order-options'
import { createUnpaidInvoice, getInvoices } from '../invoices/invoices.api'
import {
  Dialog,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '../../shared/ui/dialog'
import { Button } from '../../shared/ui/button'
import { Input } from '../../shared/ui/input'
import { Badge } from '../../shared/ui/badge'
import { cn } from '../../shared/ui/utils'

export function CheckoutModal({
  sessionId,
  totalAmount,
  items = [],
  onClose,
  onCompleted,
  onReviewRequired,
}: {
  sessionId: string
  totalAmount: string
  items?: SessionItem[]
  onClose: () => void
  onCompleted: (invoice: Invoice) => void
  onReviewRequired: () => void
}) {
  const { t: translate } = useTranslation()
  const [billableItems] = useState(items)
  const [selectedIds, setSelectedIds] = useState(() => items.map((item) => item.id))
  const [promotionId, setPromotionId] = useState('')
  const { employee, access } = useOutletContext<Session>()
  const [pending, setPending] = useState(false)
  const [activeInvoiceId, setActiveInvoiceId] = useState<string | null>(null)
  const recoveryKey = pendingIntentKey(employee.id, `invoice.checkout:${sessionId}`)
  const [recovery] = useState(() => {
    try { return { intent: readPendingIntent(recoveryKey, checkoutInputSchema), error: false } }
    catch { return { intent: null, error: true } }
  })
  const [submittedDirect, setSubmittedDirect] = useState(recovery.intent)
  const [reviewRequired, setReviewRequired] = useState(false)
  const [digitalUncertain, setDigitalUncertain] = useState(false)
  const [gatewayLocked, setGatewayLocked] = useState(false)
  const paymentLocked =
    recovery.error ||
    pending ||
    Boolean(activeInvoiceId) ||
    Boolean(submittedDirect) ||
    digitalUncertain ||
    gatewayLocked
  const quote = useQuery({
    queryKey: ['private', employee.id, 'pos-quote', sessionId, selectedIds, promotionId],
    queryFn: () =>
      quoteInvoice({
        orderSessionId: sessionId,
        orderItemIds: selectedIds,
        promotionId: promotionId || null,
      }),
    enabled: selectedIds.length > 0 && !paymentLocked && !reviewRequired,
    retry: false,
    staleTime: 0,
  })
  const promotions = useQuery({
    queryKey: promotionKeys.active(employee.id),
    queryFn: ({ signal }) => getActivePromotions({}, signal),
    enabled: access.has('/promotions_read') && !paymentLocked,
    retry: false,
    staleTime: 0,
  })
  const promotionAvailable =
    !promotionId ||
    (promotions.isSuccess &&
      !promotions.isFetching &&
      access.has('/promotions_read') &&
      promotions.data.list.some((promotion) => promotion.id === promotionId))
  const payableTotal =
    submittedDirect?.payload.expectedTotal ?? quote.data?.totalAmount ?? totalAmount
  const quoteReady =
    promotionAvailable &&
    (!billableItems.length || selectedIds.length > 0) &&
    !reviewRequired &&
    quote.isSuccess &&
    !quote.isFetching
  const totalMinor = minorAmount(payableTotal)
  const canDirect = access.hasAll(...WorkflowPermissions.manualCheckout)
  const [method, setMethod] = useState<'CASH' | 'CARD' | 'DIGITAL'>(
    submittedDirect?.payload.paymentMethod ?? (canDirect ? 'CASH' : 'DIGITAL')
  )
  const [tendered, setTendered] = useState(() => (submittedDirect?.payload.amountTendered ?? totalAmount).replace(/\.00$/, ''))
  const [error, setError] = useState<unknown>(null)
  const retryWait = useRetryAfter(error)
  const [shiftRequired, setShiftRequired] = useState(false)
  const [invoice, setInvoice] = useState<Invoice | null>(null)

  const canDigital = access.hasAll(...WorkflowPermissions.digitalCheckout)
  const flight = useRef(false)
  const completed = useRef(false)
  const parsedTendered = moneySchema.safeParse(tendered.trim())
  const tenderedMinor = parsedTendered.success ? minorAmount(parsedTendered.data) : null
  const tenderedEnough = tenderedMinor !== null && tenderedMinor >= totalMinor
  const change = tenderedEnough ? tenderedMinor - totalMinor : 0n
  const totalConfirmed = quoteReady || Boolean(submittedDirect)
  const cashShort = totalConfirmed && tenderedMinor !== null && !tenderedEnough
  const quickDenominations = [
    totalMinor,
    ((totalMinor + 4_999_999n) / 5_000_000n) * 5_000_000n,
    ((totalMinor + 9_999_999n) / 10_000_000n) * 10_000_000n,
    20_000_000n,
    50_000_000n,
  ].filter((val, idx, arr) => val >= totalMinor && arr.indexOf(val) === idx)

  async function handleDirectCheckout(payMethod: 'CASH' | 'CARD') {
    if (recovery.error || retryWait || flight.current || !canDirect || (!submittedDirect && !quoteReady)) return
    if (submittedDirect && isPendingIntentExpired(submittedDirect)) {
      setError(translate('pos.checkoutExpired'))
      return
    }
    if (!submittedDirect && payMethod === 'CASH' && !tenderedEnough) {
      setError(translate('pos.insufficientCash'))
      return
    }
    const intent = submittedDirect ?? {
      createdAt: Date.now(),
      idempotencyKey: crypto.randomUUID(),
      payload: {
        orderSessionId: sessionId,
        paymentMethod: payMethod,
        orderItemIds: billableItems.length ? selectedIds : undefined,
        promotionId: promotionId || null,
        amountTendered: payMethod === 'CASH' ? tendered.trim() : payableTotal,
        closeSessionAfterPayment: true,
        quoteFingerprint: quote.data!.quoteFingerprint,
        expectedTotal: payableTotal,
      },
    }
    flight.current = true
    setError(null)
    setShiftRequired(false)
    setPending(true)
    let saved = false
    try {
      const sending = { ...intent, uncertain: true }
      writePendingIntent(recoveryKey, sending)
      saved = true
      setSubmittedDirect(sending)
      const result = await checkoutInvoice({
        ...intent.payload,
        idempotencyKey: intent.idempotencyKey,
      })
      sessionStorage.removeItem(recoveryKey)
      setSubmittedDirect(null)
      setInvoice(result)
      completed.current = true
      onCompleted(result)
    } catch (err) {
      setShiftRequired(err instanceof ApiError && err.code === 'CASHIER_SHIFT_REQUIRED')
      setError(err)
      if (!saved) return
      if (
        err instanceof ApiError &&
        err.status >= 400 &&
        err.status < 500 &&
        err.status !== 408 &&
        err.status !== 429 &&
        !submittedDirect?.uncertain
      ) {
        sessionStorage.removeItem(recoveryKey)
        setSubmittedDirect(null)
        if (err.code === 'INVOICE_QUOTE_CHANGED') {
          setReviewRequired(true)
          onReviewRequired()
        }
      } else {
        const uncertain = { ...intent, uncertain: true }
        setSubmittedDirect(uncertain)
      }
    } finally {
      flight.current = false
      setPending(false)
    }
  }

  async function handlePrepareDigitalPayment() {
    if (recovery.error || retryWait || flight.current || !canDigital || (!digitalUncertain && !quoteReady)) return
    flight.current = true
    setError(null)
    setPending(true)
    try {
      const existing = await getInvoices({
        orderSessionId: sessionId,
        paymentStatus: 'UNPAID',
        itemPerPage: 100,
      })
      const matching = billableItems.length
        ? existing.list.find(
            (candidate) =>
              (candidate.promotionId ?? null) === (promotionId || null) &&
              candidate.orderItems.length === selectedIds.length &&
              candidate.orderItems.every((item) => selectedIds.includes(item.id))
          )
        : existing.list[0]
      if (!matching) setDigitalUncertain(true)
      const unpaid =
        matching ??
        (await createUnpaidInvoice(sessionId, {
          orderItemIds: billableItems.length ? selectedIds : undefined,
          promotionId: promotionId || null,
          quoteFingerprint: quote.data?.quoteFingerprint,
          expectedTotal: payableTotal,
        }))
      setDigitalUncertain(false)
      if (unpaid.paymentStatus === 'PAID') {
        setInvoice(unpaid)
        completed.current = true
        onCompleted(unpaid)
      } else if (unpaid.paymentStatus === 'UNPAID') setActiveInvoiceId(unpaid.id)
      else setError(translate('pos.invoiceChanged'))
    } catch (err) {
      setError(err)
      if (
        err instanceof ApiError &&
        err.status >= 400 &&
        err.status < 500 &&
        err.status !== 408 &&
        err.status !== 429
      ) {
        setDigitalUncertain(false)
        if (err.code === 'INVOICE_QUOTE_CHANGED') {
          setReviewRequired(true)
          onReviewRequired()
        }
      }
    } finally {
      flight.current = false
      setPending(false)
    }
  }

  if (recovery.error) {
    return (
      <Dialog open onClose={onClose}>
        <DialogHeader><DialogTitle>{translate('pos.recoverCheckout')}</DialogTitle></DialogHeader>
        <p role="alert" className="text-sm text-destructive">{translate('pos.recoveryUnreadable')}</p>
        <DialogFooter><Button variant="outline" onClick={onClose}>{translate('common.back')}</Button></DialogFooter>
      </Dialog>
    )
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !flight.current && !submittedDirect && !digitalUncertain && !gatewayLocked)
          onClose()
      }}
      maxWidth={invoice ? 'sm' : 'xl'}
      className={cn(
        'rounded-2xl',
        invoice ? 'p-4 sm:p-6' : 'overflow-hidden p-0 open:flex open:flex-col',
      )}
    >
      {invoice ? (
        <div className="py-2 text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 ring-8 ring-emerald-50/50">
            <CheckCircle2 className="h-8 w-8" />
          </div>
          <DialogTitle className="text-center text-xl font-bold text-primary">
            {translate('pos.paymentSuccess')}
          </DialogTitle>
          <DialogDescription className="mt-1 text-center text-sm text-muted-foreground">
            {translate('pos.invoiceNumber')}{' '}
            <strong className="text-foreground">{invoice.invoiceNumber}</strong>
          </DialogDescription>

          <div className="my-5 rounded-lg border border-border bg-muted/40 p-4 text-left text-sm space-y-2.5">
            <div className="flex justify-between text-muted-foreground">
              <span>{translate('pos.paymentMethod')}</span>
              <Badge variant="secondary" className="font-bold">
                {invoice.paymentMethod === 'CASH'
                  ? translate('pos.cash')
                  : invoice.paymentMethod === 'CARD'
                    ? translate('pos.card')
                    : translate('pos.bankTransfer')}
              </Badge>
            </div>
            <div className="flex justify-between text-muted-foreground">
              <span>{translate('pos.paymentTotal')}</span>
              <strong className="text-foreground">{formatPrice(invoice.totalAmount)}</strong>
            </div>
            {invoice.paymentMethod === 'CASH' && (
              <>
                <div className="flex justify-between text-muted-foreground">
                  <span>{translate('pos.cashReceived')}</span>
                  <span className="font-medium text-foreground">
                    {invoice.amountTendered
                      ? formatPrice(invoice.amountTendered)
                      : translate('common.undetermined')}
                  </span>
                </div>
                <div className="flex justify-between border-t border-dashed border-border pt-2.5 text-base font-bold text-primary">
                  <span>{translate('pos.change')}</span>
                  <span>
                    {invoice.changeAmount
                      ? formatPrice(invoice.changeAmount)
                      : translate('common.undetermined')}
                  </span>
                </div>
              </>
            )}
          </div>

          <CheckoutReceipt invoiceId={invoice.id} />
          <DialogFooter>
            <Button className="w-full cursor-pointer font-bold" onClick={onClose}>
              {translate('pos.finishClose')}
            </Button>
          </DialogFooter>
        </div>
      ) : (
        <>
          <div className="min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-3 text-xl font-bold text-foreground">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary dark:text-emerald-300">
                <Banknote className="size-5" aria-hidden="true" />
              </span>
              {translate('pos.checkoutHeading')}
            </DialogTitle>
          </DialogHeader>

          {error != null && (
            <div className="mt-3">
              <ApiErrorAlert error={error} />
            </div>
          )}

          {shiftRequired && <ShiftRequiredLink />}
          {submittedDirect && (
            <p role="status" className="mt-3 text-sm text-muted-foreground">
              {translate(
                isPendingIntentExpired(submittedDirect)
                  ? 'pos.checkoutExpired'
                  : 'pos.checkoutRecovering'
              )}
            </p>
          )}
          {reviewRequired && (
            <Button type="button" variant="outline" className="mt-3" onClick={onClose}>
              {translate('pos.reviewOrder')}
            </Button>
          )}

          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
            <div className="min-w-0 space-y-4 rounded-2xl border border-border bg-muted/20 p-3.5 sm:p-4">
              <PrecheckPrint
                input={{
                  orderSessionId: sessionId,
                  orderItemIds: billableItems.length ? selectedIds : undefined,
                  promotionId: promotionId || null,
                }}
                disabled={paymentLocked || !quoteReady}
              />

            {billableItems.length > 0 && (
              <fieldset
                disabled={
                  pending || Boolean(activeInvoiceId) || Boolean(submittedDirect) || digitalUncertain
                }
                className="min-w-0 space-y-3"
              >
                <legend className="text-sm font-medium">{translate('pos.invoiceItems')}</legend>
                <div className="max-h-44 divide-y divide-border overflow-y-auto rounded-lg border border-border bg-card px-3">
                  {billableItems.map((item) => (
                    <label key={item.id} className="flex items-start gap-2 py-2 text-sm">
                      <input
                        className="mt-0.5 size-4 shrink-0 accent-primary"
                        type="checkbox"
                        checked={selectedIds.includes(item.id)}
                        onChange={(event) =>
                          setSelectedIds((ids) =>
                            event.target.checked
                              ? [...ids, item.id]
                              : ids.filter((id) => id !== item.id)
                          )
                        }
                      />
                      <span className="min-w-0 flex-1 break-words">
                        {item.quantity} × {item.menuItem.name}
                        <OrderOptions options={item.selectedOptions} />
                      </span>
                    </label>
                  ))}
                </div>
                {access.has('/promotions_read') && (
                  <label className="block text-sm">
                    {translate('nav.promotions')}
                    <select
                      aria-label={translate('nav.promotions')}
                      className="mt-1.5 h-11 w-full rounded-lg border border-input bg-card px-3"
                      value={promotionId}
                      disabled={!promotions.isSuccess}
                      onChange={(event) => setPromotionId(event.target.value)}
                    >
                      <option value="">{translate('pos.noPromotion')}</option>
                      {promotionId &&
                        !promotions.data?.list.some((promotion) => promotion.id === promotionId) && (
                          <option value={promotionId}>{translate('pos.promotionUnconfirmed')}</option>
                        )}
                      {promotions.data?.list.map((promotion) => (
                        <option key={promotion.id} value={promotion.id}>
                          {promotion.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {promotionId && !promotions.isFetching && !promotionAvailable && (
                  <div role="alert" className="space-y-2 text-sm text-destructive">
                    <p>{translate('pos.promotionUnknown')}</p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setPromotionId('')}
                    >
                      {translate('pos.removePromotion')}
                    </Button>
                  </div>
                )}
                {promotions.isError && (
                  <p role="alert" className="text-sm text-destructive">
                    {errorMessage(promotions.error)}{' '}
                    <button type="button" onClick={() => void promotions.refetch()}>
                      {translate('common.retry')}
                    </button>
                  </p>
                )}
                {quote.isFetching && (
                  <p role="status" className="text-sm">
                    {translate('pos.loadingQuote')}
                  </p>
                )}
                {quote.isError && (
                  <p role="alert" className="text-sm text-destructive">
                    {errorMessage(quote.error)}{' '}
                    <button type="button" onClick={() => void quote.refetch()}>
                      {translate('pos.retryQuote')}
                    </button>
                  </p>
                )}
                {quote.data && (
                  <p className="border-t border-border pt-3 text-sm text-muted-foreground tabular-nums">
                    {translate('pos.discount')} {formatPrice(quote.data.discountAmount)}
                  </p>
                )}
              </fieldset>
            )}
            </div>

            <div className="min-w-0 space-y-4 rounded-2xl border border-border bg-card p-3.5 sm:p-4">
            {/* Tổng tiền cần thanh toán */}
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl bg-primary/10 px-4 py-3 text-primary dark:text-emerald-300">
              <span className="text-sm font-semibold">{translate('pos.paymentTotal')}</span>
              <span className="text-2xl font-bold tabular-nums">
                {totalConfirmed ? formatPrice(payableTotal) : '—'}
              </span>
            </div>

            {/* Bộ chọn phương thức thanh toán */}
            <div role="group" aria-label={translate('pos.paymentMethod')} className="grid grid-cols-3 gap-1.5 rounded-xl bg-muted/40 p-1.5">
              <button
                type="button"
                aria-pressed={method === 'CASH'}
                onClick={() => {
                  setMethod('CASH')
                }}
                disabled={
                  !canDirect ||
                  pending ||
                  Boolean(activeInvoiceId) ||
                  Boolean(submittedDirect) ||
                  digitalUncertain
                }
                className={cn(
                  'flex min-h-12 min-w-0 flex-col items-center justify-center gap-1 rounded-lg border px-1 py-1.5 text-center text-xs font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 sm:flex-row sm:gap-1.5',
                  method === 'CASH'
                    ? 'border-primary bg-primary/10 text-primary shadow-xs ring-1 ring-primary'
                    : 'border-border bg-card text-muted-foreground hover:bg-muted'
                )}
              >
                <DollarSign className="size-4 shrink-0" aria-hidden="true" />
                {translate('pos.cash')}
              </button>

              <button
                type="button"
                aria-pressed={method === 'CARD'}
                onClick={() => {
                  setMethod('CARD')
                }}
                disabled={
                  !canDirect ||
                  pending ||
                  Boolean(activeInvoiceId) ||
                  Boolean(submittedDirect) ||
                  digitalUncertain
                }
                className={cn(
                  'flex min-h-12 min-w-0 flex-col items-center justify-center gap-1 rounded-lg border px-1 py-1.5 text-center text-xs font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 sm:flex-row sm:gap-1.5',
                  method === 'CARD'
                    ? 'border-primary bg-primary/10 text-primary shadow-xs ring-1 ring-primary'
                    : 'border-border bg-card text-muted-foreground hover:bg-muted'
                )}
              >
                <CreditCard className="size-4 shrink-0" aria-hidden="true" />
                {translate('pos.swipeCard')}
              </button>

              <button
                type="button"
                aria-pressed={method === 'DIGITAL'}
                onClick={() => setMethod('DIGITAL')}
                disabled={!canDigital || pending || Boolean(submittedDirect) || digitalUncertain}
                className={cn(
                  'flex min-h-12 min-w-0 flex-col items-center justify-center gap-1 rounded-lg border px-1 py-1.5 text-center text-xs font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 sm:flex-row sm:gap-1.5',
                  method === 'DIGITAL'
                    ? 'border-primary bg-primary/10 text-primary shadow-xs ring-1 ring-primary'
                    : 'border-border bg-card text-muted-foreground hover:bg-muted'
                )}
              >
                <QrCode className="size-4 shrink-0" aria-hidden="true" />
                {translate('pos.qr')}
              </button>
            </div>

            {/* Nội dung Tab 1: Tiền mặt */}
            {method === 'CASH' && (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="amountTenderedInput"
                    className="block text-sm font-semibold text-foreground"
                  >
                    {translate('pos.cashInput')}
                  </label>
                  <Input
                    id="amountTenderedInput"
                    type="number"
                    inputMode="decimal"
                    min={payableTotal}
                    step="0.01"
                    value={tendered}
                    disabled={pending || Boolean(submittedDirect)}
                    onChange={(e) => setTendered(e.target.value)}
                    className="h-12 text-xl font-semibold tabular-nums"
                    required
                  />
                </div>

                <div role="group" aria-label={translate('pos.quickCash')} className="flex flex-wrap gap-2">
                  {quickDenominations.map((val) => {
                    const isExact = val === totalMinor
                    const isSelected = tenderedMinor === val
                    const amount = decimalAmount(val)
                    return (
                      <Button
                        key={String(val)}
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-pressed={isSelected}
                        onClick={() => setTendered(amount.replace(/\.00$/, ''))}
                        disabled={pending || Boolean(submittedDirect) || !totalConfirmed}
                        className={cn(
                          'min-h-10 whitespace-normal tabular-nums',
                          isSelected && 'border-primary bg-primary/10 font-semibold text-primary dark:text-emerald-300'
                        )}
                      >
                        {isExact
                          ? translate('pos.exactCash', { amount: formatPrice(amount) })
                          : formatPrice(amount)}
                      </Button>
                    )
                  })}
                </div>

                <div
                  role="status"
                  aria-atomic="true"
                  className={cn(
                    'flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl border px-4 py-3',
                    cashShort ? 'border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-300'
                      : totalConfirmed && change > 0n ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
                        : 'border-border bg-muted/30 text-foreground'
                  )}
                >
                  <span className="text-sm font-medium">{translate(cashShort ? 'pos.cashShort' : 'pos.cashChange')}</span>
                  <strong className="text-2xl tabular-nums">
                    {!totalConfirmed || tenderedMinor === null ? '—'
                      : formatPrice(decimalAmount(cashShort ? totalMinor - tenderedMinor : change))}
                  </strong>
                </div>
              </div>
            )}

            {/* Nội dung Tab 2: Quẹt thẻ POS */}
            {method === 'CARD' && (
              <div className="my-5 rounded-xl border border-border bg-muted/20 p-4 text-center space-y-2">
                <CreditCard className="mx-auto h-8 w-8 text-primary" />
                <p className="text-sm font-semibold text-foreground">
                  {translate('pos.bankTerminal')}
                </p>
                <p className="text-xs text-muted-foreground">{translate('pos.cardConfirmInfo')}</p>
              </div>
            )}

            {method === 'DIGITAL' && (
              <div className="mt-4 space-y-4">
                {activeInvoiceId ? (
                  <PaymentGatewayPanel
                    invoiceId={activeInvoiceId}
                    onLockChange={setGatewayLocked}
                    onPaid={(paid) => {
                      if (completed.current) return
                      completed.current = true
                      setInvoice(paid)
                      onCompleted(paid)
                    }}
                  />
                ) : (
                  <Button
                    type="button"
                    onClick={() => void handlePrepareDigitalPayment()}
                    isLoading={pending}
                    disabled={retryWait > 0 || (!quoteReady && !digitalUncertain)}
                    className="w-full"
                  >
                    <QrCode size={16} aria-hidden="true" />
                    {translate('pos.reviewBeforeQr')}
                  </Button>
                )}
              </div>
            )}
            </div>
          </div>

          </div>

          <DialogFooter className="mt-0 shrink-0 px-4 py-3 sm:px-6">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={pending || Boolean(submittedDirect) || digitalUncertain || gatewayLocked}
              className="min-h-11 sm:flex-none"
            >
              {translate('common.cancel')}
            </Button>

            {method === 'CASH' && (
              <Button
                type="button"
                onClick={() => void handleDirectCheckout('CASH')}
                isLoading={pending}
                disabled={
                  retryWait > 0 ||
                  !canDirect ||
                  pending ||
                  (!submittedDirect && (!quoteReady || !tenderedEnough))
                }
                className="min-h-11 whitespace-normal font-semibold sm:min-w-56"
              >
                {submittedDirect ? translate('pos.reviewCash') : translate('pos.confirmCash')}
              </Button>
            )}

            {method === 'CARD' && (
              <Button
                type="button"
                onClick={() => void handleDirectCheckout('CARD')}
                isLoading={pending}
                disabled={
                  retryWait > 0 || !canDirect || pending || (!submittedDirect && !quoteReady)
                }
                className="min-h-11 whitespace-normal font-semibold sm:min-w-56"
              >
                {submittedDirect ? translate('pos.reviewCard') : translate('pos.confirmCard')}
              </Button>
            )}
          </DialogFooter>
        </>
      )}
    </Dialog>
  )
}
