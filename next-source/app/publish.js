// Publishes the draft by committing content.json and new files to GitHub.
// The push starts the existing Pages workflow, which rebuilds the public site.
import {assetId,readAsset,dataUrlToBlob,blobToDataUrl,compressedUrl,compressedAsset,extensionFor,sha256} from './media-assets';
import {contentSignature} from './content-signature';
import {validateShape} from './content-schema';
import {defaultContent} from './content-defaults';

const REPO='songmunyeol/PR_Portfolio';
const BASE='/PR_Portfolio/assets/media/';
const TOKEN='munyeol-github-token';
const HOST='songmunyeol.github.io';
export const SITE=`https://${HOST}/PR_Portfolio/`;
export const PUBLIC_LINK=SITE+'?view=public';
export const TOKEN_PAGE='https://github.com/settings/personal-access-tokens/new?name=PR_Portfolio+publish&contents=write&expires_in=90';
export const ACTIONS_PAGE=`https://github.com/${REPO}/actions`;

export const canPublish=()=>location.hostname===HOST;
export const hasToken=()=>{try{return Boolean(localStorage.getItem(TOKEN))}catch{return false}};
export const forgetToken=()=>{try{localStorage.removeItem(TOKEN)}catch{}};
export const saveToken=value=>localStorage.setItem(TOKEN,value.trim());

export const publicSignature=async content=>sha256(new TextEncoder().encode(await contentSignature(content)));
export async function liveSignature(){
 const response=await fetch(SITE+'content.json?check='+Date.now(),{cache:'no-store'});
 if(!response.ok)throw Error('현재 공개본을 확인하지 못했습니다.');
 return publicSignature(await response.json());
}

function failure(message,needsToken=false){return Object.assign(Error(message),{needsToken})}
async function api(path,body,method=body?'POST':'GET'){
 const response=await fetch(`https://api.github.com/repos/${REPO}${path}`,{method,cache:'no-store',headers:{Accept:'application/vnd.github+json',Authorization:'Bearer '+localStorage.getItem(TOKEN),'X-GitHub-Api-Version':'2022-11-28'},...(body?{body:JSON.stringify(body)}:{})});
 if(response.ok)return response.json();
 if(response.status===401)throw failure('토큰이 만료되었거나 올바르지 않습니다. 새 토큰을 입력해 주세요.',true);
 if(response.headers.get('x-ratelimit-remaining')==='0')throw failure('GitHub 요청 한도를 넘었습니다. 잠시 후 다시 시도해 주세요.');
 if(response.status===403||response.status===404)throw failure('토큰에 PR_Portfolio 저장소의 Contents 쓰기 권한이 없습니다. 권한을 확인한 토큰을 입력해 주세요.',true);
 throw Object.assign(failure(`GitHub에 게시하지 못했습니다. (${response.status})`),{status:response.status});
}

// Replaces browser-only references with their public URLs and lists the files they need.
async function publicContent(content){
 const files=new Map(),known=new Map();
 async function text(value){
  value=compressedUrl(value);
  const id=assetId(value);
  if(!id&&!value.startsWith('data:'))return value;
  if(known.has(value))return known.get(value);
  const blob=id?await readAsset(value):dataUrlToBlob(value),hash=id||await sha256(await blob.arrayBuffer());
  let url=compressedAsset(hash);
  if(!url){const extension=extensionFor(blob);if(!extension)throw failure('형식을 알 수 없는 첨부 파일이 있어 게시를 중단했습니다.');const name=hash.slice(0,24)+'.'+extension;files.set(name,blob);url=BASE+name}
  known.set(value,url);return url;
 }
 async function walk(value){
  if(typeof value==='string')return text(value);
  if(Array.isArray(value)){const list=[];for(const item of value)list.push(await walk(item));return list}
  if(value&&typeof value==='object'){const result={};for(const [key,item]of Object.entries(value))result[key]=await walk(item);return result}
  return value;
 }
 return {content:await walk(content),files};
}

export async function publish(draft,report){
 if(!validateShape(draft,defaultContent))throw failure('편집 내용의 형식을 확인할 수 없어 게시를 중단했습니다.');
 const {content,files}=await publicContent(draft),uploaded=new Map();
 const json=JSON.stringify(content,null,2)+'\n';
 for(let attempt=0;;attempt++){
  const parent=(await api('/git/ref/heads/main')).object.sha,base=(await api('/git/commits/'+parent)).tree.sha;
  const listing=await api(`/git/trees/${base}?recursive=1`),paths=new Set(listing.tree.map(item=>item.path));
  if(!listing.truncated)for(const [,name]of json.matchAll(/"\/PR_Portfolio\/assets\/media\/([^"]+)"/g))
   if(!files.has(name)&&!paths.has('site/assets/media/'+name))throw failure('저장소에 없는 첨부 파일이 있어 게시를 중단했습니다. 해당 파일을 다시 첨부해 주세요. ('+name+')');
  const missing=[...files].filter(([name])=>!paths.has('site/assets/media/'+name));
  for(const [position,[name,blob]]of missing.entries()){
   if(uploaded.has(name))continue;
   report(`파일을 올리는 중입니다. (${position+1}/${missing.length})`);
   uploaded.set(name,(await api('/git/blobs',{content:(await blobToDataUrl(blob)).split(',')[1],encoding:'base64'})).sha);
  }
  report('편집 내용을 게시하는 중입니다.');
  const tree=await api('/git/trees',{base_tree:base,tree:[{path:'next-source/content.json',mode:'100644',type:'blob',content:json},...missing.map(([name])=>({path:'site/assets/media/'+name,mode:'100644',type:'blob',sha:uploaded.get(name)}))]});
  if(tree.sha===base)return parent;
  const commit=await api('/git/commits',{message:'Publish portfolio content',tree:tree.sha,parents:[parent]});
  try{await api('/git/refs/heads/main',{sha:commit.sha,force:false},'PATCH');return commit.sha}
  // Someone else pushed in between: rebuild the commit on the new head instead of overwriting it.
  catch(error){if(error.status!==422||attempt)throw error}
 }
}

// Public data only, so this works without the token.
export async function deploymentFailed(commit){
 try{
  const response=await fetch(`https://api.github.com/repos/${REPO}/actions/runs?head_sha=${commit}`,{cache:'no-store'});
  if(!response.ok)return false;
  const {workflow_runs:runs}=await response.json();
  return runs.length>0&&runs.every(run=>run.status==='completed'&&run.conclusion!=='success');
 }catch{return false}
}
