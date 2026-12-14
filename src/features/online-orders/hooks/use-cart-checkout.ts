import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRetryAfter } from '@/shared/api/use-retry-after'
import { ApiError } from '@/shared/api/client'
import { minorAmount } from '@/shared/lib/money'
import { isValidPhone, normalizePhone } from '@/shared/lib/phone'
import { usePublicMenuSelection, type MenuItem } from '@/features/menu/menu.api'
import { customerKey, useCustomer } from '@/features/customers/customers.api'
import { getOnlineRecommendations } from '@/features/recommendations/recommendations.api'
import { getCustomerVouchers } from '@/features/vouchers/vouchers.api'
import {
  createOnlineOrder, recoverOnlineOrder, findPendingOnlineOrderKey, getPickupSlots,
  getOnlineAvailability, quoteOnlineOrder, quoteCustomerOrder,
  type CustomerOrderQuote, type OnlineOrderQuote, type CreateOnlineOrderPayload,
} from '../online-orders.api'
import { cartSubtotal, withCurrentMenuItem, type CartItem } from '../cart'
import type { CartCheckoutProps } from '../online-orders.types'
import { quoteMatchesBasket, useBasketQuote } from './use-basket-quote'

const turnstileSiteKey = (import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined)?.trim() ?? ''

function isCustomerQuote(quote: OnlineOrderQuote | CustomerOrderQuote): quote is CustomerOrderQuote {
  return 'quoteFingerprint' in quote
}

function isStockError(error: unknown) {
  return error instanceof ApiError &&
    (error.code === 'INSUFFICIENT_STOCK' || error.code === 'INVENTORY_INSUFFICIENT_STOCK')
}

export function useCartCheckout({ cart, showCartRecommendations, onClose, onAppendItems, onOrderCreated }:
  Pick<CartCheckoutProps, 'cart' | 'showCartRecommendations' | 'onClose' | 'onAppendItems' | 'onOrderCreated'>) {
  const { t: translate } = useTranslation()
  const customer = useCustomer()
  const client = useQueryClient()

  // Form fields
  const [pickupName, setPickupName] = useState('')
  const [phoneNumber, setPhoneNumber] = useState('')
  const [isScheduled, setIsScheduled] = useState(false)
  const [todayStr] = useState(() =>
    new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' })
  )
  const [pickupDate, setPickupDate] = useState(todayStr)
  const [selectedSlotTime, setSelectedSlotTime] = useState<string>('')
  const [turnstileToken, setTurnstileToken] = useState<string>('')
  const [captchaAttempt, setCaptchaAttempt] = useState(0)
  const [formError, setFormError] = useState<unknown>(null)
  const retryWait = useRetryAfter(formError)
  const [review, setReview] = useState<{
    payload: CreateOnlineOrderPayload
    allowRecommendations: boolean
  } | null>(null)
  const [extras, setExtras] = useState<CartItem[]>([])
  const [customizingItem, setCustomizingItem] = useState<MenuItem | null>(null)
  const [submittedPayload, setSubmittedPayload] = useState<CreateOnlineOrderPayload | null>(null)
  const [recoveryMissing, setRecoveryMissing] = useState(false)
  const [selection, setSelection] = useState<{ customerId: string; voucherId: string } | null>(null)
  const [voucherPage, setVoucherPage] = useState(1)
  const customerId = customer.data?.id ?? ''
  const [draftCustomerId, setDraftCustomerId] = useState(customerId)
  const voucherId = selection?.customerId === customerId ? selection.voucherId : undefined
  const [quote, setQuote] = useState<{
    basketKey: string; data: OnlineOrderQuote | CustomerOrderQuote
  } | null>(null)
  const [checkingQuote, setCheckingQuote] = useState(false)
  const [stockFailure, setStockFailure] = useState<{ basketKey: string; quote: OnlineOrderQuote | null } | null>(null)
  // Reset account-bound drafts without changing an already frozen submission.
  if (draftCustomerId !== customerId) {
    setDraftCustomerId(customerId)
    setSelection(null)
    setVoucherPage(1)
    if (!submittedPayload) {
      setReview(null)
      setQuote(null)
    }
  }
  const flight = useRef(false)
  const uncertain = useRef(false)
  const errorRef = useRef<HTMLDivElement>(null)
  const locked = submittedPayload !== null
  const { data: extraItems } = usePublicMenuSelection(
    locked ? [] : extras.map((line) => line.menuItem.id),
  )
  const currentExtras = extraItems
    ? extras.map((line) => withCurrentMenuItem(line, extraItems.find((item) => item.id === line.menuItem.id)))
    : extras
  const checkoutCart = [...cart, ...currentExtras]
  const items = checkoutCart.map((item) => ({
    menuItemId: item.menuItem.id,
    quantity: item.quantity,
    note: item.note || undefined,
    optionIds: item.selectedOptionIds.length ? item.selectedOptionIds : undefined,
  }))
  const basketKey = JSON.stringify([customerId, voucherId, items])
  const activeQuote = quote && (quote.basketKey === basketKey || submittedPayload !== null) ? quote.data : null
  const subtotal = activeQuote?.subtotal ?? cartSubtotal(checkoutCart)
  const total = submittedPayload?.expectedTotal ??
    (activeQuote && isCustomerQuote(activeQuote) ? activeQuote.totalAmount : subtotal)
  const discountAmount = activeQuote && isCustomerQuote(activeQuote) ? activeQuote.discountAmount : '0'
  const voucher = activeQuote && isCustomerQuote(activeQuote) ? activeQuote.voucher : null
  const menuBlocked = !locked && checkoutCart.some((item) => item.menuUnavailable)
  const menuPriceChanged = !locked && !menuBlocked && Boolean(review && voucher &&
    activeQuote?.items.some((line, index) =>
      minorAmount(line.unitPrice) !== minorAmount(checkoutCart[index]!.calculatedUnitPrice)))
  const recovering = locked && !recoveryMissing
  const basketQuote = useBasketQuote(items, !locked)
  const currentStockFailure = stockFailure?.basketKey === basketKey ? stockFailure : null
  const stockBlocked = !locked && Boolean(currentStockFailure || basketQuote.data?.canFulfill === false)
  const stockQuote = currentStockFailure
    ? currentStockFailure.quote
    : basketQuote.data?.canFulfill === false ? basketQuote.data : null
  const previewItemIds = [...new Set(cart.map((line) => line.menuItem.id))].sort()
  const previewBasket = previewItemIds.join(',')
  const canPreview = Boolean(showCartRecommendations && previewItemIds.length > 0 &&
    previewItemIds.length <= 10 && !review && !locked)
  const makePreview = () => ({ basket: previewBasket, requestId: canPreview ? globalThis.crypto?.randomUUID?.() : undefined })
  const [preview, setPreview] = useState(makePreview)
  const usedPreviewRequest = useRef<string>(undefined)
  if (canPreview && preview.basket !== previewBasket) setPreview(makePreview)
  const previewRequestId = canPreview && preview.basket === previewBasket ? preview.requestId : undefined
  const vouchers = useQuery({
    queryKey: ['customer', customerId, 'vouchers', 'checkout', voucherPage],
    queryFn: async ({ signal }) => {
      const response = await getCustomerVouchers({ status: 'AVAILABLE', page: voucherPage, itemPerPage: 50 }, signal)
      if (response.customerId !== customerId) throw new ApiError(409, 'CUSTOMER_SESSION_CHANGED')
      return response
    },
    enabled: Boolean(customerId) && !review && !locked,
    retry: false,
    staleTime: 0,
    gcTime: 0,
  })
  const currentCustomerId = () => client.getQueryData<{ id: string } | null>(customerKey)?.id ?? ''

  async function fetchQuote(payload: CreateOnlineOrderPayload): Promise<OnlineOrderQuote | CustomerOrderQuote> {
    const data = payload.voucherId
      ? await quoteCustomerOrder({ expectedCustomerId: payload.expectedCustomerId!, items: payload.items, voucherId: payload.voucherId })
      : await quoteOnlineOrder(payload.items)
    if ((payload.expectedCustomerId ?? '') !== currentCustomerId())
      throw new ApiError(409, 'CUSTOMER_SESSION_CHANGED')
    if (!quoteMatchesBasket(data, payload.items))
      throw new ApiError(502, 'CLIENT_RESPONSE_INVALID')
    if (payload.voucherId && (!isCustomerQuote(data) || data.voucher?.voucherId !== payload.voucherId))
      throw new ApiError(409, 'VOUCHER_QUOTE_CHANGED', undefined,
        translate('onlineVoucher.checkoutUnavailable', { defaultValue: 'This voucher cannot be applied. Review your selection before submitting.' }))
    return data
  }

  function requireStock(data: OnlineOrderQuote) {
    if (data.canFulfill) return
    setStockFailure({ basketKey, quote: data })
    throw new ApiError(409, 'INSUFFICIENT_STOCK')
  }

  async function refreshStock() {
    if (flight.current || locked) return
    const result = await basketQuote.refetch({ cancelRefetch: false })
    if (result.isSuccess) {
      if (review) setTurnstileToken('')
      setStockFailure(current => current?.basketKey === basketKey ? null : current)
    }
  }

  function selectVoucher(value: string) {
    if (flight.current || review || locked) return
    setSelection(value ? { customerId, voucherId: value } : null)
    setQuote(null)
    setFormError(null)
  }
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
    (isScheduled || availability.data.acceptingAsap)
  function closeDrawer() {
    if (flight.current || locked) return
    onAppendItems(currentExtras)
    onClose()
  }

  useEffect(() => {
    if (formError) errorRef.current?.focus()
  }, [formError])

  const reviewMutation = useMutation({
    mutationFn: async (payload: CreateOnlineOrderPayload) => {
      if (payload.voucherId) {
        const data = await fetchQuote(payload)
        if (!isCustomerQuote(data)) throw new ApiError(502, 'CLIENT_RESPONSE_INVALID')
        requireStock(data)
        setQuote({ basketKey, data })
        payload = { ...payload, maxSubtotal: data.subtotal, expectedTotal: data.totalAmount, quoteFingerprint: data.quoteFingerprint }
      }
      const pendingKey = await findPendingOnlineOrderKey(payload)
      if (!pendingKey && !payload.voucherId) {
        const previewQuote = basketQuote.data && !basketQuote.isStale
          ? basketQuote.data
          : (await basketQuote.refetch({ cancelRefetch: false })).data
        if (previewQuote) requireStock(previewQuote)
      }
      // Reuse the preview assignment once. Later checkout attempts get a fresh order key.
      const reusePreview = !pendingKey && previewRequestId && usedPreviewRequest.current !== previewRequestId
      const clientRequestId = pendingKey ?? (reusePreview ? previewRequestId : crypto.randomUUID())
      if (reusePreview) usedPreviewRequest.current = previewRequestId
      return {
        payload: { ...payload, clientRequestId },
        allowRecommendations: !pendingKey,
      }
    },
    onSuccess: (result) => {
      if ((result.payload.expectedCustomerId ?? '') !== currentCustomerId()) {
        setFormError(translate('wishlist.accountChanged'))
        return
      }
      setReview(result)
      if (!result.allowRecommendations) {
        uncertain.current = true
        setSubmittedPayload(result.payload)
        setRecoveryMissing(false)
      }
    },
    onError: (error) => {
      if (!isStockError(error)) setFormError(error)
    },
    onSettled: () => {
      flight.current = false
    },
  })

  const recommendationItemIds = [
    ...new Set(review?.payload.items.map((item) => item.menuItemId) ?? previewItemIds),
  ]
  const recommendationRequestId = review?.payload.clientRequestId ?? previewRequestId
  const offers = useQuery({
    queryKey: ['online-recommendations', recommendationRequestId],
    // Let the in-flight lookup finish so a drawer remount can reuse it.
    queryFn: () => getOnlineRecommendations(recommendationRequestId!, recommendationItemIds),
    enabled: query =>
      Boolean(recommendationRequestId && (review?.allowRecommendations ?? canPreview)) &&
      recommendationItemIds.length > 0 &&
      recommendationItemIds.length <= 10 &&
      !locked &&
      query.state.status !== 'error' &&
      query.state.data?.variant !== 'CONTROL',
    retry: false,
    staleTime: 30_000,
    gcTime: 0,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  })
  const recommendations = offers.isError ? [] : offers.data?.recommendations ?? []

  // Fetch slots if scheduled pickup is selected
  const slotsQuery = useQuery({
    queryKey: ['pickup-slots', pickupDate],
    queryFn: ({ signal }) => getPickupSlots(pickupDate, signal),
    enabled: isScheduled,
  })

  const submitMutation = useMutation({
    mutationFn: ({
      payload,
      recoverOnly,
    }: {
      payload: CreateOnlineOrderPayload
      recoverOnly: boolean
    }) => (recoverOnly ? recoverOnlineOrder(payload) : createOnlineOrder(payload)),
    onSuccess: (data, { payload }) => {
      if (payload.expectedCustomerId)
        void client.invalidateQueries({
          queryKey: ['customer', payload.expectedCustomerId, 'orders'],
        })
      onOrderCreated({
        customerId: payload.expectedCustomerId,
        requestId: data.requestId,
        accessToken: data.accessToken,
        accessExpiresAt: data.accessExpiresAt,
      })
    },
    onError: (err) => {
      setRecoveryMissing(err instanceof ApiError && err.code === 'ONLINE_ORDER_RECOVERY_NOT_FOUND')
      if (
        err instanceof ApiError &&
        (err.status === 401 || err.code === 'CUSTOMER_SESSION_CHANGED')
      )
        void client.invalidateQueries({ queryKey: customerKey })
      const blockedByStock = !uncertain.current && isStockError(err)
      if (blockedByStock) setStockFailure({ basketKey, quote: null })
      else setFormError(err)
      if (
        !uncertain.current &&
        err instanceof ApiError &&
        err.status >= 400 &&
        err.status < 500 &&
        err.status !== 408 &&
        err.status !== 429
      ) {
        setSubmittedPayload(null)
        if (!blockedByStock) setReview(null)
      }
      else uncertain.current = true
    },
    onSettled: () => {
      setTurnstileToken('')
      setCaptchaAttempt((value) => value + 1)
      flight.current = false
    },
  })

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (retryWait || flight.current || stockBlocked || menuBlocked) return
    setFormError(null)
    if (customer.isPending || customer.isError) {
      setFormError(translate('customer.checkSession'))
      return
    }

    if (review) {
      if (!recovering && turnstileSiteKey && !turnstileToken) return
      if (!recovering && import.meta.env.PROD && !turnstileSiteKey) return
      let payload = submittedPayload ?? {
        ...review.payload,
        maxSubtotal: subtotal,
        items,
      }
      if ((payload.expectedCustomerId ?? null) !== (customer.data?.id ?? null)) {
        setFormError(translate('wishlist.accountChanged'))
        return
      }
      flight.current = true
      try {
        const pendingKey = await findPendingOnlineOrderKey(payload)
        uncertain.current ||= Boolean(pendingKey)
        if (pendingKey && pendingKey !== payload.clientRequestId) {
          setSubmittedPayload({ ...payload, clientRequestId: pendingKey })
          setFormError(translate('takeaway.restored'))
          flight.current = false
          return
        }
        // An uncertain write must replay its original body, even if stock or prices changed.
        if (!uncertain.current) {
          setCheckingQuote(true)
          const currentQuote = await fetchQuote(payload)
          requireStock(currentQuote)
          setQuote({ basketKey, data: currentQuote })
          const pricesChanged = currentQuote.items.some(
            (line, index) =>
              minorAmount(line.unitPrice) !==
              minorAmount(
                activeQuote?.items[index]?.unitPrice ?? checkoutCart[index]!.calculatedUnitPrice
              )
          )
          if (
            pricesChanged ||
            minorAmount(currentQuote.subtotal) !== minorAmount(payload.maxSubtotal!) ||
            (isCustomerQuote(currentQuote) && minorAmount(currentQuote.totalAmount) !== minorAmount(payload.expectedTotal!)) ||
            (isCustomerQuote(currentQuote) && currentQuote.quoteFingerprint !== payload.quoteFingerprint)
          ) {
            if (isCustomerQuote(currentQuote)) {
              setReview({ ...review, payload: { ...review.payload, maxSubtotal: currentQuote.subtotal,
                expectedTotal: currentQuote.totalAmount, quoteFingerprint: currentQuote.quoteFingerprint } })
            }
            setFormError(translate('takeaway.priceChanged'))
            flight.current = false
            return
          }
          if (isCustomerQuote(currentQuote))
            payload = { ...payload, expectedTotal: currentQuote.totalAmount, quoteFingerprint: currentQuote.quoteFingerprint }
        }
      } catch (error) {
        if (isStockError(error)) {
          setTurnstileToken('')
          setCaptchaAttempt((value) => value + 1)
        } else setFormError(error)
        flight.current = false
        return
      } finally {
        setCheckingQuote(false)
      }
      if (!uncertain.current && !intakeReady) {
        setFormError(translate('takeaway.intakePaused'))
        flight.current = false
        return
      }
      setSubmittedPayload(payload)
      submitMutation.mutate({
        payload: { ...payload, turnstileToken: turnstileToken || undefined },
        recoverOnly: recovering,
      })
      return
    }

    const cleanName = pickupName.trim()
    const cleanPhone = normalizePhone(phoneNumber)

    if (cleanName.length < 2) {
      setFormError(translate('takeaway.invalidName'))
      return
    }
    if (!isValidPhone(phoneNumber)) {
      setFormError(translate('takeaway.invalidPhone'))
      return
    }

    if (isScheduled && !selectedSlotTime) {
      setFormError(translate('takeaway.chooseSlot'))
      return
    }

    if (cart.length === 0) {
      setFormError(translate('takeaway.emptyCart'))
      return
    }

    if (cart.length > 20 || cart.reduce((sum, item) => sum + item.quantity, 0) > 50) {
      setFormError(translate('takeaway.limitsExceeded'))
      return
    }

    const payload: CreateOnlineOrderPayload = {
      ...(customer.data ? { expectedCustomerId: customer.data.id } : {}),
      ...(voucherId ? { voucherId } : {}),
      pickupName: cleanName,
      phoneNumber: cleanPhone,
      pickupAt: isScheduled ? selectedSlotTime : undefined,
      maxSubtotal: subtotal,
      items: cart.map((it) => ({
        menuItemId: it.menuItem.id,
        quantity: it.quantity,
        note: it.note || undefined,
        optionIds: it.selectedOptionIds.length > 0 ? it.selectedOptionIds : undefined,
      })),
    }

    flight.current = true
    reviewMutation.mutate(payload)
  }

  return {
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
    extras: currentExtras,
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
    subtotal,
    total,
    discountAmount,
    voucher,
    vouchers,
    voucherPage,
    changeVoucherPage: (page: number) => {
      if (flight.current || review || locked) return
      selectVoucher('')
      setVoucherPage(page)
    },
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
  }
}
