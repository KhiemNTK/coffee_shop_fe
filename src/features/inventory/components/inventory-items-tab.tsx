import { formatPrice } from '@/shared/lib/format'
import { ArrowDownToLine, ArrowLeft, ArrowUpFromLine, Edit2, PackageSearch, Search, Trash2 } from 'lucide-react'
import {
  type InventoryItem,
  type InventoryCategory,
  type Unit,
  type InventoryItemsResponse,
} from '../inventory.api'
import { formatQuantity, quantityDifference } from '../quantity'
import { errorMessage } from '../../../shared/api/client'
import { AdminTable, Badge, Button, Input } from '../../../shared/ui'
import { useTranslation } from 'react-i18next'

interface InventoryItemsTabProps {
  keyword: string
  setKeyword: (val: string) => void
  selectedCategoryId: string
  setSelectedCategoryId: (val: string) => void
  selectedUnitId: string
  setSelectedUnitId: (val: string) => void
  lowStockOnly: boolean
  setLowStockOnly: (val: boolean) => void
  page: number
  setPage: React.Dispatch<React.SetStateAction<number>>
  categories: InventoryCategory[]
  units: Unit[]
  data?: InventoryItemsResponse
  isLoading: boolean
  isError: boolean
  error: unknown
  isFetching: boolean
  onRefetch: () => void
  onImport: (item: InventoryItem) => void
  onExport: (item: InventoryItem) => void
  onEdit: (item: InventoryItem) => void
  onDelete: (item: InventoryItem) => void
  canAdjust: boolean
  canUpdate: boolean
  canDelete: boolean
}

export function InventoryItemsTab({
  keyword,
  setKeyword,
  selectedCategoryId,
  setSelectedCategoryId,
  selectedUnitId,
  setSelectedUnitId,
  lowStockOnly,
  setLowStockOnly,
  page,
  setPage,
  categories,
  units,
  data,
  isLoading,
  isError,
  error,
  isFetching,
  onRefetch,
  onImport,
  onExport,
  onEdit,
  onDelete,
  canAdjust,
  canUpdate,
  canDelete,
}: InventoryItemsTabProps) {
  const { t } = useTranslation()
  const hasFilters = Boolean(keyword.trim() || selectedCategoryId || selectedUnitId || lowStockOnly)
  const showActions = canAdjust || canUpdate || canDelete

  function resetFilters() {
    setKeyword('')
    setSelectedCategoryId('')
    setSelectedUnitId('')
    setLowStockOnly(false)
    setPage(1)
  }

  return (
    <div className="min-w-0 overflow-hidden rounded-2xl border border-border bg-card shadow-xs">
      <header className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-4 sm:px-5">
        <h2 className="text-lg font-semibold">Danh sách nguyên liệu</h2>
        {data && !isError && <span className="text-sm tabular-nums text-muted-foreground">{data.totalItems} nguyên liệu</span>}
      </header>
      <section aria-label="Bộ lọc tồn kho" className="space-y-3 border-y border-border bg-muted/25 px-4 py-4 sm:px-5">
        <div className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
          <label className="min-w-0 space-y-1.5 text-sm font-medium sm:col-span-2 lg:col-span-1">
            <span className="block">Tìm nguyên liệu</span>
            <span className="relative block">
              <Search
                size={16}
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                type="search"
                aria-label="Tìm nguyên liệu"
                placeholder="Tìm tên nguyên liệu…"
                value={keyword}
                onChange={(event) => {
                  setKeyword(event.target.value)
                  setPage(1)
                }}
                className="h-11 pl-9"
              />
            </span>
          </label>
          <label className="min-w-0 space-y-1.5 text-sm font-medium">
            <span className="block">Nhóm kho</span>
            <select
              aria-label="Lọc nhóm kho"
              value={selectedCategoryId}
              onChange={(event) => {
                setSelectedCategoryId(event.target.value)
                setPage(1)
              }}
              className="h-11 w-full min-w-0 rounded-lg border border-input bg-card px-3 text-sm"
            >
              <option value="">Tất cả danh mục kho</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          </label>
          <label className="min-w-0 space-y-1.5 text-sm font-medium">
            <span className="block">Đơn vị tính</span>
            <select
              aria-label="Lọc đơn vị tính"
              value={selectedUnitId}
              onChange={(event) => {
                setSelectedUnitId(event.target.value)
                setPage(1)
              }}
              className="h-11 w-full min-w-0 rounded-lg border border-input bg-card px-3 text-sm"
            >
              <option value="">Tất cả đơn vị tính</option>
              {units.map((unit) => (
                <option key={unit.id} value={unit.id}>
                  {unit.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="flex min-h-10 items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={lowStockOnly}
              onChange={(event) => {
                setLowStockOnly(event.target.checked)
                setPage(1)
              }}
              className="h-4 w-4 accent-primary"
            />
            {t('inventory.physicalLowFilter')}
          </label>
          {hasFilters && (
            <Button type="button" variant="ghost" size="sm" className="min-h-10" onClick={resetFilters}>
              Bỏ bộ lọc
            </Button>
          )}
        </div>
      </section>
      {isError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-3 border-l-4 border-destructive p-4 text-sm"
        >
          {errorMessage(error)}
          <Button variant="outline" onClick={onRefetch}>
            Thử lại
          </Button>
        </div>
      ) : isLoading ? (
        <p role="status" className="py-12 text-center text-sm text-muted-foreground">
          Đang tải danh sách tồn kho…
        </p>
      ) : data?.list.length ? (
        <div className="[&_.admin-table-scroll]:border-0 [&_.admin-table_td]:px-3 [&_.admin-table_th]:px-3">
          <AdminTable label="Danh sách tồn kho">
            <thead>
              <tr>
                <th scope="col">Nguyên liệu</th>
                <th scope="col" className="text-right">{t('inventory.physicalStock')}</th>
                <th scope="col" className="text-right">{t('inventory.reservedStock')}</th>
                <th scope="col" className="text-right">{t('inventory.availableStock')}</th>
                <th scope="col">Ngưỡng và cảnh báo</th>
                <th scope="col" className="text-right">Giá vốn BQ</th>
                {showActions && <th scope="col" className="text-right">Thao tác</th>}
              </tr>
            </thead>
            <tbody>
              {data.list.map((item) => {
                const available = quantityDifference(item.stock, item.reservedStock)
                const hasThreshold =
                  item.reorderPoint != null &&
                  quantityDifference(item.reorderPoint, '0') !== '0.0000'
                const delta = hasThreshold
                  ? quantityDifference(item.stock, item.reorderPoint!)
                  : null
                const isLow = delta !== null && (delta.startsWith('-') || delta === '0.0000')
                return (
                  <tr key={item.id}>
                    <td className="min-w-36 max-w-64">
                      <p className="font-semibold">{item.name}</p>
                      {item.category && <p className="mt-1 text-xs text-muted-foreground">{item.category.name}</p>}
                    </td>
                    <td className="whitespace-nowrap text-right tabular-nums">
                      {formatQuantity(item.stock)} {item.unit?.name}
                    </td>
                    <td className="whitespace-nowrap text-right tabular-nums">
                      {formatQuantity(item.reservedStock)} {item.unit?.name}
                    </td>
                    <td className="whitespace-nowrap text-right font-semibold tabular-nums text-primary dark:text-emerald-300">
                      {formatQuantity(available)} {item.unit?.name}
                      {available === '0.0000' && <span className="block text-xs text-destructive">{t('inventory.fullyCommitted')}</span>}
                    </td>
                    <td className="min-w-28">
                      <Badge variant={!hasThreshold ? 'outline' : isLow ? 'warning' : 'success'}>
                        {!hasThreshold
                          ? 'Chưa đặt ngưỡng'
                          : isLow
                            ? 'Sắp hết'
                            : 'Trên ngưỡng'}
                      </Badge>
                      {hasThreshold && <p className="mt-1 text-xs tabular-nums text-muted-foreground">
                        Tối thiểu: {formatQuantity(item.reorderPoint!)} {item.unit?.name}
                      </p>}
                    </td>
                    <td className="whitespace-nowrap text-right tabular-nums">
                      {item.averageUnitCost != null ? formatPrice(item.averageUnitCost) : '—'}
                    </td>
                    {showActions && <td>
                      <div className="admin-actions">
                        {canAdjust && (
                          <>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => onImport(item)}
                              title="Nhập thêm hàng"
                              className="gap-1 px-2"
                            >
                              <ArrowDownToLine size={15} aria-hidden="true" />
                              Nhập
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => onExport(item)}
                              title="Xuất kho nguyên liệu"
                              className="gap-1 px-2"
                            >
                              <ArrowUpFromLine size={15} aria-hidden="true" />
                              Xuất
                            </Button>
                          </>
                        )}
                        {canUpdate && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="size-9"
                            onClick={() => onEdit(item)}
                            title="Chỉnh sửa"
                            aria-label={`Chỉnh sửa ${item.name}`}
                          >
                            <Edit2 size={16} aria-hidden="true" />
                          </Button>
                        )}
                        {canDelete && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="size-9 text-destructive"
                            onClick={() => onDelete(item)}
                            title="Xóa"
                            aria-label={`Xóa ${item.name}`}
                          >
                            <Trash2 size={16} aria-hidden="true" />
                          </Button>
                        )}
                      </div>
                    </td>}
                  </tr>
                )
              })}
            </tbody>
          </AdminTable>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-3 px-4 py-10 text-center">
          <span className="grid size-12 place-items-center rounded-xl bg-muted text-muted-foreground">
            <PackageSearch size={23} aria-hidden="true" />
          </span>
          <p className="font-medium">{hasFilters ? 'Không có nguyên liệu phù hợp' : 'Chưa có nguyên liệu'}</p>
          {hasFilters && <p className="text-sm text-muted-foreground">Thử đổi từ khóa hoặc bỏ bộ lọc để xem lại danh sách.</p>}
        </div>
      )}
      {data && !isError && (data.totalPages > 1 || page > 1) && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3 text-sm text-muted-foreground sm:px-5">
          <span>
            Trang {data.currentPage} / {Math.max(1, data.totalPages)}
          </span>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={page <= 1 || isFetching}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ArrowLeft size={15} aria-hidden="true" />
              Trước
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={page >= data.totalPages || isFetching}
              onClick={() => setPage((p) => p + 1)}
            >
              Sau
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
