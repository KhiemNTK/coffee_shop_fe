import { useTranslation } from 'react-i18next'
import { roleLabel } from '@/shared/auth/role-label'
import type { ReactNode } from 'react'
import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { Link, useOutletContext } from 'react-router-dom'
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChefHat,
  Coins,
  RefreshCw,
  ShoppingBag,
  UserRound,
} from 'lucide-react'
import type { Session } from './session'
import { visibleStaffDestinations } from './staff-navigation'
import { getCurrentShift } from '../cashier-shifts/cashier-shifts.api'
import { getKitchenWorkload, kitchenKeys } from '../kitchen/kitchen.api'
import { getPendingOnlineOrders, onlineOrderKeys } from '../online-orders/online-orders.api'
import { operationsApi } from '../operations/operations.api'
import { errorMessage } from '@/shared/api/client'
import { formatStoreDateTime } from '@/shared/lib/store-time'
import { Badge, Button } from '@/shared/ui'
import { cn } from '@/shared/ui/utils'

type ReadState = Pick<
  UseQueryResult,
  'isPending' | 'isError' | 'error' | 'isFetching' | 'dataUpdatedAt' | 'refetch'
>

function WorkSection({
  title,
  query,
  children,
  action,
}: {
  title: string
  query: ReadState
  children: ReactNode
  action: { to: string; label: string }
}) {
  const { t: translate } = useTranslation()
  return (
    <section
      aria-label={title}
      className="flex min-w-0 flex-col rounded-2xl border border-border bg-card p-4 shadow-xs sm:p-5"
    >
      <header className="mb-3 flex min-h-10 items-start justify-between gap-2 border-b border-border pb-2">
        <h2 className="min-w-0 break-words pt-1 text-sm font-semibold leading-snug text-foreground">
          {title}
        </h2>
        <Button
          variant="ghost"
          size="icon"
          title={`${translate('common.refresh')} ${title}`}
          aria-label={`${translate('common.refresh')} ${title}`}
          disabled={query.isFetching}
          onClick={() => void query.refetch()}
          className="size-9 shrink-0 text-muted-foreground hover:text-foreground"
        >
          <RefreshCw className={cn('h-3.5 w-3.5', query.isFetching && 'animate-spin')} aria-hidden="true" />
        </Button>
      </header>

      <div className="flex-1">
        {query.isError ? (
          <p role="alert" className="text-sm font-semibold text-destructive">
            {errorMessage(query.error)}
          </p>
        ) : query.isPending ? (
          <p role="status" className="text-sm text-muted-foreground animate-pulse py-2">
            {translate('common.loadingPlain')} {title.toLowerCase()}...
          </p>
        ) : (
          children
        )}
      </div>

      <footer className="mt-3 border-t border-border pt-2">
        <Link to={action.to} className="inline-flex min-h-10 items-center gap-2 rounded-md text-sm font-semibold text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary dark:text-foreground">
          {action.label}<ArrowRight className="size-4 shrink-0" aria-hidden="true" />
        </Link>
        {!query.isPending && !query.isError && (
          <p className="text-xs leading-relaxed text-muted-foreground tabular-nums">
            {translate('common.update')} · {formatStoreDateTime(new Date(query.dataUpdatedAt).toISOString())}
          </p>
        )}
      </footer>
    </section>
  )
}

export default function StaffHome() {
  const { t: translate } = useTranslation()
  const { employee, authorization, access } = useOutletContext<Session>()
  const can = access.has
  const canOpenShift = access.hasAll('/cashier-shifts_current', '/cashier-shifts_open', '/funds_read')
  const destinations = visibleStaffDestinations(authorization.permissionKeys)

  const shift = useQuery({
    queryKey: ['private', employee.id, 'cashier-shift', 'current'],
    queryFn: ({ signal }) => getCurrentShift(signal),
    enabled: can('/cashier-shifts_current'),
    refetchInterval: 30_000,
  })

  const kitchen = useQuery({
    queryKey: kitchenKeys.workload(employee.id),
    queryFn: ({ signal }) => getKitchenWorkload(signal),
    enabled: can('/kitchen-tickets_read'),
    refetchInterval: 30_000,
  })

  const pending = useQuery({
    queryKey: [...onlineOrderKeys.all(employee.id), 'pending-summary'],
    queryFn: ({ signal }) => getPendingOnlineOrders({ page: 1, itemPerPage: 1 }, signal),
    enabled: can('/online-orders_read'),
    refetchInterval: 30_000,
  })

  const exceptions = useQuery({
    queryKey: ['management-exceptions-summary', employee.id],
    queryFn: ({ signal }) => operationsApi.getManagementExceptionsSummary(signal),
    enabled: can('/management-exceptions_read'),
    refetchInterval: 30_000,
  })

  const isRefreshingAll =
    shift.isFetching || kitchen.isFetching || pending.isFetching || exceptions.isFetching

  function handleRefreshAll() {
    if (can('/cashier-shifts_current')) void shift.refetch()
    if (can('/kitchen-tickets_read')) void kitchen.refetch()
    if (can('/online-orders_read')) void pending.refetch()
    if (can('/management-exceptions_read')) void exceptions.refetch()
  }

  // Derive operational metrics
  const activeKitchenTickets =
    kitchen.data?.stations.reduce((sum, s) => sum + s.openTicketCount, 0) ?? 0
  const overdueKitchenTickets =
    kitchen.data?.stations.reduce((sum, s) => sum + s.overdueTicketCount, 0) ?? 0
  const totalExceptions = exceptions.data?.total ?? 0
  const isShiftClosed = !shift.data && !shift.isPending && !shift.isError
  const operationalQueries = [
    { allowed: can('/cashier-shifts_current'), query: shift },
    { allowed: can('/kitchen-tickets_read'), query: kitchen },
    { allowed: can('/online-orders_read'), query: pending },
    { allowed: can('/management-exceptions_read'), query: exceptions },
  ].filter(({ allowed }) => allowed)
  const operationalError = operationalQueries.some(({ query }) => query.isError)
  const operationalReady = operationalQueries.length > 0
    && operationalQueries.every(({ query }) => query.isSuccess)

  // Attention strip signals
  const hasUrgentIssues =
    overdueKitchenTickets > 0 || totalExceptions > 0 || (canOpenShift && isShiftClosed)

  return (
    <div className="@container mx-auto max-w-[100rem] min-w-0 space-y-5 pb-10">
      {/* 1. Page Header (SaaS Standard) */}
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-card p-4 shadow-xs sm:p-5">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary text-primary-foreground font-extrabold text-lg shadow-sm">
            {employee.fullName.slice(0, 2).toUpperCase()}
          </div>
          <div className="min-w-0">
            <h1 className="break-words text-xl font-bold tracking-tight text-foreground sm:text-2xl">{translate('nav.workdesk')}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
              <span className="break-words">{employee.fullName}</span>
              {authorization.roleNames.map((role) => (
                <span
                  key={role}
                  className="rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-semibold text-muted-foreground border border-border/60"
                >
                  {roleLabel(translate, role)}
                </span>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleRefreshAll}
            disabled={isRefreshingAll}
            className="min-h-10 gap-1.5 font-semibold"
            title="Làm mới toàn bộ chỉ số vận hành"
          >
            <RefreshCw className={cn('h-3.5 w-3.5', isRefreshingAll && 'animate-spin')} />
            <span>Làm mới</span>
          </Button>

          <Link
            to="/staff/account"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-border bg-card px-3.5 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary"
          >
            <UserRound className="h-3.5 w-3.5 text-muted-foreground" />
            <span>{translate('auth.myAccount')}</span>
          </Link>
        </div>
      </header>

      {/* 2. Critical Attention Strip (Rendered ONLY if genuine actionable signals exist) */}
      {hasUrgentIssues && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-2xl border border-amber-400/60 bg-amber-50/70 p-4 dark:border-amber-700/60 dark:bg-amber-950/30 text-foreground flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs animate-in fade-in-50 duration-200"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-white shadow-2xs">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-bold text-amber-900 dark:text-amber-200 uppercase tracking-wider">
                Cần chú ý vận hành
              </p>
              <p className="text-xs sm:text-sm font-semibold text-foreground mt-0.5">
                {overdueKitchenTickets > 0 && (
                  <span>{overdueKitchenTickets} phiếu bếp quá hạn</span>
                )}
                {overdueKitchenTickets > 0 && totalExceptions > 0 && <span> · </span>}
                {totalExceptions > 0 && (
                  <span>{totalExceptions} việc cần xử lý ở trung tâm vận hành</span>
                )}
                {isShiftClosed && canOpenShift && (
                  <span>
                    {(overdueKitchenTickets > 0 || totalExceptions > 0) && ' · '}
                    {translate('auth.noOpenShift')}
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {overdueKitchenTickets > 0 && can('/kitchen-tickets_read') && (
              <Link
                to="/staff/kitchen"
                className="inline-flex items-center gap-1 text-xs font-bold text-amber-800 hover:text-amber-950 dark:text-amber-300 dark:hover:text-amber-100 bg-amber-100 dark:bg-amber-900/60 px-3 py-1.5 rounded-lg transition-colors"
              >
                <span>Xử lý bếp</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            )}
            {totalExceptions > 0 && can('/management-exceptions_read') && (
              <Link
                to="/staff/operations"
                className="inline-flex items-center gap-1 text-xs font-bold text-amber-800 hover:text-amber-950 dark:text-amber-300 dark:hover:text-amber-100 bg-amber-100 dark:bg-amber-900/60 px-3 py-1.5 rounded-lg transition-colors"
              >
                <span>Mở trung tâm vận hành</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            )}
          </div>
        </div>
      )}

      {/* 3. 4-Column KPI Grid (First Viewport Operational Signals) */}
      {operationalQueries.length > 0 && <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,16rem),1fr))] gap-4">
        {/* KPI 1: Ca thu ngân */}
        {can('/cashier-shifts_current') && (
          <WorkSection title={translate('auth.myShift')} query={shift} action={{ to: '/staff/shifts', label: translate('auth.openShiftWork') }}>
            {shift.data ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 dark:bg-emerald-950 px-2.5 py-0.5 text-xs font-bold text-emerald-800 dark:text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>{translate('auth.shiftOpen')}</span>
                  </span>
                  <Coins className="h-5 w-5 text-emerald-600" />
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">{translate('auth.fund')}</p>
                  <p className="break-words text-base font-bold text-foreground">
                    {shift.data.fund?.name ?? translate('common.unavailable')}
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 dark:bg-amber-950 px-2.5 py-0.5 text-xs font-bold text-amber-800 dark:text-amber-300">
                    <AlertCircle className="h-3.5 w-3.5" />
                    <span>Chưa mở ca</span>
                  </span>
                  <Coins className="h-5 w-5 text-muted-foreground" />
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {translate('auth.noOpenShift')}
                </p>
              </div>
            )}
          </WorkSection>
        )}

        {/* KPI 2: Đơn mang đi */}
        {can('/online-orders_read') && (
          <WorkSection title={translate('auth.pendingTakeaway')} query={pending} action={{ to: '/staff/online-orders?tab=pending', label: translate('auth.acceptOrders') }}>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-3xl font-extrabold text-foreground tabular-nums">
                  {pending.data?.totalItems ?? 0}
                </span>
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <ShoppingBag className="h-5 w-5" />
                </div>
              </div>
              <p className="text-xs text-muted-foreground font-medium">Đơn đang chờ tiếp nhận</p>
            </div>
          </WorkSection>
        )}

        {/* KPI 3: Bếp & Pha chế */}
        {can('/kitchen-tickets_read') && (
          <WorkSection title={translate('auth.kitchenLoad')} query={kitchen} action={{ to: '/staff/kitchen', label: translate('nav.kitchen') }}>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-3xl font-extrabold text-foreground tabular-nums">
                  {activeKitchenTickets}
                </span>
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <ChefHat className="h-5 w-5" />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-muted-foreground">Phiếu đang chế biến</span>
                {overdueKitchenTickets > 0 && (
                  <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-[11px] font-bold text-destructive">
                    {overdueKitchenTickets} trễ
                  </span>
                )}
              </div>
            </div>
          </WorkSection>
        )}

        {/* KPI 4: Việc cần quản lý xử lý */}
        {can('/management-exceptions_read') && (
          <WorkSection title={translate('auth.managerTasks')} query={exceptions} action={{ to: '/staff/operations', label: translate('auth.openOperations') }}>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-3xl font-extrabold text-foreground tabular-nums">
                  {exceptions.data?.total ?? 0}
                </span>
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <Activity className="h-5 w-5" />
                </div>
              </div>
              <p className="text-xs text-muted-foreground font-medium">Sự cố & Ngoại lệ cần duyệt</p>
            </div>
          </WorkSection>
        )}
      </div>}

      {/* 4. 2-Column Operational Panels (7/5 Split on Desktop) */}
      <div className={cn('grid min-w-0 items-start gap-4', can('/kitchen-tickets_read') && '@min-[55rem]:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]')}>
        {/* Left Column (7 cols): Việc cần xử lý / Priority Action Queue */}
        <div className="min-w-0">
          <div className="rounded-2xl border border-border/80 bg-card p-5 sm:p-6 shadow-xs">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
              <div>
                <h2 className="text-base font-semibold text-foreground">Việc cần xử lý</h2>
              </div>
              {can('/management-exceptions_read') && (
                <Link
                  to="/staff/operations"
                  className="flex min-h-10 items-center gap-1 text-sm font-semibold text-primary hover:underline dark:text-foreground"
                >
                  <span>Xem tất cả</span>
                  <span>&rarr;</span>
                </Link>
              )}
            </div>

            <div className="space-y-2.5">
              {/* Overdue kitchen tickets banner item */}
              {overdueKitchenTickets > 0 && can('/kitchen-tickets_read') && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/20 bg-destructive/5 p-3.5">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="rounded-full bg-destructive/20 px-2 py-0.5 text-[11px] font-bold text-destructive shrink-0">
                      Quá hạn
                    </span>
                    <div className="min-w-0">
                      <p className="break-words text-sm font-semibold text-foreground">
                        {overdueKitchenTickets} phiếu chế biến trễ thời gian cam kết
                      </p>
                      <p className="text-[11px] text-muted-foreground">Ưu tiên hoàn tất cho khách tại quầy & giao đi</p>
                    </div>
                  </div>
                  <Link
                    to="/staff/kitchen"
                    className="shrink-0 rounded-lg bg-destructive px-3 py-1.5 text-xs font-bold text-white hover:bg-destructive/90 transition-colors ml-2"
                  >
                    Xem KDS
                  </Link>
                </div>
              )}

              {/* Unopened cashier shift item */}
              {isShiftClosed && canOpenShift && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400/40 bg-amber-50/50 p-3.5 dark:bg-amber-950/25">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="rounded-full bg-amber-200 px-2 py-0.5 text-[11px] font-bold text-amber-900 shrink-0">
                      Chờ mở ca
                    </span>
                    <div className="min-w-0">
                      <p className="break-words text-sm font-semibold text-foreground">
                        {translate('auth.noOpenShift')}
                      </p>
                      <p className="text-[11px] text-muted-foreground">{translate('auth.shiftRequiredSelf')}</p>
                    </div>
                  </div>
                  <Link
                    to="/staff/shifts"
                    className="shrink-0 rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-white hover:bg-primary/90 transition-colors ml-2"
                  >
                    {translate('auth.openMyShift')}
                  </Link>
                </div>
              )}

              {/* Pending online orders item */}
              {(pending.data?.totalItems ?? 0) > 0 && can('/online-orders_read') && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/30 p-3.5">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="rounded-full bg-primary/20 px-2 py-0.5 text-[11px] font-bold text-primary shrink-0">
                      Đơn online
                    </span>
                    <div className="min-w-0">
                      <p className="break-words text-sm font-semibold text-foreground">
                        {pending.data?.totalItems} đơn hàng mang đi cần duyệt
                      </p>
                      <p className="text-[11px] text-muted-foreground">Kiểm tra nguyên liệu và xác nhận thời gian nhận món</p>
                    </div>
                  </div>
                  <Link
                    to="/staff/online-orders?tab=pending"
                    className="shrink-0 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-bold text-foreground hover:bg-muted transition-colors ml-2"
                  >
                    Tiếp nhận
                  </Link>
                </div>
              )}

              {totalExceptions > 0 && can('/management-exceptions_read') && (
                <Link to="/staff/operations" className="flex min-h-12 flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/30 p-3.5 transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary">
                  <span className="flex min-w-0 items-center gap-3 text-sm font-semibold">
                    <Activity className="size-5 shrink-0 text-primary" aria-hidden="true" />
                    {translate('workdesk.managementPending', { count: totalExceptions })}
                  </span>
                  <ArrowRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                </Link>
              )}

              {/* Zero incidents empty state */}
              {!operationalReady && (
                <p role={operationalError ? 'alert' : 'status'} className={cn('p-4 text-sm', operationalError ? 'text-destructive' : 'text-muted-foreground')}>
                  {translate(operationalError ? 'workdesk.unavailable' : operationalQueries.length ? 'workdesk.checking' : 'workdesk.noAccess')}
                </p>
              )}
              {operationalReady && !overdueKitchenTickets && !totalExceptions && !(canOpenShift && isShiftClosed) && (pending.data?.totalItems ?? 0) === 0 && (
                <div className="text-center py-8 px-4 rounded-xl border border-dashed border-border/80">
                  <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-600 mb-2" />
                  <p className="text-sm font-medium text-foreground">
                    {translate('workdesk.noIssues')}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right Column (5 cols): Vận hành chi tiết theo trạm & ca */}
        {can('/kitchen-tickets_read') && <div className="min-w-0">
          <div className="rounded-2xl border border-border/80 bg-card p-5 sm:p-6 shadow-xs space-y-4">
            <div className="border-b border-border/60 pb-3">
              <h2 className="text-base font-semibold text-foreground">Tải lượng bếp theo trạm</h2>
            </div>

            {kitchen.isError ? (
                <p role="alert" className="text-sm text-destructive">{errorMessage(kitchen.error)}</p>
              ) : kitchen.isPending ? (
                <p role="status" className="text-sm text-muted-foreground">{translate('common.loadingPlain')}</p>
              ) : kitchen.data?.stations && kitchen.data.stations.length > 0 ? (
                <ul className="divide-y divide-border/60 text-xs sm:text-sm">
                  {[...kitchen.data.stations].sort((a, b) =>
                    b.overdueTicketCount - a.overdueTicketCount || b.openTicketCount - a.openTicketCount
                  ).map((station) => (
                    <li key={station.stationId}>
                      <Link
                        to={'/staff/kitchen?stationId=' + station.stationId}
                        className="group flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-lg px-2 py-2.5 transition-colors hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-primary"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <ChefHat className="h-4 w-4 text-primary shrink-0" />
                          <span className="break-words font-medium text-foreground transition-colors group-hover:text-primary">
                            {station.stationName}
                          </span>
                        </div>
                        <span className="flex flex-wrap items-center gap-1.5 font-semibold tabular-nums">
                          <span>{station.openTicketCount} phiếu</span>
                          {station.overdueTicketCount > 0 && <Badge variant="destructive">{station.overdueTicketCount} trễ</Badge>}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-muted-foreground py-3 text-center">
                  Không có trạm pha chế nào đang hoạt động.
                </p>
              )}
          </div>
        </div>}
      </div>

      {/* 5. Quick Actions / Shortcuts (Compact & Accessible) */}
      <section aria-labelledby="staff-workdesk" className="rounded-2xl border border-border/80 bg-card p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex items-center justify-between border-b border-border/60 pb-3">
          <div>
            <h2 id="staff-workdesk" className="text-base font-extrabold text-foreground">
              {translate('workdesk.shortcuts')}
            </h2>
          </div>
          <span className="text-xs font-semibold text-muted-foreground">
            {destinations.length} phân hệ khả dụng
          </span>
        </div>

        {destinations.length ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
            {destinations.map((destination) => (
              <Link
                key={destination.path}
                to={'/staff/' + destination.path}
                className="group flex min-w-0 items-center gap-2.5 rounded-xl border border-border bg-card p-2.5 transition-colors hover:border-primary/50 hover:bg-primary/5 focus-visible:outline-2 focus-visible:outline-primary"
              >
                <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <destination.icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <span className="min-w-0 break-words text-xs font-semibold leading-snug text-foreground group-hover:text-primary">
                  {translate(`nav.${destination.path}`)}
                </span>
              </Link>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground py-4 text-center">
            {translate('auth.noPermissions')}
          </p>
        )}
      </section>
    </div>
  )
}
