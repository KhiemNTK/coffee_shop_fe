import type { UseQueryResult, UseMutationResult } from '@tanstack/react-query'
import { Boxes, LoaderCircle, Search, X } from 'lucide-react'
import type { ItemStockStatusResponse } from '../menu.admin.api'
import { errorMessage } from '../../../shared/api/client'
import { AdminTable, Badge, Button, Input } from '../../../shared/ui'
import { Pagination } from '../../../shared/ui/pagination'

const stockStates = {
  INSUFFICIENT: { label: 'Không đủ một suất', variant: 'destructive' },
  LOW: { label: 'Chạm ngưỡng nhập lại', variant: 'warning' },
  OK: { label: 'Đủ một suất', variant: 'success' },
  UNTRACKED: { label: 'Chưa có công thức', variant: 'outline' },
} as const

export function StockAlertTab({
  stockStatusQuery: query,
  keyword,
  isSearching,
  onKeywordChange,
  page,
  onPageChange,
  canUpdate,
  toggleMutation,
}: {
  stockStatusQuery: UseQueryResult<ItemStockStatusResponse, Error>
  keyword: string
  isSearching: boolean
  onKeywordChange: (value: string) => void
  page: number
  onPageChange: (value: number) => void
  canUpdate: boolean
  toggleMutation: UseMutationResult<unknown, Error, { id: string; isAvailable: boolean }>
}) {
  const data = !isSearching && !query.isError ? query.data : undefined
  const rows = data?.list ?? []
  const insufficient = rows.filter(item => item.stockStatus === 'INSUFFICIENT').length
  const low = rows.filter(item => item.stockStatus === 'LOW').length

  function changeSearch(value: string) {
    onKeywordChange(value)
    onPageChange(1)
  }

  return (
    <section aria-label="Nguyên liệu theo món" className="min-w-0 overflow-hidden rounded-2xl border border-border bg-card shadow-xs">
      <header className="flex flex-wrap items-start justify-between gap-3 px-4 py-4 sm:px-5">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary dark:text-emerald-300">
            <Boxes size={20} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="text-lg font-semibold">
              {data ? 'Món theo bộ lọc (' + data.totalItems + ')' : 'Món theo bộ lọc'}
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
              Công thức gốc cho một suất, chưa gồm topping và đơn chưa chế biến.
            </p>
          </div>
        </div>
        {(insufficient > 0 || low > 0) && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span>Trang này</span>
            {insufficient > 0 && <Badge variant="destructive">Thiếu nguyên liệu: {insufficient}</Badge>}
            {low > 0 && <Badge variant="warning">Chạm ngưỡng: {low}</Badge>}
          </div>
        )}
      </header>

      <div className="flex flex-wrap items-end gap-2 border-y border-border bg-muted/25 px-4 py-3 sm:px-5">
        <label className="min-w-0 basis-full space-y-1.5 text-sm font-medium sm:max-w-lg sm:flex-1 sm:basis-56">
          <span className="block">Tìm món</span>
          <span className="relative block">
            <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input type="search" className="h-11 pl-9" aria-label="Tìm món theo nguyên liệu" placeholder="Tìm tên món…"
              maxLength={120} value={keyword} onChange={event => changeSearch(event.target.value)} />
          </span>
        </label>
        {keyword && (
          <Button type="button" variant="ghost" size="sm" className="min-h-11" onClick={() => changeSearch('')}>
            <X size={15} aria-hidden="true" />Xóa tìm kiếm
          </Button>
        )}
      </div>

      {isSearching || query.isPending ? (
        <p role="status" className="flex items-center justify-center gap-2 px-4 py-12 text-sm text-muted-foreground">
          <LoaderCircle size={17} aria-hidden="true" className="motion-safe:animate-spin" />
          Đang tải tồn nguyên liệu…
        </p>
      ) : query.isError ? (
        <div className="flex flex-wrap items-center justify-between gap-3 p-5 text-sm">
          <p role="alert" className="min-w-0 break-words text-destructive">{errorMessage(query.error)}</p>
          <Button type="button" variant="outline" disabled={query.isFetching} onClick={() => void query.refetch()}>
            Tải lại tồn nguyên liệu
          </Button>
        </div>
      ) : rows.length > 0 ? (
        <div className="[&_.admin-table-scroll]:border-0 [&_.admin-table]:min-w-[45rem]">
          <AdminTable label="Tình trạng nguyên liệu theo món">
            <thead>
              <tr>
                <th scope="col">Món</th>
                <th scope="col">Tình trạng nguyên liệu</th>
                <th scope="col">Thành phần cần lưu ý</th>
                <th scope="col">Trạng thái bán</th>
                {canUpdate && <th scope="col" className="text-right">Thao tác</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map(item => {
                const status = stockStates[item.stockStatus]
                const canPause = item.isAvailable && (item.stockStatus === 'LOW' || item.stockStatus === 'INSUFFICIENT')
                return (
                  <tr key={item.id}>
                    <td className="min-w-36 max-w-64 font-semibold">{item.name}</td>
                    <td><Badge variant={status.variant}>{status.label}</Badge></td>
                    <td className="min-w-40 max-w-96">
                      {item.atRiskIngredients.length ? (
                        <ul className="flex flex-wrap gap-1.5">
                          {item.atRiskIngredients.map(ingredient => (
                            <li key={ingredient.id} className="max-w-full rounded-md bg-muted px-2 py-1 text-xs text-foreground">
                              {ingredient.name}
                            </li>
                          ))}
                        </ul>
                      ) : <span className="text-muted-foreground">—</span>}
                    </td>
                    <td><Badge variant={item.isAvailable ? 'secondary' : 'outline'}>{item.isAvailable ? 'Đang bán' : 'Ngừng bán'}</Badge></td>
                    {canUpdate && (
                      <td className="text-right">
                        {canPause ? (
                          <Button type="button" size="sm" variant="outline" disabled={toggleMutation.isPending}
                            isLoading={toggleMutation.isPending && toggleMutation.variables?.id === item.id}
                            onClick={() => toggleMutation.mutate({ id: item.id, isAvailable: false })}>
                            Ngừng bán
                          </Button>
                        ) : <span className="text-muted-foreground">—</span>}
                      </td>
                    )}
                  </tr>
                )
              })}
            </tbody>
          </AdminTable>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-2 px-4 py-12 text-center">
          <span className="grid size-11 place-items-center rounded-xl bg-muted text-muted-foreground"><Search size={20} aria-hidden="true" /></span>
          <p className="font-semibold">Không có món trong trang này.</p>
          {keyword.trim() && <p className="text-sm text-muted-foreground">Thử đổi từ khóa hoặc xóa tìm kiếm.</p>}
        </div>
      )}

      {data && (data.totalPages > 1 || page > 1) && (
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border px-4 sm:px-5">
          {page > Math.max(1, data.totalPages) && (
            <Button type="button" variant="outline" onClick={() => onPageChange(1)}>Về trang đầu</Button>
          )}
          <Pagination page={page} totalPages={data.totalPages} disabled={query.isFetching} onPage={onPageChange} />
        </div>
      )}
    </section>
  )
}
