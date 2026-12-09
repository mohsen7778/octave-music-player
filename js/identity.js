// ========================================
// FILE: js/identity.js
// ========================================

// ============================================================
// identity.js — Octave Canonical Identity, Open Metadata & Bauhaus SVG Engine
// ReccoBeats + MusicBrainz + Cover Art Archive + CritiqueBrainz + Chords API
// ============================================================

window.OCTAVE_IDENTITY = {
    videoToRb: new Map(),     // videoId -> rbId
    rbToTrack: new Map(),     // rbId -> canonical track metadata
    rbFeatures: new Map(),    // rbId -> audioFeatures
    rbRecs: new Map(),        // rbId -> candidate rbIds array
    queryToRb: new Map(),     // search query -> rbId
    mbCache: new Map(),       // query -> MusicBrainz + CAA + CritiqueBrainz metadata
    chordsCache: new Map(),   // keyName -> Chords API data

    STORAGE_KEY: 'octave_identity_vault_v2'
};

(function initIdentityEngine() {
    try {
        const stored = localStorage.getItem(window.OCTAVE_IDENTITY.STORAGE_KEY);
        if (stored) {
            const parsed = JSON.parse(stored);
            if (parsed.videoToRb) window.OCTAVE_IDENTITY.videoToRb = new Map(parsed.videoToRb);
            if (parsed.rbToTrack) window.OCTAVE_IDENTITY.rbToTrack = new Map(parsed.rbToTrack);
            if (parsed.rbFeatures) window.OCTAVE_IDENTITY.rbFeatures = new Map(parsed.rbFeatures);
            if (parsed.queryToRb) window.OCTAVE_IDENTITY.queryToRb = new Map(parsed.queryToRb);
            console.log(`Octave Identity: Loaded ${window.OCTAVE_IDENTITY.rbToTrack.size} cached identities.`);
        }
    } catch(e) {
        console.warn("Octave Identity: Cache load error, starting clean.", e);
    }
})();

window.saveIdentityCache = () => {
    try {
        if (window.OCTAVE_IDENTITY.rbToTrack.size > 500) {
            const keys = Array.from(window.OCTAVE_IDENTITY.rbToTrack.keys()).slice(0, 250);
            keys.forEach(k => {
                window.OCTAVE_IDENTITY.rbToTrack.delete(k);
                window.OCTAVE_IDENTITY.rbFeatures.delete(k);
            });
        }

        const serialized = JSON.stringify({
            videoToRb: Array.from(window.OCTAVE_IDENTITY.videoToRb.entries()),
            rbToTrack: Array.from(window.OCTAVE_IDENTITY.rbToTrack.entries()),
            rbFeatures: Array.from(window.OCTAVE_IDENTITY.rbFeatures.entries()),
            queryToRb: Array.from(window.OCTAVE_IDENTITY.queryToRb.entries())
        });
        localStorage.setItem(window.OCTAVE_IDENTITY.STORAGE_KEY, serialized);
    } catch(e) {}
};

setInterval(() => {
    window.saveIdentityCache();
}, 45000);

// Helper for CORS-resilient API fetches
async function fetchWithCorsFallback(rawUrl, timeoutMs = 5000) {
    const urlsToTry = [
        rawUrl,
        `https://corsproxy.io/?url=${encodeURIComponent(rawUrl)}`
    ];

    for (const url of urlsToTry) {
        try {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), timeoutMs);
            const res = await fetch(url, { signal: controller.signal });
            clearTimeout(timer);
            if (res.ok) {
                return await res.json();
            }
        } catch (e) {
            continue;
        }
    }
    return null;
}

window.getCanonicalTrack = (track) => {
    if (!track) return null;
    
    let rbId = track.rbId || (track.videoId ? window.OCTAVE_IDENTITY.videoToRb.get(track.videoId) : null);
    let cachedTrack = rbId ? window.OCTAVE_IDENTITY.rbToTrack.get(rbId) : null;
    let cachedFeatures = rbId ? window.OCTAVE_IDENTITY.rbFeatures.get(rbId) : null;

    return {
        videoId: track.videoId || (cachedTrack ? cachedTrack.videoId : null),
        rbId: rbId || null,
        isrc: track.isrc || (cachedTrack ? cachedTrack.isrc : null),
        title: (cachedTrack ? cachedTrack.title : track.title) || '',
        author: (cachedTrack ? cachedTrack.author : track.author) || '',
        thumb: track.thumb || (track.videoId ? `https://i.ytimg.com/vi/${track.videoId}/hqdefault.jpg` : ''),
        audioFeatures: cachedFeatures || track.audioFeatures || null,
        cachedAt: (cachedTrack ? cachedTrack.cachedAt : Date.now())
    };
};

// Helper string normalizer for title fuzzy matching
function normalizeStr(str) {
    return (str || '')
        .toLowerCase()
        .replace(/[\(\[\^].*?[\)\]\$]/g, '') // strip (official audio), [lyric video], etc.
        .replace(/[^a-z0-9]/g, '')           // remove special chars
        .trim();
}

// RESOLVE TRACK TO RB ID via Artist-First Lookup
window.resolveTrackToRbId = async (track) => {
    if (!track) return null;
    if (track.rbId) return track.rbId;
    if (track.videoId && window.OCTAVE_IDENTITY.videoToRb.has(track.videoId)) {
        return window.OCTAVE_IDENTITY.videoToRb.get(track.videoId);
    }

    const cleanTitle = (track.title || '').replace(/[\(\[\^].*?[\)\]\$]/g, '').trim();
    const cleanArtist = (track.author || '').replace(/ - Topic$/i, '').replace(/vevo$/i, '').trim();
    const queryKey = `${cleanTitle} ${cleanArtist}`.toLowerCase();

    if (window.OCTAVE_IDENTITY.queryToRb.has(queryKey)) {
        const rbId = window.OCTAVE_IDENTITY.queryToRb.get(queryKey);
        if (track.videoId) window.OCTAVE_IDENTITY.videoToRb.set(track.videoId, rbId);
        return rbId;
    }

    if (!cleanArtist) return null;

    try {
        // Step 1: Artist Search
        const artistUrl = `https://api.reccobeats.com/v1/artist/search?searchText=${encodeURIComponent(cleanArtist)}`;
        const artistData = await fetchWithCorsFallback(artistUrl, 4000);

        const artistList = artistData?.content || artistData?.data || (Array.isArray(artistData) ? artistData : []);
        if (artistList.length === 0) return null;

        const bestArtist = artistList[0];
        const artistId = bestArtist?.id || bestArtist?.artistId;

        if (!artistId) return null;

        // Step 2: Fetch Artist Tracks
        const tracksUrl = `https://api.reccobeats.com/v1/artist/${artistId}/track`;
        const tracksData = await fetchWithCorsFallback(tracksUrl, 5000);

        const trackList = tracksData?.content || tracksData?.data || (Array.isArray(tracksData) ? tracksData : []);
        if (trackList.length === 0) return null;

        // Step 3: Fuzzy Track Matching
        const targetNormalized = normalizeStr(cleanTitle);
        let bestMatchedTrack = null;

        for (const t of trackList) {
            const candTitle = t.trackTitle || t.title || t.name || '';
            const candNormalized = normalizeStr(candTitle);

            if (candNormalized === targetNormalized || candNormalized.includes(targetNormalized) || targetNormalized.includes(candNormalized)) {
                bestMatchedTrack = t;
                break;
            }
        }

        if (bestMatchedTrack && bestMatchedTrack.id) {
            const rbId = bestMatchedTrack.id;
            const isrc = bestMatchedTrack.isrc || null;
            const officialTitle = bestMatchedTrack.trackTitle || bestMatchedTrack.title || track.title;
            const officialArtist = bestMatchedTrack.artistName || (bestMatchedTrack.artists && bestMatchedTrack.artists[0] ? bestMatchedTrack.artists[0].name : '') || track.author;

            // Bind Cache Mappings
            if (track.videoId) window.OCTAVE_IDENTITY.videoToRb.set(track.videoId, rbId);
            window.OCTAVE_IDENTITY.queryToRb.set(queryKey, rbId);

            window.OCTAVE_IDENTITY.rbToTrack.set(rbId, {
                rbId: rbId,
                videoId: track.videoId || null,
                isrc: isrc,
                title: officialTitle,
                author: officialArtist,
                cachedAt: Date.now()
            });

            window.saveIdentityCache();
            console.log(`Octave Identity: Mapped "${track.title}" -> ReccoBeats rbId: ${rbId}`);
            return rbId;
        }

    } catch(e) {
        console.warn("Octave Identity: Artist-first resolution error", e);
    }

    return null;
};

// BATCH AUDIO FEATURES RESOLUTION
window.resolveAudioFeaturesBatch = async (rbIds) => {
    if (!rbIds || !Array.isArray(rbIds) || rbIds.length === 0) return {};

    const missingIds = [];
    const resultMap = {};

    rbIds.forEach(id => {
        if (!id) return;
        if (window.OCTAVE_IDENTITY.rbFeatures.has(id)) {
            resultMap[id] = window.OCTAVE_IDENTITY.rbFeatures.get(id);
        } else {
            missingIds.push(id);
        }
    });

    if (missingIds.length === 0) return resultMap;

    const chunks = [];
    for (let i = 0; i < missingIds.length; i += 40) {
        chunks.push(missingIds.slice(i, i + 40));
    }

    for (const chunk of chunks) {
        try {
            const url = `https://api.reccobeats.com/v1/audio-features?ids=${encodeURIComponent(chunk.join(','))}`;
            const data = await fetchWithCorsFallback(url, 5000);

            if (data) {
                const list = data.content || data.data || (Array.isArray(data) ? data : []);
                list.forEach(feat => {
                    if (feat && (feat.id || feat.trackId)) {
                        const featId = feat.id || feat.trackId;
                        const parsedFeatures = {
                            danceability: feat.danceability ?? 0.5,
                            energy: feat.energy ?? 0.5,
                            valence: feat.valence ?? 0.5,
                            tempo: feat.tempo ?? 120,
                            acousticness: feat.acousticness ?? 0.5,
                            instrumentalness: feat.instrumentalness ?? 0.0,
                            key: feat.key ?? 0,
                            mode: feat.mode ?? 1,
                            loudness: feat.loudness ?? -6.0
                        };
                        window.OCTAVE_IDENTITY.rbFeatures.set(featId, parsedFeatures);
                        resultMap[featId] = parsedFeatures;
                    }
                });
                window.saveIdentityCache();
            }
        } catch(e) {}
    }

    return resultMap;
};

// RESOLVE RECOMMENDATIONS
window.resolveReccoCandidates = async (seedRbIds) => {
    const validSeeds = seedRbIds.filter(Boolean).slice(0, 5);
    if (validSeeds.length === 0) return [];

    const cacheKey = validSeeds.sort().join(',');
    if (window.OCTAVE_IDENTITY.rbRecs.has(cacheKey)) {
        return window.OCTAVE_IDENTITY.rbRecs.get(cacheKey);
    }

    try {
        const url = `https://api.reccobeats.com/v1/track/recommendation?seeds=${encodeURIComponent(validSeeds.join(','))}&size=40`;
        const data = await fetchWithCorsFallback(url, 6000);

        if (data) {
            const list = data.content || data.data || (Array.isArray(data) ? data : []);

            const candidates = list.map(item => {
                const rbId = item.id || item.trackId;
                const title = item.trackTitle || item.title || item.name || '';
                const author = item.artistName || (item.artists && item.artists[0] ? (item.artists[0].name || item.artists[0]) : '') || item.author || '';

                if (rbId && !window.OCTAVE_IDENTITY.rbToTrack.has(rbId)) {
                    window.OCTAVE_IDENTITY.rbToTrack.set(rbId, {
                        rbId: rbId,
                        videoId: null,
                        isrc: item.isrc || null,
                        title: title,
                        author: author,
                        cachedAt: Date.now()
                    });
                }

                return {
                    rbId: rbId,
                    title: title,
                    author: author,
                    popularity: item.popularity || 50,
                    durationMs: item.durationMs || item.duration_ms || 0
                };
            });

            window.OCTAVE_IDENTITY.rbRecs.set(cacheKey, candidates);
            window.saveIdentityCache();
            return candidates;
        }
    } catch(e) {}

    return [];
};

// ============================================================
// DETERMINISTIC BAUHAUS / SWISS TECHNICAL SVG SLEEVE GENERATOR
// Strictly #1a1a17 / #20201c / #2e2e29 / #a3a39b / #f3f3ee (ZERO ORANGE)
// ============================================================

function hashSeed(str) {
    let h = 2166136261 >>> 0;
    const input = String(str || 'OCTAVE');
    for (let i = 0; i < input.length; i++) {
        h ^= input.charCodeAt(i);
        h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
}

window.generateSwissSleeveSVG = (track) => {
    const title = (track && track.title) ? track.title : 'UNTITLED';
    const artist = (track && track.author) ? track.author : 'UNKNOWN';
    const seed = hashSeed(`${artist}::${title}`);
    const variant = seed % 6;
    const code = `OCT-${String(seed % 9999).padStart(4, '0')}`;
    const year = (track && track.year) ? String(track.year) : '2025';
    const safeArtist = artist.toUpperCase().slice(0, 22).replace(/[<>&"']/g, '');
    const safeTitle = title.toUpperCase().slice(0, 24).replace(/[<>&"']/g, '');

    let geometry = '';

    if (variant === 0) {
        // Concentric precision oscillator rings + crosshairs
        const cx = 160 + (seed % 80);
        const cy = 160 + ((seed >> 4) % 80);
        geometry = `
            <line x1="0" y1="${cy}" x2="400" y2="${cy}" stroke="#2e2e29" stroke-width="1"/>
            <line x1="${cx}" y1="0" x2="${cx}" y2="400" stroke="#2e2e29" stroke-width="1"/>
            <circle cx="${cx}" cy="${cy}" r="144" fill="none" stroke="#2e2e29" stroke-width="1.2"/>
            <circle cx="${cx}" cy="${cy}" r="108" fill="none" stroke="#f3f3ee" stroke-width="1.5"/>
            <circle cx="${cx}" cy="${cy}" r="72" fill="none" stroke="#a3a39b" stroke-width="1"/>
            <circle cx="${cx}" cy="${cy}" r="36" fill="#f3f3ee"/>
            <rect x="24" y="24" width="64" height="64" fill="none" stroke="#f3f3ee" stroke-width="1.5"/>
        `;
    } else if (variant === 1) {
        // Modular acoustic grid matrix
        const cells = [];
        for (let r = 0; r < 6; r++) {
            for (let c = 0; c < 6; c++) {
                const bit = ((seed >> ((r * 6 + c) % 24)) & 1);
                const x = 48 + c * 52;
                const y = 48 + r * 52;
                cells.push(`<rect x="${x}" y="${y}" width="44" height="44" fill="${bit ? '#f3f3ee' : 'none'}" stroke="${bit ? '#f3f3ee' : '#2e2e29'}" stroke-width="1.2"/>`);
            }
        }
        geometry = cells.join('');
    } else if (variant === 2) {
        // Diagonal Bauhaus phase lines & monolith bar
        const lines = [];
        for (let i = -4; i <= 14; i++) {
            lines.push(`<line x1="${i * 32}" y1="40" x2="${i * 32 + 120}" y2="360" stroke="${i % 3 === 0 ? '#f3f3ee' : '#2e2e29'}" stroke-width="${i % 3 === 0 ? '1.5' : '1'}"/>`);
        }
        geometry = `
            ${lines.join('')}
            <rect x="40" y="144" width="320" height="48" fill="#1a1a17" stroke="#f3f3ee" stroke-width="1.5"/>
            <rect x="40" y="144" width="${80 + (seed % 180)}" height="48" fill="#f3f3ee"/>
        `;
    } else if (variant === 3) {
        // Split-disk quarter arcs (Teenage Engineering encoder dial)
        geometry = `
            <circle cx="200" cy="200" r="136" fill="none" stroke="#2e2e29" stroke-width="1.5"/>
            <path d="M 200 64 A 136 136 0 0 1 336 200 L 200 200 Z" fill="#f3f3ee"/>
            <path d="M 200 336 A 136 136 0 0 1 64 200 L 200 200 Z" fill="none" stroke="#f3f3ee" stroke-width="1.5"/>
            <circle cx="200" cy="200" r="56" fill="#1a1a17" stroke="#f3f3ee" stroke-width="1.5"/>
            <line x1="200" y1="24" x2="200" y2="376" stroke="#2e2e29" stroke-width="1"/>
            <line x1="24" y1="200" x2="376" y2="200" stroke="#2e2e29" stroke-width="1"/>
        `;
    } else if (variant === 4) {
        // Harmonic step sequencer bars (static architectural bars)
        const bars = [];
        for (let i = 0; i < 12; i++) {
            const h = 32 + (((seed >> (i % 16)) * (i + 3)) % 208);
            const x = 36 + i * 28;
            bars.push(`<rect x="${x}" y="${328 - h}" width="20" height="${h}" fill="${i % 4 === 0 ? '#f3f3ee' : '#20201c'}" stroke="${i % 4 === 0 ? '#f3f3ee' : '#45453e'}" stroke-width="1.2"/>`);
        }
        geometry = `
            <line x1="24" y1="328" x2="376" y2="328" stroke="#f3f3ee" stroke-width="1.5"/>
            ${bars.join('')}
        `;
    } else {
        // Nested isometric Swiss frames
        const frames = [];
        for (let i = 0; i < 6; i++) {
            const inset = 40 + i * 24;
            const size = 400 - inset * 2;
            frames.push(`<rect x="${inset}" y="${inset}" width="${size}" height="${size}" fill="none" stroke="${i === 2 ? '#f3f3ee' : '#2e2e29'}" stroke-width="${i === 2 ? '1.8' : '1.2'}"/>`);
        }
        geometry = `
            ${frames.join('')}
            <line x1="40" y1="40" x2="360" y2="360" stroke="#45453e" stroke-width="1"/>
            <line x1="360" y1="40" x2="40" y2="360" stroke="#45453e" stroke-width="1"/>
            <rect x="176" y="176" width="48" height="48" fill="#f3f3ee"/>
        `;
    }

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" role="img" aria-label="${safeArtist} ${safeTitle}">
        <rect width="400" height="400" fill="#1a1a17"/>
        <rect x="16" y="16" width="368" height="368" fill="none" stroke="#2e2e29" stroke-width="1"/>
        ${geometry}
        <rect x="16" y="16" width="368" height="28" fill="#20201c" stroke="#2e2e29" stroke-width="1"/>
        <text x="26" y="34" fill="#a3a39b" font-family="IBM Plex Mono, monospace" font-size="10" letter-spacing="1.2">${code}</text>
        <text x="374" y="34" fill="#6b6b63" font-family="IBM Plex Mono, monospace" font-size="10" text-anchor="end" letter-spacing="1.2">${year} // STEREO</text>
        <rect x="16" y="356" width="368" height="28" fill="#20201c" stroke="#2e2e29" stroke-width="1"/>
        <text x="26" y="374" fill="#f3f3ee" font-family="IBM Plex Mono, monospace" font-size="10" letter-spacing="1">${safeArtist}</text>
        <text x="374" y="374" fill="#a3a39b" font-family="IBM Plex Mono, monospace" font-size="10" text-anchor="end" letter-spacing="1">${safeTitle}</text>
    </svg>`;
};

// ============================================================
// OPEN METADATA: MUSICBRAINZ + COVER ART ARCHIVE + CRITIQUEBRAINZ
// ============================================================

window.fetchMusicBrainzBundle = async (track) => {
    if (!track || !track.title) return null;
    const cleanTitle = (track.title || '').replace(/\(.*?\)|\[.*?\]/g, '').trim();
    const cleanArtist = (track.author || '').replace(/ - Topic$/i, '').split(/\s*(?:&|,|\bfeat\.?|\bft\.?)\s*/i)[0].trim();
    const key = `${cleanArtist.toLowerCase()}::${cleanTitle.toLowerCase()}`;

    if (window.OCTAVE_IDENTITY.mbCache.has(key)) {
        return window.OCTAVE_IDENTITY.mbCache.get(key);
    }

    const bundle = {
        recordingMbid: null,
        artistMbid: null,
        releaseGroupMbid: null,
        releaseMbid: null,
        album: track.album || '',
        year: track.year || '',
        tags: [],
        coverUrl: null,
        reviews: [],
        wikiSummary: ''
    };

    try {
        const q = encodeURIComponent(`recording:"${cleanTitle}" AND artist:"${cleanArtist}"`);
        const mbRes = await fetch(`https://musicbrainz.org/ws/2/recording/?query=${q}&limit=3&fmt=json`);
        if (mbRes.ok) {
            const data = await mbRes.json();
            const rec = (data.recordings && data.recordings[0]) || null;
            if (rec) {
                bundle.recordingMbid = rec.id || null;
                if (rec['artist-credit'] && rec['artist-credit'][0] && rec['artist-credit'][0].artist) {
                    bundle.artistMbid = rec['artist-credit'][0].artist.id;
                }
                if (rec.tags && Array.isArray(rec.tags)) {
                    bundle.tags = rec.tags.sort((a, b) => (b.count || 0) - (a.count || 0)).slice(0, 6).map(t => t.name);
                }
                if (rec.releases && rec.releases[0]) {
                    const rel = rec.releases[0];
                    bundle.releaseMbid = rel.id || null;
                    bundle.releaseGroupMbid = (rel['release-group'] && rel['release-group'].id) || null;
                    if (!bundle.album && rel.title) bundle.album = rel.title;
                    if (!bundle.year && rel.date) bundle.year = rel.date.slice(0, 4);
                }
            }
        }
    } catch (e) {}

    // Cover Art Archive: release-group/front-500 first, fallback to release/front-500
    if (bundle.releaseGroupMbid) {
        bundle.coverUrl = `https://coverartarchive.org/release-group/${bundle.releaseGroupMbid}/front-500`;
    } else if (bundle.releaseMbid) {
        bundle.coverUrl = `https://coverartarchive.org/release/${bundle.releaseMbid}/front-500`;
    }

    // CritiqueBrainz community reviews for the release-group
    if (bundle.releaseGroupMbid) {
        try {
            const cbRes = await fetch(`https://critiquebrainz.org/ws/1/review/?entity_id=${encodeURIComponent(bundle.releaseGroupMbid)}&entity_type=release_group&limit=3`);
            if (cbRes.ok) {
                const cbData = await cbRes.json();
                if (cbData && Array.isArray(cbData.reviews)) {
                    bundle.reviews = cbData.reviews.map(r => ({
                        rating: r.rating,
                        text: (r.text || '').slice(0, 320),
                        user: (r.user && r.user.display_name) || 'CritiqueBrainz Reviewer'
                    }));
                }
            }
        } catch (e) {}
    }

    // Wikipedia artist bio summary
    if (cleanArtist) {
        try {
            const wikiRes = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(cleanArtist)}`);
            if (wikiRes.ok) {
                const w = await wikiRes.json();
                if (w && w.extract) bundle.wikiSummary = w.extract;
            }
        } catch (e) {}
    }

    window.OCTAVE_IDENTITY.mbCache.set(key, bundle);
    return bundle;
};

// ============================================================
// HARMONIC CAMELOT WHEEL & CHORDS API (chords.alday.dev)
// ============================================================

const PITCH_CLASSES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const CAMELOT_MAJ = ['8B', '3B', '10B', '5B', '12B', '7B', '2B', '9B', '4B', '11B', '6B', '1B'];
const CAMELOT_MIN = ['5A', '12A', '7A', '2A', '9A', '4A', '11A', '6A', '1A', '8A', '3A', '10A'];

window.formatKeySignature = (keyIndex, mode) => {
    if (keyIndex === undefined || keyIndex === null || keyIndex < 0) return { label: 'C MIN', camelot: '5A', root: 'C', modeLabel: 'Minor' };
    const idx = ((keyIndex % 12) + 12) % 12;
    const root = PITCH_CLASSES[idx];
    const isMaj = mode === 1;
    return {
        label: `${root} ${isMaj ? 'MAJ' : 'MIN'}`,
        camelot: isMaj ? CAMELOT_MAJ[idx] : CAMELOT_MIN[idx],
        root,
        modeLabel: isMaj ? 'Major' : 'Minor'
    };
};

window.fetchScaleChords = async (keyIndex, mode) => {
    const sig = window.formatKeySignature(keyIndex, mode);
    const cacheKey = `${sig.root}_${sig.modeLabel}`;
    if (window.OCTAVE_IDENTITY.chordsCache.has(cacheKey)) {
        return window.OCTAVE_IDENTITY.chordsCache.get(cacheKey);
    }

    const idx = PITCH_CLASSES.indexOf(sig.root);
    const intervals = sig.modeLabel === 'Major'
        ? [[0, 'maj'], [2, 'min'], [4, 'min'], [5, 'maj'], [7, 'maj'], [9, 'min'], [11, 'dim']]
        : [[0, 'min'], [2, 'dim'], [3, 'maj'], [5, 'min'], [7, 'min'], [8, 'maj'], [10, 'maj']];

    const fallbackChords = intervals.map(([semi, qual], deg) => {
        const rootNote = PITCH_CLASSES[(idx + semi) % 12];
        const third = PITCH_CLASSES[(idx + semi + (qual === 'maj' ? 4 : 3)) % 12];
        const fifth = PITCH_CLASSES[(idx + semi + (qual === 'dim' ? 6 : 7)) % 12];
        return {
            degree: ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'][deg],
            symbol: `${rootNote}${qual === 'maj' ? '' : qual === 'min' ? 'm' : 'dim'}`,
            notes: [rootNote, third, fifth]
        };
    });

    // Try live Chords API for enriched chord details
    try {
        const res = await fetch(`https://chords.alday.dev/chords?root=${encodeURIComponent(sig.root)}`);
        if (res.ok) {
            const data = await res.json();
            if (Array.isArray(data) && data.length > 0) {
                const enriched = data.slice(0, 8).map((c, i) => ({
                    degree: `CH-${String(i + 1).padStart(2, '0')}`,
                    symbol: c.name || c.symbol || `${sig.root}`,
                    notes: Array.isArray(c.notes) ? c.notes : fallbackChords[i % fallbackChords.length].notes
                }));
                window.OCTAVE_IDENTITY.chordsCache.set(cacheKey, enriched);
                return enriched;
            }
        }
    } catch (e) {}

    window.OCTAVE_IDENTITY.chordsCache.set(cacheKey, fallbackChords);
    return fallbackChords;
};
