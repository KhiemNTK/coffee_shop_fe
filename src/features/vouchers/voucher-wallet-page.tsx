import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { ArrowLeft, ArrowRight, Download, RefreshCw, Ticket } from 'lucide-react'
import { SiteHeader } from '@/features/storefront/site-header'
import { customerKey, useCustomer } from '@/features/customers/customers.api'
import { CustomerSignIn } from '@/features/customers/customer-sign-in'
import { ApiError, errorMessage } from '@/shared/api/client'
import { Badge, Button, Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/ui'
import { Pagination } from '@/shared/ui/pagination'
import { buttonVariants } from '@/shared/ui/button-variants'
import { claimVoucher, getCustomerVouchers, getPublicCampaigns, isUncertainVoucherWrite, voucherKeys, voucherStatuses, voucherStatusSchema, type VoucherStatus } from './vouchers.api'
import { VoucherReadState } from './voucher-ui'
import { VoucherWalletCard } from './voucher-wallet-card'

export default function VoucherWalletPage() {
  const { t } = useTranslation()
  const customer = useCustomer()
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'wallet' ? 'wallet' : 'discover'
  const returnTo = `/account/vouchers?${params}`
  return <div className="min-h-screen bg-background">
    <SiteHeader />
    <main className="mx-auto max-w-5xl space-y-5 px-4 py-6 sm:space-y-6 sm:px-6 sm:py-8">
      <header className="space-y-3">
        <Link to="/account" className="inline-flex min-h-11 items-center gap-2 rounded-md text-sm font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary dark:text-foreground"><ArrowLeft size={16} aria-hidden="true" />{t('voucher.account')}</Link>
        <h1 className="flex items-center gap-3 text-2xl font-bold tracking-tight sm:text-3xl">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary dark:text-foreground"><Ticket size={22} aria-hidden="true" /></span>
          {t('voucher.wallet')}
        </h1>
      </header>
      <Tabs value={tab} onValueChange={value => setParams({ tab: value })}>
        <TabsList aria-label={t('voucher.wallet')} className="grid w-full grid-cols-2 gap-1 sm:w-auto">
          <TabsTrigger value="discover" className="min-h-11 whitespace-normal">{t('voucher.discover')}</TabsTrigger>
          <TabsTrigger value="wallet" className="min-h-11 whitespace-normal">{t('voucher.own')}</TabsTrigger>
        </TabsList>
        <TabsContent value="discover">
          <VoucherDiscovery key={customer.data?.id ?? 'guest'} customerId={!customer.isError ? customer.data?.id : undefined} returnTo={returnTo} />
        </TabsContent>
        <TabsContent value="wallet">
          <VoucherReadState pending={customer.isPending} error={customer.error} emptyMessage="" onRetry={() => void customer.refetch()} />
          {!customer.isError && customer.data && <OwnWallet key={customer.data.id} customerId={customer.data.id} />}
          {!customer.isPending && !customer.isError && !customer.data && <CustomerSignIn returnTo={returnTo} />}
        </TabsContent>
      </Tabs>
    </main>
  </div>
}

function VoucherDiscovery({ customerId, returnTo }: { customerId?: string; returnTo: string }) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const [page, setPage] = useState(1)
  const [signIn, setSignIn] = useState(false)
  const [uncertain, setUncertain] = useState(false)
  const flight = useRef(false)
  const query = useQuery({ queryKey: [...voucherKeys.public, page], queryFn: ({ signal }) => getPublicCampaigns(page, signal), retry: false })
  const claim = useMutation({
    mutationFn: (campaignId: string) => claimVoucher(campaignId, customerId!), retry: false,
    onError: error => {
      setUncertain(isUncertainVoucherWrite(error))
      if (error instanceof ApiError && (error.status === 401 || error.code === 'CUSTOMER_SESSION_CHANGED'))
        void client.invalidateQueries({ queryKey: customerKey })
    },
    onSettled: () => {
      flight.current = false
      void client.invalidateQueries({ queryKey: voucherKeys.wallet(customerId ?? '') })
      void client.invalidateQueries({ queryKey: voucherKeys.public })
    },
  })
  return <section className="space-y-4">
    <div className="flex justify-end">
      <Button variant="outline" size="sm" className="min-h-11" disabled={query.isFetching} onClick={() => void query.refetch()}><RefreshCw size={16} aria-hidden="true" />{t('voucher.refresh')}</Button>
    </div>
    {signIn && !customerId && <CustomerSignIn returnTo={returnTo} />}
    {claim.error && <p role="alert" className="break-words text-sm text-destructive">{errorMessage(claim.error)}</p>}
    {uncertain && <p role="status" className="text-sm">{t('voucher.claimUncertain')} <Link to="/account/vouchers?tab=wallet" className="underline">{t('voucher.own')}</Link></p>}
    {claim.isSuccess && <p role="status" className="rounded-xl border border-border bg-primary/5 px-4 py-3 text-sm leading-relaxed">{t('voucher.claimed')} <Link to="/account/vouchers?tab=wallet" className="font-semibold underline underline-offset-2">{t('voucher.own')}</Link></p>}
    {(query.isPending || query.isError || !query.data?.list.length) && <div className="rounded-xl border border-border bg-card px-4">
      <VoucherReadState pending={query.isPending} error={query.error} empty={!query.data?.list.length} emptyMessage={t('voucher.emptyPublic')} onRetry={() => void query.refetch()} />
    </div>}
    {!query.isError && query.data && <>
      <ul className="grid gap-4 md:grid-cols-2">
        {query.data.list.map(campaign => <li key={campaign.id} className="min-w-0">
          <VoucherWalletCard campaign={campaign} action={<Button className="min-h-11 w-full whitespace-normal" disabled={claim.isPending || uncertain || (claim.isSuccess && claim.variables === campaign.id)} onClick={() => {
            if (!customerId) { setSignIn(true); return }
            if (flight.current) return
            flight.current = true
            claim.mutate(campaign.id)
          }}><Download size={16} aria-hidden="true" />{t(customerId ? 'voucher.claim' : 'voucher.signInClaim')}</Button>} />
        </li>)}
      </ul>
      {(page > 1 || query.data.totalPages > 1) && <Pagination page={page} totalPages={query.data.totalPages} onPage={setPage} disabled={query.isFetching} />}
    </>}
  </section>
}

function OwnWallet({ customerId }: { customerId: string }) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const [params, setParams] = useSearchParams()
  const parsed = voucherStatusSchema.safeParse(params.get('status'))
  const status: VoucherStatus = parsed.success ? parsed.data : 'AVAILABLE'
  const page = Math.min(1000, Math.max(1, Math.trunc(Number(params.get('page'))) || 1))
  const query = useQuery({
    queryKey: [...voucherKeys.wallet(customerId), status, page], retry: false, staleTime: 0, gcTime: 60000,
    queryFn: async ({ signal }) => {
      const result = await getCustomerVouchers({ status, page, itemPerPage: 12 }, signal)
      if (result.customerId !== customerId) throw new ApiError(401, 'CUSTOMER_SESSION_CHANGED')
      return result
    },
  })
  useEffect(() => {
    if (query.error instanceof ApiError && (query.error.status === 401 || query.error.code === 'CUSTOMER_SESSION_CHANGED'))
      void client.invalidateQueries({ queryKey: customerKey })
  }, [client, query.error])
  return <section className="space-y-4">
    <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl border border-border bg-card p-4">
      <div className="grid min-w-0 flex-1 basis-44 gap-1.5 text-sm sm:max-w-64"><label htmlFor="wallet-voucher-status" className="font-medium">{t('voucher.status')}</label>
        <select id="wallet-voucher-status" className="h-11 w-full rounded-lg border border-input bg-background px-3" value={status}
          onChange={event => setParams({ tab: 'wallet', status: event.target.value })}>
          {voucherStatuses.map(value => <option key={value} value={value}>{t(`voucher.status.${value}`)}</option>)}
        </select>
      </div>
      <Button variant="outline" size="sm" className="min-h-11" disabled={query.isFetching} onClick={() => void query.refetch()}><RefreshCw size={16} aria-hidden="true" />{t('voucher.refresh')}</Button>
    </div>
    {(query.isPending || query.isError || !query.data?.list.length) && <div className="rounded-xl border border-border bg-card px-4">
    <VoucherReadState pending={query.isPending} error={query.error} empty={!query.data?.list.length}
      loadingMessage={t('voucher.loadingStatus', { status: t(`voucher.status.${status}`) })}
      errorLabel={t('voucher.errorStatus', { status: t(`voucher.status.${status}`) })}
      emptyMessage={t(`voucher.empty.${status}`)} onRetry={() => void query.refetch()} />
    {!query.isPending && !query.isError && status === 'AVAILABLE' && !query.data?.list.length &&
      <Link to="/account/vouchers" className={buttonVariants({ variant: 'outline', className: 'mb-4 min-h-11' })}>
        {t('voucher.discover')}<ArrowRight size={16} aria-hidden="true" />
      </Link>}
    </div>}
    {!query.isError && query.data && <>
      <ul className="grid gap-4 md:grid-cols-2">{query.data.list.map(voucher => <li key={voucher.id} className="min-w-0">
        <VoucherWalletCard campaign={voucher.campaign} expiresAt={voucher.expiresAt} upcoming={voucher.status === 'UPCOMING'}
          badge={<Badge variant={voucher.status === 'AVAILABLE' ? 'success' : 'secondary'}>{t(`voucher.status.${voucher.status}`)}</Badge>}
          source={t(`voucher.source.${voucher.source}`)}
          action={voucher.orderId
            ? <Link to={`/account/orders/${voucher.orderId}`} className={buttonVariants({ variant: 'outline', className: 'min-h-11 w-full' })}>{t('voucher.order')}<ArrowRight size={16} aria-hidden="true" /></Link>
            : voucher.status === 'AVAILABLE' && <Link to="/menu" className={buttonVariants({ variant: 'outline', className: 'min-h-11 w-full' })}>{t('voucher.orderFood')}<ArrowRight size={16} aria-hidden="true" /></Link>} />
      </li>)}</ul>
      {(page > 1 || query.data.totalPages > 1) && <Pagination page={page} totalPages={query.data.totalPages} disabled={query.isFetching} onPage={value => setParams({ tab: 'wallet', status, page: String(value) })} />}
    </>}
  </section>
}
