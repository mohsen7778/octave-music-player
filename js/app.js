// ========================================
// FILE: js/app.js
// ========================================

// ============================================================
// app.js — Octave Open-API Console Controller (100% Backendless)
// Multi-Source Search + Curated Radio + Synced Lyrics/Lingva +
// MusicBrainz/CritiqueBrainz/Chords Inspector + Local Files + Shortcuts
// ============================================================

let activePanel = 'queue';
let activeSearchSource = 'all';
let activeRadioSource = 'somafm';
let activeInspectTab = 'meta';
let activeVaultTab = 'saved';
let activeLyricLang = 'orig';
let currentLyricsState = { key: '', rawPlain: '', syncedLines: [] };

window.cleanArtistString = (artist) => {
    return (artist || '').replace(/ - Topic$/i, '').replace(/vevo$/i, '').trim();
};

window.getPrimaryArtist = (artist) => {
    const cleaned = window.cleanArtistString(artist);
    return (cleaned.split(/\s*(?:&|,|\bx\b|\bfeat\.?|\bft\.?|\bwith\b)\s*/i)[0] || cleaned).trim();
};

window.cleanTitleString = (title) => {
    return (title || '')
        .replace(/\(.*?official.*?\)|\[.*?official.*?\]|\(.*?lyric.*?\)|\[.*?lyric.*?\]/gi, '')
        .replace(/\b(?:ft\.?|feat\.?).*/gi, '')
        .trim();
};

async function fetchJsonSafe(url, timeoutMs = 4500) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
        const res = await fetch(url, { signal: ctrl.signal });
        clearTimeout(timer);
        if (res.ok) return await res.json();
    } catch (e) {
        clearTimeout(timer);
    }
    return null;
}

// ============================================================
// 1. UNIFIED SEARCH ENGINE (ORIGINAL PIPED/INVIDIOUS + ITUNES GUARANTEED FALLBACK)
// Single search path — finds 100% of mainstream & indie songs
// ============================================================

window.searchSessionId = 0;

let LIVE_SEARCH_ENDPOINTS = [
    { type: 'invidious', url: 'https://inv.nadeko.net' },
    { type: 'invidious', url: 'https://yewtu.be' },
    { type: 'invidious', url: 'https://invidious.nerdvpn.de' },
    { type: 'invidious', url: 'https://invidious.perennialte.ch' },
    { type: 'invidious', url: 'https://inv.tux.pizza' },
    { type: 'piped', url: 'https://api.piped.private.coffee' },
    { type: 'piped', url: 'https://pipedapi.kavin.rocks' },
    { type: 'piped', url: 'https://pipedapi.privacydev.net' },
    { type: 'piped', url: 'https://pipedapi.adminforge.de' }
];

const SAAVN_MIRRORS = [
    'https://saavn.dev',
    'https://saavn.sumit.co',
    'https://jiosaavn-api-privatecvc2.vercel.app'
];

// Auto-discover currently healthy HTTPS Invidious & Piped API nodes (cached 6h)
(async function hydrateHealthyNodes() {
    try {
        const cached = JSON.parse(localStorage.getItem('octave_healthy_nodes_v1') || 'null');
        if (cached && Array.isArray(cached.list) && cached.list.length > 0 && (Date.now() - cached.ts < 6 * 3600 * 1000)) {
            LIVE_SEARCH_ENDPOINTS = cached.list;
            return;
        }
    } catch (e) {}

    const discovered = [];
    try {
        const inv = await fetchJsonSafe('https://api.invidious.io/instances.json?sort_by=health', 4500);
        if (Array.isArray(inv)) {
            inv.forEach(entry => {
                const info = entry && entry[1];
                if (info && info.type === 'https' && info.api === true && info.uri) {
                    discovered.push({ type: 'invidious', url: info.uri.replace(/\/$/, '') });
                }
            });
        }
    } catch (e) {}

    try {
        const piped = await fetchJsonSafe('https://piped-instances.kavin.rocks/', 4500);
        if (Array.isArray(piped)) {
            piped.slice(0, 8).forEach(inst => {
                if (inst && inst.api_url && inst.api_url.startsWith('https://')) {
                    discovered.push({ type: 'piped', url: inst.api_url.replace(/\/$/, '') });
                }
            });
        }
    } catch (e) {}

    if (discovered.length > 0) {
        const seen = new Set();
        LIVE_SEARCH_ENDPOINTS = [...discovered.slice(0, 12), ...LIVE_SEARCH_ENDPOINTS].filter(ep => {
            if (seen.has(ep.url)) return false;
            seen.add(ep.url);
            return true;
        });
        try {
            localStorage.setItem('octave_healthy_nodes_v1', JSON.stringify({ ts: Date.now(), list: LIVE_SEARCH_ENDPOINTS }));
        } catch (e) {}
    }
})();

function decodeHtmlEntities(str) {
    if (!str) return '';
    const el = document.createElement('textarea');
    el.innerHTML = str;
    return el.value;
}

function normalizeDedupKey(title, author) {
    const t = String(title || '')
        .toLowerCase()
        .replace(/\(.*?\)|\[.*?\]/g, '')
        .replace(/\b(official|audio|video|lyric|lyrics|hd|4k|explicit|clean|single|version|remaster|remastered|feat\.?|ft\.?)\b/gi, '')
        .replace(/[^a-z0-9]/g, '');
    const a = window.getPrimaryArtist(author || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    return `${a}::${t}`;
}

function deduplicateTracks(tracks) {
    const map = new Map();
    for (const item of tracks) {
        if (!item || !item.title) continue;
        const key = normalizeDedupKey(item.title, item.author);
        if (!key || key === '::') continue;
        const score = (item.streamUrl ? 4 : 0) + (item.videoId ? 2 : 0) + (item.thumb ? 1 : 0);
        const existing = map.get(key);
        if (!existing || score > existing._score) {
            // Preserve videoId or thumb from previous copy if missing on winner
            const merged = existing
                ? { ...item, videoId: item.videoId || existing.videoId, streamUrl: item.streamUrl || existing.streamUrl, thumb: item.thumb || existing.thumb }
                : { ...item };
            merged._score = score;
            map.set(key, merged);
        }
    }
    return Array.from(map.values()).map(({ _score, ...clean }) => clean);
}

// Fast 320kbps Direct Audio Search via JioSaavn Open Mirrors (native CORS + Chrome BG <audio>!)
async function searchSaavnMirrors(query, limit = 12) {
    const tasks = SAAVN_MIRRORS.map(async (base) => {
        const d = await fetchJsonSafe(`${base}/api/search/songs?query=${encodeURIComponent(query)}&limit=${limit}`, 3500);
        const list = (d && d.data && (d.data.results || d.data)) || (d && d.results) || [];
        if (!Array.isArray(list) || list.length === 0) throw new Error('empty');

        const parsed = list.map(song => {
            const urls = Array.isArray(song.downloadUrl) ? song.downloadUrl : [];
            const best = urls[urls.length - 1] || urls[0];
            const streamUrl = (best && (best.url || best.link)) || null;
            const imgs = Array.isArray(song.image) ? song.image : [];
            const bestImg = imgs[imgs.length - 1] || imgs[0];
            const thumb = (bestImg && (bestImg.url || bestImg.link)) || '';
            const artistStr = (song.artists && Array.isArray(song.artists.primary))
                ? song.artists.primary.map(a => a.name).join(', ')
                : (song.primaryArtists || 'Artist');

            return {
                id: song.id ? `saavn_${song.id}` : undefined,
                videoId: null,
                streamUrl: streamUrl ? streamUrl.replace(/^http:/, 'https:') : null,
                title: decodeHtmlEntities(song.name || song.title || ''),
                author: decodeHtmlEntities(artistStr),
                album: decodeHtmlEntities((song.album && song.album.name) || ''),
                year: song.year ? String(song.year) : '',
                format: 'M4A',
                codec: '320 KBPS • DIRECT AUDIO',
                duration: parseInt(song.duration || 210, 10) || 210,
                thumb: thumb ? thumb.replace(/^http:/, 'https:') : '',
                source: 'OCTAVE'
            };
        }).filter(t => t.title && t.streamUrl);

        if (parsed.length > 0) return parsed;
        throw new Error('no_streams');
    });

    try {
        return await Promise.any(tasks);
    } catch (e) {
        return [];
    }
}

async function querySingleSearchNode(ep, query, limit) {
    const url = ep.type === 'piped'
        ? `${ep.url}/search?q=${encodeURIComponent(query)}&filter=music_songs`
        : `${ep.url}/api/v1/search?q=${encodeURIComponent(query)}&type=video&fields=videoId,title,author,videoThumbnails,lengthSeconds`;

    const d = await fetchJsonSafe(url, 3200);
    if (ep.type === 'piped' && d && Array.isArray(d.items) && d.items.length > 0) {
        const parsed = d.items.slice(0, limit).map(item => {
            const vid = item.url ? item.url.replace('/watch?v=', '').split('&')[0] : null;
            return {
                videoId: vid,
                title: item.title,
                author: window.cleanArtistString(item.uploaderName || item.uploader || 'Artist'),
                album: '',
                format: 'AUDIO',
                codec: 'DIRECT STREAM',
                duration: item.duration || 0,
                thumb: item.thumbnail || (vid ? `https://i.ytimg.com/vi/${vid}/hqdefault.jpg` : ''),
                source: 'OCTAVE'
            };
        }).filter(t => t.videoId);
        if (parsed.length > 0) return parsed;
    }

    if (ep.type === 'invidious' && Array.isArray(d) && d.length > 0) {
        const parsed = d
            .filter(item => item.videoId && (!item.lengthSeconds || item.lengthSeconds < 600))
            .slice(0, limit)
            .map(item => ({
                videoId: item.videoId,
                title: item.title,
                author: window.cleanArtistString(item.author || 'Artist'),
                album: '',
                format: 'AUDIO',
                codec: 'DIRECT STREAM',
                duration: item.lengthSeconds || 0,
                thumb: (item.videoThumbnails && item.videoThumbnails[0] && item.videoThumbnails[0].url)
                    || `https://i.ytimg.com/vi/${item.videoId}/hqdefault.jpg`,
                source: 'OCTAVE'
            }));
        if (parsed.length > 0) return parsed;
    }
    throw new Error('empty');
}

async function searchDirectNodes(query, limit = 15) {
    try {
        return await Promise.any(LIVE_SEARCH_ENDPOINTS.slice(0, 10).map(ep => querySingleSearchNode(ep, query, limit)));
    } catch (e) {
        return [];
    }
}

async function resolveVideoIdViaAllOrigins(ytSearchUrl) {
    const d = await fetchJsonSafe(`https://api.allorigins.win/get?url=${encodeURIComponent(ytSearchUrl)}`, 6000);
    const html = d && d.contents;
    if (typeof html === 'string') {
        const match = html.match(/"videoId":"([a-zA-Z0-9_-]{11})"/);
        if (match && match[1]) return match[1];
    }
    throw new Error('no_vid');
}

async function resolveVideoIdViaTextProxy(proxyUrl) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6000);
    try {
        const res = await fetch(proxyUrl, { signal: ctrl.signal });
        clearTimeout(timer);
        if (res.ok) {
            const html = await res.text();
            const match = html.match(/"videoId":"([a-zA-Z0-9_-]{11})"/);
            if (match && match[1]) return match[1];
        }
    } catch (e) {
        clearTimeout(timer);
    }
    throw new Error('no_vid');
}

// Bulletproof playback resolver: races Direct 320kbps Audio (Saavn) + Live Invidious/Piped + YT Proxies!
window.resolveVideoIdForTrack = async (track) => {
    if (!track) return null;
    if (track.streamUrl || track.videoId) return track.videoId || track.streamUrl;

    const cleanArtist = window.getPrimaryArtist(track.author || '');
    const cleanTitle = window.cleanTitleString(track.title || '');
    const baseQuery = `${cleanTitle} ${cleanArtist}`.trim();
    const ytQuery = `${cleanArtist} ${cleanTitle} official audio`.trim();
    const ytSearchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(ytQuery)}`;

    const attempts = [
        // 1. Direct 320kbps MP4 audio stream (plays immediately in Chrome background!)
        searchSaavnMirrors(baseQuery, 5).then(list => {
            const targetNorm = normalizeDedupKey(cleanTitle, '').replace(/^::/, '');
            const hit = list.find(s => normalizeDedupKey(s.title, '').includes(targetNorm) || targetNorm.includes(normalizeDedupKey(s.title, '').replace(/^::/, ''))) || list[0];
            if (hit && hit.streamUrl) return { streamUrl: hit.streamUrl, thumb: hit.thumb, duration: hit.duration };
            throw new Error('no_saavn');
        }),
        // 2. Live healthy Invidious & Piped videoId search
        ...LIVE_SEARCH_ENDPOINTS.slice(0, 8).map(ep =>
            querySingleSearchNode(ep, ytQuery, 2).then(list => {
                if (list && list[0] && list[0].videoId) return { videoId: list[0].videoId, thumb: list[0].thumb };
                throw new Error('empty');
            })
        ),
        // 3. CORS-proxied YouTube HTML videoId extraction
        resolveVideoIdViaAllOrigins(ytSearchUrl).then(videoId => ({ videoId })),
        resolveVideoIdViaTextProxy(`https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(ytSearchUrl)}`).then(videoId => ({ videoId })),
        resolveVideoIdViaTextProxy(`https://corsproxy.io/?url=${encodeURIComponent(ytSearchUrl)}`).then(videoId => ({ videoId }))
    ];

    try {
        const winner = await Promise.any(attempts);
        if (winner) {
            if (winner.streamUrl) {
                track.streamUrl = winner.streamUrl;
                track.streamExpiresAt = Date.now() + 6 * 3600 * 1000;
            }
            if (winner.videoId) track.videoId = winner.videoId;
            if (!track.thumb && winner.thumb) track.thumb = winner.thumb;
            if (!track.thumb && track.videoId) track.thumb = `https://i.ytimg.com/vi/${track.videoId}/hqdefault.jpg`;
            if (winner.duration && !track.duration) track.duration = winner.duration;
            return track.videoId || track.streamUrl;
        }
    } catch (e) {}

    return null;
};

// ONE unified deduplicated search: races Saavn Direct 320kbps + Live Invidious/Piped + iTunes!
window.performSearch = async (query) => {
    if (!query || !query.trim()) return [];
    const q = query.trim();
    const mySession = ++window.searchSessionId;

    const [saavnHits, nodeHits, itunesData] = await Promise.all([
        searchSaavnMirrors(q, 12),
        searchDirectNodes(q, 12),
        fetchJsonSafe(`https://itunes.apple.com/search?term=${encodeURIComponent(q)}&entity=song&limit=15`, 4000)
    ]);

    if (mySession !== window.searchSessionId) return [];

    const itunesHits = (itunesData && Array.isArray(itunesData.results))
        ? itunesData.results.map(item => ({
            videoId: null,
            streamUrl: null,
            title: item.trackName,
            author: item.artistName,
            album: item.collectionName || '',
            year: item.releaseDate ? item.releaseDate.slice(0, 4) : '',
            format: 'AUDIO',
            codec: 'STREAM',
            duration: item.trackTimeMillis ? Math.round(item.trackTimeMillis / 1000) : 210,
            thumb: item.artworkUrl100 ? item.artworkUrl100.replace('100x100bb', '500x500bb') : '',
            tags: item.primaryGenreName ? [item.primaryGenreName.toLowerCase()] : [],
            source: 'OCTAVE'
        }))
        : [];

    // Prioritize directly playable hits (Saavn 320kbps + Invidious/Piped videoIds) and deduplicate cleanly
    return deduplicateTracks([...saavnHits, ...nodeHits, ...itunesHits]).slice(0, 20);
};

function renderExplorerTrackList(container, items, emptyMsg) {
    if (!container) return;
    if (!items || items.length === 0) {
        container.innerHTML = `<div class="empty-readout mono-label">${window.escapeHTML(emptyMsg)}</div>`;
        return;
    }
    container.innerHTML = '';
    items.forEach(item => {
        const row = document.createElement('div');
        row.className = 'explorer-row';
        row.innerHTML = `
            <div class="explorer-main">
                <div class="explorer-title">${window.escapeHTML(item.title)}</div>
                <div class="explorer-sub">${window.escapeHTML(item.author)} • ${window.escapeHTML(item.source || 'OPEN')} • ${item.isRadio ? 'LIVE' : window.formatTime(item.duration || 0)}</div>
            </div>
            <div class="explorer-actions">
                <button type="button" class="pill-btn btn-exp-queue">+ Q</button>
                <button type="button" class="pill-btn btn-exp-play">PLAY</button>
            </div>
        `;
        row.querySelector('.explorer-main').addEventListener('click', () => window.playTrack(item));
        row.querySelector('.btn-exp-play').addEventListener('click', () => window.playTrack(item));
        row.querySelector('.btn-exp-queue').addEventListener('click', () => {
            window.OCTAVE.queue.push({ ...item });
            window.saveCache();
            window.renderQueue();
            window.setStatusBanner(`QUEUED // ${item.title}`);
        });
        container.appendChild(row);
    });
}

async function executeSearchUI() {
    const input = document.getElementById('search-input');
    const container = document.getElementById('search-results');
    if (!input || !container) return;
    const q = input.value.trim();
    if (!q) return;

    container.innerHTML = `<div class="empty-msg">Searching for "${window.escapeHTML(q)}"...</div>`;
    const results = await window.performSearch(q);
    renderExplorerTrackList(container, results, `No results found for "${q}".`);
}

// ============================================================
// 2. CURATED OPEN RADIO & SPOKEN WORD DIRECTORY
// SomaFM + NTS Live + KEXP Plays + Radio Browser + LibriVox
// ============================================================

async function loadRadioDirectory(source) {
    activeRadioSource = source;
    const container = document.getElementById('radio-results');
    if (!container) return;
    container.innerHTML = `<div class="empty-readout mono-label">QUERYING ${source.toUpperCase()} FEED...</div>`;

    let items = [];

    if (source === 'somafm') {
        const d = await fetchJsonSafe('https://somafm.com/channels.json', 4500);
        const channels = (d && d.channels) || [];
        items = channels.slice(0, 20).map(ch => ({
            id: `somafm_${ch.id}`,
            streamUrl: `https://ice1.somafm.com/${ch.id}-128-mp3`,
            title: ch.title,
            author: ch.lastPlaying || ch.genre || 'SomaFM Curated',
            album: 'SOMAFM // COMMERCIAL-FREE RADIO',
            year: 'LIVE',
            format: 'MP3',
            codec: '128 KBPS • SOMAFM ICECAST',
            duration: 0,
            isRadio: true,
            thumb: ch.largeimage || ch.image || '',
            source: 'SOMAFM'
        }));
    } else if (source === 'nts') {
        const d = await fetchJsonSafe('https://www.nts.live/api/v2/live', 4500);
        const chs = (d && d.results) || [];
        const streams = ['https://stream-relay-geo.ntslive.net/stream', 'https://stream-relay-geo.ntslive.net/stream2'];
        items = [0, 1].map(idx => {
            const now = chs[idx] && chs[idx].now;
            return {
                id: `nts_${idx + 1}`,
                streamUrl: streams[idx],
                title: (now && now.broadcast_title) || `NTS Channel ${idx + 1}`,
                author: `NTS RADIO // CHANNEL ${idx + 1}`,
                album: 'LONDON UNDERGROUND RADIO',
                year: 'LIVE',
                format: 'LIVE',
                codec: 'NTS LIVE STREAM',
                duration: 0,
                isRadio: true,
                source: 'NTS'
            };
        });
    } else if (source === 'kexp') {
        items.push({
            id: 'kexp_live',
            streamUrl: 'https://kexp-mp3-128.streamguys1.com/kexp128.mp3',
            title: 'KEXP 90.3 FM Seattle — Live Broadcast',
            author: 'KEXP Live DJs',
            album: 'HUMAN-CURATED RADIO',
            year: 'LIVE',
            format: 'LIVE',
            codec: '128 KBPS • KEXP LIVE',
            duration: 0,
            isRadio: true,
            source: 'KEXP LIVE'
        });
        const d = await fetchJsonSafe('https://api.kexp.org/v2/plays/?limit=15', 4500);
        const plays = (d && d.results) || [];
        plays.forEach(p => {
            if (p.song && p.artist) {
                items.push({
                    id: `kexp_${p.id}`,
                    videoId: null,
                    title: p.song,
                    author: p.artist,
                    album: p.album || 'KEXP RECENT PLAY',
                    year: p.release_date ? String(p.release_date).slice(0, 4) : '',
                    format: 'TRK',
                    codec: 'KEXP CURATED DISCOVERY',
                    duration: 230,
                    thumb: p.image_uri || '',
                    source: 'KEXP DJ'
                });
            }
        });
    } else if (source === 'radiobrowser') {
        const d = await fetchJsonSafe('https://de1.api.radio-browser.info/json/stations/bytag/electronic?limit=18&order=votes&reverse=true&hidebroken=true', 4500);
        if (Array.isArray(d)) {
            items = d.filter(s => s.url_resolved && s.url_resolved.startsWith('https://')).slice(0, 15).map(s => ({
                id: `rb_${s.stationuuid}`,
                streamUrl: s.url_resolved,
                title: s.name || 'Internet Radio',
                author: `${s.countrycode || 'INTL'} // ${s.tags || 'ELECTRONIC'}`,
                album: 'RADIO BROWSER OPEN DIRECTORY',
                year: 'LIVE',
                format: (s.codec || 'MP3').slice(0, 4),
                codec: `${s.bitrate || 128} KBPS • RADIO BROWSER`,
                duration: 0,
                isRadio: true,
                source: 'RADIO'
            }));
        }
    } else if (source === 'librivox') {
        const d = await fetchJsonSafe('https://librivox.org/api/feed/audiobooks/?format=json&limit=10&extended=1', 5000);
        const books = (d && d.books) || [];
        books.forEach(b => {
            const sec = (b.sections && b.sections[0]) || null;
            if (sec && sec.listen_url) {
                items.push({
                    id: `lv_${b.id}`,
                    streamUrl: sec.listen_url.replace(/^http:/, 'https:'),
                    title: `${b.title} — ${sec.title || 'Ch. 01'}`,
                    author: (b.authors && b.authors[0] ? `${b.authors[0].first_name} ${b.authors[0].last_name}`.trim() : 'Public Domain'),
                    album: 'LIBRIVOX PUBLIC DOMAIN',
                    year: 'PD',
                    format: 'MP3',
                    codec: 'SPOKEN WORD • LIBRIVOX',
                    duration: parseInt(sec.playtime || 600, 10) || 600,
                    source: 'LIBRIVOX'
                });
            }
        });
    }

    renderExplorerTrackList(container, items, `NO STREAMS AVAILABLE FROM ${source.toUpperCase()}.`);
}

// ============================================================
// 3. SYNCED LYRICS (LRCLIB + LYRICA + OVH) + LINGVA TRANSLATE
// ============================================================

function parseLRC(lrcText) {
    if (!lrcText) return [];
    const lines = [];
    const regex = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]\s*(.*)/;
    lrcText.split('\n').forEach(raw => {
        const m = raw.match(regex);
        if (m) {
            const min = parseInt(m[1], 10);
            const sec = parseInt(m[2], 10);
            const ms = m[3] ? parseInt(m[3].padEnd(3, '0'), 10) : 0;
            const text = (m[4] || '').trim();
            if (text) lines.push({ time: min * 60 + sec + ms / 1000, text });
        }
    });
    return lines;
}

async function translateViaLingva(text, targetLang) {
    if (!text || targetLang === 'orig') return text;
    const instances = ['https://lingva.ml', 'https://lingva.thedaviddelta.com', 'https://translate.plausibility.cloud'];
    const snippet = text.slice(0, 1600);
    for (const host of instances) {
        const res = await fetchJsonSafe(`${host}/api/v1/auto/${encodeURIComponent(targetLang)}/${encodeURIComponent(snippet)}`, 4000);
        if (res && res.translation) return res.translation;
    }
    return text;
}

async function renderLyricsForTrack(track, targetLang = activeLyricLang) {
    const container = document.getElementById('lyrics-results');
    if (!container || !track) return;

    const artist = window.getPrimaryArtist(track.author);
    const title = window.cleanTitleString(track.title);
    const cacheKey = `${artist.toLowerCase()}::${title.toLowerCase()}`;

    if (currentLyricsState.key !== cacheKey) {
        container.innerHTML = '<div class="empty-readout mono-label">QUERYING LRCLIB / LYRICA / LYRICS.OVH...</div>';
        let synced = '';
        let plain = '';

        const lrcSearch = await fetchJsonSafe(`https://lrclib.net/api/search?q=${encodeURIComponent(`${title} ${artist}`)}`, 3500);
        if (Array.isArray(lrcSearch) && lrcSearch[0]) {
            synced = lrcSearch[0].syncedLyrics || '';
            plain = lrcSearch[0].plainLyrics || '';
        }

        if (!synced && !plain) {
            const lyrica = await fetchJsonSafe(`https://wilooper-lyrica.hf.space/lyrics/?artist=${encodeURIComponent(artist)}&song=${encodeURIComponent(title)}`, 3500);
            if (lyrica && lyrica.data && lyrica.data.lyrics) plain = lyrica.data.lyrics;
        }

        if (!synced && !plain && artist) {
            const ovh = await fetchJsonSafe(`https://api.lyrics.ovh/v1/${encodeURIComponent(artist)}/${encodeURIComponent(title)}`, 3500);
            if (ovh && ovh.lyrics) plain = ovh.lyrics;
        }

        currentLyricsState = { key: cacheKey, rawPlain: plain, syncedLines: parseLRC(synced) };
    }

    if (currentLyricsState.syncedLines.length === 0 && !currentLyricsState.rawPlain) {
        container.innerHTML = '<div class="empty-readout mono-label">INSTRUMENTAL OR NO LYRICS INDEXED FOR THIS RECORDING.</div>';
        return;
    }

    if (targetLang !== 'orig') {
        container.innerHTML = `<div class="empty-readout mono-label">TRANSLATING VIA LINGVA [${targetLang.toUpperCase()}]...</div>`;
        const sourceText = currentLyricsState.rawPlain || currentLyricsState.syncedLines.map(l => l.text).join('\n');
        const translated = await translateViaLingva(sourceText, targetLang);
        container.innerHTML = `<div class="lyric-plain">${window.escapeHTML(translated)}</div>`;
        return;
    }

    if (currentLyricsState.syncedLines.length > 0) {
        container.innerHTML = '';
        currentLyricsState.syncedLines.forEach((line, idx) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'lyric-line';
            btn.dataset.lrcIdx = String(idx);
            btn.dataset.lrcTime = String(line.time);
            btn.textContent = line.text;
            btn.addEventListener('click', () => window.seekToTime(line.time));
            container.appendChild(btn);
        });
    } else {
        container.innerHTML = `<div class="lyric-plain">${window.escapeHTML(currentLyricsState.rawPlain)}</div>`;
    }
}

window.onTimecodeUpdate = (currentSec) => {
    if (activePanel !== 'lyrics' || activeLyricLang !== 'orig' || currentLyricsState.syncedLines.length === 0) return;
    let activeIdx = -1;
    for (let i = 0; i < currentLyricsState.syncedLines.length; i++) {
        if (currentSec >= currentLyricsState.syncedLines[i].time) activeIdx = i;
        else break;
    }
    const nodes = document.querySelectorAll('#lyrics-results .lyric-line');
    nodes.forEach((n, idx) => {
        const isCurr = idx === activeIdx;
        if (n.classList.contains('is-current') !== isCurr) {
            n.classList.toggle('is-current', isCurr);
            if (isCurr) n.scrollIntoView({ block: 'center', behavior: 'smooth' });
        }
    });
};

// ============================================================
// 4. DEEP INSPECTOR (MUSICBRAINZ + CRITIQUEBRAINZ + CHORDS + TASTE)
// ============================================================

async function renderInspectPanel() {
    const container = document.getElementById('inspect-results');
    const track = window.OCTAVE.queue[window.OCTAVE.currentIndex];
    if (!container || !track) return;

    if (activeInspectTab === 'meta') {
        container.innerHTML = '<div class="empty-readout mono-label">QUERYING MUSICBRAINZ + COVER ART ARCHIVE + CRITIQUEBRAINZ...</div>';
        const mb = window.fetchMusicBrainzBundle ? await window.fetchMusicBrainzBundle(track) : null;
        if (mb && mb.coverUrl && !track.thumb) {
            track.thumb = mb.coverUrl;
        }
        const tagsStr = (mb && mb.tags && mb.tags.length > 0) ? mb.tags.join(' / ').toUpperCase() : (track.tags || ['ELECTRONIC']).join(' / ').toUpperCase();
        const reviewsHtml = (mb && mb.reviews && mb.reviews.length > 0)
            ? mb.reviews.map(r => `<div style="margin-top:8px; padding-top:8px; border-top:1px solid var(--border-hairline);"><div class="mono-label">${window.escapeHTML(r.user)} // RATING ${r.rating || 'N/A'}</div><p class="inspect-copy" style="margin-top:4px;">${window.escapeHTML(r.text)}</p></div>`).join('')
            : '<p class="inspect-copy">No community CritiqueBrainz reviews indexed for this release group.</p>';

        container.innerHTML = `
            <div class="inspect-block">
                <div class="inspect-block-title mono-label">MUSICBRAINZ CANONICAL RECORD</div>
                <div class="inspect-kv-grid">
                    <div><div class="mono-label text-muted">RECORDING MBID</div><div class="mono-value">${window.escapeHTML((mb && mb.recordingMbid) ? mb.recordingMbid.slice(0, 18) : 'UNMAPPED')}</div></div>
                    <div><div class="mono-label text-muted">RELEASE YEAR</div><div class="mono-value">${window.escapeHTML((mb && mb.year) || track.year || 'N/A')}</div></div>
                    <div><div class="mono-label text-muted">RELEASE</div><div class="mono-value">${window.escapeHTML((mb && mb.album) || track.album || 'SINGLE')}</div></div>
                    <div><div class="mono-label text-muted">TAGS</div><div class="mono-value">${window.escapeHTML(tagsStr)}</div></div>
                </div>
            </div>
            <div class="inspect-block">
                <div class="inspect-block-title mono-label">WIKIPEDIA ARTIST DOSSIER</div>
                <p class="inspect-copy">${window.escapeHTML((mb && mb.wikiSummary) || `${track.author} — no Wikipedia extract resolved.`)}</p>
            </div>
            <div class="inspect-block">
                <div class="inspect-block-title mono-label">CRITIQUEBRAINZ COMMUNITY REVIEWS</div>
                ${reviewsHtml}
            </div>
        `;
    } else if (activeInspectTab === 'chords') {
        container.innerHTML = '<div class="empty-readout mono-label">RESOLVING HARMONIC KEY & CHORDS API...</div>';
        const feat = track.audioFeatures || { key: 0, mode: 0, tempo: 120 };
        const sig = window.formatKeySignature ? window.formatKeySignature(feat.key, feat.mode) : { label: 'C MIN', camelot: '5A' };
        const chords = window.fetchScaleChords ? await window.fetchScaleChords(feat.key, feat.mode) : [];
        const chordCells = chords.map(c => `
            <div class="chord-cell">
                <div class="mono-label text-muted">${window.escapeHTML(c.degree)}</div>
                <div class="mono-value" style="margin-top:4px;">${window.escapeHTML(c.symbol)}</div>
                <div class="mono-label" style="margin-top:4px;">${window.escapeHTML((c.notes || []).join(' - '))}</div>
            </div>
        `).join('');

        container.innerHTML = `
            <div class="inspect-block">
                <div class="inspect-block-title mono-label">HARMONIC DJ COMPATIBILITY</div>
                <div class="inspect-kv-grid">
                    <div><div class="mono-label text-muted">TONAL CENTER</div><div class="mono-value">${window.escapeHTML(sig.label)}</div></div>
                    <div><div class="mono-label text-muted">CAMELOT WHEEL</div><div class="mono-value">${window.escapeHTML(sig.camelot)}</div></div>
                    <div><div class="mono-label text-muted">TEMPO</div><div class="mono-value">${Math.round(feat.tempo || 120)} BPM</div></div>
                    <div><div class="mono-label text-muted">ACOUSTICNESS</div><div class="mono-value">${(feat.acousticness ?? 0.2).toFixed(2)}</div></div>
                </div>
            </div>
            <div class="inspect-block">
                <div class="inspect-block-title mono-label">PLAY-ALONG DIATONIC CHORDS (CHORDS.ALDAY.DEV)</div>
                <div class="chord-grid">${chordCells}</div>
            </div>
        `;
    } else {
        const tp = window.OCTAVE.tasteProfile || {};
        const topArtists = window.getTopTasteArtists ? window.getTopTasteArtists(6) : [];
        const topTags = window.getTopTasteTags ? window.getTopTasteTags(6) : [];
        const zones = Object.entries(window.OCTAVE.skipZones || {});
        const zoneRows = zones.length > 0
            ? zones.slice(0, 8).map(([k, v]) => `<div class="mono-label" style="margin-top:4px;">${window.escapeHTML(k)} — SKIPS:${v.skips} / COMP:${v.completes}</div>`).join('')
            : '<div class="mono-label">NO SKIP ZONES RECORDED YET.</div>';

        container.innerHTML = `
            <div class="inspect-block">
                <div class="inspect-block-title mono-label">LISTENER TASTE VECTOR (LOCAL)</div>
                <div class="inspect-kv-grid">
                    <div><div class="mono-label text-muted">TARGET ENERGY</div><div class="mono-value">${(tp.energy ?? 0.5).toFixed(2)}</div></div>
                    <div><div class="mono-label text-muted">TARGET VALENCE</div><div class="mono-value">${(tp.valence ?? 0.5).toFixed(2)}</div></div>
                    <div><div class="mono-label text-muted">TARGET TEMPO</div><div class="mono-value">${Math.round(tp.tempo || 120)} BPM</div></div>
                    <div><div class="mono-label text-muted">COMPLETIONS</div><div class="mono-value">${tp.totalCompleted || 0}</div></div>
                </div>
            </div>
            <div class="inspect-block">
                <div class="inspect-block-title mono-label">TASTE GRAPH TOP NODES</div>
                <div class="mono-label text-muted">ARTISTS</div>
                <p class="inspect-copy" style="margin-bottom:8px;">${window.escapeHTML(topArtists.join(', ') || 'Play tracks to train artist graph.')}</p>
                <div class="mono-label text-muted">TAGS</div>
                <p class="inspect-copy">${window.escapeHTML(topTags.join(', ') || 'electronic, idm, ambient')}</p>
            </div>
            <div class="inspect-block">
                <div class="inspect-block-title mono-label">FEATURE-SPACE SKIP ZONES</div>
                ${zoneRows}
            </div>
        `;
    }
}

// ============================================================
// SPOTIFY-STYLE ORANGE & WHITE UI LAYER OVERRIDES
// ============================================================

let activeSpotifyTab = 'home';
let activeNpDrawer = 'queue';

function renderExplorerTrackList(container, items, emptyMsg) {
    if (!container) return;
    if (!items || items.length === 0) {
        container.innerHTML = `<div class="empty-msg">${window.escapeHTML(emptyMsg)}</div>`;
        return;
    }
    container.innerHTML = '';
    items.forEach(item => {
        const row = document.createElement('div');
        row.className = 'track-row';
        row.innerHTML = `
            <div class="track-row-hit">
                <div class="track-thumb">${window.getTrackArtHTML ? window.getTrackArtHTML(item) : ''}</div>
                <div class="track-row-info">
                    <div class="track-row-title">${window.escapeHTML(item.title)}</div>
                    <div class="track-row-sub">${window.escapeHTML(item.author)} • ${window.escapeHTML(item.source || 'Open')}</div>
                </div>
            </div>
            <div class="track-row-right">
                <span class="track-dur">${item.isRadio ? 'LIVE' : window.formatTime(item.duration || 0)}</span>
                <button type="button" class="row-mini-btn btn-exp-queue">+ Queue</button>
            </div>
        `;
        row.querySelector('.track-row-hit').addEventListener('click', () => window.playTrack(item));
        row.querySelector('.btn-exp-queue').addEventListener('click', () => {
            window.OCTAVE.queue.push({ ...item });
            window.saveCache();
            window.renderQueue();
            window.setStatusBanner(`Added to queue: ${item.title}`);
        });
        container.appendChild(row);
    });
}

function buildMediaCard(track, onClick) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'media-card';
    card.innerHTML = `
        <div class="media-card-art">
            ${window.getTrackArtHTML ? window.getTrackArtHTML(track) : ''}
            <span class="media-card-play" aria-hidden="true">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>
            </span>
        </div>
        <div class="media-card-title">${window.escapeHTML(track.title)}</div>
        <div class="media-card-sub">${window.escapeHTML(track.author)}</div>
    `;
    card.addEventListener('click', onClick);
    return card;
}

window.renderHomeRails = () => {
    const featRail = document.getElementById('home-featured-rail');
    if (featRail) {
        featRail.innerHTML = '';
        (window.OCTAVE.queue || []).slice(0, 12).forEach((track, i) => {
            featRail.appendChild(buildMediaCard(track, () => window.playTrackByIndex(i, true)));
        });
    }

    const recentSec = document.getElementById('home-recent-section');
    const recentRail = document.getElementById('home-recent-rail');
    const recent = window.OCTAVE.recentPlayed || [];
    if (recentSec && recentRail) {
        if (recent.length > 0) {
            recentSec.hidden = false;
            recentRail.innerHTML = '';
            recent.slice(0, 12).forEach(track => {
                recentRail.appendChild(buildMediaCard(track, () => window.playTrack(track)));
            });
        } else {
            recentSec.hidden = true;
        }
    }
};

async function hydrateHomeRadioRail() {
    const rail = document.getElementById('home-radio-rail');
    if (!rail) return;
    const d = await fetchJsonSafe('https://somafm.com/channels.json', 4500);
    const channels = (d && d.channels) || [];
    if (channels.length === 0) {
        rail.innerHTML = '<div class="empty-msg">Tap Radio to browse live commercial-free stations.</div>';
        return;
    }
    rail.innerHTML = '';
    channels.slice(0, 10).forEach(ch => {
        const station = {
            id: `somafm_${ch.id}`,
            streamUrl: `https://ice1.somafm.com/${ch.id}-128-mp3`,
            title: ch.title,
            author: ch.genre || 'SomaFM Live',
            album: 'SomaFM Radio',
            year: 'LIVE',
            format: 'LIVE',
            codec: '128 KBPS • SOMAFM',
            duration: 0,
            isRadio: true,
            thumb: ch.largeimage || ch.image || '',
            source: 'SOMAFM'
        };
        rail.appendChild(buildMediaCard(station, () => window.playTrack(station)));
    });
}

function openFullPlayer(drawerTab) {
    const fp = document.getElementById('full-player');
    if (fp) {
        fp.classList.add('active');
        fp.setAttribute('aria-hidden', 'false');
    }
    if (drawerTab) switchNpDrawer(drawerTab);
}

function closeFullPlayer() {
    const fp = document.getElementById('full-player');
    if (fp) {
        fp.classList.remove('active');
        fp.setAttribute('aria-hidden', 'true');
    }
}

function switchTab(tab) {
    activeSpotifyTab = tab;
    document.querySelectorAll('[data-tab]').forEach(btn => {
        btn.classList.toggle('is-active', btn.getAttribute('data-tab') === tab);
    });
    document.querySelectorAll('.tab-view').forEach(view => {
        const match = view.id === `view-${tab}`;
        view.classList.toggle('is-active', match);
        view.hidden = !match;
    });
    const scroller = document.getElementById('main-scroll');
    if (scroller) scroller.scrollTop = 0;

    if (tab === 'home' && window.renderHomeRails) window.renderHomeRails();
    if (tab === 'radio') loadRadioDirectory(activeRadioSource);
    if (tab === 'library') window.renderVaultPanel();
}

function switchNpDrawer(name) {
    activeNpDrawer = name;
    if (typeof activePanel !== 'undefined') activePanel = name;
    document.querySelectorAll('[data-np-drawer]').forEach(btn => {
        btn.classList.toggle('is-active', btn.getAttribute('data-np-drawer') === name);
    });
    document.querySelectorAll('.np-drawer-pane').forEach(pane => {
        const match = pane.id === `np-pane-${name}`;
        pane.classList.toggle('is-active', match);
        pane.hidden = !match;
    });
    const curr = window.OCTAVE.queue[window.OCTAVE.currentIndex];
    if (name === 'lyrics' && curr) renderLyricsForTrack(curr, activeLyricLang);
    if (name === 'inspect') renderInspectPanel();
}

window.onTimecodeUpdate = (currentSec) => {
    if (activeNpDrawer !== 'lyrics' || activeLyricLang !== 'orig' || currentLyricsState.syncedLines.length === 0) return;
    let activeIdx = -1;
    for (let i = 0; i < currentLyricsState.syncedLines.length; i++) {
        if (currentSec >= currentLyricsState.syncedLines[i].time) activeIdx = i;
        else break;
    }
    const nodes = document.querySelectorAll('#lyrics-results .lyric-line');
    nodes.forEach((n, idx) => {
        const isCurr = idx === activeIdx;
        if (n.classList.contains('is-current') !== isCurr) {
            n.classList.toggle('is-current', isCurr);
            if (isCurr) n.scrollIntoView({ block: 'center', behavior: 'smooth' });
        }
    });
};

document.addEventListener('DOMContentLoaded', () => {
    // Compatibility styling for shared modal & inspector blocks in Spotify theme
    const compat = document.createElement('style');
    compat.textContent = `
        .inspect-block { background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.08); border-radius: 12px; padding: 14px; margin-bottom: 12px; }
        .inspect-block-title { font-size: 11px; font-weight: 800; letter-spacing: 0.08em; color: #ff6a2b; margin-bottom: 8px; }
        .inspect-kv-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
        .inspect-copy { font-size: 13px; line-height: 1.6; color: #b0b0bc; }
        .mono-label { font-size: 11px; color: #767684; text-transform: uppercase; letter-spacing: 0.06em; }
        .mono-value { font-size: 13px; font-weight: 700; color: #ffffff; margin-top: 2px; }
        .chord-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(92px, 1fr)); gap: 8px; margin-top: 8px; }
        .chord-cell { background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.08); border-radius: 10px; padding: 10px; text-align: center; }
        .empty-readout { padding: 20px 10px; text-align: center; color: #b0b0bc; font-size: 13px; }
        .search-field-wrap { display: flex; gap: 8px; }
        .filter-row { display: flex; flex-wrap: wrap; gap: 8px; }
        .mono-input { flex: 1; height: 40px; padding: 0 12px; border-radius: 10px; border: 1px solid rgba(255,255,255,0.12); background: #0d0d0f; color: #fff; font-family: inherit; font-size: 13px; outline: none; }
        .mono-input:focus { border-color: #f43e01; }
        .pill-btn { height: 36px; padding: 0 14px; border-radius: 999px; border: 1px solid rgba(255,255,255,0.14); background: rgba(255,255,255,0.08); color: #fff; font-family: inherit; font-size: 12px; font-weight: 700; cursor: pointer; }
        .pill-btn:hover { background: linear-gradient(135deg, #f43e01 0%, #ff6a2b 100%); border-color: transparent; }
    `;
    document.head.appendChild(compat);

    const hour = new Date().getHours();
    const greetEl = document.getElementById('greeting-title');
    if (greetEl) greetEl.textContent = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

    document.querySelectorAll('[data-tab]').forEach(btn => {
        btn.addEventListener('click', () => switchTab(btn.getAttribute('data-tab')));
    });

    document.getElementById('mini-open-full')?.addEventListener('click', () => openFullPlayer());
    document.getElementById('close-fp')?.addEventListener('click', closeFullPlayer);

    document.querySelectorAll('[data-np-drawer]').forEach(btn => {
        btn.addEventListener('click', () => switchNpDrawer(btn.getAttribute('data-np-drawer')));
    });

    document.getElementById('quick-liked')?.addEventListener('click', () => {
        activeVaultTab = 'saved';
        switchTab('library');
    });
    document.getElementById('quick-autodj')?.addEventListener('click', () => window.fetchAutoDjBatch?.());
    document.getElementById('quick-radio')?.addEventListener('click', () => switchTab('radio'));
    document.getElementById('quick-surprise')?.addEventListener('click', () => window.runSurpriseMe?.());
    document.getElementById('btn-open-queue-sheet')?.addEventListener('click', () => openFullPlayer('queue'));
    document.getElementById('btn-more-radio')?.addEventListener('click', () => switchTab('radio'));
    document.getElementById('btn-autodj-home')?.addEventListener('click', () => window.fetchAutoDjBatch?.());
    document.getElementById('sidebar-autodj')?.addEventListener('click', () => window.fetchAutoDjBatch?.());
    document.getElementById('sidebar-surprise')?.addEventListener('click', () => window.runSurpriseMe?.());
    document.getElementById('sidebar-local')?.addEventListener('click', () => document.getElementById('local-audio-input')?.click());

    window.onTrackChanged = (track) => {
        if (activeNpDrawer === 'lyrics') renderLyricsForTrack(track, activeLyricLang);
        if (activeNpDrawer === 'inspect') renderInspectPanel();
    };

    document.addEventListener('keydown', (e) => {
        const tag = (document.activeElement && document.activeElement.tagName || '').toLowerCase();
        if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
        if (e.key === 'Escape') closeFullPlayer();
        if (e.key === '/') {
            closeFullPlayer();
            switchTab('search');
        }
    });

    window.renderHomeRails();
    hydrateHomeRadioRail();
});

// ============================================================
// 5. VAULT & PLAYLIST MANAGER + MODALS
// ============================================================

window.renderVaultPanel = () => {
    const container = document.getElementById('vault-results');
    if (!container) return;

    if (activeVaultTab === 'saved') {
        const saved = Object.values(window.OCTAVE.liked || {});
        renderExplorerTrackList(container, saved, 'No liked songs yet. Tap the heart on any track to save it.');
        return;
    }

    if (activeVaultTab === 'taste') {
        const tp = window.OCTAVE.tasteProfile || {};
        const topArtists = window.getTopTasteArtists ? window.getTopTasteArtists(8) : [];
        const topTags = window.getTopTasteTags ? window.getTopTasteTags(8) : [];
        const zones = Object.entries(window.OCTAVE.skipZones || {});
        container.innerHTML = `
            <div class="info-card">
                <div class="info-card-title">Your Taste Profile</div>
                <div class="info-kv-grid">
                    <div><div class="info-k">Energy</div><div class="info-v">${(tp.energy ?? 0.5).toFixed(2)}</div></div>
                    <div><div class="info-k">Valence</div><div class="info-v">${(tp.valence ?? 0.5).toFixed(2)}</div></div>
                    <div><div class="info-k">Target BPM</div><div class="info-v">${Math.round(tp.tempo || 120)} BPM</div></div>
                    <div><div class="info-k">Completed</div><div class="info-v">${tp.totalCompleted || 0}</div></div>
                </div>
            </div>
            <div class="info-card">
                <div class="info-card-title">Taste Graph Nodes</div>
                <p class="info-copy"><strong>Artists:</strong> ${window.escapeHTML(topArtists.join(', ') || 'Play tracks to train your taste graph.')}</p>
                <p class="info-copy" style="margin-top:8px;"><strong>Genres:</strong> ${window.escapeHTML(topTags.join(', ') || 'electronic, idm, ambient')}</p>
                <p class="info-copy" style="margin-top:8px;"><strong>Skip Zones Learned:</strong> ${zones.length}</p>
            </div>
        `;
        return;
    }

    const plsAll = Object.entries(window.OCTAVE.playlists || {});
    if (plsAll.length === 0) {
        container.innerHTML = '<div class="empty-msg">No playlists yet. Tap "+ Playlist" or "YT Import" above.</div>';
        return;
    }
    container.innerHTML = '';
    plsAll.forEach(([name, tracks]) => {
        const row = document.createElement('div');
        row.className = 'track-row';
        row.innerHTML = `
            <div class="track-row-hit">
                <div class="track-thumb" style="display:flex;align-items:center;justify-content:center;background:var(--orange-grad);color:#fff;font-weight:800;">PL</div>
                <div class="track-row-info">
                    <div class="track-row-title">${window.escapeHTML(name)}</div>
                    <div class="track-row-sub">${tracks.length} tracks</div>
                </div>
            </div>
            <div class="track-row-right">
                <button type="button" class="row-mini-btn btn-pl-play">Play</button>
                <button type="button" class="row-mini-btn btn-pl-del">Delete</button>
            </div>
        `;
        const loadPl = () => {
            if (tracks.length === 0) return;
            window.OCTAVE.queue = tracks.map(t => ({ ...t }));
            window.saveCache();
            window.renderQueue();
            window.playTrackByIndex(0, true);
        };
        row.querySelector('.track-row-hit').addEventListener('click', loadPl);
        row.querySelector('.btn-pl-play').addEventListener('click', loadPl);
        row.querySelector('.btn-pl-del').addEventListener('click', () => {
            delete window.OCTAVE.playlists[name];
            window.saveCache();
            window.renderVaultPanel();
        });
        container.appendChild(row);
    });
    return;

    const pls = Object.entries(window.OCTAVE.playlists || {});
    if (pls.length === 0) {
        container.innerHTML = '<div class="empty-readout mono-label">NO PLAYLISTS CREATED. CLICK [+ NEW] OR [YT LIST].</div>';
        return;
    }
    container.innerHTML = '';
    pls.forEach(([name, tracks]) => {
        const row = document.createElement('div');
        row.className = 'explorer-row';
        row.innerHTML = `
            <div class="explorer-main">
                <div class="explorer-title">${window.escapeHTML(name)}</div>
                <div class="explorer-sub">${tracks.length} TRACKS</div>
            </div>
            <div class="explorer-actions">
                <button type="button" class="pill-btn btn-pl-play">LOAD</button>
                <button type="button" class="pill-btn btn-pl-del">DEL</button>
            </div>
        `;
        row.querySelector('.btn-pl-play').addEventListener('click', () => {
            if (tracks.length === 0) return;
            window.OCTAVE.queue = tracks.map(t => ({ ...t }));
            window.saveCache();
            window.renderQueue();
            window.playTrackByIndex(0, true);
            switchSidePanel('queue');
        });
        row.querySelector('.btn-pl-del').addEventListener('click', () => {
            delete window.OCTAVE.playlists[name];
            window.saveCache();
            window.renderVaultPanel();
        });
        container.appendChild(row);
    });
};

function openModal(title, bodyHtml, onMount) {
    const backdrop = document.getElementById('modal-backdrop');
    const titleEl = document.getElementById('modal-title');
    const bodyEl = document.getElementById('modal-body');
    if (!backdrop || !titleEl || !bodyEl) return;
    titleEl.textContent = title;
    bodyEl.innerHTML = bodyHtml;
    backdrop.hidden = false;
    if (onMount) onMount(bodyEl);
}

function closeModal() {
    const backdrop = document.getElementById('modal-backdrop');
    if (backdrop) backdrop.hidden = true;
}

function switchSidePanel(name) {
    activePanel = name;
    document.querySelectorAll('.mode-tabs [data-panel]').forEach(btn => {
        const match = btn.getAttribute('data-panel') === name;
        btn.classList.toggle('is-active', match);
        btn.setAttribute('aria-selected', String(match));
    });
    document.querySelectorAll('.side-panel').forEach(p => {
        const match = p.id === `panel-${name}`;
        p.classList.toggle('is-active', match);
        p.hidden = !match;
    });

    const curr = window.OCTAVE.queue[window.OCTAVE.currentIndex];
    if (name === 'radio') loadRadioDirectory(activeRadioSource);
    if (name === 'lyrics' && curr) renderLyricsForTrack(curr, activeLyricLang);
    if (name === 'inspect') renderInspectPanel();
    if (name === 'library') window.renderVaultPanel();
}

window.onTrackChanged = (track) => {
    if (activePanel === 'lyrics') renderLyricsForTrack(track, activeLyricLang);
    if (activePanel === 'inspect') renderInspectPanel();
};

// ============================================================
// 6. INITIALIZATION, LOCAL FILES & KEYBOARD SHORTCUTS
// ============================================================

document.addEventListener('DOMContentLoaded', () => {
    // Handle shared track URL parameters
    const params = new URLSearchParams(window.location.search);
    if (params.get('v') || params.get('t')) {
        const shared = {
            videoId: params.get('v') || null,
            title: params.get('t') || 'Shared Track',
            author: params.get('a') || 'Unknown Artist',
            thumb: params.get('th') || '',
            format: 'LINK',
            source: 'SHARED'
        };
        window.history.replaceState({}, document.title, window.location.pathname);
        window.playTrack(shared);
    }

    // Panel tab switching
    document.querySelectorAll('.mode-tabs [data-panel]').forEach(btn => {
        btn.addEventListener('click', () => switchSidePanel(btn.getAttribute('data-panel')));
    });

    // Search controls
    document.querySelectorAll('[data-search-src]').forEach(btn => {
        btn.addEventListener('click', () => {
            activeSearchSource = btn.getAttribute('data-search-src');
            document.querySelectorAll('[data-search-src]').forEach(b => b.classList.toggle('is-active', b === btn));
            executeSearchUI();
        });
    });
    document.getElementById('btn-search-go')?.addEventListener('click', executeSearchUI);
    document.getElementById('search-input')?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') executeSearchUI();
    });

    // Radio directory buttons
    document.querySelectorAll('[data-radio-src]').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('[data-radio-src]').forEach(b => b.classList.toggle('is-active', b === btn));
            loadRadioDirectory(btn.getAttribute('data-radio-src'));
        });
    });

    // Lyrics Lingva translation pills
    document.querySelectorAll('[data-lrc-lang]').forEach(btn => {
        btn.addEventListener('click', () => {
            activeLyricLang = btn.getAttribute('data-lrc-lang');
            document.querySelectorAll('[data-lrc-lang]').forEach(b => b.classList.toggle('is-active', b === btn));
            const curr = window.OCTAVE.queue[window.OCTAVE.currentIndex];
            if (curr) renderLyricsForTrack(curr, activeLyricLang);
        });
    });

    // Inspector sub-tabs
    document.querySelectorAll('[data-inspect-tab]').forEach(btn => {
        btn.addEventListener('click', () => {
            activeInspectTab = btn.getAttribute('data-inspect-tab');
            document.querySelectorAll('[data-inspect-tab]').forEach(b => b.classList.toggle('is-active', b === btn));
            renderInspectPanel();
        });
    });

    // Vault sub-tabs
    document.querySelectorAll('[data-vault-tab]').forEach(btn => {
        btn.addEventListener('click', () => {
            activeVaultTab = btn.getAttribute('data-vault-tab');
            document.querySelectorAll('[data-vault-tab]').forEach(b => b.classList.toggle('is-active', b === btn));
            window.renderVaultPanel();
        });
    });

    // Top bar actions
    document.getElementById('btn-surprise-me')?.addEventListener('click', () => {
        if (window.runSurpriseMe) window.runSurpriseMe();
    });
    document.getElementById('btn-autodj')?.addEventListener('click', () => {
        if (window.fetchAutoDjBatch) window.fetchAutoDjBatch();
    });

    // Local FLAC/MP3/WAV file loader (100% client-side offline Chrome BG playback)
    const localInput = document.getElementById('local-audio-input');
    document.getElementById('btn-local-files')?.addEventListener('click', () => localInput?.click());
    localInput?.addEventListener('change', (e) => {
        const files = Array.from(e.target.files || []);
        if (files.length === 0) return;
        const startIdx = window.OCTAVE.queue.length;
        files.forEach(file => {
            const ext = (file.name.split('.').pop() || 'AUD').toUpperCase().slice(0, 4);
            const cleanName = file.name.replace(/\.[^.]+$/, '');
            window.OCTAVE.queue.push({
                id: `local_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                streamUrl: URL.createObjectURL(file),
                isLocalBlob: true,
                title: cleanName,
                author: 'LOCAL DEVICE FILE',
                album: 'LOCAL STORAGE',
                year: 'LOCAL',
                format: ext,
                codec: `${ext} • LOCAL FILE DIRECT`,
                duration: 0,
                source: 'LOCAL'
            });
        });
        window.renderQueue();
        window.playTrackByIndex(startIdx, true);
        window.setStatusBanner(`LOCAL // LOADED ${files.length} AUDIO FILE(S)`);
        localInput.value = '';
    });

    // Share current track
    document.getElementById('btn-share-track')?.addEventListener('click', () => {
        const track = window.OCTAVE.queue[window.OCTAVE.currentIndex];
        if (!track) return;
        const url = new URL(window.location.origin + window.location.pathname);
        if (track.videoId) url.searchParams.set('v', track.videoId);
        url.searchParams.set('t', track.title);
        url.searchParams.set('a', track.author);
        navigator.clipboard?.writeText(url.toString())
            .then(() => window.setStatusBanner('SHARE // LINK COPIED TO CLIPBOARD'))
            .catch(() => window.setStatusBanner('SHARE // CLIPBOARD PERMISSION DENIED'));
    });

    // Sleep timer cycle
    const sleepStops = [0, 15, 30, 60];
    let sleepIdx = 0;
    document.getElementById('btn-sleep-timer')?.addEventListener('click', () => {
        sleepIdx = (sleepIdx + 1) % sleepStops.length;
        window.setSleepTimer(sleepStops[sleepIdx]);
    });

    // Add current track to playlist modal
    document.getElementById('btn-add-to-playlist')?.addEventListener('click', () => {
        const track = window.OCTAVE.queue[window.OCTAVE.currentIndex];
        if (!track) return;
        const names = Object.keys(window.OCTAVE.playlists || {});
        const listHtml = names.length > 0
            ? names.map(n => `<button type="button" class="pill-btn pl-pick" data-pl="${window.escapeHTML(n)}">${window.escapeHTML(n)}</button>`).join('')
            : '<div class="mono-label">NO PLAYLISTS YET — CREATE ONE BELOW.</div>';

        openModal('ADD TO PLAYLIST', `
            <div class="filter-row">${listHtml}</div>
            <div class="search-field-wrap">
                <input type="text" id="modal-pl-new" class="mono-input" placeholder="NEW PLAYLIST NAME">
                <button type="button" class="pill-btn" id="modal-pl-create">CREATE + ADD</button>
            </div>
        `, (body) => {
            body.querySelectorAll('.pl-pick').forEach(btn => {
                btn.addEventListener('click', () => {
                    const plName = btn.getAttribute('data-pl');
                    window.OCTAVE.playlists[plName].push({ ...track });
                    window.saveCache();
                    window.setStatusBanner(`PLAYLIST // ADDED TO ${plName}`);
                    closeModal();
                });
            });
            body.querySelector('#modal-pl-create')?.addEventListener('click', () => {
                const name = body.querySelector('#modal-pl-new').value.trim();
                if (!name) return;
                window.OCTAVE.playlists[name] = [{ ...track }];
                window.saveCache();
                window.setStatusBanner(`PLAYLIST // CREATED ${name}`);
                closeModal();
            });
        });
    });

    // Vault buttons
    document.getElementById('btn-new-playlist')?.addEventListener('click', () => {
        openModal('CREATE PLAYLIST', `
            <div class="search-field-wrap">
                <input type="text" id="new-pl-name" class="mono-input" placeholder="PLAYLIST TITLE">
                <button type="button" class="pill-btn" id="confirm-new-pl">CREATE</button>
            </div>
        `, (body) => {
            body.querySelector('#confirm-new-pl')?.addEventListener('click', () => {
                const name = body.querySelector('#new-pl-name').value.trim();
                if (name && !window.OCTAVE.playlists[name]) {
                    window.OCTAVE.playlists[name] = [];
                    window.saveCache();
                    window.renderVaultPanel();
                    closeModal();
                }
            });
        });
    });

    document.getElementById('btn-yt-import')?.addEventListener('click', () => {
        openModal('IMPORT YOUTUBE PLAYLIST', `
            <div class="mono-label">PASTE PUBLIC YOUTUBE PLAYLIST URL OR ID (PL...)</div>
            <div class="search-field-wrap">
                <input type="text" id="yt-pl-input" class="mono-input" placeholder="https://youtube.com/playlist?list=...">
                <button type="button" class="pill-btn" id="yt-pl-go">IMPORT</button>
            </div>
        `, (body) => {
            body.querySelector('#yt-pl-go')?.addEventListener('click', async () => {
                const raw = body.querySelector('#yt-pl-input').value.trim();
                let listId = '';
                try { listId = new URL(raw).searchParams.get('list') || ''; } catch (e) { if (raw.startsWith('PL')) listId = raw; }
                if (!listId) return;
                window.setStatusBanner('IMPORT // FETCHING PLAYLIST...');
                const nodes = window.INVIDIOUS || ['https://inv.nadeko.net', 'https://yewtu.be'];
                for (const base of nodes) {
                    const data = await fetchJsonSafe(`${base}/api/v1/playlists/${encodeURIComponent(listId)}`, 4500);
                    if (data && Array.isArray(data.videos) && data.videos.length > 0) {
                        const title = data.title || `YT ${listId.slice(0, 8)}`;
                        window.OCTAVE.playlists[title] = data.videos.map(v => ({
                            videoId: v.videoId,
                            title: v.title,
                            author: window.cleanArtistString(v.author || 'Artist'),
                            format: 'OPUS',
                            duration: v.lengthSeconds || 210,
                            thumb: `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
                            source: 'YT LIST'
                        }));
                        window.saveCache();
                        window.renderVaultPanel();
                        window.setStatusBanner(`IMPORT // ADDED ${data.videos.length} TRACKS`);
                        closeModal();
                        return;
                    }
                }
                window.setStatusBanner('IMPORT // FAILED TO REACH INVIDIOUS NODES');
            });
        });
    });

    document.getElementById('btn-export-vault')?.addEventListener('click', () => window.exportVault());
    document.getElementById('btn-import-vault')?.addEventListener('click', () => document.getElementById('import-vault-input')?.click());
    document.getElementById('import-vault-input')?.addEventListener('change', (e) => window.importVault(e));

    // System Modal
    document.getElementById('btn-vault-open')?.addEventListener('click', () => {
        openModal('OCTAVE // SYSTEM DIAGNOSTICS', `
            <div class="mono-label">KEYBOARD BINDINGS</div>
            <div class="inspect-kv-grid">
                <div class="mono-label">[SPACE] PLAY / PAUSE</div>
                <div class="mono-label">[J / L / ARROWS] SEEK +-5S</div>
                <div class="mono-label">[UP / DOWN] PREV / NEXT</div>
                <div class="mono-label">[M] MUTE • [/] SEARCH</div>
            </div>
            <div class="mono-label" style="padding-top:8px; border-top:1px solid var(--border-hairline);">BACKENDLESS OPEN ENGINE</div>
            <div class="filter-row">
                <button type="button" class="pill-btn" id="sys-export">EXPORT VAULT</button>
                <button type="button" class="pill-btn" id="sys-reset">HARD RESET</button>
            </div>
        `, (body) => {
            body.querySelector('#sys-export')?.addEventListener('click', () => window.exportVault());
            body.querySelector('#sys-reset')?.addEventListener('click', () => window.resetAppState());
        });
    });

    document.getElementById('modal-close')?.addEventListener('click', closeModal);
    document.getElementById('modal-backdrop')?.addEventListener('click', (e) => {
        if (e.target.id === 'modal-backdrop') closeModal();
    });

    // Global Keyboard Shortcuts
    document.addEventListener('keydown', (e) => {
        const tag = (document.activeElement && document.activeElement.tagName || '').toLowerCase();
        const isTyping = tag === 'input' || tag === 'textarea' || tag === 'select';
        if (e.key === 'Escape') { closeModal(); return; }
        if (isTyping) return;

        if (e.code === 'Space') { e.preventDefault(); window.togglePlay(); }
        else if (e.key === 'l' || e.key === 'L' || e.key === 'ArrowRight') { e.preventDefault(); window.seekByDelta(5); }
        else if (e.key === 'j' || e.key === 'J' || e.key === 'ArrowLeft') { e.preventDefault(); window.seekByDelta(-5); }
        else if (e.key === 'm' || e.key === 'M') { e.preventDefault(); window.toggleMute(); }
        else if (e.key === 'ArrowDown') { e.preventDefault(); window.skipNextManual(); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); window.playPrev(); }
        else if (e.key === '/') {
            e.preventDefault();
            switchSidePanel('search');
            setTimeout(() => document.getElementById('search-input')?.focus(), 20);
        }
    });
});
