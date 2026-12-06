import React, { useMemo } from 'react';
import { BarChart3, Calendar, Clock, Disc3, Heart, Music2, Play, Sparkles } from 'lucide-react';
import { EmptyState, TrackArtwork } from '../UiKit.jsx';
import { cleanTrackTitle } from '../utils/metadata.js';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function cleanReliableArtist(raw) {
  if (!raw || typeof raw !== 'string') return '';
  let s = raw
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, ' ')
    .replace(/\b(shorts?|official(\s*(video|audio|channel|music))?|vevo|topic|records?|music\s*channel|lyrics?)\b/gi, ' ')
    .replace(/[|•·#]+/g, ' ')
    .replace(/\s*-\s*$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!s || s.length < 2 || /^(unknown|various(\s+artists)?|isai\s*mazhai|youtube|track\s*\d*)$/i.test(s) || /^\d+$/.test(s)) {
    return '';
  }
  return s;
}

export default function WrappedStats({
  songs = [],
  historyItems = [],
  playlists = [],
  diaryEntries = [],
  onPlaySong,
  onOpenLibrary,
  onOpenOnlineMusic
}) {
  const stats = useMemo(() => {
    const activeSongs = songs.filter(s => !s.deleted_at);
    const totalPlaysFromLibrary = activeSongs.reduce((sum, s) => sum + (Number(s.play_count) || 0), 0);
    const totalPlays = Math.max(totalPlaysFromLibrary, historyItems.length);
    const favCount = activeSongs.filter(s => s.favorite).length;

    let totalSeconds = 0;
    const byId = new Map(activeSongs.map(s => [s.id, s]));
    activeSongs.forEach(s => {
      const plays = Number(s.play_count) || 0;
      const dur = Number(s.duration) || 0;
      if (plays > 0 && dur > 0) totalSeconds += plays * dur;
    });
    if (totalSeconds === 0 && historyItems.length > 0) {
      historyItems.forEach(h => {
        const dur = Number(h.duration) || Number(byId.get(h.id)?.duration) || 0;
        if (dur > 0) totalSeconds += dur;
      });
    }

    const songRankMap = new Map();
    activeSongs.forEach(s => {
      const plays = Number(s.play_count) || 0;
      if (plays > 0) songRankMap.set(s.id, { song: s, count: plays });
    });
    historyItems.forEach(h => {
      const matched = byId.get(h.id) || h;
      const prev = songRankMap.get(h.id);
      if (prev) prev.count = Math.max(prev.count, prev.count + 1);
      else songRankMap.set(h.id, { song: matched, count: 1 });
    });
    const topSongs = [...songRankMap.values()]
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);

    const artistMap = new Map();
    for (const { song, count } of songRankMap.values()) {
      const clean = cleanTrackTitle(song.title || song.filename, song.artist || '');
      const artistName = cleanReliableArtist(song.artist) || cleanReliableArtist(clean.artist);
      if (!artistName) continue;
      artistMap.set(artistName, (artistMap.get(artistName) || 0) + count);
    }
    const topArtists = [...artistMap.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);

    const dayBuckets = new Array(7).fill(0);
    historyItems.forEach(h => {
      if (!h.playedAt) return;
      const d = new Date(h.playedAt);
      if (!Number.isNaN(d.getTime())) dayBuckets[d.getDay()]++;
    });
    activeSongs.forEach(s => {
      if (!s.last_played_at) return;
      const d = new Date(s.last_played_at);
      if (!Number.isNaN(d.getTime())) dayBuckets[d.getDay()]++;
    });
    const maxDayHits = Math.max(...dayBuckets);
    const mostActiveDay = maxDayHits > 0 ? WEEKDAYS[dayBuckets.indexOf(maxDayHits)] : null;

    const sourceCounts = { personal: 0, global: 0, audius: 0, youtube: 0 };
    historyItems.forEach(h => {
      const src = h.source || (h.youtubeId ? 'youtube' : h.audiusId ? 'audius' : h._isPublic ? 'global' : 'personal');
      if (Object.prototype.hasOwnProperty.call(sourceCounts, src)) {
        sourceCounts[src]++;
      }
    });

    return {
      libraryCount: activeSongs.length,
      totalPlays,
      totalMinutes: Math.round(totalSeconds / 60),
      favCount,
      playlistCount: playlists.length,
      diaryCount: diaryEntries.length,
      mostActiveDay,
      dayTrend: WEEKDAYS.map((day, idx) => ({ day: day.slice(0, 3), count: dayBuckets[idx] })),
      topSongs,
      topArtists,
      sourceCounts
    };
  }, [songs, historyItems, playlists, diaryEntries]);

  const hasActivity = stats.totalPlays > 0 || stats.topSongs.length > 0;

  return (
    <div className="im-wrapped-page im-page-enter">
      <header className="im-wrapped-hero im-glass">
        <div>
          <p className="eyebrow">ISAI MAZHAI &middot; WRAPPED STATS</p>
          <h1>Your Listening Footprint</h1>
          <p className="im-home-sub">
            Real activity calculated strictly from your cloud library, playback counts, and session history.
          </p>
        </div>
        <div className="im-wrapped-hero-icon" aria-hidden="true">
          <Sparkles size={28} />
        </div>
      </header>

      {!hasActivity ? (
        <EmptyState
          icon={<BarChart3 size={34} />}
          title="No listening stats recorded yet"
          description="Play a few tracks from your library, Global Music, Audius, or YouTube and your real top songs, artists, and active days will appear here."
          actions={[
            { label: 'Go to Library', primary: true, onClick: onOpenLibrary },
            { label: 'Explore Online Music', onClick: onOpenOnlineMusic }
          ]}
        />
      ) : (
        <>
          <section className="im-wrapped-metrics">
            <div className="im-metric-card">
              <span className="im-metric-ico"><Play size={18} /></span>
              <b>{stats.totalPlays}</b>
              <small>Total Plays</small>
            </div>
            <div className="im-metric-card">
              <span className="im-metric-ico"><Clock size={18} /></span>
              <b>{stats.totalMinutes > 0 ? `${stats.totalMinutes} min` : `${stats.libraryCount} tracks`}</b>
              <small>{stats.totalMinutes > 0 ? 'Estimated Listen Time' : 'In Cloud Library'}</small>
            </div>
            <div className="im-metric-card">
              <span className="im-metric-ico"><Heart size={18} /></span>
              <b>{stats.favCount}</b>
              <small>Loved Tracks</small>
            </div>
            <div className="im-metric-card">
              <span className="im-metric-ico"><Calendar size={18} /></span>
              <b>{stats.mostActiveDay || 'Today'}</b>
              <small>Most Active Day</small>
            </div>
          </section>

          <div className="im-wrapped-cols">
            <section className="im-pref-card">
              <h3><Music2 size={16} /> Top Played Tracks</h3>
              <div className="im-wrapped-rank-list">
                {stats.topSongs.map(({ song, count }, idx) => {
                  const cleaned = cleanTrackTitle(song.title || song.filename, song.artist || '');
                  const subClean = cleanReliableArtist(cleaned.artist) || cleanTrackTitle(song.album || song.filename || '').album || 'Personal Library';
                  return (
                    <button
                      type="button"
                      key={`${song.id}-${idx}`}
                      className="im-wrapped-rank-row"
                      onClick={() => onPlaySong?.(song)}
                    >
                      <span className="im-rank-num">#{idx + 1}</span>
                      <TrackArtwork track={{ ...song, title: cleaned.title }} size={40} />
                      <span className="im-rank-meta">
                        <b>{cleaned.title}</b>
                        <small>{subClean}</small>
                      </span>
                      <span className="im-rank-count">{count} {count === 1 ? 'play' : 'plays'}</span>
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="im-pref-card im-wrapped-artists-card">
              <h3><Disc3 size={16} /> Top Artists</h3>
              {stats.topArtists.length >= 3 ? (
                <div className="im-wrapped-bars">
                  {stats.topArtists.map(([artist, plays]) => {
                    const max = stats.topArtists[0][1] || 1;
                    const pct = Math.max(12, Math.round((plays / max) * 100));
                    return (
                      <div key={artist} className="im-wrapped-bar-row">
                        <div className="im-wrapped-bar-label">
                          <b>{artist}</b>
                          <small>{plays} {plays === 1 ? 'play' : 'plays'}</small>
                        </div>
                        <div className="im-wrapped-bar-track">
                          <span style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <EmptyState
                  compact
                  title="Not enough artist data yet"
                  description="Add clean artist names using inline edit in Your Library (at least 3 artists) to unlock this breakdown."
                />
              )}

              <div className="im-wrapped-weekday-embed">
                <h4><Calendar size={14} /> Plays by weekday</h4>
                {(() => {
                  const maxDay = Math.max(1, ...stats.dayTrend.map(d => d.count));
                  return (
                    <div className="im-wrapped-trend-bars">
                      {stats.dayTrend.map(d => (
                        <div key={d.day} className="im-trend-col">
                          <span className="im-trend-val">{d.count}</span>
                          <div className="im-trend-track">
                            <span style={{ height: `${Math.max(8, Math.round((d.count / maxDay) * 100))}%` }} />
                          </div>
                          <small>{d.day}</small>
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </div>

              <div className="im-wrapped-summary-foot">
                <span>Playlists: <b>{stats.playlistCount}</b></span>
                <span>Diary memories: <b>{stats.diaryCount}</b></span>
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
