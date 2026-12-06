import React,{useRef,useState} from 'react';

export default function OnlineMusic({open,onClose}) {
  const [onlineQuery,setOnlineQuery]=useState('');
  const [onlineTracks,setOnlineTracks]=useState([]);
  const [onlineBusy,setOnlineBusy]=useState(false);
  const [onlineError,setOnlineError]=useState('');
  const [playingOnlineId,setPlayingOnlineId]=useState(null);
  const onlineAudio=useRef(null);

  async function searchOnline(query=onlineQuery){
    const term=query.trim();
    if(!term){setOnlineError('Enter a song, artist or genre to explore.');return;}
    setOnlineBusy(true);
    setOnlineError('');
    setOnlineTracks([]);
    try{
      const bases=[
        'https://discoveryprovider.audius.co/v1',
        'https://api.audius.co/v1'
      ];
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

  async function playOnline(track){
    if(!track?.id)return;
    const audioElement=onlineAudio.current;
    if(!audioElement)return;
    try{
      if(playingOnlineId===track.id&&!audioElement.paused){
        audioElement.pause();
        setPlayingOnlineId(null);
        return;
      }
      const base=track._audiusBase||'https://discoveryprovider.audius.co/v1';
      audioElement.pause();
      audioElement.src=`${base}/tracks/${encodeURIComponent(track.id)}/stream?app_name=isai_mazhai`;
      audioElement.load();
      await audioElement.play();
      setPlayingOnlineId(track.id);
      audioElement.onended=()=>setPlayingOnlineId(null);
      audioElement.onerror=()=>{
        setPlayingOnlineId(null);
        setOnlineError('This track could not be streamed. Try another track.');
      };
    }catch(error){
      setPlayingOnlineId(null);
      setOnlineError('Playback failed. This track may not be streamable in your region.');
    }
  }

  return <>
    <audio ref={onlineAudio} className="jam-online-audio" preload="none"/>
    {open&&<div className="im-online-overlay">
      <section className="im-online-page">
        <header className="im-online-header">
          <div>
            <span className="im-online-kicker">ISAI MAZHAI ? DISCOVER</span>
            <h2>Online Music</h2>
            <p>Explore independent music powered by Audius.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close Online Music">?</button>
        </header>
        <div className="im-online-searchbar">
          <span>?</span>
          <input
            value={onlineQuery}
            onChange={e=>setOnlineQuery(e.target.value)}
            onKeyDown={e=>{if(e.key==='Enter')searchOnline();}}
            placeholder="Search song, artist or genre..."
          />
          <button disabled={onlineBusy} onClick={()=>searchOnline()}>
            {onlineBusy?'Searching...':'Explore music ?'}
          </button>
        </div>
        {onlineError&&<div className="jam-online-error">{onlineError}</div>}
        <div className="im-online-results">
          {onlineTracks.map(track=>{
            const art=track.artwork?.['150x150']||track.artwork?.['480x480'];
            const duration=track.duration
              ?`${Math.floor(track.duration/60)}:${String(track.duration%60).padStart(2,'0')}`
              :'Online track';
            return <div className="jam-online-track" key={track.id}>
              {art?<img src={art} alt="" loading="lazy"/>:<div className="jam-search-art">?</div>}
              <div className="jam-search-info">
                <strong>{track.title||'Untitled track'}</strong>
                <small>{track.user?.name||'Audius artist'} ? {duration}</small>
              </div>
              <button title="Play or pause track" onClick={()=>playOnline(track)}>
                {playingOnlineId===track.id?'?':'?'}
              </button>
            </div>;
          })}
          {!onlineTracks.length&&!onlineBusy&&!onlineError&&
            <div className="jam-empty">
              <span>?</span>
              <strong>Find your next favourite</strong>
              <p>Try searching Tamil, lofi, electronic, jazz or an artist.</p>
            </div>
          }
          {onlineBusy&&<div className="im-online-loading">Searching Audius...</div>}
        </div>
        <footer className="im-online-footer">
          Powered by Audius ? Independent artists ? Preview only
          {playingOnlineId&&<span> ? Playing online</span>}
        </footer>
      </section>
    </div>}
  </>;
}
