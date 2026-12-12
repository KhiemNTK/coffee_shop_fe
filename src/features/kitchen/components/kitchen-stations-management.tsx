import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useOutletContext } from 'react-router-dom'
import { ChefHat, Clock3, Pencil, Plus, Printer, Trash2, RefreshCw } from 'lucide-react'
import type { Session } from '../../auth/session'
import {
  deleteStation,
  getStationPage,
  saveStation,
  kitchenKeys,
  type KitchenStation,
  type StationInput,
} from '../kitchen.api'
import { printingApi, printingKeys } from '../../printing/printing.api'
import { Badge, Button, Dialog, DialogFooter, DialogHeader, DialogTitle, Input } from '../../../shared/ui'
import { Pagination } from '../../../shared/ui/pagination'
import { errorMessage } from '../../../shared/api/client'

function formatSla(seconds: number) {
  const minutes = Math.floor(seconds / 60)
  const remaining = seconds % 60
  if (!minutes) return `${remaining} giây`
  return remaining ? `${minutes} phút ${remaining} giây` : `${minutes} phút`
}

export function KitchenStationsManagement() {
  const { employee, access } = useOutletContext<Session>()
  const canManage = access.has(
    '/kitchen-stations_manage',
  )
  const [page, setPage] = useState(1)
  const [editing, setEditing] = useState<KitchenStation | 'new' | null>(null)
  const [deleting, setDeleting] = useState<KitchenStation | null>(null)
  const client = useQueryClient()
  const query = useQuery({
    queryKey: [...kitchenKeys.all(employee.id), 'station-management', page],
    queryFn: ({ signal }) => getStationPage(page, signal),
  })
  const invalidate = () => {
    void client.invalidateQueries({ queryKey: kitchenKeys.all(employee.id) })
    void client.invalidateQueries({
      queryKey: ['private', employee.id, 'kitchen-stations'],
    })
  }
  const remove = useMutation({
    mutationFn: (id: string) => deleteStation(id),
    onSuccess: () => {
      setDeleting(null)
      if (page > 1 && query.data?.list.length === 1) setPage(page - 1)
      invalidate()
    },
  })
  return (
    <section aria-labelledby="station-management-title" className="min-w-0 space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4 shadow-xs sm:p-5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary dark:text-emerald-300">
            <ChefHat size={22} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 id="station-management-title" className="text-lg font-semibold">Trạm bếp & SLA</h2>
            <p className="mt-0.5 text-sm text-muted-foreground">
              {query.isSuccess ? query.data.totalItems + ' trạm bếp' : 'Thời gian mục tiêu và máy in theo trạm'}
            </p>
          </div>
        </div>
        {canManage && (
          <Button type="button" className="min-h-11" onClick={() => setEditing('new')}>
            <Plus size={17} aria-hidden="true" />
            Thêm trạm bếp
          </Button>
        )}
      </header>
      {query.isError ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/20 bg-card p-4 text-sm">
          <p role="alert" className="min-w-0 break-words text-destructive">{errorMessage(query.error)}</p>
          <Button type="button" variant="outline" disabled={query.isFetching} onClick={() => void query.refetch()}>
            <RefreshCw size={16} aria-hidden="true" />
            Thử lại
          </Button>
        </div>
      ) : query.isPending ? (
        <p role="status" className="flex items-center justify-center gap-2 rounded-xl border border-border bg-card px-4 py-12 text-sm text-muted-foreground">
          <RefreshCw size={17} className="motion-safe:animate-spin" aria-hidden="true" />
          Đang tải trạm bếp…
        </p>
      ) : !query.data.list.length ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-border bg-card px-4 py-12 text-center">
          <span className="grid size-12 place-items-center rounded-xl bg-muted text-muted-foreground"><ChefHat size={23} aria-hidden="true" /></span>
          <p className="font-medium">{page > 1 ? 'Không có trạm bếp trên trang này.' : 'Chưa có trạm bếp.'}</p>
        </div>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {query.data.list.map(station => (
            <li key={station.id} className="flex min-w-0 flex-col rounded-xl border border-border bg-card shadow-xs">
              <div className="flex flex-1 flex-col gap-4 p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <code className="max-w-full break-all rounded-md bg-muted px-2 py-1 text-xs font-semibold">{station.code}</code>
                  <Badge variant={station.isActive ? 'success' : 'outline'}>
                    {station.isActive ? 'Đang hoạt động' : 'Đã ngừng'}
                  </Badge>
                </div>
                <h3 className="break-words text-base font-semibold">{station.name}</h3>
                <dl className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-muted/25 p-3 text-sm">
                  <div className="min-w-0 space-y-1">
                    <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Clock3 size={15} className="shrink-0" aria-hidden="true" />SLA chế biến
                    </dt>
                    <dd className="font-semibold tabular-nums">{formatSla(station.prepSlaSeconds)}</dd>
                  </div>
                  <div className="min-w-0 space-y-1">
                    <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Printer size={15} className="shrink-0" aria-hidden="true" />Máy in bếp
                    </dt>
                    <dd className={station.printDeviceId ? 'font-medium' : 'text-muted-foreground'}>
                      {station.printDeviceId ? 'Đã gán' : 'Chưa gán'}
                    </dd>
                  </div>
                </dl>
              </div>
              {canManage && (
                <div className="flex items-center justify-between gap-2 border-t border-border px-4 py-2.5 sm:px-5">
                  <Button type="button" variant="outline" size="sm" className="min-h-10"
                    aria-label={'Sửa trạm ' + station.name} onClick={() => setEditing(station)}>
                    <Pencil size={15} aria-hidden="true" /> Chỉnh sửa
                  </Button>
                  <Button type="button" variant="ghost" size="icon" className="size-10 text-destructive hover:text-destructive"
                    aria-label={'Xóa trạm ' + station.name} title="Xóa trạm"
                    onClick={() => { setDeleting(station); remove.reset() }}>
                    <Trash2 size={16} aria-hidden="true" />
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {query.isSuccess && (page > 1 || query.data.totalPages > 1) && (
        <div className="rounded-xl border border-border bg-card px-4">
          <Pagination page={page} totalPages={query.data.totalPages} onPage={setPage} disabled={query.isFetching} />
        </div>
      )}
      {editing && (
        <StationForm
          key={editing === 'new' ? 'new' : editing.id}
          station={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(null)}
          onSaved={invalidate}
        />
      )}
      {deleting && (
        <Dialog
          open
          maxWidth="sm"
          className="rounded-2xl"
          onClose={() => {
            if (!remove.isPending) setDeleting(null)
          }}
        >
          <DialogHeader>
            <DialogTitle className="break-words">Xóa trạm {deleting.name}?</DialogTitle>
          </DialogHeader>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Cần gỡ các món đã gán và hoàn tất phiếu bếp đang xử lý trước khi xóa trạm.
          </p>
          {remove.isError && <p role="alert" className="mt-3 break-words text-sm text-destructive">{errorMessage(remove.error)}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={remove.isPending} onClick={() => setDeleting(null)}>
              Hủy
            </Button>
            <Button type="button" variant="destructive" isLoading={remove.isPending} disabled={remove.isPending}
              onClick={() => remove.mutate(deleting.id)}>
              Xác nhận xóa
            </Button>
          </DialogFooter>
        </Dialog>
      )}
    </section>
  )
}

function StationForm({
  station,
  onClose,
  onSaved,
}: {
  station?: KitchenStation
  onClose: () => void
  onSaved: () => void
}) {
  const { employee, access } = useOutletContext<Session>()
  const devices = useQuery({
    queryKey: [...printingKeys.devices(employee.id), 'kitchen-options'],
    queryFn: ({ signal }) =>
      printingApi.getDevices({ type: 'KITCHEN', itemPerPage: 100 }, signal),
    enabled: access.has('/print-devices_read'),
  })
  const mutation = useMutation({
    mutationFn: (data: StationInput) => saveStation(station?.id, data),
    onSuccess: () => {
      onSaved()
      onClose()
    },
  })
  return (
    <Dialog
      open
      maxWidth="lg"
      className="rounded-2xl"
      onClose={() => {
        if (!mutation.isPending) onClose()
      }}
    >
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault()
          if (mutation.isPending) return
          const values = new FormData(event.currentTarget)
          mutation.mutate({
            code: String(values.get('code')).trim(),
            name: String(values.get('name')).trim(),
            prepSlaSeconds: Number(values.get('sla')),
            printDeviceId: String(values.get('printer')).trim() || null,
            ...(station && { isActive: values.has('active') }),
          })
        }}
      >
        <DialogHeader>
          <DialogTitle>{station ? 'Sửa trạm bếp' : 'Thêm trạm bếp'}</DialogTitle>
          {station && <p className="break-words text-sm text-muted-foreground">{station.name}</p>}
        </DialogHeader>
        <fieldset disabled={mutation.isPending} className="min-w-0">
          <div className="grid items-start gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
            <label className="block min-w-0 space-y-1.5 text-sm font-medium">
              Mã trạm
              <Input
                name="code"
                required
                maxLength={32}
                pattern="[A-Za-z0-9_-]+"
                defaultValue={station?.code}
              />
            </label>
            <label className="block min-w-0 space-y-1.5 text-sm font-medium">
              Tên trạm
              <Input
                name="name"
                required
                maxLength={120}
                defaultValue={station?.name}
              />
            </label>
            <div className="min-w-0 space-y-1.5">
              <label className="block space-y-1.5 text-sm font-medium">
                SLA (giây)
                <Input
                  name="sla"
                  type="number"
                  required
                  min={30}
                  max={86400}
                  step={1}
                  defaultValue={station?.prepSlaSeconds ?? 300}
                />
              </label>
              <p className="text-xs text-muted-foreground">Thời gian mục tiêu để hoàn tất phiếu tại trạm.</p>
            </div>
            <label className="block min-w-0 space-y-1.5 text-sm font-medium">
              Máy in bếp
              <select
                name="printer"
                defaultValue={station?.printDeviceId ?? ''}
                className="block min-h-10 w-full min-w-0 rounded-lg border border-input bg-background px-3 text-sm"
              >
                <option value="">Không gán máy in</option>
                {station?.printDeviceId &&
                  !devices.data?.list.some(
                    (device) => device.id === station.printDeviceId,
                  ) && (
                    <option value={station.printDeviceId}>Máy in hiện tại</option>
                  )}
                {devices.data?.list.map((device) => (
                  <option key={device.id} value={device.id}>
                    {device.name}
                  </option>
                ))}
              </select>
            </label>
            {station && (
              <label className="flex min-h-11 items-center gap-2.5 rounded-lg border border-border bg-muted/30 px-3 text-sm font-medium sm:col-span-2">
                <input
                  name="active"
                  type="checkbox"
                  className="size-4 accent-primary"
                  defaultChecked={station.isActive}
                />
                Đang hoạt động
              </label>
            )}
          </div>
        </fieldset>
        {devices.isError && <p role="alert" className="text-sm text-destructive">{errorMessage(devices.error)}</p>}
        {mutation.isError && <p role="alert" className="rounded-lg border border-destructive/20 bg-destructive/5 p-3 text-sm text-destructive">{errorMessage(mutation.error)}</p>}
        <DialogFooter>
          <Button type="button" variant="outline" className="min-h-11" disabled={mutation.isPending} onClick={onClose}>
            Hủy
          </Button>
          <Button type="submit" className="min-h-11 sm:min-w-28" isLoading={mutation.isPending} disabled={mutation.isPending}>
            Lưu trạm
          </Button>
        </DialogFooter>
      </form>
    </Dialog>
  )
}
