const SHEET_ID = 'YOUR_SPREADSHEET_ID';
const PHOTO_FOLDER = 'YOUR_PRIVATE_FOLDER_ID';

function setupPOSM() {
  const db = SpreadsheetApp.openById(SHEET_ID);
  const cell = db.getSheetByName('CauHinh').getRange('B2');
  if (DriveApp.getFolderById(PHOTO_FOLDER).getSharingAccess() !== DriveApp.Access.PRIVATE) throw Error('Kiểm tra quyền riêng tư thư mục');
  if (cell.isBlank()) cell.setValue(Utilities.getUuid().replace(/-/g,'').slice(0,20));
  db.getSheetByName('DaiLy').getRange('A2:A').setNumberFormat('@');
  db.getSheetByName('NghiemThu').getRange('I2:I').setNumberFormat('@');
}

function reply(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  return reply({ok:false,error:'Cần mã truy cập.'});
}

function doPost(e) {
  try {
    const b = JSON.parse(e.postData.contents);
    const db = SpreadsheetApp.openById(SHEET_ID);
    const key = db.getSheetByName('CauHinh').getRange('B2').getDisplayValue().trim();
    if (key.length < 16 || b.accessCode !== key) {
      return reply({ok:false,error:'Mã truy cập không hợp lệ.',auth:false});
    }
    const sheet = db.getSheetByName('NghiemThu');
    if (b.action === 'dealers' || b.action === 'submit') {
      const dealers = db.getSheetByName('DaiLy').getDataRange().getDisplayValues().slice(1)
        .map(row => row.map(v => v.trim())).filter(r => r[0] && r[1])
        .map(([code,name,province,district,region,address]) => ({code,name,province,district,region,address}));
      if (b.action === 'dealers') return reply({ok:true,dealers});
      return submitReport(sheet,b,dealers.find(d => d.code === b.dealerCode && d.name === b.dealerName));
    }
    const rows = sheet.getDataRange().getValues().slice(1).filter(r => r[0]);
    if (b.action === 'photo') {
      const row = rows.find(r => r[0] === b.id);
      const meta = row && JSON.parse(row[14]).find(p => p.id === b.photoId);
      if (!meta) return reply({ok:false});
      const file = DriveApp.getFileById(meta.id);
      const parents = file.getParents();
      if (file.getMimeType() !== 'image/jpeg' || !parents.hasNext() || parents.next().getId() !== PHOTO_FOLDER) return reply({ok:false});
      return reply({ok:true,dataUrl:'data:image/jpeg;base64,' + Utilities.base64Encode(file.getBlob().getBytes())});
    }
    const matches = rows.filter(r => b.action === 'lookupByDealer'
      ? String(r[2]).toUpperCase() === b.dealerCode
      : b.action === 'lookupByPhone' && String(r[8]) === b.phone);
    const submissions = matches.map(([id,period,dealerCode,dealerName,dealerProvince,dealerDistrict,dealerAddress,tdvName,tdvPhone,note,status,reviewNote,submittedAt,photoCount,photos]) =>
      ({id,period,dealerCode,dealerName,dealerProvince,dealerDistrict,dealerAddress,tdvName,tdvPhone,note,status,reviewNote,submittedAt,photoCount,photos:JSON.parse(photos||'[]')}));
    return reply({ok:true,submissions});
  } catch (err) {
    return reply({ok:false,error:'Không xử lý được yêu cầu POSM.'});
  }
}

function submitReport(sheet,b,d) {
  if (!d || !/^HMB-\d{8}-\d{6}-[A-Z0-9]{4}$/.test(b.id) || !/^0[35789]\d{8}$/.test(b.tdvPhone) ||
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
    if (sheet.getRange('A:A').createTextFinder(b.id).matchEntireCell(true).findNext()) return reply({ok:false,error:'Mã phiếu đã tồn tại.'});
    const folder = DriveApp.getFolderById(PHOTO_FOLDER);
    if (folder.getSharingAccess() !== DriveApp.Access.PRIVATE) throw Error('Private');
    const photos = blobs.map((blob,i) => {
      const file = folder.createFile(blob);
      files.push(file);
      const p = b.photos[i];
      return {id:file.getId(),link:file.getUrl(),note:String(p.note||'').slice(0,2000),gps:p.gps,capturedAt:p.capturedAt};
    });
    const safe = value => "'" + String(value||'').slice(0,5000);
    sheet.appendRow([b.id,...[b.period,d.code,d.name,d.province,d.district,d.address,b.tdvName,b.tdvPhone,b.note].map(safe),
      'Chờ duyệt','',new Date().toISOString(),photos.length,JSON.stringify(photos)]);
    return reply({ok:true,id:b.id,photoIds:photos.map(p => p.id)});
  } catch (err) {
    files.forEach(file => file.setTrashed(true));
    throw err;
  } finally {
    lock.releaseLock();
  }
}
