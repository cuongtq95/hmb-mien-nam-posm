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

function doPost(e) {
  try {
    const b = JSON.parse(e.postData.contents);
    const db = SpreadsheetApp.openById(SHEET_ID);
    const sheet = db.getSheetByName('NghiemThu');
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
  const headers = sheet.getRange(1,1,1,keys.length).getDisplayValues()[0];
  const columns = {};
  keys.forEach((key,i) => {
    const index = headers.findIndex(h => h.trim() === key || h.trim() === labels[i]);
    if (index < 0) throw Error('Thiếu cột ' + labels[i]);
    columns[key] = index;
  });
  return columns;
}

function submitReport(sheet,b,d) {
  if (!d || typeof b.id !== 'string' || typeof b.tdvPhone !== 'string' || !/^HMB-\d{8}-\d{6}-[A-Z0-9]{4}$/.test(b.id) || !/^0[35789]\d{8}$/.test(b.tdvPhone) ||
      !b.tdvName.trim() || !Array.isArray(b.photos) || b.photos.length < 1 || b.photos.length > 3) {
    return reply({ok:false,error:'Kiểm tra đại lý, TDV và ảnh chụp.'});
  }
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
    const receipt = Utilities.getUuid();
    const photos = blobs.map((blob,i) => {
      const file = dealerFolder.createFile(blob);
      files.push(file);
      const p = b.photos[i];
      return {receipt,id:file.getId(),link:file.getUrl(),note:String(p.note||'').slice(0,2000),gps:String(p.gps||'').slice(0,80),capturedAt:String(p.capturedAt||'').slice(0,40)};
    });
    const safe = value => "'" + String(value||'').slice(0,5000);
    const values = {
      MaPhieu:b.id, Dot:safe(b.period), MaDaiLy:safe(d.code), TenDaiLy:safe(d.name),
      TinhThanh:safe(d.province), QuanHuyen:safe(d.district), DiaChi:safe(d.address),
      HoTenTDV:safe(b.tdvName), SoDienThoai:safe(b.tdvPhone), GhiChu:safe(b.note),
      ThuMucAnh:'=HYPERLINK("https://drive.google.com/drive/folders/'+dealerFolder.getId()+'";"Xem ảnh")',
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
