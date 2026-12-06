import React,{useRef,useState} from 'react';

const decode=s=>String(s||'')
  .replace(/&#(\d+);/g,(_,n)=>String.fromCharCode(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi,(_,n)=>String.fromCharCode(parseInt(n,16)))
  .replace(/&quot;/g,'"')
  .replace(/&apos;/g,"'")
  .replace(/&lt;/g,'<')
  .replace(/&gt;/g,'>')
  .replace(/&amp;/g,'&');

const isShort=v=>/#shorts?\b/i.test(v.title||'')||(Number(v.durationSeconds)>0&&Number(v.durationSeconds)<75);

const PlayIcon=()=>(<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor"/></svg>);
const PauseIcon=()=>(<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor"/><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor"/></svg>);
const SaveIcon=()=>(<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M12 4v11m0 0l-4-4m4 4l4-4M5 19h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none"/></svg>);
const SearchIcon=()=>(<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="11" cy="11" r="6.5" stroke="currentColor" strokeWidth="2" fill="none"/><path d="M16 16l4.5 4.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg>);

export default function OnlineMusic({open,onClose,supabase,onPlayTrack,onPauseTrack}) {
  const [onlineQuery,setOnlineQuery]=useState('');
  const [source,setSource]=useState('youtube');
  const [kind,setKind]=useState('songs');
  const [onlineTracks,setOnlineTracks]=useState([]);
  const [youtubeVideos,setYoutubeVideos]=useState([]);
  const [youtubePlaylists,setYoutubePlaylists]=useState([]);
  const [onlineBusy,setOnlineBusy]=useState(false);
  const [onlineError,setOnlineError]=useState('');
  const [notice,setNotice]=useState('');
  const [playingOnlineId,setPlayingOnlineId]=useState(null);
  const [youtubeVideo,setYoutubeVideo]=useState(null);
const [youtubeDisplayMode,setYoutubeDisplayMode]=useState('audio');
  const [savingId,setSavingId]=useState(null);
  const [savedIds,setSavedIds]=useState([]);
  const onlineAudio=useRef(null);

  async function searchAudius(query=onlineQuery){
    const term=query.trim();
    if(!term){setOnlineError('Enter a song, artist or genre to explore.');return;}
    setOnlineBusy(true);
    setOnlineError('');
    setNotice('');
    setOnlineTracks([]);
    try{
      const bases=['https://discoveryprovider.audius.co/v1','https://api.audius.co/v1'];
      let tracks=null;
      let lastError=null;
      for(const base of bases){
        try{
          const url=`${base}/tracks/search?query=${encodeURIComponent(term)}&limit=24&app_name=isai_mazhai`;
          const response=await fetch(url,{headers:{Accept:'application/json'}});
          if(!response.ok)throw new Error(`Audius returned ${response.status}`);
          const json=await response.json();
          if(!Array.isArray(json.data))throw new Error('Unexpected Audius response');
          tracks=json.data.map(track=>({...track,_audiusBase:base}));
          break;
        }catch(error){lastError=error;}
      }
      if(!tracks)throw lastError||new Error('Audius is unavailable right now.');
      setOnlineTracks(tracks);
      if(!tracks.length)setOnlineError('No tracks found. Try another search.');
    }catch(error){
      setOnlineError(error.message||'Could not connect to Audius. Please try again.');
    }finally{
      setOnlineBusy(false);
    }
  }

  async function searchYouTube(kindArg=kind,query=onlineQuery){
    const term=query.trim();
    if(!term){setOnlineError('Enter a song, artist or movie name.');return;}
    if(!supabase){
      setOnlineError('Supabase is not connected. Please sign in and try again.');
      return;
    }
    const wantPlaylists=kindArg==='playlists';
    setOnlineBusy(true);
    setOnlineError('');
    setNotice('');
    if(wantPlaylists)setYoutubePlaylists([]); else setYoutubeVideos([]);
    try{
      const {data,error}=await supabase.functions.invoke('youtube-search',{
        body:{query:term,maxResults:24,type:wantPlaylists?'playlist':'video'}
      });
      if(error)throw error;
      if(data?.error)throw new Error(data.error);
      if(wantPlaylists){
        if(!Array.isArray(data?.playlists))throw new Error('Playlist search needs the updated youtube-search function. See the setup steps.');
        setYoutubePlaylists(data.playlists);
        if(!data.playlists.length)setOnlineError('No playlists found. Try another search.');
      }else{
        if(!Array.isArray(data?.videos))throw new Error('Unexpected YouTube search response.');
        const clean=data.videos.filter(v=>v.videoId&&!isShort(v));
        setYoutubeVideos(clean);
        if(!clean.length)setOnlineError('No songs found. Try another search.');
      }
    }catch(error){
      setOnlineError(error.message||'YouTube search failed. Please try again.');
    }finally{
      setOnlineBusy(false);
    }
  }

  function searchOnline(){
    if(source==='youtube'){
      setYoutubeVideos([]);
      setYoutubePlaylists([]);
      searchYouTube(kind);
    }else searchAudius();
  }

  function switchKind(next){
    setKind(next);
    setOnlineError('');
    const has=next==='songs'?youtubeVideos.length:youtubePlaylists.length;
    if(onlineQuery.trim()&&!has)searchYouTube(next);
  }

  async function playOnline(track){
    if(!track?.id)return;
    try{
      if(playingOnlineId===track.id){
        if(onPauseTrack)onPauseTrack();
        else if(onlineAudio.current)onlineAudio.current.pause();
        setPlayingOnlineId(null);
        return;
      }

      setYoutubeVideo(null);
      const base=track._audiusBase||'https://discoveryprovider.audius.co/v1';
      const streamUrl=`${base}/tracks/${encodeURIComponent(track.id)}/stream?app_name=isai_mazhai`;

      if(onPlayTrack){
        await onPlayTrack({
          id:`online-audius-${track.id}`,
          title:decode(track.title)||'Untitled track',
          artist:decode(track.user?.name)||'Audius artist',
          filename:`${decode(track.title)||'audius-track'}.mp3`,
          storage_path:streamUrl,
          _isOnline:true,
          _source:'Audius'
        });
      }else{
        const audioElement=onlineAudio.current;
        if(!audioElement)return;
        audioElement.pause();
        audioElement.src=streamUrl;
        audioElement.load();
        await audioElement.play();
      }

      setPlayingOnlineId(track.id);
    }catch(error){
      setPlayingOnlineId(null);
      setOnlineError('Playback failed. This track may not be streamable in your region.');
    }
  }

  function playYouTube(item){
    const isList=!!item?.playlistId;
    const id=isList?item.playlistId:item?.videoId;
    if(!id)return;
    if(isList?!/^[a-zA-Z0-9_-]{10,64}$/.test(id):!/^[a-zA-Z0-9_-]{11}$/.test(id))return;
    if(onlineAudio.current){
      onlineAudio.current.pause();
      onlineAudio.current.removeAttribute('src');
      onlineAudio.current.load();
    }
    setPlayingOnlineId(null);
    setYoutubeVideo(current=>current?.id===id?null:{id,isList,title:decode(item.title)});
  }

  async function saveAudius(track){
    if(!supabase){setOnlineError('Supabase is not connected.');return;}
    setSavingId(track.id);
    setOnlineError('');
    setNotice('');
    try{
      const {data:userData}=await supabase.auth.getUser();
      const uid=userData?.user?.id;
      if(!uid)throw new Error('Please sign in to save songs.');
      const base=track._audiusBase||'https://discoveryprovider.audius.co/v1';
      const res=await fetch(`${base}/tracks/${encodeURIComponent(track.id)}/stream?app_name=isai_mazhai`);
      if(!res.ok)throw new Error('Could not download this track.');
      const blob=await res.blob();
      const title=track.title||'Untitled track';
      const artist=track.user?.name||'Audius artist';
      const safe=(artist+' - '+title).replace(/[^a-zA-Z0-9 _.-]/g,'').trim().replace(/\s+/g,'_').slice(0,90)||('audius_'+track.id);
      const filename=safe+'.mp3';
      const path=`${uid}/${Date.now()}-${filename}`;
      const up=await supabase.storage.from('music').upload(path,blob,{contentType:blob.type||'audio/mpeg',upsert:false});
      if(up.error)throw up.error;
      const ins=await supabase.from('songs').insert({user_id:uid,title,artist,filename,storage_path:path});
      if(ins.error){
        await supabase.storage.from('music').remove([path]);
        throw ins.error;
      }
      setSavedIds(ids=>[...ids,track.id]);
      window.dispatchEvent(new Event('im-songs-changed'));
      setNotice('Saved to your library: '+title);
    }catch(error){
      setOnlineError('Save failed: '+(error.message||error));
    }finally{
      setSavingId(null);
    }
  }

  const youtubeList=kind==='songs'?youtubeVideos:youtubePlaylists;
  const nothingYet=source==='youtube'?!youtubeList.length:!onlineTracks.length;

  return <>
    <audio ref={onlineAudio} className="jam-online-audio" preload="none"/>

    {youtubeVideo&&
      <div className={`im-youtube-player ${youtubeDisplayMode === 'audio' ? 'is-audio' : 'is-video'} ${open?'is-open':'is-mini'}`}>
        <div className="im-youtube-player-heading">
<div className="im-youtube-mode-toggle">
<button type="button" onClick={()=>setYoutubeDisplayMode('audio')} aria-pressed={youtubeDisplayMode==='audio'}>Audio</button>
<button type="button" onClick={()=>setYoutubeDisplayMode('video')} aria-pressed={youtubeDisplayMode==='video'}>Video</button>
</div>
          <span>{youtubeVideo.title||'YouTube playback'}</span>
          <button type="button" onClick={()=>setYoutubeVideo(null)} aria-label="Stop YouTube playback">&times;</button>
        </div>
        <iframe
          key={youtubeVideo.id}
          src={youtubeVideo.isList
            ?`https://www.youtube.com/embed/videoseries?list=${youtubeVideo.id}&autoplay=1&playsinline=1&rel=0`
            :`https://www.youtube.com/embed/${youtubeVideo.id}?autoplay=1&playsinline=1&rel=0`}
          title={youtubeVideo.title||'YouTube music player'}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          referrerPolicy="strict-origin-when-cross-origin"
          allowFullScreen
        />
        {!open&&<button className="im-youtube-reopen" type="button" onClick={onClose}>Open Online Music</button>}
      </div>
    }

    {open&&<div className="im-online-overlay">
      <section className="im-online-page">
        <header className="im-online-header">
          <div>
            <span className="im-online-kicker">ISAI MAZHAI &middot; DISCOVER</span>
            <h2>Online Music</h2>
            <p>Discover Tamil songs, playlists and independent music.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close Online Music">&times;</button>
        </header>

        <div className="im-online-source-switch">
          <button type="button" className={source==='youtube'?'active':''} onClick={()=>{setSource('youtube');setOnlineError('');setNotice('');}}>
            YouTube Music
          </button>
          <button type="button" className={source==='audius'?'active':''} onClick={()=>{setSource('audius');setOnlineError('');setNotice('');}}>
            Audius
          </button>
        </div>

        {source==='youtube'&&<div className="im-online-kind">
          <button type="button" className={kind==='songs'?'active':''} onClick={()=>switchKind('songs')}>Songs</button>
          <button type="button" className={kind==='playlists'?'active':''} onClick={()=>switchKind('playlists')}>Playlists</button>
        </div>}

        <div className="im-online-searchbar">
          <span><SearchIcon/></span>
          <input
            value={onlineQuery}
            onChange={e=>setOnlineQuery(e.target.value)}
            onKeyDown={e=>{if(e.key==='Enter')searchOnline();}}
            placeholder={source==='youtube'?(kind==='songs'?'Search Tamil songs, movies or singers...':'Search playlists, jukeboxes or singers...'):'Search song, artist or genre...'}
          />
          <button disabled={onlineBusy} onClick={searchOnline}>
            {onlineBusy?'Searching...':'Search'}
          </button>
        </div>

        {onlineError&&<div className="jam-online-error">{onlineError}</div>}
        {notice&&<div className="im-online-notice">{notice}</div>}

        <div className="im-online-results">
          {source==='youtube'&&kind==='songs'&&youtubeVideos.map(video=>
            <div className={'jam-online-track'+(youtubeVideo?.id===video.videoId?' is-playing':'')} key={video.videoId}>
              {video.thumbnail
                ?<img src={video.thumbnail} alt="" loading="lazy"/>
                :<div className="jam-search-art"><PlayIcon/></div>}
              <div className="jam-search-info">
                <strong>{decode(video.title)||'Untitled video'}</strong>
                <small>{decode(video.channelTitle)||'YouTube'} &middot; Song</small>
              </div>
              <div className="im-online-actions">
                <button title="Play" onClick={()=>playYouTube(video)}>
                  {youtubeVideo?.id===video.videoId?<PauseIcon/>:<PlayIcon/>}
                </button>
              </div>
            </div>
          )}

          {source==='youtube'&&kind==='playlists'&&youtubePlaylists.map(list=>
            <div className={'jam-online-track'+(youtubeVideo?.id===list.playlistId?' is-playing':'')} key={list.playlistId}>
              {list.thumbnail
                ?<img src={list.thumbnail} alt="" loading="lazy"/>
                :<div className="jam-search-art"><PlayIcon/></div>}
              <div className="jam-search-info">
                <strong>{decode(list.title)||'Untitled playlist'}</strong>
                <small>{decode(list.channelTitle)||'YouTube'} &middot; Playlist</small>
              </div>
              <div className="im-online-actions">
                <button title="Play playlist" onClick={()=>playYouTube(list)}>
                  {youtubeVideo?.id===list.playlistId?<PauseIcon/>:<PlayIcon/>}
                </button>
              </div>
            </div>
          )}

          {source==='audius'&&onlineTracks.map(track=>{
            const art=track.artwork?.['150x150']||track.artwork?.['480x480'];
            const duration=track.duration
              ?`${Math.floor(track.duration/60)}:${String(track.duration%60).padStart(2,'0')}`
              :'Online track';
            const canSave=!!(track.is_downloadable||track.download?.is_downloadable);
            const saved=savedIds.includes(track.id);
            return <div className={'jam-online-track'+(playingOnlineId===track.id?' is-playing':'')} key={track.id}>
              {art?<img src={art} alt="" loading="lazy"/>:<div className="jam-search-art"><PlayIcon/></div>}
              <div className="jam-search-info">
                <strong>{decode(track.title)||'Untitled track'}</strong>
                <small>{decode(track.user?.name)||'Audius artist'} &middot; {duration}</small>
              </div>
              <div className="im-online-actions">
                <button className="im-online-save" disabled={!canSave||saved||savingId===track.id}
                  title={canSave?'Save to my library':'The artist has not allowed downloads'}
                  onClick={()=>saveAudius(track)}>
                  {saved?'Saved':savingId===track.id?'Saving...':canSave?<><SaveIcon/> Save</>:'Stream only'}
                </button>
                <button title="Play or pause track" onClick={()=>playOnline(track)}>
                  {playingOnlineId===track.id?<PauseIcon/>:<PlayIcon/>}
                </button>
              </div>
            </div>;
          })}

          {!onlineBusy&&!onlineError&&nothingYet&&
            <div className="jam-empty">
              <strong>Find your next favourite</strong>
              <p>{source==='youtube'
                ?(kind==='songs'?'Search Tamil songs, movie songs, albums or singers.':'Search jukeboxes, hit playlists or singers.')
                :'Try searching lofi, electronic, jazz or an artist.'}</p>
            </div>
          }

          {onlineBusy&&<div className="im-online-loading">Searching {source==='youtube'?'YouTube':'Audius'}...</div>}
        </div>

        <footer className="im-online-footer">
          {source==='youtube'?'YouTube \u00b7 Official embedded player \u00b7 Shorts hidden':'Powered by Audius \u00b7 Independent artists \u00b7 Save works only when the artist allows downloads'}
          {(playingOnlineId||youtubeVideo)&&<span> &middot; Playing online</span>}
        </footer>
      </section>
    </div>}
  </>;
}
