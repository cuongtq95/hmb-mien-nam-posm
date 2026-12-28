const SHEET_ID = 'YOUR_SPREADSHEET_ID';
const PHOTO_FOLDER = 'YOUR_PRIVATE_FOLDER_ID';

function setupPOSM() {
  const db = SpreadsheetApp.openById(SHEET_ID);
  if (DriveApp.getFolderById(PHOTO_FOLDER).getSharingAccess() !== DriveApp.Access.PRIVATE) throw Error('Kiểm tra quyền riêng tư thư mục');
  db.getSheetByName('DaiLy').getRange('A2:A').setNumberFormat('@');
  const sheet = db.getSheetByName('NghiemThu');
  let c = reportColumns(sheet);
  const statuses = ['Chờ duyệt','Đã duyệt','Đã thanh toán','Đã đối chiếu bảng hiệu','Yêu cầu chụp lại','Cần bổ sung'];
  sheet.getRange(2,c.TrangThai+1,sheet.getMaxRows()-1,1).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(statuses,true).setAllowInvalid(false).build());
  if ([1,2,3].every(i => c['Anh'+i] == null)) {
    sheet.insertColumnsAfter(c.TrangThai+1,3);
    sheet.getRange(1,c.TrangThai+2,1,3).setValues([['Ảnh 1','Ảnh 2','Ảnh 3']]);
    c = reportColumns(sheet);
  }
  sheet.getRange(2,c.SoDienThoai+1,sheet.getMaxRows()-1,1).setNumberFormat('@');
  const count = sheet.getLastRow()-1;
  if (!count) return;
  const refs = sheet.getRange(2,c.LinkAnhJSON+1,count,1).getValues().map(([raw]) => {
    try { return JSON.parse(raw || '[]'); } catch (_) { return []; }
  });
  for (let i=0; i<3; i++) {
    const col = c['Anh'+(i+1)];
    if (col != null) sheet.getRange(2,col+1,count,1).setFormulas(refs.map(list => [imageLink(list[i],i)]));
  }
}

function imageLink(photo,i) {
  if (!photo || !/^[A-Za-z0-9_-]+$/.test(photo.id)) return '';
  return '=HYPERLINK("https://drive.google.com/file/d/'+photo.id+'/view";"Ảnh '+(i+1)+'")';
}

function reply(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  return reply({ok:false,error:'Chỉ hỗ trợ POST.'});
}

function validFix(g, time) {
  return g && Number.isFinite(g.latitude) && Math.abs(g.latitude)<=90 &&
    Number.isFinite(g.longitude) && Math.abs(g.longitude)<=180 &&
    Number.isFinite(g.accuracy) && g.accuracy>=0 && g.accuracy<=150 &&
    (g.accuracy<=50 || (Number.isFinite(g.waitedMs) && g.waitedMs>=5000)) &&
    Number.isFinite(g.timestamp) && time>=g.timestamp && time-g.timestamp<=10000;
}

function photoAddress(b) {
  const g = b.location;
  if (!validFix(g, Date.parse(b.capturedAt))) return reply({ok:false,error:'Vị trí không hợp lệ.'});
  const cache = CacheService.getScriptCache();
  const key = 'geo:' + g.latitude.toFixed(4) + ',' + g.longitude.toFixed(4);
  let address = cache.get(key);
  if (!address) {
    const bucket = 'maps:' + Math.floor(Date.now()/60000);
    const count = Number(cache.get(bucket) || 0);
    if (count>=30) return reply({ok:false,error:'Google Maps đang bận. Thử lại sau một phút.'});
    cache.put(bucket,String(count+1),120);
    const result = Maps.newGeocoder().setLanguage('vi').setRegion('vn').reverseGeocode(g.latitude,g.longitude);
    address = result.results && result.results[0] && result.results[0].formatted_address;
    if (!address) return reply({ok:false,error:'Google Maps chưa xác định được địa chỉ.'});
    cache.put(key,address,21600);
  }
  return reply({ok:true,address});
}

function doPost(e) {
  try {
    const b = JSON.parse(e.postData.contents);
    if (b.action === 'photoAddress') return photoAddress(b);
    const db = SpreadsheetApp.openById(SHEET_ID);
    const sheet = db.getSheetByName('NghiemThu');
    if (b.action === 'previews') return reportPreviews(sheet, b.ids);
    if (b.action === 'submit' && b.retryKey) {
      if (typeof b.retryKey !== 'string' || !/^[a-f0-9-]{36}$/.test(b.retryKey)) throw Error('Draft');
      const previous = previousReport(sheet, b, reportColumns(sheet));
      if (previous) return previous;
    }
    if (b.action === 'publicPhoto') return publicPhoto(sheet, b);
    if (b.action === 'lookupByPhone') {
      const phone = lookupPhone(b.phone);
      if (!phone) return reply({ok:false,error:'Nhập đầy đủ số điện thoại TDV.'});
      return publicHistory(sheet, '', phone);
    }
    if (b.action === 'publicHistory') return publicHistory(sheet, b.dealerCode, '', b.offset);
    if (b.action === 'dealers' || b.action === 'submit') {
      const {programs, dealers} = catalog(db, b.action === 'dealers' && b.refresh === true);
      if (b.action === 'submit' && !programs.includes(b.program)) {
        return reply({ok:false,error:'Chương trình không còn trong danh sách. Vui lòng tải lại danh sách.'});
      }
      if (b.action === 'dealers') return reply({ok:true,programs,dealers:dealers.map(d => ({...d,address:''}))});
      return submitReport(sheet,b,dealers.find(d => d.code === b.dealerCode && d.name === b.dealerName));
    }
    if (b.action !== 'statuses' || !Array.isArray(b.receipts) || b.receipts.length > 100) return reply({ok:false});
    const wanted = new Map(b.receipts.map(r => [r.id,r.receipt]));
    const columns = reportColumns(sheet);
    const statuses = [];
    for (const row of sheet.getDataRange().getValues().slice(1)) {
      const receipt = wanted.get(row[columns.MaPhieu]);
      if (typeof receipt !== 'string' || receipt.length < 24) continue;
      const first = JSON.parse(row[columns.LinkAnhJSON] || '[]')[0];
      if (first && (first.receipt || first.id) === receipt) {
        statuses.push({id:row[columns.MaPhieu],status:row[columns.TrangThai],reviewNote:row[columns.PhanHoiDuyet]});
      }
    }
    return reply({ok:true,statuses});
  } catch (err) {
    return reply({ok:false,error:'Không xử lý được yêu cầu POSM.'});
  }
}

// Cache chunks fit below the 100 KB per-key limit even for Vietnamese text.
function catalog(db, refresh) {
  const cache = CacheService.getScriptCache();
  const key = 'catalog-v1:' + SHEET_ID;
  if (!refresh) {
    const saved = cache.get(key);
    if (saved) {
      const keys = JSON.parse(saved);
      const parts = cache.getAll(keys);
      if (keys.every(k => parts[k])) return JSON.parse(keys.map(k => parts[k]).join(''));
    }
  }
  const programs = [...new Set(db.getSheetByName('ChuongTrinh').getDataRange().getDisplayValues()
    .slice(1).map(row => row[0].trim()).filter(Boolean))];
  const dealers = db.getSheetByName('DaiLy').getDataRange().getDisplayValues().slice(1)
    .map(row => row.map(v => v.trim())).filter(r => r[0] && r[1])
    .map(([code,name,province,district,region,address]) => ({code,name,province,district,region,address}));
  const data = {programs,dealers};
  const chunks = JSON.stringify(data).match(/.{1,23000}/gu);
  if (chunks && chunks.length < 200) {
    const version = Utilities.getUuid();
    const keys = chunks.map((_,i) => version + ':' + i);
    const values = {};
    keys.forEach((k,i) => { values[k] = chunks[i]; });
    cache.putAll(values,420);
    cache.put(key,JSON.stringify(keys),420);
  }
  return data;
}

function monthFolder(program, d, month) {
  const cache = CacheService.getScriptCache();
  const label = d.code+' - '+d.name;
  const key = 'folder:' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,JSON.stringify([PHOTO_FOLDER,program,label,month]),Utilities.Charset.UTF_8));
  const hit = cache.get(key);
  if (hit) {
    try {
      const ids = JSON.parse(hit);
      const folder = DriveApp.getFolderById(ids[0]);
      const parents = folder.getParents();
      if (parents.hasNext() && parents.next().getId() === ids[1] && !folder.isTrashed() && folder.getName() === month && folder.getSharingAccess() === DriveApp.Access.PRIVATE &&
          !folder.getViewers().length && !folder.getEditors().length) return {folder,dealerId:ids[1]};
    } catch (_) { /* A moved or deleted folder requires fresh resolution. */ }
    cache.remove(key);
  }
  const root = DriveApp.getFolderById(PHOTO_FOLDER);
  if (root.getSharingAccess() !== DriveApp.Access.PRIVATE) throw Error('Private');
  const dealer = privateChild(privateChild(root,program),label);
  const folder = privateChild(dealer,month);
  cache.put(key,JSON.stringify([folder.getId(),dealer.getId()]),600);
  return {folder,dealerId:dealer.getId()};
}

function privateChild(parent, name) {
  const matches = parent.getFoldersByName(name);
  const child = matches.hasNext() ? matches.next() : parent.createFolder(name);
  if (child.getSharingAccess() !== DriveApp.Access.PRIVATE || child.getViewers().length || child.getEditors().length) {
    throw Error('Thư mục ảnh phải riêng tư.');
  }
  return child;
}

function reportColumns(sheet) {
  const keys = ['MaPhieu','Dot','MaDaiLy','TenDaiLy','TinhThanh','QuanHuyen','DiaChi','HoTenTDV','SoDienThoai','GhiChu','ThuMucAnh','TrangThai','PhanHoiDuyet','ThoiGianGui','SoAnh','LinkAnhJSON','ChuongTrinh'];
  const labels = ['Mã phiếu','Đợt','Mã đại lý','Tên đại lý','Tỉnh thành','Quận huyện','Địa chỉ','Họ tên TDV','Số điện thoại','Ghi chú','Thư mục ảnh','Trạng thái','Phản hồi duyệt','Thời gian gửi','Số ảnh','LinkAnhJSON','Chương trình'];
  const headers = sheet.getRange(1,1,1,sheet.getLastColumn()).getDisplayValues()[0];
  const columns = {};
  keys.forEach((key,i) => {
    const index = headers.findIndex(h => h.trim() === key || h.trim() === labels[i]);
    if (index < 0) throw Error('Thiếu cột ' + labels[i]);
    columns[key] = index;
  });
  const monthIndex = headers.findIndex(h => ['Tháng chụp','ThangChup'].includes(h.trim()));
  if (monthIndex >= 0) columns.ThangChup = monthIndex;
  for (let i=1; i<=3; i++) {
    const index = headers.findIndex(h => h.trim() === 'Ảnh '+i);
    if (index >= 0) columns['Anh'+i] = index;
  }
  return columns;
}

// Include the private per-draft key. A public report ID alone cannot retrieve a receipt.
function draftFingerprint(b) {
  if (!b.retryKey) return '';
  const payload = JSON.stringify([b.retryKey,b.id,b.program,b.dealerCode,b.tdvPhone,b.tdvName,b.note,b.photos]);
  return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,payload,Utilities.Charset.UTF_8));
}

function previousReport(sheet,b,c) {
  if (typeof b.id !== 'string' || !/^HMB-[0-9]{8}-[0-9]{6}-[A-Z0-9]{4}$/.test(b.id)) throw Error('ID');
  const hit = sheet.getRange(1,c.MaPhieu+1,sheet.getLastRow(),1)
    .createTextFinder(b.id).matchEntireCell(true).findNext();
  if (!hit) return null;
  const photos = JSON.parse(sheet.getRange(hit.getRow(),c.LinkAnhJSON+1).getValue() || '[]');
  if (b.retryKey && photos[0] && photos[0].fingerprint === draftFingerprint(b)) {
    return reply({ok:true,id:b.id,receipt:photos[0].receipt,photoCount:photos.length,replayed:true});
  }
  return reply({ok:false,error:'Mã phiếu đã tồn tại với nội dung khác. Hãy kiểm tra lịch sử.'});
}

function gpsReview(photos) {
  const flags = photos.map((p,i) => p.location.accuracy > 50
    ? 'Ảnh '+(i+1)+' ±'+Math.ceil(p.location.accuracy)+' m' : '').filter(Boolean);
  return flags.length ? '⚠ GPS: '+flags.join(', ')+' — Đối chiếu bảng hiệu. ' : '';
}

function submitReport(sheet,b,d) {
  if (!d || typeof b.id !== 'string' || typeof b.tdvPhone !== 'string' || !/^HMB-\d{8}-\d{6}-[A-Z0-9]{4}$/.test(b.id) || !/^0[35789]\d{8}$/.test(b.tdvPhone) ||
      !b.tdvName.trim() || !Array.isArray(b.photos) || b.photos.length < 1 || b.photos.length > 3) {
    return reply({ok:false,error:'Kiểm tra đại lý, TDV và ảnh chụp.'});
  }
  const dates = b.photos.map(p => new Date(p.capturedAt));
  if (dates.some((date,i) => !validFix(b.photos[i].location,date.getTime()))) {
    return reply({ok:false,error:'Ảnh cần GPS mới, sai số tối đa 150 m và đợi 5 giây nếu trên 50 m.'});
  }
  const months = dates.map(date => Utilities.formatDate(date,'Asia/Ho_Chi_Minh','yyyy-MM'));
  const period = [...new Set(months)].map(m => 'Tháng '+m.slice(5)+'/'+m.slice(0,4)).join(' · ');
  const blobs = b.photos.map((p,i) => {
    if (!p.dataUrl.startsWith('data:image/jpeg;base64,/9j/') || p.dataUrl.length > 6000000) throw Error('JPEG');
    const bytes = Utilities.base64Decode(p.dataUrl.split(',')[1]);
    if (bytes.length < 100 || bytes[bytes.length-2] !== -1 || bytes[bytes.length-1] !== -39) throw Error('JPEG');
    return Utilities.newBlob(bytes,'image/jpeg',b.id+'_'+(i+1)+'.jpg');
  });
  const files = [];
  try {
    const columns = reportColumns(sheet);
    const fingerprint = draftFingerprint(b);
    const cache = CacheService.getScriptCache();
    const bucket = 'submit:' + Math.floor(Date.now()/60000);
    const count = Number(cache.get(bucket) || 0);
    if (count >= 30) return reply({ok:false,error:'Hệ thống đang bận. Vui lòng thử lại sau một phút.'});
    cache.put(bucket,String(count+1),120);
    const folders = new Map([...new Set(months)].map(m => [m,monthFolder(b.program,d,m)]));
    const first = folders.get(months[0]);
    const targetId = folders.size === 1 ? first.folder.getId() : first.dealerId;
    const receipt = Utilities.getUuid();
    const photos = blobs.map((blob,i) => {
      const file = folders.get(months[i]).folder.createFile(blob);
      files.push(file);
      const p = b.photos[i];
      return {receipt,fingerprint:i===0 ? fingerprint : undefined,waitedMs:p.location.waitedMs,thumb:previewJpeg(p.thumb),id:file.getId(),link:file.getUrl(),note:String(p.note||'').slice(0,2000),gps:[p.location.latitude.toFixed(5),p.location.longitude.toFixed(5)].join(', '),accuracy:p.location.accuracy,fixTime:p.location.timestamp,month:months[i],capturedAt:String(p.capturedAt||'').slice(0,40)};
    });
    const safe = value => "'" + String(value||'').slice(0,5000);
    const values = {
      ThangChup:safe([...new Set(months)].sort().map(m => m.slice(5)+'/'+m.slice(0,4)).join(' · ')),
      MaPhieu:b.id, Dot:safe(period), MaDaiLy:safe(d.code), TenDaiLy:safe(d.name),
      TinhThanh:safe(d.province), QuanHuyen:safe(d.district), DiaChi:safe(d.address),
      HoTenTDV:safe(b.tdvName), SoDienThoai:safe(b.tdvPhone), GhiChu:safe(gpsReview(b.photos)+String(b.note||'')),
      ThuMucAnh:'=HYPERLINK("https://drive.google.com/drive/folders/'+targetId+'";"Xem ảnh")',
      TrangThai:'Chờ duyệt', PhanHoiDuyet:'', ThoiGianGui:new Date().toISOString(),
      Anh1:imageLink(photos[0],0), Anh2:imageLink(photos[1],1), Anh3:imageLink(photos[2],2),
      SoAnh:photos.length, LinkAnhJSON:JSON.stringify(photos), ChuongTrinh:safe(b.program)
    };
    const row = [];
    Object.keys(columns).forEach(key => { row[columns[key]] = values[key]; });
    // Only the final uniqueness check and durable row write serialize submissions.
    const idRange = sheet.getRange(1,columns.MaPhieu+1,sheet.getMaxRows(),1);
    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    const start = Date.now();
    let hit;
    try {
      hit = idRange.createTextFinder(b.id).matchEntireCell(true).findNext();
      if (!hit) {
        sheet.appendRow(row);
        files.length = 0; // An uncertain flush must never delete a committed attachment.
        SpreadsheetApp.flush();
      }
    } finally {
      lock.releaseLock();
    }
    const lockMs = Date.now()-start;
    // A concurrent execution can still see an empty JSON cell in its Sheets read cache.
    // Match only this exact private draft, and keep all cache I/O outside ScriptLock.
    if (fingerprint) {
      const key = 'committed:' + fingerprint;
      try {
        if (hit) {
          for (let i=0; i<4; i++) {
            const saved = cache.get(key);
            if (saved) return reply({ok:true,id:b.id,receipt:saved,photoCount:photos.length,replayed:true});
            Utilities.sleep(150);
          }
        } else {
          cache.put(key,receipt,120);
        }
      } catch (_) { /* Sheets remains authoritative on a cache miss. */ }
    }
    if (hit) return previousReport(sheet,b,columns) || reply({ok:false,error:'Hãy gửi lại cùng mã phiếu.'});
    return reply({ok:true,id:b.id,receipt,photoCount:photos.length,lockMs});
  } finally {
    // Delete only files created by this losing attempt, after releasing the lock.
    for (const file of files) {
      try { file.setTrashed(true); } catch (_) { console.warn('Không dọn được ảnh gửi trùng.'); }
    }
  }
}

function lookupPhone(value) {
  if (typeof value !== 'string') return '';
  const digits = value.replace(/[\s().-]/g,'').replace(/^\+?84(?=[35789]\d{8}$)/,'0');
  return /^0[35789]\d{8}$/.test(digits) ? digits : '';
}

function previewJpeg(data) {
  return typeof data === 'string' && data.length <= 8000 && /^\/9j\/[A-Za-z0-9+/]+=*$/.test(data) ? data : '';
}

function readPreviews(raw) {
  try {
    return JSON.parse(raw).slice(0,3).map(p => previewJpeg(p.thumb));
  } catch (_) { return []; }
}

function reportPreviews(sheet, ids) {
  if (!Array.isArray(ids) || ids.length > 12) return reply({ok:false});
  const c = reportColumns(sheet);
  const wanted = new Set(ids);
  const items = sheet.getDataRange().getValues().slice(1)
    .filter(r => wanted.has(r[c.MaPhieu]))
    .map(r => ({id:r[c.MaPhieu], thumbs:readPreviews(r[c.LinkAnhJSON])}));
  return reply({ok:true,items});
}

function publicHistory(sheet, dealerCode, phone, offset) {
  const c = reportColumns(sheet);
  const code = String(dealerCode || '').trim().toUpperCase();
  const all = !phone && !code;
  const start = all && Number.isSafeInteger(offset) && offset > 0 ? offset : 0;
  // Avoid loading the whole column of JPEG previews to sort a history page.
  const width = 1 + Math.max(c.MaPhieu,c.MaDaiLy,c.TenDaiLy,c.ChuongTrinh,c.ThoiGianGui,c.TrangThai,
    c.SoAnh,c.SoDienThoai,c.Dot,c.ThangChup || 0);
  const rows = sheet.getRange(1,1,sheet.getLastRow(),width).getDisplayValues().slice(1)
    .map((r,i) => ({r,n:i+2}))
    .filter(({r}) => r[c.MaPhieu] && (!phone || lookupPhone(r[c.SoDienThoai]) === phone) &&
      (!code || r[c.MaDaiLy].trim().toUpperCase() === code))
    .sort((a,b) => b.r[c.ThoiGianGui].localeCompare(a.r[c.ThoiGianGui]) || b.n-a.n);
  const page = rows.slice(start,all ? start+100 : rows.length);
  const firstRows = page.slice(0,16).map(x => x.n);
  const lo = Math.min(...firstRows);
  const hi = Math.max(...firstRows);
  const inline = firstRows.length && hi-lo < 80
    ? sheet.getRange(lo,c.LinkAnhJSON+1,hi-lo+1,1).getValues() : [];
  let budget = 120000;
  const items = page.map(({r,n}) => {
    const thumbs = budget > 0 && inline[n-lo] ? readPreviews(inline[n-lo][0]) : undefined;
    if (thumbs) budget -= thumbs.join('').length;
    return {
      thumbs,submittedAt:r[c.ThoiGianGui],period:r[c.Dot],
      id:r[c.MaPhieu],dealerCode:r[c.MaDaiLy],dealerName:r[c.TenDaiLy],
      program:r[c.ChuongTrinh],status:r[c.TrangThai],photoCount:Number(r[c.SoAnh]) || 0,
      months:(r[c.ThangChup] || '').split(' · ').filter(m => /^(0[1-9]|1[0-2])\/\d{4}$/.test(m))
    };
  });
  return reply({ok:true,items,total:rows.length,nextOffset:start+items.length < rows.length ? start+items.length : null});
}

// Only resolve an attachment recorded for this report, never a caller-supplied Drive ID.
function publicPhoto(sheet, b) {
  const missing = () => reply({ok:false,error:'Không tìm thấy ảnh nghiệm thu.'});
  if (typeof b.id !== 'string' || !/^HMB-[A-Za-z0-9-]{1,64}$/.test(b.id) ||
      !Number.isInteger(b.index) || b.index < 0 || b.index > 2) return missing();
  const c = reportColumns(sheet);
  const cell = sheet.getRange(1,c.MaPhieu+1,sheet.getLastRow(),1)
    .createTextFinder(b.id).matchEntireCell(true).matchCase(true).findNext();
  if (!cell) return missing();
  const refs = JSON.parse(sheet.getRange(cell.getRow(),c.LinkAnhJSON+1).getValue() || '[]');
  const ref = refs[b.index];
  if (!ref || !ref.id) return missing();
  const file = DriveApp.getFileById(ref.id);
  if (file.isTrashed() || file.getMimeType() !== 'image/jpeg' || file.getSize() > 4500000 ||
      file.getName() !== b.id + '_' + (b.index+1) + '.jpg') return missing();
  let node = file;
  for (let depth = 0; depth < 4; depth++) {
    const parents = node.getParents();
    if (!parents.hasNext()) break;
    node = parents.next();
    if (node.isTrashed()) return missing();
    if (node.getId() === PHOTO_FOLDER) {
      return reply({ok:true,jpeg:Utilities.base64Encode(file.getBlob().getBytes())});
    }
  }
  return missing();
}
