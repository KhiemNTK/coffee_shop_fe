import { useTranslation } from 'react-i18next'
import { useMutation } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { issueReorderKey } from '../online-orders.api'
import { errorMessage } from '../../../shared/api/client'
import { Button, Input } from '../../../shared/ui'

export function ReorderLink({
  requestId,
  accessToken,
}: {
  requestId: string
  accessToken: string
}) {
  const { t: translate } = useTranslation()
  const key = useMutation({ mutationFn: () => issueReorderKey(requestId, accessToken) })
  const url = key.data
    ? `${window.location.origin}/reorder#requestId=${encodeURIComponent(requestId)}&key=${encodeURIComponent(key.data.reorderToken)}`
    : ''
  return (
    <section className="flex min-w-0 flex-col items-start gap-3 border-t border-border pt-4">
      <Button variant="outline" className="min-h-11 max-w-full whitespace-normal" isLoading={key.isPending} onClick={() => key.mutate()}>
        {translate('takeaway.createReorderLink')}
      </Button>
      {key.error && (
        <p role="alert" className="text-sm text-destructive">
          {errorMessage(key.error)}
        </p>
      )}
      {key.data && (
        <>
          <label className="flex w-full min-w-0 flex-col gap-2 text-sm leading-relaxed">
            <span>
              {translate('takeaway.privateLinkExpiry')}{' '}
              {new Date(key.data.expiresAt).toLocaleDateString('vi-VN')}
            </span>
            <Input readOnly value={url} onFocus={(event) => event.target.select()} />
          </label>
          <Link
            to={url.slice(window.location.origin.length)}
            className="block text-sm font-semibold text-primary"
          >
            {translate('takeaway.reorderThis')}
          </Link>
        </>
      )}
    </section>
  )
}
