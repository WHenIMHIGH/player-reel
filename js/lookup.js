// Song lookup: search the iTunes catalogue by name and get title, artist, album, length and the cover.
// (Free, no account; the page asks itunes.apple.com directly.)

export async function searchSongs(query) {
  const q = new URLSearchParams({ term: query, entity: 'song', limit: '15' });
  const r = await fetch('https://itunes.apple.com/search?' + q);
  if (!r.ok) throw new Error(`the song search answered ${r.status}`);
  const d = await r.json();
  return (d.results || [])
    .filter((x) => x.kind === 'song' && x.trackName)
    .map((x) => ({
      title: x.trackName,
      artist: x.artistName || '',
      album: (x.collectionName || '').replace(/ - (Single|EP)$/i, ''),
      year: (x.releaseDate || '').slice(0, 4),
      duration: x.trackTimeMillis ? x.trackTimeMillis / 1000 : 0,
      thumb: x.artworkUrl100 || '',
      cover: (x.artworkUrl100 || '').replace(/\/\d+x\d+bb\.(jpg|png)$/, '/1400x1400bb.$1'),
    }));
}

export async function fetchCover(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`cover download failed (${r.status})`);
  return r.blob();
}
