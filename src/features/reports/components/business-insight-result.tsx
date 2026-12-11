import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, ArrowRight, ChevronDown } from 'lucide-react'
import { currentLanguage } from '../../../shared/i18n'
import { Badge, Button, cn } from '../../../shared/ui'
import type { BusinessInsight } from '../business-insights.api'
import { hasGeminiFindings, hasNoPaidInvoices, insightTime as time, insightMetricLabel as metricLabel, insightMetricValue as metricValue } from '../business-insight-format'
import { CopyBusinessInsight } from './copy-business-insight'

const keyMetricNames = ['netReceipts', 'paidInvoiceCount', 'estimatedGrossProfit'] as const
const disclosureClass = 'group rounded-xl border border-border bg-card px-4 sm:px-5'
const summaryClass = 'flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-md py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden'

export function BusinessInsightResult({ job, onSelectYesterday }: { job: BusinessInsight; onSelectYesterday?: () => void }) {
  const { t } = useTranslation()
  const [metricGroup, setMetricGroup] = useState('overview')
  const snapshot = job.snapshot
  const analysis = job.status === 'COMPLETED' ? job.analysis : null
  const noPaidInvoices = hasNoPaidInvoices(job)
  const hasGemini = hasGeminiFindings(job)
  const metrics = new Map(snapshot?.metrics.map(metric => [metric.key, metric]))
  const keyMetrics = keyMetricNames.flatMap(key => {
    const metric = metrics.get(key)
    return metric ? [metric] : []
  })
  const hasBreakdown = snapshot?.metrics.some(metric => metric.key.startsWith('item.') || metric.key.startsWith('category.')) ?? false
  const displayedMetrics = snapshot?.metrics.filter(metric => {
    const group = metric.key.startsWith('item.') ? 'item' : metric.key.startsWith('category.') ? 'category' : 'overview'
    return group === (hasBreakdown ? metricGroup : 'overview')
  }) ?? []
  const zeroCost = metrics.get('zeroCostSnapshotCount')
  const sold = metrics.get('soldItemCount')
  const costed = metrics.get('itemsWithCostSnapshot')
  const missingCosts = sold?.unit === 'COUNT' && costed?.unit === 'COUNT' && (
    BigInt(costed.value) < BigInt(sold.value) || BigInt(costed.previousValue) < BigInt(sold.previousValue)
  )
  const hasZeroCosts = zeroCost && (!/^0(?:\.0+)?$/.test(zeroCost.value) || !/^0(?:\.0+)?$/.test(zeroCost.previousValue))

  return <div className="min-w-0 space-y-4">
    <section className="space-y-4 rounded-xl border border-border bg-card p-4 shadow-xs sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h3 className="font-semibold">{t('insights.resultTitle')}</h3>
          <dl className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-xs">
            <dt className="text-muted-foreground">{t('insights.savedPeriod')}</dt>
            <dd className="font-medium tabular-nums">{time(job.period.from)} – {time(job.period.to)}</dd>
          </dl>
          {snapshot && <p className="text-xs text-muted-foreground">{t('insights.snapshotAt', { time: time(snapshot.asOf) })}</p>}
        </div>
        {analysis && <CopyBusinessInsight job={job} />}
      </div>
      {!!keyMetrics.length && <dl className="grid gap-2 @min-[20rem]:grid-cols-2 @min-[36rem]:grid-cols-[repeat(auto-fit,minmax(10rem,1fr))]" aria-label={t('insights.keyMetrics')}>
        {keyMetrics.map(metric => (
          <div key={metric.key} className={cn(
            'min-w-0 space-y-1 rounded-lg border border-border bg-muted/25 px-3 py-2.5',
            keyMetrics.length % 2 === 1 && 'last:col-span-full @min-[36rem]:last:col-span-1',
          )}>
            <dt className="text-xs font-semibold text-muted-foreground">{metricLabel(metric)}</dt>
            <dd className="font-bold tabular-nums [overflow-wrap:anywhere] sm:text-lg">{metricValue(metric.value, metric.unit)}</dd>
            <dd className="text-xs tabular-nums text-muted-foreground [overflow-wrap:anywhere]">
              {t('insights.previousMetric', { value: metricValue(metric.previousValue, metric.unit) })}
            </dd>
          </div>
        ))}
      </dl>}
    </section>
    {job.status === 'FAILED' && <p role="alert" className="text-sm text-destructive">{t('insights.failed')}</p>}
    {job.errorCode === 'AI_OUTCOME_UNKNOWN' && <p className="text-sm text-muted-foreground">{t('insights.outcomeUnknown')}</p>}
    {(hasZeroCosts || missingCosts) && <div role="status" className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm">
      <AlertTriangle size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-amber-700 dark:text-amber-300" />
      <div className="space-y-1">
        {hasZeroCosts && <p>{t('insights.zeroCosts')}</p>}
        {missingCosts && <p>{t('insights.missingCosts')}</p>}
      </div>
    </div>}
    {analysis && <section className="space-y-4" aria-label={t('insights.findings')}>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-base font-semibold">{t('insights.findings')}</h3>
        <Badge variant="outline">{t(hasGemini ? 'insights.sourceGemini' : 'insights.sourceSystem')}</Badge>
      </div>
      {noPaidInvoices ? <div className="space-y-3 rounded-xl border border-border bg-card p-4 sm:p-5">
        <p className="text-sm">{t('insights.noPaidInvoices')}</p>
        {onSelectYesterday && <Button variant="outline" onClick={onSelectYesterday}>{t('insights.selectYesterday')}</Button>}
      </div> : <>
        {currentLanguage() === 'en' && <p className="text-xs text-muted-foreground">{t('insights.originalLanguage')}</p>}
        <div className="space-y-1.5 rounded-xl border border-primary/15 bg-primary/5 p-4">
          <h4 className="text-sm font-semibold">{t('insights.summaryTitle')}</h4>
          <p className="whitespace-pre-wrap text-sm leading-relaxed [overflow-wrap:anywhere]">{analysis.summary}</p>
          {hasGemini && <p className="pt-1 text-xs text-muted-foreground">{t('insights.notice')}</p>}
        </div>
        <ol className="list-none space-y-3">{analysis.findings.map((finding, index) => <li key={index} className="space-y-3 rounded-xl border border-border bg-card p-4 sm:p-5">
          <div className="flex flex-wrap items-start gap-2">
            <h4 className="min-w-0 whitespace-pre-wrap break-words text-sm font-semibold [overflow-wrap:anywhere]">{finding.title}</h4>
            <Badge variant={finding.kind === 'HYPOTHESIS' ? 'warning' : 'outline'} className="whitespace-normal">
              {t(finding.kind === 'HYPOTHESIS' ? 'insights.hypothesis' : 'insights.observation')}
            </Badge>
          </div>
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">{finding.detail}</p>
          <div className="flex items-start gap-2 rounded-lg bg-muted/55 px-3 py-2.5">
            <ArrowRight size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-primary" />
            <div className="min-w-0 space-y-0.5">
              <p className="text-xs font-semibold text-primary">{t('insights.action')}</p>
              <p className="whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">{finding.action}</p>
            </div>
          </div>
          <details open={index === 0} className="group border-t border-border">
            <summary className={summaryClass}>
              {t('insights.evidence')}
              <ChevronDown className="size-4 shrink-0 text-muted-foreground group-open:rotate-180" aria-hidden="true" />
            </summary>
            <ul className="space-y-1.5 pb-1 text-sm tabular-nums">{finding.metricKeys.map(key => {
              const metric = metrics.get(key)!
              return <li key={key} className="break-words [overflow-wrap:anywhere]">
                {t('insights.metricEvidence', { label: metricLabel(metric), value: metricValue(metric.value, metric.unit), previous: metricValue(metric.previousValue, metric.unit) })}
              </li>
            })}</ul>
          </details>
        </li>)}</ol>
        {!!analysis.limitations.length && <details className={disclosureClass}>
          <summary className={summaryClass}>
            {t('insights.limits')}
            <ChevronDown className="size-4 shrink-0 text-muted-foreground group-open:rotate-180" aria-hidden="true" />
          </summary>
          <ul className="list-disc space-y-1 pb-4 pl-4 text-sm">{analysis.limitations.map((limit, index) =>
            <li key={index} className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{limit}</li>)}</ul>
        </details>}
      </>}
    </section>}
    {snapshot ? <details open={!analysis} className={disclosureClass}>
      <summary className={summaryClass}>
        {t('insights.systemMetrics')}
        <ChevronDown className="size-4 shrink-0 text-muted-foreground group-open:rotate-180" aria-hidden="true" />
      </summary>
      <section className="space-y-3 py-3" aria-label={t('insights.systemMetrics')}>
        <p className="text-sm">{t('insights.comparisonPeriod', { from: time(snapshot.comparisonPeriod.from), to: time(snapshot.comparisonPeriod.to) })}</p>
        <p className="text-sm">{t(snapshot.comparisonBasis === 'PREVIOUS_DAY_SAME_WINDOW' ? 'insights.sameWindow' : 'insights.previousWindow')}</p>
        <p className="text-sm text-muted-foreground">{t('insights.accountingBasis')}</p>
        {hasBreakdown && <p className="text-sm text-muted-foreground">{t('insights.breakdownNotice')}</p>}
        {hasBreakdown && <label className="flex flex-wrap items-center gap-2 text-sm font-medium">
          {t('insights.metricGroup')}
          <select value={metricGroup} onChange={event => setMetricGroup(event.target.value)}
            className="min-h-11 max-w-full rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring">
            <option value="overview">{t('insights.overview')}</option>
            <option value="item">{t('insights.items')}</option>
            <option value="category">{t('insights.categories')}</option>
          </select>
        </label>}
        {!snapshot.metrics.length && <p role="status">{t('insights.dataEmpty')}</p>}
        {!!snapshot.metrics.length && <div className="max-w-full overflow-x-auto">
          <table className="w-full min-w-[28rem] text-left text-sm">
            <caption className="sr-only">{t('insights.tableCaption')}</caption>
            <thead><tr className="border-b border-border">
              <th scope="col" className="p-2">{t('insights.metric')}</th>
              <th scope="col" className="p-2 text-right">{t('insights.current')}</th>
              <th scope="col" className="p-2 text-right">{t('insights.previous')}</th>
            </tr></thead>
            <tbody>{displayedMetrics.map(metric => <tr key={metric.key} className="border-b border-border">
              <th scope="row" className="max-w-64 break-words p-2 font-medium [overflow-wrap:anywhere]">{metricLabel(metric)}</th>
              <td className="whitespace-nowrap p-2 text-right tabular-nums">{metricValue(metric.value, metric.unit)}</td>
              <td className="whitespace-nowrap p-2 text-right tabular-nums">{metricValue(metric.previousValue, metric.unit)}</td>
            </tr>)}</tbody>
          </table>
        </div>}
      </section>
    </details> : <p className="text-sm text-muted-foreground">{t('insights.noSnapshot')}</p>}
    <details className={disclosureClass}>
      <summary className={summaryClass}>
        {t('insights.technical')}
        <ChevronDown className="size-4 shrink-0 text-muted-foreground group-open:rotate-180" aria-hidden="true" />
      </summary>
      <dl className="grid gap-3 py-3 text-sm sm:grid-cols-2">
        <div className="min-w-0"><dt className="text-muted-foreground">{t('insights.requestedAt')}</dt><dd>{time(job.requestedAt)}</dd></div>
        {hasGemini && <div className="min-w-0"><dt className="text-muted-foreground">{t('insights.model')}</dt><dd className="break-words [overflow-wrap:anywhere]">{job.model} / {job.promptVersion}</dd></div>}
      </dl>
    </details>
  </div>
}
