import { useTranslation } from 'react-i18next'
import { AccessCodeScanner } from '@/shared/ui/access-code-scanner'

function parsePickupToken(value: string) {
  const token = value.trim().toLowerCase()
  return /^[0-9a-f]{64}$/.test(token) ? token : null
}

export function PickupCodeScanner({ onScan, disabled }: {
  onScan: (token: string) => void
  disabled: boolean
}) {
  const { t } = useTranslation()
  return <AccessCodeScanner
    onScan={onScan}
    disabled={disabled}
    parseToken={parsePickupToken}
    label={t('takeaway.scanPickupQr')}
    invalidMessage={t('takeaway.invalidAccess')}
  />
}
