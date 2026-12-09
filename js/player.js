// ========================================
// FILE: js/player.js
// ========================================

// ============================================================
// player.js — Octave Dual-Engine Chrome Background Audio Core
// Primary: Native HTML5 <audio> (Chrome Mobile & Desktop BG + MediaSession)
// Fallback: YouTube IFrame API + Precision 100ms Offline Clock
// ============================================================

window.escapeHTML = (str) => {
    if (!str) return '';
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
};

window.getSafeThumb = (track) => {
    if (!track) return '';
    if (track.thumb) return track.thumb;
    if (track.videoId) return `https://i.ytimg.com/vi/${track.videoId}/hqdefault.jpg`;
    return '';
};

const DEFAULT_CATALOG = [
    { id: 'cat_01', title: 'Articulation', author: 'Rival Consoles', album: 'Articulation', year: '2020', format: 'FLAC', codec: '24-BIT / 96KHZ FLAC', bitrate: '1912 KBPS • STEREO', duration: 345, tags: ['electronic', 'idm', 'modular'], audioFeatures: { tempo: 124, key: 0, mode: 0, energy: 0.72, valence: 0.44, danceability: 0.65, acousticness: 0.14 } },
    { id: 'cat_02', title: 'Emerald Rush', author: 'Jon Hopkins', album: 'Singularity', year: '2018', format: 'FLAC', codec: '24-BIT / 96KHZ FLAC', bitrate: '1844 KBPS • STEREO', duration: 336, tags: ['electronic', 'techno', 'ambient'], audioFeatures: { tempo: 120, key: 7, mode: 0, energy: 0.78, valence: 0.39, danceability: 0.61, acousticness: 0.18 } },
    { id: 'cat_03', title: 'LesAlpx', author: 'Floating Points', album: 'Crush', year: '2019', format: 'FLAC', codec: '24-BIT / 48KHZ FLAC', bitrate: '1620 KBPS • STEREO', duration: 281, tags: ['electronic', 'idm', 'breakbeat'], audioFeatures: { tempo: 132, key: 2, mode: 0, energy: 0.81, valence: 0.48, danceability: 0.74, acousticness: 0.08 } },
    { id: 'cat_04', title: 'Says', author: 'Nils Frahm', album: 'Spaces', year: '2013', format: 'FLAC', codec: '24-BIT / 96KHZ FLAC', bitrate: '1780 KBPS • STEREO', duration: 498, tags: ['ambient', 'modern classical', 'electronic'], audioFeatures: { tempo: 112, key: 9, mode: 0, energy: 0.46, valence: 0.35, danceability: 0.38, acousticness: 0.64 } },
    { id: 'cat_05', title: 'Repetition', author: 'Max Cooper', album: 'Yearning for the Infinite', year: '2019', format: 'FLAC', codec: '24-BIT / 48KHZ FLAC', bitrate: '1590 KBPS • STEREO', duration: 312, tags: ['electronic', 'idm', 'minimal'], audioFeatures: { tempo: 128, key: 5, mode: 0, energy: 0.75, valence: 0.42, danceability: 0.68, acousticness: 0.12 } },
    { id: 'cat_06', title: 'Utility', author: 'Barker', album: 'Utility', year: '2019', format: 'FLAC', codec: '24-BIT / 44.1KHZ FLAC', bitrate: '1485 KBPS • STEREO', duration: 296, tags: ['techno', 'dub techno', 'electronic'], audioFeatures: { tempo: 130, key: 4, mode: 0, energy: 0.64, valence: 0.51, danceability: 0.70, acousticness: 0.10 } },
    { id: 'cat_07', title: 'Fantas', author: 'Caterina Barbieri', album: 'Ecstatic Computation', year: '2019', format: 'FLAC', codec: '24-BIT / 96KHZ FLAC', bitrate: '1890 KBPS • STEREO', duration: 625, tags: ['modular', 'ambient', 'electronic'], audioFeatures: { tempo: 118, key: 11, mode: 0, energy: 0.58, valence: 0.47, danceability: 0.45, acousticness: 0.22 } },
    { id: 'cat_08', title: 'Winter Linn', author: 'Clark', album: 'Clark', year: '2014', format: 'FLAC', codec: '16-BIT / 44.1KHZ FLAC', bitrate: '1024 KBPS • STEREO', duration: 234, tags: ['idm', 'electronic', 'techno'], audioFeatures: { tempo: 126, key: 1, mode: 0, energy: 0.84, valence: 0.33, danceability: 0.67, acousticness: 0.06 } },
    { id: 'cat_09', title: 'Two Thousand and Seventeen', author: 'Four Tet', album: 'New Energy', year: '2017', format: 'FLAC', codec: '24-BIT / 44.1KHZ FLAC', bitrate: '1411 KBPS • STEREO', duration: 252, tags: ['electronic', 'ambient', 'downtempo'], audioFeatures: { tempo: 116, key: 7, mode: 1, energy: 0.52, valence: 0.62, danceability: 0.59, acousticness: 0.41 } },
    { id: 'cat_10', title: 'Roygbiv', author: 'Boards of Canada', album: 'Music Has the Right to Children', year: '1998', format: 'FLAC', codec: '16-BIT / 44.1KHZ FLAC', bitrate: '968 KBPS • STEREO', duration: 151, tags: ['idm', 'downtempo', 'ambient'], audioFeatures: { tempo: 84, key: 5, mode: 1, energy: 0.49, valence: 0.58, danceability: 0.54, acousticness: 0.36 } }
];

window.OCTAVE_IS_RESETTING = false;

window.OCTAVE = {
    queue: [],
    currentIndex: 0,
    isPlaying: false,
    liked: {},
    playlists: {},
    recentPlayed: [],
    playStats: {},
    sessionHistory: [],
    artistStats: {},
    tasteProfile: { energy: 0.62, valence: 0.46, danceability: 0.58, tempo: 120, acousticness: 0.22, instrumentalness: 0.5, totalCompleted: 0 },
    sessionVector: null,
    userWeights: { energy: 0.30, valence: 0.30, danceability: 0.20, tempo: 0.20 },
    skipZones: {},
    volume: 0.78,
    muted: false,
    shuffle: false,
    repeatMode: 'off', // off | all | one
    showCoverArt: true,
    engineMode: 'direct', // direct | iframe | simulated
    simTime: 0,
    trackStartTime: 0,
    isDraggingProgress: false,
    isTransitioning: false,
    completionLogged: false,
    earlySkipLogged: false,
    activeCanonicalTrack: null,
    sleepTimerEnd: 0
};

const PIPED_STREAM_NODES = [
    'https://pipedapi.kavin.rocks',
    'https://pipedapi.privacydev.net',
    'https://pipedapi.adminforge.de',
    'https://api.piped.private.coffee'
];

const INVIDIOUS_STREAM_NODES = [
    'https://inv.nadeko.net',
    'https://yewtu.be',
    'https://invidious.nerdvpn.de',
    'https://invidious.tiekoetter.com'
];

// ============================================================
// CACHE & PERSISTENCE
// ============================================================

window.saveCache = () => {
    if (window.OCTAVE_IS_RESETTING) return;
    try {
        const serializableQueue = window.OCTAVE.queue.slice(0, 120).filter(t => !t.isLocalBlob);
        localStorage.setItem('octave_data_v5', JSON.stringify({
            liked: window.OCTAVE.liked,
            playlists: window.OCTAVE.playlists,
            recentPlayed: window.OCTAVE.recentPlayed.slice(0, 50),
            playStats: window.OCTAVE.playStats,
            artistStats: window.OCTAVE.artistStats,
            tasteProfile: window.OCTAVE.tasteProfile,
            skipZones: window.OCTAVE.skipZones,
            userWeights: window.OCTAVE.userWeights,
            queue: serializableQueue,
            currentIndex: Math.min(window.OCTAVE.currentIndex, Math.max(0, serializableQueue.length - 1)),
            volume: window.OCTAVE.volume,
            shuffle: window.OCTAVE.shuffle,
            repeatMode: window.OCTAVE.repeatMode,
            showCoverArt: window.OCTAVE.showCoverArt
        }));
    } catch (e) {}
};

function loadCache() {
    try {
        const raw = localStorage.getItem('octave_data_v5') || localStorage.getItem('octave_data');
        if (raw) {
            const parsed = JSON.parse(raw);
            window.OCTAVE.liked = parsed.liked || {};
            window.OCTAVE.playlists = parsed.playlists || {};
            window.OCTAVE.recentPlayed = parsed.recentPlayed || [];
            window.OCTAVE.playStats = parsed.playStats || {};
            window.OCTAVE.artistStats = parsed.artistStats || {};
            if (parsed.tasteProfile) window.OCTAVE.tasteProfile = parsed.tasteProfile;
            if (parsed.skipZones) window.OCTAVE.skipZones = parsed.skipZones;
            if (parsed.userWeights) window.OCTAVE.userWeights = parsed.userWeights;
            if (Array.isArray(parsed.queue) && parsed.queue.length > 0) {
                window.OCTAVE.queue = parsed.queue;
                window.OCTAVE.currentIndex = Math.max(0, Math.min(parsed.currentIndex || 0, parsed.queue.length - 1));
            }
            if (typeof parsed.volume === 'number') window.OCTAVE.volume = Math.max(0, Math.min(1, parsed.volume));
            if (typeof parsed.shuffle === 'boolean') window.OCTAVE.shuffle = parsed.shuffle;
            if (parsed.repeatMode) window.OCTAVE.repeatMode = parsed.repeatMode;
            if (typeof parsed.showCoverArt === 'boolean') window.OCTAVE.showCoverArt = parsed.showCoverArt;
        }
    } catch (e) {}

    if (!Array.isArray(window.OCTAVE.queue) || window.OCTAVE.queue.length === 0) {
        window.OCTAVE.queue = DEFAULT_CATALOG.map(t => ({ ...t }));
        window.OCTAVE.currentIndex = 0;
    }
}
loadCache();

window.resetAppState = async () => {
    window.OCTAVE_IS_RESETTING = true;
    try {
        localStorage.clear();
        sessionStorage.clear();
        if ('caches' in window) {
            const keys = await caches.keys();
            await Promise.all(keys.map(k => caches.delete(k)));
        }
    } catch (e) {}
    location.reload();
};

window.exportVault = () => {
    window.saveCache();
    const data = localStorage.getItem('octave_data_v5') || '{}';
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'octave_vault.json';
    a.click();
    URL.revokeObjectURL(url);
};

window.importVault = (event) => {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
        try {
            const parsed = JSON.parse(e.target.result);
            if (parsed && (parsed.playlists || parsed.liked || parsed.queue)) {
                localStorage.setItem('octave_data_v5', e.target.result);
                location.reload();
            }
        } catch (err) {
            window.setStatusBanner('VAULT // INVALID JSON ARCHIVE');
        }
    };
    reader.readAsText(file);
};

// ============================================================
// FORMATTING & STATUS HELPERS
// ============================================================

window.formatTime = (seconds) => {
    if (!seconds || !isFinite(seconds) || seconds < 0) return '00:00';
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
};

window.setStatusBanner = (msg) => {
    const el = document.getElementById('status-banner');
    if (el) el.textContent = String(msg || '').toUpperCase();
};

function setEngineReadout(text) {
    const el = document.getElementById('engine-status-readout');
    if (el) el.textContent = text;
}

window.initTrackStats = (id) => {
    if (!id) return;
    if (!window.OCTAVE.playStats[id]) {
        window.OCTAVE.playStats[id] = { plays: 0, skips: 0, completes: 0, manual: 0 };
    }
};

// ============================================================
// AUDIO ELEMENT + CLIENT-SIDE WEB AUDIO TELEMETRY (CHROME BG)
// ============================================================

const audioEl = document.getElementById('octave-audio') || new Audio();
audioEl.removeAttribute('crossorigin');
audioEl.preload = 'auto';
audioEl.volume = window.OCTAVE.volume;

let loadedTrackKey = null;
let audioUnlocked = false;

// Unlock audio cleanly inside user gesture (NEVER bind createMediaElementSource so non-CORS streams never mute!)
function initWebAudioTelemetry() {
    if (audioUnlocked) return;
    audioUnlocked = true;
    try {
        if (!KEEP_ALIVE_AUDIO.src) KEEP_ALIVE_AUDIO.src = SILENT_KEEP_ALIVE_MP3;
        KEEP_ALIVE_AUDIO.play().catch(() => {});
    } catch (e) {}
}

document.addEventListener('click', initWebAudioTelemetry, { once: true });
document.addEventListener('touchstart', initWebAudioTelemetry, { once: true });

function sampleRealtimeEnergy() {
    return null;
}

// ============================================================
// DIRECT AUDIO STREAM RESOLVER (CHROME BACKGROUND READY)
// Priority: Existing Direct URL -> Piped Audio -> Invidious Audio -> Audius Match
// ============================================================

async function fetchJsonTimeout(url, ms = 4000) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), ms);
    try {
        const r = await fetch(url, { signal: ctrl.signal });
        clearTimeout(t);
        if (r.ok) return await r.json();
    } catch (e) {
        clearTimeout(t);
    }
    return null;
}

// Background keep-alive silent audio anchor (from original Brave/Chrome background engine)
const KEEP_ALIVE_AUDIO = new Audio();
KEEP_ALIVE_AUDIO.loop = true;
KEEP_ALIVE_AUDIO.volume = 0.01;
const SILENT_KEEP_ALIVE_MP3 = 'data:audio/mpeg;base64,SUQzBAAAAAAAI1RTU0UAAAAPAAADTGF2ZjU5LjI3LjEwMAAAAAAAAAAAAAAA//OEAAAAAAAAAAAAAAAAAAAAAAAASW5mbwAAAA8AAAAEAAABIAD+/v7+/v7+/v7+/v7+/v7+/v7+/v7+/v7+/v7+/v7+/v7+/v7+/v7+/v7+/v7+/v7+/v7+/v7+/v7+/v7+/v7+/v7+/v7+/v7+/v7+AAAAAExhdmM1OS4yNwAAAAAAAAAAAAAAAAQAAgPIAAAAAAAAAAABIQQAAAAAAAAAAAAAAAAAAAAAA//MUZAAAAAGkAAAAAAAAA0gAAAAATEFNRTMuMTAwA8gAAAAAAgAAAEH//MUZBAAAAGkAAAAAAAAA0gAAAAAA//MUZCQAAAGkAAAAAAAAA0gAAAAAA//MUZGQAAAGkAAAAAAAAA0gAAAAAA';

// Fast PARALLEL direct audio extractor for Chrome background native <audio> (never blocks playback!)
async function extractDirectAudioParallel(videoId) {
    if (!videoId) return null;
    const tasks = [
        ...PIPED_STREAM_NODES.map(async (base) => {
            const data = await fetchJsonTimeout(`${base}/streams/${encodeURIComponent(videoId)}`, 2800);
            if (data && Array.isArray(data.audioStreams) && data.audioStreams.length > 0) {
                const sorted = [...data.audioStreams].filter(s => s.url).sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));
                const pick = sorted.find(s => (s.mimeType || '').includes('mp4')) || sorted[0];
                if (pick && pick.url) return { url: pick.url, duration: data.duration || 0 };
            }
            throw new Error('empty');
        }),
        ...INVIDIOUS_STREAM_NODES.map(async (base) => {
            const data = await fetchJsonTimeout(`${base}/api/v1/videos/${encodeURIComponent(videoId)}?fields=adaptiveFormats,lengthSeconds`, 2800);
            if (data && Array.isArray(data.adaptiveFormats)) {
                const audioOnly = data.adaptiveFormats
                    .filter(f => f.url && (f.type || '').startsWith('audio/'))
                    .sort((a, b) => parseInt(b.bitrate || 0, 10) - parseInt(a.bitrate || 0, 10));
                if (audioOnly[0] && audioOnly[0].url) return { url: audioOnly[0].url, duration: data.lengthSeconds || 0 };
            }
            throw new Error('empty');
        })
    ];
    try {
        return await Promise.any(tasks);
    } catch (e) {
        return null;
    }
}

window.resolveDirectAudioStream = async (track) => {
    if (!track) return null;
    if (track.streamUrl && (!track.streamExpiresAt || Date.now() < track.streamExpiresAt)) {
        return track.streamUrl;
    }
    if (!track.videoId && !track.isRadio && typeof window.resolveVideoIdForTrack === 'function') {
        await window.resolveVideoIdForTrack(track);
        if (track.videoId) window.saveCache();
    }
    if (track.videoId) {
        const res = await extractDirectAudioParallel(track.videoId);
        if (res && res.url) {
            track.streamUrl = res.url;
            track.streamExpiresAt = Date.now() + 90 * 60 * 1000;
            if (res.duration && !track.duration) track.duration = res.duration;
            return track.streamUrl;
        }
    }
    return null;
};

// Pre-resolve the next track's direct stream so background Chrome auto-advance is instant
function preloadNextTrackStream() {
    const nextIdx = getNextIndex(false);
    if (nextIdx >= 0 && nextIdx < window.OCTAVE.queue.length) {
        const nextTrack = window.OCTAVE.queue[nextIdx];
        if (nextTrack && !nextTrack.streamUrl) {
            window.resolveDirectAudioStream(nextTrack).catch(() => {});
        }
    }
}

// ============================================================
// YOUTUBE IFRAME FALLBACK ENGINE (ONLY IF DIRECT EXTRACTION FAILS)
// ============================================================

let YTP = null;
let ytReadyResolve = null;
const ytReadyPromise = new Promise(r => { ytReadyResolve = r; });

(function loadYTApi() {
    if (document.querySelector('script[src*="youtube.com/iframe_api"]')) return;
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    document.head.appendChild(s);
})();

let playEnforcerTimer = null;
function startAutoplayEnforcer() {
    clearInterval(playEnforcerTimer);
    let attempts = 0;
    playEnforcerTimer = setInterval(() => {
        attempts++;
        if (!window.OCTAVE.isPlaying || window.OCTAVE.engineMode !== 'iframe' || attempts > 30) {
            clearInterval(playEnforcerTimer);
            return;
        }
        if (YTP && typeof YTP.getPlayerState === 'function') {
            if (YTP.getPlayerState() === YT.PlayerState.PLAYING) {
                clearInterval(playEnforcerTimer);
                return;
            }
            try { YTP.playVideo(); } catch (e) {}
        }
    }, 250);
}

window.onYouTubeIframeAPIReady = () => {
    const host = document.createElement('div');
    host.id = 'yt-fallback-host';
    host.style.cssText = 'position:fixed;width:200px;height:200px;left:-9999px;top:-9999px;opacity:0.01;pointer-events:none;z-index:-999;';
    document.body.appendChild(host);
    YTP = new YT.Player('yt-fallback-host', {
        height: '200',
        width: '200',
        playerVars: { autoplay: 1, controls: 0, playsinline: 1, enablejsapi: 1 },
        events: {
            onReady: (e) => {
                e.target.setVolume(Math.round(window.OCTAVE.volume * 100));
                if (ytReadyResolve) ytReadyResolve();
            },
            onStateChange: (e) => {
                if (window.OCTAVE.engineMode !== 'iframe') return;
                if (e.data === YT.PlayerState.PLAYING) {
                    window.OCTAVE.isPlaying = true;
                    window.OCTAVE.isTransitioning = false;
                    clearInterval(playEnforcerTimer);
                    if (KEEP_ALIVE_AUDIO.paused) {
                        if (!KEEP_ALIVE_AUDIO.src) KEEP_ALIVE_AUDIO.src = SILENT_KEEP_ALIVE_MP3;
                        KEEP_ALIVE_AUDIO.play().catch(() => {});
                    }
                    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing';
                    syncPlayButtonUI();
                } else if (e.data === YT.PlayerState.PAUSED) {
                    if (window.OCTAVE.isTransitioning) {
                        try { YTP.playVideo(); } catch (err) {}
                        return;
                    }
                    window.OCTAVE.isPlaying = false;
                    try { KEEP_ALIVE_AUDIO.pause(); } catch (err) {}
                    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused';
                    syncPlayButtonUI();
                } else if (e.data === YT.PlayerState.CUED || e.data === -1) {
                    if (window.OCTAVE.isPlaying || window.OCTAVE.isTransitioning) {
                        try { YTP.playVideo(); } catch (err) {}
                        startAutoplayEnforcer();
                    }
                } else if (e.data === YT.PlayerState.ENDED) {
                    handleTrackEnded();
                }
            }
        }
    });
};

// ============================================================
// MEDIA SESSION API (LOCK SCREEN & CHROME BACKGROUND CONTROLS)
// ============================================================

function svgToDataUrl(svgString) {
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgString);
}

function updateMediaSession(track) {
    if (!('mediaSession' in navigator) || !track) return;
    const thumb = window.getSafeThumb(track);
    const fallbackArt = window.generateSwissSleeveSVG ? svgToDataUrl(window.generateSwissSleeveSVG(track)) : '';
    const artSrc = thumb || fallbackArt;

    try {
        navigator.mediaSession.metadata = new MediaMetadata({
            title: track.title || 'Untitled',
            artist: track.author || 'Unknown Artist',
            album: track.album || 'OCTAVE',
            artwork: artSrc ? [
                { src: artSrc, sizes: '512x512', type: thumb ? 'image/jpeg' : 'image/svg+xml' }
            ] : []
        });
        navigator.mediaSession.playbackState = window.OCTAVE.isPlaying ? 'playing' : 'paused';

        navigator.mediaSession.setActionHandler('play', () => { if (!window.OCTAVE.isPlaying) window.togglePlay(); });
        navigator.mediaSession.setActionHandler('pause', () => { if (window.OCTAVE.isPlaying) window.togglePlay(); });
        navigator.mediaSession.setActionHandler('nexttrack', () => { window.skipNextManual(); });
        navigator.mediaSession.setActionHandler('previoustrack', () => { window.playPrev(); });
        navigator.mediaSession.setActionHandler('seekbackward', (d) => { window.seekByDelta(-(d.seekOffset || 5)); });
        navigator.mediaSession.setActionHandler('seekforward', (d) => { window.seekByDelta(d.seekOffset || 5); });
        navigator.mediaSession.setActionHandler('seekto', (d) => { if (typeof d.seekTime === 'number') window.seekToTime(d.seekTime); });
    } catch (e) {}
}

function syncMediaSessionPosition(current, total) {
    if (!('mediaSession' in navigator) || !navigator.mediaSession.setPositionState) return;
    if (!total || !isFinite(total) || total <= 0) return;
    try {
        navigator.mediaSession.setPositionState({
            duration: total,
            playbackRate: 1,
            position: Math.max(0, Math.min(current, total))
        });
    } catch (e) {}
}

// ============================================================
// LIFECYCLE & TASTE GRAPH SIGNALS
// ============================================================

window.onLifecycleTrackStart = async (track) => {
    if (!track) return;
    window.OCTAVE.completionLogged = false;
    window.OCTAVE.earlySkipLogged = false;
    window.OCTAVE.activeCanonicalTrack = track;

    if (window.updateArtistStats && track.author) {
        window.updateArtistStats(track.author, 'play');
    }

    if (!track.audioFeatures && window.resolveTrackToRbId) {
        const rbId = await window.resolveTrackToRbId(track);
        if (rbId) {
            track.rbId = rbId;
            if (window.resolveAudioFeaturesBatch) {
                const featMap = await window.resolveAudioFeaturesBatch([rbId]);
                if (featMap[rbId]) {
                    track.audioFeatures = featMap[rbId];
                    updateTelemetryUI(track);
                }
            }
        }
    }
};

window.checkLifecycleCompletion = (currentTime, totalDuration) => {
    if (window.OCTAVE.completionLogged || !totalDuration || totalDuration <= 0) return;
    if ((currentTime / totalDuration) >= 0.75 || currentTime >= 35) {
        window.OCTAVE.completionLogged = true;
        const track = window.OCTAVE.queue[window.OCTAVE.currentIndex];
        if (!track) return;
        const id = track.videoId || track.id || track.title;
        window.initTrackStats(id);
        window.OCTAVE.playStats[id].completes++;
        if (window.updateArtistStats && track.author) window.updateArtistStats(track.author, 'complete');
        if (window.updateTasteProfile && track.audioFeatures) {
            window.updateTasteProfile(track.audioFeatures, track.author);
        } else if (window.reinforceTasteGraph && track.author) {
            window.reinforceTasteGraph(track.author, track.audioFeatures, 1.0, track.tags || []);
        }
        window.saveCache();
    }
};

window.onLifecycleTrackSkip = () => {
    const listenedSec = (Date.now() - window.OCTAVE.trackStartTime) / 1000;
    if (listenedSec >= 15 || window.OCTAVE.earlySkipLogged) return;
    window.OCTAVE.earlySkipLogged = true;
    const track = window.OCTAVE.queue[window.OCTAVE.currentIndex];
    if (!track) return;
    const id = track.videoId || track.id || track.title;
    window.initTrackStats(id);
    window.OCTAVE.playStats[id].skips++;
    if (window.updateArtistStats && track.author) window.updateArtistStats(track.author, 'skip');
    if (window.recordZoneOutcome && track.audioFeatures) window.recordZoneOutcome(track.audioFeatures, true);
    if (window.penalizeTasteGraph && track.author) window.penalizeTasteGraph(track.author, track.audioFeatures, 1.2, track.tags || []);
    window.saveCache();
};

// ============================================================
// CORE TRANSPORT ENGINE (100MS PRECISION TICK)
// ============================================================

function getCurrentTimeAndDuration() {
    const track = window.OCTAVE.queue[window.OCTAVE.currentIndex];
    const fallbackDur = (track && track.duration) || 240;

    if (window.OCTAVE.engineMode === 'direct') {
        const d = isFinite(audioEl.duration) && audioEl.duration > 0 ? audioEl.duration : (track && track.isRadio ? 0 : fallbackDur);
        return { current: audioEl.currentTime || 0, total: d };
    }
    if (window.OCTAVE.engineMode === 'iframe' && YTP && typeof YTP.getCurrentTime === 'function') {
        const d = YTP.getDuration() || fallbackDur;
        return { current: YTP.getCurrentTime() || 0, total: d };
    }
    return { current: window.OCTAVE.simTime || 0, total: fallbackDur };
}

function updateProgressUI(current, total) {
    const track = window.OCTAVE.queue[window.OCTAVE.currentIndex];
    const isLive = track && track.isRadio && (!total || !isFinite(total));
    const pct = (!isLive && total > 0) ? Math.max(0, Math.min(100, (current / total) * 100)) : 0;
    const currStr = window.formatTime(current);
    const totStr = isLive ? 'LIVE' : window.formatTime(total);

    const fill = document.getElementById('scrubber-fill');
    const thumb = document.getElementById('scrubber-thumb');
    const trackEl = document.getElementById('scrubber-track');
    const miniFill = document.getElementById('mini-progress-fill');
    const deskFill = document.getElementById('desk-scrub-fill');
    const deskKnob = document.getElementById('desk-scrub-knob');

    if (fill) fill.style.width = `${pct}%`;
    if (thumb) thumb.style.left = `${pct}%`;
    if (miniFill) miniFill.style.width = `${pct}%`;
    if (deskFill) deskFill.style.width = `${pct}%`;
    if (deskKnob) deskKnob.style.left = `${pct}%`;
    if (trackEl) trackEl.setAttribute('aria-valuenow', String(Math.round(pct)));

    const timeCurr = document.getElementById('time-current');
    const timeTot = document.getElementById('time-total');
    const deskCurr = document.getElementById('desk-time-curr');
    const deskTot = document.getElementById('desk-time-tot');
    if (timeCurr) timeCurr.textContent = currStr;
    if (timeTot) timeTot.textContent = totStr;
    if (deskCurr) deskCurr.textContent = currStr;
    if (deskTot) deskTot.textContent = totStr;

    if (typeof window.onTimecodeUpdate === 'function') {
        window.onTimecodeUpdate(current);
    }
}

let tickInterval = null;
function startPrecisionClock() {
    clearInterval(tickInterval);
    tickInterval = setInterval(() => {
        if (window.OCTAVE.sleepTimerEnd > 0 && Date.now() >= window.OCTAVE.sleepTimerEnd) {
            window.setSleepTimer(0);
            if (window.OCTAVE.isPlaying) window.togglePlay();
            window.setStatusBanner('SLEEP TIMER // PLAYBACK HALTED');
            return;
        }

        if (!window.OCTAVE.isPlaying || window.OCTAVE.isDraggingProgress) return;

        if (window.OCTAVE.engineMode === 'simulated') {
            window.OCTAVE.simTime += 0.1;
        }

        const { current, total } = getCurrentTimeAndDuration();
        updateProgressUI(current, total);

        if (total > 0) {
            window.checkLifecycleCompletion(current, total);
            if (window.OCTAVE.engineMode === 'simulated' && current >= total) {
                handleTrackEnded();
                return;
            }
            if (window.OCTAVE.engineMode === 'iframe' && total > 5 && current >= total - 0.6 && !window.OCTAVE.isTransitioning) {
                handleTrackEnded();
                return;
            }
        }

        const liveEnergy = sampleRealtimeEnergy();
        if (liveEnergy !== null) {
            const el = document.getElementById('tel-energy');
            if (el) el.textContent = liveEnergy.toFixed(2);
        }
    }, 100);
}
startPrecisionClock();

audioEl.addEventListener('ended', () => {
    if (window.OCTAVE.engineMode === 'direct') handleTrackEnded();
});

audioEl.addEventListener('play', () => {
    if (window.OCTAVE.engineMode === 'direct') {
        window.OCTAVE.isPlaying = true;
        window.OCTAVE.isTransitioning = false;
        syncPlayButtonUI();
        if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing';
    }
});

audioEl.addEventListener('pause', () => {
    if (window.OCTAVE.engineMode === 'direct' && !window.OCTAVE.isTransitioning) {
        window.OCTAVE.isPlaying = false;
        syncPlayButtonUI();
        if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused';
    }
});

audioEl.addEventListener('loadedmetadata', () => {
    if (window.OCTAVE.engineMode === 'direct' && isFinite(audioEl.duration) && audioEl.duration > 0) {
        const track = window.OCTAVE.queue[window.OCTAVE.currentIndex];
        if (track && !track.isRadio) track.duration = Math.round(audioEl.duration);
        syncMediaSessionPosition(audioEl.currentTime, audioEl.duration);
        window.renderQueue();
    }
});

audioEl.addEventListener('error', () => {
    if (window.OCTAVE.engineMode !== 'direct' || !window.OCTAVE.isPlaying) return;
    const track = window.OCTAVE.queue[window.OCTAVE.currentIndex];
    if (track && track.videoId) {
        engageIframeFallback(track);
    } else {
        engageSimulatedClock(track);
    }
});

async function engageIframeFallback(track) {
    window.OCTAVE.engineMode = 'iframe';
    setEngineReadout('AUDIO ENGINE • PLAYBACK ACTIVE');
    try { audioEl.pause(); } catch (e) {}

    if (KEEP_ALIVE_AUDIO.paused) {
        if (!KEEP_ALIVE_AUDIO.src) KEEP_ALIVE_AUDIO.src = SILENT_KEEP_ALIVE_MP3;
        KEEP_ALIVE_AUDIO.play().catch(() => {});
    }

    try {
        await Promise.race([ytReadyPromise, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 6000))]);
        if (YTP && track && track.videoId) {
            YTP.setVolume(window.OCTAVE.muted ? 0 : Math.round(window.OCTAVE.volume * 100));
            YTP.loadVideoById({ videoId: track.videoId, startSeconds: 0 });
            YTP.playVideo();
            startAutoplayEnforcer();
            window.OCTAVE.isPlaying = true;
            window.OCTAVE.isTransitioning = false;
            syncPlayButtonUI();
            window.setStatusBanner(`Playing: ${track.author} — ${track.title}`);
            return;
        }
    } catch (e) {}

    window.OCTAVE.isPlaying = false;
    window.OCTAVE.isTransitioning = false;
    syncPlayButtonUI();
    window.setStatusBanner(`Could not load audio stream for "${(track && track.title) || 'track'}"`);
}

function engageSimulatedClock(track) {
    window.OCTAVE.isPlaying = false;
    window.OCTAVE.isTransitioning = false;
    syncPlayButtonUI();
    window.setStatusBanner(`Stream unavailable for "${(track && track.title) || 'track'}"`);
}

function getNextIndex(respectRepeat = true) {
    const q = window.OCTAVE.queue;
    if (!q || q.length === 0) return -1;
    if (respectRepeat && window.OCTAVE.repeatMode === 'one') return window.OCTAVE.currentIndex;
    if (window.OCTAVE.shuffle && q.length > 1) {
        let pick = window.OCTAVE.currentIndex;
        while (pick === window.OCTAVE.currentIndex) {
            pick = Math.floor(Math.random() * q.length);
        }
        return pick;
    }
    if (window.OCTAVE.currentIndex < q.length - 1) return window.OCTAVE.currentIndex + 1;
    if (window.OCTAVE.repeatMode === 'all') return 0;
    return -1;
}

function handleTrackEnded() {
    if (window.OCTAVE.isTransitioning) return;
    window.OCTAVE.isTransitioning = true;
    const { total } = getCurrentTimeAndDuration();
    window.checkLifecycleCompletion(total || 100, total || 100);
    window.playNextLogic();
}

window.playNextLogic = async () => {
    const nextIdx = getNextIndex(true);
    if (nextIdx >= 0) {
        window.playTrackByIndex(nextIdx, true);
        return;
    }

    if (typeof window.fetchAutoDjBatch === 'function') {
        const added = await window.fetchAutoDjBatch();
        if (added && added.length > 0 && window.OCTAVE.currentIndex < window.OCTAVE.queue.length - 1) {
            window.playTrackByIndex(window.OCTAVE.currentIndex + 1, true);
            return;
        }
    }

    window.OCTAVE.isTransitioning = false;
    window.OCTAVE.isPlaying = false;
    syncPlayButtonUI();
};

window.skipNextManual = () => {
    window.onLifecycleTrackSkip();
    window.OCTAVE.isTransitioning = false;
    window.playNextLogic();
};

window.playPrev = () => {
    const { current } = getCurrentTimeAndDuration();
    if (current > 4) {
        window.seekToTime(0);
        return;
    }
    if (window.OCTAVE.currentIndex > 0) {
        window.playTrackByIndex(window.OCTAVE.currentIndex - 1, true);
    } else {
        window.seekToTime(0);
    }
};

let playSequenceToken = 0;

// Seamless Chrome background handoff: upgrades an active YouTube IFrame track to native <audio> when ready
async function tryUpgradeToNativeAudio(track, token) {
    if (!track || !track.videoId || track.isRadio) return;
    const res = await extractDirectAudioParallel(track.videoId);
    if (!res || !res.url || token !== playSequenceToken || !window.OCTAVE.isPlaying) return;
    track.streamUrl = res.url;
    track.streamExpiresAt = Date.now() + 90 * 60 * 1000;
    if (res.duration && !track.duration) track.duration = res.duration;

    // Only switch if still playing via iframe
    if (window.OCTAVE.engineMode !== 'iframe') return;
    try {
        const resumeAt = (YTP && typeof YTP.getCurrentTime === 'function') ? (YTP.getCurrentTime() || 0) : 0;
        audioEl.removeAttribute('crossorigin');
        audioEl.src = res.url;
        audioEl.volume = window.OCTAVE.muted ? 0 : window.OCTAVE.volume;
        await audioEl.play();
        if (resumeAt > 1 && isFinite(audioEl.duration) && resumeAt < audioEl.duration - 2) {
            audioEl.currentTime = resumeAt;
        }
        window.OCTAVE.engineMode = 'direct';
        try { if (YTP && typeof YTP.pauseVideo === 'function') YTP.pauseVideo(); } catch (e) {}
        try { KEEP_ALIVE_AUDIO.pause(); } catch (e) {}
        setEngineReadout('DIRECT AUDIO • CHROME BG');
    } catch (e) {
        // Keep playing seamlessly on YTP if direct stream fails
        try { audioEl.pause(); } catch (err) {}
    }
}

window.playTrackByIndex = async (index, autoplay = true) => {
    if (index < 0 || index >= window.OCTAVE.queue.length) return;
    const token = ++playSequenceToken;
    const track = window.OCTAVE.queue[index];
    window.OCTAVE.currentIndex = index;
    window.OCTAVE.simTime = 0;
    window.OCTAVE.trackStartTime = Date.now();
    window.OCTAVE.isTransitioning = autoplay;

    const id = track.videoId || track.id || track.title;
    loadedTrackKey = id;
    window.initTrackStats(id);
    window.OCTAVE.playStats[id].plays++;
    if (!window.OCTAVE.sessionHistory.includes(id)) window.OCTAVE.sessionHistory.push(id);
    window.OCTAVE.recentPlayed = [track, ...window.OCTAVE.recentPlayed.filter(t => t.title !== track.title)].slice(0, 50);

    updateStageUI(track);
    window.renderQueue();
    updateProgressUI(0, track.duration || 0);
    window.saveCache();

    if (typeof window.onTrackChanged === 'function') {
        window.onTrackChanged(track);
    }

    if (!autoplay) {
        window.OCTAVE.isPlaying = false;
        syncPlayButtonUI();
        return;
    }

    // Unlock audio immediately inside user gesture
    initWebAudioTelemetry();
    window.OCTAVE.isPlaying = true;
    syncPlayButtonUI();
    updateMediaSession(track);
    window.onLifecycleTrackStart(track);
    window.setStatusBanner(`Loading: ${track.author} — ${track.title}`);

    try { audioEl.pause(); } catch (e) {}
    try { if (YTP && typeof YTP.pauseVideo === 'function') YTP.pauseVideo(); } catch (e) {}

    // PATH A: Track already has a direct audio URL (local file, radio, or cached direct stream) -> instant native <audio>!
    const hasValidDirect = track.streamUrl && (!track.streamExpiresAt || Date.now() < track.streamExpiresAt);
    if (hasValidDirect) {
        window.OCTAVE.engineMode = 'direct';
        setEngineReadout(track.isRadio ? 'LIVE RADIO • CHROME BG' : 'DIRECT AUDIO • CHROME BG');
        try {
            audioEl.removeAttribute('crossorigin');
            audioEl.src = track.streamUrl;
            audioEl.volume = window.OCTAVE.muted ? 0 : window.OCTAVE.volume;
            await audioEl.play();
            window.OCTAVE.isTransitioning = false;
            window.setStatusBanner(`Playing: ${track.author} — ${track.title}`);
            preloadNextTrackStream();
            return;
        } catch (err) {
            track.streamUrl = null;
        }
    }

    // PATH B: Resolve direct 320kbps audio stream OR YouTube videoId in parallel
    if (!track.streamUrl && !track.videoId && typeof window.resolveVideoIdForTrack === 'function') {
        await window.resolveVideoIdForTrack(track);
        if (token !== playSequenceToken) return;
        if (track.streamUrl || track.videoId) {
            updateStageUI(track);
            window.saveCache();
        }
    }

    // PATH B2: If resolver found a direct 320kbps stream URL, play natively in Chrome background!
    if (track.streamUrl) {
        window.OCTAVE.engineMode = 'direct';
        setEngineReadout('DIRECT AUDIO • CHROME BG');
        try {
            audioEl.removeAttribute('crossorigin');
            audioEl.src = track.streamUrl;
            audioEl.volume = window.OCTAVE.muted ? 0 : window.OCTAVE.volume;
            await audioEl.play();
            window.OCTAVE.isTransitioning = false;
            window.setStatusBanner(`Playing: ${track.author} — ${track.title}`);
            preloadNextTrackStream();
            return;
        } catch (err) {
            track.streamUrl = null;
        }
    }

    // PATH C: Play IMMEDIATELY via proven original YouTube IFrame Player (0ms extra wait!)
    // AND upgrade silently to native <audio> in background for Chrome screen-off playback!
    if (track.videoId) {
        await engageIframeFallback(track);
        if (token === playSequenceToken && window.OCTAVE.isPlaying) {
            tryUpgradeToNativeAudio(track, token);
            preloadNextTrackStream();
            if (window.OCTAVE.queue.length - index <= 2 && typeof window.fetchAutoDjBatch === 'function') {
                setTimeout(() => window.fetchAutoDjBatch(), 800);
            }
        }
        return;
    }

    window.OCTAVE.isPlaying = false;
    window.OCTAVE.isTransitioning = false;
    syncPlayButtonUI();
    window.setStatusBanner(`Could not find playable stream for "${track.title}"`);
};

window.playTrack = (track) => {
    if (!track) return;
    const existIdx = window.OCTAVE.queue.findIndex(t =>
        (t.streamUrl && track.streamUrl && t.streamUrl === track.streamUrl) ||
        (t.videoId && track.videoId && t.videoId === track.videoId) ||
        (t.title && track.title && t.title.toLowerCase() === track.title.toLowerCase() && t.author === track.author)
    );
    if (existIdx >= 0) {
        const existing = window.OCTAVE.queue[existIdx];
        if (!existing.streamUrl && track.streamUrl) existing.streamUrl = track.streamUrl;
        if (!existing.videoId && track.videoId) existing.videoId = track.videoId;
        if (!existing.thumb && track.thumb) existing.thumb = track.thumb;
        window.playTrackByIndex(existIdx, true);
    } else {
        window.OCTAVE.queue.push({ ...track });
        window.playTrackByIndex(window.OCTAVE.queue.length - 1, true);
    }
};

window.togglePlay = () => {
    if (window.OCTAVE.queue.length === 0) return;
    if (window.OCTAVE.currentIndex < 0) window.OCTAVE.currentIndex = 0;

    // First-time play on an unloaded track starts full playback immediately
    const currTrack = window.OCTAVE.queue[window.OCTAVE.currentIndex];
    const currKey = currTrack ? (currTrack.videoId || currTrack.id || currTrack.title) : null;
    if (!window.OCTAVE.isPlaying && loadedTrackKey !== currKey) {
        window.playTrackByIndex(window.OCTAVE.currentIndex, true);
        return;
    }

    if (window.OCTAVE.isPlaying) {
        window.OCTAVE.isPlaying = false;
        window.OCTAVE.isTransitioning = false;
        clearInterval(playEnforcerTimer);
        try { KEEP_ALIVE_AUDIO.pause(); } catch (e) {}
        if (window.OCTAVE.engineMode === 'direct') {
            try { audioEl.pause(); } catch (e) {}
        } else if (window.OCTAVE.engineMode === 'iframe' && YTP && typeof YTP.pauseVideo === 'function') {
            try { YTP.pauseVideo(); } catch (e) {}
        }
        if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused';
    } else {
        window.OCTAVE.isPlaying = true;
        if (window.OCTAVE.engineMode === 'direct') {
            audioEl.play().catch(() => {
                window.playTrackByIndex(window.OCTAVE.currentIndex, true);
            });
        } else if (window.OCTAVE.engineMode === 'iframe' && YTP && typeof YTP.playVideo === 'function') {
            if (!KEEP_ALIVE_AUDIO.src) KEEP_ALIVE_AUDIO.src = SILENT_KEEP_ALIVE_MP3;
            KEEP_ALIVE_AUDIO.play().catch(() => {});
            try { YTP.playVideo(); } catch (e) {}
            startAutoplayEnforcer();
        } else {
            window.playTrackByIndex(window.OCTAVE.currentIndex, true);
        }
        if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing';
    }
    syncPlayButtonUI();
};

window.seekToTime = (targetSec) => {
    const { total } = getCurrentTimeAndDuration();
    if (!total || total <= 0) return;
    const clamped = Math.max(0, Math.min(total, targetSec));
    if (window.OCTAVE.engineMode === 'direct') {
        try { audioEl.currentTime = clamped; } catch (e) {}
    } else if (window.OCTAVE.engineMode === 'iframe' && YTP && typeof YTP.seekTo === 'function') {
        try { YTP.seekTo(clamped, true); } catch (e) {}
    } else {
        window.OCTAVE.simTime = clamped;
    }
    updateProgressUI(clamped, total);
    syncMediaSessionPosition(clamped, total);
};

window.seekByDelta = (deltaSec) => {
    const { current } = getCurrentTimeAndDuration();
    window.seekToTime(current + deltaSec);
};

window.setVolume = (vol) => {
    const clamped = Math.max(0, Math.min(1, vol));
    window.OCTAVE.volume = clamped;
    if (clamped > 0) window.OCTAVE.muted = false;
    const effective = window.OCTAVE.muted ? 0 : clamped;
    audioEl.volume = effective;
    if (YTP && typeof YTP.setVolume === 'function') {
        try { YTP.setVolume(Math.round(effective * 100)); } catch (e) {}
    }
    syncVolumeUI();
    window.saveCache();
};

window.toggleMute = () => {
    window.OCTAVE.muted = !window.OCTAVE.muted;
    const effective = window.OCTAVE.muted ? 0 : window.OCTAVE.volume;
    audioEl.volume = effective;
    if (YTP && typeof YTP.setVolume === 'function') {
        try { YTP.setVolume(Math.round(effective * 100)); } catch (e) {}
    }
    syncVolumeUI();
};

window.setSleepTimer = (minutes) => {
    const label = document.getElementById('sleep-timer-label');
    if (!minutes || minutes <= 0) {
        window.OCTAVE.sleepTimerEnd = 0;
        if (label) label.textContent = 'TIMER OFF';
        return;
    }
    window.OCTAVE.sleepTimerEnd = Date.now() + minutes * 60 * 1000;
    if (label) label.textContent = `TIMER ${minutes}M`;
    window.setStatusBanner(`SLEEP TIMER // ARMED FOR ${minutes} MIN`);
};

// ============================================================
// UI SYNCHRONIZATION (ZERO GRADIENTS, STRICT ORANGE BUDGET)
// ============================================================

window.getArtFallbackHTML = () => {
    return `<div class="art-fallback" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg></div>`;
};

window.getTrackArtHTML = (track) => {
    const thumb = window.getSafeThumb(track);
    if (thumb) {
        return `<img src="${window.escapeHTML(thumb)}" alt="${window.escapeHTML(track.title || '')}" loading="lazy" onerror="this.outerHTML=window.getArtFallbackHTML()">`;
    }
    return window.getArtFallbackHTML();
};

function syncPlayButtonUI() {
    const markup = window.OCTAVE.isPlaying
        ? '<rect x="5" y="4" width="4" height="16"/><rect x="15" y="4" width="4" height="16"/>'
        : '<polygon points="6 4 20 12 6 20 6 4"/>';
    ['play-icon-svg', 'mini-play-icon', 'desk-play-icon'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.innerHTML = markup;
    });
}

function syncVolumeUI() {
    const effective = window.OCTAVE.muted ? 0 : window.OCTAVE.volume;
    const pct = Math.round(effective * 100);
    const fill = document.getElementById('volume-fill');
    const readout = document.getElementById('volume-readout');
    const muteBtn = document.getElementById('btn-mute');
    const muteSvg = document.getElementById('mute-icon-svg');

    if (fill) fill.style.width = `${pct}%`;
    if (readout) readout.textContent = `${pct}%`;
    if (muteBtn) muteBtn.setAttribute('aria-pressed', String(window.OCTAVE.muted));
    if (muteSvg) {
        muteSvg.innerHTML = window.OCTAVE.muted || pct === 0
            ? '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/>'
            : '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/>';
    }
}

function updateTelemetryUI() {}

function updateStageUI(track) {
    if (!track) return;
    const titleEl = document.getElementById('stage-title');
    const artistEl = document.getElementById('stage-artist');
    const albumEl = document.getElementById('stage-album');
    const codecEl = document.getElementById('stage-codec');
    const srcEl = document.getElementById('stage-source-tag');
    const miniTitle = document.getElementById('mini-title');
    const miniArtist = document.getElementById('mini-artist');
    const miniArt = document.getElementById('mini-art');

    if (titleEl) titleEl.textContent = track.title || 'Untitled';
    if (artistEl) artistEl.textContent = track.author || 'Unknown Artist';
    if (albumEl) albumEl.textContent = `${track.album || 'Single'}${track.year ? ' • ' + track.year : ''}`;
    if (codecEl) codecEl.textContent = track.codec || 'DIRECT AUDIO';
    if (srcEl) srcEl.textContent = `${(track.source || 'CATALOG').toUpperCase()} • ${(track.format || 'FLAC').toUpperCase()}`;
    if (miniTitle) miniTitle.textContent = track.title || 'Untitled';
    if (miniArtist) miniArtist.textContent = track.author || 'Unknown Artist';
    if (miniArt) miniArt.innerHTML = window.getTrackArtHTML(track);

    const svgLayer = document.getElementById('stage-art-svg');
    const imgLayer = document.getElementById('stage-art-img');
    const frame = document.getElementById('stage-art-frame');
    if (svgLayer) {
        svgLayer.innerHTML = window.getArtFallbackHTML();
    }
    const thumb = window.getSafeThumb(track);
    if (imgLayer && frame) {
        if (thumb) {
            imgLayer.onerror = () => frame.classList.remove('show-cover');
            imgLayer.src = thumb;
            frame.classList.add('show-cover');
        } else {
            frame.classList.remove('show-cover');
        }
    }

    syncLikeButtonUI(track);
}

function syncLikeButtonUI(track) {
    if (!track) return;
    const key = track.videoId || track.id || track.title;
    const isLiked = Boolean(window.OCTAVE.liked[key]);
    ['btn-like-track', 'mini-like-btn'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.setAttribute('aria-pressed', String(isLiked));
    });
}

window.toggleLike = (track) => {
    if (!track) return;
    const key = track.videoId || track.id || track.title;
    if (window.OCTAVE.liked[key]) {
        delete window.OCTAVE.liked[key];
    } else {
        window.OCTAVE.liked[key] = { ...track };
        if (window.updateArtistStats && track.author) window.updateArtistStats(track.author, 'like');
        if (window.reinforceTasteGraph && track.author) window.reinforceTasteGraph(track.author, track.audioFeatures, 1.5, track.tags || []);
    }
    window.saveCache();
    syncLikeButtonUI(track);
    if (typeof window.renderVaultPanel === 'function') window.renderVaultPanel();
};

function buildQueueRows(container) {
    if (!container) return;
    const q = window.OCTAVE.queue || [];
    container.innerHTML = '';
    q.forEach((track, i) => {
        const isActive = i === window.OCTAVE.currentIndex;
        const row = document.createElement('div');
        row.className = `track-row${isActive ? ' is-active' : ''}`;
        row.innerHTML = `
            <div class="track-row-hit">
                <div class="track-thumb">${window.getTrackArtHTML(track)}</div>
                <div class="track-row-info">
                    <div class="track-row-title">${window.escapeHTML(track.title)}</div>
                    <div class="track-row-sub">${window.escapeHTML(track.author)} • ${window.escapeHTML(track.album || track.source || 'Audio')}</div>
                </div>
            </div>
            <div class="track-row-right">
                <span class="track-dur">${track.isRadio ? 'LIVE' : window.formatTime(track.duration || 0)}</span>
            </div>
        `;
        row.querySelector('.track-row-hit').addEventListener('click', () => {
            if (i === window.OCTAVE.currentIndex && window.OCTAVE.isPlaying) window.togglePlay();
            else window.playTrackByIndex(i, true);
        });
        container.appendChild(row);
    });
}

window.renderQueue = () => {
    const q = window.OCTAVE.queue || [];
    const summary = document.getElementById('queue-summary');
    if (summary) summary.textContent = `Up Next • ${q.length} tracks`;
    buildQueueRows(document.getElementById('queue-list'));
    buildQueueRows(document.getElementById('home-queue-list'));
    if (typeof window.renderHomeRails === 'function') window.renderHomeRails();
};

// ============================================================
// POINTER & KEYBOARD SLIDER BINDINGS
// ============================================================

function bindHorizontalSlider(trackEl, onRatioChange, onStart, onEnd) {
    if (!trackEl) return;
    const calcRatio = (ev) => {
        const rect = trackEl.getBoundingClientRect();
        const clientX = ev.touches && ev.touches[0] ? ev.touches[0].clientX : ev.clientX;
        return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    };

    const onMove = (ev) => {
        if (ev.cancelable) ev.preventDefault();
        onRatioChange(calcRatio(ev), false);
    };

    const onUp = (ev) => {
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
        document.removeEventListener('touchmove', onMove);
        document.removeEventListener('touchend', onUp);
        trackEl.classList.remove('is-dragging');
        if (onEnd) onEnd(calcRatio(ev.changedTouches ? ev.changedTouches[0] : ev));
    };

    const onDown = (ev) => {
        trackEl.classList.add('is-dragging');
        if (onStart) onStart();
        onRatioChange(calcRatio(ev), false);
        document.addEventListener('mousemove', onMove);
        document.addEventListener('mouseup', onUp);
        document.addEventListener('touchmove', onMove, { passive: false });
        document.addEventListener('touchend', onUp);
    };

    trackEl.addEventListener('mousedown', onDown);
    trackEl.addEventListener('touchstart', onDown, { passive: true });
}

function initPlayerDOM() {
    const triggerPlay = () => {
        initWebAudioTelemetry();
        window.togglePlay();
    };
    ['btn-play', 'mini-play-btn', 'desk-play'].forEach(id => {
        document.getElementById(id)?.addEventListener('click', (e) => {
            e.stopPropagation();
            triggerPlay();
        });
    });

    ['btn-next', 'desk-next'].forEach(id => document.getElementById(id)?.addEventListener('click', window.skipNextManual));
    ['btn-prev', 'desk-prev'].forEach(id => document.getElementById(id)?.addEventListener('click', window.playPrev));
    document.getElementById('btn-mute')?.addEventListener('click', window.toggleMute);

    ['btn-like-track', 'mini-like-btn'].forEach(id => {
        document.getElementById(id)?.addEventListener('click', (e) => {
            e.stopPropagation();
            const trk = window.OCTAVE.queue[window.OCTAVE.currentIndex];
            if (trk) window.toggleLike(trk);
        });
    });

    const shfBtn = document.getElementById('btn-shuffle');
    if (shfBtn) {
        shfBtn.setAttribute('aria-pressed', String(window.OCTAVE.shuffle));
        shfBtn.addEventListener('click', () => {
            window.OCTAVE.shuffle = !window.OCTAVE.shuffle;
            shfBtn.setAttribute('aria-pressed', String(window.OCTAVE.shuffle));
            window.saveCache();
        });
    }

    const repBtn = document.getElementById('btn-repeat');
    const repTag = document.getElementById('repeat-tag');
    const syncRepeat = () => {
        if (repTag) repTag.textContent = window.OCTAVE.repeatMode === 'one' ? '1' : '';
        if (repBtn) repBtn.setAttribute('aria-pressed', String(window.OCTAVE.repeatMode !== 'off'));
    };
    syncRepeat();
    repBtn?.addEventListener('click', () => {
        const order = ['off', 'all', 'one'];
        window.OCTAVE.repeatMode = order[(order.indexOf(window.OCTAVE.repeatMode) + 1) % order.length];
        syncRepeat();
        window.saveCache();
    });

    ['scrubber-track', 'desk-scrub-track'].forEach(id => {
        const el = document.getElementById(id);
        bindHorizontalSlider(
            el,
            (ratio) => {
                const { total } = getCurrentTimeAndDuration();
                updateProgressUI(ratio * total, total);
            },
            () => { window.OCTAVE.isDraggingProgress = true; },
            (ratio) => {
                window.OCTAVE.isDraggingProgress = false;
                const { total } = getCurrentTimeAndDuration();
                window.seekToTime(ratio * total);
            }
        );
    });

    bindHorizontalSlider(document.getElementById('volume-track'), (ratio) => window.setVolume(ratio));

    syncPlayButtonUI();
    syncVolumeUI();
    window.renderQueue();
    const initialTrack = window.OCTAVE.queue[window.OCTAVE.currentIndex];
    if (initialTrack) {
        updateStageUI(initialTrack);
        updateProgressUI(0, initialTrack.duration || 0);
    }
}

window.addEventListener('beforeunload', () => {
    if (!window.OCTAVE_IS_RESETTING) window.saveCache();
});

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initPlayerDOM);
} else {
    initPlayerDOM();
}
