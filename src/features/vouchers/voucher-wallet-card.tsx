import type { ReactNode } from 'react'
import { CalendarDays, Ticket } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { formatPrice } from '@/shared/lib/format'
import { formatStoreDateTime } from '@/shared/lib/store-time'
import type { WalletEntry } from './vouchers.api'

export function VoucherWalletCard({ campaign, expiresAt = campaign.endDate, upcoming, badge, source, action }: {
  campaign: WalletEntry['campaign']
  expiresAt?: string
  upcoming?: boolean
  badge?: ReactNode
  source?: string
  action?: ReactNode
}) {
  const { t, i18n } = useTranslation()
  const discount = campaign.discountType === 'PERCENTAGE'
    ? t('voucher.percentage', { value: new Intl.NumberFormat(i18n.resolvedLanguage, { maximumFractionDigits: 2 }).format(Number(campaign.discountValue)) })
    : t('voucher.amount', { value: formatPrice(campaign.discountValue) })
  const description = campaign.description?.trim()

  return (
    <article className="flex h-full min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-card text-card-foreground shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-dashed border-border bg-primary/5 px-4 py-4 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <Ticket size={20} aria-hidden="true" className="shrink-0 text-primary" />
          <p className="break-words text-xl font-bold leading-tight text-primary dark:text-foreground">{discount}</p>
        </div>
        {badge}
      </div>
      <div className="flex flex-1 flex-col gap-3 px-4 py-4 sm:px-5">
        <h2 className="break-words text-base font-semibold leading-snug">{campaign.name}</h2>
        {description && description !== campaign.name.trim() && (
          <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-muted-foreground">{description}</p>
        )}
        <ul className="grid gap-1.5 text-sm leading-relaxed">
          <li>{t('voucher.minimum', { value: formatPrice(campaign.minSubtotal) })}</li>
          {campaign.maxDiscount != null && <li>{t('voucher.maximum', { value: formatPrice(campaign.maxDiscount) })}</li>}
        </ul>
        <p className="mt-auto flex items-start gap-2 border-t border-border pt-3 text-sm leading-relaxed text-muted-foreground">
          <CalendarDays size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
          {upcoming
            ? t('voucher.validity', { start: formatStoreDateTime(campaign.startDate), end: formatStoreDateTime(expiresAt) })
            : t('voucher.expires', { date: formatStoreDateTime(expiresAt) })}
        </p>
      </div>
      {(source || action) && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3 sm:px-5">
          {source && <p className="min-w-0 break-words text-xs text-muted-foreground">{source}</p>}
          {action && <div className="ml-auto w-full sm:w-auto">{action}</div>}
        </div>
      )}
    </article>
  )
}
