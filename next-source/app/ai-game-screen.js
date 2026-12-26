'use client';

import {createContext, useContext, useRef, useState} from 'react';
import {defaultAiGame} from './ai-game-content';
import {EditableText, InlineContext, uploadInlineImage} from './inline-edit';
import {safeUrl} from './safe-url';
import {ItemTools, AddButton, AttachFile, InlineField} from './item-tools';
import {staticMode} from './static-storage';

const AiGamePath = createContext([]);

function imageUrl(value) {
  const url = safeUrl(value);
  return staticMode && url.startsWith('/ai-game/') ? '/PR_Portfolio' + url : url;
}

function httpsUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}

function videoSource(value) {
  const url = httpsUrl(value);
  if (!url) return null;
  const host = url.hostname.replace(/^www\./, '');
  const segments = url.pathname.split('/').filter(Boolean);
  if (['youtube.com','youtube-nocookie.com','m.youtube.com','youtu.be'].includes(host)) {
    const id = host === 'youtu.be' ? segments[0] : url.searchParams.get('v') || segments[1];
    return /^[\w-]{11}$/.test(id ?? '') ? {embed: 'https://www.youtube-nocookie.com/embed/' + id} : null;
  }
  return {src: url.href};
}

function Field({path, value, multiline = false}) {
  const basePath = useContext(AiGamePath);
  return <EditableText path={[...basePath, ...path]} multiline={multiline}>{value}</EditableText>;
}

function ToolList({tools}) {
  return <ul className="bunker-tools" aria-label="사용한 도구">
    {tools.map(({name, logo, purpose}, index) => <li key={index} title={purpose}>
      {imageUrl(logo) && <img src={imageUrl(logo)} alt="" className={'bunker-tool-icon' + (name === 'Claude' ? ' bunker-tool-claude' : '')}/>}
      <span>{name}</span>
    </li>)}
  </ul>;
}

function ToolEditor({tools}) {
  const path = [...useContext(AiGamePath), 'tools'];
  return <div className="edit-panel">
    {tools.map((tool, index) => <div className="edit-row" key={index}>
      {imageUrl(tool.logo) && <img src={imageUrl(tool.logo)} alt=""/>}
      <InlineField path={[...path,index,'name']} label="이름" value={tool.name}/>
      <InlineField path={[...path,index,'purpose']} label="용도" value={tool.purpose}/>
      <AttachFile path={[...path,index,'logo']} value={tool.logo} name="로고" accept=".png,.jpg,.jpeg,.webp,.gif"/>
      <ItemTools path={path} index={index} count={tools.length} label="도구"/>
    </div>)}
    <AddButton path={path} count={tools.length} item={{name:'새 도구', logo:'', purpose:''}}>+ 도구 추가</AddButton>
  </div>;
}

function MediaGallery({game, Image}) {
  const basePath = useContext(AiGamePath);
  const {editing, update, notify, onPending} = useContext(InlineContext);
  const video = videoSource(game.videoUrl);
  const screenshots = game.screenshots.flatMap((entry, position) => imageUrl(entry.image) ?
    [{...entry, position, image: imageUrl(entry.image)}] : []);
  const items = video ? [{video, label: '게임 플레이 영상'}, ...screenshots] : screenshots;
  const [index, setIndex] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [videoError, setVideoError] = useState('');
  const rail = useRef(null);
  const active = items.length ? index % items.length : 0;
  const item = items[active];

  function select(next) {
    if (!items.length) return;
    const selected = (next + items.length) % items.length;
    setIndex(selected);
    const target = rail.current?.children[selected];
    if (target && rail.current.scrollWidth > rail.current.clientWidth) {
      rail.current.scrollLeft = target.offsetLeft;
    }
  }

  function applyVideo(event) {
    event.preventDefault();
    const value = new FormData(event.currentTarget).get('videoUrl').trim();
    if (value && !videoSource(value)) {
      setVideoError('유효한 YouTube 링크 또는 HTTPS 영상 주소를 입력해 주세요.');
      return;
    }
    setVideoError('');
    update([...basePath,'videoUrl'],value);
    select(0);
  }

  async function addScreenshot(event) {
    const input = event.currentTarget;
    const file = input.files[0];
    input.value = '';
    if (!file) return;
    setUploading(true);
    onPending?.(1);
    try {
      const image = await uploadInlineImage(file);
      update([...basePath,'screenshots'],current => {
        if (current.length >= 100) return current;
        return [...current,{image,label:file.name.replace(/\.[^.]+$/,'')}];
      });
    } catch (error) {
      notify(error.message);
    } finally {
      setUploading(false);
      onPending?.(-1);
    }
  }

  function removeScreenshot(entry, position) {
    update([...basePath,'screenshots'],current => current.filter((_,index) => index !== entry.position));
    setIndex(Math.max(0, Math.min(active - (position < active ? 1 : 0), items.length - 2)));
  }

  if (!item && !editing) return null;
  return <section className="bunker-gallery" aria-label="플레이 영상과 게임 캡처">
    {(item || editing) && <figure className="bunker-stage">
      {item?.video?.embed ? (
        <iframe src={item.video.embed} title={item.label} allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen/>
      ) : item?.video ? (
        <video controls playsInline preload="metadata" aria-label={item.label} poster={imageUrl(game.image)} src={item.video.src}/>
      ) : item ? (
        <Image path={[...basePath,'screenshots',item.position,'image']} src={item.image} alt={item.label}/>
      ) : <span className="bunker-empty-media">영상 주소나 캡처를 추가해 주세요.</span>}
    </figure>}
    {editing && item && !item.video && <div className="edit-row">
      <InlineField path={[...basePath,'screenshots',item.position,'label']} label="캡처 이름" value={item.label}/>
      <ItemTools path={[...basePath,'screenshots']} index={item.position} count={game.screenshots.length} label="캡처" removable={false}
        onMoved={next => setIndex(active + (next > item.position ? 1 : -1))}/>
    </div>}
    {editing && <form className="bunker-video-editor" onSubmit={applyVideo}>
      <label htmlFor="bunker-video-url">플레이 영상 주소</label>
      <div>
        <input id="bunker-video-url" key={game.videoUrl} name="videoUrl" type="url" defaultValue={game.videoUrl}
          placeholder="YouTube 링크 또는 MP4 / WebM 주소" onChange={() => setVideoError('')}/>
        <button type="submit">적용</button>
        {game.videoUrl && <button type="button" onClick={() => {
          update([...basePath,'videoUrl'],'');
          setVideoError('');
          select(0);
        }}>삭제</button>}
      </div>
      {videoError && <p role="alert">{videoError}</p>}
    </form>}
    {(items.length > 1 || (editing && items.length > 0)) && <div className="bunker-carousel" role="group" aria-label="게임 캡처 캐러셀"
      onKeyDown={event => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        select(active + (event.key === 'ArrowRight' ? 1 : -1));
      }}>
      <button className="bunker-arrow" type="button" aria-label="이전 미디어" disabled={items.length<2} onClick={() => select(active - 1)}>‹</button>
      <div className="bunker-thumbnails" ref={rail}>
        {items.map((entry, position) => {
          const label = entry.label || '캡처 ' + (position + 1);
          return <div className="bunker-thumb" key={entry.video ? 'video' : entry.position}>
            <button className="bunker-thumb-select" type="button" aria-pressed={active === position}
              aria-label={label} onClick={() => select(position)}>
              {entry.image || imageUrl(game.image) ? <img src={entry.image || imageUrl(game.image)} alt=""/> : null}
              {entry.video && <span aria-hidden="true">▶</span>}
            </button>
            {editing && !entry.video && <button className="bunker-thumb-delete" type="button"
              aria-label={label + ' 삭제'} onClick={() => removeScreenshot(entry,position)}>×</button>}
          </div>;
        })}
      </div>
      <button className="bunker-arrow" type="button" aria-label="다음 미디어" disabled={items.length<2} onClick={() => select(active + 1)}>›</button>
    </div>}
    {editing && <label className="bunker-capture-add upload-control">
      {uploading ? '캡처 등록 중…' : '+ 캡처 추가'}
      <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" aria-label="게임 캡처 추가"
        disabled={uploading || game.screenshots.length >= 100} onChange={addScreenshot}/>
    </label>}
  </section>;
}

function DownloadGame({game}) {
  const url = httpsUrl(game.downloadUrl);
  const label = game.downloadLabel || defaultAiGame.downloadLabel;
  const body = <><span>{label}</span><span className="bunker-download-icon" aria-hidden="true">↓</span></>;
  return url ? <a className="bunker-download" href={url.href} target="_blank" rel="noopener noreferrer" download>{body}</a>
    : <button type="button" className="bunker-download" disabled>{body}</button>;
}

function Overview({game, Image}) {
  const basePath = useContext(AiGamePath);
  const {editing} = useContext(InlineContext);
  return <div className={'bunker-overview' + (!editing && !game.videoUrl && !game.screenshots.some(({image})=>imageUrl(image)) ? ' bunker-overview-no-media' : '')}>
    <div className="bunker-media-column">
      <MediaGallery game={game} Image={Image}/>
      <div className="bunker-tool-strip">
        <section>
          <h3><Field path={['toolsTitle']} value={game.toolsTitle}/></h3>
          {editing ? <ToolEditor tools={game.tools}/> : <ToolList tools={game.tools}/>}
        </section>
        <DownloadGame game={game}/>
        <InlineField path={[...basePath,'downloadLabel']} label="버튼 이름" value={game.downloadLabel}/>
        <InlineField path={[...basePath,'downloadUrl']} label="다운로드 주소" type="url" placeholder="https://" value={game.downloadUrl}/>
      </div>
    </div>
    <section className="bunker-summary" aria-label="게임 설명">
      <header className="bunker-title">
        {(imageUrl(game.image) || editing) && <Image path={[...basePath,'image']} src={imageUrl(game.image)} removable={!!game.image} alt=""/>}
        <div><h2><Field path={['title']} value={game.title}/></h2>
          <p><Field path={['tagline']} value={game.tagline}/></p></div>
      </header>
      <p className="bunker-meta"><Field path={['meta']} value={game.meta}/></p>
      <h3><Field path={['rulesTitle']} value={game.rulesTitle}/></h3>
      <p><Field path={['description']} value={game.description} multiline/></p>
      <dl className="bunker-facts">
        {game.facts.map(({label,description}, index) => <div key={index}>
          <dt><Field path={['facts',index,'label']} value={label}/></dt>
          <dd><Field path={['facts',index,'description']} value={description}/><ItemTools path={[...basePath,'facts']} index={index} count={game.facts.length} label="게임 정보"/></dd>
        </div>)}
      </dl>
      <AddButton path={[...basePath,'facts']} count={game.facts.length} item={{label:'항목', description:''}}>+ 게임 정보 추가</AddButton>
      <details className="bunker-controls" open={editing}>
        <summary>{game.controlsTitle}</summary>
        <InlineField path={[...basePath,'controlsTitle']} label="제목" value={game.controlsTitle}/>
        <p><Field path={['controls']} value={game.controls} multiline/></p>
      </details>
    </section>
  </div>;
}

function Development({game, Image}) {
  const basePath = useContext(AiGamePath);
  const {editing, update} = useContext(InlineContext);
  return <div className="bunker-development">
    <header><h2><Field path={['developmentTitle']} value={game.developmentTitle}/></h2>
      {(game.developmentIntro || editing) && <p><Field path={['developmentIntro']} value={game.developmentIntro} multiline/></p>}
    </header>
    {game.stages.map(({phase, title, decision, work, evidence}, index) => {
      const path = ['stages',index];
      return <section key={index} className="bunker-step">
        <div className="bunker-phase"><Field path={[...path,'phase']} value={phase}/></div>
        <div>
          <h3><Field path={[...path,'title']} value={title}/></h3>
          <dl><dt>기획과 판단</dt><dd><Field path={[...path,'decision']} value={decision} multiline/></dd>
            <dt>AI 협업과 결과</dt><dd><Field path={[...path,'work']} value={work} multiline/></dd></dl>
          {(evidence.length > 0) && <div className="bunker-evidence">
            {evidence.map(({image,label}, position) => (imageUrl(image) || editing) && <figure key={position}>
              <Image path={[...basePath,...path,'evidence',position,'image']} src={imageUrl(image)} alt={label}/>
              {(label || editing) && <figcaption><Field path={[...path,'evidence',position,'label']} value={label}/></figcaption>}
              {editing && <button type="button" className="inline-add-item" onClick={() =>
                update([...basePath,...path,'evidence'],evidence.filter((_,i)=>i!==position))}>이미지 삭제</button>}
            </figure>)}
          </div>}
          <ItemTools path={[...basePath,'stages']} index={index} count={game.stages.length} label="개발 단계"/>
          {editing && <button type="button" className="inline-add-item" disabled={evidence.length>=100} onClick={() =>
            update([...basePath,...path,'evidence'],[...evidence,{image:'',label:''}])}>{phase} 이미지 추가</button>}
        </div>
      </section>;
    })}
    <AddButton path={[...basePath,'stages']} count={game.stages.length} item={{phase:'단계', title:'새 개발 단계', decision:'', work:'', evidence:[]}}>+ 개발 단계 추가</AddButton>
    {(game.buildTitle || editing) && <details className="bunker-controls" open={editing}>
      <summary>{game.buildTitle || '추가 사례'}</summary>
      <InlineField path={[...basePath,'buildTitle']} label="제목" placeholder="비워 두면 표시하지 않습니다" value={game.buildTitle}/>
      <p><Field path={['buildDescription']} value={game.buildDescription} multiline/></p>
    </details>}
  </div>;
}

export default function AiGameScreen({content, gameIndex, gameCount, onMoved, Image}) {
  const {editing} = useContext(InlineContext);
  const [tab, setTab] = useState(0);
  const panel = useRef(null);
  const game = content;

  function activate(index) {
    if (index === tab) return;
    setTab(index);
    if (panel.current) panel.current.scrollTop = 0;
  }

  if (!game) return <div className="hud-empty">등록된 AI 게임이 없습니다.</div>;
  return <AiGamePath.Provider value={['aiGames',gameIndex]}><article className="screen ai-game-screen bunker-screen">
    {editing && <div className="edit-panel">
      <div className="edit-panel-fields">
        <InlineField path={['aiGames',gameIndex,'sidebarTitle']} label="왼쪽 메뉴 이름" value={game.sidebarTitle}/>
        <InlineField path={['aiGames',gameIndex,'introTab']} label="첫째 탭 이름" value={game.introTab}/>
        <InlineField path={['aiGames',gameIndex,'developmentTab']} label="둘째 탭 이름" value={game.developmentTab}/>
      </div>
      <ItemTools path={['aiGames']} index={gameIndex} count={gameCount} label="AI 게임" onMoved={onMoved}/>
    </div>}
    <div className="bunker-tabs" role="tablist" aria-label={game.title + ' 상세'}>
      {[game.introTab,game.developmentTab].map((label,index) => <button key={index} type="button" id={'bunker-tab-' + index}
        role="tab" aria-selected={index === tab} aria-controls="bunker-tab-content" tabIndex={index === tab ? 0 : -1}
        onPointerEnter={event => {if (event.pointerType === 'mouse' && !editing) activate(index)}}
        onClick={() => activate(index)} onKeyDown={event => {
          const next = event.key === 'Home' ? 0 : event.key === 'End' ? 1 :
            ['ArrowLeft', 'ArrowRight'].includes(event.key) ? 1 - index : null;
          if (next === null) return;
          event.preventDefault();
          activate(next);
          event.currentTarget.parentElement.children[next]?.focus();
        }}>{label}</button>)}
    </div>
    <div className="bunker-tab-content" ref={panel} role="tabpanel" id="bunker-tab-content" aria-labelledby={'bunker-tab-' + tab} tabIndex={0}>
      {tab === 0 ? <Overview game={game} Image={Image}/> : <Development game={game} Image={Image}/>}
    </div>
  </article></AiGamePath.Provider>;
}
