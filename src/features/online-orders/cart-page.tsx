import { formatLineAmount, formatPrice } from '@/shared/lib/format'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, ArrowRight, Banknote, Minus, Plus, ShoppingBag, Trash2 } from 'lucide-react'
import { getMenu, type MenuItem } from '../menu/menu.api'
import { ProductDetailModal } from '@/features/menu/product-detail-modal'
import { ProductImage } from '@/features/menu/product-image'
import { useCart } from './cart'
import { CartCheckoutDrawer } from '@/features/online-orders/cart-checkout-drawer'
import { OrderTrackingView } from '@/features/online-orders/order-tracking-view'
import { rememberOrder, type OrderAccess } from './order-access-storage'
import { Button } from '../../shared/ui'
import { buttonVariants } from '@/shared/ui/button-variants'
import { SiteHeader } from '@/features/storefront/site-header'

export default function CartPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const cart = useCart()
  const [checkout, setCheckout] = useState(false)
  const [selected, setSelected] = useState<MenuItem | null>(null)
  const [unstoredOrder, setUnstoredOrder] = useState<OrderAccess | null>(null)
  const menu = useQuery({
    queryKey: ['public-menu', 'cart-cross-sell'],
    queryFn: ({ signal }) => getMenu({ page: 1, keyword: '', categoryId: '' }, signal),
    enabled: cart.items.length > 0 && !unstoredOrder,
  })
  const inCart = new Set(cart.items.map((line) => line.menuItem.id))
  const addOns = menu.data?.list.filter((item) => !inCart.has(item.id)).slice(0, 4) ?? []

  function orderCreated(order: OrderAccess) {
    setCheckout(false)
    cart.clearCart()
    if (order.customerId) {
      navigate(`/account/orders/${order.requestId}`)
      return
    }
    try {
      rememberOrder(order)
      navigate('/order')
    } catch {
      setUnstoredOrder(order)
    }
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:space-y-8 sm:px-6 sm:py-9">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="flex min-w-0 items-center gap-3 text-2xl font-bold tracking-tight sm:text-3xl">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary dark:text-emerald-300"><ShoppingBag size={22} aria-hidden="true" /></span>
            {t('takeaway.cart')}
          </h1>
          {!unstoredOrder && cart.items.length > 0 && <Link to="/menu" className={buttonVariants({ variant: 'ghost', size: 'sm', className: 'min-h-11' })}>
            <ArrowLeft size={16} aria-hidden="true" />{t('customer.continueShopping')}
          </Link>}
        </header>
        {unstoredOrder ? (
          <>
            <p role="alert">{t('takeaway.storageWarning')}</p>
            <OrderTrackingView
              orderAuth={unstoredOrder}
              onNewOrder={() => setUnstoredOrder(null)}
            />
          </>
        ) : !cart.items.length ? (
          <div className="flex flex-col items-center gap-4 rounded-2xl border border-border bg-card px-5 py-12 text-center shadow-xs">
            <span className="grid size-12 place-items-center rounded-xl bg-muted text-muted-foreground"><ShoppingBag size={23} aria-hidden="true" /></span>
            <p className="font-medium">{t('takeaway.emptyCart')}</p>
            <Link
              to="/menu"
              className={buttonVariants({ className: 'min-h-11' })}
            >
              {t('nav.menu')}
            </Link>
          </div>
        ) : (
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_19rem] lg:gap-6 xl:grid-cols-[minmax(0,1fr)_21rem]">
            <section aria-label={t('takeaway.selectedItems')} className="min-w-0 rounded-2xl border border-border bg-card shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-border px-4 py-3 sm:px-5">
                <p className="text-sm font-semibold">
                  {cart.totalCount} {t('takeaway.selectedItems')}
                </p>
                <Button variant="ghost" size="sm" className="min-h-10 text-muted-foreground hover:text-destructive" onClick={cart.clearCart}>
                  <Trash2 size={16} aria-hidden="true" />
                  {t('customer.clearCart')}
                </Button>
              </div>
              <ul className="divide-y divide-border">
                {cart.items.map((item) => (
                  <li key={item.id} className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-2 px-4 py-4 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-center sm:gap-x-4 sm:px-5">
                    <div className="row-span-2 size-14 overflow-hidden rounded-xl bg-muted sm:row-span-1 sm:size-20">
                      <ProductImage item={item.menuItem} />
                    </div>
                    <div className="min-w-0 space-y-1.5">
                      <h2 className="break-words font-semibold leading-snug">{item.menuItem.name}</h2>
                      {item.menuUnavailable && <p className="text-sm font-medium text-destructive">{t('takeaway.unavailableItem')}</p>}
                      {item.selectedOptionIds.length > 0 && <p className="break-words text-sm text-muted-foreground">
                        {item.menuItem.optionGroups.flatMap((group) => group.options)
                          .filter((option) => item.selectedOptionIds.includes(option.id))
                          .map((option) => option.name).join(', ')}
                      </p>}
                      {item.note && (
                        <p className="break-words text-sm text-muted-foreground">{item.note}</p>
                      )}
                      <p className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-sm tabular-nums">
                        <strong>{formatLineAmount(item.calculatedUnitPrice, item.quantity)}</strong>
                        {item.quantity > 1 && <span className="text-xs text-muted-foreground">{t('customer.cartUnitPrice', { price: formatPrice(item.calculatedUnitPrice) })}</span>}
                      </p>
                    </div>
                    <div className="col-start-2 flex flex-wrap items-center gap-1.5 sm:col-start-auto">
                      <div className="inline-flex items-center rounded-lg border border-border bg-background">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-10"
                          aria-label={t('common.decreaseQuantity') + ' ' + item.menuItem.name}
                          onClick={() => cart.updateQuantity(item.id, -1)}
                        >
                          <Minus size={16} aria-hidden="true" />
                        </Button>
                        <span className="min-w-6 px-1 text-center text-sm font-medium tabular-nums">{item.quantity}</span>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-10"
                          disabled={item.quantity >= 20}
                          aria-label={t('common.increaseQuantity') + ' ' + item.menuItem.name}
                          onClick={() => cart.updateQuantity(item.id, 1)}
                        >
                          <Plus size={16} aria-hidden="true" />
                        </Button>
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-10 text-muted-foreground hover:text-destructive"
                        aria-label={t('common.remove') + ' ' + item.menuItem.name}
                        onClick={() => cart.removeItem(item.id)}
                      >
                        <Trash2 size={16} aria-hidden="true" />
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
            <aside
              className="space-y-4 rounded-2xl border border-border bg-card p-4 shadow-xs sm:p-5 xl:sticky xl:top-32"
              aria-labelledby="cart-summary-heading"
            >
              <h2 id="cart-summary-heading" className="text-lg font-bold">{t('customer.cartSummary')}</h2>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-y border-border py-3.5">
                <span className="text-sm text-muted-foreground">{t('takeaway.quotedTotal')}</span>
                <strong className="text-2xl tabular-nums">{formatPrice(cart.subtotal)}</strong>
              </div>
              <Button className="min-h-11 w-full whitespace-normal" disabled={cart.items.some((item) => item.menuUnavailable)} onClick={() => setCheckout(true)}>
                {t('customer.checkout')}
                <ArrowRight size={16} className="shrink-0" aria-hidden="true" />
              </Button>
              <p className="flex items-start gap-2 rounded-xl bg-muted/50 p-3 text-sm leading-relaxed text-muted-foreground">
                <Banknote size={17} className="mt-0.5 shrink-0" aria-hidden="true" />
                {t('takeaway.cashInfo')}
              </p>
            </aside>
          </div>
        )}
        {!unstoredOrder && cart.items.length > 0 && addOns.length > 0 && (
          <section aria-labelledby="cart-add-ons" className="space-y-4 border-t border-border pt-5">
            <h2 id="cart-add-ons" className="text-lg font-bold tracking-tight sm:text-xl">{t('takeaway.addOn')}</h2>
            <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
              {addOns.map((item) => (
                  <article key={item.id} className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-card shadow-xs">
                    <div className="aspect-[16/10] overflow-hidden bg-muted"><ProductImage item={item} /></div>
                    <div className="flex flex-1 flex-col gap-2 p-3 sm:p-4">
                      <h3 className="break-words text-sm font-semibold leading-snug sm:text-base">{item.name}</h3>
                      <p className="text-sm font-medium text-muted-foreground tabular-nums">{formatPrice(item.price)}</p>
                      <Button variant="outline" size="sm" className="mt-auto min-h-10 w-full whitespace-normal" onClick={() => setSelected(item)}>
                        <Plus size={16} aria-hidden="true" />
                        {t('menu.chooseItem')}
                      </Button>
                    </div>
                  </article>
                ))}
            </div>
          </section>
        )}
      </main>
      {selected && (
        <ProductDetailModal
          item={selected}
          onClose={() => setSelected(null)}
          onConfirm={(item) => {
            cart.addItem(item)
            setSelected(null)
          }}
        />
      )}
      {checkout && (
        <CartCheckoutDrawer
          cart={cart.items}
          onClose={() => setCheckout(false)}
          onUpdateQuantity={cart.updateQuantity}
          onRemoveItem={cart.removeItem}
          onAppendItems={(items) => items.forEach(cart.addItem)}
          onOrderCreated={orderCreated}
        />
      )}
    </div>
  )
}
