(()=>{
 window.__retrotitlesFileManager=({$,msg,sizeLabel,openFile,openFolder,extractArchive,isLaunchingKey,onLaunchStart,onLaunchEnd,onLaunchFocus})=>{
  const DB_NAME='retrotitles-file-index',DB_VERSION=2,STORE='files',META='metadata';
  const LEGACY_DATABASES=['retrotitles-files','retrotitles-library'];
  const SUMMARY_KEY='library-summary-v1';
  const manager=$('file-manager'),list=$('file-list'),empty=$('file-empty'),status=$('file-manager-status'),libraryLoading=$('library-loading');
  const supported=Boolean(window.indexedDB);
  let dbPromise,ready,writeQueue=Promise.resolve();
  let cachedRecords=null,cachedState=null,initialSyncComplete=false;
  let refreshInFlight=null,queuedForceDb=false;
  const selectedFileIds=new Set(),libraryFilters={system:'',source:'',collection:''};
  const folderCheckboxIds=new WeakMap();
  const FORBIDDEN_KEYS=new Set(['__proto__','constructor','prototype']);
  const isSafeKey=key=>typeof key==='string'&&key.length>0&&!FORBIDDEN_KEYS.has(key);
  let libraryView='grid',detailsRecord=null,detailsPreviewUrl=null;
  const libraryCoverUrls=[];
  const normalizePath=path=>{
   const parts=[];
   String(path||'').replace(/\\/g,'/').replace(/^\/+/,'').split('/').forEach(part=>{
    if(!part||part==='.')return;
    if(part==='..'){parts.pop();return}
    parts.push(part);
   });
   return parts.join('/');
  };
  const newId=()=>crypto.randomUUID?.()||Array.from(crypto.getRandomValues(new Uint8Array(16)),byte=>byte.toString(16).padStart(2,'0')).join('');
  const extOf=name=>String(name||'').split('.').pop().toLowerCase();
  const isArchive=name=>['zip','rar','7z'].includes(extOf(name));
  const HANDHELD_SYSTEMS=new Set(['gb','gba','nds','vb','lynx','ngp','ws','psp','segaGG']);
  const ARCADE_SYSTEMS=new Set(['arcade','mame','browser','dos','v86','amiga','c64','c128','pet','plus4','vic20','81','fuse','cap32','crocods','psx','psp','segaSaturn','segaCD','3do']);
  const ENGINE_LABELS={vn:'VN',renpy:"Ren'Py",unity:'Unity',rpgm:'RPGM',unreal:'Unreal Engine',godot:'Godot Web',v86:'x86 PC (v86)',browser:'Browser game'};
  const fallbackCoverFor=record=>{
   const sys=record?.system||'';
   if(HANDHELD_SYSTEMS.has(sys))return 'src/assets/images/cover_handheld_pocket_1795946688256.jpg';
   if(ARCADE_SYSTEMS.has(sys))return 'src/assets/images/cover_arcade_cabinet_1795946686892.jpg';
   return 'src/assets/images/cover_cartridge_classic_1795946687035.jpg';
  };
  const systems={
   a52:'atari5200',a26:'atari2600',a78:'atari7800',vb:'vb',vboy:'vb',nes:'nes',fds:'nes',unif:'nes',unf:'nes',
   smc:'snes',sfc:'snes',swc:'snes',fig:'snes',bs:'snes',st:'snes',gb:'gb',gbc:'gb',dmg:'gb',gba:'gba',
   n64:'n64',z64:'n64',v64:'n64',u1:'n64',ndd:'n64',nds:'nds',md:'segaMD',mdx:'segaMD',gen:'segaMD',smd:'segaMD',
   sms:'segaMS',gg:'segaGG',sg:'segaMS',sgd:'segaMS','32x':'sega32x',col:'coleco',cv:'coleco',lnx:'lynx',ngp:'ngp',
   ngc:'ngp',pce:'pce',ws:'ws',wsc:'ws',pc2:'ws',j64:'jaguar',jag:'jaguar',adf:'amiga',adz:'amiga',dms:'amiga',
   fdi:'amiga',ipf:'amiga',hdf:'amiga',hdz:'amiga',lha:'amiga',uae:'amiga',d64:'c64',d71:'c64',d80:'c64',d81:'c64',
   d82:'c64',g64:'c64',g41:'c64',x64:'c64',nib:'c64',d2m:'c64',d4m:'c64',t64:'c64',tcrt:'c64',prg:'c64',p00:'c64',
   crt:'c64',cmd:'c64',vfl:'c64',vsf:'c64',sna:'cap32',cdt:'cap32',cpr:'cap32',voc:'cap32',kcr:'crocods',p:'81',
   z80:'fuse',rzx:'fuse',scl:'fuse',trd:'fuse',wad:'prboom',iwad:'prboom',pwad:'prboom',cso:'psp',prx:'psp',elf:'psp',conf:'dos',
   ima:'v86',vfd:'v86'
  };
  const librarySystemNames=new Map(Array.from($('core-select').options,option=>[option.value,option.textContent]));
  const systemFor=name=>systems[extOf(name)]||null;
  const isTitleFile=record=>Boolean(record.system||systemFor(record.name)||isArchive(record.name)||['bin','cue','chd','iso','img','ima','vfd','tap','dsk','html','htm','js','py','swf','exe','com','bat'].includes(extOf(record.name)));
  const formatPlaytime=ms=>{
   const sec=Math.floor((Number(ms)||0)/1000);
   if(sec<5)return '';
   if(sec<60)return '< 1m played';
   const mins=Math.floor(sec/60);
   if(mins<60)return mins+'m played';
   const hrs=Math.floor(mins/60),rem=mins%60;
   return hrs+'h'+(rem?' '+rem+'m':'')+' played';
  };
  const libraryKey=record=>{
   const key=normalizePath(record?.path).toLocaleLowerCase();
   return isSafeKey(key)?key:'';
  };
  function openDb(){
   if(!dbPromise)dbPromise=new Promise((resolve,reject)=>{
    const request=window.indexedDB.open(DB_NAME,DB_VERSION);
    request.onupgradeneeded=()=>{
     const db=request.result;
     const store=db.objectStoreNames.contains(STORE)?request.transaction.objectStore(STORE):db.createObjectStore(STORE,{keyPath:'id'});
     [['normalizedPath','normalizedPath'],['addedAt','addedAt'],['parentArchiveId','parentArchiveId'],['hash','hash']].forEach(([name,keyPath])=>{
      if(!store.indexNames.contains(name))store.createIndex(name,keyPath,{unique:false});
     });
     if(!db.objectStoreNames.contains(META))db.createObjectStore(META,{keyPath:'key'});
    };
    request.onsuccess=()=>{
     const db=request.result;
     db.onversionchange=()=>{db.close();dbPromise=null};
     db.onclose=()=>{dbPromise=null};
     resolve(db);
    };
    request.onerror=()=>{dbPromise=null;reject(request.error||new Error('Could not open browser file storage.'))};
    request.onblocked=()=>{dbPromise=null;reject(new Error('Browser file storage is blocked by another tab. Close other retrotitles tabs and retry.'))};
   });
   return dbPromise;
  }
  const transactionDone=transaction=>new Promise((resolve,reject)=>{
   transaction.oncomplete=resolve;
   transaction.onerror=()=>reject(transaction.error||new Error('Browser file storage operation failed.'));
   transaction.onabort=()=>reject(transaction.error||new Error('Browser file storage operation was interrupted.'));
  });
  const toSummaryRecord=record=>({
   id:record.id,path:record.path,name:record.name,size:Number(record.size)||0,
   type:record.type||'application/octet-stream',lastModified:Number(record.lastModified)||0,
   source:record.source||'local',parentArchiveId:record.parentArchiveId||null,
   system:record.system||null,addedAt:Number(record.addedAt)||0,
   normalizedPath:record.normalizedPath||normalizePath(record.path||record.name).toLowerCase(),
   hash:record.hash||null,superseded:Boolean(record.superseded),
   hasBlob:Boolean(record.hasBlob||(record.blob instanceof Blob)),
   hasHandle:Boolean(record.hasHandle||record.handleRef)
  });
  async function getAllRecords(){
   const db=await openDb();
   return new Promise((resolve,reject)=>{
    const transaction=db.transaction(STORE,'readonly'),request=transaction.objectStore(STORE).getAll();
    let records=[];
    request.onsuccess=()=>{records=request.result};
    request.onerror=()=>reject(request.error||new Error('Could not list stored files.'));
    transaction.oncomplete=()=>resolve(records);
    transaction.onerror=()=>reject(transaction.error||new Error('Could not read stored files.'));
    transaction.onabort=()=>reject(transaction.error||new Error('Reading stored files was interrupted.'));
   });
  }
  async function getSummaryRecords(){
   const db=await openDb();
   return new Promise((resolve,reject)=>{
    const transaction=db.transaction(STORE,'readonly'),store=transaction.objectStore(STORE);
    const summaries=[];
    const req=store.openCursor();
    req.onsuccess=()=>{
     const cursor=req.result;
     if(cursor){summaries.push(toSummaryRecord(cursor.value));cursor.continue()}
    };
    req.onerror=()=>reject(req.error||new Error('Could not index stored files.'));
    transaction.oncomplete=()=>resolve(summaries);
    transaction.onerror=()=>reject(transaction.error||new Error('Could not read stored file summaries.'));
    transaction.onabort=()=>reject(transaction.error||new Error('Reading stored file summaries was interrupted.'));
   });
  }
  async function getRecordById(id){
   const db=await openDb();
   return new Promise((resolve,reject)=>{
    const req=db.transaction(STORE,'readonly').objectStore(STORE).get(id);
    req.onsuccess=()=>resolve(req.result||null);
    req.onerror=()=>reject(req.error||new Error('Could not read file record.'));
   });
  }
  async function getFolderRecords(prefix){
   const db=await openDb();
   return new Promise((resolve,reject)=>{
    const range=IDBKeyRange.bound(prefix,prefix+'\uffff',false,true);
    const req=db.transaction(STORE,'readonly').objectStore(STORE).index('normalizedPath').getAll(range);
    req.onsuccess=()=>resolve(req.result||[]);
    req.onerror=()=>reject(req.error||new Error('Could not read folder records.'));
   });
  }
  async function getPathRecords(path){
   const db=await openDb();
   return new Promise((resolve,reject)=>{
    const request=db.transaction(STORE,'readonly').objectStore(STORE).index('normalizedPath').getAll(path);
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error||new Error('Could not check for duplicate file paths.'));
   });
  }
  async function getMetadata(key){
   const db=await openDb();
   return new Promise((resolve,reject)=>{
    const request=db.transaction(META,'readonly').objectStore(META).get(key);
    request.onsuccess=()=>resolve(request.result?.value);
    request.onerror=()=>reject(request.error||new Error('Could not read file index metadata.'));
   });
  }
  async function putMetadata(key,value){
   const db=await openDb(),transaction=db.transaction(META,'readwrite');
   transaction.objectStore(META).put({key,value});
   await transactionDone(transaction);
  }
  async function hashBlob(blob,onProgress){
   if(!window.crypto?.subtle||!blob?.slice)return null;
   const chunkSize=2*1024*1024,digests=[];
   for(let offset=0;offset<blob.size;offset+=chunkSize){
    const bytes=await blob.slice(offset,offset+chunkSize).arrayBuffer();
    digests.push(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)));
    onProgress?.(Math.min(offset+bytes.byteLength,blob.size),blob.size);
   }
   const combined=new Uint8Array(digests.length*32);
   digests.forEach((digest,index)=>combined.set(digest,index*32));
   const finalInput=new Uint8Array(combined.length+8),view=new DataView(finalInput.buffer);
   view.setUint32(0,Math.floor(blob.size/0x100000000));view.setUint32(4,blob.size>>>0);
   finalInput.set(combined,8);
   return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',finalInput)),byte=>byte.toString(16).padStart(2,'0')).join('');
  }
  function asInput(item){
   if(item&&item.file)return{file:item.file,path:item.path||item.file.name,handleRef:item.handleRef||null};
   return{file:item,path:item?.webkitRelativePath||item?.name||'',handleRef:null};
  }
  async function writeRecord(record){
   const db=await openDb(),records=await getPathRecords(record.normalizedPath),previous=records.filter(item=>!item.superseded).sort((a,b)=>b.addedAt-a.addedAt)[0];
   if(previous&&previous.addedAt>record.addedAt)return{id:previous.id,duplicate:true,record:previous};
   if(previous&&previous.handleRef&&record.handleRef&&previous.size===record.size&&previous.lastModified===record.lastModified&&typeof previous.handleRef.isSameEntry==='function'){
    try{if(await previous.handleRef.isSameEntry(record.handleRef))return{id:previous.id,duplicate:true,record:previous}}
    catch(error){window.__retrotitlesLog?.('warn','Could not compare a stored file handle: '+error.message,'file-index')}
   }
   if(previous&&record.hash&&previous.size===record.size&&previous.hash&&previous.hash===record.hash)return{id:previous.id,duplicate:true,record:previous};
   if(previous?.blob&&!record.blob&&!record.hash)return{id:previous.id,duplicate:true,record:previous};
   if(previous&&!window.confirm('Replace "'+previous.path+'" with the dropped or selected file?')){
    return{id:previous.id,duplicate:true,replacementDeclined:true,record:previous};
   }
   const now=Date.now();
   if(previous){
    previous.superseded=true;
    const replacedChildren=isArchive(record.name)&&previous.hash!==record.hash
     ?(await getSummaryRecords()).filter(item=>item.parentArchiveId===previous.id&&!item.superseded):[];
    const transaction=db.transaction(STORE,'readwrite'),store=transaction.objectStore(STORE);
    store.put(previous);
    replacedChildren.forEach(item=>{item.superseded=true;store.put(item)});
    store.put(record);await transactionDone(transaction);
    if(previous.hash!==record.hash)msg('Updated '+record.name+'.');
   }else{
    const transaction=db.transaction(STORE,'readwrite');
    transaction.objectStore(STORE).put(record);await transactionDone(transaction);
   }
   return{id:record.id,duplicate:false,record:{...record,addedAt:record.addedAt||now}};
  }
  async function writeBatchRecords(entries){
   if(!entries.length)return [];
   const db=await openDb(),chunks=80,saved=[];
   for(let offset=0;offset<entries.length;offset+=chunks){
    const slice=entries.slice(offset,offset+chunks);
    const fullPreviousList=await Promise.all(slice.map(async item=>{
     if(!item.previous)return null;
     return getRecordById(item.previous.id);
    }));
    const transaction=db.transaction(STORE,'readwrite'),store=transaction.objectStore(STORE);
    for(let i=0;i<slice.length;i++){
     const {record}=slice[i],prev=fullPreviousList[i];
     if(prev){
      prev.superseded=true;
      store.put(prev);
     }
     store.put(record);
     saved.push(record);
    }
    await transactionDone(transaction);
    if(offset+chunks<entries.length)await new Promise(resolve=>setTimeout(resolve,0));
   }
   return saved;
  }
  function queueRecord(record){
   const pending=writeQueue.then(()=>writeRecord(record));
   writeQueue=pending.catch(()=>{});
   return pending;
  }
  function queueBatchWrite(entries){
   const pending=writeQueue.then(()=>writeBatchRecords(entries));
   writeQueue=pending.catch(()=>{});
   return pending;
  }
  async function ingestFiles(files,{source='picker',parentArchiveId=null,depth=0,emit=true,onProgress=null,onReplaceDeclined=null}={}){
   if(!supported){msg('This browser cannot store files locally. The selected title can still be opened, but it will not appear in the persistent file manager.',false,'warn');return[]}
   if(ready)await ready;
   const inputs=Array.from(files||[]).map(asInput).filter(item=>item.file);
   if(!inputs.length)return [];
   const totalBytes=inputs.reduce((total,input)=>total+(Number(input.file.size)||0),0),progressTotal=totalBytes||inputs.length;
   let completedBytes=0;
   const results=[];
   const bulkMode=inputs.length>25;
   const existingMap=new Map();
   const summaries=await getSummaryRecords();
   for(const item of summaries){
    if(item.superseded)continue;
    const prev=existingMap.get(item.normalizedPath);
    if(!prev||item.addedAt>prev.addedAt)existingMap.set(item.normalizedPath,item);
   }
   let pendingBatch=[];
   const flushBatch=async()=>{
    if(!pendingBatch.length)return;
    const batch=pendingBatch;
    pendingBatch=[];
    const savedBatch=await queueBatchWrite(batch);
    results.push(...savedBatch);
   };
   for(let index=0;index<inputs.length;index++){
    const input=inputs[index];
    const file=input.file,path=normalizePath(input.path||file.name);
    if(!path||path.split('/').some(part=>part==='..'))throw new Error('A selected file has an invalid path.');
    const name=path.split('/').pop(),blob=file instanceof Blob?file:null;
    if(!blob&&!input.handleRef)throw new Error('Could not read '+name+'.');
    const record={
     id:newId(),path,name,size:Number(file.size)||0,type:file.type||'application/octet-stream',lastModified:Number(file.lastModified)||0,
     source,parentArchiveId,system:systemFor(name),addedAt:Date.now(),normalizedPath:path.toLowerCase(),
     hash:null,blob:input.handleRef?null:blob,handleRef:input.handleRef||null,superseded:false
    };
    const previous=existingMap.get(record.normalizedPath)||null;
    const skipHashForBulk=bulkMode&&!isArchive(name);
    if(blob&&!input.handleRef&&!skipHashForBulk){
     onProgress?.({phase:'hash',fileName:path,fileIndex:index+1,fileCount:inputs.length,done:totalBytes?completedBytes:index,total:progressTotal});
     record.hash=await hashBlob(blob,(done,total)=>{
      onProgress?.({phase:'hash',fileName:path,fileIndex:index+1,fileCount:inputs.length,done:totalBytes?completedBytes+done:index+(total?done/total:1),total:progressTotal});
     });
    }
    let isDuplicate=false;
    if(previous){
     if(previous.addedAt>record.addedAt)isDuplicate=true;
     else if(previous.handleRef&&record.handleRef&&previous.size===record.size&&previous.lastModified===record.lastModified&&typeof previous.handleRef.isSameEntry==='function'){
      try{if(await previous.handleRef.isSameEntry(record.handleRef))isDuplicate=true}
      catch(error){window.__retrotitlesLog?.('warn','Could not compare a stored file handle: '+error.message,'file-index')}
     }else if(record.hash&&previous.size===record.size&&previous.hash&&previous.hash===record.hash){
      isDuplicate=true;
     }else if(previous.hasBlob&&!record.blob&&!record.hash){
      isDuplicate=true;
     }else if(skipHashForBulk&&previous.size===record.size&&previous.lastModified===record.lastModified&&record.lastModified>0){
      isDuplicate=true;
     }
    }
    if(isDuplicate){
     results.push(previous);
     completedBytes+=Number(file.size)||0;
     onProgress?.({phase:'save',fileName:path,fileIndex:index+1,fileCount:inputs.length,done:totalBytes?completedBytes:index+1,total:progressTotal,direct:Boolean(input.handleRef)});
     continue;
    }
    if(previous&&!window.confirm('Replace "'+previous.path+'" with the dropped or selected file?')){
     if(onReplaceDeclined)onReplaceDeclined(path);
     else msg('Kept the existing file: '+path+'.',false,'info');
     continue;
    }
    existingMap.set(record.normalizedPath,{...record,hasBlob:Boolean(blob),hasHandle:Boolean(input.handleRef)});
    if(isArchive(name)){
     await flushBatch();
     const saved=await queueRecord(record);
     results.push(saved.record);
     completedBytes+=Number(file.size)||0;
     onProgress?.({phase:'save',fileName:path,fileIndex:index+1,fileCount:inputs.length,done:totalBytes?completedBytes:index+1,total:progressTotal,direct:Boolean(input.handleRef)});
     if(saved.duplicate||depth>=5||source==='backup'||!extractArchive)continue;
     const extracted=await extractArchive(file);
     if(!extracted.length)continue;
     const archiveDirectory=path.includes('/')?path.slice(0,path.lastIndexOf('/')+1):'';
     const childInputs=[];
     for(let entryIndex=0;entryIndex<extracted.length;entryIndex++){
      const entry=extracted[entryIndex];
      onProgress?.({phase:'extract',fileName:path,fileIndex:entryIndex+1,fileCount:extracted.length,done:entryIndex,total:extracted.length});
      const entryPath=normalizePath(entry.name);
      if(!entryPath||entryPath.startsWith('__MACOSX/')||entryPath==='.DS_Store')continue;
      const child=await entry.get();
      childInputs.push({file:child,path:archiveDirectory+entryPath});
      onProgress?.({phase:'extract',fileName:path,fileIndex:entryIndex+1,fileCount:extracted.length,done:entryIndex+1,total:extracted.length});
     }
     if(childInputs.length){
      results.push(...await ingestFiles(childInputs,{source:'archive',parentArchiveId:saved.id,depth:depth+1,emit:false,onProgress}));
     }
     continue;
    }
    pendingBatch.push({record,previous});
    completedBytes+=Number(file.size)||0;
    if(pendingBatch.length>=80||index===inputs.length-1){
     await flushBatch();
    }
    onProgress?.({phase:'save',fileName:path,fileIndex:index+1,fileCount:inputs.length,done:totalBytes?completedBytes:index+1,total:progressTotal,direct:Boolean(input.handleRef)});
   }
   await flushBatch();
   if(inputs.length&&emit){
    window.dispatchEvent(new CustomEvent('library-updated'));
   }
   return results;
  }
  async function ingestHandles(handles){
   const inputs=[];
   for(const handle of handles){
    const file=await handle.getFile();
    inputs.push({file,path:handle.name,handleRef:handle});
   }
   return ingestFiles(inputs,{source:'file-handle'});
  }
  async function legacyRecords(databaseName){
   if(window.indexedDB.databases){
    const databases=await window.indexedDB.databases();
    if(!databases.some(database=>database.name===databaseName))return [];
   }
   return new Promise((resolve,reject)=>{
    const request=window.indexedDB.open(databaseName);
    let created=false;
    request.onupgradeneeded=event=>{
     if(event.oldVersion===0){created=true;request.result.close();request.transaction.abort()}
    };
    request.onsuccess=()=>{
     const db=request.result;
     const storeName=databaseName==='retrotitles-files'?'files':'titles';
     if(!db.objectStoreNames.contains(storeName)){db.close();resolve([]);return}
     const transaction=db.transaction(storeName,'readonly'),cursor=transaction.objectStore(storeName).getAll();
     cursor.onsuccess=()=>{const result=cursor.result;db.close();resolve(result)};
     cursor.onerror=()=>{db.close();reject(cursor.error||new Error('Could not read legacy file records.'))};
    };
    request.onerror=()=>{
     if(!created){reject(request.error||new Error('Could not open legacy file storage.'));return}
     const deletion=window.indexedDB.deleteDatabase(databaseName);
     deletion.onsuccess=()=>resolve([]);
     deletion.onerror=()=>reject(deletion.error||new Error('Could not clean up an empty legacy database.'));
    };
   });
  }
  async function migrateLegacy(){
   if(await getMetadata('migration-v1'))return;
   const files=[],handles=[];
   for(const database of LEGACY_DATABASES){
    const records=await legacyRecords(database);
    if(database==='retrotitles-files')files.push(...records);
    else handles.push(...records);
   }
   const migrated=[];
   for(const old of files){
    const path=normalizePath(old.path||old.name);
    if(!path)continue;
    const blob=old.blob instanceof Blob?old.blob:null;
    const id=newId();
    migrated.push({
     id,path,name:path.split('/').pop(),size:Number(old.size??blob?.size)||0,type:old.type||blob?.type||'application/octet-stream',
     source:old.source||'legacy-file-manager',parentArchiveId:null,system:systemFor(path),addedAt:Number(old.addedAt)||Date.now(),
     normalizedPath:path.toLowerCase(),hash:blob?await hashBlob(blob):null,blob,handleRef:null,superseded:false
    });
   }
   for(const old of handles){
    if(!old.handle||!old.handle.name)continue;
    const path=normalizePath(old.path||old.name||old.handle.name);
    if(!path)continue;
    let file;
    try{if(await old.handle.queryPermission({mode:'read'})==='granted')file=await old.handle.getFile()}catch(error){window.__retrotitlesLog?.('warn','Could not inspect a saved file handle during migration: '+error.message,'file-index')}
    migrated.push({
     id:newId(),path,name:path.split('/').pop(),size:Number(file?.size)||0,type:file?.type||'application/octet-stream',
     source:'file-handle',parentArchiveId:null,system:systemFor(path),addedAt:Number(old.addedAt)||Date.now(),
     normalizedPath:path.toLowerCase(),hash:file?await hashBlob(file):null,blob:null,handleRef:old.handle,superseded:false
    });
   }
   migrated.sort((a,b)=>a.addedAt-b.addedAt);
   let imported=0;
   for(const record of migrated){const result=await queueRecord(record);if(!result.duplicate)imported++}
   const db=await openDb(),transaction=db.transaction(META,'readwrite');
   transaction.objectStore(META).put({key:'migration-v1',value:true});
   await transactionDone(transaction);
   if(files.length||handles.length)window.__retrotitlesLog?.('info','Legacy file migration imported '+imported+' of '+migrated.length+' valid record(s) ('+files.length+' stored file(s), '+handles.length+' saved handle(s)).','file-index');
  }
  function makeButton(text,label,action,iconName=''){
   const button=document.createElement('button');button.type='button';button.className='lp-button';
   const icon=iconName&&window.RetrotitlesIcons?.create(iconName);
   if(icon)button.append(icon);
   button.append(document.createTextNode(text));
   if(label)button.setAttribute('aria-label',label);
   button.onclick=action;return button;
  }
  async function pruneOrphanedLibraryState(deletedFileKeys=[],deletedFolderPrefixes=[]){
   if(!deletedFileKeys.length&&!deletedFolderPrefixes.length)return;
   const remaining=await getSummaryRecords();
   const activeKeys=new Set();
   remaining.filter(record=>!record.superseded).forEach(record=>{
    const key=libraryKey(record);
    if(key)activeKeys.add(key);
    const parts=normalizePath(record.path).split('/').filter(Boolean);
    for(let index=0;index<parts.length-1;index++){
     const folderKey=parts.slice(0,index+1).join('/').toLocaleLowerCase();
     if(isSafeKey(folderKey))activeKeys.add(folderKey);
    }
   });
   const fileSet=new Set(deletedFileKeys.filter(Boolean));
   const isDeletedKey=key=>{
    if(!isSafeKey(key)||activeKeys.has(key))return false;
    if(fileSet.has(key))return true;
    return deletedFolderPrefixes.some(prefix=>{
     const folderKey=prefix.endsWith('/')?prefix.slice(0,-1):prefix;
     return key===folderKey||key.startsWith(prefix);
    });
   };
   const state=await readLibraryState();
   let changed=false;
   const nextFavorites=state.favorites.filter(key=>{
    if(isDeletedKey(key)){changed=true;return false}
    return true;
   });
   const nextRecent={};
   for(const [key,ts] of Object.entries(state.recent)){
    if(isDeletedKey(key)){changed=true;continue}
    nextRecent[key]=ts;
   }
   const nextGames={};
   for(const [key,details] of Object.entries(state.games)){
    if(isDeletedKey(key)){changed=true;continue}
    nextGames[key]=details;
   }
   const nextPlaytime={};
   for(const [key,ms] of Object.entries(state.playtime||{})){
    if(isDeletedKey(key)){changed=true;continue}
    nextPlaytime[key]=ms;
   }
   if(changed){
    await writeLibraryState({favorites:nextFavorites,recent:nextRecent,playtime:nextPlaytime,games:nextGames});
   }
  }
  async function removeFile(id){
   const existing=await getRecordById(id);
   const db=await openDb(),transaction=db.transaction(STORE,'readwrite');
   transaction.objectStore(STORE).delete(id);await transactionDone(transaction);
   selectedFileIds.delete(id);
   if(existing){
    const key=libraryKey(existing);
    if(key)await pruneOrphanedLibraryState([key],[]).catch(()=>{});
   }
   window.dispatchEvent(new CustomEvent('library-updated'));
  }
  async function removeFolder(path){
   const folderPath=normalizePath(path);
   if(!folderPath)return;
   const prefix=folderPath.toLowerCase()+'/';
   const records=(await getFolderRecords(prefix)).filter(record=>record.normalizedPath.startsWith(prefix));
   if(!records.length){
    msg('No stored files found in '+folderPath+'.',false,'warn');
    return;
   }
   const activeCount=records.filter(record=>!record.superseded).length||records.length;
   if(!window.confirm('Delete folder "'+folderPath+'" and its '+activeCount+' file'+(activeCount===1?'':'s')+' from this browser? This cannot be undone.'))return;
   const db=await openDb(),transaction=db.transaction(STORE,'readwrite'),store=transaction.objectStore(STORE);
   records.forEach(record=>{
    store.delete(record.id);
    selectedFileIds.delete(record.id);
   });
   await transactionDone(transaction);
   await pruneOrphanedLibraryState(records.map(record=>libraryKey(record)).filter(Boolean),[prefix]).catch(()=>{});
   window.dispatchEvent(new CustomEvent('library-updated'));
   msg('Deleted folder '+folderPath+' ('+activeCount+' file'+(activeCount===1?'':'s')+').');
  }
  async function getRecordFile(record){
   let resolved=record;
   if(!resolved.blob&&!resolved.handleRef&&resolved.id){
    const stored=await getRecordById(resolved.id);
    if(stored)resolved=stored;
   }
   let file=resolved.blob;
   if(!file&&resolved.handleRef){
    let permission=await resolved.handleRef.queryPermission({mode:'read'});
    if(permission!=='granted')permission=await resolved.handleRef.requestPermission({mode:'read'});
    if(permission!=='granted')throw new Error('Read access was not granted for '+resolved.name+'.');
    file=await resolved.handleRef.getFile();
   }
   if(!file)throw new Error('The local data for '+resolved.name+' is no longer available.');
   return new File([file],resolved.name,{type:resolved.type,lastModified:resolved.lastModified||resolved.addedAt});
  }
  async function readLibraryState(){
   const stored=await getMetadata('library-state');
   if(!stored||typeof stored!=='object')return{favorites:[],recent:{},playtime:{},games:{}};
   const cleanRecent={};
   if(stored.recent&&typeof stored.recent==='object'&&!Array.isArray(stored.recent)){
    for(const [k,v] of Object.entries(stored.recent)){
     if(isSafeKey(k))cleanRecent[k]=v;
    }
   }
   const cleanPlaytime={};
   if(stored.playtime&&typeof stored.playtime==='object'&&!Array.isArray(stored.playtime)){
    for(const [k,v] of Object.entries(stored.playtime)){
     const ms=Number(v);
     if(isSafeKey(k)&&Number.isFinite(ms)&&ms>0)cleanPlaytime[k]=ms;
    }
   }
   const cleanGames={};
   if(stored.games&&typeof stored.games==='object'&&!Array.isArray(stored.games)){
    for(const [k,v] of Object.entries(stored.games)){
     if(isSafeKey(k)&&v&&typeof v==='object'&&!Array.isArray(v))cleanGames[k]=v;
    }
   }
   return{
    favorites:Array.isArray(stored.favorites)?stored.favorites.filter(isSafeKey):[],
    recent:cleanRecent,
    playtime:cleanPlaytime,
    games:cleanGames
   };
  }
  async function writeLibraryState(state){
   cachedState=state;
   await putMetadata('library-state',state);
  }
  function metadataTokens(value){
   const seen=new Set();
   return String(value||'').split(/[;,\n]/).map(item=>item.trim().slice(0,32)).filter(item=>{
    const key=item.toLocaleLowerCase();if(!key||seen.has(key)||seen.size>=8)return false;seen.add(key);return true;
   });
  }
  function openGameDetails(record,game={}){
   detailsRecord=record;$('game-details-name').value=game.title||'';
   $('game-details-tags').value=(Array.isArray(game.tags)?game.tags:[]).join(', ');
   $('game-details-collections').value=(Array.isArray(game.collections)?game.collections:[]).join(', ');
   $('game-details-cover').value='';$('game-details-remove-cover').checked=false;$('game-details-status').textContent='';
   const playtimeEl=$('game-details-playtime');
   if(playtimeEl){
    const key=libraryKey(record);
    const ms=key?(cachedState?.playtime?.[key]||0):0;
    const text=formatPlaytime(ms);
    playtimeEl.textContent=text?'Total playtime: '+text.replace(/\s+played$/,''):'';
    playtimeEl.hidden=!text;
   }
   const preview=$('game-details-cover-preview');
   if(detailsPreviewUrl)URL.revokeObjectURL(detailsPreviewUrl);detailsPreviewUrl=null;
   if(game.coverBlob instanceof Blob&&game.coverBlob.type.startsWith('image/')){
    detailsPreviewUrl=URL.createObjectURL(game.coverBlob);preview.src=detailsPreviewUrl;preview.hidden=false;
   }else{preview.removeAttribute('src');preview.hidden=true}
   $('game-details-dialog').showModal();
  }
  async function saveGameDetails(event){
   event.preventDefault();
   if(!detailsRecord)return;
   const statusEl=$('game-details-status'),file=$('game-details-cover').files?.[0],key=libraryKey(detailsRecord);
   if(!key){statusEl.textContent='This item has an invalid library key.';return}
   if(file&&(file.size>12*1024*1024||!['image/png','image/jpeg','image/webp','image/gif'].includes(file.type))){statusEl.textContent='Choose a PNG, JPEG, WebP, or GIF cover no larger than 12 MB.';return}
   try{
    const state=await readLibraryState(),previous=Object.prototype.hasOwnProperty.call(state.games,key)?state.games[key]:{},title=$('game-details-name').value.trim().slice(0,120);
    const removeCover=$('game-details-remove-cover').checked;
    const game={title,tags:metadataTokens($('game-details-tags').value),collections:metadataTokens($('game-details-collections').value)};
    if(removeCover){
     game.coverBlob=null;
     game.coverRemoved=true;
    }else if(file){
     game.coverBlob=file;
     game.coverRemoved=false;
    }else if(previous.coverBlob instanceof Blob){
     game.coverBlob=previous.coverBlob;
    }else if(previous.coverRemoved){
     game.coverRemoved=true;
    }
    if(!game.title&&!game.tags.length&&!game.collections.length&&!game.coverBlob&&!game.coverRemoved)delete state.games[key];
    else state.games[key]=game;
    await writeLibraryState(state);$('game-details-dialog').close();await refresh({forceDb:false});msg('Saved details for '+(title||detailsRecord.name)+'.');
   }catch(error){statusEl.textContent='Could not save game details: '+error.message;window.__retrotitlesLog?.('error','Could not save game details: '+error.message,'library')}
  }
  async function markPlayed(record){
   const key=libraryKey(record);
   if(!key)return;
   const state=cachedState||await readLibraryState();
   state.recent[key]=Date.now();
   if(!state.playtime||typeof state.playtime!=='object')state.playtime={};
   cachedState=state;
   writeLibraryState(state).catch(error=>window.__retrotitlesLog?.('warn','Could not save recent timestamp: '+error.message,'library'));
   refresh({forceDb:false}).catch(()=>{});
  }
  async function addPlaytime(record,deltaMs){
   const key=libraryKey(record),add=Math.round(Number(deltaMs)||0);
   if(!key||add<=0||!supported)return;
   const state=cachedState||await readLibraryState();
   if(!state.playtime||typeof state.playtime!=='object')state.playtime={};
   state.playtime[key]=(Number(state.playtime[key])||0)+add;
   state.recent[key]=Date.now();
   cachedState=state;
   await writeLibraryState(state).catch(error=>window.__retrotitlesLog?.('warn','Could not save playtime: '+error.message,'library'));
   refresh({forceDb:false}).catch(()=>{});
  }
  async function saveAutoCover(record,blob){
   const key=libraryKey(record);
   if(!key||!(blob instanceof Blob)||blob.size<=0||blob.size>4*1024*1024||!blob.type.startsWith('image/')||!supported)return false;
   const state=await readLibraryState();
   const existing=Object.prototype.hasOwnProperty.call(state.games,key)?state.games[key]:null;
   if(existing?.coverBlob instanceof Blob||existing?.coverRemoved)return false;
   const next=existing?{...existing}:{title:'',tags:[],collections:[]};
   next.coverBlob=blob;
   next.autoCover=true;
   state.games[key]=next;
   await writeLibraryState(state);
   await refresh({forceDb:false});
   return true;
  }
  async function toggleFavorite(record){
   const key=libraryKey(record);
   if(!key)return;
   const state=await readLibraryState(),favorites=new Set(state.favorites);
   if(favorites.has(key))favorites.delete(key);else favorites.add(key);
   state.favorites=Array.from(favorites);await writeLibraryState(state);await refresh({forceDb:false});
  }
  function setButtonLoading(button,loading){
   if(!button)return;
   button.classList.toggle('is-loading',loading);
   button.setAttribute('aria-busy',String(loading));
   button.disabled=loading;
  }
  async function runLaunchAction({key,title,meta,button=null,task}){
   if(isLaunchingKey?.(key)){onLaunchFocus?.();return}
   setButtonLoading(button,true);
   onLaunchStart?.({key,title,meta,button});
   try{return await task()}
   finally{setButtonLoading(button,false);onLaunchEnd?.(key)}
  }
  async function openRecord(record,systemOverride='',button=null){
   const key='file:'+libraryKey(record)+':'+(systemOverride||'');
   const sysName=systemOverride||(record.system?librarySystemNames.get(record.system)||record.system:'Local file');
   return runLaunchAction({
    key,
    title:record.name||'Local title',
    meta:[sysName,sizeLabel(record.size||0)].filter(Boolean).join(' · '),
    button,
    task:async()=>{
     const file=await getRecordFile(record);
     await markPlayed(record);
     return openFile(file,record,systemOverride);
    }
   });
  }
  async function openFolderRecord(path,button=null){
   const folderPath=normalizePath(path),prefix=folderPath.toLowerCase()+'/',folderName=folderPath.split('/').pop();
   const key='folder:'+folderPath.toLocaleLowerCase();
   return runLaunchAction({
    key,
    title:folderName||'Folder build',
    meta:'Multi-file folder · Reading local files',
    button,
    task:async()=>{
     const records=(await getFolderRecords(prefix))
      .filter(record=>!record.superseded&&record.normalizedPath.startsWith(prefix))
      .sort((a,b)=>a.path.localeCompare(b.path));
     if(!records.length)throw new Error('No stored files were found in '+folderPath+'.');
     await markPlayed({path:folderPath});
     const files=[],paths=[];
     for(let index=0;index<records.length;index++){
      const record=records[index];
      files.push(await getRecordFile(record));
      paths.push(folderName+'/'+record.path.slice(folderPath.length+1));
     }
     return openFolder(files,paths,{path:folderPath,name:folderName});
    }
   });
  }
  function renderLibrary(records,state){
   const search=$('library-search').value.trim().toLocaleLowerCase(),favoriteOnly=$('library-favorites').checked;
   const current=records.filter(record=>!record.superseded);
   const directoryContents=new Map();
   current.forEach(record=>{
    const parts=normalizePath(record.path).split('/').filter(Boolean);
    for(let index=0;index<parts.length-1;index++){
     const folderPath=parts.slice(0,index+1).join('/');
     if(!directoryContents.has(folderPath.toLowerCase()))directoryContents.set(folderPath.toLowerCase(),{path:folderPath,records:[]});
     directoryContents.get(folderPath.toLowerCase()).records.push(record);
    }
   });
   const webProjectFolders=[];
   const seenFolders=new Set();
   const htmlCandidates=current
    .filter(record=>/\.html?$/i.test(record.name)&&!/^(?:404|readme|license|changelog)\.html?$/i.test(record.name)&&record.path.includes('/'))
    .sort((a,b)=>(/^index\.html?$/i.test(a.name)?0:1)-(/^index\.html?$/i.test(b.name)?0:1)||a.path.split('/').length-b.path.split('/').length);
   htmlCandidates.forEach(record=>{
    const slash=record.path.lastIndexOf('/');
    if(slash<0)return;
    const path=record.path.slice(0,slash),pathLow=path.toLowerCase();
    if(seenFolders.has(pathLow))return;
    const contents=directoryContents.get(pathLow);
    if(!contents||contents.records.length<=1)return;
    const relNames=contents.records.map(item=>item.path.slice(path.length+1));
    const engine=window.__retrotitlesCompatibility?.inspectWebEngine?.(relNames);
    if(!/^index\.html?$/i.test(record.name)&&!engine)return;
    seenFolders.add(pathLow);
    webProjectFolders.push({...contents,name:path.split('/').pop(),isLibraryFolder:true,system:engine?.system||'browser',size:contents.records.reduce((total,item)=>total+item.size,0),addedAt:Math.max(...contents.records.map(item=>Number(item.addedAt)||0)),source:'folder'});
   });
   const webProjectFiles=new Set(webProjectFolders.flatMap(folder=>folder.records.map(record=>record.path.toLowerCase())));
   const titles=[...current.filter(record=>isTitleFile(record)&&!webProjectFiles.has(record.path.toLowerCase())),...webProjectFolders];
   const systems=[...new Set(titles.filter(record=>record.system).map(record=>record.system))].sort();
   const sources=[...new Set(titles.map(record=>record.source))].sort();
   const collections=[...new Set(Object.values(state.games||{}).flatMap(game=>Array.isArray(game.collections)?game.collections:[]))].sort((a,b)=>a.localeCompare(b));
   const showSystems=systems.length>1||(systems.length===1&&titles.some(record=>!record.system));
   const showSources=sources.length>1;
   const showCollections=collections.length>0&&titles.length>0;
   if(!showSystems||!systems.includes(libraryFilters.system))libraryFilters.system='';
   if(!showSources||!sources.includes(libraryFilters.source))libraryFilters.source='';
   if(!showCollections||!collections.includes(libraryFilters.collection))libraryFilters.collection='';
   const systemLabel=value=>ENGINE_LABELS[value]||librarySystemNames.get(value)||value;
   const renderChips=(container,visible,values,selected,onSelect,allLabel,labelFor=value=>value)=>{
    if(!container)return;
    if(!visible||!values.length){
     container.replaceChildren();
     container.hidden=true;
     return;
    }
    const buttons=[[allLabel,''],...values.map(value=>[labelFor(value),value])].map(([label,value])=>{
     const button=document.createElement('button');button.type='button';button.className='lp-filter-chip';button.textContent=label;
     button.setAttribute('aria-pressed',String(selected===value));
     button.addEventListener('click',()=>onSelect(value));return button;
    });
    container.hidden=false;
    container.replaceChildren(...buttons);
   };
   const refreshFilter=(key,value)=>{libraryFilters[key]=value;refresh({forceDb:false}).catch(error=>msg('Could not refresh the library: '+error.message,false,'error'))};
   renderChips($('library-system-filters'),showSystems,systems,libraryFilters.system,value=>refreshFilter('system',value),'All systems',systemLabel);
   renderChips($('library-source-filters'),showSources,sources,libraryFilters.source,value=>refreshFilter('source',value),'All sources',value=>value.replace(/[-_]/g,' '));
   renderChips($('library-collection-filters'),showCollections,collections,libraryFilters.collection,value=>refreshFilter('collection',value),'All collections');
   const libraryFiltersRow=$('library-filters');
   if(libraryFiltersRow)libraryFiltersRow.hidden=!(showSystems||showSources||showCollections);
   const detailsFor=record=>state.games[libraryKey(record)]||{};
   const displayName=record=>detailsFor(record).title||record.name;
   const filtered=titles.filter(record=>{
    const game=detailsFor(record),tags=Array.isArray(game.tags)?game.tags:[],gameCollections=Array.isArray(game.collections)?game.collections:[];
    const searchable=[record.path,record.name,displayName(record),record.system?systemLabel(record.system):'',record.source,...tags,...gameCollections].join(' ').toLocaleLowerCase();
    return (!libraryFilters.system||record.system===libraryFilters.system)&&
     (!libraryFilters.source||record.source===libraryFilters.source)&&
     (!libraryFilters.collection||gameCollections.includes(libraryFilters.collection))&&
     (!favoriteOnly||state.favorites.includes(libraryKey(record)))&&(!search||searchable.includes(search));
   });
   const sort=$('library-sort').value;
   filtered.sort((a,b)=>{
    if(sort==='name')return displayName(a).localeCompare(displayName(b),undefined,{sensitivity:'base'});
    if(sort==='added')return b.addedAt-a.addedAt||displayName(a).localeCompare(displayName(b));
    if(sort==='playtime')return (state.playtime?.[libraryKey(b)]||0)-(state.playtime?.[libraryKey(a)]||0)||(state.recent[libraryKey(b)]||0)-(state.recent[libraryKey(a)]||0)||displayName(a).localeCompare(displayName(b));
    return (state.recent[libraryKey(b)]||b.addedAt)-(state.recent[libraryKey(a)]||a.addedAt)||displayName(a).localeCompare(displayName(b));
   });
   $('library-count').textContent=!initialSyncComplete&&titles.length===0
    ?'Loading…'
    :titles.length+' game'+(titles.length===1?'':'s');
   const spotlightOrdered=[...titles].sort((a,b)=>(state.recent[libraryKey(b)]||b.addedAt)-(state.recent[libraryKey(a)]||a.addedAt));
   window.__retrotitlesOnLibraryData?.({
    titles:spotlightOrdered,
    state,
    displayName,
    systemLabel,
    formatPlaytime,
    fallbackCoverFor,
    openRecord:(r,sys,btn)=>openRecord(r,sys,btn),
    openFolderRecord:(p,btn)=>openFolderRecord(p,btn)
   });
   const target=$('library-list');target.dataset.view=libraryView;
   libraryCoverUrls.forEach(url=>URL.revokeObjectURL(url));libraryCoverUrls.length=0;target.replaceChildren();
   if(libraryLoading)libraryLoading.hidden=initialSyncComplete||titles.length>0;
   $('library-empty').hidden=!initialSyncComplete||filtered.length>0;
   $('library-empty').textContent=titles.length===0?'Your library is ready for its first game. Add a supported file, folder, or archive.':favoriteOnly&&!filtered.length?'No favorites saved yet. Tap Save on a game to keep it close.':'No games match these filters. Try another search or system.';
   for(const record of filtered){
    const key=libraryKey(record),game=detailsFor(record),titleText=displayName(record),isFavorite=state.favorites.includes(key),row=document.createElement('li');row.className='lp-game-card';
    row.addEventListener('contextmenu',event=>{if(record.isLibraryFolder)return;event.preventDefault();window.__retrotitlesOpenControls?.(record)});
    const cover=document.createElement('div');cover.className='lp-game-cover';cover.setAttribute('aria-hidden','true');
    if(game.coverBlob instanceof Blob&&game.coverBlob.type.startsWith('image/')){
     cover.classList.add('has-cover');
     const image=document.createElement('img');image.className='lp-game-cover-image';image.alt='';image.referrerPolicy='no-referrer';image.src=URL.createObjectURL(game.coverBlob);libraryCoverUrls.push(image.src);cover.append(image);
    }else{
     cover.classList.add('has-cover','is-system-art');
     const image=document.createElement('img');image.className='lp-game-cover-image';image.alt='';image.loading='lazy';image.referrerPolicy='no-referrer';image.src=fallbackCoverFor(record);
     image.onerror=()=>{image.remove();cover.classList.remove('has-cover')};
     const badge=document.createElement('span');badge.className='lp-cover-system-code';badge.textContent=(record.system==='browser'?'WEB':record.system||extOf(record.name)).toUpperCase().slice(0,6);
     cover.append(image,badge);
    }
    const details=document.createElement('div');details.className='lp-game-card-main';
    const title=document.createElement('span');title.className='lp-game-card-title';title.textContent=titleText;title.title=record.path;
    const meta=document.createElement('span');meta.className='lp-game-card-meta';
    const sysName=record.isLibraryFolder?(record.system&&record.system!=='browser'?systemLabel(record.system):'Multi-file web'):systemLabel(record.system||'')||(extOf(record.name).toUpperCase()||'File');
    const sourceName=record.source.replace(/[-_]/g,' ');
    const playtimeText=formatPlaytime(state.playtime?.[key]||0);
    const tagSummary=[...(Array.isArray(game.tags)?game.tags:[]),...(Array.isArray(game.collections)?game.collections:[])].slice(0,2);
    meta.textContent=[sysName,sizeLabel(record.size),playtimeText,sourceName,...tagSummary].filter(Boolean).join(' · ');
    details.append(title,meta);
    const actions=document.createElement('div');actions.className='lp-game-card-actions';
    const play=makeButton('Play','Play '+titleText,()=>{
     const opening=record.isLibraryFolder?openFolderRecord(record.path,play):openRecord(record,'',play);
     opening.catch(error=>msg('Could not open '+titleText+': '+error.message,false,'error'));
    },'play');
    play.classList.add('lp-game-play');
    const favorite=makeButton(isFavorite?'Saved':'Save',(isFavorite?'Remove from':'Add to')+' favorites: '+titleText,()=>toggleFavorite(record).catch(error=>msg('Could not update favorites: '+error.message,false,'error')),'star');
    favorite.setAttribute('aria-pressed',String(isFavorite));favorite.classList.add('lp-game-favorite');
    if(isFavorite)favorite.classList.add('is-favorite');
    actions.append(play,favorite);
    if(!record.isLibraryFolder)actions.append(makeButton('Controls','Configure controls for '+titleText,()=>window.__retrotitlesOpenControls?.(record),'keyboard'));
    actions.append(makeButton('Details','Edit details for '+titleText,()=>openGameDetails(record,game),'pencil'));
    row.append(cover,details,actions);target.append(row);
   }
   document.querySelectorAll('[data-library-view]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.libraryView===libraryView)));
  }
  function syncSelectionUI(){
   list.querySelectorAll('.lp-file-selection[data-file-id]').forEach(checkbox=>{
    checkbox.checked=selectedFileIds.has(checkbox.dataset.fileId);
   });
   list.querySelectorAll('.lp-folder-selection').forEach(checkbox=>{
    const ids=folderCheckboxIds.get(checkbox)||[];
    const selectedCount=ids.reduce((count,id)=>count+(selectedFileIds.has(id)?1:0),0);
    checkbox.disabled=ids.length===0;
    checkbox.checked=ids.length>0&&selectedCount===ids.length;
    checkbox.indeterminate=selectedCount>0&&selectedCount<ids.length;
   });
   const deleteButton=$('file-delete-selected');
   if(deleteButton){
    const count=selectedFileIds.size;
    deleteButton.disabled=count===0;
    const label=deleteButton.querySelector('span');
    if(label)label.textContent=count>0?'Delete selected ('+count+')':'Delete selected';
   }
  }
  function fileRow(record,parentNames){
   const row=document.createElement('li');row.className='lp-library-row lp-file-row';
   const checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.className='lp-file-selection';
   checkbox.dataset.fileId=record.id;
   checkbox.checked=selectedFileIds.has(record.id);checkbox.setAttribute('aria-label','Select '+record.path);
   checkbox.addEventListener('change',()=>{
    if(checkbox.checked)selectedFileIds.add(record.id);else selectedFileIds.delete(record.id);
    syncSelectionUI();
   });
   const fileInfo=document.createElement('span');fileInfo.className='lp-file-name';fileInfo.title=record.path;
   const title=document.createElement('span');title.className='lp-file-title';title.textContent=record.name;
   const metadata=document.createElement('span');metadata.className='lp-save-size';
   metadata.textContent=(record.system?record.system+' · ':'')+sizeLabel(record.size);
   fileInfo.append(title,metadata);
   const tags=document.createElement('span');tags.className='lp-file-tags';
   const source=document.createElement('span');source.className='lp-source-badge';source.textContent=record.source.replace(/[-_]/g,' ');
   tags.append(source);
   if(record.parentArchiveId){
    const archive=document.createElement('span');archive.className='lp-source-badge';archive.textContent='from '+(parentNames.get(record.parentArchiveId)||'archive');
    tags.append(archive);
   }
   const actions=document.createElement('span');actions.className='lp-library-actions';
   const openBtn=makeButton('Open','Open '+record.name,()=>openRecord(record,'',openBtn).catch(error=>msg('Could not open file: '+error.message,false,'error')));
   actions.append(openBtn);
   if(['exe','com','bat'].includes(extOf(record.name))){
    const dosBtn=makeButton('Try DOS','Try running '+record.name+' as a DOS program',async()=>{
     try{
      if(extOf(record.name)==='exe'&&window.__retrotitlesCompatibility?.inspectExeBuffer){
       const file=await getRecordFile(record);
       const info=window.__retrotitlesCompatibility.inspectExeBuffer(await file.slice(0,32768).arrayBuffer());
       if(info?.isWindowsPE){
        const eng=info.engineName?info.engineName+' ':'Windows PE ';
        throw new Error(record.name+' is a '+eng+'executable, not a DOS program. Use a Web/HTML5 export folder or ZIP instead.');
       }
      }
      await openRecord(record,'dos',dosBtn);
     }catch(error){msg('Could not run '+record.name+' as DOS: '+error.message,false,'error')}
    });
    actions.append(dosBtn);
   }
   if(record.hasBlob||record.blob){
    actions.append(makeButton('Download','Download '+record.name,async()=>{
     const full=record.blob?record:await getRecordById(record.id);
     if(!full?.blob){msg('Local blob for '+record.name+' is missing.',false,'error');return}
     if(window.__retrotitlesDownloadBlob){await window.__retrotitlesDownloadBlob(full.blob,record.name);return}
     const url=URL.createObjectURL(full.blob),link=document.createElement('a');link.href=url;link.download=record.name;document.body.appendChild(link);link.click();setTimeout(()=>{link.remove();URL.revokeObjectURL(url)},15000);
    }));
   }
   const replaceInput=document.createElement('input');replaceInput.type='file';replaceInput.className='lp-hidden-input';replaceInput.setAttribute('aria-label','Choose replacement for '+record.name);
   replaceInput.onchange=event=>{
    const file=event.target.files?.[0];event.target.value='';
    if(file)ingestFiles([{file,path:record.path}],{source:'file-manager'}).then(records=>{
     if(records.length)msg('Updated '+record.path+'.');
    }).catch(error=>msg('Could not replace '+record.path+': '+error.message,false,'error'));
   };
   actions.append(makeButton('Replace','Replace '+record.name,()=>replaceInput.click(),'replace'));
   actions.append(replaceInput);
   actions.append(makeButton('Remove','Remove '+record.name,()=>removeFile(record.id).catch(error=>msg('Could not remove file: '+error.message,false,'error'))));
   row.append(checkbox,fileInfo,tags,actions);
   return row;
  }
  function visibleRecords(records){
   const search=$('file-search').value.trim().toLocaleLowerCase(),system=$('file-system-filter').value,type=$('file-type-filter').value,source=$('file-source-filter').value;
   return records.filter(record=>!record.superseded)
    .filter(record=>!system||record.system===system)
    .filter(record=>!type||extOf(record.name)===type)
    .filter(record=>!source||record.source===source)
    .filter(record=>!search||(record.path+' '+record.name+' '+record.source).toLocaleLowerCase().includes(search))
    .sort((a,b)=>a.path.localeCompare(b.path)||a.addedAt-b.addedAt);
  }
  function renderViews(records,state){
   const files=visibleRecords(records);
   renderLibrary(records,state);
   list.replaceChildren();empty.hidden=!initialSyncComplete||files.length>0;
   const systems=[...new Set(records.filter(record=>!record.superseded&&record.system).map(record=>record.system))].sort();
   const types=[...new Set(records.filter(record=>!record.superseded).map(record=>extOf(record.name)))].sort();
   const sources=[...new Set(records.filter(record=>!record.superseded).map(record=>record.source))].sort();
   for(const [select,values,label] of [[$('file-system-filter'),systems,'All systems'],[$('file-type-filter'),types,'All types'],[$('file-source-filter'),sources,'All sources']]){
    const selected=select.value,options=[new Option(label,'')];
    values.forEach(value=>options.push(new Option(value,value)));
    select.replaceChildren(...options);
    if(values.includes(selected))select.value=selected;
   }
   const currentIds=new Set(records.filter(record=>!record.superseded).map(record=>record.id));
   selectedFileIds.forEach(id=>{if(!currentIds.has(id))selectedFileIds.delete(id)});
   const parentNames=new Map(records.map(record=>[record.id,record.name]));
   const expandFolders=$('file-search').value.trim().length>0;
   const root={folders:new Map(),files:[]};
   files.forEach(record=>{
    const parts=normalizePath(record.path).split('/').filter(Boolean),filename=parts.pop();
    let node=root;
    parts.forEach(name=>{
     if(!node.folders.has(name))node.folders.set(name,{name,folders:new Map(),files:[]});
     node=node.folders.get(name);
    });
    node.files.push({...record,name:filename||record.name});
   });
   const computeFolderMeta=node=>{
    const ids=node.files.map(file=>file.id);
    for(const child of node.folders.values()){
     ids.push(...computeFolderMeta(child));
    }
    node.allIds=ids;
    node.fileCount=ids.length;
    return ids;
   };
   computeFolderMeta(root);
   const renderNode=(node,depth=0,prefix='')=>{
    const children=[];
    for(const folder of [...node.folders.values()].sort((a,b)=>a.name.localeCompare(b.name))){
     const folderPathValue=prefix+folder.name;
     const item=document.createElement('li');item.className='lp-path-item lp-folder-item';
     const details=document.createElement('details');details.className='lp-path-group';details.open=expandFolders;
     const summary=document.createElement('summary');
     summary.dataset.folderPath=folderPathValue;
     const folderCheckbox=document.createElement('input');
     folderCheckbox.type='checkbox';
     folderCheckbox.className='lp-file-selection lp-folder-selection';
     folderCheckbox.setAttribute('aria-label','Select folder '+folderPathValue);
     folderCheckbox.addEventListener('click',event=>event.stopPropagation());
     folderCheckbox.addEventListener('keydown',event=>{if(event.key===' ')event.stopPropagation()});
     folderCheckbox.addEventListener('change',()=>{
      if(folderCheckbox.checked)folder.allIds.forEach(id=>selectedFileIds.add(id));
      else folder.allIds.forEach(id=>selectedFileIds.delete(id));
      syncSelectionUI();
     });
     folderCheckboxIds.set(folderCheckbox,folder.allIds);
     const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');
     icon.setAttribute('viewBox','0 0 24 24');icon.setAttribute('aria-hidden','true');
     const path=document.createElementNS('http://www.w3.org/2000/svg','path');
     path.setAttribute('d','M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z');
     icon.append(path);
     const name=document.createElement('span');name.className='lp-folder-name';name.textContent=folder.name;
     const count=document.createElement('span');count.className='lp-folder-count';
     const total=folder.fileCount;count.textContent=String(total);count.setAttribute('aria-label',total+' file'+(total===1?'':'s'));
     summary.append(folderCheckbox,icon,name,count);
     const nested=document.createElement('ul');nested.className='lp-path-children';
     nested.append(...renderNode(folder,depth+1,folderPathValue+'/'));
     details.append(summary,nested);
     const folderActions=document.createElement('div');folderActions.className='lp-folder-actions';
     const play=makeButton('Play','Play folder '+folder.name,()=>openFolderRecord(folderPathValue,play).catch(error=>msg('Could not play folder: '+error.message,false,'error')),'play');
     play.classList.add('lp-folder-play');
     const removeFolderBtn=makeButton('Remove','Delete folder '+folderPathValue,()=>removeFolder(folderPathValue).catch(error=>msg('Could not delete folder: '+error.message,false,'error')),'trash-2');
     removeFolderBtn.classList.add('lp-folder-remove','lp-danger-ghost');
     folderActions.append(play,removeFolderBtn);
     item.append(details,folderActions);children.push(item);
    }
    node.files.sort((a,b)=>a.name.localeCompare(b.name)).forEach(record=>children.push(fileRow(record,parentNames)));
    return children;
   };
   list.classList.add('lp-file-tree');
   list.replaceChildren(...renderNode(root));
   syncSelectionUI();
   const linkedCount=files.filter(record=>record.hasHandle||record.handleRef).length,savedCount=files.length-linkedCount;
   status.textContent=files.length
    ?files.length+' files indexed here: '+linkedCount+' linked to device files and '+savedCount+' saved as offline copies. Nothing is uploaded.'
    :(!initialSyncComplete?'Loading local files from device storage…':'No files indexed. Add a folder to link device files where supported, or import a local offline copy. Nothing is uploaded.');
  }
  async function refresh({forceDb=true}={}){
   if(!forceDb&&cachedRecords!==null&&cachedState!==null){
    renderViews(cachedRecords,cachedState);
    return;
   }
   if(refreshInFlight){
    queuedForceDb=queuedForceDb||forceDb;
    return refreshInFlight;
   }
   refreshInFlight=(async()=>{
    do{
     const shouldReadDb=forceDb||queuedForceDb||cachedRecords===null;
     queuedForceDb=false;
     forceDb=false;
     const [records,state]=shouldReadDb
      ?await Promise.all([getSummaryRecords(),readLibraryState()])
      :[cachedRecords,cachedState||await readLibraryState()];
     cachedRecords=records;
     cachedState=state;
     initialSyncComplete=true;
     if(shouldReadDb)putMetadata(SUMMARY_KEY,records).catch(()=>{});
     renderViews(records,state);
    }while(queuedForceDb);
   })();
   try{return await refreshInFlight}
   finally{refreshInFlight=null}
  }
  async function deleteSelectedFiles(){
   const ids=Array.from(selectedFileIds);
   if(!ids.length)return;
   if(!window.confirm('Delete '+ids.length+' selected file'+(ids.length===1?'':'s')+' from this browser? This cannot be undone.'))return;
   const idSet=new Set(ids);
   const deletedKeys=(cachedRecords||[]).filter(record=>idSet.has(record.id)).map(record=>libraryKey(record)).filter(Boolean);
   const db=await openDb(),transaction=db.transaction(STORE,'readwrite'),store=transaction.objectStore(STORE);
   ids.forEach(id=>store.delete(id));await transactionDone(transaction);
   selectedFileIds.clear();
   await pruneOrphanedLibraryState(deletedKeys,[]).catch(()=>{});
   window.dispatchEvent(new CustomEvent('library-updated'));
   msg('Deleted '+ids.length+' selected file'+(ids.length===1?'':'s')+'.');
  }
  async function rebuildIndex(){
   const records=await getAllRecords(),db=await openDb(),updates=[];
   for(const record of records){
    const path=normalizePath(record.path||record.name);
    if(!path)continue;
    const content=record.blob||null,hash=content?await hashBlob(content):record.hash||null;
    updates.push({...record,path,name:path.split('/').pop(),normalizedPath:path.toLowerCase(),hash,superseded:false});
   }
   const grouped=new Map();
   updates.sort((a,b)=>b.addedAt-a.addedAt).forEach(record=>{
    const prior=grouped.get(record.normalizedPath);
    if(prior)record.superseded=true;
    else grouped.set(record.normalizedPath,record);
   });
   const transaction=db.transaction(STORE,'readwrite'),store=transaction.objectStore(STORE);
   updates.forEach(record=>store.put(record));await transactionDone(transaction);
   window.dispatchEvent(new CustomEvent('library-updated'));
   msg('Rebuilt the file index. '+grouped.size+' current file(s) indexed.');
  }
  async function clearLegacyDatabase(databaseName){
   if(window.indexedDB.databases){
    const databases=await window.indexedDB.databases();
    if(!databases.some(database=>database.name===databaseName))return;
   }
   await new Promise((resolve,reject)=>{
    const request=window.indexedDB.open(databaseName);
    let created=false;
    request.onupgradeneeded=event=>{
     if(event.oldVersion===0){created=true;request.result.close();request.transaction.abort()}
    };
    request.onsuccess=()=>{
     const db=request.result,storeName=databaseName==='retrotitles-files'?'files':'titles';
     if(!db.objectStoreNames.contains(storeName)){db.close();resolve();return}
     const transaction=db.transaction(storeName,'readwrite');
     transaction.objectStore(storeName).clear();
     transaction.oncomplete=()=>{db.close();resolve()};
     transaction.onerror=()=>{db.close();reject(transaction.error||new Error('Could not clear legacy file storage.'))};
     transaction.onabort=()=>{db.close();reject(transaction.error||new Error('Clearing legacy file storage was interrupted.'))};
    };
    request.onerror=()=>{
     if(created){resolve();return}
     reject(request.error||new Error('Could not open legacy file storage for cleanup.'));
    };
    request.onblocked=()=>reject(new Error('Legacy file storage is blocked by another tab. Close other RetroTitles tabs and retry.'));
   });
  }
  async function clearAllIndexedFiles(){
   if(!supported)return;
   await ready;
   await writeQueue;
   for(const databaseName of LEGACY_DATABASES)await clearLegacyDatabase(databaseName);
   const db=await openDb(),transaction=db.transaction([STORE,META],'readwrite');
   transaction.objectStore(STORE).clear();
   transaction.objectStore(META).clear();
   transaction.objectStore(META).put({key:'migration-v1',value:true});
   await transactionDone(transaction);
   selectedFileIds.clear();
   window.dispatchEvent(new CustomEvent('library-updated'));
  }
  async function clearRuntimeCache({reload=true}={}){
   if('serviceWorker'in navigator){
    const registrations=await navigator.serviceWorker.getRegistrations();
    await Promise.all(registrations.filter(registration=>{
     const script=registration.active?.scriptURL||registration.waiting?.scriptURL||registration.installing?.scriptURL||'';
     return script===new URL('sw.js',location.href).href;
    }).map(registration=>registration.unregister()));
   }
   if(window.caches){
    const names=await caches.keys();
    await Promise.all(names.filter(name=>name.startsWith('retrotitles-')).map(name=>caches.delete(name)));
   }
   if(reload)location.reload();
  }
  window.__retrotitlesUpdateRecordSystem=async(recordId,system)=>{
   if(!supported||!recordId||!system)return;
   const db=await openDb();
   await new Promise((resolve,reject)=>{
    const tx=db.transaction(STORE,'readwrite'),store=tx.objectStore(STORE);
    const req=store.get(recordId);
    req.onsuccess=()=>{
     const rec=req.result;
     if(rec){rec.system=system;store.put(rec)}
    };
    tx.oncomplete=resolve;
    tx.onerror=()=>reject(tx.error);
   });
   window.dispatchEvent(new CustomEvent('library-updated'));
  };
  window.__retrotitlesIngestFiles=ingestFiles;
  window.__retrotitlesIngestHandles=ingestHandles;
  window.__retrotitlesRefreshFiles=refresh;
  window.__retrotitlesClearIndexedFiles=clearAllIndexedFiles;
  window.__retrotitlesClearRuntimeCache=()=>clearRuntimeCache({reload:false});
  window.__retrotitlesMarkPlayed=markPlayed;
  window.__retrotitlesAddPlaytime=addPlaytime;
  window.__retrotitlesSaveAutoCover=saveAutoCover;
  window.__retrotitlesFormatPlaytime=formatPlaytime;
  manager.hidden=false;
  if(!supported){
   status.textContent='This browser does not support local file storage.';
   $('file-import-button').disabled=true;$('file-import-folder-button').disabled=true;$('library-add-files').disabled=true;$('file-refresh').disabled=true;$('file-rebuild').disabled=true;$('file-delete-selected').disabled=true;
   $('runtime-cache-clear').onclick=()=>clearRuntimeCache().catch(error=>msg('Could not clear runtime cache: '+error.message,false,'error'));
   return;
  }
  $('game-details-form').addEventListener('submit',saveGameDetails);
  $('game-details-cancel').addEventListener('click',()=>$('game-details-dialog').close());
  $('game-details-close').addEventListener('click',()=>$('game-details-dialog').close());
  $('game-details-dialog').addEventListener('close',()=>{
   if(detailsPreviewUrl)URL.revokeObjectURL(detailsPreviewUrl);detailsPreviewUrl=null;
   $('game-details-cover-preview').removeAttribute('src');$('game-details-cover-preview').hidden=true;
  });
  $('game-details-cover').addEventListener('change',event=>{
   const file=event.target.files?.[0],preview=$('game-details-cover-preview');
   if(!file)return;
   if(detailsPreviewUrl)URL.revokeObjectURL(detailsPreviewUrl);
   detailsPreviewUrl=URL.createObjectURL(file);preview.src=detailsPreviewUrl;preview.hidden=false;
   $('game-details-remove-cover').checked=false;
  });
  const safeBackupPath=value=>{
   if(typeof value!=='string'||!value.trim()||value.startsWith('/')||value.includes('\\'))return null;
   const parts=value.split('/');if(parts.some(part=>!part||part==='.'||part==='..'))return null;
   return parts.join('/');
  };
  const safeBackupKey=value=>{
   const path=safeBackupPath(value);if(!path)return null;
   const key=path.toLocaleLowerCase();return ['__proto__','constructor','prototype'].includes(key)?null:key;
  };
  const cleanBackupTokens=value=>metadataTokens(Array.isArray(value)?value.join(', '):'');
  async function createBackupSnapshot({includeFiles=false}={}){
   if(ready)await ready;
   const [records,state]=await Promise.all([getAllRecords(),readLibraryState()]),files=[];
   let skippedLinkedFiles=0;
   if(includeFiles)records.filter(record=>!record.superseded).forEach(record=>{
    if(record.blob instanceof Blob)files.push({path:record.path,blob:record.blob,type:record.type,lastModified:record.lastModified});
    else if(record.handleRef)skippedLinkedFiles++;
   });
   return{state,files,skippedLinkedFiles};
  }
  async function restoreBackupSnapshot({state:incoming,covers=[],files=[]}={}){
   if(!incoming||typeof incoming!=='object'||Array.isArray(incoming))throw new Error('The library section is invalid.');
   if(!Array.isArray(files)||!Array.isArray(covers))throw new Error('The backup file list is invalid.');
   let filesAdded=0,filesSkipped=0;
   for(const entry of files){
    const path=safeBackupPath(entry.path);
    if(!path||!(entry.file instanceof Blob))throw new Error('A restored game file has an invalid path or contents.');
    const existing=(await getPathRecords(path.toLocaleLowerCase())).some(record=>!record.superseded);
    if(existing){filesSkipped++;continue}
    await ingestFiles([{file:entry.file,path}],{source:'backup',emit:false});filesAdded++;
   }
   const current=await readLibraryState(),merged={
    favorites:Array.from(new Set([...current.favorites,...(Array.isArray(incoming.favorites)?incoming.favorites:[]).map(safeBackupKey).filter(Boolean)])),
    recent:{...current.recent},playtime:{...(current.playtime||{})},games:{...current.games}
   };
   const importedRecent=incoming.recent&&typeof incoming.recent==='object'&&!Array.isArray(incoming.recent)?incoming.recent:{};
   Object.entries(importedRecent).slice(0,2000).forEach(([rawKey,value])=>{
    const key=safeBackupKey(rawKey),timestamp=Number(value);
    if(key&&Number.isFinite(timestamp)&&timestamp>0)merged.recent[key]=Math.max(Number(merged.recent[key])||0,timestamp);
   });
   const importedPlaytime=incoming.playtime&&typeof incoming.playtime==='object'&&!Array.isArray(incoming.playtime)?incoming.playtime:{};
   Object.entries(importedPlaytime).slice(0,2000).forEach(([rawKey,value])=>{
    const key=safeBackupKey(rawKey),ms=Number(value);
    if(key&&Number.isFinite(ms)&&ms>0)merged.playtime[key]=Math.max(Number(merged.playtime[key])||0,ms);
   });
   const coverMap=new Map(covers.filter(item=>item&&typeof item.key==='string'&&item.blob instanceof Blob&&item.blob.type.startsWith('image/')&&item.blob.size<=12*1024*1024).map(item=>[safeBackupKey(item.key),item.blob]).filter(([key])=>key));
   const incomingGames=incoming.games&&typeof incoming.games==='object'&&!Array.isArray(incoming.games)?incoming.games:{};
   Object.entries(incomingGames).slice(0,2000).forEach(([rawKey,value])=>{
    const key=safeBackupKey(rawKey);if(!key||!value||typeof value!=='object'||Array.isArray(value))return;
    const old=merged.games[key]||{},title=typeof value.title==='string'?value.title.trim().slice(0,120):'';
    const game={title:title||old.title||'',tags:cleanBackupTokens(value.tags).length?cleanBackupTokens(value.tags):cleanBackupTokens(old.tags),collections:cleanBackupTokens(value.collections).length?cleanBackupTokens(value.collections):cleanBackupTokens(old.collections)};
    const cover=coverMap.get(key),existingCover=old.coverBlob;
    if(cover)game.coverBlob=cover;else if(existingCover instanceof Blob&&existingCover.type.startsWith('image/'))game.coverBlob=existingCover;
    else if(value.coverRemoved||old.coverRemoved)game.coverRemoved=true;
    if(!game.title&&!game.tags.length&&!game.collections.length&&!game.coverBlob&&!game.coverRemoved)delete merged.games[key];
    else Object.defineProperty(merged.games,key,{value:game,writable:true,enumerable:true,configurable:true});
   });
   await writeLibraryState(merged);window.dispatchEvent(new CustomEvent('library-updated'));
   return{filesAdded,filesSkipped};
  }
  window.__retrotitlesFileBackup={createSnapshot:createBackupSnapshot,restoreSnapshot:restoreBackupSnapshot};
  const refreshFromCache=()=>refresh({forceDb:false}).catch(error=>msg('Could not refresh stored files: '+error.message,false,'error'));
  const refreshFromDb=()=>refresh({forceDb:true}).catch(error=>msg('Could not refresh stored files: '+error.message,false,'error'));
  ['file-search','file-system-filter','file-type-filter','file-source-filter'].forEach(id=>{
   $(id).addEventListener('input',refreshFromCache);$(id).addEventListener('change',refreshFromCache);
  });
  $('library-search').addEventListener('input',refreshFromCache);
  $('library-favorites').addEventListener('change',refreshFromCache);
  $('library-sort').addEventListener('change',refreshFromCache);
  $('library-add-files').onclick=()=>$('file-import-button').click();
  $('file-delete-selected').onclick=()=>deleteSelectedFiles().catch(error=>msg('Could not delete selected files: '+error.message,false,'error'));
  document.querySelectorAll('[data-library-view]').forEach(button=>button.addEventListener('click',()=>{
   libraryView=button.dataset.libraryView;refreshFromCache();
  }));
  $('file-import-button').onclick=()=>$('file-import').click();
  $('file-import-folder-button').onclick=()=>{
   if(!window.showDirectoryPicker){$('file-import-folder').click();return}
   window.showDirectoryPicker().then(async handle=>{
    const files=await window.__retrotitlesCompatibility.filesFromDirectoryHandle(handle);
    if(!files.length){status.textContent='The selected folder contains no files.';return}
    const skipped=[];
    status.textContent='Linking '+files.length+' file'+(files.length===1?'':'s')+' from '+handle.name+'…';
    await ingestFiles(files,{source:'file-handle',onProgress:window.__retrotitlesIngestProgress,onReplaceDeclined:path=>skipped.push(path)});
    status.textContent=skipped.length?'Kept existing files where replacement was declined ('+skipped.length+').':'Linked '+files.length+' file'+(files.length===1?'':'s')+' from '+handle.name+' without copying their contents.';
    msg(skipped.length?'Kept existing files where replacement was declined.':'Linked '+files.length+' files from '+handle.name+' in the unified file view. The browser may ask permission again when you open them.');
   }).catch(error=>{if(error.name!=='AbortError')msg('Could not add folder: '+error.message,false,'error')});
  };
  $('file-refresh').onclick=refreshFromDb;
  $('file-rebuild').onclick=()=>rebuildIndex().catch(error=>msg('Could not rebuild the file index: '+error.message,false,'error'));
  $('runtime-cache-clear').onclick=()=>clearRuntimeCache().catch(error=>msg('Could not clear runtime cache: '+error.message,false,'error'));
  $('file-import').onchange=event=>{
   const files=Array.from(event.target.files||[]);event.target.value='';
   if(!files.length)return;
   const skipped=[];
   status.textContent='Adding '+files.length+' file'+(files.length===1?'':'s')+'…';
   ingestFiles(files,{source:'file-manager',onProgress:window.__retrotitlesIngestProgress,onReplaceDeclined:path=>skipped.push(path)}).then(()=>{
    status.textContent=skipped.length?'Kept existing files where replacement was declined ('+skipped.length+').':'Added '+files.length+' file'+(files.length===1?'':'s')+' locally.';
    msg(skipped.length?'Kept existing files where replacement was declined.':'Added '+files.length+' file'+(files.length===1?'':'s')+' to the unified file view.');
   }).catch(error=>{status.textContent='Could not add the selected files.';msg('Could not save files: '+error.message,false,'error')});
  };
  $('file-import-folder').onchange=event=>{
   const files=Array.from(event.target.files||[]);event.target.value='';
   if(!files.length)return;
   const skipped=[];
   status.textContent='Adding '+files.length+' file'+(files.length===1?'':'s')+' from folder…';
   ingestFiles(files,{source:'folder',onProgress:window.__retrotitlesIngestProgress,onReplaceDeclined:path=>skipped.push(path)}).then(()=>{
    status.textContent=skipped.length?'Kept existing files where replacement was declined ('+skipped.length+').':'Added '+files.length+' file'+(files.length===1?'':'s')+' locally.';
    msg(skipped.length?'Kept existing files where replacement was declined.':'Added '+files.length+' file'+(files.length===1?'':'s')+' to the unified file view.');
   }).catch(error=>{status.textContent='Could not add the selected folder.';msg('Could not save folder files: '+error.message,false,'error')});
  };
  const setDropTarget=(target,active)=>{
   manager.querySelector('.is-drop-target')?.classList.remove('is-drop-target');
   manager.classList.remove('is-drop-target');
   if(active)target.classList.add('is-drop-target');
  };
  const folderSummaryAt=target=>{
   const summary=target.closest('summary[data-folder-path]');
   return summary||target.closest('details.lp-path-group')?.querySelector('summary[data-folder-path]')||null;
  };
  manager.addEventListener('dragover',event=>{
   if(!Array.from(event.dataTransfer?.types||[]).includes('Files'))return;
   event.preventDefault();
   const summary=folderSummaryAt(event.target);
   if(summary)summary.closest('details').open=true;
   setDropTarget(summary||manager,true);
  });
  manager.addEventListener('dragleave',event=>{
   if(event.relatedTarget&&manager.contains(event.relatedTarget))return;
   setDropTarget(null,false);
  });
  manager.addEventListener('drop',async event=>{
   if(!Array.from(event.dataTransfer?.types||[]).includes('Files'))return;
   event.preventDefault();event.stopPropagation();
   const summary=folderSummaryAt(event.target),folderPath=summary?.dataset.folderPath||'';
   setDropTarget(null,false);
   try{
    status.textContent='Scanning dropped files…';
    const items=await window.__retrotitlesCompatibility.filesFromDrop(event.dataTransfer);
    if(!items.length){status.textContent='No files were found in that drop.';return}
    const destination=folderPath?folderPath+'/':'',files=items.map(item=>({file:item.file,path:destination+item.path})),skipped=[];
    status.textContent='Adding '+files.length+' file'+(files.length===1?'':'s')+(folderPath?' to '+folderPath:'')+'…';
    await ingestFiles(files,{source:'drag-drop',onProgress:window.__retrotitlesIngestProgress,onReplaceDeclined:path=>skipped.push(path)});
    status.textContent=skipped.length?'Kept existing files where replacement was declined ('+skipped.length+').':'Added '+files.length+' file'+(files.length===1?'':'s')+(folderPath?' to '+folderPath:'')+' locally.';
    msg(skipped.length?'Kept existing files where replacement was declined.':'Added dropped files to the unified file view.');
   }catch(error){status.textContent='Could not add the dropped files.';msg('Could not save dropped files: '+error.message,false,'error')}
  });
  if(window.showOpenFilePicker&&window.indexedDB){
   $('library-add').hidden=false;
   $('library-add').onclick=async()=>{
    try{const [handle]=await window.showOpenFilePicker({multiple:false}),[record]=await ingestHandles([handle]);msg('Added '+handle.name+' to the unified file view.');await openRecord(record)}
    catch(error){if(error.name!=='AbortError')msg('Could not add title: '+error.message,false,'error')}
   };
  }
  window.addEventListener('library-updated',refreshFromDb);
  const bootstrapInitial=async()=>{
   try{
    const [cachedSummary,state]=await Promise.all([getMetadata(SUMMARY_KEY),readLibraryState()]);
    if(Array.isArray(cachedSummary)){
     cachedRecords=cachedSummary;
     cachedState=state;
     renderViews(cachedSummary,state);
    }
   }catch(e){}
   await migrateLegacy();
   await refresh({forceDb:true});
  };
  ready=bootstrapInitial().catch(error=>{
   initialSyncComplete=true;
   if(libraryLoading)libraryLoading.hidden=true;
   msg('Could not load browser file storage: '+error.message,false,'error');
  });
 };
})();
