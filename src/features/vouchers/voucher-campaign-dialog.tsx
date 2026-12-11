import { useRef, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Check, Lock, Pause, Play, Save, Ticket } from 'lucide-react'
import type { Session } from '@/features/auth/session'
import { ApiError, errorMessage } from '@/shared/api/client'
import { Badge, Button, Dialog, DialogFooter, DialogHeader, DialogTitle, Input } from '@/shared/ui'
import { formatPrice } from '@/shared/lib/format'
import { formatStoreDateTime, fromStoreLocal, toStoreLocal } from '@/shared/lib/store-time'
import { campaignInputSchema, createCampaign, getCampaign, isUncertainVoucherWrite, pauseCampaign, publishCampaign, updateCampaign, voucherKeys, type CampaignInput, type VoucherCampaign } from './vouchers.api'
import { VoucherReadState } from './voucher-ui'
import { VoucherGrants } from './voucher-grants'

type Props = { campaignId: string | null; session: Session; onClose: () => void; onChanged: () => void }
export function VoucherCampaignDialog(props: Props) {
  const { t } = useTranslation()
  const [revision, setRevision] = useState(0)
  const query = useQuery({
    queryKey: voucherKeys.detail(props.session.employee.id, props.campaignId ?? ''),
    queryFn: ({ signal }) => getCampaign(props.campaignId!, signal),
    enabled: Boolean(props.campaignId), retry: false, staleTime: 0,
    refetchOnWindowFocus: false, refetchOnReconnect: false,
  })
  if (!props.campaignId) return <CampaignEditor {...props} />
  if (!query.data || query.isError) return <Dialog open onClose={props.onClose}>
    <DialogTitle>{t('voucher.details')}</DialogTitle>
    <VoucherReadState pending={query.isFetching} error={query.error} emptyMessage="" onRetry={() => void query.refetch()} />
  </Dialog>
  return <CampaignEditor {...props} key={`${query.data.updatedAt}:${revision}`} initial={query.data}
    stats={query.data.stats} onReload={() => { void query.refetch().then(result => { if (!result.error) setRevision(value => value + 1) }) }} />
}

function CampaignEditor({ initial, stats, onReload, ...props }: Props & {
  initial?: VoucherCampaign; stats?: { claimed: number; gifted: number; reserved: number; redeemed: number; revoked: number }; onReload?: () => void
}) {
  const { t } = useTranslation()
  const flight = useRef(false)
  const [validation, setValidation] = useState('')
  const [blocked, setBlocked] = useState(false)
  const [command, setCommand] = useState<'publish' | 'ACTIVE' | 'PAUSED' | null>(null)
  const [startDefault] = useState(() => toStoreLocal(initial ? new Date(initial.startDate) : new Date()))
  const canManage = props.session.access.has('/vouchers_manage')
  const published = Boolean(initial?.publishedAt) || Boolean(initial && initial.status !== 'DRAFT')
  const mutation = useMutation({
    mutationFn: (action: { kind: 'save'; payload: CampaignInput } | { kind: 'publish' | 'ACTIVE' | 'PAUSED' }) => {
      if (action.kind === 'save') return initial
        ? updateCampaign(initial.id, { ...action.payload, expectedUpdatedAt: initial.updatedAt })
        : createCampaign(action.payload)
      if (!initial) throw new Error(t('voucher.invalidTerms'))
      return action.kind === 'PAUSED' ? pauseCampaign(initial.id, initial.updatedAt)
        : publishCampaign(initial.id, initial.updatedAt)
    }, retry: false,
    onSuccess: () => { props.onChanged(); props.onClose() },
    onError: error => {
      setBlocked(isUncertainVoucherWrite(error) || (error instanceof ApiError && error.status === 409))
      props.onChanged()
    },
    onSettled: () => { flight.current = false },
  })
  function send(action: Parameters<typeof mutation.mutate>[0]) {
    if (flight.current || blocked || !canManage) return
    flight.current = true
    mutation.mutate(action)
  }
  const locked = mutation.isPending || blocked || !canManage
  return <Dialog open maxWidth={initial ? 'xl' : 'lg'} className="rounded-2xl p-4 sm:p-6" onClose={() => { if (!flight.current) props.onClose() }}>
    <DialogHeader className="mb-5">
      <DialogTitle className="break-words text-xl sm:text-2xl">{initial?.name ?? t('voucher.create')}</DialogTitle>
      {initial && <div className="flex flex-wrap items-center gap-2 pt-1">
        <Badge variant={initial.status === 'ACTIVE' ? 'success' : initial.status === 'PAUSED' ? 'warning' : 'secondary'}>
          {t(`voucher.campaignStatus.${initial.status}`)}
        </Badge>
        <Badge variant="outline">{t(initial.isPublic ? 'voucher.public' : 'voucher.private')}</Badge>
      </div>}
    </DialogHeader>
    {mutation.error && <p role="alert" className="mb-3 break-words text-sm text-destructive">{errorMessage(mutation.error)}</p>}
    {blocked && <div className="mb-4 space-y-3"><p role="status" className="text-sm">{t(initial ? 'voucher.reviewChanged' : 'voucher.createUncertain')}</p>
      {onReload && <Button variant="outline" onClick={onReload}>{t('voucher.review')}</Button>}</div>}
    {validation && <p role="alert" className="mb-3 text-sm text-destructive">{validation}</p>}
    {published || !canManage ? initial && <CampaignSummary campaign={initial} published={published} /> : <form onSubmit={event => {
      event.preventDefault()
      if (locked) return
      const form = new FormData(event.currentTarget)
      const field = (name: string) => String(form.get(name) ?? '')
      try {
        const parsed = campaignInputSchema.safeParse({
          name: field('name'), description: field('description') || null, isPublic: form.has('isPublic'),
          discountType: field('discountType'), discountValue: field('discountValue'), maxDiscount: field('maxDiscount') || null,
          minSubtotal: field('minSubtotal'), issuanceLimit: Number(field('issuanceLimit')),
          startDate: fromStoreLocal(field('startDate')).toISOString(), endDate: fromStoreLocal(field('endDate')).toISOString(),
        })
        if (!parsed.success) { setValidation(t('voucher.invalidTerms')); return }
        setValidation('')
        send({ kind: 'save', payload: parsed.data })
      } catch { setValidation(t('voucher.invalidTerms')) }
    }} className="space-y-4">
      <fieldset disabled={locked} className="grid min-w-0 gap-4 sm:grid-cols-2">
        <label className="min-w-0 space-y-1 text-sm sm:col-span-2">{t('voucher.name')}<Input name="name" required maxLength={100} defaultValue={initial?.name ?? ''} /></label>
        <label className="min-w-0 space-y-1 text-sm sm:col-span-2">{t('voucher.description')}<textarea name="description" maxLength={500} defaultValue={initial?.description ?? ''} className="min-h-20 w-full rounded-md border border-input bg-background p-3" /></label>
        <label className="min-w-0 space-y-1 text-sm">{t('voucher.discountType')}<select name="discountType" defaultValue={initial?.discountType ?? 'PERCENTAGE'} className="min-h-10 w-full rounded-md border border-input bg-background px-3"><option value="PERCENTAGE">{t('voucher.percent')}</option><option value="FIXED_AMOUNT">{t('voucher.fixed')}</option></select></label>
        <label className="min-w-0 space-y-1 text-sm">{t('voucher.discountValue')}<Input name="discountValue" inputMode="decimal" required defaultValue={initial?.discountValue ?? ''} /></label>
        <label className="min-w-0 space-y-1 text-sm">{t('voucher.maxDiscount')}<Input name="maxDiscount" inputMode="decimal" defaultValue={initial?.maxDiscount ?? ''} /></label>
        <label className="min-w-0 space-y-1 text-sm">{t('voucher.minSubtotal')}<Input name="minSubtotal" inputMode="decimal" required defaultValue={initial?.minSubtotal ?? '0'} /></label>
        <label className="min-w-0 space-y-1 text-sm">{t('voucher.startDate')}<Input name="startDate" type="datetime-local" required defaultValue={startDefault} /></label>
        <label className="min-w-0 space-y-1 text-sm">{t('voucher.endDate')}<Input name="endDate" type="datetime-local" required defaultValue={initial ? toStoreLocal(new Date(initial.endDate)) : ''} /></label>
        <label className="min-w-0 space-y-1 text-sm">{t('voucher.issuanceLimit')}<Input name="issuanceLimit" type="number" min={1} max={2147483647} step={1} required defaultValue={initial?.issuanceLimit ?? ''} /></label>
        <label className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" name="isPublic" defaultChecked={initial?.isPublic ?? false} />{t('voucher.public')}</label>
      </fieldset>
      <Button type="submit" disabled={locked}><Save size={16} aria-hidden="true" />{t('voucher.save')}</Button>
    </form>}
    {initial && stats && <dl className="my-5 grid grid-cols-2 gap-2 sm:grid-cols-5">
      {(['claimed', 'gifted', 'reserved', 'redeemed', 'revoked'] as const).map(key => <div key={key} className="flex min-w-0 flex-col justify-between gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2.5">
        <dt className="break-words text-xs font-medium text-muted-foreground">{t(`voucher.stats.${key}`)}</dt>
        <dd className="text-lg font-semibold tabular-nums">{stats[key]}</dd>
      </div>)}
    </dl>}
    {initial && canManage && <div className="my-4 space-y-3">
      {command ? <><p className="text-sm">{t(command === 'publish' ? 'voucher.publishConfirm' : 'voucher.statusConfirm')}</p><div className="flex flex-wrap gap-2"><Button disabled={locked} onClick={() => send({ kind: command })}><Check size={16} aria-hidden="true" />{t('voucher.confirm')}</Button><Button variant="outline" disabled={mutation.isPending} onClick={() => setCommand(null)}>{t('voucher.cancel')}</Button></div></>
        : <Button variant={initial.status === 'ACTIVE' ? 'outline' : 'default'} className="min-h-11 whitespace-normal" disabled={locked} onClick={() => setCommand(published ? initial.status === 'PAUSED' ? 'ACTIVE' : 'PAUSED' : 'publish')}>
          {initial.status === 'ACTIVE' ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
          {t(published ? initial.status === 'PAUSED' ? 'voucher.resume' : 'voucher.pause' : 'voucher.publish')}
        </Button>}
    </div>}
    {initial && <VoucherGrants campaignId={initial.id} session={props.session} onChanged={props.onChanged}
      canIssueDirect={!initial.isPublic && initial.status === 'ACTIVE'} />}
    <DialogFooter><Button variant="outline" disabled={mutation.isPending} onClick={props.onClose}>{t('voucher.close')}</Button></DialogFooter>
  </Dialog>
}

function CampaignSummary({ campaign, published }: { campaign: VoucherCampaign; published: boolean }) {
  const { t, i18n } = useTranslation()
  const discount = campaign.discountType === 'PERCENTAGE'
    ? t('voucher.percentage', { value: new Intl.NumberFormat(i18n.resolvedLanguage, { maximumFractionDigits: 2 }).format(Number(campaign.discountValue)) })
    : t('voucher.amount', { value: formatPrice(campaign.discountValue) })
  const description = campaign.description?.trim()
  const issued = t('voucher.issued', { issued: campaign.issuedCount, limit: campaign.issuanceLimit })

  return (
    <div className="overflow-hidden rounded-xl border border-border">
      <div className="grid sm:grid-cols-2">
        <div className="min-w-0 space-y-3 bg-primary/5 p-4 sm:p-5">
          <p className="flex items-center gap-2.5 break-words text-2xl font-bold leading-tight text-primary dark:text-foreground">
            <Ticket size={21} aria-hidden="true" className="shrink-0" />{discount}
          </p>
          {description && description !== campaign.name.trim() && (
            <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-muted-foreground">{description}</p>
          )}
          <ul className="space-y-1.5 text-sm">
            <li>{t('voucher.minimum', { value: formatPrice(campaign.minSubtotal) })}</li>
            {campaign.maxDiscount != null && <li>{t('voucher.maximum', { value: formatPrice(campaign.maxDiscount) })}</li>}
          </ul>
        </div>
        <div className="min-w-0 space-y-4 border-t border-border p-4 sm:border-t-0 sm:border-l sm:p-5">
          <dl className="grid gap-2.5 text-sm">
            <div><dt className="text-xs text-muted-foreground">{t('voucher.startDate')}</dt><dd className="mt-0.5 font-medium tabular-nums">{formatStoreDateTime(campaign.startDate)}</dd></div>
            <div><dt className="text-xs text-muted-foreground">{t('voucher.endDate')}</dt><dd className="mt-0.5 font-medium tabular-nums">{formatStoreDateTime(campaign.endDate)}</dd></div>
          </dl>
          <div className="space-y-1.5">
            <p className="text-sm font-medium tabular-nums">{issued}</p>
            <progress className="block h-2 w-full accent-primary" aria-label={issued} value={campaign.issuedCount} max={campaign.issuanceLimit} />
          </div>
        </div>
      </div>
      {published && <p className="flex items-start gap-2 border-t border-border px-4 py-2.5 text-xs leading-relaxed text-muted-foreground sm:px-5">
        <Lock size={14} aria-hidden="true" className="mt-0.5 shrink-0" />{t('voucher.termsLocked')}
      </p>}
    </div>
  )
}
