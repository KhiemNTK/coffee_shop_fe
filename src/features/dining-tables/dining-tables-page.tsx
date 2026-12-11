import { formatDateTime } from '@/shared/lib/format'
import { useState, useMemo, useDeferredValue } from 'react'
import { posKeys } from '../pos/pos.keys'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useOutletContext } from 'react-router-dom'
import {
  LayoutGrid,
  List,
  Plus,
  Search,
  RefreshCw,
  Armchair,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react'
import {
  getDiningTablesAdmin,
  createDiningTable,
  updateDiningTable,
  deleteDiningTable,
  clearDiningTable,
  transferTable,
  type DiningTableAdmin,
  type TableStatus,
} from './dining-tables.api'
import { errorMessage } from '../../shared/api/client'
import type { Session } from '../auth/session'
import { Button, Card, CardContent, Input } from '../../shared/ui'
import { DiningTableKpis } from './components/dining-table-kpis'
import { DiningTablesGrid } from './components/dining-tables-grid'
import { DiningTablesTable } from './components/dining-tables-table'
import {
  CreateTableModal,
  EditTableModal,
  DeleteTableModal,
  ClearTableModal,
  TransferTableModal,
} from './components/dining-table-modals'

export function DiningTablesPage() {
  const queryClient = useQueryClient()
  const { employee, access } = useOutletContext<Session>()


  const canCreate = access.has('/dining-tables_create')
  const canUpdate = access.has('/dining-tables_update')
  const canDelete = access.has('/dining-tables_delete')
  const canClear = access.has('/orders_tables_clear')
  const canTransfer = access.has('/orders_tables_transfer')
  const canAccessPos = access.has('/orders_sessions_read')

  // Filters & display state
  const [searchQuery, setSearchQuery] = useState('')
  const deferredSearchQuery = useDeferredValue(searchQuery)
  const [statusFilter, setStatusFilter] = useState<'ALL' | TableStatus>('ALL')
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid')
  const [sortBy, setSortBy] = useState<'name_asc' | 'name_desc' | 'status'>('name_asc')

  // Modals state
  const [isCreateOpen, setIsCreateOpen] = useState(false)
  const [createName, setCreateName] = useState('')
  const [keepCreating, setKeepCreating] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)

  const [editingTable, setEditingTable] = useState<DiningTableAdmin | null>(null)
  const [editName, setEditName] = useState('')
  const [editError, setEditError] = useState<string | null>(null)

  const [deletingTable, setDeletingTable] = useState<DiningTableAdmin | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const [clearingTable, setClearingTable] = useState<DiningTableAdmin | null>(null)
  const [clearError, setClearError] = useState<string | null>(null)

  const [transferringTable, setTransferringTable] = useState<DiningTableAdmin | null>(null)
  const [transferError, setTransferError] = useState<string | null>(null)

  const [actionSuccess, setActionSuccess] = useState<string | null>(null)

  // Fetch tables
  const {
    data: tables = [],
    isLoading,
    isRefetching,
    refetch,
    error: fetchError,
    dataUpdatedAt,
  } = useQuery({
    queryKey: ['private', 'dining-tables-admin', employee.id],
    queryFn: ({ signal }) => getDiningTablesAdmin(signal),
    staleTime: 0,
    refetchInterval: 15_000,
    enabled: access.has('/dining-tables_read'),
  })

  // Invalidate related caches
  const invalidateTableQueries = () => {
    void queryClient.invalidateQueries({ queryKey: ['private', 'dining-tables-admin'] })
    void queryClient.invalidateQueries({ queryKey: posKeys.tables(employee.id) })
    void queryClient.invalidateQueries({ queryKey: posKeys.sessions(employee.id) })
  }

  // Create mutation
  const createMutation = useMutation({
    mutationFn: (name: string) => createDiningTable({ name }),
    onSuccess: (newTable) => {
      invalidateTableQueries()
      setActionSuccess(`Đã tạo bàn "${newTable.name}" thành công`)
      if (keepCreating) {
        setCreateName('')
        setCreateError(null)
      } else {
        setIsCreateOpen(false)
        setCreateName('')
        setCreateError(null)
      }
    },
    onError: (err) => {
      setCreateError(errorMessage(err))
    },
  })

  // Update mutation
  const updateMutation = useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) => updateDiningTable(id, { name }),
    onSuccess: (updatedTable) => {
      invalidateTableQueries()
      setActionSuccess(`Đã cập nhật tên bàn thành "${updatedTable.name}"`)
      setEditingTable(null)
      setEditName('')
      setEditError(null)
    },
    onError: (err) => {
      setEditError(errorMessage(err))
    },
  })

  // Delete mutation
  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteDiningTable(id),
    onSuccess: () => {
      invalidateTableQueries()
      setActionSuccess('Đã xóa bàn thành công')
      setDeletingTable(null)
      setDeleteError(null)
    },
    onError: (err) => {
      setDeleteError(errorMessage(err))
    },
  })

  // Clear table mutation
  const clearMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      clearDiningTable(id, clearingTable?.orderSessions?.[0]?.id ?? null, reason),
    onSuccess: () => {
      invalidateTableQueries()
      setActionSuccess('Đã dọn bàn và giải phóng trạng thái thành công')
      setClearingTable(null)
      setClearError(null)
    },
    onError: (err) => {
      setClearError(errorMessage(err))
    },
  })

  // Transfer table mutation
  const transferMutation = useMutation({
    mutationFn: ({ fromId, toId }: { fromId: string; toId: string }) => {
      const sessionId = transferringTable?.orderSessions?.[0]?.id
      if (!sessionId) throw new Error('Phiên bàn đã thay đổi. Vui lòng tải lại.')
      return transferTable(fromId, toId, sessionId)
    },
    onSuccess: () => {
      invalidateTableQueries()
      setActionSuccess('Đã chuyển bàn thành công')
      setTransferringTable(null)
      setTransferError(null)
    },
    onError: (err) => {
      setTransferError(errorMessage(err))
    },
  })

  // KPI Metrics
  const stats = useMemo(() => {
    const total = tables.length
    const empty = tables.filter((t) => t.status === 'EMPTY').length
    const occupied = tables.filter((t) => t.status === 'OCCUPIED').length
    const reserved = tables.filter((t) => t.status === 'RESERVED').length
    const emptyPercent = total > 0 ? Math.round((empty / total) * 100) : 0
    return { total, empty, occupied, reserved, emptyPercent }
  }, [tables])

  // Filtered & sorted tables
  const displayedTables = useMemo(() => {
    let result = [...tables]

    if (deferredSearchQuery.trim()) {
      const q = deferredSearchQuery.toLowerCase().trim()
      result = result.filter((t) => t.name.toLowerCase().includes(q) || t.id.toLowerCase().includes(q))
    }

    if (statusFilter !== 'ALL') {
      result = result.filter((t) => t.status === statusFilter)
    }

    result.sort((a, b) => {
      if (sortBy === 'name_asc') {
        return a.name.localeCompare(b.name, 'vi', { numeric: true })
      }
      if (sortBy === 'name_desc') {
        return b.name.localeCompare(a.name, 'vi', { numeric: true })
      }
      if (sortBy === 'status') {
        const order: Record<TableStatus, number> = { OCCUPIED: 1, RESERVED: 2, EMPTY: 3 }
        return order[a.status] - order[b.status]
      }
      return 0
    })

    return result
  }, [tables, deferredSearchQuery, statusFilter, sortBy])

  // Available empty tables for transfer destination
  const availableTargetTables = useMemo(() => {
    if (!transferringTable) return []
    return tables.filter((t) => t.id !== transferringTable.id && t.status === 'EMPTY')
  }, [tables, transferringTable])

  const handleOpenCreate = () => {
    setCreateName('')
    setCreateError(null)
    setIsCreateOpen(true)
  }

  const handleOpenEdit = (table: DiningTableAdmin) => {
    setEditingTable(table)
    setEditName(table.name)
    setEditError(null)
  }

  const handleOpenDelete = (table: DiningTableAdmin) => {
    setDeletingTable(table)
    setDeleteError(null)
  }

  const handleOpenClear = (table: DiningTableAdmin) => {
    setClearingTable(table)
    setClearError(null)
  }

  const handleOpenTransfer = (table: DiningTableAdmin) => {
    setTransferringTable(table)
    setTransferError(null)
  }

  return (
    <div className="@container mx-auto max-w-7xl min-w-0 space-y-4 sm:space-y-5">
      {/* Toast Notification */}
      {actionSuccess && (
        <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>{actionSuccess}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionSuccess(null)}
            className="text-emerald-700 hover:text-emerald-900 dark:text-emerald-300"
          >
            Đóng
          </button>
        </div>
      )}

      {/* Header Bar */}
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-card p-4 shadow-xs sm:p-5">
        <div>
          <div className="flex items-center gap-3.5">
            <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary dark:text-emerald-300">
              <LayoutGrid className="size-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
                Sơ đồ bàn
              </h1>
              <p className="text-sm text-muted-foreground mt-0.5" role="status">
                {fetchError ? 'Không cập nhật được tình trạng bàn.' : dataUpdatedAt
                  ? `Cập nhật: ${formatDateTime(new Date(dataUpdatedAt))}` : 'Đang tải tình trạng bàn…'}
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => void refetch()}
            aria-label="Làm mới danh sách bàn"
            title="Làm mới danh sách bàn"
            disabled={isLoading || isRefetching}
            className="min-h-10"
          >
            <RefreshCw className={`h-4 w-4 ${isRefetching ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Làm mới</span>
          </Button>

          {canCreate && (
            <Button
              onClick={handleOpenCreate}
              size="sm"
              className="min-h-10"
            >
              <Plus className="h-4 w-4" />
              <span>Thêm bàn mới</span>
            </Button>
          )}
        </div>
      </header>

      {/* KPI Metric Cards */}
      {!isLoading && !fetchError && <DiningTableKpis stats={stats} />}

      {/* Filter and Control Bar */}
      <Card className="border border-border/80 bg-card shadow-xs rounded-xl">
        <CardContent className="p-3 sm:p-4">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2.5">
            {/* Search Input */}
            <div className="relative min-w-0 flex-1 basis-56">
              <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                aria-label="Tìm bàn theo tên hoặc ID"
                type="text"
                placeholder="Tìm bàn theo tên hoặc ID"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="h-11 pl-10"
              />
            </div>

            {/* Filter Tabs & Options */}
            <div className="flex flex-wrap items-center gap-2">
              {/* Sort Dropdown */}
              <select
                aria-label="Sắp xếp danh sách bàn"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                className="h-11 min-w-0 rounded-lg border border-border bg-card px-3 text-sm text-foreground focus:outline-hidden focus:ring-2 focus:ring-ring"
              >
                <option value="name_asc">Tên (A → Z)</option>
                <option value="name_desc">Tên (Z → A)</option>
                <option value="status">Trạng thái ưu tiên</option>
              </select>

              <div role="group" aria-label="Cách hiển thị bàn" className="inline-flex gap-1 rounded-lg border border-border bg-muted/30 p-1">
                <button type="button" aria-label="Chế độ lưới" aria-pressed={viewMode === 'grid'} onClick={() => setViewMode('grid')}
                  className="grid size-9 place-items-center rounded-md text-muted-foreground hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-primary aria-pressed:text-primary-foreground">
                  <LayoutGrid className="size-4" aria-hidden="true" />
                </button>
                <button type="button" aria-label="Chế độ danh sách" aria-pressed={viewMode === 'table'} onClick={() => setViewMode('table')}
                  className="grid size-9 place-items-center rounded-md text-muted-foreground hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-primary aria-pressed:text-primary-foreground">
                  <List className="size-4" aria-hidden="true" />
                </button>
              </div>
            </div>
            </div>
            <div role="group" aria-label="Lọc theo trạng thái bàn" className="flex flex-wrap gap-2 border-t border-border pt-3">
                {(
                  [
                    { key: 'ALL', label: 'Tất cả', count: stats.total },
                    { key: 'EMPTY', label: 'Trống', count: stats.empty, dotColor: 'bg-emerald-500' },
                    { key: 'OCCUPIED', label: 'Có khách', count: stats.occupied, dotColor: 'bg-amber-500' },
                    { key: 'RESERVED', label: 'Đã đặt', count: stats.reserved, dotColor: 'bg-purple-500' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setStatusFilter(tab.key)}
                    aria-pressed={statusFilter === tab.key}
                    disabled={isLoading || Boolean(fetchError)}
                    className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring ${
                      statusFilter === tab.key
                        ? 'border-primary bg-primary text-primary-foreground font-semibold'
                        : 'border-border text-muted-foreground hover:text-foreground hover:bg-muted'
                    }`}
                  >
                    {'dotColor' in tab && tab.dotColor && (
                      <span className={`h-1.5 w-1.5 rounded-full ${tab.dotColor}`} />
                    )}
                    <span>{tab.label}</span>
                    <span className="tabular-nums opacity-80">
                      ({isLoading || fetchError ? '—' : tab.count})
                    </span>
                  </button>
                ))}
              </div>

          </div>
        </CardContent>
      </Card>

      {/* Main Content Area */}
      {isLoading ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border py-16">
          <RefreshCw className="h-8 w-8 animate-spin text-muted-foreground" />
          <p className="mt-3 text-sm text-muted-foreground">Đang tải danh sách bàn ăn...</p>
        </div>
      ) : fetchError ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-destructive/20 bg-destructive/5 py-12 text-center">
          <AlertCircle className="h-10 w-10 text-destructive" />
          <h3 className="mt-3 text-base font-semibold text-foreground">
            Không thể tải dữ liệu bàn
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">{errorMessage(fetchError)}</p>
          <Button variant="outline" size="sm" onClick={() => void refetch()} className="mt-4 gap-2">
            <RefreshCw className="h-4 w-4" />
            Thử lại
          </Button>
        </div>
      ) : displayedTables.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-card/50 py-16 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <Armchair className="h-6 w-6" />
          </div>
          <h3 className="mt-4 text-base font-semibold text-foreground">Không tìm thấy bàn nào</h3>
          <p className="mt-1 text-sm text-muted-foreground max-w-sm">
            {searchQuery || statusFilter !== 'ALL'
              ? 'Thử thay đổi bộ lọc tìm kiếm hoặc từ khóa để xem kết quả khác.'
              : 'Hệ thống chưa có bàn nào. Hãy thêm bàn mới để bắt đầu phục vụ.'}
          </p>
          {(searchQuery || statusFilter !== 'ALL') && <Button variant="outline" size="sm" className="mt-4 min-h-10" onClick={() => { setSearchQuery(''); setStatusFilter('ALL') }}>
            Bỏ bộ lọc
          </Button>}
          {canCreate && !searchQuery && statusFilter === 'ALL' && (
            <Button
              onClick={handleOpenCreate}
              size="sm"
              className="mt-4 min-h-10"
            >
              <Plus className="h-4 w-4" />
              Thêm bàn đầu tiên
            </Button>
          )}
        </div>
      ) : viewMode === 'grid' ? (
        <DiningTablesGrid
          tables={displayedTables}
          canAccessPos={canAccessPos}
          canUpdate={canUpdate}
          canTransfer={canTransfer}
          canClear={canClear}
          canDelete={canDelete}
          onEdit={handleOpenEdit}
          onTransfer={handleOpenTransfer}
          onClear={handleOpenClear}
          onDelete={handleOpenDelete}
        />
      ) : (
        <DiningTablesTable
          tables={displayedTables}
          canAccessPos={canAccessPos}
          canUpdate={canUpdate}
          canTransfer={canTransfer}
          canClear={canClear}
          canDelete={canDelete}
          onEdit={handleOpenEdit}
          onTransfer={handleOpenTransfer}
          onClear={handleOpenClear}
          onDelete={handleOpenDelete}
        />
      )}

      {/* DIALOGS */}
      <CreateTableModal
        open={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        createMutation={createMutation}
        createError={createError}
        setCreateError={setCreateError}
        keepCreating={keepCreating}
        setKeepCreating={setKeepCreating}
        createName={createName}
        setCreateName={setCreateName}
      />

      <EditTableModal
        table={editingTable}
        onClose={() => setEditingTable(null)}
        updateMutation={updateMutation}
        editError={editError}
        setEditError={setEditError}
        editName={editName}
        setEditName={setEditName}
      />

      <DeleteTableModal
        table={deletingTable}
        onClose={() => setDeletingTable(null)}
        deleteMutation={deleteMutation}
        deleteError={deleteError}
      />

      <ClearTableModal
        key={`clear:${clearingTable?.id ?? 'closed'}`}
        table={clearingTable}
        onClose={() => setClearingTable(null)}
        clearMutation={clearMutation}
        clearError={clearError}
      />

      <TransferTableModal
        key={`transfer:${transferringTable?.id ?? 'closed'}`}
        table={transferringTable}
        onClose={() => setTransferringTable(null)}
        transferMutation={transferMutation}
        transferError={transferError}
        setTransferError={setTransferError}
        availableTargetTables={availableTargetTables}
      />
    </div>
  )
}
