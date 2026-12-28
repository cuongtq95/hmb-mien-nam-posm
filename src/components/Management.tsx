import { useState } from 'react'
import { Dealer } from '../types/posm'
import { formatDateTimeVN } from '../utils/format'
import { request } from '../services/posmApi'
import { PhotoStrip } from './PhotoStrip'
import { action,Badge,counts,latest,Open,outcome,panel,rate,regions,Report,Select,Session,Stats,useReports } from './Field'

type Props={dealers:Dealer[];programs:string[];open:Open;dashboard:boolean;session?:Session;setSession:(s?:Session)=>void}
export function Management(props:Props) {
  const {session,setSession}=props
  const [busy,wait]=useState(false)
  const [error,show]=useState('')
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
    <button disabled={busy} className="bg-red-700 rounded-xl min-h-11 text-white font-bold w-full">{busy?'Đang kiểm tra…':'Đăng nhập'}</button>
  </form>
}

function Review({row,session,open,reload,expired}:{row:Report;session:Session;open:Open;reload:()=>void;expired:()=>void}){
  const [reason,setReason]=useState('')
  const [reject,toggle]=useState(false)
  const [busy,wait]=useState(false)
  const [error,show]=useState('')
  const [saved,done]=useState('')
  async function send(decision:string){
    wait(true);show('')
    try {
      const result=await request({action:'review',id:row.id,decision,reason,expected:row.status,previous:row.reviewNote,token:session.token},AbortSignal.timeout(30000))
      done(outcome(result.status));reload()
    }catch(e){
      if(e instanceof Error&&e.message.includes('hết hạn'))expired()
      else show(e instanceof Error?e.message:'Chưa cập nhật.')
    }finally{wait(false)}
  }
  return <article className={panel+' text-sm break-words'}>
    <div className="flex justify-between gap-2 items-start"><strong>{row.dealerName}</strong><span className="shrink-0"><Badge status={saved||row.status}/></span></div>
    <p className="text-xs text-stone-600">{row.dealerCode} · {row.region} · {row.repCode}<br/>{formatDateTimeVN(row.submittedAt)} · {row.id}</p>
    <p>{[row.program,row.kind,row.brand].filter(Boolean).join(' · ')}</p>
    <PhotoStrip item={row} onOpen={open}/>
    {row.warning&&<p className="text-amber-900 bg-amber-50 p-2 rounded-lg">{row.warning}</p>}
    {row.reviewNote&&<p>{row.reviewNote}</p>}
    {error&&<p className="text-red-800" role="alert">{error}</p>}
    {saved?<p>Đã lưu · {saved}</p>:<>
      <div className="flex gap-2">
        <button disabled={busy||row.status==="Đã duyệt"} className="flex-1 disabled:opacity-40 bg-emerald-700 text-white rounded-xl min-h-11 font-bold" onClick={()=>send('approve')}>Duyệt đạt</button>
        <button disabled={busy} className={action+' flex-1'} onClick={()=>toggle(!reject)}>{reject?'Hủy':'Từ chối'}</button>
      </div>
      {reject&&<div className="space-y-2">
        <div className="flex gap-1 flex-wrap">{['Ảnh mờ','Thiếu sản phẩm','Sai vị trí trưng bày'].map(r=><button className="bg-stone-100 rounded-lg p-2 text-xs" key={r} onClick={()=>setReason(r)}>{r}</button>)}</div>
        <textarea maxLength={500} className="w-full border rounded-lg p-2" placeholder="Lý do công khai cho TDV" value={reason} onChange={e=>setReason(e.target.value)}/>
        <button className={action} disabled={!reason.trim()||busy} onClick={()=>send('reject')}>Yêu cầu chụp lại</button>
      </div>}
    </>}
  </article>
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

function Board({session,setSession,dealers,programs,open,dashboard,expired}:Props&{session:Session;expired:()=>void}){
  const {rows,error,reload}=useReports(session,expired)
  const [area,setArea]=useState('')
  const [program,pick]=useState('')
  const [mode,period]=useState('')
  const [date,setDate]=useState(()=>new Date(Date.now()+7*3600000).toISOString().slice(0,10))
  const [status,choose]=useState('Chờ duyệt')
  const [limit,more]=useState(24)
  const all=session.role==='Trade Marketing'
  const allowed=all?regions:[session.role]
  const scope=dealers.filter(d=>allowed.includes(d.region))
  const team=scope.filter(d=>!area||area===d.region)
  const filtered=(rows||[]).filter(r=>(!program||r.program===program)&&inPeriod(r.submittedAt,mode,date))
  const visible=filtered.filter(r=>!area||area===r.region)
  const map=latest(visible)
  const queue=visible.filter(r=>!status||outcome(r.status)===status)
  const groups=new Map<string,Dealer[]>()
  for(const d of team){
    const key=d.region+'/'+d.repCode
    if(!groups.has(key))groups.set(key,[])
    groups.get(key)!.push(d)
  }
  const ranking=[...groups.values()].map(list=>({d:list[0],...counts(list,map)})).sort((a,b)=>b.coverage-a.coverage||b.approved-a.approved)
  return <section className="space-y-4">
    <div className={panel}>
      <div className="flex items-center gap-2 flex-wrap">
        <strong className="mr-auto">{session.role}</strong>
        <button className={action} onClick={reload}>Tải lại</button>
        <button className="text-sm text-stone-600" onClick={()=>{setSession();void request({action:'logout',token:session.token}).catch(()=>{})}}>Đăng xuất</button>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {all&&<Select title="Khu vực" values={regions} value={area} onChange={setArea}/>}
        <Select title="Chương trình" values={[...new Set([...programs,...(rows||[]).map(r=>r.program||'').filter(Boolean)])]} value={program} onChange={pick}/>
        <Select title="Theo ngày gửi" values={['Ngày','Tuần','Tháng']} value={mode} onChange={period}/>
        {mode&&<label className="text-xs font-semibold text-stone-600 min-w-0">Ngày trong kỳ<input type="date" className="mt-1 w-full min-h-11 border rounded-xl px-1 text-sm" value={date} onChange={e=>setDate(e.target.value)}/></label>}
        {!dashboard&&<Select title="Trạng thái" values={['Chờ duyệt','Đạt','Cần chụp lại']} value={status} onChange={choose}/>}
      </div>
      {error&&<p role="alert">{error}</p>}
    </div>
    {!rows?<p>Đang đồng bộ…</p>:dashboard?<Dashboard {...{team,map,allowed,scope,filtered,ranking}}/>:<>
      <h2 className="font-bold">Duyệt ảnh · {queue.length} phiếu</h2>
      <div className="grid sm:grid-cols-2 gap-3 items-start">
        {queue.slice(0,limit).map(row=><Review key={JSON.stringify([row.id,row.status,row.reviewNote])} {...{row,session,open,reload,expired}}/>)}
      </div>
      {limit<queue.length&&<button className={action} onClick={()=>more(limit+24)}>Xem thêm</button>}
    </>}
  </section>
}

function Dashboard({team,map,allowed,scope,filtered,ranking}:{
  team:Dealer[];map:Map<string,Report>;allowed:string[];scope:Dealer[];filtered:Report[]
  ranking:(ReturnType<typeof counts>&{d:Dealer})[]
}){
  return <>
    <Stats data={counts(team,map)}/>
    <div className={panel}>
      <h2 className="font-bold">So sánh khu vực</h2>
      <p className="text-xs text-stone-600">Phiếu mới nhất mỗi khách trong kỳ · Tuần từ thứ Hai · Giờ Việt Nam</p>
      {allowed.map(region=>{
        const data=counts(scope.filter(d=>d.region===region),latest(filtered.filter(r=>r.region===region)))
        return <div key={region} className="space-y-1">
          <p className="text-sm font-semibold">{region} · {data.done}/{data.total} KH</p>
          {[data.coverage,data.approved].map((pct,i)=><div key={i} className="flex items-center gap-2 text-xs">
            <span className="w-24">{i?'Đạt / đã chụp':'Đã chụp / tổng'}</span>
            <div className="flex-1 h-2 bg-stone-100 rounded-full"><div className={'h-full rounded-full '+(i?'bg-emerald-600':'bg-red-600')} style={{width:pct+'%'}}/></div>
            <span className="w-10 text-right">{pct}%</span>
          </div>)}
        </div>
      })}
    </div>
    <div className={panel}>
      <h2 className="font-bold">Tiến độ TDV</h2>
      <div className="overflow-x-auto">
        <table className="w-full text-right text-sm whitespace-nowrap">
          <thead><tr>{['TDV','Chụp / KH','Độ phủ','Đạt','Tồn','Trả lại / đã chụp'].map(x=><th key={x} className="p-2 first:text-left text-xs text-stone-600">{x}</th>)}</tr></thead>
          <tbody>{ranking.map(r=><tr className="border-t border-stone-100" key={r.d.region+'/'+r.d.repCode}>
            <td className="p-2 text-left font-semibold">{r.d.repName||'Chưa phân công'}<small className="block text-stone-500">{r.d.region} · {r.d.repCode}</small></td>
            <td>{r.done}/{r.total}</td><td>{r.coverage}%</td><td>{r.pass}</td><td>{r.total-r.done}</td><td>{rate(r.fail,r.done)}%</td>
          </tr>)}</tbody>
        </table>
      </div>
    </div>
  </>
}
