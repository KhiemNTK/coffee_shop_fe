import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useQuery } from '@tanstack/react-query'
import { useOutletContext, useSearchParams } from 'react-router-dom'
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Coins,
  History,
  Lock,
  PlusCircle,
  Send,
  Wallet,
  X,
} from 'lucide-react'
import { type Session } from '../auth/session'
import { getCurrentShift } from './cashier-shifts.api'
import { Button, Tabs, TabsContent, TabsList, TabsTrigger, cn } from '../../shared/ui'
import { CurrentShiftTab } from './components/current-shift-tab'
import { CashHandoversTab } from './components/cash-handovers-tab'
import { ExpenseRequestsTab } from './components/expense-requests-tab'
import { FundsTab } from './components/funds-tab'
import { ShiftHistoryTab } from './components/shift-history-tab'

type MainTab = 'current' | 'handovers' | 'expenses' | 'funds' | 'history'

export default function CashierShiftPage() {
  const { t } = useTranslation()
  const { employee, access } = useOutletContext<Session>()

  // Permissions
  const canReadCurrent = access.has(
    '/cashier-shifts_current',
  )
  const canOpen = access.has('/cashier-shifts_open')
  const canClose = access.has(
    '/cashier-shifts_close',
  )
  const canTransact = access.has(
    '/cashier-shifts_transactions-create',
  )
  const canReadShifts = access.has(
    '/cashier-shifts_read',
  )
  const canReviewExpenses = access.has(
    '/cashier-shifts_expenses-review',
  )
  const canCreateHandover = access.has(
    '/cash-handovers_create',
  )
  const canReadHandovers = access.has(
    '/cash-handovers_read',
  )
  const canReviewHandover = access.has(
    '/cash-handovers_review',
  )
  const canSettleHandover = access.has(
    '/cash-handovers_settle',
  )
  const canReadFunds = access.has('/funds_read')
  const canManageFunds =
    canReadFunds && access.has('/funds_manage')

  const [params, setParams] = useSearchParams()
  const availableTabs: MainTab[] = []
  if (canReadCurrent) availableTabs.push('current')
  if (canReadShifts) availableTabs.push('history')
  if (canReadHandovers || canCreateHandover) availableTabs.push('handovers')
  if (canReviewExpenses) availableTabs.push('expenses')
  if (canReadFunds) availableTabs.push('funds')
  const activeTab = availableTabs.find(tab => tab === params.get('tab')) ?? availableTabs[0]
  function setActiveTab(tab: MainTab) {
    setParams(previous => {
      const next = new URLSearchParams(previous)
      next.set('tab', tab)
      return next
    })
  }

  // Feedback notifications
  const [actionError, setActionError] = useState<string | null>(null)
  const [actionSuccess, setActionSuccess] = useState<string | null>(null)
  const errorRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (actionError) errorRef.current?.focus()
  }, [actionError])

  const clearFeedback = () => {
    setActionError(null)
    setActionSuccess(null)
  }

  // Coordinated global modal states
  const [isCreateHandoverModalOpen, setIsCreateHandoverModalOpen] =
    useState(false)
  const [createHandoverShiftId, setCreateHandoverShiftId] = useState('')
  const [isCreateFundModalOpen, setIsCreateFundModalOpen] = useState(false)

  // Current shift query for header indicator
  const currentShiftQuery = useQuery({
    queryKey: ['private', employee.id, 'cashier-shift', 'current'],
    queryFn: ({ signal }) => getCurrentShift(signal),
    enabled: canReadCurrent,
  })

  return (
    <Tabs value={activeTab ?? ''} onValueChange={value => setActiveTab(value as MainTab)} className="@container mx-auto flex w-full min-w-0 max-w-[100rem] flex-col gap-4 pb-8 sm:gap-5">
      {/* HEADER */}
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-card p-4 shadow-xs sm:p-5">
        <div>
          <div className="flex min-w-0 items-start gap-3">
            <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
              <Coins className="size-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
                {t('cash.page.title')}
              </h1>
              <p className="mt-1 max-w-[65ch] text-sm leading-relaxed text-muted-foreground">
                {t('cash.page.description')}
              </p>
            </div>
          </div>
        </div>

        {/* Global Action Quick Buttons */}
        <div className="flex w-full flex-wrap items-center gap-2 @min-[31rem]:w-auto">
          {canCreateHandover && (
            <Button
              variant="default"
              size="sm"
              onClick={() => {
                setCreateHandoverShiftId('')
                setIsCreateHandoverModalOpen(true)
                setActiveTab('handovers')
              }}
              className="min-h-10 gap-2"
            >
              <Send className="size-4" aria-hidden="true" />
              {t('cash.page.createHandover')}
            </Button>
          )}
          {canManageFunds && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setIsCreateFundModalOpen(true)
                setActiveTab('funds')
              }}
              className="min-h-10 gap-2"
            >
              <PlusCircle className="size-4" aria-hidden="true" />
              {t('cash.page.createFund')}
            </Button>
          )}
        </div>
      </header>

      {/* FEEDBACK BANNERS */}
      {actionError && (
        <div ref={errorRef} role="alert" tabIndex={-1} className="flex items-center gap-3 p-4 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-sm">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <div className="flex-1 font-medium">{actionError}</div>
          <Button variant="ghost" size="icon" onClick={clearFeedback} aria-label={t('common.close')} title={t('common.close')}>
            <X className="w-4 h-4" aria-hidden="true" />
          </Button>
        </div>
      )}

      {actionSuccess && (
        <div role="status" className="flex items-center gap-3 p-4 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-400 text-sm">
          <CheckCircle2 className="w-5 h-5 shrink-0" />
          <div className="flex-1 font-medium">{actionSuccess}</div>
          <Button variant="ghost" size="icon" onClick={clearFeedback} aria-label={t('common.close')} title={t('common.close')}>
            <X className="w-4 h-4" aria-hidden="true" />
          </Button>
        </div>
      )}

      {/* TABS NAVIGATION */}
      {availableTabs.length > 0 && <TabsList aria-label={t('cash.page.title')} className="grid w-full items-stretch gap-1.5 rounded-xl border border-border bg-muted/45 p-1.5 @min-[22rem]:grid-cols-2 @min-[45rem]:grid-cols-3 @min-[68rem]:grid-cols-5">
        {([
          { value: 'current', label: t('cash.page.current'), icon: Lock },
          { value: 'handovers', label: t('cash.page.handovers'), icon: Send },
          { value: 'expenses', label: t('cash.page.expenses'), icon: Wallet },
          { value: 'funds', label: t('cash.page.funds'), icon: Building2 },
          { value: 'history', label: t('cash.page.history'), icon: History },
        ] as const).filter(tab => availableTabs.includes(tab.value)).map(({ value, label, icon: Icon }) => (
          <TabsTrigger key={value} value={value} className={cn(
            'min-h-11 min-w-0 justify-start gap-2 whitespace-normal rounded-lg border px-2.5 py-2 text-left leading-tight sm:px-3',
            activeTab === value ? 'border-primary/25 bg-card text-primary shadow-xs dark:bg-primary/15 dark:text-foreground' : 'border-transparent text-muted-foreground hover:bg-card/70',
          )}>
            <Icon className="size-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0 [overflow-wrap:anywhere]">{label}</span>
            {value === 'current' && currentShiftQuery.data?.status === 'OPEN' && <><span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-emerald-500" /><span className="sr-only">{t('cash.shiftOpen')}</span></>}
          </TabsTrigger>
        ))}
      </TabsList>}

      {!availableTabs.length && <p role="alert">{t('cash.page.accessRequired')}</p>}

      {/* ACTIVE TAB CONTENT */}
      {canReadCurrent && <TabsContent value="current" className="mt-0">
        <CurrentShiftTab
          employeeId={employee.id}
          canOpen={canOpen && canReadFunds}
          canClose={canClose}
          canTransact={canTransact}
          canCreateHandover={canCreateHandover}
          onOpenCreateHandover={(shiftId) => {
            if (shiftId) setCreateHandoverShiftId(shiftId)
            setIsCreateHandoverModalOpen(true)
            setActiveTab('handovers')
          }}
          onError={(msg) => {
            clearFeedback()
            setActionError(msg)
          }}
          onSuccess={(msg) => {
            clearFeedback()
            setActionSuccess(msg)
          }}
        />
      </TabsContent>}

      {(canReadHandovers || canCreateHandover) && <TabsContent value="handovers" className="mt-0">
        <CashHandoversTab
          employeeId={employee.id}
          canCreateHandover={canCreateHandover}
          canReadHandovers={canReadHandovers}
          canReadFunds={canReadFunds}
          canReviewHandover={canReviewHandover}
          canSettleHandover={canSettleHandover}
          isCreateModalOpen={isCreateHandoverModalOpen}
          setIsCreateModalOpen={setIsCreateHandoverModalOpen}
          createHandoverShiftId={createHandoverShiftId}
          setCreateHandoverShiftId={setCreateHandoverShiftId}
          onError={(msg) => {
            clearFeedback()
            setActionError(msg)
          }}
          onSuccess={(msg) => {
            clearFeedback()
            setActionSuccess(msg)
          }}
        />
      </TabsContent>}

      {canReviewExpenses && <TabsContent value="expenses" className="mt-0">
        <ExpenseRequestsTab
          onError={(msg) => {
            clearFeedback()
            setActionError(msg)
          }}
          onSuccess={(msg) => {
            clearFeedback()
            setActionSuccess(msg)
          }}
        />
      </TabsContent>}

      {canReadFunds && <TabsContent value="funds" className="mt-0">
        <FundsTab
          canManageFunds={canManageFunds}
          isCreateModalOpen={isCreateFundModalOpen}
          setIsCreateModalOpen={setIsCreateFundModalOpen}
          onError={(msg) => {
            clearFeedback()
            setActionError(msg)
          }}
          onSuccess={(msg) => {
            clearFeedback()
            setActionSuccess(msg)
          }}
        />
      </TabsContent>}

      {canReadShifts && <TabsContent value="history" className="mt-0"><ShiftHistoryTab /></TabsContent>}
    </Tabs>
  )
}
