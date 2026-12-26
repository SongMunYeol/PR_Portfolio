'use client';

import {useContext, useState} from 'react';
import {coversPerGenre, genreNames, getLibraryGenreIndices} from './genre-catalog';
import {InlineContext, EditableText} from './inline-edit';
import {ItemTools, AddButton} from './item-tools';

// Names decide whether a genre is listed, so a rename is applied only when the field is left.
function GenreManager({genres}) {
  const {update} = useContext(InlineContext);
  const shown = getLibraryGenreIndices(genres);
  return <section className="edit-panel" aria-label="장르 관리">
    {genres.map((genre, index) => <div className="edit-row" key={index + genre.name}>
      <label className="inline-field"><span>{String(index + 1).padStart(2, '0')}</span>
        <input aria-label={`장르 ${index + 1} 이름`} defaultValue={genre.name}
          onKeyDown={event => {if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.currentTarget.blur()}}
          onBlur={event => {const name = event.target.value.trim(); if (!name) event.target.value = genre.name; else if (name !== genre.name) update(['genres', index, 'name'], name)}}/>
      </label>
      <small>게임 {genre.games.length}개 · {shown.includes(index) ? '표시 중' : '표시 안 됨'}</small>
      <ItemTools path={['genres']} index={index} count={genres.length} label="장르" removable={!genreNames.includes(genre.name)}/>
    </div>)}
    <div className="edit-row"><AddButton path={['genres']} count={genres.length} item={{name:'새 장르', classification:'sub', description:'', games:[]}}>+ 장르 추가</AddButton>
      <small>위에서부터 8개 장르가 표시됩니다. FPS·RPG·ARPG·전략은 이름에 따라 표시되지 않습니다.</small></div>
  </section>;
}

export default function GenreExperience({genres, indices, pageIndex, Image, allGenres}) {
  const {editing, update, pendingUploads} = useContext(InlineContext);
  const [managing, setManaging] = useState(false), [expanded, setExpanded] = useState(null);

  return <section className="screen game-library-screen" key={pageIndex} aria-labelledby="game-library-title">
    <h2 id="game-library-title" className="kicker">GAME LIBRARY / {String(pageIndex + 1).padStart(2, '0')}</h2>
    {editing && <button type="button" className="inline-add-item" aria-expanded={managing} onClick={() => setManaging(value => !value)}>{managing ? '장르 관리 닫기' : '장르 관리'}</button>}
    {editing && managing && <GenreManager genres={allGenres}/>}
    <div className="game-library-grid">
      {indices.map(genreIndex => {
        const {name, games} = genres[genreIndex];
        const gamesPath = ['genres', genreIndex, 'games'];
        return <section className="game-genre-panel" key={genreIndex} aria-labelledby={`game-genre-${genreIndex}`}>
          <h3 id={`game-genre-${genreIndex}`}>{name}</h3>
          <div className="game-genre-collection">
            <div className="game-genre-header">
              <span>TITLES <b>{String(games.length).padStart(2, '0')}</b></span>
              {editing && <div className="game-cover-actions">
                <button type="button" disabled={pendingUploads > 0 || games.length >= 100} onClick={() => update(gamesPath, list => {
                  const newGame = {name:'새 게임', image:'', playTime:'', description:''};
                  return list.length < coversPerGenre ? [...list, newGame] : [newGame, ...list];
                })}>+ 게임 추가</button>
                {games.length > coversPerGenre && <button type="button" aria-expanded={expanded === genreIndex} onClick={() => setExpanded(value => value === genreIndex ? null : genreIndex)}>{expanded === genreIndex ? '접기' : '전체 게임 보기'}</button>}
              </div>}
            </div>
            <div className="game-cover-grid">
              {games.slice(0, editing && expanded === genreIndex ? undefined : coversPerGenre).map((game, index) => {
                const path = [...gamesPath, index];
                return <article className="game-cover-card" key={index}>
                  <div className="game-cover-frame"><Image path={[...path, 'image']} src={game.image} alt={`${game.name} 표지`}/></div>
                  {editing && <div className="game-cover-actions">
                    {game.image && <button type="button" disabled={pendingUploads > 0} onClick={() => update([...path, 'image'], '')}>표지 삭제</button>}
                    <ItemTools path={gamesPath} index={index} count={games.length} label="게임"/>
                    {index >= coversPerGenre && <span className="game-cover-hidden">공개 화면에는 앞의 {coversPerGenre}개만 표시</span>}
                  </div>}
                  <h4><EditableText multiline path={[...path, 'name']}>{game.name}</EditableText></h4>
                  {(editing || game.playTime?.trim()) && <div className="game-cover-note">
                    <EditableText multiline path={[...path, 'playTime']} label="플레이 기록" placeholder="예: 1000h">{game.playTime}</EditableText>
                  </div>}
                  {(editing || game.description?.trim()) && <div className="game-cover-note">
                    <EditableText multiline path={[...path, 'description']} label="게임 설명" placeholder="설명 입력 · Enter로 줄바꿈">{game.description}</EditableText>
                  </div>}
                </article>;
              })}
            </div>
            {!games.length && <p className="game-cover-empty">등록된 게임 없음</p>}
          </div>
        </section>;
      })}
    </div>
  </section>;
}
