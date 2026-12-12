import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useIsFetching, useQuery, useQueryClient } from '@tanstack/react-query'
import { useOutletContext } from 'react-router-dom'
import { Users, Briefcase, Shield, Plus, RefreshCw, CheckCircle2 } from 'lucide-react'
import { getEmployees, getPositionsDropdown, getAllRoles } from '@/features/employees/employees.api'
import type { Session } from '@/features/auth/session'
import { Button, Badge, OperationsHeader } from '@/shared/ui'
import { EmployeesListTab } from './components/employees-list-tab'
import { PositionsTab } from './components/positions-tab'
import { RolesTab } from './components/roles-tab'
import { errorMessage } from '../../shared/api/client'
import { WorkflowPermissions } from '@/shared/auth/workflow-permissions'

export function EmployeesPage() {
  const { t } = useTranslation()
  const client = useQueryClient()
  const { access } = useOutletContext<Session>()


  // Permissions check
  const canReadEmployees = access.has('/employees_read')
  const canCreateEmployee = access.has('/employees_create')
  const canUpdateEmployee = access.has('/employees_update')
  const canDeleteEmployee = access.has('/employees_delete')
  const canManageEmployeeRoles = access.hasAll(...WorkflowPermissions.manageEmployeeRoles)

  const canReadPositions = access.has('/positions_read')
  const canCreatePosition = access.has('/positions_create')
  const canUpdatePosition = access.has('/positions_update')
  const canDeletePosition = access.has('/positions_delete')

  const canReadRoles = access.has('/roles_read')
  const canManageRolePermissions =
    access.has('/roles_permissions_read') &&
    access.has('/roles_permissions_update')

  // Active Tab
  const tabs = [
    { id: 'employees', allowed: canReadEmployees },
    { id: 'positions', allowed: canReadPositions },
    { id: 'roles', allowed: canReadRoles },
  ] as const
  const [selectedTab, setActiveTab] = useState<(typeof tabs)[number]['id']>('employees')
  const activeTab = tabs.find((tab) => tab.id === selectedTab && tab.allowed)?.id
    ?? tabs.find((tab) => tab.allowed)?.id

  // Notification Toast
  const [toastMessage, setToastMessage] = useState<string | null>(null)

  // Modals state for header buttons
  const [isCreateEmployeeOpen, setIsCreateEmployeeOpen] = useState(false)
  const [isCreatePositionOpen, setIsCreatePositionOpen] = useState(false)

  // Queries
  const { data: employeesData } = useQuery({
    queryKey: ['private', 'employees', 'total'],
    queryFn: ({ signal }) => getEmployees({ page: 1, itemPerPage: 1 }, signal),
    enabled: canReadEmployees,
  })

  const positions = useQuery({
    queryKey: ['private', 'positions-dropdown'],
    queryFn: ({ signal }) => getPositionsDropdown(signal),
    enabled: canReadPositions,
  })
  const positionsDropdown = positions.data ?? []
  const positionsLoaded = positions.isSuccess
  const createReady = canCreateEmployee && canReadPositions && positionsLoaded &&
    positionsDropdown.length > 0

  const {
    data: rolesData,
    isLoading: isLoadingRoles,
    error: rolesError,
    refetch: refetchRoles,
  } = useQuery({
    queryKey: ['private', 'roles'],
    queryFn: ({ signal }) => getAllRoles(signal),
    enabled: canReadRoles,
  })

  const stats = {
    total: canReadEmployees ? employeesData?.totalItems ?? '—' : '—',
    positionsCount: canReadPositions && positionsLoaded ? positionsDropdown.length : '—',
  }

  const handleRefresh = () => {
    void client.invalidateQueries({ queryKey: ['private', activeTab] })
    if (canReadPositions && activeTab !== 'roles') {
      void client.invalidateQueries({
        queryKey: ['private', 'positions-dropdown'],
      })
    }
  }
  const refreshing = useIsFetching({ queryKey: ['private', activeTab] }) > 0

  return (
    <div className="admin-page w-full space-y-5">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200 shadow-xs">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>{toastMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            className="text-emerald-700 hover:text-emerald-900 dark:text-emerald-300 cursor-pointer"
          >
            {t("roles.close")}
          </button>
        </div>
      )}

      <OperationsHeader
        title={t("staff.peopleTitle")}
        meta={t("staff.peopleMeta")}
        actions={
          <>
            <Button
              variant="outline"
              className="min-h-10"
              onClick={handleRefresh}
              disabled={refreshing}
              aria-label={t("staff.refresh")}
              title={t("staff.refresh")}
            >
              <RefreshCw size={16} aria-hidden="true" />
              {t("staff.refresh")}
            </Button>
            {activeTab === 'employees' && canCreateEmployee && (
              <Button className="min-h-10" disabled={!createReady} onClick={() => setIsCreateEmployeeOpen(true)}
                title={!canReadPositions ? t("staff.needPositions") : t("staff.needOnePosition")}>
                <Plus size={16} aria-hidden="true" />
                {t("staff.addEmployee")}
              </Button>
            )}
            {activeTab === 'positions' && canCreatePosition && (
              <Button className="min-h-10" onClick={() => setIsCreatePositionOpen(true)}>
                <Plus size={16} aria-hidden="true" />
                {t("staff.addPosition")}
              </Button>
            )}
          </>
        }
      />

      {activeTab === 'employees' && canCreateEmployee && !createReady && (
        <p role={positions.isError ? 'alert' : 'status'} className="text-sm text-muted-foreground">
          {!canReadPositions ? t("staff.positionsAccess")
            : positions.isError ? t("staff.positionsFailed")
              : positionsLoaded && !positionsDropdown.length ? t("staff.positionsEmpty")
                : t("staff.positionsLoading")}
          {canReadPositions && positions.isError && <Button variant="outline" size="sm" onClick={() => void positions.refetch()}>{t("staff.reloadPositions")}</Button>}
        </p>
      )}

      {rolesError && canReadRoles && (
        <p role="alert" className="text-sm text-destructive">
          {errorMessage(rolesError)}{' '}
          <Button variant="outline" size="sm" onClick={() => void refetchRoles()}>
            {t("staff.reloadRoles")}
          </Button>
        </p>
      )}
      {/* Tabs Navigation */}
      <div className="admin-tabs">
        <button
          type="button"
          aria-pressed={activeTab === 'employees'}
          onClick={() => setActiveTab('employees')}
          disabled={!canReadEmployees}
          className={`flex shrink-0 items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors cursor-pointer ${
            activeTab === 'employees'
              ? 'border-primary text-primary'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <Users className="h-4 w-4" />
          <span>{t("staff.employeeTab")}</span>
          <Badge variant="outline" className="ml-1 text-[11px] px-1.5 py-0">
            {stats.total}
          </Badge>
        </button>

        {canReadPositions && (
          <button
            type="button"
            aria-pressed={activeTab === 'positions'}
            onClick={() => setActiveTab('positions')}
            className={`flex shrink-0 items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors cursor-pointer ${
              activeTab === 'positions'
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            <Briefcase className="h-4 w-4" />
            <span>{t("staff.positionTab")}</span>
            <Badge variant="outline" className="ml-1 text-[11px] px-1.5 py-0">
              {stats.positionsCount}
            </Badge>
          </button>
        )}

        {canReadRoles && (
          <button
            type="button"
            aria-pressed={activeTab === 'roles'}
            onClick={() => setActiveTab('roles')}
            className={`flex shrink-0 items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors cursor-pointer ${
              activeTab === 'roles'
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            <Shield className="h-4 w-4" />
            <span>{t("staff.roleTab")}</span>
          </button>
        )}
      </div>

      {/* Tab Panels */}
      {activeTab === 'employees' && canReadEmployees && (
        <EmployeesListTab
          positionsDropdown={canReadPositions ? positionsDropdown : []}
          roles={canReadRoles ? rolesData ?? [] : []}
          rolesLoaded={canReadRoles && Boolean(rolesData) && !isLoadingRoles}
          canCreate={createReady}
          canChangePosition={canReadPositions && positionsLoaded}
          canUpdate={canUpdateEmployee}
          canDelete={canDeleteEmployee}
          canManageRoles={canManageEmployeeRoles}
          onToast={(msg) => setToastMessage(msg)}
          isCreateOpen={canCreateEmployee && isCreateEmployeeOpen}
          setIsCreateOpen={setIsCreateEmployeeOpen}
        />
      )}

      {activeTab === 'positions' && canReadPositions && (
        <PositionsTab
          canUpdate={canUpdatePosition}
          canCreate={canCreatePosition}
          canDelete={canDeletePosition}
          onToast={(msg) => setToastMessage(msg)}
          isCreateOpen={isCreatePositionOpen}
          setIsCreateOpen={setIsCreatePositionOpen}
        />
      )}

      {activeTab === 'roles' && canReadRoles && (
        <RolesTab
          roles={rolesData ?? []}
          isLoadingRoles={isLoadingRoles}
          hasRolesError={Boolean(rolesError)}
          canManagePermissions={canManageRolePermissions}
          onToast={(msg) => setToastMessage(msg)}
        />
      )}
    </div>
  )
}
