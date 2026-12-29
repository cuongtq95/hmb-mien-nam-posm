import { PosmSubmission } from '../types/posm';
import { formatDateTimeVN } from '../utils/format';
import { StatusBadge } from './StatusBadge';

export function ReportHeading({item}:{item:PosmSubmission}) {
  return <div className="space-y-1">
    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
      <span title={item.id} className="min-w-0 max-w-full [overflow-wrap:anywhere] text-[11px] min-[375px]:text-xs sm:text-sm tracking-tight font-semibold tabular-nums">{item.id}</span>
      <StatusBadge status={item.status} className="shrink-0 max-sm:text-[10px] max-sm:px-1.5"/>
    </div>
    <p className="text-xs font-medium text-stone-600 tabular-nums">
      {item.submittedAt ? formatDateTimeVN(item.submittedAt).slice(0,16) : item.period}{item.photoCount > 0 && ' · '+item.photoCount+' ảnh'}
    </p>
  </div>
}
