import { useTranslation } from 'react-i18next'
import { formatPrice } from '@/shared/lib/format'
import { formatStoreDateTime } from '@/shared/lib/store-time'
import { OrderOptions } from '@/shared/ui/order-options'
import type { ReceiptPreviewPayload } from './printing.api'

export function ReceiptPreview({ payload }: { payload: ReceiptPreviewPayload }) {
  const { t } = useTranslation()
  const amounts = [
    [t('receipt.preview.subtotal'), formatPrice(payload.subTotal)],
    [t('receipt.preview.discount'), `−${formatPrice(payload.discountAmount)}`],
    [t('receipt.preview.tax'), formatPrice(payload.taxAmount)],
  ]
  const cashAmounts = [
    [t('receipt.preview.tendered'), payload.amountTendered],
    [t('receipt.preview.change'), payload.changeAmount],
  ] as const
  const paymentMethod = payload.paymentMethod === 'CASH'
    ? t('pos.cash')
    : payload.paymentMethod === 'CARD'
      ? t('pos.card')
      : payload.paymentMethod === 'TRANSFER'
        ? t('pos.bankTransfer')
        : payload.paymentMethod

  return (
    <div className="rounded-xl border border-border bg-muted/50 p-3 sm:p-5">
      <article className="mx-auto max-w-sm space-y-4 rounded-lg border border-border bg-card p-4 shadow-sm sm:p-5">
        <header className="space-y-1 text-center">
          <p className="text-base font-semibold">Coffee Homes</p>
          <p className="break-words text-sm font-medium">
            {payload.invoiceNumber ? `#${payload.invoiceNumber}` : t('receipt.preview.unpaid')}
          </p>
          <p className="text-xs text-muted-foreground">{formatStoreDateTime(payload.createdAt)}</p>
          <p className="break-words text-xs text-muted-foreground">
            {payload.tableName ?? t('receipt.preview.counter')} · {payload.cashierName}
          </p>
        </header>
        <ul className="space-y-3 border-y border-dashed border-border py-3 text-sm">
          {payload.items.map((item) => (
            <li key={item.orderItemId} className="flex justify-between gap-3">
              <div className="min-w-0">
                <p className="break-words"><span className="text-muted-foreground">{item.quantity} ×</span> {item.name}</p>
                <OrderOptions options={item.selectedOptions} />
              </div>
              <span className="shrink-0 tabular-nums">{formatPrice(item.lineTotal)}</span>
            </li>
          ))}
        </ul>
        <dl className="space-y-1.5 text-sm">
          {amounts.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-3">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="shrink-0 tabular-nums">{value}</dd>
            </div>
          ))}
          <div className="flex justify-between gap-3 border-t border-dashed border-border pt-2 font-semibold">
            <dt>{t('receipt.preview.total')}</dt>
            <dd className="shrink-0 tabular-nums">{formatPrice(payload.totalAmount)}</dd>
          </div>
          {cashAmounts.map(([label, value]) => value != null && (
            <div key={label} className="flex justify-between gap-3">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="shrink-0 tabular-nums">{formatPrice(value)}</dd>
            </div>
          ))}
          {paymentMethod && (
            <div className="flex justify-between gap-3">
              <dt className="text-muted-foreground">{t('pos.paymentMethod')}</dt>
              <dd className="text-right">{paymentMethod}</dd>
            </div>
          )}
        </dl>
      </article>
    </div>
  )
}
