import { useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Eye, Plus, RefreshCw, Ticket } from 'lucide-react'
import type { Session } from '@/features/auth/session'
import { formatPrice } from '@/shared/lib/format'
import { formatStoreDateTime } from '@/shared/lib/store-time'
import { Badge, Button } from '@/shared/ui'
import { Pagination } from '@/shared/ui/pagination'
import { getCampaigns, voucherKeys, type VoucherCampaign } from './vouchers.api'
import { VoucherReadState } from './voucher-ui'
import { VoucherCampaignDialog } from './voucher-campaign-dialog'

export function StaffVouchersTab() {
  const { t } = useTranslation()
  const session = useOutletContext<Session>()
  const employeeId = session.employee.id
  const client = useQueryClient()
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState<VoucherCampaign['status'] | ''>('')
  const [target, setTarget] = useState<string | null | undefined>(undefined)
  const query = useQuery({
    queryKey: [...voucherKeys.campaigns(employeeId), status, page],
    queryFn: ({ signal }) => getCampaigns({ page, itemPerPage: 12, status: status || undefined }, signal),
    retry: false, enabled: session.access.has('/vouchers_read'),
  })
  function invalidate() {
    void client.invalidateQueries({ queryKey: voucherKeys.staff(employeeId) })
    void client.invalidateQueries({ queryKey: voucherKeys.public })
  }
  if (!session.access.has('/vouchers_read')) return null
  return <section className="@container mx-auto max-w-7xl space-y-5 p-4 sm:p-6">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="flex min-w-0 items-center gap-2 text-2xl font-semibold"><Ticket className="shrink-0" aria-hidden="true" />{t('voucher.campaigns')}</h1>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" className="min-h-10" disabled={query.isFetching} onClick={() => void query.refetch()}><RefreshCw size={16} aria-hidden="true" />{t('voucher.refresh')}</Button>
        {session.access.has('/vouchers_manage') && <Button size="sm" className="min-h-10 whitespace-normal" onClick={() => setTarget(null)}><Plus size={16} className="shrink-0" aria-hidden="true" />{t('voucher.create')}</Button>}
      </div>
    </header>
    <div className="flex flex-wrap items-end justify-between gap-x-5 gap-y-3 rounded-xl border border-border bg-card p-4">
      <label className="grid min-w-0 flex-1 basis-56 gap-2 text-sm font-medium sm:max-w-64">
        {t('voucher.campaignStatus')}
        <select className="h-10 w-full rounded-lg border border-input bg-background px-3 font-normal" value={status} onChange={event => { setStatus(event.target.value as typeof status); setPage(1) }}>
          <option value="">{t('voucher.all')}</option>
          {(['DRAFT', 'ACTIVE', 'PAUSED'] as const).map(value => <option key={value} value={value}>{t(`voucher.campaignStatus.${value}`)}</option>)}
        </select>
      </label>
      {!query.isError && query.data && <p className="text-sm tabular-nums text-muted-foreground sm:py-2.5">{t('voucher.total', { count: query.data.totalItems })}</p>}
    </div>
    {(query.isPending || query.isError || !query.data?.list.length) && <div className="rounded-xl border border-border bg-card px-4">
      <VoucherReadState pending={query.isPending} error={query.error} empty={!query.data?.list.length} emptyMessage={t('voucher.emptyCampaigns')} onRetry={() => void query.refetch()} />
    </div>}
    {!query.isError && query.data && <>
      <ul className="grid gap-4 @min-[36rem]:grid-cols-2 @min-[60rem]:grid-cols-3">
        {query.data.list.map(campaign => <li key={campaign.id} className="min-w-0">
          <CampaignCard campaign={campaign} onOpen={() => setTarget(campaign.id)} />
        </li>)}
      </ul>
      {(page > 1 || query.data.totalPages > 1) && <Pagination page={page} totalPages={query.data.totalPages} onPage={setPage} disabled={query.isFetching} />}
    </>}
    {target !== undefined && <VoucherCampaignDialog key={target ?? 'new'} campaignId={target} session={session}
      onClose={() => setTarget(undefined)} onChanged={invalidate} />}
  </section>
}

function CampaignCard({ campaign, onOpen }: { campaign: VoucherCampaign; onOpen: () => void }) {
  const { t, i18n } = useTranslation()
  const percentage = new Intl.NumberFormat(i18n.resolvedLanguage, { maximumFractionDigits: 2 })
  const discount = campaign.discountType === 'PERCENTAGE'
    ? t('voucher.percentage', { value: percentage.format(Number(campaign.discountValue)) })
    : t('voucher.amount', { value: formatPrice(campaign.discountValue) })
  const issued = t('voucher.issued', { issued: campaign.issuedCount, limit: campaign.issuanceLimit })

  return (
    <article className="flex h-full min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-card shadow-xs">
      <div className="space-y-2 border-b border-border bg-primary/5 px-4 py-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="min-w-0 break-words text-xl font-bold leading-tight text-primary dark:text-foreground">{discount}</p>
          <Badge variant={campaign.status === 'ACTIVE' ? 'success' : campaign.status === 'PAUSED' ? 'warning' : 'secondary'}>
            {t(`voucher.campaignStatus.${campaign.status}`)}
          </Badge>
        </div>
        <h2 className="break-words text-base font-semibold leading-snug">{campaign.name}</h2>
      </div>
      <div className="flex flex-1 flex-col gap-4 p-4">
        <Badge variant="outline" className="self-start">{t(campaign.isPublic ? 'voucher.public' : 'voucher.private')}</Badge>
        <ul className="space-y-1.5 text-sm leading-relaxed">
          <li>{t('voucher.minimum', { value: formatPrice(campaign.minSubtotal) })}</li>
          {campaign.maxDiscount != null && <li>{t('voucher.maximum', { value: formatPrice(campaign.maxDiscount) })}</li>}
        </ul>
        <dl className="mt-auto grid gap-2.5 border-t border-border pt-3 text-sm">
          <div><dt className="text-xs text-muted-foreground">{t('voucher.startDate')}</dt><dd className="mt-0.5 font-medium tabular-nums">{formatStoreDateTime(campaign.startDate)}</dd></div>
          <div><dt className="text-xs text-muted-foreground">{t('voucher.endDate')}</dt><dd className="mt-0.5 font-medium tabular-nums">{formatStoreDateTime(campaign.endDate)}</dd></div>
        </dl>
      </div>
      <div className="space-y-3 border-t border-border p-4">
        <div className="space-y-1.5">
          <p className="text-sm font-medium tabular-nums">{issued}</p>
          <progress className="block h-2 w-full accent-primary" aria-label={issued} value={campaign.issuedCount} max={campaign.issuanceLimit} />
        </div>
        <Button variant="outline" size="sm" className="min-h-10 w-full whitespace-normal" onClick={onOpen}>
          <Eye size={16} aria-hidden="true" className="shrink-0" />{t('voucher.details')}
        </Button>
      </div>
    </article>
  )
}
