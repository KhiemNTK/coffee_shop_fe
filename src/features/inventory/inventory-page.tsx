import { useState } from 'react'
import { useDebouncedSearch } from '../../shared/lib/use-debounced-search'
import { Pagination } from '../../shared/ui/pagination'
import { useOutletContext } from 'react-router-dom'
import type { Session } from '../auth/session'
import { InventoryBulkTab, InventoryWasteTab } from './components/inventory-operations'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { ProcurementTab } from './components/procurement-tab'
import { InventoryTaxonomy } from './components/inventory-taxonomy'
import { AlertTriangle, ArrowDownUp, Boxes, ClipboardList, History, Layers, PackageMinus, Plus, RefreshCw } from 'lucide-react'
import {
  getInventoryItems,
  getReorderAlerts,
  getInventoryCategories,
  getInventoryUnits,
  getInventoryTransactions,
  deleteInventoryItem,
  type InventoryItem,
} from './inventory.api'
import { Badge, Button, OperationsHeader, cn } from '../../shared/ui'
import { InventoryKpis } from './components/inventory-kpis'
import { InventoryItemsTab } from './components/inventory-items-tab'
import { InventoryAlertsTab } from './components/inventory-alerts-tab'
import { InventoryTransactionsTab } from './components/inventory-transactions-tab'
import { InventoryMovementDialog } from './components/inventory-movement-dialog'
import type { MovementTarget } from './movement-intent'
import {
  CreateItemDialog,
  EditItemDialog,
  DeleteInventoryItemDialog,
} from './components/inventory-modals'

export default function InventoryPage() {
  const queryClient = useQueryClient()
  const { employee, access } = useOutletContext<Session>()

  const canRead = access.has('/inventory_read')
  const canReadProcurement = access.hasAny(
    '/inventory_suppliers_read',
    '/inventory_purchase-receipts_read',
    '/inventory_stocktakes_read',
  )
  const canCreate = canRead && access.has('/inventory_create')
  const canUpdate = canRead && access.has('/inventory_update')
  const canDelete = canRead && access.has('/inventory_delete')
  const canAdjust = canRead && access.has('/inventory_stock_adjust')

  const tabs = [
    { id: 'items', label: 'Kho hàng & Tồn kho', icon: Boxes, allowed: canRead },
    { id: 'alerts', label: 'Cảnh báo cần nhập hàng', icon: AlertTriangle, allowed: canRead },
    { id: 'transactions', label: 'Lịch sử Xuất / Nhập', icon: History, allowed: canRead },
    { id: 'procurement', label: 'Mua hàng & Kiểm kê', icon: ClipboardList, allowed: canReadProcurement },
    { id: 'bulk', label: 'Nhập / Xuất nhiều nguyên liệu', icon: ArrowDownUp, allowed: canAdjust },
    { id: 'waste', label: 'Hao hụt', icon: PackageMinus, allowed: canRead },
    { id: 'taxonomy', label: 'Nhóm nguyên liệu & đơn vị', icon: Layers, allowed: canRead },
  ] as const
  const [selectedTab, setActiveTab] = useState<(typeof tabs)[number]['id']>('items')
  const activeTab = tabs.find((tab) => tab.id === selectedTab && tab.allowed)?.id
    ?? tabs.find((tab) => tab.allowed)?.id

  // Search & Filter state
  const [keyword, setKeyword] = useState('')
  const search = useDebouncedSearch(keyword)
  const [selectedCategoryId, setSelectedCategoryId] = useState('')
  const [selectedUnitId, setSelectedUnitId] = useState('')
  const [lowStockOnly, setLowStockOnly] = useState(false)
  const [page, setPage] = useState(1)
  const [transactionPage, setTransactionPage] = useState(1)
  const [alertPage, setAlertPage] = useState(1)
  const [transactionType, setTransactionType] = useState<'IMPORT' | 'EXPORT' | ''>('')

  // Dialog states
  const [createDialogOpen, setCreateDialogOpen] = useState(false)
  const [movement, setMovement] = useState<MovementTarget | null>(null)
  const [editItem, setEditItem] = useState<InventoryItem | null>(null)
  const [deleteItem, setDeleteItem] = useState<InventoryItem | null>(null)

  // Queries
  const categoriesQuery = useQuery({
    queryKey: ['inventory-categories'],
    queryFn: ({ signal }) => getInventoryCategories(signal),
    enabled: canRead,
  })

  const unitsQuery = useQuery({
    queryKey: ['inventory-units'],
    queryFn: ({ signal }) => getInventoryUnits(signal),
    enabled: canRead,
  })

  const itemsQuery = useQuery({
    queryKey: [
      'inventory-items',
      {
        page,
        keyword: search,
        categoryId: selectedCategoryId,
        unitId: selectedUnitId,
        lowStockOnly,
      },
    ],
    queryFn: ({ signal }) =>
      getInventoryItems(
        {
          page,
          itemPerPage: 15,
          keyword: search || undefined,
          categoryId: selectedCategoryId || undefined,
          unitId: selectedUnitId || undefined,
          lowStockOnly,
        },
        signal,
      ),
    enabled: canRead && search === keyword.trim(),
  })

  const alertsQuery = useQuery({
    queryKey: ['inventory-reorder-alerts', alertPage],
    queryFn: ({ signal }) => getReorderAlerts({ page: alertPage, itemPerPage: 10 }, signal),
    staleTime: 0,
    enabled: canRead,
  })

  const transactionsQuery = useQuery({
    queryKey: ['inventory-transactions', employee.id, transactionPage, transactionType],
    queryFn: ({ signal }) =>
      getInventoryTransactions(
        { page: transactionPage, itemPerPage: 20, type: transactionType },
        signal,
      ),
    enabled: canRead && activeTab === 'transactions',
  })

  // Delete Mutation
  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteInventoryItem(id),
    onSuccess: () => {
      setDeleteItem(null)
      void queryClient.invalidateQueries({ queryKey: ['inventory-items'] })
      void queryClient.invalidateQueries({
        queryKey: ['inventory-reorder-alerts'],
      })
    },
  })

  const alertCount = alertsQuery.isSuccess ? alertsQuery.data.totalItems : undefined
  const isSettlingSearch = search !== keyword.trim()

  return (
    <div className="admin-page min-w-0 space-y-5">
      <div className="rounded-2xl border border-border bg-card p-4 shadow-xs sm:p-5">
        <OperationsHeader
          title="Quản lý Kho & Nguyên vật liệu"
          meta="Tồn kho · Định mức · Nhập xuất nguyên liệu"
          actions={
            <>
              <Button
                type="button"
                variant="outline"
                className="min-h-10"
                onClick={() => {
                  if (canRead) {
                    void itemsQuery.refetch()
                    void alertsQuery.refetch()
                    if (activeTab === 'transactions') void transactionsQuery.refetch()
                    if (activeTab === 'waste') {
                      void queryClient.invalidateQueries({ queryKey: ['private', employee.id, 'inventory-waste'] })
                    }
                  }
                  if (canReadProcurement && activeTab === 'procurement') {
                    void queryClient.invalidateQueries({ queryKey: ['private', employee.id, 'inventory-procurement'] })
                  }
                }}
                disabled={itemsQuery.isFetching || alertsQuery.isFetching || transactionsQuery.isFetching}
              >
                <RefreshCw size={16} aria-hidden="true" className={cn(
                  (itemsQuery.isFetching || alertsQuery.isFetching || transactionsQuery.isFetching) && 'motion-safe:animate-spin',
                )} />
                Làm mới
              </Button>
              {canCreate && (
                <Button type="button" className="min-h-10" onClick={() => setCreateDialogOpen(true)}
                  disabled={!categoriesQuery.isSuccess || !unitsQuery.isSuccess || !categoriesQuery.data.length || !unitsQuery.data.length}
                  title="Cần có nhóm kho và đơn vị tính trước khi tạo nguyên liệu">
                  <Plus size={16} aria-hidden="true" />
                  Thêm nguyên liệu
                </Button>
              )}
            </>
          }
        />
      </div>
      {canAdjust && <InventoryMovementDialog
        key={employee.id} employeeId={employee.id} target={movement}
        onClose={() => setMovement(null)}
        onUpdated={() => {
          for (const name of ['inventory-items', 'inventory-reorder-alerts', 'inventory-transactions'])
            void queryClient.invalidateQueries({ queryKey: [name] })
        }}
      />}
      {/* Overview Stats Cards */}
      {canRead && <InventoryKpis
        totalItems={itemsQuery.isSuccess && !isSettlingSearch ? itemsQuery.data.totalItems : undefined}
        alertCount={alertCount}
        categoriesCount={categoriesQuery.isSuccess ? categoriesQuery.data.length : undefined}
      />}
      {canRead && (categoriesQuery.isError || unitsQuery.isError) && (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-destructive">
          Không tải được nhóm nguyên liệu hoặc đơn vị.
          <Button
            variant="outline"
            onClick={() => {
              void categoriesQuery.refetch()
              void unitsQuery.refetch()
            }}
          >
            Tải lại bộ lọc
          </Button>
        </div>
      )}

      <div role="group" aria-label="Nghiệp vụ kho" className="flex flex-wrap gap-1.5 rounded-xl border border-border bg-muted/40 p-1.5">
        {tabs.filter(tab => tab.allowed).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            aria-pressed={activeTab === id}
            onClick={() => setActiveTab(id)}
            className={cn(
              'flex min-h-11 min-w-0 items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-primary',
              activeTab === id
                ? 'bg-card text-primary shadow-xs ring-1 ring-border dark:text-emerald-300'
                : 'text-muted-foreground hover:bg-card/70 hover:text-foreground',
            )}
          >
            <Icon size={17} aria-hidden="true" className={cn('shrink-0', id === 'alerts' && alertCount && 'text-amber-600 dark:text-amber-300')} />
            <span>{label}</span>
            {id === 'alerts' && alertCount !== undefined && alertCount > 0 && (
              <Badge variant="warning" className="shrink-0 tabular-nums">{alertCount}</Badge>
            )}
          </button>
        ))}
      </div>

      {activeTab === 'taxonomy' && canRead && <InventoryTaxonomy />}
      {activeTab === 'procurement' && canReadProcurement && <ProcurementTab />}
      {activeTab === 'waste' && canRead && <InventoryWasteTab />}
      {activeTab === 'bulk' && canAdjust && <InventoryBulkTab />}

      {/* TAB 1: ITEMS INVENTORY */}
      {activeTab === 'items' && canRead && (
        <InventoryItemsTab
          canAdjust={canAdjust}
          canUpdate={canUpdate}
          canDelete={canDelete}
          keyword={keyword}
          setKeyword={setKeyword}
          selectedCategoryId={selectedCategoryId}
          setSelectedCategoryId={setSelectedCategoryId}
          selectedUnitId={selectedUnitId}
          setSelectedUnitId={setSelectedUnitId}
          lowStockOnly={lowStockOnly}
          setLowStockOnly={setLowStockOnly}
          page={page}
          setPage={setPage}
          categories={categoriesQuery.data ?? []}
          units={unitsQuery.data ?? []}
          data={isSettlingSearch ? undefined : itemsQuery.data}
          isLoading={isSettlingSearch || itemsQuery.isLoading}
          isError={!isSettlingSearch && itemsQuery.isError}
          error={itemsQuery.error}
          isFetching={itemsQuery.isFetching}
          onRefetch={() => void itemsQuery.refetch()}
          onImport={(item) => setMovement({ type: 'IMPORT', item })}
          onExport={(item) => setMovement({ type: 'EXPORT', item })}
          onEdit={(item) => setEditItem(item)}
          onDelete={(item) => { deleteMutation.reset(); setDeleteItem(item) }}
        />
      )}

      {/* TAB 2: REORDER ALERTS */}
      {activeTab === 'alerts' && canRead &&
        (alertsQuery.isError ? (
          <div role="alert" className="space-y-3 border-l-4 border-destructive p-4">
            <p>Không tải được cảnh báo tồn kho.</p>
            <Button variant="outline" onClick={() => void alertsQuery.refetch()}>
              Thử lại
            </Button>
          </div>
        ) : (
          <InventoryAlertsTab
            canAdjust={canAdjust}
            data={alertsQuery.data}
            isLoading={alertsQuery.isLoading}
            onImport={(item) => setMovement({ type: 'IMPORT', item })}
            page={alertPage}
            onPage={setAlertPage}
            isFetching={alertsQuery.isFetching}
          />
        ))}

      {/* TAB 3: TRANSACTIONS HISTORY */}
      {activeTab === 'transactions' && canRead && (
        <section aria-label="Lịch sử xuất nhập" className="space-y-3">
          <label className="block text-sm">
            Loại biến động
            <select
              className="ml-3 rounded-md border border-border p-2"
              value={transactionType}
              onChange={(event) => {
                setTransactionType(event.target.value as 'IMPORT' | 'EXPORT' | '')
                setTransactionPage(1)
              }}
            >
              <option value="">Tất cả</option>
              <option value="IMPORT">Nhập kho</option>
              <option value="EXPORT">Xuất kho</option>
            </select>
          </label>
          <InventoryTransactionsTab
            data={transactionsQuery.data}
            isLoading={transactionsQuery.isLoading}
            error={transactionsQuery.error}
            onRetry={() => void transactionsQuery.refetch()}
            isFetching={transactionsQuery.isFetching}
          />
          {!transactionsQuery.isError && transactionsQuery.data && (
            <>
              <p className="text-sm text-muted-foreground">
                {transactionsQuery.data.totalItems} giao dịch
              </p>
              <Pagination
                page={transactionPage}
                totalPages={transactionsQuery.data.totalPages}
                onPage={setTransactionPage}
                disabled={transactionsQuery.isFetching}
              />
            </>
          )}
        </section>
      )}

      {/* CREATE ITEM MODAL */}
      {canCreate && createDialogOpen && (
        <CreateItemDialog
          onClose={() => setCreateDialogOpen(false)}
          categories={categoriesQuery.data ?? []}
          units={unitsQuery.data ?? []}
          onSuccess={() => {
            setCreateDialogOpen(false)
            void queryClient.invalidateQueries({
              queryKey: ['inventory-items'],
            })
            void queryClient.invalidateQueries({
              queryKey: ['inventory-reorder-alerts'],
            })
          }}
        />
      )}

      {/* EDIT ITEM MODAL */}
      {canUpdate && editItem && (
        <EditItemDialog
          item={editItem}
          categories={categoriesQuery.data ?? []}
          units={unitsQuery.data ?? []}
          onClose={() => setEditItem(null)}
          onSuccess={() => {
            setEditItem(null)
            void queryClient.invalidateQueries({
              queryKey: ['inventory-items'],
            })
            void queryClient.invalidateQueries({
              queryKey: ['inventory-reorder-alerts'],
            })
          }}
        />
      )}

      {/* DELETE CONFIRM DIALOG */}
      {canDelete && deleteItem && (
        <DeleteInventoryItemDialog
          item={deleteItem}
          isPending={deleteMutation.isPending}
          error={deleteMutation.error}
          onClose={() => setDeleteItem(null)}
          onConfirm={(id) => deleteMutation.mutate(id)}
        />
      )}
    </div>
  )
}
