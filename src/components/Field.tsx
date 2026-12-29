import { useEffect, useState, useRef } from 'react'
import { Dealer, PosmSubmission } from '../types/posm'
import { isDemoMode, PosmApiError, request } from '../services/posmApi'
import { formatDateTimeVN, normalizeText } from '../utils/format'
import { PhotoStrip } from './PhotoStrip'

export const regions = ['Hồ Chí Minh 1','Hồ Chí Minh 2','Miền Tây','Miền Trung','Nam Miền Trung Tây Nguyên']
export const panel = 'bg-white rounded-2xl p-4 sm:p-5 border border-[#EAE0E0] space-y-3 min-w-0'
export const action = 'rounded-xl px-3 py-2 min-h-11 text-sm font-semibold bg-red-50 text-red-800 disabled:opacity-50'
export type Report = PosmSubmission & {region:string;repCode:string;warning?:string}
export type Session = {token:string;role:string; expiresAt:number}
export type Open = (row:PosmSubmission,index:number)=>void
export type Retake = (row:PosmSubmission)=>void

export function Select({title,values,value,onChange,disabled,empty='Tất cả'}:{
  title:string;values:string[];value:string;onChange:(v:string)=>void;disabled?:boolean;empty?:string
}) {
  return <label className="block text-xs font-semibold text-stone-600 min-w-0">{title}
    <select className="mt-1 font-normal w-full min-h-11 bg-white border border-stone-200 rounded-xl text-sm px-2 text-stone-900 disabled:bg-stone-50" value={value}
      disabled={disabled} onChange={e=>onChange(e.target.value)}>
      <option value="">{empty}</option>
      {values.map(v=><option key={v}>{v}</option>)}
    </select>
  </label>
}

export function outcome(status?:string) {
  if (!status) return 'Chưa chụp'
  if (['Đã duyệt','Đạt','Đã thanh toán','Đã đối chiếu bảng hiệu'].includes(status)) return 'Đạt'
  if (['Yêu cầu chụp lại','Cần bổ sung','Không đạt','Cần chụp lại'].includes(status)) return 'Cần chụp lại'
  return 'Chờ duyệt'
}
export function Badge({status}:{status?:string}) {
  const name=outcome(status)
  const color={'Chưa chụp':'bg-stone-100 text-stone-600','Đạt':'bg-emerald-50 text-emerald-800','Chờ duyệt':'bg-amber-50 text-amber-800','Cần chụp lại':'bg-red-50 text-red-800'}[name]
  return <span className={'inline-block text-xs font-semibold rounded-lg px-2 py-1 '+color}>{status==='Cần bổ sung'?status:name}</span>
}
// Compare full results before applying date, text or status filters.
export function newerSubmissions(rows:PosmSubmission[]) {
  const group=(r:PosmSubmission)=>JSON.stringify([r.dealerCode,r.program])
  const newest=new Map<string,PosmSubmission>()
  for(const r of rows){
    if(!r.program||!Number.isFinite(Date.parse(r.submittedAt)))continue
    const key=group(r),prev=newest.get(key)
    if(!prev||Date.parse(r.submittedAt)>Date.parse(prev.submittedAt))newest.set(key,r)
  }
  return (r:PosmSubmission)=>{
    const next=newest.get(group(r))
    return next&&Date.parse(next.submittedAt)>Date.parse(r.submittedAt)?next:undefined
  }
}

export function Followup({row,retake,newer}:{row:PosmSubmission;retake:Retake;newer?:PosmSubmission}) {
  if(outcome(row.status)!=='Cần chụp lại') return null
  if(newer)return <div className="text-xs text-stone-600 mt-2 break-words space-y-1">
    {row.reviewNote&&<p>Phản hồi cũ · {row.reviewNote}</p>}
    <p>Đã gửi lại · {formatDateTimeVN(newer.submittedAt).slice(0,16)} <Badge status={newer.status}/></p>
  </div>
  return <div className="text-sm text-red-800 mt-2 break-words"><p>{row.reviewNote || 'Liên hệ quản lý để bổ sung lý do.'}</p>
    <button type="button" className={action+' mt-1'} onClick={()=>retake(row)}>Chụp lại</button></div>
}

export function useReports(session?:Session,expired?:()=>void,enabled=true) {
  const [rows,setRows]=useState<Report[]|null>(()=>isDemoMode()?[]:null)
  const [error,setError]=useState('')
  const [version,refresh]=useState(0)
  const revision=useRef(0)
  const deferred=useRef<number|undefined>(undefined)
  useEffect(()=>()=>{window.clearTimeout(deferred.current);deferred.current=undefined},[session])
  useEffect(()=>{
    if(!enabled)setRows(null)
    if(!enabled)return
    if(isDemoMode()){setRows([]);return}
    let active=true, busy=false
    const previews=new Map<string,string[]>()
    const poll=async()=>{
      if(document.hidden || busy || !navigator.onLine || deferred.current!==undefined) return
      const start=revision.current
      busy=true
      try {
        const res=await request(session?{action:'adminRows',token:session.token,known:[...previews.keys()]}:{action:'progress'},AbortSignal.timeout(30000))
        if(active&&start===revision.current){
          const next=res.items.map((r:Report)=>({
            ...r,photos:[],period:r.period||'',thumbs:r.thumbs??previews.get(r.id)
          }))
          previews.clear()
          if(session)for(const r of next.slice(0,120))if(r.thumbs?.length)previews.set(r.id,r.thumbs)
          setRows(next)
          setError('')
        }
      }catch(e){
        if(active){
          if(e instanceof PosmApiError && e.expired)expired?.()
          setError('Chưa cập nhật được dữ liệu. Thử tải lại.')
        }
      }finally{busy=false}
    }
    const initial=window.setTimeout(poll,0)
    const timer=window.setInterval(poll,45000)
    window.addEventListener('online',poll)
    document.addEventListener('visibilitychange',poll)
    return ()=>{active=false;clearTimeout(initial);clearInterval(timer);window.removeEventListener('online',poll);document.removeEventListener('visibilitychange',poll)}
  },[session,version,enabled])
  function onSaved(id:string,status:Report['status'],reviewNote:string){
    setRows(prev=>prev?.map(r=>r.id===id?{...r,status,reviewNote}:r)??null)
    revision.current++
    window.clearTimeout(deferred.current)
    deferred.current=window.setTimeout(()=>{deferred.current=undefined;refresh(n=>n+1)},2500)
  }
  function reload(){
    window.clearTimeout(deferred.current)
    deferred.current=undefined
    refresh(n=>n+1)
  }
  return {rows,error,reload,onSaved}
}

export function latest(rows:Report[]){
  const map=new Map<string,Report>()
  for(const row of rows)if(!map.has(row.dealerCode))map.set(row.dealerCode,row)
  return map
}
export const rate=(n:number,d:number)=>d?Math.round(100*n/d):0
export function counts(dealers:Dealer[],map:Map<string,Report>){
  let done=0,pass=0,fail=0
  for(const d of dealers){
    const row=map.get(d.code)
    if(!row)continue
    done++
    if(outcome(row.status)==='Đạt')pass++
    if(outcome(row.status)==='Cần chụp lại')fail++
  }
  return {total:dealers.length,done,pass,fail,coverage:rate(done,dealers.length),approved:rate(pass,done)}
}
export function Stats({data}:{data:ReturnType<typeof counts>}){
  return <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
    {['Khách phụ trách','Đã chụp','Đạt','Độ phủ'].map((label,i)=><div className="bg-stone-50 rounded-xl px-3 py-2" key={label}>
      <div className="text-xs text-stone-600">{label}</div>
      <strong className={'text-xl '+(i===2?'text-emerald-700':i===3?'text-red-700':'')}>{[data.total,data.done,data.pass,data.coverage+'%'][i]}</strong>
    </div>)}
  </div>
}

type Props={dealers:Dealer[];loadingCatalog?:boolean;onRepChange?:(name:string)=>void;program:string;onSelect?:(d:Dealer)=>void;open?:Open;retake?:Retake}
export function DealerList({dealers,loadingCatalog,onRepChange,program,onSelect,progress,open,retake}:Props&{progress:ReturnType<typeof useReports>}){
  const {area,rep,controls,regional,reps}=useTeam(dealers,onSelect?'posm:captureTeam':'posm:lookupTeam',false,onRepChange)
  const [query,setQuery]=useState('')
  const [status,setStatus]=useState('')
  useEffect(()=>{setQuery('');setStatus('')},[area,rep,program])
  const {rows,error,reload}=progress
  const list=regional.filter(d=>rep&&d.repCode===rep)
  const reports=latest((rows||[]).filter(r=>!program||r.program===program))
  const needle=normalizeText(query.trim())
  const matches=list.filter(d=>normalizeText([d.name,d.code,d.district,d.province].join(' ')).includes(needle))
  const stateOf=(d:Dealer)=>outcome(reports.get(d.code)?.status)
  const shown=matches.filter(d=>!status||stateOf(d)===status)
  return <div className={onSelect?'space-y-3':panel+' mb-4'}>
    {!onSelect&&<div className="flex items-center justify-between"><h2 className="font-bold">Khách hàng phụ trách</h2><button type="button" className={action} onClick={reload}>Cập nhật</button></div>}
    {controls}
    {area&&!loadingCatalog&&!reps.size&&<p className="text-sm">Chưa phân công TDV tại khu vực này.</p>}
    {rep&&error&&<button type="button" className={action} onClick={reload}>{error}</button>}
    {rep&&!loadingCatalog&&rows&&!onSelect&&<Stats data={counts(list,reports)}/>}
    {rep&&loadingCatalog&&<div role="status" aria-label="Đang tải danh sách khách hàng" className="h-12 bg-stone-100 rounded-xl motion-safe:animate-pulse"/>}
    {rep&&!loadingCatalog&&<>
      <input type="search" aria-label="Lọc khách hàng của TDV" placeholder="Tên, mã KH hoặc quận/huyện" value={query} onChange={e=>setQuery(e.target.value)} className="w-full border border-[#DFD5D5] rounded-xl px-3 min-h-11 text-sm"/>
      {rows&&<div className="flex flex-wrap gap-1" role="group" aria-label="Lọc nhanh khách hàng">
        {['','Chưa chụp','Cần chụp lại'].map(v=><button type="button" key={v} aria-pressed={v===status} onClick={()=>setStatus(v)} className="rounded-lg bg-stone-100 px-2 py-2 min-h-10 text-xs font-semibold aria-pressed:bg-red-700 aria-pressed:text-white">
          {v||'Tất cả'} {v?matches.filter(d=>stateOf(d)===v).length:matches.length}
        </button>)}
      </div>}
      {!shown.length&&<p className="text-sm text-muted">Không có khách hàng phù hợp.</p>}
    </>}
    {rep&&!loadingCatalog&&<div className="divide-y divide-stone-100 max-h-96 overflow-auto">
      {shown.map(d=>{
        const row=reports.get(d.code)
        const title=<><span className="min-w-0 break-words">{d.name}<small className="block text-xs text-muted">{[d.code,d.district].filter(Boolean).join(' · ')}</small></span>
          <span className="shrink-0">{rows?<Badge status={row?.status}/>:error||!navigator.onLine?null:
            <span className="text-xs text-stone-500">Đang tải…</span>}</span></>
        return onSelect?<button key={d.code} type="button" className="w-full text-left text-sm py-3 flex justify-between gap-2 items-center hover:bg-red-50" onClick={()=>onSelect(d)}>{title}</button>:
        <div key={d.code} className="py-3 space-y-2 text-sm"><div className="flex justify-between gap-2">{title}</div>
          {row&&open&&retake&&<><p>{row.program} · {formatDateTimeVN(row.submittedAt)}</p><PhotoStrip key={row.id} item={row} onOpen={open}/><Followup row={row} retake={retake}/></>}
        </div>
      })}
    </div>}
  </div>
}
export function useTeam(dealers:Dealer[],key:string,history=false,onRepChange?:(name:string)=>void){
  const [{area,rep},setFilter]=useState<{area:string;rep:string}>(()=>{
    try{return JSON.parse(localStorage.getItem(key)||'null')||{area:'',rep:''}}catch{return {area:'',rep:''}}
  })
  const update=(area:string,rep:string)=>{
    setFilter({area,rep})
    try{localStorage.setItem(key,JSON.stringify({area,rep}))}catch{/* optional */}
  }
  const regional=dealers.filter(d=>d.region===area)
  const reps=new Map(regional.filter(d=>d.repCode).map(d=>[d.repCode!,d.repName]))
  const controls=(
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
      <Select title="Khu vực" values={regions} value={area} empty={history?"Tất cả":"Chọn khu vực"} onChange={v=>{update(v,'');onRepChange?.('')}}/>
      <label className="text-xs font-semibold text-stone-600 min-w-0">TDV phụ trách
        <select className="font-normal w-full mt-1 rounded-xl border border-stone-200 min-h-11 text-sm px-2" value={rep} disabled={!area} onChange={e=>{const code=e.target.value;update(area,code);onRepChange?.(reps.get(code)||'')}}>
          <option value="">{history?"Tất cả":"Chọn TDV"}</option>
          {[...reps].map(([code,name])=><option value={code} key={code}>{name} · {code}</option>)}
        </select>
      </label>
    </div>
  )
  return {area,rep,controls,regional,reps}
}
