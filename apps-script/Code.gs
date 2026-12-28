const SHEET_ID = 'YOUR_SPREADSHEET_ID';
const PHOTO_FOLDER = 'YOUR_PRIVATE_FOLDER_ID';

function setupPOSM() {
  const db = SpreadsheetApp.openById(SHEET_ID);
  if (DriveApp.getFolderById(PHOTO_FOLDER).getSharingAccess() !== DriveApp.Access.PRIVATE) throw Error('Kiểm tra quyền riêng tư thư mục');
  db.getSheetByName('DaiLy').getRange('A2:A').setNumberFormat('@');
  const sheet = db.getSheetByName('NghiemThu');
  sheet.getRange(2, reportColumns(sheet).SoDienThoai+1, sheet.getMaxRows()-1, 1).setNumberFormat('@');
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
    Number.isFinite(g.accuracy) && g.accuracy>=0 && g.accuracy<=50 &&
    Number.isFinite(g.timestamp) && time>=g.timestamp && time-g.timestamp<=10000;
}

function photoAddress(b) {
  const g = b.location;
  if (!validFix(g, Date.parse(b.capturedAt))) return reply({ok:false,error:'Vị trí không hợp lệ.'});
  const cache = CacheService.getScriptCache();
  const key = 'geo:' + g.latitude.toFixed(5) + ',' + g.longitude.toFixed(5);
  let address = cache.get(key);
  if (!address) {
    const bucket = 'maps:' + Math.floor(Date.now()/60000);
    const count = Number(cache.get(bucket) || 0);
    if (count>=30) return reply({ok:false,error:'Google Maps đang bận. Thử lại sau một phút.'});
    cache.put(bucket,String(count+1),120);
    const result = Maps.newGeocoder().setLanguage('vi').setRegion('vn').reverseGeocode(g.latitude,g.longitude);
    address = result.results && result.results[0] && result.results[0].formatted_address;
    if (!address) return reply({ok:false,error:'Google Maps chưa xác định được địa chỉ.'});
    cache.put(key,address,120);
  }
  return reply({ok:true,address});
}

function doPost(e) {
  try {
    const b = JSON.parse(e.postData.contents);
    const db = SpreadsheetApp.openById(SHEET_ID);
    if (b.action === 'photoAddress') return photoAddress(b);
    const sheet = db.getSheetByName('NghiemThu');
    if (b.action === 'previews') return reportPreviews(sheet, b.ids);
    if (b.action === 'publicPhoto') return publicPhoto(sheet, b);
    if (b.action === 'lookupByPhone') {
      const phone = lookupPhone(b.phone);
      if (!phone) return reply({ok:false,error:'Nhập đầy đủ số điện thoại TDV.'});
      return publicHistory(sheet, '', phone);
    }
    if (b.action === 'publicHistory') return publicHistory(sheet, b.dealerCode);
    if (b.action === 'dealers' || b.action === 'submit') {
      const programs = [...new Set(db.getSheetByName('ChuongTrinh').getDataRange().getDisplayValues()
        .slice(1).map(row => row[0].trim()).filter(Boolean))];
      if (b.action === 'submit' && !programs.includes(b.program)) {
        return reply({ok:false,error:'Chương trình không còn trong danh sách. Vui lòng tải lại danh sách và chọn lại trước khi chụp.'});
      }
      const dealers = db.getSheetByName('DaiLy').getDataRange().getDisplayValues().slice(1)
        .map(row => row.map(v => v.trim())).filter(r => r[0] && r[1])
        .map(([code,name,province,district,region,address]) => ({code,name,province,district,region,address}));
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

// Call under the submission lock to avoid creating duplicate folders.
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
  return columns;
}

function submitReport(sheet,b,d) {
  if (!d || typeof b.id !== 'string' || typeof b.tdvPhone !== 'string' || !/^HMB-\d{8}-\d{6}-[A-Z0-9]{4}$/.test(b.id) || !/^0[35789]\d{8}$/.test(b.tdvPhone) ||
      !b.tdvName.trim() || !Array.isArray(b.photos) || b.photos.length < 1 || b.photos.length > 3) {
    return reply({ok:false,error:'Kiểm tra đại lý, TDV và ảnh chụp.'});
  }
  const dates = b.photos.map(p => new Date(p.capturedAt));
  if (dates.some((date,i) => !validFix(b.photos[i].location,date.getTime()))) {
    return reply({ok:false,error:'Ảnh cần vị trí mới với sai số tối đa 50 m. Vui lòng tải lại trang và chụp lại.'});
  }
  const months = dates.map(date => Utilities.formatDate(date,'Asia/Ho_Chi_Minh','yyyy-MM'));
  const period = [...new Set(months)].map(m => 'Tháng '+m.slice(5)+'/'+m.slice(0,4)).join(' · ');
  const blobs = b.photos.map((p,i) => {
    if (!p.dataUrl.startsWith('data:image/jpeg;base64,/9j/') || p.dataUrl.length > 6000000) throw Error('JPEG');
    const bytes = Utilities.base64Decode(p.dataUrl.split(',')[1]);
    if (bytes.length < 100 || bytes[bytes.length-2] !== -1 || bytes[bytes.length-1] !== -39) throw Error('JPEG');
    return Utilities.newBlob(bytes,'image/jpeg',b.id+'_'+(i+1)+'.jpg');
  });
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  const files = [];
  try {
    const columns = reportColumns(sheet);
    if (sheet.getRange(1, columns.MaPhieu+1, sheet.getLastRow(), 1).createTextFinder(b.id).matchEntireCell(true).findNext()) return reply({ok:false,error:'Mã phiếu đã tồn tại.'});
    const cache = CacheService.getScriptCache();
    const bucket = 'submit:' + Math.floor(Date.now()/60000);
    const count = Number(cache.get(bucket) || 0);
    if (count >= 30) return reply({ok:false,error:'Hệ thống đang bận. Vui lòng thử lại sau một phút.'});
    cache.put(bucket,String(count+1),120);
    const folder = DriveApp.getFolderById(PHOTO_FOLDER);
    if (folder.getSharingAccess() !== DriveApp.Access.PRIVATE) throw Error('Private');
    const programFolder = privateChild(folder, b.program);
    const dealerFolder = privateChild(programFolder, d.code + ' - ' + d.name);
    const folders = new Map([...new Set(months)].map(m => [m,privateChild(dealerFolder,m)]));
    const target = folders.size === 1 ? folders.get(months[0]) : dealerFolder;
    const receipt = Utilities.getUuid();
    const photos = blobs.map((blob,i) => {
      const file = folders.get(months[i]).createFile(blob);
      files.push(file);
      const p = b.photos[i];
      return {receipt,thumb:previewJpeg(p.thumb),id:file.getId(),link:file.getUrl(),note:String(p.note||'').slice(0,2000),gps:[p.location.latitude.toFixed(5),p.location.longitude.toFixed(5)].join(', '),accuracy:p.location.accuracy,fixTime:p.location.timestamp,month:months[i],capturedAt:String(p.capturedAt||'').slice(0,40)};
    });
    const safe = value => "'" + String(value||'').slice(0,5000);
    const values = {
      ThangChup:safe([...new Set(months)].sort().map(m => m.slice(5)+'/'+m.slice(0,4)).join(' · ')),
      MaPhieu:b.id, Dot:safe(period), MaDaiLy:safe(d.code), TenDaiLy:safe(d.name),
      TinhThanh:safe(d.province), QuanHuyen:safe(d.district), DiaChi:safe(d.address),
      HoTenTDV:safe(b.tdvName), SoDienThoai:safe(b.tdvPhone), GhiChu:safe(b.note),
      ThuMucAnh:'=HYPERLINK("https://drive.google.com/drive/folders/'+target.getId()+'";"Xem ảnh")',
      TrangThai:'Chờ duyệt', PhanHoiDuyet:'', ThoiGianGui:new Date().toISOString(),
      SoAnh:photos.length, LinkAnhJSON:JSON.stringify(photos), ChuongTrinh:safe(b.program)
    };
    const row = [];
    Object.keys(columns).forEach(key => { row[columns[key]] = values[key]; });
    sheet.appendRow(row);
    return reply({ok:true,id:b.id,receipt,photoCount:photos.length});
  } catch (err) {
    files.forEach(file => file.setTrashed(true));
    throw err;
  } finally {
    lock.releaseLock();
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

function publicHistory(sheet, dealerCode, phone) {
  const c = reportColumns(sheet);
  const code = String(dealerCode || '').trim().toUpperCase();
  const rows = sheet.getDataRange().getDisplayValues().slice(1);
  let budget = 120000;
  // Explicit public fields only. Never include receipt, links, contact details or notes.
  const items = rows.filter(r => r[c.MaPhieu] &&
      (!phone || lookupPhone(r[c.SoDienThoai]) === phone) && (!code || r[c.MaDaiLy].trim().toUpperCase() === code))
    .sort((a,b) => b[c.ThoiGianGui].localeCompare(a[c.ThoiGianGui]))
    .map(r => {
      const thumbs = budget > 0 ? readPreviews(r[c.LinkAnhJSON]) : undefined;
      if (thumbs) budget -= thumbs.join('').length;
      return {
      thumbs,
      ...(phone ? {submittedAt:r[c.ThoiGianGui], period:r[c.Dot]} : {}),
      id: r[c.MaPhieu], dealerCode: r[c.MaDaiLy], dealerName: r[c.TenDaiLy],
      program: r[c.ChuongTrinh], status: r[c.TrangThai], photoCount: Number(r[c.SoAnh]) || 0,
      months: (r[c.ThangChup] || '').split(' · ').filter(m => /^(0[1-9]|1[0-2])\/\d{4}$/.test(m))
      };
    });
  return reply({ok:true,items});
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
