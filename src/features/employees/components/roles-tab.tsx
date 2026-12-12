import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useOutletContext } from 'react-router-dom'
import { Copy, Pencil, Plus, Search, ShieldCheck, Trash2, RefreshCw } from 'lucide-react'
import {
  deleteRole,
  getAllPermissions,
  getRolePermissions,
  getRoleById,
  replaceRolePermissions,
  saveRole,
  type Role,
} from '../employees.api'
import { sessionKey, type Session } from '../../auth/session'
import { errorMessage } from '@/shared/api/client'
import { roleDescription, roleLabel } from '@/shared/auth/role-label'
import { Button, Badge, Dialog, DialogFooter, DialogHeader, DialogTitle, Input, Textarea, cn } from '@/shared/ui'
import { UnsavedChangesDialog } from '@/shared/ui/unsaved-changes-dialog'
import { groupPermissions, isSensitivePermission, permissionLabel } from '../permission-groups'

export function RolesTab({
  roles,
  isLoadingRoles,
  hasRolesError,
  canManagePermissions,
  onToast,
}: {
  roles: Role[]
  isLoadingRoles: boolean
  hasRolesError: boolean
  canManagePermissions: boolean
  onToast: (message: string) => void
}) {
  const { t } = useTranslation()
  const { access } = useOutletContext<Session>()
  const can = access.has
  const canCopy = can('/roles_create') && can('/roles_read') &&
    can('/roles_permissions_read') && can('/roles_permissions_update')
  const client = useQueryClient()
  const [permissionsFor, setPermissionsFor] = useState<Role | null>(null)
  const [editing, setEditing] = useState<Role | 'new' | null>(null)
  const [template, setTemplate] = useState<Role | undefined>()
  const [deleting, setDeleting] = useState<Role | null>(null)
  const [searchRoles, setSearchRoles] = useState('')
  const [roleKind, setRoleKind] = useState('all')
  const needle = searchRoles.trim().toLocaleLowerCase('vi')
  const visibleRoles = roles.filter(role => (
    (roleKind === 'all' || Boolean(role.isSystemRole) === (roleKind === 'system')) &&
    [role.name, roleLabel(t, role.name, role.isSystemRole === true), roleDescription(t, role)]
      .some(value => value.toLocaleLowerCase('vi').includes(needle))
  ))
  const hasFilters = Boolean(needle || roleKind !== 'all')
  const remove = useMutation({
    mutationFn: (id: string) => deleteRole(id),
    onSuccess: () => {
      setDeleting(null)
      onToast(t("roles.deleted"))
      void client.invalidateQueries({ queryKey: ['private'] })
    },
  })
  return (
    <section aria-labelledby="role-catalog-title" className="min-w-0 space-y-4">
      <div className="min-w-0 overflow-hidden rounded-2xl border border-border bg-card shadow-xs">
        <header className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-5">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary dark:text-emerald-300">
              <ShieldCheck size={20} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 id="role-catalog-title" className="text-lg font-semibold">{t('roles.catalogTitle')}</h2>
              {!isLoadingRoles && !hasRolesError && (
                <p className="mt-0.5 text-sm tabular-nums text-muted-foreground">
                  {t('roles.catalogCount', { shown: visibleRoles.length, total: roles.length })}
                </p>
              )}
            </div>
          </div>
          {can('/roles_create') && (
            <Button type="button" className="min-h-11" onClick={() => { setTemplate(undefined); setEditing('new') }}>
              <Plus size={16} aria-hidden="true" />
              {t('roles.add')}
            </Button>
          )}
        </header>
        {!isLoadingRoles && !hasRolesError && roles.length > 0 && (
          <div className="flex flex-wrap items-end gap-3 border-t border-border bg-muted/25 px-4 py-3 sm:px-5">
            <label className="min-w-0 basis-full space-y-1.5 text-sm font-medium sm:max-w-lg sm:flex-1 sm:basis-56">
              <span className="block">{t('roles.searchRole')}</span>
              <span className="relative block">
                <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <Input type="search" value={searchRoles} onChange={event => setSearchRoles(event.target.value)}
                  className="h-11 pl-9" placeholder={t('roles.searchRole')} />
              </span>
            </label>
            <label className="min-w-0 flex-1 basis-40 space-y-1.5 text-sm font-medium sm:max-w-56">
              <span className="block">{t('roles.kind')}</span>
              <select value={roleKind} onChange={event => setRoleKind(event.target.value)}
                className="h-11 w-full rounded-lg border border-input bg-card px-3 text-sm">
                <option value="all">{t('roles.allKinds')}</option>
                <option value="system">{t('roles.system')}</option>
                <option value="custom">{t('roles.custom')}</option>
              </select>
            </label>
            {hasFilters && (
              <Button type="button" variant="ghost" className="min-h-11"
                onClick={() => { setSearchRoles(''); setRoleKind('all') }}>
                {t('roles.clearFilters')}
              </Button>
            )}
          </div>
        )}
        {isLoadingRoles && <p role="status" className="border-t border-border p-5 text-sm text-muted-foreground">{t('roles.loading')}</p>}
        {!isLoadingRoles && !hasRolesError && visibleRoles.length === 0 && (
          <div className="space-y-2 border-t border-border px-4 py-10 text-center">
            <Search size={24} aria-hidden="true" className="mx-auto text-muted-foreground" />
            <p className="font-medium">{t(hasFilters ? 'roles.noMatchingRole' : 'roles.empty')}</p>
          </div>
        )}
      </div>

      {!isLoadingRoles && !hasRolesError && visibleRoles.length > 0 && (
        <ul className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
          {visibleRoles.map(role => {
            const name = roleLabel(t, role.name, role.isSystemRole === true)
            const description = roleDescription(t, role)
            const canEdit = !role.isSystemRole && can('/roles_update')
            const canDelete = !role.isSystemRole && can('/roles_delete')
            const canView = can('/roles_permissions_read')
            return (
              <li key={role.id} className="flex min-w-0 flex-col rounded-xl border border-border bg-card shadow-xs">
                <div className="flex min-w-0 flex-1 items-start gap-3 p-4 sm:p-5">
                  <span className={cn('grid size-9 shrink-0 place-items-center rounded-lg',
                    role.isSystemRole ? 'bg-primary/10 text-primary dark:text-emerald-300' : 'bg-muted text-muted-foreground')}>
                    <ShieldCheck size={18} aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-start gap-2">
                      <h3 className="min-w-0 break-words font-semibold">{name}</h3>
                      <Badge variant={role.isSystemRole ? 'secondary' : 'outline'}>{t(role.isSystemRole ? 'roles.system' : 'roles.custom')}</Badge>
                    </div>
                    {description && <p className="break-words text-sm leading-relaxed text-muted-foreground">{description}</p>}
                  </div>
                </div>
                {(canCopy || canView || canEdit || canDelete) && (
                  <div className="flex flex-wrap items-center gap-2 border-t border-border px-4 py-3 sm:px-5">
                    {canCopy && (
                      <Button type="button" variant="ghost" size="icon" className="size-10"
                        aria-label={t('roles.copyLabel', { name })} title={t('roles.copyLabel', { name })}
                        onClick={() => { setTemplate(role); setEditing('new') }}>
                        <Copy size={16} aria-hidden="true" />
                      </Button>
                    )}
                    {canView && (
                      <Button type="button" variant="outline" size="sm" className="min-h-10" onClick={() => setPermissionsFor(role)}>
                        <ShieldCheck size={16} aria-hidden="true" />
                        {t(canManagePermissions && can('/permissions_read') && !role.isSystemRole ? 'roles.manage' : 'roles.view')}
                      </Button>
                    )}
                    {canEdit && (
                      <Button type="button" variant="ghost" size="icon" className="size-10"
                        aria-label={t('roles.edit') + ' ' + name} title={t('roles.edit')}
                        onClick={() => { setTemplate(undefined); setEditing(role) }}>
                        <Pencil size={16} aria-hidden="true" />
                      </Button>
                    )}
                    {canDelete && (
                      <Button type="button" variant="ghost" size="icon" className="ml-auto size-10 text-destructive hover:text-destructive"
                        aria-label={t('roles.delete') + ' ' + name} title={t('roles.delete')}
                        onClick={() => { setDeleting(role); remove.reset() }}>
                        <Trash2 size={16} aria-hidden="true" />
                      </Button>
                    )}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {permissionsFor && can('/roles_permissions_read') && (
        <RolePermissions
          key={permissionsFor.id}
          role={permissionsFor}
          onClose={() => setPermissionsFor(null)}
          onToast={onToast}
        />
      )}
      {editing && can(editing === 'new' ? '/roles_create' : '/roles_update') && (!template || canCopy) && (
        <RoleEditor
          key={template?.id ?? (editing === 'new' ? 'new' : editing.id)}
          role={editing === 'new' ? undefined : editing}
          template={template}
          onClose={() => setEditing(null)}
          onToast={onToast}
        />
      )}
      {deleting && can('/roles_delete') && (
        <Dialog
          open
          maxWidth="sm"
          className="rounded-2xl"
          onClose={() => {
            if (!remove.isPending) setDeleting(null)
          }}
        >
          <DialogTitle className="break-words pr-8">
            {t("roles.delete")} {deleting.name}?
          </DialogTitle>
          <p className="my-3 text-sm leading-relaxed text-muted-foreground">
            {t('roles.deleteWarning')}
          </p>
          {remove.isError && <p role="alert" className="break-words text-sm text-destructive">{errorMessage(remove.error)}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={remove.isPending} onClick={() => setDeleting(null)}>{t('roles.cancel')}</Button>
            <Button
              variant="destructive"
              disabled={remove.isPending}
              onClick={() => remove.mutate(deleting.id)}
            >
              <Trash2 size={16} />
              {t("roles.confirmDelete")}
            </Button>
          </DialogFooter>
        </Dialog>
      )}
    </section>
  )
}

function RoleEditor(props: { role?: Role; template?: Role; onClose: () => void; onToast: (message: string) => void }) {
  return props.role ? <RoleEditLoader {...props} role={props.role} /> : <RoleForm {...props} />
}

function RoleEditLoader(props: { role: Role; onClose: () => void; onToast: (message: string) => void }) {
  const { employee } = useOutletContext<Session>()
  const { t } = useTranslation()
  const query = useQuery({
    queryKey: ['private', employee.id, 'role-detail', props.role.id],
    queryFn: ({ signal }) => getRoleById(props.role.id, signal),
    staleTime: 0, refetchOnWindowFocus: false, refetchOnReconnect: false,
  })
  if (!query.isSuccess || query.isFetching) return <Dialog open onClose={props.onClose}>
    <h2 className="pr-8 text-lg font-semibold">{t('roles.edit')}</h2>
    {query.isFetching ? <p role="status">{t('common.loading')}</p> : <>
      <p role="alert">{errorMessage(query.error)}</p>
      <Button variant="outline" onClick={() => void query.refetch()}>{t('common.retry')}</Button>
    </>}
  </Dialog>
  return <RoleForm key={query.data.updatedAt} {...props} role={query.data} onReload={() => void query.refetch()} />
}

function RoleForm({
  role,
  template,
  onClose,
  onToast,
  onReload,
}: {
  role?: Role
  template?: Role
  onClose: () => void
  onToast: (message: string) => void
  onReload?: () => void
}) {
  const { t } = useTranslation()
  const { employee, authorization } = useOutletContext<Session>()
  const client = useQueryClient()
  const source = useQuery({
    queryKey: ['private', employee.id, 'role-permissions', template?.id],
    queryFn: ({ signal }) => getRolePermissions(template!.id, signal),
    enabled: !!template,
    retry: false,
    refetchOnWindowFocus: false,
  })
  const [reviewRequired, setReviewRequired] = useState(false)
  const [name, setName] = useState(role?.name ?? '')
  const initialDescription = role?.description ?? (template ? roleDescription(t, template) : '')
  const [description, setDescription] = useState(initialDescription)
  const dirty = name.trim() !== (role?.name ?? '') || description.trim() !== initialDescription
  const grants = new Set(authorization.permissionKeys)
  const withinScope = source.data?.rolePermissions.every(({ permission }) => grants.has(permission.key))
  const ready = !reviewRequired && (!role || Boolean(role.updatedAt)) &&
    (!template || (source.isSuccess && !source.isFetching && withinScope))
  const mutation = useMutation({
    mutationFn: (data: { name?: string; description?: string | null }) =>
      saveRole(role?.id, {
        ...data,
        ...(role ? { expectedUpdatedAt: role.updatedAt } : {}),
        ...(template ? {
          templateRoleId: template.id,
          expectedPermissionIds: source.data!.rolePermissions.map(({ permission }) => permission.id),
        } : {}),
      }),
    onError: () => {
      if (template || role) setReviewRequired(true)
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['private'] })
      onToast(t("roles.saved"))
      onClose()
    },
  })
  return (
    <UnsavedChangesDialog
      open
      dirty={dirty}
      blocked={mutation.isPending}
      onClose={onClose}
    >
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault()
          if (mutation.isPending || !ready) return
          if (role && !dirty) { onClose(); return }
          mutation.mutate(role ? {
            ...(name.trim() !== role.name ? { name: name.trim() } : {}),
            ...(description.trim() !== (role.description ?? '') ? { description: description.trim() || null } : {}),
          } : { name: name.trim(), description: description.trim() || null })
        }}
      >
        <h2 className="pr-8 text-lg font-semibold">
          {template ? t('roles.copyTitle', { name: roleLabel(t, template.name, template.isSystemRole === true) }) : role ? t("roles.edit") : t("roles.add")}
        </h2>
        <fieldset disabled={mutation.isPending} className="space-y-4 rounded-xl border border-border bg-muted/25 p-4">
          <label className="block space-y-1.5 text-sm font-medium">
            {t("roles.name")}
            <Input
              name="name"
              value={name}
              onChange={event => setName(event.target.value)}
              required
              maxLength={100}
            />
          </label>
          <label className="block space-y-1.5 text-sm font-medium">
            {t("roles.description")}
            <Textarea
              name="description"
              rows={3}
              value={description}
              onChange={event => setDescription(event.target.value)}
              maxLength={500}
            />
          </label>
        </fieldset>
        {template && (
          <div className="space-y-2">
            {source.isFetching && <p role="status">{t('roles.loadingTemplate')}</p>}
            {source.isError && <p role="alert">{errorMessage(source.error)}</p>}
            {source.data && (
              <>
                <h3 className="text-sm font-semibold">{t('roles.copiedPermissions', { count: source.data.rolePermissions.length })}</h3>
                <ul className="max-h-48 space-y-1 overflow-y-auto text-sm" aria-label={t('roles.templatePermissions')}>
                  {source.data.rolePermissions.map(({ permission }) => (
                    <li key={permission.id}>{permissionLabel(permission)}</li>
                  ))}
                </ul>
                {!withinScope && <p role="alert">{t('roles.outsideScope')}</p>}
              </>
            )}
            {(source.isError || reviewRequired) && (
              <Button variant="outline" type="button" disabled={source.isFetching} onClick={async () => {
                const result = await source.refetch()
                if (result.isSuccess) {
                  setReviewRequired(false)
                  mutation.reset()
                }
              }}>
                <RefreshCw size={16} />
                {t('roles.reloadTemplate')}
              </Button>
            )}
          </div>
        )}
        {mutation.isError && <p role="alert">{errorMessage(mutation.error)}</p>}
        {role && reviewRequired && <Button type="button" variant="outline" onClick={onReload}>
          <RefreshCw size={16} /> {t('roles.reloadMetadata')}
        </Button>}
        <DialogFooter>
          <Button type="submit" className="min-h-11" isLoading={mutation.isPending} disabled={mutation.isPending || !ready}>
            {t("roles.save")}
          </Button>
        </DialogFooter>
      </form>
    </UnsavedChangesDialog>
  )
}

function RolePermissions({
  role,
  onClose,
  onToast,
}: {
  role: Role
  onClose: () => void
  onToast: (message: string) => void
}) {
  const { employee, authorization } = useOutletContext<Session>()
  const { t } = useTranslation()
  const client = useQueryClient()
  const flight = useRef(false)
  const [baseline, setBaseline] = useState<string[] | null>(null)
  const [selected, setSelected] = useState<string[] | null>(null)
  const [search, setSearch] = useState('')
  const [showKeys, setShowKeys] = useState(false)
  const [reviewRequired, setReviewRequired] = useState(false)
  const granted = new Set(authorization.permissionKeys)
  const canReadCatalog = granted.has('/permissions_read')
  const query = useQuery({
    queryKey: ['private', employee.id, 'role-permissions', role.id],
    queryFn: ({ signal }) => getRolePermissions(role.id, signal),
    retry: false,
    refetchOnWindowFocus: false,
  })
  const catalog = useQuery({
    queryKey: ['private', employee.id, 'permissions'],
    queryFn: ({ signal }) => getAllPermissions(signal),
    enabled: canReadCatalog,
    retry: false,
  })
  const ids =
    selected ??
    query.data?.rolePermissions?.map((item) => item.permission.id) ??
    []
  const originalIds = baseline ?? query.data?.rolePermissions.map(item => item.permission.id) ?? []
  const dirty = selected !== null && (ids.length !== originalIds.length || ids.some(id => !originalIds.includes(id)))
  const ready =
    canReadCatalog &&
    granted.has('/roles_permissions_update') &&
    query.isSuccess &&
    catalog.isSuccess &&
    !query.isFetching &&
    !catalog.isFetching &&
    query.data.canManagePermissions &&
    !reviewRequired
  const needle = search.trim().toLocaleLowerCase('vi')
  const grouped = groupPermissions(
    (canReadCatalog
      ? (catalog.data ?? [])
      : (query.data?.rolePermissions.map((entry) => entry.permission) ?? [])
    ).filter((permission) =>
      [permissionLabel(permission), permission.name, permission.key, permission.description ?? ''].some(
        (value) => value.toLocaleLowerCase('vi').includes(needle),
      ),
    ),
  )
  const mutation = useMutation({
    retry: false,
    mutationFn: ({ permissionIds, expectedPermissionIds }: { permissionIds: string[]; expectedPermissionIds: string[] }) =>
      replaceRolePermissions(role.id, permissionIds, expectedPermissionIds),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['private'] })
      onToast(t("roles.permissionsSaved"))
      onClose()
    },
    onSettled: () => {
      flight.current = false
    },
    onError: () => {
      setReviewRequired(true)
      void client.invalidateQueries({ queryKey: sessionKey })
    },
  })
  return (
    <UnsavedChangesDialog
      open
      maxWidth="xl"
      className="flex flex-col overflow-hidden rounded-2xl p-0"
      dirty={dirty}
      blocked={mutation.isPending}
      onClose={onClose}
    >
      <DialogHeader className="mb-0 shrink-0 border-b border-border px-4 py-4 pr-12 sm:px-6 sm:pr-14">
        <DialogTitle className="break-words">{t("roles.permissionsTitle")} {roleLabel(t, role.name, role.isSystemRole === true)}</DialogTitle>
      </DialogHeader>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain bg-muted/20 px-4 py-4 sm:px-6">
        {(query.isPending || (canReadCatalog && catalog.isPending)) && (
          <p role="status">{t("roles.permissionsLoading")}</p>
        )}
        {(query.isError || (canReadCatalog && catalog.isError)) && (
          <div role="alert" className="space-y-2 py-3">
            <p>{errorMessage(query.error || catalog.error)}</p>
            <Button
              variant="outline"
              onClick={() => {
                void query.refetch()
                if (canReadCatalog) void catalog.refetch()
              }}
            >
              <RefreshCw size={16} />
              {t("roles.retry")}
            </Button>
          </div>
        )}
        {query.isSuccess && !query.data.canManagePermissions && (
          <p role="status" className="rounded-lg border border-border bg-card p-3 text-sm text-muted-foreground">
            {t("roles.protected")}
          </p>
        )}
        <div className="space-y-3 rounded-xl border border-border bg-card p-3 sm:p-4">
          <label className="block space-y-1.5 text-sm font-medium">
            {t("roles.search")}
            <Input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm tabular-nums text-muted-foreground">
              {ids.length} {t("roles.selectedCount")}
            </p>
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              <input type="checkbox" className="size-4 accent-primary" checked={showKeys} onChange={(event) => setShowKeys(event.target.checked)} />
              {t('permissions.showKeys')}
            </label>
          </div>
        </div>
        <div className="space-y-4">
          {grouped.map(([label, permissions]) => (
            <fieldset
              key={label}
              disabled={!ready || mutation.isPending}
              className="min-w-0 rounded-xl border border-border bg-card p-3"
            >
              <legend className="px-1 text-sm font-semibold">{label}</legend>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {permissions.map((permission) => (
                  <label
                    key={permission.id}
                    className="flex min-w-0 items-start gap-2 rounded-lg border border-border bg-muted/20 px-2.5 py-2 text-sm"
                  >
                    <input
                      type="checkbox"
                      className="mt-0.5 size-4 shrink-0 accent-primary"
                      checked={ids.includes(permission.id)}
                      disabled={!granted.has(permission.key)}
                      onChange={(event) => {
                        setBaseline(previous => previous ?? query.data?.rolePermissions.map((entry) => entry.permission.id) ?? [])
                        setSelected(
                          event.target.checked
                            ? [...ids, permission.id]
                            : ids.filter((id) => id !== permission.id),
                        )
                      }}
                    />
                    <span className="min-w-0 break-words">
                      {permissionLabel(permission)}
                      {isSensitivePermission(permission.key) && (
                        <Badge variant="warning" className="ml-2">
                          {t("roles.sensitive")}
                        </Badge>
                      )}
                      {showKeys && <span className="block break-all text-xs text-muted-foreground">
                        {permission.key}
                      </span>}
                      {!granted.has(permission.key) && (
                        <span className="block text-xs text-muted-foreground">
                          {t("roles.outsideGrant")}
                        </span>
                      )}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
          {(canReadCatalog ? catalog.isSuccess : query.isSuccess) &&
            grouped.length === 0 && (
              <p className="text-sm">{t("roles.noMatch")}</p>
            )}
        </div>
        {reviewRequired && (
          <Button
            variant="outline"
            disabled={query.isFetching || catalog.isFetching}
            onClick={async () => {
              const [current, permissions] = await Promise.all([
                query.refetch(),
                catalog.refetch(),
              ])
              if (current.isSuccess && permissions.isSuccess) {
                setBaseline(null)
                setSelected(null)
                setReviewRequired(false)
                mutation.reset()
              }
            }}
          >
            <RefreshCw size={16} /> {t("roles.reconcile")}
          </Button>
        )}
        {mutation.isError && <p role="alert" className="break-words text-sm text-destructive">{errorMessage(mutation.error)}</p>}
      </div>
      <DialogFooter className="mt-0 shrink-0 bg-card px-4 py-3 sm:px-6">
        <Button
          type="button"
          className="min-h-11"
          isLoading={mutation.isPending}
          disabled={!ready || mutation.isPending}
          onClick={() => {
            if (!ready || flight.current) return
            const previousIds = new Set(
              query.data?.rolePermissions.map((entry) => entry.permission.id),
            )
            const changedSensitive = catalog.data?.some(
              (permission) =>
                isSensitivePermission(permission.key) &&
                previousIds.has(permission.id) !== ids.includes(permission.id),
            )
            if (
              changedSensitive &&
              !window.confirm(
                t('roles.confirmSensitive') + ' ' + role.name + '?',
              )
            )
              return
            if (
              !ids.length &&
              !window.confirm(t("roles.confirmRevoke"))
            )
              return
            flight.current = true
            mutation.mutate({
              permissionIds: ids,
              expectedPermissionIds: baseline ?? query.data?.rolePermissions.map((entry) => entry.permission.id) ?? [],
            })
          }}
        >
          {t("roles.savePermissions")}
        </Button>
      </DialogFooter>
    </UnsavedChangesDialog>
  )
}
