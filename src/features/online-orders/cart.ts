import { moneySchema } from '@/shared/api/money'
import { decimalAmount, minorAmount } from '@/shared/lib/money'
import { useState, useEffect } from 'react'
import { z } from 'zod'
import { itemSchema, type MenuItem } from '../menu/menu.api'

export interface CartItem {
  id: string
  menuItem: MenuItem
  quantity: number
  note: string
  selectedOptionIds: string[]
  calculatedUnitPrice: string
  menuUnavailable?: boolean
}

export function cartSubtotal(cart: CartItem[]) {
  return decimalAmount(
    cart.reduce(
      (sum, item) =>
        sum + minorAmount(item.calculatedUnitPrice) * BigInt(item.quantity),
      0n,
    ),
  )
}

const CART_STORAGE_KEY = 'coffee_shop_storefront_cart'
const cartSchema = z.array(z.object({
  id: z.string().min(1).max(128),
  menuItem: itemSchema,
  quantity: z.number().int().min(1).max(20),
  note: z.string().max(500),
  selectedOptionIds: z.array(z.uuid()).max(100),
  calculatedUnitPrice: moneySchema,
  menuUnavailable: z.boolean().optional(),
})).max(100)

let inMemoryCart: CartItem[] = []
try {
  const saved = sessionStorage.getItem(CART_STORAGE_KEY)
  if (saved) {
    inMemoryCart = cartSchema.parse(JSON.parse(saved))
  }
} catch {
  inMemoryCart = []
  try { sessionStorage.removeItem(CART_STORAGE_KEY) } catch {}
}

const listeners = new Set<() => void>()

function broadcastCartChange() {
  try {
    sessionStorage.setItem(CART_STORAGE_KEY, JSON.stringify(inMemoryCart))
  } catch {}
  listeners.forEach((listener) => listener())
}

export function refreshCartMenu(items: MenuItem[], requestedIds: string[]) {
  const requested = new Set(requestedIds)
  const itemsById = new Map(items.map((item) => [item.id, item]))
  let changed = false
  const updatedCart = inMemoryCart.map((line) => {
    if (!requested.has(line.menuItem.id)) return line
    const updated = withCurrentMenuItem(line, itemsById.get(line.menuItem.id))
    if (updated !== line) changed = true
    return updated
  })

  if (changed) {
    inMemoryCart = updatedCart
    broadcastCartChange()
  }
}

export function withCurrentMenuItem(line: CartItem, current?: MenuItem): CartItem {
  const selectedIds = new Set(line.selectedOptionIds)
  let matchedOptions = 0
  let unitPrice = current ? minorAmount(current.price) : 0n
  const invalidGroup = current?.optionGroups.some((group) => {
    const options = group.options.filter((option) => selectedIds.has(option.id))
    matchedOptions += options.length
    for (const option of options) unitPrice += minorAmount(option.priceDelta)
    return options.length < group.minSelected || options.length > group.maxSelected
  })
  const menuUnavailable = !current || Boolean(invalidGroup) || matchedOptions !== selectedIds.size
  const menuItem = current ?? line.menuItem
  const calculatedUnitPrice = menuUnavailable ? line.calculatedUnitPrice : decimalAmount(unitPrice)
  if (menuItem === line.menuItem && calculatedUnitPrice === line.calculatedUnitPrice &&
    menuUnavailable === Boolean(line.menuUnavailable)) return line

  return { ...line, menuItem, calculatedUnitPrice, menuUnavailable }
}

export function useCart() {
  const [items, setItems] = useState<CartItem[]>(() => inMemoryCart)

  useEffect(() => {
    const handler = () => setItems([...inMemoryCart])
    listeners.add(handler)
    return () => {
      listeners.delete(handler)
    }
  }, [])

  function addItem(newItem: CartItem) {
    const matchIndex = inMemoryCart.findIndex(
      (it) =>
        it.menuItem.id === newItem.menuItem.id &&
        it.note === newItem.note &&
        it.selectedOptionIds.slice().sort().join(',') ===
          newItem.selectedOptionIds.slice().sort().join(','),
    )
    if (matchIndex >= 0) {
      const existing = inMemoryCart[matchIndex]
      if (existing) {
        inMemoryCart[matchIndex] = {
          ...newItem,
          id: existing.id,
          quantity: Math.min(20, existing.quantity + newItem.quantity),
        }
      }
    } else {
      inMemoryCart = [...inMemoryCart, newItem]
    }
    broadcastCartChange()
  }

  function updateQuantity(id: string, delta: number) {
    inMemoryCart = inMemoryCart
      .map((it) => {
        if (it.id !== id) return it
        const newQty = it.quantity + delta
        return newQty > 0 ? { ...it, quantity: Math.min(20, newQty) } : null
      })
      .filter((it): it is CartItem => it !== null)
    broadcastCartChange()
  }

  function removeItem(id: string) {
    inMemoryCart = inMemoryCart.filter((it) => it.id !== id)
    broadcastCartChange()
  }

  function clearCart() {
    inMemoryCart = []
    broadcastCartChange()
  }

  const subtotal = cartSubtotal(items)
  const totalCount = items.reduce((sum, it) => sum + it.quantity, 0)

  return {
    items,
    totalCount,
    subtotal,
    addItem,
    updateQuantity,
    removeItem,
    clearCart,
  }
}
