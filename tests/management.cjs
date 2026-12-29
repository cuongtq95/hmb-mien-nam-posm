const assert=require('node:assert/strict'),vm=require('node:vm')
const ctx={}
vm.runInNewContext(require('fs').readFileSync('apps-script/Code.gs','utf8'),ctx)
ctx.reply=d=>d
const header=['Chương trình','Tháng chụp','Mã đại lý','Tên đại lý','Số ảnh','Thư mục ảnh','Trạng thái','Ảnh 1','Ảnh 2','Ảnh 3','Phản hồi duyệt','Ghi chú','Họ tên TDV','Số điện thoại','Thời gian gửi','Đợt','Mã phiếu','Tỉnh thành','Quận huyện','Địa chỉ','LinkAnhJSON','Khu vực','Mã TDV','Loại POSM','Nhãn hàng','Người duyệt','Lúc duyệt']
const data=[header,...Array.from({length:235},(_,i)=>['Test','12/2026','DL','Test',1,'','Chờ duyệt','','','','','','','0900000000',new Date(1740000000000+i*60000).toISOString(),'x','ID'+i,'','','','[]'])]
const sheet={getLastColumn:()=>header.length,getLastRow:()=>data.length,getRange:(r,c,h,w)=>{const rows=()=>data.slice(r-1,r-1+h).map(a=>a.slice(c-1,c-1+w));return {getDisplayValues:rows,getValues:rows}}}
for(const last of [0,1]){
  const result=ctx.publicHistory({getLastRow:()=>last})
  assert.equal(result.items.length,0)
  assert.equal(result.nextOffset,null)
  assert.equal(result.total,0)
}
const all=[0,100,200].map(start=>ctx.publicHistory(sheet,'','',start))
assert.deepEqual(all.map(r=>r.items.length),[100,100,35])
assert.equal(all[0].items[0].id,'ID234')
assert.equal(all[2].nextOffset,null)
assert.equal(new Set(all.flatMap(r=>r.items.map(i=>i.id))).size,235)
assert.equal(ctx.publicHistory(sheet,'DL').items.length,235)
for(const [accuracy,waitedMs,expected] of [[50,0,true],[50.1,4999,false],[100,5000,true],[150,5000,true],[151,9999,false]])assert.equal(ctx.validFix({latitude:10,longitude:106,accuracy,waitedMs,timestamp:5000},6000),expected)
assert(ctx.gpsReview([{location:{accuracy:123.1}}]).includes('±124 m'))
console.log('PASS 235, 100/100/35, dealer all, GPS boundaries')

const cache=new Map()
cache.put=cache.set
cache.remove=cache.delete
ctx.CacheService={getScriptCache:()=>cache}
ctx.LockService={getScriptLock:()=>({waitLock(){},releaseLock(){}})}
ctx.SpreadsheetApp={flush(){}}
ctx.Utilities={getUuid:require('crypto').randomUUID}
ctx.sessionHash=x=>x
const roles=['Hồ Chí Minh 1','Miền Tây','Trade Marketing']
ctx.adminKeys=()=>roles.map(r=>[r,r.repeat(5)])
const rows=data.slice(0,3)
rows.slice(1).forEach((r,i)=>{r[16]='HMB-'+i;r[21]=roles[i];r[22]='TDV'+i})
const db={...sheet,getDataRange:()=>({getDisplayValues:()=>rows}),getRange:(r,c,h,w)=>({
  ...sheet.getRange(r,c,h,w),setValue:v=>rows[r-1][c-1]=v,
  createTextFinder:id=>({matchEntireCell(){return this},matchCase(){return this},findAll:()=>[{getRow:()=>rows.findIndex(a=>a[16]===id)+1}]})
})}
const api=(action,params={})=>ctx.management(db,{action,...params})
const login=i=>api('login',{code:roles[i].repeat(5)}).token
for(let i=0;i<40;i++)assert.equal(api('login',{code:'invalid'.repeat(5)}).ok,false)
assert.equal(api('adminRows',{token:'x'.repeat(72)}).expired,true)
const token=login(0),trade=login(2)
assert(!api('adminRows',{role:roles[2]}).ok)
assert.equal(api('adminRows',{token,role:roles[2]}).items.length,1)
assert.equal(api('adminRows',{token:trade}).items.length,2)
rows[1][20]=JSON.stringify([{preview:'one'}])
rows[2][20]=JSON.stringify([{preview:'two'}])
cache.getAll=keys=>Object.fromEntries(keys.map(k=>[k,cache.get(k)]))
cache.set('preview:one','/9j/AAAA')
ctx.PropertiesService={getScriptProperties:()=>({getProperties:()=>({thumbSlot0:JSON.stringify(['two','/9j/BBBB']),ADMIN_FILE:'private'})})}
const scoped=api('adminRows',{token})
assert.equal(scoped.items[0].thumbs[0],'/9j/AAAA')
assert(!JSON.stringify(scoped).includes('BBBB'))
assert(!api('adminRows',{token,known:['HMB-0']}).items[0].thumbs)
assert.equal(api('adminRows',{token:trade}).items.find(r=>r.id==='HMB-1').thumbs[0],'/9j/BBBB')
assert(!JSON.stringify(ctx.tracking(db,'')).includes('/9j/'))
console.log('PASS inline previews, scope, cold cache and polling')
const payload={id:'HMB-1',decision:'approve',expected:'Chờ duyệt',previous:'',token}
assert(!api('review',payload).ok)
assert.equal(rows[2][6],'Chờ duyệt')
assert(!api('review',{...payload,token:trade,decision:'reject'}).ok)
assert(api('review',{...payload,token:trade,decision:'reject',reason:'Ảnh mờ'}).ok)
assert.equal(rows[2][6],'Yêu cầu chụp lại')
assert.equal(rows[2][10],"'Ảnh mờ")
assert(!api('review',{...payload,token:trade}).ok)
assert(api('review',{...payload,id:'HMB-0'}).ok)
assert.equal(rows[1][6],'Đã duyệt')
const change={...payload,id:'HMB-0',expected:'Đã duyệt'}
assert(!api('review',{...change,decision:'verify'}).ok)
assert(!api('review',{...change,decision:'supplement'}).ok)
rows[1][11]='⚠ GPS ±70 m'
assert(api('review',{...change,decision:'verify'}).ok)
assert.equal(rows[1][6],'Đã đối chiếu bảng hiệu')
assert(api('review',{...change,expected:rows[1][6],decision:'supplement',reason:'Thiếu ảnh bảng hiệu'}).ok)
assert.equal(rows[1][6],'Cần bổ sung')
ctx.adminKeys=()=>[[roles[0],'updated'.repeat(6)]]
assert.equal(api('review',{...payload,token:trade}).expired,true)
api('logout',{token});assert(!api('adminRows',{token}).ok)
console.log('PASS regional review, scope, conflict, validation, logout')

const dealer={code:'D1',name:'Test',region:roles[0],repName:'Demo',repCode:'TDV01'}
ctx.SpreadsheetApp.openById=()=>({getSheetByName:()=>db})
ctx.catalog=()=>({programs:['P'],dealers:[dealer]})
const minimum=ctx.submitReport(null,{photos:[{}]},dealer,{minPhotos:2})
assert.equal(minimum.ok,false)
assert.match(minimum.error,/tối thiểu 2 ảnh/)
ctx.submitReport=()=>({ok:true})
const send=extra=>ctx.doPost({postData:{contents:JSON.stringify({action:'submit',program:'P',dealerCode:'D1',dealerName:'Test',tdvName:'Demo',repCode:'TDV01',region:roles[0],...extra})}})
assert(send({}).ok)
assert(send({kind:'Standee',brand:'BioAmicus'}).ok)
assert(!send({program:''}).ok)
assert(!send({repCode:'other'}).ok)
console.log('PASS program only, legacy drafts, program and assignment checks')
