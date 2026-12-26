'use client';
import {useEffect,useRef,useState} from 'react';
import {publish,liveSignature,publicSignature,deploymentFailed,canPublish,hasToken,saveToken,forgetToken,PUBLIC_LINK,TOKEN_PAGE,ACTIONS_PAGE} from './publish';

const CHANNEL='munyeol-publish';

export function PublishLink({content,disabled,notify}){
 const [same,setSame]=useState(false),[busy,setBusy]=useState(false),[asking,setAsking]=useState(false),[problem,setProblem]=useState(''),[token,setToken]=useState('');
 const live=useRef(null);
 useEffect(()=>{
  let active=true;
  const timer=setTimeout(async()=>{
   try{live.current??=await liveSignature();const mine=await publicSignature(content);if(active)setSame(mine===live.current)}catch{if(active)setSame(false)}
  },500);
  return()=>{active=false;clearTimeout(timer)};
 },[content]);
 useEffect(()=>{
  if(!busy)return;
  const leave=event=>{event.preventDefault();event.returnValue=''};
  window.addEventListener('beforeunload',leave);return()=>window.removeEventListener('beforeunload',leave);
 },[busy]);

 async function start(){
  document.activeElement?.blur();
  const job=crypto.randomUUID(),channel=new BroadcastChannel(CHANNEL);
  let state={job,message:'최신 편집 내용을 확인하는 중입니다.'};
  const send=next=>{state={job,...next};channel.postMessage(state)};
  channel.onmessage=event=>{if(event.data?.hello===job)channel.postMessage(state)};
  // Opened during the click so the browser does not treat it as a pop-up.
  const tab=window.open('?view=publishing&job='+job,'_blank');
  navigator.clipboard?.writeText(PUBLIC_LINK).catch(()=>{});
  setBusy(true);setAsking(false);setProblem('');
  try{
   const signature=await publicSignature(content);
   live.current=await liveSignature().catch(()=>null);
   if(live.current===signature){setSame(true);send({done:true})}
   else{const commit=await publish(content,message=>send({message}));live.current=null;send({signature,commit})}
   notify(tab?'게시했습니다. 배포가 끝나면 새 창에 공개본이 열립니다.':'게시했습니다. 새 창이 차단되어 열지 못했습니다. 공개용 링크: '+PUBLIC_LINK);
  }catch(error){
   send({error:error.message});
   if(error.needsToken){forgetToken();setProblem(error.message);setAsking(true)}else notify(error.message);
  }finally{setBusy(false);setTimeout(()=>channel.close(),60000)}
 }
 function click(){
  if(same){navigator.clipboard?.writeText(PUBLIC_LINK).catch(()=>{});window.open(PUBLIC_LINK,'_blank','noopener');return}
  if(!canPublish()){notify('PC 미리보기에서는 게시하지 않고 현재 공개본만 엽니다.');window.open(PUBLIC_LINK,'_blank','noopener');return}
  if(hasToken())start();else{setProblem('');setAsking(true)}
 }
 return <>
  <button type="button" className="public-share-link" disabled={disabled||busy} onClick={click}>{busy?'게시 중…':'공개용 링크 ↗'}</button>
  {asking&&<div className="publish-sync-overlay" onKeyDown={event=>{if(event.key==='Escape')setAsking(false)}}>
   <form role="dialog" aria-modal="true" aria-labelledby="publish-title" className="publish-sync-dialog" onSubmit={event=>{
    event.preventDefault();
    try{saveToken(token)}catch{setProblem('이 브라우저에 토큰을 저장할 수 없습니다.');return}
    setToken('');start();
   }}>
    <h2 id="publish-title">GitHub 토큰 연결</h2>
    {problem&&<p role="alert" className="publish-problem">{problem}</p>}
    <ol>
     <li><a href={TOKEN_PAGE} target="_blank" rel="noopener noreferrer">GitHub 토큰 발급 화면 열기 ↗</a></li>
     <li>Repository access에서 Only select repositories를 고르고 PR_Portfolio만 선택합니다.</li>
     <li>Permissions에서 Contents를 Read and write로 설정합니다.</li>
     <li>Generate token을 누르고 나온 문자열을 아래에 붙여 넣습니다.</li>
    </ol>
    <label className="inline-field"><span>토큰</span><input type="password" name="github-token" autoComplete="off" autoFocus required value={token} onChange={event=>setToken(event.target.value)}/></label>
    <p>토큰은 이 브라우저에만 저장됩니다. 공용 PC에서는 사용하지 마세요.</p>
    <button type="submit" disabled={!token.trim()}>저장하고 게시</button><button type="button" onClick={()=>setAsking(false)}>닫기</button>
   </form>
  </div>}
 </>;
}

// The tab opened by PublishLink. It waits for the deployment, then turns into the public page.
export function PublishStatus(){
 const [state,setState]=useState({message:'게시를 준비하는 중입니다.'}),[slow,setSlow]=useState(false);
 useEffect(()=>{
  const params=new URLSearchParams(location.search),job=params.get('job'),channel=new BroadcastChannel(CHANNEL);
  const resumed=params.get('signature');
  if(resumed)setState({signature:resumed,commit:params.get('commit')});
  else{channel.onmessage=event=>{if(event.data?.job===job)setState(event.data)};channel.postMessage({hello:job})}
  return()=>channel.close();
 },[]);
 useEffect(()=>{if(state.done)location.replace(PUBLIC_LINK)},[state.done]);
 useEffect(()=>{
  const {signature,commit}=state;
  if(!signature)return;
  const url=new URL(location.href);url.searchParams.set('signature',signature);url.searchParams.set('commit',commit);history.replaceState(null,'',url);
  let active=true,timer,count=0;
  async function check(){
   const current=await liveSignature().catch(()=>null);
   if(!active)return;
   // The version parameter avoids an older copy cached by the browser.
   if(current===signature){location.replace(PUBLIC_LINK+'&v='+commit.slice(0,7));return}
   count++;
   if(count%6===0&&await deploymentFailed(commit)){if(active)setState({error:'GitHub 배포가 실패했습니다. 이전 공개본은 그대로 유지됩니다.',actions:true});return}
   if(!active)return;
   if(count===60)setSlow(true);
   timer=setTimeout(check,5000);
  }
  check();
  return()=>{active=false;clearTimeout(timer)};
 },[state.signature]);
 return <main className="saved-preview-message">
  <h1>{state.error?'게시하지 못했습니다':state.signature?'공개 사이트를 새로 만드는 중입니다':'최신 내용을 게시하는 중입니다'}</h1>
  <p role="status">{state.error||(state.signature?'배포가 끝나면 이 창에 공개본이 자동으로 열립니다.':state.message+' 편집 중인 창을 닫지 마세요.')}</p>
  {(slow||state.actions)&&<p>{slow&&!state.error&&'평소보다 오래 걸리고 있습니다. '}<a href={ACTIONS_PAGE} target="_blank" rel="noopener noreferrer">GitHub 배포 상태 보기 ↗</a></p>}
 </main>;
}
