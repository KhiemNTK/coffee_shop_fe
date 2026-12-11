import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { ArrowRight, CalendarDays, Clock, ExternalLink, MapPin, Phone, RefreshCw, ShoppingBag } from 'lucide-react'
import { getPublicStore } from './menu.api'
import { StoreFooter } from './components/store-footer'
import { SiteHeader } from '@/features/storefront/site-header'
import { ApiErrorAlert } from '@/shared/ui/api-error-alert'
import { Button } from '@/shared/ui/button'
import { buttonVariants } from '@/shared/ui/button-variants'
import { cn } from '@/shared/ui/utils'

export default function StoreInformationPage({ section }: { section: 'about' | 'contact' }) {
  const { t } = useTranslation()
  const heading = useRef<HTMLHeadingElement>(null)
  const [year] = useState(() => new Date().getFullYear())
  const store = useQuery({
    queryKey: ['public-store'],
    queryFn: ({ signal }) => getPublicStore(signal),
  })
  const about = section === 'about'
  const name = store.data?.name || 'Coffee Homes'
  const title = `${t(about ? 'storefront.about' : 'storefront.contact')} | ${name}`
  const phone = store.data?.phone?.replace(/[\s().-]/g, '')
  const callUrl = phone && /^\+?\d{7,15}$/.test(phone) ? `tel:${phone}` : undefined
  const address = store.data?.address?.trim()
  const directionsUrl = address
    ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}`
    : undefined
  const storeStatus = store.isPending ? (
    <p role="status" className="text-sm text-muted-foreground">{t('common.loading')}</p>
  ) : store.isError ? (
    <div className="space-y-3">
      <ApiErrorAlert error={store.error} />
      <Button variant="outline" onClick={() => void store.refetch()} disabled={store.isFetching}>
        <RefreshCw size={16} aria-hidden="true" />{t('common.retry')}
      </Button>
    </div>
  ) : null

  useEffect(() => {
    const previous = document.title
    document.title = title
    return () => {
      document.title = previous
    }
  }, [title])
  useEffect(() => {
    window.scrollTo(0, 0)
    heading.current?.focus({ preventScroll: true })
  }, [section])

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <SiteHeader />
      <main className="flex-1">
        {about ? <>
        <section className="overflow-hidden border-b border-border bg-primary/5">
            <div className="mx-auto grid max-w-7xl items-center gap-7 px-4 py-8 sm:px-6 sm:py-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-12">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-primary dark:text-emerald-300">{t('storefront.about')}</p>
                <h1 ref={heading} tabIndex={-1} className="mt-3 break-words text-4xl font-bold leading-tight tracking-tight outline-none sm:text-6xl">{name}</h1>
                <p className="mt-4 max-w-lg text-base leading-relaxed text-muted-foreground sm:text-lg">{t('store.aboutIntro')}</p>
                <div className="mt-6 flex flex-wrap gap-3">
                  <Link to="/menu" className={buttonVariants({ className: 'min-h-11' })}>
                    {t('storefront.menu')}<ArrowRight size={16} aria-hidden="true" />
                  </Link>
                  <Link to="/reservations" className={buttonVariants({ variant: 'outline', className: 'min-h-11' })}>
                    <CalendarDays size={16} aria-hidden="true" />{t('storefront.reserve')}
                  </Link>
                </div>
              </div>
              <img
                src="/hero-coffee-640.webp"
                srcSet="/hero-coffee-640.webp 640w, /hero-coffee.webp 1376w"
                sizes="(min-width: 1024px) 42vw, calc(100vw - 2rem)"
                width={1376}
                height={768}
                fetchPriority="high"
                alt=""
                className="aspect-[16/10] w-full rounded-2xl object-cover object-[65%_center] lg:aspect-[4/3]"
              />
            </div>
        </section>

        <section
          aria-labelledby="store-visit-heading"
          className="mx-auto min-h-64 max-w-7xl px-4 py-10 sm:px-6 sm:py-12"
        >
          <h2 id="store-visit-heading" className="mb-5 text-2xl font-bold tracking-tight sm:text-3xl">
            {t('store.visitHeading')}
          </h2>
          {storeStatus ?? (
            <div className={cn(address && 'grid gap-4 lg:grid-cols-5')}>
              <dl className="grid gap-6 rounded-2xl border border-border bg-card p-5 sm:p-6 lg:col-span-2">
                <div className="space-y-3">
                  <dt className="flex items-center gap-2 font-semibold">
                    <MapPin
                      size={20}
                      className="text-primary dark:text-emerald-300"
                      aria-hidden="true"
                    />
                    {t('store.address')}
                  </dt>
                  <dd className="space-y-4">
                    <p className="max-w-xl break-words leading-relaxed text-muted-foreground">
                      {address || t('store.addressMissing')}
                    </p>
                    {directionsUrl && (
                      <a
                        href={directionsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={buttonVariants({
                          variant: 'outline',
                          className: 'min-h-11 rounded-md',
                        })}
                      >
                        {t('store.directions')}
                        <ExternalLink size={16} aria-hidden="true" />
                      </a>
                    )}
                  </dd>
                </div>
                <div className="space-y-2 border-t border-border pt-5">
                  <dt className="flex items-center gap-2 font-semibold">
                    <Clock size={20} className="text-primary dark:text-emerald-300" aria-hidden="true" />
                    {t('storefront.serviceHours')}
                  </dt>
                  <dd className="leading-relaxed text-muted-foreground">{t('storefront.dailyHours')}</dd>
                </div>
                <div className="space-y-3 border-t border-border pt-5">
                  <dt className="flex items-center gap-2 font-semibold">
                    <Phone
                      size={20}
                      className="text-primary dark:text-emerald-300"
                      aria-hidden="true"
                    />
                    {t('store.phone')}
                  </dt>
                  <dd className="space-y-4">
                    <p className="break-words text-lg font-semibold tabular-nums">
                      {store.data?.phone || t('store.phoneMissing')}
                    </p>
                    {callUrl && (
                      <a
                        href={callUrl}
                        className={buttonVariants({
                          variant: 'outline',
                          className: 'min-h-11 rounded-md',
                        })}
                      >
                        <Phone size={16} aria-hidden="true" />
                        {t('store.call')}
                      </a>
                    )}
                  </dd>
                </div>
              </dl>
              {address && <StoreMap key={address} address={address} />}
            </div>
          )}
        </section>
        </> : <StoreContact name={name} heading={heading} phone={store.data?.phone} callUrl={callUrl} storeStatus={storeStatus} />}
      </main>
      <StoreFooter storeData={store.data ?? undefined} copyrightYear={year} />
    </div>
  )
}

function StoreContact({ name, heading, phone, callUrl, storeStatus }: {
  name: string
  heading: RefObject<HTMLHeadingElement | null>
  phone?: string | null
  callUrl?: string
  storeStatus: ReactNode
}) {
  const { t } = useTranslation()
  const actions = [
    { icon: ShoppingBag, title: t('takeaway.lookupHeading'), detail: t('store.contactOrderHelp'), to: '/order?view=lookup', label: t('takeaway.lookup') },
    { icon: CalendarDays, title: t('storefront.reserve'), detail: t('store.contactReservationHelp'), to: '/reservations', label: t('storefront.reserve') },
  ]

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:space-y-8 sm:px-6 sm:py-12">
      <header className="max-w-2xl space-y-3">
        <h1 ref={heading} tabIndex={-1} className="break-words text-3xl font-bold tracking-tight outline-none sm:text-4xl">
          {t('store.contactTitle', { name })}
        </h1>
        <p className="text-base leading-relaxed text-muted-foreground">{t('store.contactIntro')}</p>
      </header>
      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <section className="flex min-w-0 flex-col items-start gap-4 rounded-2xl bg-primary p-5 text-primary-foreground sm:p-7">
          <span className="grid size-11 place-items-center rounded-xl bg-white/15"><Phone size={21} aria-hidden="true" /></span>
          <h2 className="text-lg font-semibold">{t('store.phone')}</h2>
          {storeStatus ? <div className="w-full rounded-lg bg-card p-3 text-foreground">{storeStatus}</div> : <>
            <p className={cn('break-words tabular-nums', callUrl ? 'text-2xl font-bold sm:text-3xl' : 'text-sm')}>{phone?.trim() || t('store.phoneMissing')}</p>
            {callUrl && <a href={callUrl} className={buttonVariants({ variant: 'outline', className: 'min-h-11 bg-card text-foreground' })}>
              {t('store.call')}<ArrowRight size={16} aria-hidden="true" />
            </a>}
          </>}
          <p className="mt-auto flex w-full items-start gap-2 border-t border-white/25 pt-4 text-sm leading-relaxed">
            <Clock size={16} className="mt-0.5 shrink-0" aria-hidden="true" />{t('storefront.dailyHours')}
          </p>
        </section>
        <div className="grid gap-4">
          {actions.map(({ icon: Icon, title, detail, to, label }) => (
            <section key={to} className="flex min-w-0 items-start gap-3 rounded-2xl border border-border bg-card p-4 sm:p-5">
              <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary dark:text-emerald-300"><Icon size={20} aria-hidden="true" /></span>
              <div className="min-w-0 space-y-2">
                <h2 className="text-base font-semibold">{title}</h2>
                <p className="text-sm leading-relaxed text-muted-foreground">{detail}</p>
                <Link to={to} className="inline-flex min-h-10 items-center gap-2 rounded-md text-sm font-semibold text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary dark:text-emerald-300">
                  {label}<ArrowRight size={16} aria-hidden="true" className="shrink-0" />
                </Link>
              </div>
            </section>
          ))}
        </div>
      </div>
      <Link to="/about" className="inline-flex min-h-11 items-center gap-2 rounded-md text-sm font-semibold text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary dark:text-emerald-300">
        <MapPin size={16} aria-hidden="true" />{t('store.contactFindUs')}<ArrowRight size={16} aria-hidden="true" />
      </Link>
    </div>
  )
}

function StoreMap({ address }: { address: string }) {
  const { t } = useTranslation()
  const [visible, setVisible] = useState(false)
  const params = new URLSearchParams({ q: address, output: 'embed' })
  return (
    <div className="grid min-h-72 overflow-hidden rounded-2xl border border-border bg-primary/5 lg:col-span-3">
      {visible ? (
        <iframe
          title={t('store.mapTitle')}
          src={`https://www.google.com/maps?${params}`}
          loading="lazy"
          referrerPolicy="no-referrer"
          className="min-h-72 h-full w-full border-0"
        />
      ) : (
        <div className="flex flex-col items-center justify-center gap-4 bg-[radial-gradient(ellipse_at_center,var(--color-card),transparent_75%)] p-6 text-center">
          <span className="grid size-12 place-items-center rounded-xl border border-border bg-card text-primary dark:text-emerald-300">
            <MapPin size={24} aria-hidden="true" />
          </span>
          <Button variant="outline" className="min-h-11" onClick={() => setVisible(true)}>{t('store.showMap')}</Button>
        </div>
      )}
    </div>
  )
}
