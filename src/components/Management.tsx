import { PhotoLightboxModal } from './PhotoLightboxModal'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, ChevronRight } from 'lucide-react'
import { Dealer } from '../types/posm'
import { formatDateTimeVN, normalizeText } from '../utils/format'
import { isDemoMode, PosmApiError, request } from '../services/posmApi'
import { PhotoStrip, warmPreviews } from './PhotoStrip'
import { action,Badge,counts,latest,outcome,panel,rate,regions,Report,Select,Session,Stats,useReports } from './Field'

const progressLabels = ['Chụp / KH','Độ phủ','Đạt','Tồn','Trả lại / đã chụp']

type Props={dealers:Dealer[];programs:string[];dashboard:boolean;session?:Session;setSession:(s?:Session)=>void}
export function Management(props:Props) {
  const {session,setSession}=props
  const [busy,wait]=useState(false)
  const [error,show]=useState('')
  if(isDemoMode())return <p role="status" className={panel}>Chế độ mẫu đang tắt chức năng quản lý. Cần kết nối Google Apps Script để đăng nhập.</p>
  if(session)return <Board {...props} session={session} expired={()=>{setSession();show('Phiên đã hết hạn. Đăng nhập lại.')}}/>
  return <form className={panel+' max-w-sm mx-auto mt-5'} onSubmit={async e=>{
    e.preventDefault()
    const input=e.currentTarget.elements.namedItem('code') as HTMLInputElement
    wait(true);show('')
    try{
      const {token,role}=await request({action:'login',code:input.value.trim()},AbortSignal.timeout(25000))
      setSession({token,role})
    }catch(e){show(e instanceof Error?e.message:'Thử lại.')}finally{wait(false)}
  }}>
    <h1 className="font-bold text-xl">Đăng nhập quản lý</h1>
    <p className="text-sm text-stone-600">Dùng mã của khu vực hoặc Trade Marketing để duyệt ảnh và xem tiến độ.</p>
    <input aria-label="Mã quản lý" className="w-full border rounded-xl px-3 py-3" required type="password" autoComplete="current-password" name="code" placeholder="Mã quản lý"/>
    {error&&<p role="alert" className="text-red-800 text-sm">{error}</p>}
    <button type="submit" disabled={busy} className="bg-red-700 rounded-xl min-h-11 text-white font-bold w-full">{busy?'Đang kiểm tra…':'Đăng nhập'}</button>
  </form>
}

function Review({row,customer,...tools}:ReviewTools & {row:Report;customer?:Dealer}){
  const [gallery,preview]=useState<{index:number;thumbs?:string[]}|null>(null)
  const warning=row.warning?.replace(/bảng hiệu/g,'bảng\u00a0hiệu')
  return <article className={panel+' text-sm break-words'}>
    <div className="flex justify-between gap-2 items-start"><strong>{row.dealerName}</strong><span className="shrink-0"><Badge status={row.status}/></span></div>
    <p className="text-xs text-stone-600">{row.dealerCode} · {row.region} · {customer?.repCode===row.repCode && customer?.repName ? customer.repName+' · ' : ''}{row.repCode}<br/>{formatDateTimeVN(row.submittedAt)} · {row.id}</p>
    <p>{[row.program,row.kind,row.brand].filter(Boolean).join(' · ')}</p>
    <PhotoStrip item={row} onOpen={(item,index)=>preview({index,thumbs:item.thumbs})}/>
    {warning&&<p className="text-balance text-amber-900 bg-amber-50 p-2 rounded-lg">{warning}</p>}
    {row.reviewNote&&<p>{row.reviewNote}</p>}
    <Decision row={row} {...tools}/>
    {gallery&&<PhotoLightboxModal submission={{...row,thumbs:gallery.thumbs}} startIndex={gallery.index} onClose={()=>preview(null)}>
      <div className="flex items-center justify-between gap-2 text-xs">
        <span>Duyệt cả phiếu · {row.photoCount} ảnh</span><Badge status={row.status}/>
      </div>
      {warning&&<p className="text-balance text-amber-800">{warning}</p>}
      {row.reviewNote&&<p>{row.reviewNote}</p>}
      <Decision row={row} {...tools} onSaved={(...args)=>{preview(null);tools.onSaved(...args)}}/>
    </PhotoLightboxModal>}
  </article>
}

function Decision({row,session,expired,onSaved}:ReviewTools & {row:Report}){
  const [reason,setReason]=useState('')
  const [reject,toggle]=useState(false)
  const [busy,wait]=useState(false)
  const [error,show]=useState('')
  const advanced=['Đã thanh toán','Đã đối chiếu bảng hiệu'].includes(row.status)
  async function send(decision:string){
    if(advanced&&!window.confirm('Phiếu '+row.id+' đang ở trạng thái “'+row.status+'”. Bạn muốn thay đổi trạng thái này?'))return
    wait(true);show('')
    try {
      const result=await request({action:'review',id:row.id,decision,reason,expected:row.status,previous:row.reviewNote,token:session.token},AbortSignal.timeout(30000))
      onSaved(row.id,result.status,result.reviewNote??'')
    }catch(e){
      if(e instanceof PosmApiError&&e.expired)expired()
      else show(e instanceof Error?e.message:'Chưa cập nhật.')
    }finally{wait(false)}
  }
  return <>
    {error&&<p className="text-red-800" role="alert">{error}</p>}
    {advanced&&<p className="text-emerald-800 font-medium">{row.status}</p>}
      <div className="flex gap-2">
        <button type="button" disabled={busy||row.status==="Đã duyệt"} className="flex-1 disabled:opacity-40 bg-emerald-700 text-white rounded-xl min-h-11 font-bold" onClick={()=>send('approve')}>Duyệt đạt</button>
        <button type="button" disabled={busy} className={action+' flex-1'} onClick={()=>toggle(!reject)}>{reject?'Hủy':'Từ chối'}</button>
      </div>
      {reject&&<div className="space-y-2">
        <div className="flex gap-1 flex-wrap">{['Ảnh mờ','Thiếu sản phẩm','Sai vị trí trưng bày'].map(r=><button type="button" className="bg-stone-100 rounded-lg p-2 text-xs" key={r} onClick={()=>setReason(r)}>{r}</button>)}</div>
        <textarea maxLength={500} className="w-full border rounded-lg p-2" placeholder="Lý do công khai cho TDV" value={reason} onChange={e=>setReason(e.target.value)}/>
        <button type="button" className={action} disabled={!reason.trim()||busy} onClick={()=>send('reject')}>Yêu cầu chụp lại</button>
      </div>}
  </>
}

function inPeriod(time:string,mode:string,anchor:string){
  if(!mode||!anchor)return true
  const day=new Date(time).getTime()+7*3600000
  if(!Number.isFinite(day))return false
  const date=new Date(day).toISOString().slice(0,10)
  if(mode==='Tháng')return date.slice(0,7)===anchor.slice(0,7)
  if(mode==='Ngày')return date===anchor
  const monday=Date.parse(anchor)-((new Date(anchor).getUTCDay()+6)%7)*86400000
  return day>=monday&&day<monday+7*86400000
}

function Board({session,setSession,dealers,programs,dashboard,expired}:Props&{session:Session;expired:()=>void}){
  const {rows,error,reload,onSaved}=useReports(session,expired)
  const [notice,announce]=useState('')
  useEffect(()=>{
    if(!notice)return
    const timer=window.setTimeout(()=>announce(''),4500)
    return ()=>window.clearTimeout(timer)
  },[notice])
  const tools:ReviewTools={session,expired,onSaved:(id,status,note)=>{
    onSaved(id,status,note)
    announce('Đã lưu · '+outcome(status)+' · '+id)
  }}
  const [detail,show]=useState<Drill|null>(null)
  useEffect(()=>{if(!dashboard)show(null)},[dashboard])
  const [repKey,setRepKey]=useState('')
  const [area,setArea]=useState('')
  const [program,pick]=useState('')
  const [mode,period]=useState('')
  const [date,setDate]=useState(()=>new Date(Date.now()+7*3600000).toISOString().slice(0,10))
  const [status,choose]=useState('Chờ duyệt')
  const [limit,more]=useState(24)
  const all=session.role==='Trade Marketing'
  const allowed=all?regions:[session.role]
  const scope=dealers.filter(d=>allowed.includes(d.region))
  const regional=scope.filter(d=>!area||area===d.region)
  const reps=new Map(regional.filter(d=>d.repCode).map(d=>[JSON.stringify([d.region,d.repCode]),d]))
  const selected=reps.get(repKey)
  const team=regional.filter(d=>!selected||(d.region===selected.region&&d.repCode===selected.repCode))
  const region=selected?.region||area
  const filtered=(rows||[]).filter(r=>(!program||r.program===program)&&inPeriod(r.submittedAt,mode,date))
  const visible=filtered.filter(r=>!area||area===r.region)
  const customersByCode=new Map(team.map(d=>[d.code,d]))
  const assigned=new Map(team.map(d=>[d.code,d.region]))
  const map=latest(visible.filter(r=>assigned.get(r.dealerCode)===r.region))
  const queue=visible.filter(r=>(!status||outcome(r.status)===status)&&
    (!selected||(r.region===selected.region&&r.repCode===selected.repCode)))
  const groups=new Map<string,Dealer[]>()
  for(const d of team){
    const key=d.region+'/'+d.repCode
    if(!groups.has(key))groups.set(key,[])
    groups.get(key)!.push(d)
  }
  const ranking=[...groups.values()].map(list=>({d:list[0],...counts(list,map)})).sort((a,b)=>b.coverage-a.coverage||b.approved-a.approved)
  const firstReview=dashboard||queue[0]?.thumbs?.length?undefined:queue[0]?.id
  useEffect(()=>{if(firstReview)warmPreviews([firstReview])},[firstReview])
  return <section className="space-y-4">
    <div className={panel}>
      <div className="flex items-center gap-2 flex-wrap">
        <strong className="mr-auto">{session.role}</strong>
        <button type="button" className={action} onClick={reload}>Tải lại</button>
        <button type="button" className="text-sm text-stone-600" onClick={()=>{setSession();void request({action:'logout',token:session.token}).catch(()=>{})}}>Đăng xuất</button>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {all&&<div className="min-w-0 max-sm:col-span-full"><Select title="Khu vực" values={regions} value={area} onChange={v=>{setArea(v);setRepKey('');show(null);more(24)}}/></div>}
        {all&&(!dashboard||!detail)&&<label className="min-w-0 max-sm:col-span-full text-xs font-semibold text-stone-600">TDV phụ trách
          <select className="mt-1 w-full font-normal min-h-11 bg-white rounded-xl px-2 border border-stone-200 text-sm text-stone-900"
            value={selected?repKey:''} onChange={e=>{setRepKey(e.target.value);more(24)}}>
            <option value="">Tất cả TDV</option>
            {[...reps].map(([key,d])=><option key={key} value={key}>{d.repName} · {d.repCode}</option>)}
          </select>
        </label>}
        <div className="min-w-0 max-sm:col-span-full"><Select title="Chương trình" values={[...new Set([...programs,...(rows||[]).map(r=>r.program||'').filter(Boolean)])]} value={program} onChange={pick}/></div>
        <div className={dashboard && !mode ? 'min-w-0 max-sm:col-span-full' : 'min-w-0'}><Select title="Theo ngày gửi" values={['Ngày','Tuần','Tháng']} value={mode} onChange={period}/></div>
        {mode&&<label className="text-xs font-semibold text-stone-600 min-w-0">Ngày trong kỳ<input type="date" className="mt-1 w-full min-w-0 h-11 border border-stone-200 bg-white rounded-xl px-2 text-sm font-normal text-stone-900" value={date} onChange={e=>setDate(e.target.value)}/></label>}
        {!dashboard&&<div className={mode ? 'min-w-0 max-sm:col-span-full' : 'min-w-0'}><Select title="Trạng thái" values={['Chờ duyệt','Đạt','Cần chụp lại']} value={status} onChange={choose}/></div>}
      </div>
      {error&&<p role="alert">{error}</p>}
    </div>
    {notice&&<div role="status" className="sticky top-[76px] z-20 flex justify-between items-center gap-2 shadow-sm rounded-xl bg-emerald-50 px-3 text-sm text-emerald-900">
      <span className="break-all">{notice}</span><button type="button" className="min-h-11 shrink-0" onClick={()=>announce('')}>Đóng</button>
    </div>}
    {!rows?<p>Đang đồng bộ…</p>:dashboard?<Dashboard key={area} {...{detail,show,team,map,allowed:region?[region]:allowed,scope,filtered,ranking,tools,rep:selected?.repCode}}/>:<>
      <h2 className="font-bold">Duyệt ảnh · {queue.length} phiếu</h2>
      <div className="grid sm:grid-cols-2 gap-3 items-start">
        {queue.slice(0,limit).map(row=><Review key={JSON.stringify([row.id,row.status,row.reviewNote])} row={row} customer={customersByCode.get(row.dealerCode)} {...tools}/>)}
      </div>
      {limit<queue.length&&<button type="button" className={action} onClick={()=>more(limit+24)}>Xem thêm</button>}
    </>}
  </section>
}

function Dashboard({detail,show,team,map,allowed,scope,filtered,ranking,tools,rep}:{
  detail:Drill|null;show:(target:Drill|null)=>void;rep?:string
  tools:ReviewTools
  team:Dealer[];map:Map<string,Report>;allowed:string[];scope:Dealer[];filtered:Report[]
  ranking:(ReturnType<typeof counts>&{d:Dealer})[]
}){

  const repId=(d:Dealer)=>'rep-'+encodeURIComponent(d.region)+'-'+encodeURIComponent(d.repCode||'')
  const origin=useRef<{id:string;y:number}|null>(null)
  function drill(target:Drill,id:string){
    origin.current={id,y:window.scrollY}
    show(target)
  }
  useLayoutEffect(()=>{
    if(detail||!origin.current)return
    document.getElementById(origin.current.id)?.focus({preventScroll:true})
    window.scrollTo(0,origin.current.y)
    origin.current=null
  },[detail])
  if(detail)return <CustomerList scope={{region:detail.region,rep:detail.rep??rep}} dealers={scope} reports={filtered} tools={tools} back={()=>show(null)}/>
  return <>
    <Stats data={counts(team,map)}/>
    <div className={panel}>
      <h2 className="font-bold">So sánh khu vực</h2>
      <p className="text-xs text-stone-600">Chọn khu vực hoặc TDV để xem khách hàng và duyệt ảnh. Tuần bắt đầu từ thứ Hai theo giờ Việt Nam.</p>
      {allowed.map(region=>{
        const data=counts(team.filter(d=>d.region===region),map)
        return <button type="button" key={region} id={"region-"+region.replaceAll(" ","-")} aria-label={"Xem khách hàng khu vực "+region} onClick={e=>drill({region},e.currentTarget.id)} className="block w-full text-left space-y-1 rounded-xl px-2 py-2 hover:bg-red-50 focus-visible:ring-2 focus-visible:ring-red-600">
          <span className="flex items-center gap-2 text-sm font-semibold">{region} · {data.done}/{data.total} KH<ChevronRight size={17} className="ml-auto shrink-0 text-red-700" aria-hidden/></span>
          {[data.coverage,data.approved].map((pct,i)=><span key={i} className="flex items-center gap-2 text-xs">
            <span className="w-24">{i?'Đạt / đã chụp':'Đã chụp / tổng'}</span>
            <span className="flex-1 h-2 bg-stone-100 rounded-full"><span className={'block h-full rounded-full '+(i?'bg-emerald-600':'bg-red-600')} style={{width:pct+'%'}}/></span>
            <span className="w-10 text-right">{pct}%</span>
          </span>)}
        </button>
      })}
    </div>
    <div className={panel}>
      <h2 className="font-bold">Tiến độ TDV</h2>
      <div className="overflow-x-auto">
        <table className="w-full text-right text-sm md:whitespace-nowrap max-md:block">
          <thead className="max-md:sr-only"><tr>{['TDV',...progressLabels].map(x=><th key={x} className="p-2 first:text-left text-xs text-stone-600">{x}</th>)}</tr></thead>
          <tbody className="max-md:block">{ranking.map(r=><tr className="max-md:grid max-md:grid-cols-3 max-md:gap-y-2 max-md:py-3 max-md:text-left border-t border-stone-100 hover:bg-red-50"
            key={r.d.region+'/'+r.d.repCode}>
            <td className="max-md:col-span-full min-w-0 md:p-2 text-left font-semibold"><button type="button" id={repId(r.d)} onClick={()=>drill({region:r.d.region,rep:r.d.repCode},repId(r.d))}
              className="block max-w-full min-h-11 text-left text-red-800" aria-label={'Xem khách hàng của '+r.d.repName+' '+r.d.repCode}>
              <span className="inline-flex items-center gap-1">{r.d.repName||'Chưa phân công'}<ChevronRight size={14} aria-hidden/></span><small className="block text-stone-500">{r.d.region} · {r.d.repCode}</small></button></td>
            {[r.done+'/'+r.total,r.coverage+'%',r.pass,r.total-r.done,rate(r.fail,r.done)+'%'].map((value,i)=>(
              <td key={progressLabels[i]} className="max-md:last:col-span-2 tabular-nums">
                <span aria-hidden="true" className="block md:hidden text-xs text-stone-600">{progressLabels[i]}</span>
                {value}
              </td>
            ))}
          </tr>)}</tbody>
        </table>
      </div>
    </div>
  </>
}

type Drill = {region:string;rep?:string}
type ReviewTools = {
  session:Session
  expired:()=>void
  onSaved:(id:string,status:Report['status'],reviewNote:string)=>void
}

const buckets=['Tất cả','Chưa chụp','Chờ duyệt','Đạt','Cần chụp lại'] as const
const colors=['bg-stone-800','bg-slate-600','bg-amber-700','bg-emerald-700','bg-red-700']

function CustomerList({scope,dealers,reports,tools,back}:{
  scope:Drill;dealers:Dealer[];reports:Report[];tools:ReviewTools;back:()=>void
}){
  const [status,setStatus]=useState<string>('Tất cả')
  const [query,setQuery]=useState('')
  const [rep,setRep]=useState(scope.rep??'')
  const [limit,setLimit]=useState(18)
  const heading=useRef<HTMLHeadingElement>(null)
  useLayoutEffect(()=>{
    heading.current?.focus({preventScroll:true})
    window.scrollTo(0,0)
  },[])
  const local=dealers.filter(d=>d.region===scope.region)
  const reps=new Map(local.map(d=>[d.repCode??'',d.repName||'Chưa phân công']))
  const history=new Map<string,Report[]>()
  for(const row of reports){
    if(row.region!==scope.region)continue
    const list=history.get(row.dealerCode)
    if(list)list.push(row)
    else history.set(row.dealerCode,[row])
  }
  const needle=normalizeText(query)
  const customers=local.filter(d=>(!rep||d.repCode===rep)&&
    normalizeText([d.name,d.code,d.district,d.province].join(' ')).includes(needle))
    .map(d=>{
      const [current,...older]=history.get(d.code)??[]
      return {d,current,older,label:outcome(current?.status)}
    })
  const visible=customers.filter(x=>status==='Tất cả'||x.label===status)
  const firstPhoto=visible.slice(0,5).find(x=>x.current&&!x.current.thumbs?.length)?.current?.id
  useEffect(()=>{
    if(!firstPhoto)return
    // Skip transient selections while changing region and representative.
    const timer=window.setTimeout(()=>warmPreviews([firstPhoto]),100)
    return ()=>window.clearTimeout(timer)
  },[firstPhoto])
  const card=(row:Report,d:Dealer)=><Review key={JSON.stringify([row.id,row.status,row.reviewNote])} row={row} customer={d} {...tools}/>
  return <>
    <div className={panel}>
      <button type="button" className="flex items-center gap-1 text-sm font-semibold text-red-700 min-h-10" onClick={back}>
        <ArrowLeft size={16} aria-hidden/> Quay lại tổng quan
      </button>
      <h2 ref={heading} tabIndex={-1} className="font-bold text-lg leading-tight outline-none">{scope.region}</h2>
      <div className="grid sm:grid-cols-2 gap-2">
        <label className="min-w-0 text-xs font-semibold text-stone-600">TDV phụ trách
          <select className="mt-1 w-full font-normal min-h-11 bg-white rounded-xl px-2 border border-stone-200 text-sm text-stone-900"
            value={rep} onChange={e=>{setRep(e.target.value);setStatus('Tất cả');setQuery('');setLimit(18)}}>
            <option value="">Tất cả TDV</option>
            {[...reps].map(([code,name])=>code&&<option value={code} key={code}>{name} · {code}</option>)}
          </select>
        </label>
        <label className="min-w-0 text-xs font-semibold text-stone-600">Tìm khách hàng
          <input className="mt-1 block w-full min-h-11 rounded-xl px-3 border border-stone-200 font-normal text-sm text-stone-900"
            type="search" value={query} placeholder="Tên, mã KH hoặc quận huyện" onChange={e=>{setQuery(e.target.value);setLimit(18)}}/>
        </label>
      </div>
      <div role="group" aria-label="Trạng thái khách hàng" className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        {buckets.map((name,i)=>{
          const n=i===0?customers.length:customers.filter(x=>x.label===name).length
          return <button type="button" key={name} aria-pressed={name===status}
            className={'flex items-center justify-between gap-1 min-h-11 px-2.5 rounded-xl text-xs font-semibold sm:flex-col sm:py-2 '+(i===0?'col-span-2 sm:col-span-1 ':'')+
              (status===name?colors[i]+' text-white':'bg-stone-50 text-stone-700 hover:bg-stone-100')}
            onClick={()=>{setStatus(name);setLimit(18)}}>
            <span>{name}</span><strong className="text-base tabular-nums">{n}</strong>
          </button>
        })}
      </div>
      <p className="text-xs leading-relaxed text-stone-500">Phân loại theo phiếu mới nhất của mỗi khách trong chương trình và thời gian đang chọn.</p>
    </div>
    {!visible.length&&<p role="status" className={panel+' text-sm'}>Không có khách hàng phù hợp với bộ lọc.</p>}
    <div className="grid sm:grid-cols-2 gap-3 items-start">
      {visible.slice(0,limit).map(({d,current,older})=><div className="min-w-0 space-y-2" key={d.code}>
        {current?card(current,d):<article className={panel+' text-sm'}>
          <div className="flex items-start justify-between gap-2"><strong>{d.name}</strong><span className="shrink-0"><Badge/></span></div>
          <p>{d.code} · {d.repName} · {d.repCode}</p>
          <p className="text-stone-600 text-xs">{[d.province,d.district].filter(Boolean).join(' · ')}</p>
        </article>}
        {!!older.length&&<details className="rounded-xl border border-stone-200 bg-stone-50">
          <summary className="cursor-pointer py-3 px-4 text-sm font-semibold">Phiếu khác trong kỳ ({older.length})</summary>
          <div className="space-y-2">{older.map(row=>card(row,d))}</div>
        </details>}
      </div>)}
    </div>
    {limit<visible.length&&<button type="button" className={action} onClick={()=>setLimit(n=>n+18)}>Xem thêm khách hàng</button>}
  </>
}
