import { useId, useRef, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Coffee, LoaderCircle } from 'lucide-react'
import {
  type AdminMenuItem,
  type AdminMenuItemDetail,
  createMenuItem,
  getAdminItem,
  updateMenuItem,
  deleteMenuItem,
} from '../menu.admin.api'
import { ApiError, errorMessage } from '../../../shared/api/client'
import { Button, Input, Textarea, Dialog, DialogFooter, DialogHeader, DialogTitle } from '../../../shared/ui'
import { CatalogPicker, type CatalogSelection } from './catalog-picker'
import { menuImageUrlSchema } from '../menu.api'
import { MenuImageField } from './menu-image-field'

type ItemModalProps = {
  employeeId: string
  canReadStations: boolean
  onClose: () => void
  onSuccess: () => void
  onSettled: () => void
}

export function CreateMenuItemModal(props: ItemModalProps) {
  return <MenuItemEditor {...props} />
}

export function EditMenuItemModal(props: ItemModalProps & { item: AdminMenuItem }) {
  const query = useQuery({
    queryKey: ['private', props.employeeId, 'admin-menu-detail', props.item.id],
    queryFn: ({ signal }) => getAdminItem(props.item.id, signal),
    staleTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  if (!query.isSuccess || query.isFetching)
    return (
      <Dialog open onClose={props.onClose} maxWidth="xl" className="rounded-2xl">
        <DialogHeader>
          <DialogTitle>Cập nhật thông tin món</DialogTitle>
        </DialogHeader>
        {query.isFetching ? (
          <p role="status" className="flex min-h-24 items-center gap-2 text-sm text-muted-foreground">
            <LoaderCircle size={17} className="motion-safe:animate-spin" aria-hidden="true" />
            Đang tải món…
          </p>
        ) : (
          <div className="space-y-3">
            <p role="alert" className="break-words text-sm text-destructive">{errorMessage(query.error)}</p>
            <Button variant="outline" type="button" onClick={() => void query.refetch()}>
              Tải lại món
            </Button>
          </div>
        )}
      </Dialog>
    )
  return <MenuItemEditor {...props} initial={query.data} onReload={() => void query.refetch()} />
}

function MenuItemEditor({
  initial,
  onReload,
  ...props
}: ItemModalProps & { initial?: AdminMenuItemDetail; onReload?: () => void }) {
  const id = useId()
  const [name, setName] = useState(initial?.name ?? '')
  const [description, setDescription] = useState(initial?.description ?? '')
  const [imageUrl, setImageUrl] = useState(initial?.imageUrl ?? '')
  const [imageUploading, setImageUploading] = useState(false)
  const [imagePending, setImagePending] = useState(false)
  const [price, setPrice] = useState(initial?.price ?? '')
  const [category, setCategory] = useState<CatalogSelection>(initial?.category ?? null)
  const [station, setStation] = useState<CatalogSelection>(
    initial?.kitchenStationId
      ? {
          id: initial.kitchenStationId,
          name: initial.kitchenStation?.name ?? initial.kitchenStationId,
        }
      : null,
  )
  const [validation, setValidation] = useState('')
  const [uncertain, setUncertain] = useState(false)
  const errorRef = useRef<HTMLParagraphElement>(null)
  const mutation = useMutation({
    mutationFn: (
      payload: Parameters<typeof createMenuItem>[0] | Parameters<typeof updateMenuItem>[1],
    ) =>
      initial
        ? updateMenuItem(initial.id, payload)
        : createMenuItem(payload as Parameters<typeof createMenuItem>[0]),
    onSuccess: props.onSuccess,
    onSettled: props.onSettled,
    onError: (error) => {
      setUncertain(!(error instanceof ApiError) || error.status >= 500)
      requestAnimationFrame(() => errorRef.current?.focus())
    },
  })
  return (
    <Dialog
      open
      maxWidth="xl"
      className="flex w-[calc(100%-1rem)] max-h-[calc(100dvh-1rem)] flex-col overflow-hidden rounded-2xl p-0 sm:w-[calc(100%-2rem)] sm:max-h-[calc(100dvh-2rem)]"
      onClose={() => {
        if (!mutation.isPending && !imageUploading) props.onClose()
      }}
    >
      <DialogHeader className="mb-0 shrink-0 border-b border-border px-4 py-4 pr-12 sm:px-6 sm:pr-14">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary dark:text-emerald-300">
            <Coffee size={20} aria-hidden="true" />
          </span>
          <div className="min-w-0 space-y-1">
            <DialogTitle>{initial ? 'Cập nhật thông tin món' : 'Tạo món mới'}</DialogTitle>
            {initial && <p className="break-words text-sm text-muted-foreground">{initial.name}</p>}
          </div>
        </div>
      </DialogHeader>
      <form
        className="flex min-h-0 flex-1 flex-col"
        onSubmit={(event) => {
          event.preventDefault()
          if (mutation.isPending || imageUploading || imagePending || uncertain) return
          if (imageUrl.trim() && !menuImageUrlSchema.safeParse(imageUrl.trim()).success) {
            setValidation('Ảnh món phải là URL HTTPS, không chứa thông tin đăng nhập.')
            requestAnimationFrame(() => errorRef.current?.focus())
            return
          }
          if (!name.trim() || !/^(0|[1-9]\d{0,14})(\.\d{1,2})?$/.test(price.trim()) || !category) {
            setValidation('Kiểm tra tên món, danh mục và giá không âm, tối đa 2 chữ số thập phân.')
            requestAnimationFrame(() => errorRef.current?.focus())
            return
          }
          setValidation('')
          if (!initial) {
            mutation.mutate({
              name: name.trim(),
              price: price.trim(),
              categoryId: category.id,
              description: description.trim() || null,
              imageUrl: imageUrl.trim() || null,
              ...(props.canReadStations ? { kitchenStationId: station?.id ?? null } : {}),
            })
            return
          }
          const changes: Parameters<typeof updateMenuItem>[1] = {
            ...((description.trim() || null) !== (initial.description ?? null)
              ? { description: description.trim() || null }
              : {}),
            ...((imageUrl.trim() || null) !== (initial.imageUrl ?? null)
              ? { imageUrl: imageUrl.trim() || null }
              : {}),
            ...(name.trim() !== initial.name ? { name: name.trim() } : {}),
            ...(price.trim() !== initial.price ? { price: price.trim() } : {}),
            ...(category.id !== initial.categoryId ? { categoryId: category.id } : {}),
            ...(props.canReadStations && (station?.id ?? null) !== initial.kitchenStationId
              ? { kitchenStationId: station?.id ?? null }
              : {}),
          }
          if (Object.keys(changes).length) mutation.mutate(changes)
          else props.onClose()
        }}
      >
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain bg-muted/20 p-4 sm:p-6">
          {(validation || mutation.error) && (
            <p ref={errorRef} tabIndex={-1} role="alert" className="rounded-lg border border-destructive/20 bg-destructive/5 p-3 text-sm text-destructive">
              {validation || errorMessage(mutation.error)}
            </p>
          )}
          <fieldset
            disabled={mutation.isPending || imageUploading || uncertain}
            className="min-w-0"
          >
            <div className="grid min-w-0 items-start gap-4 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
              <div className="min-w-0 space-y-4">
                <section className="min-w-0 space-y-4 rounded-xl border border-border bg-card p-4" aria-labelledby={`${id}-details-title`}>
                  <h3 id={`${id}-details-title`} className="font-semibold">Thông tin cơ bản</h3>
                  <div className="space-y-1">
                    <label htmlFor={`${id}-name`} className="text-sm font-medium">
                      Tên món
                    </label>
                    <Input
                      id={`${id}-name`}
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                      required
                      maxLength={160}
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor={`${id}-description`} className="text-sm font-medium">
                      Mô tả món
                    </label>
                    <Textarea
                      id={`${id}-description`}
                      className="min-h-24 resize-y"
                      rows={3}
                      value={description}
                      maxLength={1000}
                      onChange={(event) => setDescription(event.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor={`${id}-price`} className="text-sm font-medium">
                      Đơn giá (VNĐ)
                    </label>
                    <Input
                      id={`${id}-price`}
                      type="text"
                      inputMode="decimal"
                      value={price}
                      onChange={(event) => setPrice(event.target.value)}
                      required
                      maxLength={18}
                    />
                  </div>
                </section>
                <section className="min-w-0 space-y-4 rounded-xl border border-border bg-card p-4" aria-labelledby={`${id}-catalog-title`}>
                  <h3 id={`${id}-catalog-title`} className="font-semibold">Phân loại và chế biến</h3>
                  <CatalogPicker
                    employeeId={props.employeeId}
                    resource="category"
                    label="Danh mục món"
                    selected={category}
                    onChange={setCategory}
                    required
                    emptyLabel="Chọn danh mục"
                  />
                  {props.canReadStations ? (
                    <CatalogPicker
                      employeeId={props.employeeId}
                      resource="station"
                      label="Quầy chế biến phụ trách"
                      selected={station}
                      onChange={setStation}
                      emptyLabel="Không gán quầy cụ thể"
                    />
                  ) : (
                    initial?.kitchenStation && (
                      <p className="break-words text-sm text-muted-foreground">Quầy chế biến: {initial.kitchenStation.name}</p>
                    )
                  )}
                </section>
              </div>
              <MenuImageField
                id={`${id}-image`}
                employeeId={props.employeeId}
                purpose={initial ? 'update' : 'create'}
                value={imageUrl}
                onChange={setImageUrl}
                onBusyChange={setImageUploading}
                onPendingChange={setImagePending}
                disabled={mutation.isPending || uncertain}
              />
            </div>
          </fieldset>
          {uncertain && (
            <p role="alert" className="rounded-lg border border-border bg-card p-3 text-sm">
              Chưa xác định kết quả lưu món.
            </p>
          )}
        </div>
        <DialogFooter className="mt-0 shrink-0 bg-card px-4 py-3 sm:px-6">
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={mutation.isPending || imageUploading}
            onClick={props.onClose}
          >
            Đóng
          </Button>
          {uncertain ? (
            onReload && (
              <Button type="button" className="min-h-11" onClick={onReload}>
                Đọc lại món
              </Button>
            )
          ) : (
            <Button
              type="submit"
              className="min-h-11 sm:min-w-36"
              disabled={mutation.isPending || imageUploading || imagePending || !category}
            >
              {mutation.isPending ? 'Đang lưu…' : initial ? 'Lưu thay đổi' : 'Tạo món'}
            </Button>
          )}
        </DialogFooter>
      </form>
    </Dialog>
  )
}

export function DeleteMenuItemModal({
  item,
  onClose,
  onSuccess,
}: {
  item: AdminMenuItem
  onClose: () => void
  onSuccess: () => void
}) {
  const mutation = useMutation({ mutationFn: () => deleteMenuItem(item.id), onSuccess })
  return (
    <Dialog
      open
      onClose={() => {
        if (!mutation.isPending) onClose()
      }}
    >
      <DialogHeader>
        <DialogTitle>Xác nhận xóa món</DialogTitle>
      </DialogHeader>
      <p className="break-words">Xóa món “{item.name}” khỏi thực đơn?</p>
      {mutation.error && (
        <p role="alert" className="text-sm text-destructive">
          {errorMessage(mutation.error)}
        </p>
      )}
      <DialogFooter>
        <Button variant="outline" disabled={mutation.isPending} onClick={onClose}>
          Hủy
        </Button>
        <Button
          variant="destructive"
          onClick={() => {
            if (!mutation.isPending) mutation.mutate()
          }}
          disabled={mutation.isPending}
        >
          Xóa món
        </Button>
      </DialogFooter>
    </Dialog>
  )
}
