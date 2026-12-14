import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Outlet } from 'react-router-dom'
import { usePublicMenuSelection } from '../menu/menu.api'
import { refreshCartMenu, useCart } from '../online-orders/cart'

export function StorefrontMenuLayout() {
  const client = useQueryClient()
  const cart = useCart()
  const cartIds = [...new Set(cart.items.map((line) => line.menuItem.id))].sort().join(',')
  const selection = usePublicMenuSelection(cartIds ? cartIds.split(',') : [])
  const currentItems = selection.data

  useEffect(() => {
    if (cartIds && currentItems) refreshCartMenu(currentItems, cartIds.split(','))
  }, [cart.items, cartIds, currentItems])

  useEffect(() => {
    let revision: string | undefined
    let lastEventAt = 0
    const source = typeof EventSource === 'undefined'
      ? null
      : new EventSource('/api/v1/menu/public/events')

    function refreshMenu() {
      void client.invalidateQueries({ queryKey: ['public-menu'] })
      void client.invalidateQueries({ queryKey: ['online-basket-preview'] })
      void client.invalidateQueries({
        queryKey: ['customer'],
        predicate: (query) => query.queryKey[2] === 'wishlist',
      })
    }

    function onChange(event: MessageEvent<string>) {
      const next = event.data
      lastEventAt = Date.now()
      if (!next || next === revision) return
      revision = next
      refreshMenu()
    }

    source?.addEventListener('menu.changed', onChange)
    source?.addEventListener('menu.heartbeat', () => { lastEventAt = Date.now() })
    const fallback = window.setInterval(() => {
      if (!document.hidden && (!source || source.readyState !== EventSource.OPEN ||
        Date.now() - lastEventAt > 35_000)) refreshMenu()
    }, 15_000)

    return () => {
      window.clearInterval(fallback)
      source?.close()
    }
  }, [client])

  return <Outlet />
}
