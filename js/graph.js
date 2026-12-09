// ========================================
// FILE: js/graph.js
// ========================================

// ============================================================
// graph.js — Octave Listener Taste Graph Architecture
// Node Graph: Artist <-> Features <-> Key/Mode <-> Energy Envelope
// ============================================================

window.OCTAVE_GRAPH = {
    nodes: {}, // nodeKey -> weight
    edges: {}, // nodeKeyA:nodeKeyB -> weight
    STORAGE_KEY: 'octave_taste_graph_v1'
};

(function initGraphEngine() {
    try {
        const stored = localStorage.getItem(window.OCTAVE_GRAPH.STORAGE_KEY);
        if (stored) {
            const parsed = JSON.parse(stored);
            window.OCTAVE_GRAPH.nodes = parsed.nodes || {};
            window.OCTAVE_GRAPH.edges = parsed.edges || {};
            console.log(`Octave Graph: Loaded taste graph with ${Object.keys(window.OCTAVE_GRAPH.nodes).length} nodes.`);
        }
    } catch(e) {
        console.warn("Octave Graph: Failed to load graph cache.", e);
    }
})();

window.saveTasteGraph = () => {
    try {
        localStorage.setItem(window.OCTAVE_GRAPH.STORAGE_KEY, JSON.stringify({
            nodes: window.OCTAVE_GRAPH.nodes,
            edges: window.OCTAVE_GRAPH.edges
        }));
    } catch(e) {}
};

// Helper: Discretize continuous features into graph buckets
function getBpmBucket(tempo) {
    if (!tempo) return 'bpm_mid';
    if (tempo < 90) return 'bpm_slow';
    if (tempo <= 125) return 'bpm_mid';
    if (tempo <= 150) return 'bpm_upbeat';
    return 'bpm_fast';
}

function getEnergyBucket(energy) {
    if (energy === undefined) return 'energy_mid';
    if (energy < 0.4) return 'energy_chill';
    if (energy <= 0.75) return 'energy_mid';
    return 'energy_high';
}

function getKeyNode(key, mode) {
    if (key === undefined || key < 0) return 'key_unknown';
    const keyNames = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
    const modeName = mode === 1 ? 'Maj' : 'Min';
    return `key_${keyNames[key % 12]}_${modeName}`;
}

// Spread positive signal through Artist <-> Tag <-> BPM <-> Energy <-> Key connections
window.reinforceTasteGraph = (artistName, audioFeatures, strength = 1.0, tags = []) => {
    if (!artistName) return;

    const cleanArtist = `artist_${artistName.replace(/ - Topic$/i, '').trim().toLowerCase()}`;
    const activeNodes = [cleanArtist];

    if (audioFeatures) {
        activeNodes.push(
            getBpmBucket(audioFeatures.tempo),
            getEnergyBucket(audioFeatures.energy),
            getKeyNode(audioFeatures.key, audioFeatures.mode)
        );
    }

    if (Array.isArray(tags)) {
        tags.slice(0, 4).forEach(t => {
            const cleanTag = String(t || '').trim().toLowerCase();
            if (cleanTag) activeNodes.push(`tag_${cleanTag}`);
        });
    }

    activeNodes.forEach(node => {
        window.OCTAVE_GRAPH.nodes[node] = (window.OCTAVE_GRAPH.nodes[node] || 0) + strength;
    });

    for (let i = 0; i < activeNodes.length; i++) {
        for (let j = i + 1; j < activeNodes.length; j++) {
            const edgeKey = `${activeNodes[i]}:${activeNodes[j]}`;
            window.OCTAVE_GRAPH.edges[edgeKey] = (window.OCTAVE_GRAPH.edges[edgeKey] || 0) + (strength * 0.5);
        }
    }

    window.saveTasteGraph();
};

// Apply negative weight decay on early skips so unwanted styles drop off quickly
window.penalizeTasteGraph = (artistName, audioFeatures, penalty = 1.2, tags = []) => {
    if (!artistName) return;
    const cleanArtist = `artist_${artistName.replace(/ - Topic$/i, '').trim().toLowerCase()}`;
    const nodes = [cleanArtist];
    if (audioFeatures) {
        nodes.push(getBpmBucket(audioFeatures.tempo), getEnergyBucket(audioFeatures.energy));
    }
    if (Array.isArray(tags)) {
        tags.slice(0, 3).forEach(t => {
            const cleanTag = String(t || '').trim().toLowerCase();
            if (cleanTag) nodes.push(`tag_${cleanTag}`);
        });
    }
    nodes.forEach(n => {
        window.OCTAVE_GRAPH.nodes[n] = Math.max(-5, (window.OCTAVE_GRAPH.nodes[n] || 0) - penalty);
    });
    window.saveTasteGraph();
};

window.getTopTasteArtists = (limit = 6) => {
    return Object.entries(window.OCTAVE_GRAPH.nodes || {})
        .filter(([k, w]) => k.startsWith('artist_') && w > 0)
        .sort((a, b) => b[1] - a[1])
        .slice(0, limit)
        .map(([k]) => k.replace(/^artist_/, ''));
};

window.getTopTasteTags = (limit = 6) => {
    return Object.entries(window.OCTAVE_GRAPH.nodes || {})
        .filter(([k, w]) => k.startsWith('tag_') && w > 0)
        .sort((a, b) => b[1] - a[1])
        .slice(0, limit)
        .map(([k]) => k.replace(/^tag_/, ''));
};

// Evaluate candidate score boost via Graph Affinity (includes negative penalty support)
window.evaluateGraphAffinity = (artistName, audioFeatures, tags = []) => {
    if (!artistName) return 0;

    const cleanArtist = `artist_${artistName.replace(/ - Topic$/i, '').trim().toLowerCase()}`;
    const candidateNodes = [cleanArtist];
    if (audioFeatures) {
        candidateNodes.push(
            getBpmBucket(audioFeatures.tempo),
            getEnergyBucket(audioFeatures.energy),
            getKeyNode(audioFeatures.key, audioFeatures.mode)
        );
    }
    if (Array.isArray(tags)) {
        tags.forEach(t => candidateNodes.push(`tag_${String(t).trim().toLowerCase()}`));
    }

    let scoreBoost = 0;
    candidateNodes.forEach(node => {
        const w = window.OCTAVE_GRAPH.nodes[node];
        if (typeof w === 'number') {
            if (w > 0) scoreBoost += Math.min(10, w * 0.65);
            else if (w < 0) scoreBoost += Math.max(-15, w * 3.0);
        }
    });

    return Math.max(-25, Math.min(24, scoreBoost));
};