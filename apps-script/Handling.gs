// Mutable follow-up records, separate from checksum-protected inventory reports.
// No initializer, credentials, or new permissions are needed.
var HANDLING_STATUSES_=['pending','in_progress','resolved'];
function handlingValueValid_(item){return item&&typeof item.sku==='string'&&HANDLING_STATUSES_.includes(item.status)&&typeof item.note==='string'&&item.note.length<=2000&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(item.note)&&Number.isSafeInteger(item.revision)&&item.revision>0&&typeof item.updatedAt==='string'&&Number.isFinite(Date.parse(item.updatedAt));}
function handlingRead_(id,report){
 var folder=DriveApp.getFolderById(props_().getProperty('REPORT_FOLDER_ID')),files=folder.getFilesByName('handling_'+id+'.json');
 if(!files.hasNext())return {folder:folder,file:null,data:{schemaVersion:1,reportId:id,items:[]}};
 var file=files.next();if(files.hasNext())throw Error('HANDLING_STORAGE_ERROR');
 var data;try{data=JSON.parse(file.getBlob().getDataAsString('UTF-8'));}catch{throw Error('HANDLING_STORAGE_ERROR');}
 var skus=new Set(report.payload.rows.filter(function(r){return r.status!=='一致';}).map(function(r){return r.sku;})),seen=new Set();
 if(!data||data.schemaVersion!==1||data.reportId!==id||!Array.isArray(data.items)||data.items.length>skus.size)throw Error('HANDLING_STORAGE_ERROR');
 data.items.forEach(function(item){if(!handlingValueValid_(item)||!skus.has(item.sku)||seen.has(item.sku))throw Error('HANDLING_STORAGE_ERROR');seen.add(item.sku);});
 return {folder:folder,file:file,data:data};
}
function handlingGet_(req){admin_(req);var report=detail_({id:req.id,token:req.token});return handlingRead_(req.id,report).data;}
function handlingSave_(req){
 admin_(req);
 if(typeof req.sku!=='string'||!HANDLING_STATUSES_.includes(req.status)||typeof req.note!=='string'||req.note.length>2000||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(req.note)||!Number.isSafeInteger(req.revision)||req.revision<0)throw Error('INVALID_HANDLING');
 var report=detail_({id:req.id,token:req.token});
 if(!report.payload.rows.some(function(r){return r.sku===req.sku&&r.status!=='一致';}))throw Error('INVALID_HANDLING');
 return locked_(function(){
  // Authorize again after waiting for the shared write lock.
  admin_(req);
  var saved=handlingRead_(req.id,report),items=saved.data.items,index=items.findIndex(function(item){return item.sku===req.sku;}),old=index<0?null:items[index],revision=old?old.revision:0;
  if(req.revision!==revision){
   // An identical retry after a lost response is safe; a different edit conflicts.
   if(old&&old.revision===req.revision+1&&old.note===req.note&&old.status===req.status)return {reportId:req.id,item:old};
   throw Error('HANDLING_CONFLICT');
  }
  if(old&&old.note===req.note&&old.status===req.status)return {reportId:req.id,item:old};
  var item={sku:req.sku,status:req.status,note:req.note,revision:revision+1,updatedAt:new Date().toISOString()};
  if(index<0)items.push(item);else items[index]=item;
  var content=JSON.stringify(saved.data);
  if(saved.file)saved.file.setContent(content);else saved.folder.createFile('handling_'+req.id+'.json',content,MimeType.PLAIN_TEXT);
  return {reportId:req.id,item:item};
 });
}
