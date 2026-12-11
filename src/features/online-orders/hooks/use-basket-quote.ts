import { useRef } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ApiError } from '@/shared/api/client'
import { quoteOnlineOrder, type OnlineOrderQuote, type PublicOrderItemPayload } from '../online-orders.api'

export function quoteMatchesBasket(quote: OnlineOrderQuote, items: PublicOrderItemPayload[]) {
  return quote.items.length === items.length && quote.items.every((line, index) =>
    line.menuItemId === items[index]?.menuItemId && line.quantity === items[index]?.quantity)
}

export function useBasketQuote(items: PublicOrderItemPayload[], enabled: boolean) {
  const lastFetchAt = useRef(0)
  // Notes and contact fields do not affect price or stock and must not trigger requests.
  const basketKey = JSON.stringify(
    items.map(({ menuItemId, quantity, optionIds }) => ({ menuItemId, quantity, optionIds })),
  )
  return useQuery({
    queryKey: ['online-basket-preview', basketKey],
    enabled: enabled && items.length > 0 && items.length <= 20 &&
      items.reduce((count, item) => count + item.quantity, 0) <= 50,
    retry: false,
    gcTime: 0,
    staleTime: 5000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async ({ signal }) => {
      await new Promise<void>((resolve, reject) => {
        // Bound preview traffic below the existing 30/min limit; keep room for final checks.
        const timer = window.setTimeout(
          () => {
            signal.removeEventListener('abort', abort)
            resolve()
          },
          Math.max(600, 2500 - (Date.now() - lastFetchAt.current)),
        )
        function abort() {
          window.clearTimeout(timer)
          reject(signal.reason)
        }
        signal.addEventListener('abort', abort, { once: true })
        if (signal.aborted) abort()
      })
      lastFetchAt.current = Date.now()
      const basket = JSON.parse(basketKey) as PublicOrderItemPayload[]
      const quote = await quoteOnlineOrder(basket, signal)
      if (!quoteMatchesBasket(quote, basket)) throw new ApiError(502, 'CLIENT_RESPONSE_INVALID')
      return quote
    },
  })
}
