import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Minus, Phone, Plus, RefreshCw, ShoppingBag, Trash2, TriangleAlert, User, X } from 'lucide-react'
import { formatPrice, formatLineAmount } from '@/shared/lib/format'
import { displayLocale } from '@/shared/i18n/index.js'
import { formatStoreDateTime } from '@/shared/lib/store-time.js'
import { ApiErrorAlert } from '@/shared/ui/api-error-alert'
import { errorMessage } from '@/shared/api/client'
import { Button, Dialog, Input, cn } from '@/shared/ui'
import { Turnstile } from '@/features/auth/turnstile'
import { ItemCustomizerModal } from './components/item-customizer-modal'
import { useCartCheckout } from './hooks/use-cart-checkout'
import { OrderTotals } from './order-totals'
import { Pagination } from '@/shared/ui/pagination'
import type { CartCheckoutProps } from './online-orders.types'

export function CartCheckoutDrawer({
  cart, showCartRecommendations, onClose, onUpdateQuantity, onRemoveItem, onAppendItems, onOrderCreated,
}: CartCheckoutProps) {
  const {
    translate,
    customer,
    pickupName,
    setPickupName,
    phoneNumber,
    setPhoneNumber,
    isScheduled,
    setIsScheduled,
    todayStr,
    pickupDate,
    setPickupDate,
    selectedSlotTime,
    setSelectedSlotTime,
    turnstileToken,
    setTurnstileToken,
    captchaAttempt,
    formError,
    setFormError,
    retryWait,
    review,
    setReview,
    extras,
    setExtras,
    customizingItem,
    setCustomizingItem,
    checkingQuote,
    errorRef,
    checkoutCart,
    basketQuote,
    stockBlocked,
    menuBlocked,
    menuPriceChanged,
    stockQuote,
    refreshStock,
    activeQuote,
    voucher,
    subtotal,
    total,
    discountAmount,
    vouchers,
    voucherPage,
    changeVoucherPage,
    voucherId,
    selectVoucher,
    locked,
    recovering,
    availability,
    intakeReady,
    closeDrawer,
    reviewMutation,
    offers,
    recommendations,
    slotsQuery,
    submitMutation,
    handleSubmit,
    turnstileSiteKey,
  } = useCartCheckout({ cart, showCartRecommendations, onClose, onAppendItems, onOrderCreated })
  const cartItemsRef = useRef<HTMLElement>(null)
  const checkoutBusy = submitMutation.isPending || reviewMutation.isPending || checkingQuote
  const reviewingStockFailure = Boolean(review && stockBlocked)

  useEffect(() => {
    if (reviewingStockFailure) cartItemsRef.current?.scrollIntoView({ block: 'start' })
  }, [reviewingStockFailure])

  function editOrder() {
    if (review) {
      if (extras.length) onAppendItems(extras)
      setReview(null)
      setExtras([])
      setTurnstileToken('')
    }
    setFormError(null)
    requestAnimationFrame(() => {
      const section = cartItemsRef.current
      const target = section?.querySelector<HTMLElement>('[data-stock-limited]') ?? section
      target?.scrollIntoView({ block: 'start' })
      target?.focus({ preventScroll: true })
    })
  }

  return (
    <Dialog
      open
      onClose={closeDrawer}
      maxWidth="md"
      showCloseButton={false}
      className="m-0 ml-auto w-full max-w-md h-dvh max-h-dvh rounded-none p-0"
    >
      <div className="w-full h-full min-h-0 bg-card shadow-2xl flex flex-col border-l border-border animate-in slide-in-from-right duration-200">
        {/* Header */}
        <div className="shrink-0 p-4 sm:p-5 border-b border-border flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-muted text-foreground flex items-center justify-center">
              <ShoppingBag className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-foreground">{translate('takeaway.cart')}</h2>
              <p className="text-xs text-muted-foreground">
                {checkoutCart.length} {translate('takeaway.selectedItems')}
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label={translate('takeaway.closeCart')}
            disabled={
              submitMutation.isPending || reviewMutation.isPending || checkingQuote || locked
            }
            onClick={closeDrawer}
            className="h-11 w-11 p-0 rounded-full"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        {/* Scrollable Content */}
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="p-4 sm:p-5 space-y-6 flex-1 min-h-0 overflow-y-auto">
            <section
              className="space-y-2 border-b border-border pb-4 text-sm"
              aria-label={translate('customer.account')}
            >
              {customer.isPending ? (
                <p role="status">{translate('common.loading')}</p>
              ) : customer.isError ? (
                <>
                  <p role="alert">{translate('customer.checkSession')}</p>
                  <Button type="button" variant="outline" onClick={() => void customer.refetch()}>
                    {translate('common.retry')}
                  </Button>
                </>
              ) : customer.data ? (
                <p className="break-words">
                  {translate('customer.checkoutAccount')}{' '}
                  <span className="break-all font-medium">{customer.data.email}</span>
                </p>
              ) : (
                <>
                  <p className="text-muted-foreground">{translate('customer.guestCheckout')}</p>
                  {!review && (
                    <Link
                      to="/customer/sign-in"
                      state={{ returnTo: '/cart' }}
                      className="inline-flex min-h-11 items-center font-medium text-primary underline dark:text-emerald-300"
                    >
                      {translate('wishlist.customerSignIn')}
                    </Link>
                  )}
                </>
              )}
            </section>
            {customer.data && !locked && (
              <section className="space-y-2 border-b border-border pb-4 text-sm">
                <label htmlFor="checkout-voucher" className="block font-medium">
                  {translate('onlineVoucher.checkoutLabel', { defaultValue: 'Voucher' })}
                </label>
                <select
                  id="checkout-voucher"
                  className="min-h-11 w-full min-w-0 rounded-md border border-border bg-input px-3 text-foreground"
                  value={voucherId ?? ''}
                  disabled={Boolean(review) || locked || reviewMutation.isPending || vouchers.isPending || vouchers.isError}
                  onChange={(event) => selectVoucher(event.target.value)}
                >
                  <option value="">{translate('onlineVoucher.checkoutNone', { defaultValue: 'No voucher' })}</option>
                  {voucherId && !vouchers.data?.list.some((voucher) => voucher.id === voucherId) && (
                    <option value={voucherId}>{translate('onlineVoucher.checkoutUnavailable', {
                      defaultValue: 'This voucher cannot be applied. Review your selection before submitting.',
                    })}</option>
                  )}
                  {vouchers.data?.list.map((voucher) => (
                    <option key={voucher.id} value={voucher.id}>
                      {voucher.campaign.name}
                    </option>
                  ))}
                </select>
                {vouchers.data && vouchers.data.totalPages > 1 && <Pagination
                  page={voucherPage} totalPages={vouchers.data.totalPages} onPage={changeVoucherPage}
                  disabled={Boolean(review) || locked || reviewMutation.isPending || vouchers.isFetching}
                />}
                {vouchers.isPending && <p role="status">{translate('common.loading')}</p>}
                {vouchers.isError && (
                  <>
                    <ApiErrorAlert error={vouchers.error} />
                    {!review && <Button type="button" variant="outline" onClick={() => void vouchers.refetch()}>
                      {translate('common.retry')}
                    </Button>}
                  </>
                )}
                {vouchers.isSuccess && !vouchers.data.list.length && (
                  <p className="text-muted-foreground">{translate('onlineVoucher.checkoutEmpty', { defaultValue: 'No available vouchers' })}</p>
                )}
              </section>
            )}
            {/* Cart Items List */}
            <section
              ref={cartItemsRef}
              tabIndex={-1}
              aria-label={translate('takeaway.cart')}
              className="scroll-mt-4 space-y-3 rounded-lg focus-visible:outline-2 focus-visible:outline-primary"
            >
              {stockBlocked && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-3">
                  <div role="alert" className="flex items-start gap-2 text-sm">
                    <TriangleAlert className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden="true" />
                    <div className="space-y-1">
                      <p className="font-semibold">{translate('takeaway.stockTitle')}</p>
                      <p>{translate('takeaway.previewInsufficient')}</p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="ml-6 mt-2"
                    disabled={checkoutBusy || basketQuote.isFetching}
                    onClick={() => void refreshStock()}
                  >
                    <RefreshCw className={cn('size-3.5', basketQuote.isFetching && 'animate-spin motion-reduce:animate-none')} aria-hidden="true" />
                    {translate('takeaway.stockRecheck')}
                  </Button>
                  {basketQuote.isError && <p role="status" className="ml-6 mt-2 text-xs text-muted-foreground">{translate('takeaway.previewUnavailable')}</p>}
                </div>
              )}
              {checkoutCart.map((item, index) => {
                const limit = stockQuote?.items[index]?.maxQuantity
                const limited = stockBlocked && limit !== undefined && limit < item.quantity
                return (
                  <div
                    key={item.id}
                    data-stock-limited={limited ? '' : undefined}
                    tabIndex={limited ? -1 : undefined}
                    className={cn(
                      'scroll-mt-4 space-y-2.5 rounded-lg border bg-muted p-3.5 focus-visible:outline-2 focus-visible:outline-primary',
                      limited ? 'border-amber-500/50' : 'border-border',
                    )}
                  >
                    <div className="flex items-start justify-between gap-2 min-w-0">
                      <div className="min-w-0 flex-1">
                        <h4
                          className="break-words font-semibold text-sm text-foreground line-clamp-2 leading-snug"
                          title={item.menuItem.name}
                        >
                          {item.menuItem.name}
                        </h4>
                        {!locked && item.menuUnavailable && (
                          <p className="mt-1 text-xs font-medium text-destructive">{translate('takeaway.unavailableItem')}</p>
                        )}
                        <p className="text-xs font-semibold text-foreground mt-0.5 tabular-nums">
                          {formatPrice(
                            activeQuote?.items[index]?.unitPrice ?? item.calculatedUnitPrice
                          )}
                        </p>
                        {item.selectedOptionIds.length > 0 && (
                          <p className="break-words text-xs text-muted-foreground line-clamp-2">
                            {item.menuItem.optionGroups
                              .flatMap((group) => group.options)
                              .filter((option) => item.selectedOptionIds.includes(option.id))
                              .map((option) => option.name)
                              .join(', ')}
                          </p>
                        )}
                      </div>
                      {!review && !(limited && limit === 0) && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => onRemoveItem(item.id)}
                          disabled={Boolean(review) || reviewMutation.isPending}
                          aria-label={`${translate('common.delete')} ${item.menuItem.name}`}
                          className="h-11 w-11 p-0 shrink-0 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                          title={translate('takeaway.removeItem')}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>

                    {limited && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-amber-500/10 px-2.5 py-1.5">
                        <p className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                          {translate(limit === 0 ? 'takeaway.stockSoldOut' : 'takeaway.stockQuantity', { count: limit })}
                        </p>
                        {!review && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="min-h-9"
                            disabled={checkoutBusy}
                            onClick={() => limit === 0 ? onRemoveItem(item.id) : onUpdateQuantity(item.id, limit - item.quantity)}
                          >
                            {translate(limit === 0 ? 'takeaway.stockRemove' : 'takeaway.stockReduce', { count: limit })}
                          </Button>
                        )}
                      </div>
                    )}
                    {item.note && (
                      <p className="text-xs text-muted-foreground italic bg-card px-2 py-1 rounded border border-border break-words line-clamp-2">
                        {translate('common.notePrefix')} {item.note}
                      </p>
                    )}

                    <div className="flex items-center justify-between pt-1 gap-2">
                      {!review ? (
                        <div className="flex items-center gap-2 shrink-0">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => onUpdateQuantity(item.id, -1)}
                            disabled={Boolean(review) || reviewMutation.isPending}
                            aria-label={`${translate('common.decreaseQuantity')} ${item.menuItem.name}`}
                            className="h-11 w-11 shrink-0 rounded p-0 bg-card"
                          >
                            <Minus className="h-3 w-3" />
                          </Button>
                          <span className="text-sm font-semibold min-w-5 text-center tabular-nums">
                            {item.quantity}
                          </span>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => onUpdateQuantity(item.id, 1)}
                            disabled={
                              Boolean(review) || reviewMutation.isPending || limited || item.quantity >= 20
                            }
                            aria-label={`${translate('common.increaseQuantity')} ${item.menuItem.name}`}
                            className="h-11 w-11 shrink-0 rounded p-0 bg-card"
                          >
                            <Plus className="h-3 w-3" />
                          </Button>
                        </div>
                      ) : (
                        <span className="text-sm shrink-0">
                          {translate('takeaway.quantityPrefix')} {item.quantity}
                        </span>
                      )}

                      <span className="text-sm font-bold text-foreground tabular-nums shrink-0">
                        {formatLineAmount(
                          activeQuote?.items[index]?.unitPrice ?? item.calculatedUnitPrice,
                          item.quantity
                        )}
                      </span>
                    </div>
                  </div>
                )
              })}
              {!locked && !stockBlocked && basketQuote.isFetching && !basketQuote.data && (
                <p role="status" className="text-xs text-muted-foreground">{translate('takeaway.previewChecking')}</p>
              )}
            </section>

            {!stockBlocked && offers.isError && (
              <p role="status" className="text-sm text-muted-foreground">
                {translate('takeaway.recommendationsUnavailable')}
              </p>
            )}
            {!locked && !stockBlocked &&
              recommendations.some(
                (item) => !checkoutCart.some((line) => line.menuItem.id === item.id)
              ) && (
                <section aria-label={translate('takeaway.addOn')} className="space-y-2">
                  <h4 className="flex items-center gap-2 text-sm font-semibold">
                    {translate('takeaway.addOn')}
                    {offers.data?.source === 'GEMINI' && (
                      <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
                        {translate('takeaway.geminiSource')}
                      </span>
                    )}
                  </h4>
                  {recommendations
                    .filter(
                      (item) => !checkoutCart.some((line) => line.menuItem.id === item.id)
                    )
                    .map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-3 border-b border-border py-2"
                      >
                        <div className="min-w-0">
                          <p className="break-words text-sm font-medium">{item.name}</p>
                          {item.reason?.type === 'CO_PURCHASE' && (
                            <p className="break-words text-xs text-muted-foreground">
                              {translate('recommendation.reason.coPurchase', { item: item.reason.itemName })}
                            </p>
                          )}
                          <p className="text-sm">{formatPrice(item.price)}</p>
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          aria-label={`${translate('common.add')} ${item.name}`}
                          disabled={
                            checkoutBusy ||
                            offers.isFetching ||
                            checkoutCart.length >= 20 ||
                            checkoutCart.reduce((sum, line) => sum + line.quantity, 0) >= 50
                          }
                          onClick={() => setCustomizingItem(item)}
                        >
                          <Plus size={16} aria-hidden="true" />
                          {translate('common.add')}
                        </Button>
                      </div>
                    ))}
                </section>
              )}

            {/* Customer form */}
            {!review && (
              <fieldset
                disabled={reviewMutation.isPending}
                className="pt-4 border-t border-border space-y-4 min-w-0"
              >
                <h3 className="text-sm font-bold text-foreground">
                  {translate('takeaway.pickupDetails')}
                </h3>

                <div>
                  <label className="block text-xs font-semibold text-foreground mb-1.5">
                    <span id="pickup-name-label">{translate('common.recipient')}</span>{' '}
                    <span className="text-destructive">*</span>
                  </label>
                  <div className="relative">
                    <Input
                      type="text"
                      aria-labelledby="pickup-name-label"
                      autoComplete="name"
                      minLength={2}
                      maxLength={80}
                      required
                      placeholder={translate('takeaway.recipientExample')}
                      value={pickupName}
                      onChange={(e) => setPickupName(e.target.value)}
                      className="min-h-11 border-border bg-input pl-9 text-foreground"
                    />
                    <User className="h-4 w-4 text-muted-foreground absolute left-3 top-3 pointer-events-none" />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-foreground mb-1.5">
                    <span id="pickup-phone-label">{translate('common.phone')}</span>{' '}
                    <span className="text-destructive">*</span>
                  </label>
                  <div className="relative">
                    <Input
                      type="tel"
                      aria-labelledby="pickup-phone-label"
                      autoComplete="tel"
                      required
                      placeholder="VD: 0901234567"
                      value={phoneNumber}
                      onChange={(e) => setPhoneNumber(e.target.value)}
                      className="min-h-11 border-border bg-input pl-9 text-foreground"
                    />
                    <Phone className="h-4 w-4 text-muted-foreground absolute left-3 top-3 pointer-events-none" />
                  </div>
                </div>

                {/* Pickup timing toggle */}
                {availability.isError && (
                  <p role="alert" className="text-sm text-destructive">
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
                {availability.data && !availability.data.acceptingOrders && (
                  <p role="status" className="text-sm">
                    {translate('takeaway.intakePaused')}
                    {availability.data.reason && (
                      <span className="block break-words">{availability.data.reason}</span>
                    )}
                  </p>
                )}
                {availability.data?.acceptingOrders && !availability.data.acceptingAsap && (
                  <p role="status" className="text-sm">
                    {translate('takeaway.asapClosed', {
                      open: availability.data.asapOpenLocal,
                      close: availability.data.asapCloseLocal,
                    })}
                  </p>
                )}
                <div>
                  <label className="block text-xs font-semibold text-foreground mb-1.5">
                    {translate('takeaway.pickupTime')}
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      type="button"
                      variant={!isScheduled ? 'default' : 'outline'}
                      size="sm"
                      disabled={availability.data?.acceptingAsap === false}
                      onClick={() => {
                        setIsScheduled(false)
                        setSelectedSlotTime('')
                      }}
                      className="min-h-11 text-xs"
                    >
                      {translate('takeaway.asap')}
                    </Button>
                    <Button
                      type="button"
                      variant={isScheduled ? 'default' : 'outline'}
                      size="sm"
                      onClick={() => setIsScheduled(true)}
                      className="min-h-11 text-xs"
                    >
                      {translate('takeaway.schedule')}
                    </Button>
                  </div>
                </div>

                {/* Slot selector when scheduled */}
                {isScheduled && (
                  <div className="p-3.5 bg-muted border border-border rounded-lg space-y-3">
                    <div>
                      <label
                        htmlFor="pickup-date"
                        className="text-xs font-semibold text-foreground block mb-1"
                      >
                        {translate('takeaway.pickupDate')}
                      </label>
                      <input
                        type="date"
                        id="pickup-date"
                        value={pickupDate}
                        min={todayStr}
                        onChange={(e) => {
                          setPickupDate(e.target.value)
                          setSelectedSlotTime('')
                        }}
                        className="w-full min-h-11 text-sm p-2 rounded-lg border border-border bg-card text-foreground"
                      />
                    </div>

                    {slotsQuery.isLoading && (
                      <p className="text-xs text-muted-foreground">
                        {translate('takeaway.checkingSlots')}
                      </p>
                    )}

                    {slotsQuery.data && !slotsQuery.data.enabled && (
                      <p className="text-xs text-destructive">
                        {translate('takeaway.scheduledDisabled')}
                      </p>
                    )}

                    {slotsQuery.data && slotsQuery.data.enabled && (
                      <div>
                        <span className="text-xs font-semibold text-foreground block mb-2">
                          {translate('takeaway.availableSlots')}
                        </span>
                        {slotsQuery.data.slots.length === 0 ? (
                          <p className="text-xs text-muted-foreground">
                            {translate('takeaway.noSlots')}
                          </p>
                        ) : (
                          <div className="grid grid-cols-3 gap-1.5 max-h-36 overflow-y-auto">
                            {slotsQuery.data.slots.map((slot) => {
                              const timeStr = new Date(slot.pickupAt).toLocaleTimeString(
                                displayLocale(),
                                {
                                  timeZone: 'Asia/Ho_Chi_Minh',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                }
                              )
                              const isSelected = selectedSlotTime === slot.pickupAt
                              const isFull = slot.remaining <= 0
                              return (
                                <button
                                  key={slot.pickupAt}
                                  type="button"
                                  aria-pressed={isSelected}
                                  disabled={isFull}
                                  onClick={() => setSelectedSlotTime(slot.pickupAt)}
                                  className={cn(
                                    'p-2 rounded-lg text-xs font-semibold flex flex-col items-center gap-0.5 border transition-all',
                                    isSelected
                                      ? 'bg-brand-800 text-white border-brand-800 shadow-xs'
                                      : isFull
                                        ? 'bg-muted text-muted-foreground border-border cursor-not-allowed'
                                        : 'bg-card text-foreground border-border hover:border-primary'
                                  )}
                                >
                                  <span>{timeStr}</span>
                                  <span className="text-[10px] font-normal opacity-85">
                                    {isFull
                                      ? translate('takeaway.full')
                                      : translate('takeaway.remainingSlots', {
                                          count: slot.remaining,
                                        })}
                                  </span>
                                </button>
                              )
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </fieldset>
            )}

            {review && (
              <section
                className="space-y-2 border-t border-border pt-4"
                aria-label={translate('takeaway.pickupDetails')}
              >
                <h3 className="text-sm font-semibold">{translate('takeaway.pickupDetails')}</h3>
                <dl className="space-y-2 text-sm">
                  <div>
                    <dt className="text-muted-foreground">{translate('common.recipient')}</dt>
                    <dd className="break-words font-medium">{review.payload.pickupName}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">{translate('common.phone')}</dt>
                    <dd>{review.payload.phoneNumber}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">{translate('takeaway.pickupTime')}</dt>
                    <dd>
                      {review.payload.pickupAt
                        ? formatStoreDateTime(review.payload.pickupAt)
                        : translate('takeaway.asap')}
                    </dd>
                  </div>
                </dl>
              </section>
            )}

            {review && !stockBlocked && (
              <section
                aria-label={translate('takeaway.review')}
                className="space-y-3 border-t border-border pt-4"
              >
                <h3 className="text-base font-semibold">{translate('takeaway.review')}</h3>
                {extras.length > 0 && !locked && (
                  <div className="flex flex-wrap gap-2">
                    {extras.map((item) => (
                      <Button
                        key={item.id}
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={submitMutation.isPending || checkingQuote}
                        onClick={() =>
                          setExtras((previous) => previous.filter((line) => line.id !== item.id))
                        }
                      >
                        <X size={16} aria-hidden="true" />
                        {translate('common.remove')} {item.menuItem.name}
                      </Button>
                    ))}
                  </div>
                )}
                {!locked && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={submitMutation.isPending || checkingQuote}
                    onClick={editOrder}
                  >
                    <ArrowLeft size={16} aria-hidden="true" />
                    {translate('takeaway.edit')}
                  </Button>
                )}
                {locked && !submitMutation.isPending && (
                  <p role="status" className="text-sm">
                    {translate('takeaway.uncertain')}
                  </p>
                )}
              </section>
            )}

            {turnstileSiteKey && review && !stockBlocked && (
              <div className="pt-2">
                <Turnstile
                  key={captchaAttempt}
                  siteKey={turnstileSiteKey}
                  action="online_order"
                  onToken={setTurnstileToken}
                />
              </div>
            )}
            {import.meta.env.PROD && !turnstileSiteKey && !recovering && !stockBlocked && (
              <p role="alert" className="text-sm text-destructive">
                {translate('auth.verificationUnavailable')}
              </p>
            )}

            {formError != null && (
              <div tabIndex={-1} ref={errorRef}>
                <ApiErrorAlert error={formError} />
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="shrink-0 p-4 sm:p-5 border-t border-border bg-muted mt-auto space-y-3">
            {review?.payload.voucherId && !activeQuote ? (
              <p role="status" className="text-sm">{translate('onlineVoucher.requote', {
                defaultValue: 'Review the updated voucher total before submitting.',
              })}</p>
            ) : review && voucher ? (
              <OrderTotals quotedSubtotal={subtotal} discountAmount={discountAmount}
                quotedTotal={total} voucher={voucher} />
            ) : <div className="flex items-baseline justify-between">
              <span className="text-sm text-muted-foreground">
                {translate('takeaway.quotedTotal')}
              </span>
              <span className="text-xl font-bold text-foreground">
                {formatPrice(total)}
              </span>
            </div>}

            {menuPriceChanged && (
              <p role="status" className="text-sm text-muted-foreground">{translate('takeaway.refreshVoucherPrice')}</p>
            )}
            {stockBlocked || (menuBlocked && review) ? (
              <Button type="button" size="lg" className="w-full font-bold" disabled={checkoutBusy} onClick={editOrder}>
                <ArrowLeft size={16} aria-hidden="true" />
                {translate('takeaway.stockEdit')}
              </Button>
            ) : <Button
              type="submit"
              size="lg"
              className="w-full font-bold"
              disabled={
                retryWait > 0 ||
                menuBlocked ||
                customer.isPending ||
                customer.isError ||
                submitMutation.isPending ||
                checkingQuote ||
                reviewMutation.isPending ||
                (!locked && !intakeReady) ||
                cart.length === 0 ||
                Boolean(review && !recovering && turnstileSiteKey && !turnstileToken) ||
                Boolean(review && !recovering && import.meta.env.PROD && !turnstileSiteKey)
              }
              isLoading={submitMutation.isPending || reviewMutation.isPending || checkingQuote}
            >
              <ArrowRight size={16} aria-hidden="true" />
              {review
                ? recovering
                  ? translate('takeaway.checkSubmitted')
                  : locked
                    ? translate('takeaway.resend')
                    : translate('takeaway.submit')
                : translate('takeaway.review')}
            </Button>}
            {!stockBlocked && <p className="text-center text-[11px] text-muted-foreground">
              {translate('takeaway.cashInfo')}
            </p>}
          </div>
        </form>
        {customizingItem && (
          <ItemCustomizerModal
            item={customizingItem}
            onClose={() => setCustomizingItem(null)}
            onConfirm={(item) => {
              if (
                checkoutCart.length >= 20 ||
                checkoutCart.reduce((sum, line) => sum + line.quantity, 0) + item.quantity > 50
              ) {
                setFormError(translate('takeaway.limits'))
                setCustomizingItem(null)
                return
              }
              if (review) setExtras((previous) => [...previous, item])
              else onAppendItems([item])
              setCustomizingItem(null)
            }}
          />
        )}
      </div>
    </Dialog>
  )
}
