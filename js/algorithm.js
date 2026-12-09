// ========================================
// FILE: js/algorithm.js
// ========================================

// ============================================================
// algorithm.js — Octave 10/10 AI Recommendation Engine
// Feature-Space Skip Zones + Identity + Session Vector + DJ Flow
// ============================================================

if (!window.escapeHTML) {
    window.escapeHTML = (str) => {
        if (!str) return '';
        const div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML;
    };
}

if (!window.INVIDIOUS || !Array.isArray(window.INVIDIOUS) || window.INVIDIOUS.length === 0) {
    window.INVIDIOUS = [
        'https://inv.nadeko.net',
        'https://invidious.nerdvpn.de',
        'https://yt.chocolatemoo53.com',
        'https://invidious.tiekoetter.com',
        'https://inv.thepixora.com',
        'https://invidious.f5.si'
    ];
}
if (typeof window.invIdx === 'undefined') {
    window.invIdx = Math.floor(Math.random() * window.INVIDIOUS.length);
}

if (window.OCTAVE) {
    if (!window.OCTAVE.artistStats) window.OCTAVE.artistStats = {};
    if (!window.OCTAVE.tasteProfile) {
        window.OCTAVE.tasteProfile = {
            energy: 0.5, valence: 0.5, danceability: 0.5,
            tempo: 120, acousticness: 0.5, instrumentalness: 0.0,
            totalCompleted: 0
        };
    }
    if (!window.OCTAVE.sessionVector) window.OCTAVE.sessionVector = null;
    if (!window.OCTAVE.userWeights) {
        window.OCTAVE.userWeights = { energy: 0.30, valence: 0.30, danceability: 0.20, tempo: 0.20 };
    }
    
    // FEATURE-SPACE SKIP ZONES GRID (Anti-Preference Memory)
    if (!window.OCTAVE.skipZones) {
        window.OCTAVE.skipZones = {};
    }
}

// ============================================================
// 1. FEATURE-SPACE SKIP ZONES ENGINE
// ============================================================

window.getZoneKey = (feat) => {
    if (!feat) return 'mid|mid|mid|maj|dry';
    const e = (feat.energy ?? 0.5) < 0.33 ? 'low' : (feat.energy ?? 0.5) < 0.66 ? 'mid' : 'high';
    const v = (feat.valence ?? 0.5) < 0.33 ? 'low' : (feat.valence ?? 0.5) < 0.66 ? 'mid' : 'high';
    const t = (feat.tempo ?? 120) < 90 ? 'slow' : (feat.tempo ?? 120) < 130 ? 'mid' : 'fast';
    const m = (feat.mode ?? 1) === 1 ? 'maj' : 'min';
    const a = (feat.acousticness ?? 0.5) < 0.5 ? 'dry' : 'wet';
    return `${e}|${v}|${t}|${m}|${a}`;
};

window.recordZoneOutcome = (feat, isSkip) => {
    if (!feat || !window.OCTAVE) return;
    const key = window.getZoneKey(feat);
    if (!window.OCTAVE.skipZones) window.OCTAVE.skipZones = {};
    
    if (!window.OCTAVE.skipZones[key]) {
        window.OCTAVE.skipZones[key] = { skips: 0, completes: 0 };
    }
    
    if (isSkip) {
        window.OCTAVE.skipZones[key].skips++;
        console.log(`Octave SkipZones: Recorded SKIP for zone [${key}] ->`, window.OCTAVE.skipZones[key]);
    } else {
        window.OCTAVE.skipZones[key].completes++;
        console.log(`Octave SkipZones: Recorded COMPLETE for zone [${key}] ->`, window.OCTAVE.skipZones[key]);
    }

    if (typeof window.saveCache === 'function') window.saveCache();
};

window.getZonePenalty = (feat) => {
    if (!feat || !window.OCTAVE || !window.OCTAVE.skipZones) return 0;
    const key = window.getZoneKey(feat);
    const zone = window.OCTAVE.skipZones[key];
    
    if (!zone) return 0;
    const total = zone.skips + zone.completes;
    if (total < 3) return 0; // Cold-start safety threshold

    const rate = zone.skips / total;
    if (rate > 0.70) return -999; // Hard reject
    if (rate > 0.40) return -30;  // Heavy penalty
    if (rate < 0.20) return +10;  // High-affinity bonus
    return 0;
};

// ============================================================
// 2. HARMONIC KEY & DJ TRANSITION FLOW
// ============================================================

function computeHarmonicCompatibility(keyA, modeA, keyB, modeB) {
    if (keyA === undefined || keyB === undefined || keyA < 0 || keyB < 0) return 0;
    const posA = (keyA * 7) % 12;
    const posB = (keyB * 7) % 12;
    const circleDist = Math.min(Math.abs(posA - posB), 12 - Math.abs(posA - posB));

    if (keyA === keyB && modeA === modeB) return 15;
    if (keyA === keyB && modeA !== modeB) return 10;
    if (circleDist === 1 && modeA === modeB) return 8;
    if (circleDist >= 4) return -10;
    return 0;
}

function computeTransitionFlowScore(currentFeat, candFeat) {
    if (!currentFeat || !candFeat) return 0;
    let flowScore = 0;

    const tempoDelta = Math.abs((currentFeat.tempo || 120) - (candFeat.tempo || 120));
    if (tempoDelta <= 10) flowScore += 10;
    else if (tempoDelta > 35) flowScore -= 15;

    const energyDelta = Math.abs((currentFeat.energy || 0.5) - (candFeat.energy || 0.5));
    if (energyDelta <= 0.15) flowScore += 10;
    else if (energyDelta >= 0.45) flowScore -= 20;

    flowScore += computeHarmonicCompatibility(currentFeat.key, currentFeat.mode, candFeat.key, candFeat.mode);
    return flowScore;
}

// ============================================================
// 3. TASTE & SESSION UPDATES
// ============================================================

window.updateAdaptiveWeights = (audioFeatures, isSkip) => {
    if (!audioFeatures || !window.OCTAVE || !window.OCTAVE.userWeights) return;
    const w = window.OCTAVE.userWeights;
    const lr = 0.02;

    if (isSkip) {
        if ((audioFeatures.energy || 0.5) > 0.7) w.energy = Math.max(0.1, w.energy - lr);
        if ((audioFeatures.tempo || 120) > 130) w.tempo = Math.max(0.1, w.tempo - lr);
    } else {
        w.energy = Math.min(0.45, w.energy + (lr * 0.5));
        w.valence = Math.min(0.45, w.valence + (lr * 0.5));
    }
    if (typeof window.saveCache === 'function') window.saveCache();
};

window.updateSessionVector = (audioFeatures) => {
    if (!audioFeatures || !window.OCTAVE) return;
    const alpha = 0.35;

    if (!window.OCTAVE.sessionVector) {
        window.OCTAVE.sessionVector = { ...audioFeatures };
    } else {
        const sv = window.OCTAVE.sessionVector;
        sv.energy = (alpha * (audioFeatures.energy || 0.5)) + ((1 - alpha) * sv.energy);
        sv.valence = (alpha * (audioFeatures.valence || 0.5)) + ((1 - alpha) * sv.valence);
        sv.danceability = (alpha * (audioFeatures.danceability || 0.5)) + ((1 - alpha) * sv.danceability);
        sv.tempo = (alpha * (audioFeatures.tempo || 120)) + ((1 - alpha) * sv.tempo);
        sv.acousticness = (alpha * (audioFeatures.acousticness || 0.5)) + ((1 - alpha) * sv.acousticness);
        sv.instrumentalness = (alpha * (audioFeatures.instrumentalness || 0.0)) + ((1 - alpha) * sv.instrumentalness);
    }
};

window.updateArtistStats = (artistName, action) => {
    if (!artistName || !window.OCTAVE) return;
    const cleanArtist = artistName.replace(/ - Topic$/i, '').trim();

    if (!window.OCTAVE.artistStats[cleanArtist]) {
        window.OCTAVE.artistStats[cleanArtist] = { plays: 0, likes: 0, skips: 0, completes: 0 };
    }

    const stats = window.OCTAVE.artistStats[cleanArtist];
    if (action === 'play') stats.plays++;
    if (action === 'like') stats.likes++;
    if (action === 'skip') stats.skips++;
    if (action === 'complete') stats.completes++;

    if (typeof window.saveCache === 'function') window.saveCache();
};

window.updateTasteProfile = (audioFeatures, artistName) => {
    if (!audioFeatures || !window.OCTAVE || !window.OCTAVE.tasteProfile) return;

    window.updateSessionVector(audioFeatures);
    window.updateAdaptiveWeights(audioFeatures, false);

    // Record Positive Outcome in Feature-Space Skip Zone
    window.recordZoneOutcome(audioFeatures, false);

    if (window.reinforceTasteGraph && artistName) {
        window.reinforceTasteGraph(artistName, audioFeatures, 1.0);
    }

    const tp = window.OCTAVE.tasteProfile;
    const n = tp.totalCompleted || 0;

    tp.energy = ((tp.energy * n) + (audioFeatures.energy || 0.5)) / (n + 1);
    tp.valence = ((tp.valence * n) + (audioFeatures.valence || 0.5)) / (n + 1);
    tp.danceability = ((tp.danceability * n) + (audioFeatures.danceability || 0.5)) / (n + 1);
    tp.tempo = ((tp.tempo * n) + (audioFeatures.tempo || 120)) / (n + 1);
    tp.acousticness = ((tp.acousticness * n) + (audioFeatures.acousticness || 0.5)) / (n + 1);
    tp.instrumentalness = ((tp.instrumentalness * n) + (audioFeatures.instrumentalness || 0.0)) / (n + 1);
    tp.totalCompleted = n + 1;

    if (typeof window.saveCache === 'function') window.saveCache();
};

// ============================================================
// 4. CANDIDATE TOURNAMENT & ZONE PENALTY EVALUATION
// ============================================================

function computeAudioDistance(featA, featB) {
    if (!featA || !featB) return 0.5;
    const w = (window.OCTAVE && window.OCTAVE.userWeights) ? window.OCTAVE.userWeights : { energy: 0.30, valence: 0.30, danceability: 0.20, tempo: 0.20 };

    const dEnergy = Math.abs((featA.energy || 0.5) - (featB.energy || 0.5));
    const dValence = Math.abs((featA.valence || 0.5) - (featB.valence || 0.5));
    const dDance = Math.abs((featA.danceability || 0.5) - (featB.danceability || 0.5));
    const dTempo = Math.min(1, Math.abs((featA.tempo || 120) - (featB.tempo || 120)) / 60);

    return Math.max(0, 1 - ((dEnergy * w.energy) + (dValence * w.valence) + (dDance * w.danceability) + (dTempo * w.tempo)));
}

function computeBlendedTargetVector() {
    const octave = window.OCTAVE || {};
    const sv = octave.sessionVector;
    const tp = octave.tasteProfile;

    if (!sv) return tp;
    return {
        energy: (0.70 * sv.energy) + (0.30 * tp.energy),
        valence: (0.70 * sv.valence) + (0.30 * tp.valence),
        danceability: (0.70 * sv.danceability) + (0.30 * tp.danceability),
        tempo: (0.70 * sv.tempo) + (0.30 * tp.tempo),
        acousticness: (0.70 * sv.acousticness) + (0.30 * tp.acousticness),
        instrumentalness: (0.70 * sv.instrumentalness) + (0.30 * tp.instrumentalness)
    };
}

function evaluateNonMusicConfidence(title, author, durationMs) {
    const badWords = ['tutorial', 'vlog', 'news', 'podcast', 'interview', 'review', 'unboxing', 'live', 'type beat', 'full album', 'documentary', 'short', 'shorts', 'tiktok', 'meme', 'reaction', 'gameplay', 'how to', 'bts', 'behind the scenes', 'teaser', 'trailer', 'audiobook', 'karaoke', 'prank', 'funny', 'compilation'];
    const text = `${title || ''} ${author || ''}`.toLowerCase();
    let confidenceScore = 100;

    badWords.forEach(word => { if (text.includes(word)) confidenceScore -= 40; });
    if (durationMs > 0 && (durationMs / 1000 < 100 || durationMs / 1000 > 480)) confidenceScore -= 50;
    return confidenceScore;
}

// Check if a candidate is just a cover/remix/alternate version of a track
function isSameSongVersion(trackA, trackB) {
    if (!trackA || !trackB || !trackA.title || !trackB.title) return false;

    const normalizeTitle = (str) => {
        return (str || '').toLowerCase()
            .replace(/\(.*\)|\[.*\]/g, '') // remove brackets & parens
            .replace(/ft\..*|feat\..*/g, '')
            .replace(/\b(remix|mix|slowed|reverb|cover|acoustic|live|version|edit|extended|instrumental|karaoke|audio|video)\b/gi, '')
            .replace(/[^a-z0-9]/g, '')
            .trim();
    };

    const normA = normalizeTitle(trackA.title);
    const normB = normalizeTitle(trackB.title);

    if (!normA || !normB) return false;
    return normA === normB || (normA.length > 5 && normB.length > 5 && (normA.includes(normB) || normB.includes(normA)));
}

async function runCandidateTournament(candidates, currentTrack, currentAudioFeatures) {
    if (!candidates || candidates.length === 0) return [];

    const octave = window.OCTAVE || {};
    const playStats = octave.playStats || {};
    const artistStats = octave.artistStats || {};
    const liked = octave.liked || {};
    const recentPlayed = octave.recentPlayed || [];
    const sessionHistory = octave.sessionHistory || [];
    const queue = octave.queue || [];

    const targetVector = computeBlendedTargetVector();
    const candidateRbIds = candidates.map(c => c.rbId).filter(Boolean);
    const candidateFeaturesMap = window.resolveAudioFeaturesBatch ? await window.resolveAudioFeaturesBatch(candidateRbIds) : {};

    const scoredCandidates = [];

    for (const cand of candidates) {
        if (!cand || !cand.title) continue;
        if (evaluateNonMusicConfidence(cand.title, cand.author, cand.durationMs) < 50) continue;

        // HARD REJECT SAME SONG VERSIONS / DUPLICATES OF CURRENT TRACK
        if (currentTrack && isSameSongVersion(currentTrack, cand)) {
            console.log(`Octave Tournament: Hard Rejected candidate "${cand.title}" (duplicate/version of current track "${currentTrack.title}").`);
            continue;
        }

        let score = 0;
        const candFeat = candidateFeaturesMap[cand.rbId];

        // 0. FEATURE-SPACE SKIP ZONES FILTER (Hard Reject / Soft Penalty)
        if (candFeat) {
            const zonePenalty = window.getZonePenalty(candFeat);
            if (zonePenalty === -999) {
                console.log(`Octave Tournament: Hard Rejected candidate "${cand.title}" via SkipZone rule.`);
                continue; // Hard Reject: Candidate falls in a >70% skip rate zone
            }
            score += zonePenalty;
        }

        // 1. Vector Similarity (+35 max)
        if (candFeat && targetVector) {
            score += (computeAudioDistance(targetVector, candFeat) * 35);
        }

        // 2. DJ Flow Transition (+25 max)
        if (candFeat && currentAudioFeatures) {
            score += computeTransitionFlowScore(currentAudioFeatures, candFeat);
        }

        // 3. TASTE GRAPH NODE AFFINITY (+20 max)
        if (candFeat && window.evaluateGraphAffinity) {
            score += window.evaluateGraphAffinity(cand.author, candFeat);
        }

        // 4. Like & Play Stats
        if (Object.values(liked).some(l => (l.rbId && l.rbId === cand.rbId) || (l.videoId && l.videoId === cand.videoId) || l.title === cand.title)) score += 25;

        const statEntry = (cand.videoId && playStats[cand.videoId]) || Object.values(playStats).find(st => st.title === cand.title);
        if (statEntry) {
            score += Math.min(15, (statEntry.completes || 0) * 4);
            score -= Math.min(30, (statEntry.skips || 0) * 10);
        }

        const cleanArtist = (cand.author || '').replace(/ - Topic$/i, '').trim();
        if (artistStats[cleanArtist]) {
            score += Math.min(15, (artistStats[cleanArtist].completes || 0) * 3);
            score -= Math.min(20, (artistStats[cleanArtist].skips || 0) * 5);
        }

        // Artist Fatigue
        const recentArtistCount = queue.slice(-3).filter(q => q.author && q.author.includes(cleanArtist)).length;
        if (recentArtistCount > 0) score -= (recentArtistCount * 15);

        // Memory Decay / Recency Penalty
        const cleanTitleLower = cand.title.toLowerCase().trim();
        const recentIdx = recentPlayed.findIndex(r => 
            (r.videoId && r.videoId === cand.videoId) || 
            (r.rbId && r.rbId === cand.rbId) || 
            (r.title && r.title.toLowerCase().trim() === cleanTitleLower)
        );
        if (recentIdx === 0) score -= 100;
        else if (recentIdx > 0 && recentIdx < 10) score -= 60;

        // Session Exclusion
        const inSessionHistory = sessionHistory.some(sId => sId === cand.videoId || (playStats[sId] && playStats[sId].title === cand.title));
        const inActiveQueue = queue.some(q => q.videoId === cand.videoId || (q.title && q.title.toLowerCase().trim() === cleanTitleLower));
        if (inSessionHistory || inActiveQueue) continue;

        if (score >= -20) {
            scoredCandidates.push({ candidate: cand, score, isUnplayedArtist: !artistStats[cleanArtist] });
        }
    }

    scoredCandidates.sort((a, b) => b.score - a.score);

    const safeWinners = scoredCandidates.slice(0, 4).map(sc => sc.candidate);
    const explorationCand = scoredCandidates.slice(4).find(sc => sc.isUnplayedArtist && sc.score >= 0);

    if (explorationCand) safeWinners.push(explorationCand.candidate);
    else if (scoredCandidates[4]) safeWinners.push(scoredCandidates[4].candidate);

    return safeWinners;
}

// ============================================================
// 5. TASTE-LOCKED AUTO-DJ & OPEN-SOURCE DISCOVERY ENGINE
// Zero Random Top-40 Leakage — Locked to Listener Graph & Audio Vectors
// ============================================================

window.calculateTrackScore = (track) => {
    if (!track || !window.OCTAVE) return 0;
    let score = 0;
    const id = track.videoId || track.id || track.title;
    const st = (window.OCTAVE.playStats && window.OCTAVE.playStats[id]) || null;
    if (st) {
        score += (st.completes || 0) * 6;
        score += (st.manual || 0) * 4;
        score -= (st.skips || 0) * 12;
    }
    if (window.OCTAVE.liked && (window.OCTAVE.liked[id] || Object.values(window.OCTAVE.liked).some(l => l.title === track.title))) {
        score += 30;
    }
    if (track.audioFeatures) {
        score += window.getZonePenalty(track.audioFeatures);
    }
    if (window.evaluateGraphAffinity) {
        score += window.evaluateGraphAffinity(track.author, track.audioFeatures, track.tags || []);
    }
    return score;
};

// Harvest taste-locked candidates from MusicBrainz related tags, Audius, KEXP, and artist clusters
async function harvestTasteLockedCandidates(currentTrack) {
    const candidates = [];
    const octave = window.OCTAVE || {};
    const topArtists = (window.getTopTasteArtists ? window.getTopTasteArtists(4) : []);
    const topTags = (window.getTopTasteTags ? window.getTopTasteTags(4) : []);

    if (currentTrack && currentTrack.author) {
        const cleanCurrentArtist = currentTrack.author.replace(/ - Topic$/i, '').trim();
        if (cleanCurrentArtist && !topArtists.includes(cleanCurrentArtist.toLowerCase())) {
            topArtists.unshift(cleanCurrentArtist);
        }
    }

    // Extract tags from current track via MusicBrainz if taste tags are sparse
    if (topTags.length === 0 && currentTrack && window.fetchMusicBrainzBundle) {
        try {
            const mb = await window.fetchMusicBrainzBundle(currentTrack);
            if (mb && mb.tags && mb.tags.length > 0) {
                topTags.push(...mb.tags.slice(0, 3));
            }
        } catch (e) {}
    }

    const activeTag = topTags[0] || 'electronic';
    const seedArtist = topArtists[0] || (currentTrack ? currentTrack.author : 'Rival Consoles');

    // Source 1: Audius Open Discovery API (Direct MP3 Streams, Genre/Artist Locked)
    try {
        const audiusQ = encodeURIComponent(topTags.length > 0 ? `${activeTag}` : seedArtist);
        const r = await fetch(`https://discoveryprovider.audius.co/v1/tracks/search?query=${audiusQ}&limit=15&app_name=octave_audio`);
        if (r.ok) {
            const d = await r.json();
            const rows = d.data || [];
            rows.forEach(item => {
                if (item && item.id && item.title && item.duration >= 95 && item.duration <= 660) {
                    candidates.push({
                        id: `audius_${item.id}`,
                        audiusId: item.id,
                        streamUrl: `https://discoveryprovider.audius.co/v1/tracks/${item.id}/stream?app_name=octave_audio`,
                        videoId: null,
                        title: item.title,
                        author: (item.user && item.user.name) || 'Audius Artist',
                        album: item.genre || 'AUDIUS OPEN',
                        year: item.release_date ? String(item.release_date).slice(0, 4) : '2024',
                        format: 'MP3 320',
                        codec: '320 KBPS • AUDIUS DIRECT',
                        duration: item.duration || 220,
                        durationMs: (item.duration || 220) * 1000,
                        thumb: (item.artwork && (item.artwork['480x480'] || item.artwork['150x150'])) || '',
                        tags: [item.genre || activeTag],
                        source: 'AUDIUS'
                    });
                }
            });
        }
    } catch (e) {}

    // Source 2: MusicBrainz Tag-Matched Peer Artists -> iTunes Catalog (Strictly same scene, NEVER Top 40!)
    try {
        const mbArtistsRes = await fetch(`https://musicbrainz.org/ws/2/artist/?query=${encodeURIComponent(`tag:"${activeTag}"`)}&limit=8&fmt=json`);
        if (mbArtistsRes.ok) {
            const mbData = await mbArtistsRes.json();
            const peerArtists = (mbData.artists || [])
                .map(a => a.name)
                .filter(name => name && name.toLowerCase() !== String(seedArtist || '').toLowerCase())
                .slice(0, 3);

            for (const peer of peerArtists) {
                try {
                    const itRes = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(peer)}&entity=song&limit=4`);
                    if (itRes.ok) {
                        const itData = await itRes.json();
                        (itData.results || []).forEach(item => {
                            if (item.trackName && item.artistName) {
                                candidates.push({
                                    videoId: null,
                                    title: item.trackName,
                                    author: item.artistName,
                                    album: item.collectionName || '',
                                    year: item.releaseDate ? item.releaseDate.slice(0, 4) : '',
                                    format: 'AAC',
                                    codec: '256 KBPS • DIRECT RESOLVE',
                                    duration: Math.round((item.trackTimeMillis || 210000) / 1000),
                                    durationMs: item.trackTimeMillis || 210000,
                                    thumb: item.artworkUrl100 ? item.artworkUrl100.replace('100x100bb', '500x500bb') : '',
                                    tags: [activeTag, item.primaryGenreName || ''].filter(Boolean),
                                    source: 'MB-PEER'
                                });
                            }
                        });
                    }
                } catch (e) {}
            }
        }
    } catch (e) {}

    // Source 3: KEXP Human-Curated DJ Feed (only keep plays that match listener's tags/artists)
    try {
        const kexpRes = await fetch('https://api.kexp.org/v2/plays/?limit=25');
        if (kexpRes.ok) {
            const kexpData = await kexpRes.json();
            const lowerTags = topTags.map(t => t.toLowerCase());
            const lowerArtists = topArtists.map(a => a.toLowerCase());
            (kexpData.results || []).forEach(play => {
                if (!play.song || !play.artist) return;
                const haystack = `${play.artist} ${play.album || ''} ${play.comment || ''}`.toLowerCase();
                const isMatch = lowerArtists.some(a => haystack.includes(a)) || lowerTags.some(t => haystack.includes(t));
                if (isMatch) {
                    candidates.push({
                        videoId: null,
                        title: play.song,
                        author: play.artist,
                        album: play.album || 'KEXP CURATED',
                        year: play.release_date ? play.release_date.slice(0, 4) : '',
                        format: 'STREAM',
                        codec: 'KEXP DJ SELECTION',
                        duration: 240,
                        durationMs: 240000,
                        thumb: play.image_uri || '',
                        tags: lowerTags.slice(0, 2),
                        source: 'KEXP'
                    });
                }
            });
        }
    } catch (e) {}

    return candidates;
}

window.activeFetchPromise = null;

window.fetchAutoDjBatch = async () => {
    if (window.activeFetchPromise) return window.activeFetchPromise;

    window.activeFetchPromise = (async () => {
        try {
            const octave = window.OCTAVE || {};
            const liked = octave.liked || {};
            const recentPlayed = octave.recentPlayed || [];
            const queue = octave.queue || [];
            const currentIndex = octave.currentIndex;

            const currentTrack = currentIndex >= 0 ? queue[currentIndex] : (recentPlayed[0] || null);
            if (window.setStatusBanner) window.setStatusBanner('AUTO-DJ // HARVESTING TASTE-LOCKED CANDIDATES...');

            const seedSet = [];
            if (currentTrack) seedSet.push(currentTrack);
            const likedList = Object.values(liked);
            if (likedList.length > 0) seedSet.push(likedList[Math.floor(Math.random() * likedList.length)]);

            const seedRbIds = [];
            for (const seed of seedSet) {
                if (window.resolveTrackToRbId) {
                    const rbId = await window.resolveTrackToRbId(seed);
                    if (rbId) seedRbIds.push(rbId);
                }
            }

            let currentAudioFeatures = (currentTrack && currentTrack.audioFeatures) || null;
            if (!currentAudioFeatures && currentTrack && currentTrack.rbId && window.resolveAudioFeaturesBatch) {
                const featMap = await window.resolveAudioFeaturesBatch([currentTrack.rbId]);
                currentAudioFeatures = featMap[currentTrack.rbId] || null;
            }

            let candidates = [];
            if (seedRbIds.length > 0 && window.resolveReccoCandidates) {
                const rbCands = await window.resolveReccoCandidates(seedRbIds);
                candidates.push(...rbCands);
            }

            // Always blend taste-locked open sources (Audius + MusicBrainz Peer Artists + KEXP) — NEVER Top 40 pop!
            if (candidates.length < 10) {
                const openCands = await harvestTasteLockedCandidates(currentTrack);
                candidates.push(...openCands);
            }

            const rankedCandidates = await runCandidateTournament(candidates, currentTrack, currentAudioFeatures);
            const resolvedWinners = [];

            for (const winner of rankedCandidates) {
                if (winner.streamUrl || winner.videoId) {
                    resolvedWinners.push(winner);
                } else {
                    // Keep metadata ready; direct audio resolves seamlessly when queued/preloaded
                    resolvedWinners.push(winner);
                }
                if (resolvedWinners.length >= 5) break;
            }

            if (resolvedWinners.length > 0 && window.OCTAVE && Array.isArray(window.OCTAVE.queue)) {
                const filteredWinners = resolvedWinners.filter(w =>
                    !window.OCTAVE.queue.some(q =>
                        (q.videoId && w.videoId && q.videoId === w.videoId) ||
                        (q.title && w.title && q.title.toLowerCase().trim() === w.title.toLowerCase().trim())
                    )
                );

                filteredWinners.forEach(w => {
                    window.OCTAVE.queue.push({
                        id: w.id || `dj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                        videoId: w.videoId || null,
                        rbId: w.rbId || null,
                        streamUrl: w.streamUrl || null,
                        title: w.title,
                        author: w.author || 'Unknown Artist',
                        album: w.album || 'AUTO-DJ SELECTION',
                        year: w.year || '',
                        format: w.format || 'FLAC',
                        codec: w.codec || 'AUTO-DJ // TASTE MATCH',
                        duration: w.duration || Math.round((w.durationMs || 225000) / 1000),
                        thumb: w.thumb || (w.videoId ? `https://i.ytimg.com/vi/${w.videoId}/hqdefault.jpg` : ''),
                        tags: w.tags || [],
                        source: w.source || 'AUTO-DJ'
                    });
                });

                if (typeof window.saveCache === 'function') window.saveCache();
                if (typeof window.renderQueue === 'function') window.renderQueue();
                if (window.setStatusBanner) {
                    window.setStatusBanner(`AUTO-DJ // QUEUED ${filteredWinners.length} TASTE-MATCHED TRACKS`);
                }
            } else if (window.setStatusBanner) {
                window.setStatusBanner('AUTO-DJ // NO NEW CANDIDATES PASSED SKIP-ZONE & TASTE FILTER');
            }

            return resolvedWinners;
        } catch (e) {
            console.warn('Octave Alg Engine Error', e);
            return [];
        } finally {
            window.activeFetchPromise = null;
        }
    })();

    return window.activeFetchPromise;
};

// ============================================================
// 6. GENRENATOR "SURPRISE ME" DISCOVERY ENGINE
// Queries Genrenator -> Audius + Archive.org FMA + Openverse Audio
// ============================================================

window.runSurpriseMe = async () => {
    if (window.setStatusBanner) window.setStatusBanner('SURPRISE ME // QUERYING GENRENATOR...');
    let genre = 'ambient techno';

    try {
        const res = await fetch('https://binaryjazz.us/wp-json/genrenator/v1/genre/');
        if (res.ok) {
            const g = await res.json();
            if (typeof g === 'string' && g.trim()) genre = g.trim();
        }
    } catch (e) {
        const fallbackGenres = ['dub techno', 'microhouse', 'krautrock', 'modular ambient', 'glitch hop', 'berlin school', 'minimal synth', 'leftfield bass'];
        genre = fallbackGenres[Math.floor(Math.random() * fallbackGenres.length)];
    }

    if (window.setStatusBanner) window.setStatusBanner(`SURPRISE ME // GENRE: ${genre.toUpperCase()} — SCANNING OPEN CATALOGS...`);

    const discovered = [];

    // 1. Audius Direct Streams
    try {
        const r = await fetch(`https://discoveryprovider.audius.co/v1/tracks/search?query=${encodeURIComponent(genre)}&limit=6&app_name=octave_audio`);
        if (r.ok) {
            const d = await r.json();
            (d.data || []).forEach(item => {
                if (item && item.id && item.title) {
                    discovered.push({
                        id: `audius_${item.id}`,
                        streamUrl: `https://discoveryprovider.audius.co/v1/tracks/${item.id}/stream?app_name=octave_audio`,
                        videoId: null,
                        title: item.title,
                        author: (item.user && item.user.name) || 'Audius Artist',
                        album: genre.toUpperCase(),
                        year: item.release_date ? String(item.release_date).slice(0, 4) : '2024',
                        format: 'MP3',
                        codec: '320 KBPS • AUDIUS',
                        duration: item.duration || 210,
                        thumb: (item.artwork && item.artwork['480x480']) || '',
                        tags: [genre],
                        source: 'AUDIUS'
                    });
                }
            });
        }
    } catch (e) {}

    // 2. Openverse CC Audio
    try {
        const r = await fetch(`https://api.openverse.org/v1/audio/?q=${encodeURIComponent(genre)}&page_size=5`);
        if (r.ok) {
            const d = await r.json();
            (d.results || []).forEach(item => {
                if (item && item.url && item.title) {
                    discovered.push({
                        id: `ov_${item.id}`,
                        streamUrl: item.url,
                        videoId: null,
                        title: item.title,
                        author: item.creator || 'Openverse CC',
                        album: `${genre.toUpperCase()} // CC`,
                        year: 'CC',
                        format: (item.filetype || 'OGG').toUpperCase().slice(0, 4),
                        codec: `OPENVERSE // ${(item.license || 'CC').toUpperCase()}`,
                        duration: item.duration ? Math.round(item.duration / 1000) : 180,
                        thumb: item.thumbnail || '',
                        tags: [genre],
                        source: 'OPENVERSE'
                    });
                }
            });
        }
    } catch (e) {}

    if (discovered.length > 0 && window.OCTAVE) {
        const insertAt = window.OCTAVE.queue.length;
        window.OCTAVE.queue.push(...discovered.slice(0, 8));
        if (typeof window.saveCache === 'function') window.saveCache();
        if (typeof window.renderQueue === 'function') window.renderQueue();
        if (typeof window.playTrackByIndex === 'function') window.playTrackByIndex(insertAt);
        if (window.setStatusBanner) {
            window.setStatusBanner(`SURPRISE ME // LOADED ${Math.min(8, discovered.length)} TRACKS IN [${genre.toUpperCase()}]`);
        }
    } else if (window.setStatusBanner) {
        window.setStatusBanner(`SURPRISE ME // NO DIRECT STREAMS FOR [${genre.toUpperCase()}], RUNNING AUTO-DJ`);
        window.fetchAutoDjBatch();
    }
};

window.generateDiscoverMix = async () => {
    await window.fetchAutoDjBatch();
};

window.smartShufflePlaylist = (plName) => {
    if (!window.OCTAVE || !window.OCTAVE.playlists) return;
    const pl = window.OCTAVE.playlists[plName];
    if (pl && pl.length > 0) {
        const sorted = [...pl].sort((a, b) => window.calculateTrackScore(b) - window.calculateTrackScore(a));
        window.OCTAVE.queue = sorted;
        window.OCTAVE.isNextTrackManual = true;
        if (typeof window.renderQueue === 'function') window.renderQueue();
        if (typeof window.playTrackByIndex === 'function') window.playTrackByIndex(0);
    }
};
