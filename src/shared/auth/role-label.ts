import type { TFunction } from 'i18next'

const systemRoleCodes = ['INVENTORY_STAFF', 'KITCHEN', 'WAITER', 'CASHIER', 'MANAGER', 'OWNER'] as const

function isSystemRoleCode(name: string): name is (typeof systemRoleCodes)[number] {
  return systemRoleCodes.some(code => code === name)
}

export function roleLabel(t: TFunction, name: string, isSystemRole = true): string {
  return isSystemRole && isSystemRoleCode(name) ? t(`roles.builtin.${name}.label`) : name
}

export function roleDescription(t: TFunction, role: {
  name: string
  isSystemRole?: boolean
  description?: string | null
}): string {
  return role.isSystemRole && isSystemRoleCode(role.name)
    ? t(`roles.builtin.${role.name}.description`)
    : role.description ?? ''
}
