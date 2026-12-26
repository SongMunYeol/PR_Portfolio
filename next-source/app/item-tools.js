'use client';
import {useContext,useState} from 'react';
import {InlineContext,uploadInlineImage} from './inline-edit';

// Move and delete buttons for one entry of a content list. `prev` and `next` are list positions,
// so a filtered or paged view can swap with the neighbour the user actually sees.
export function ItemTools({path,index,count,prev=index-1,next=index+1,label='항목',movable=true,removable=true,onMoved}){
 const {editing,update,remove,pendingUploads}=useContext(InlineContext);
 if(!editing)return null;
 const locked=pendingUploads>0;
 function swap(other){
  update(path,list=>{const result=[...list];[result[index],result[other]]=[result[other],result[index]];return result});
  onMoved?.(other);
 }
 return <div className="item-tools" role="group" aria-label={label+' 관리'}>
  {movable&&<>
   <button type="button" aria-label={label+' 앞으로 이동'} title="앞으로" disabled={locked||!(prev>=0)} onClick={()=>swap(prev)}>◀</button>
   <button type="button" aria-label={label+' 뒤로 이동'} title="뒤로" disabled={locked||!(next<count)} onClick={()=>swap(next)}>▶</button>
  </>}
  {removable&&<button type="button" className="item-delete" aria-label={label+' 삭제'} disabled={locked} onClick={()=>remove(path,index,label)}>삭제</button>}
 </div>;
}

export function AddButton({path,item,children,onAdded,className='inline-add-item',count=0}){
 const {editing,update,pendingUploads}=useContext(InlineContext);
 if(!editing)return null;
 return <button type="button" className={className} disabled={pendingUploads>0||count>=100} onClick={()=>{
  update(path,list=>[...(list||[]),item]);
  onAdded?.(count);
 }}>{children}</button>;
}

// For values that have no visible text of their own on the page (menu names, links and so on).
export function InlineField({path,label,value,placeholder='',type='text'}){
 const {editing,update}=useContext(InlineContext);
 if(!editing)return null;
 return <label className="inline-field"><span>{label}</span>
  <input type={type} value={value??''} placeholder={placeholder} onChange={event=>update(path,event.target.value)}/>
 </label>;
}

export function AttachFile({path,value,name='파일',accept='.pdf,.xlsx',onAttached}){
 const {editing,update,notify,onPending}=useContext(InlineContext),[busy,setBusy]=useState(false);
 if(!editing)return null;
 async function attach(event){
  const input=event.currentTarget,file=input.files[0];
  input.value='';
  if(!file)return;
  setBusy(true);onPending?.(1);
  try{update(path,await uploadInlineImage(file));onAttached?.(file)}
  catch(error){notify(error.message)}
  finally{setBusy(false);onPending?.(-1)}
 }
 return <div className="attach-file">
  <label className="upload-control">{busy?'등록 중…':name+(value?' 교체':' 첨부')}<input type="file" accept={accept} aria-label={path.join('.')+' 첨부'} disabled={busy} onChange={attach}/></label>
  {value&&<button type="button" disabled={busy} onClick={()=>update(path,'')}>{name} 해제</button>}
 </div>;
}
