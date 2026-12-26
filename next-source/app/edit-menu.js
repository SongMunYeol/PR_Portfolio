'use client';
import {useEffect,useRef,useState} from 'react';
import {defaultContent} from './content-defaults';
import {validateShape} from './content-schema';
import {localizeContent} from './media-assets';
import {staticMode,readCertificateRecovery,portableContent} from './static-storage';
import {hasToken,forgetToken} from './publish';

export default function EditMenu({content,disabled,onReplace,notify}){
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),root=useRef(),input=useRef();
 useEffect(()=>{
  if(!open)return;
  const close=event=>{if(event.type==='keydown'?event.key==='Escape':!root.current?.contains(event.target))setOpen(false)};
  document.addEventListener('pointerdown',close);document.addEventListener('keydown',close);
  return()=>{document.removeEventListener('pointerdown',close);document.removeEventListener('keydown',close)};
 },[open]);
 async function run(task){setBusy(true);try{await task()}catch(error){notify(error.message||'작업을 마치지 못했습니다. 현재 내용은 유지됩니다.')}finally{setBusy(false);setOpen(false)}}
 const backup=()=>run(async()=>{
  const url=URL.createObjectURL(new Blob([JSON.stringify(await portableContent(content),null,2)],{type:'application/json'}));
  const link=document.createElement('a');link.href=url;link.download=`munyeol-portfolio-${new Date().toISOString().slice(0,10)}.json`;link.click();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
  notify('이미지와 첨부 파일을 포함한 백업을 내보냈습니다.');
 });
 const restore=file=>file&&run(async()=>{
  let data;try{data=JSON.parse(await file.text())}catch{}
  if(!validateShape(data,defaultContent))throw Error('이 포트폴리오의 백업 파일을 선택해 주세요.');
  onReplace(staticMode?(await localizeContent(data)).content:data);
  notify('백업을 불러왔습니다.');
 });
 const recover=()=>run(async()=>{
  const stored=await readCertificateRecovery(),licenses=stored&&(await localizeContent(stored)).content,next={...content,licenses};
  if(!licenses||!validateShape(next,defaultContent))throw Error('이 브라우저에 이전 자격증 복구본이 없습니다.');
  onReplace(next);notify('이전 자격증 이미지와 내용을 복구했습니다.');
 });
 return <div className="edit-menu" ref={root}>
  <button type="button" aria-expanded={open} aria-haspopup="true" disabled={disabled||busy} onClick={()=>setOpen(value=>!value)}>{busy?'처리 중…':'백업 · 더보기'}</button>
  {open&&<div className="edit-menu-list">
   <button type="button" disabled={busy} onClick={backup}>내용 백업 내보내기</button>
   <button type="button" disabled={busy} onClick={()=>input.current.click()}>백업 불러오기</button>
   {staticMode&&<button type="button" disabled={busy} onClick={recover}>이전 자격증 저장본 복구</button>}
   {hasToken()&&<button type="button" onClick={()=>{forgetToken();setOpen(false);notify('이 브라우저에서 GitHub 토큰을 지웠습니다.')}}>GitHub 토큰 지우기</button>}
  </div>}
  <input ref={input} type="file" accept=".json" hidden aria-label="백업 파일" onChange={event=>{restore(event.target.files[0]);event.target.value=''}}/>
 </div>;
}
