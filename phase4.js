// MODULE PHASE 4 — KIYOVERSE STUDIO (Moteur Universel 3D + Lumières + Flammes + Dragons + KIYO AI)
let animatedVFX = [];

setTimeout(() => {
    const toolbar = document.querySelector('.studio-toolbar');
    if (toolbar) {
        toolbar.insertAdjacentHTML('afterbegin', `
            <button class="tool-btn" style="background:linear-gradient(135deg,#0066FF,#FF1E42);font-weight:bold;" onclick="openKiyoAI()">🤖 KIYO AI</button>
            <button class="tool-btn" onclick="quickSpawn('dragon')">🐉 Dragon</button>
            <button class="tool-btn" onclick="quickSpawn('fire')">🔥 Flamme</button>
            <button class="tool-btn" onclick="quickSpawn('light')">💡 Lumière</button>
            <button class="tool-btn" onclick="quickSpawn('sword')">⚔️ Épée</button>
            <button class="tool-btn" onclick="quickSpawn('castle')">🏰 Château</button>
            <button class="tool-btn" onclick="quickSpawn('car')">🚗 Voiture</button>
        `);
    }
    injectKiyoAIModal();
}, 1800);

const baseSpawnMesh = spawnMesh;
spawnMesh = function(objData) {
    const g = new THREE.Group();
    g.position.set(objData.x, objData.y, objData.z);
    if (objData.scale) g.scale.setScalar(objData.scale);
    const t = objData.type;
    const cMain = objData.color || '#FF1E42';

    if (t === 'coin') {
        const m = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.14, 24), new THREE.MeshStandardMaterial({ color: 0xFFD700, metalness: 0.85, roughness: 0.15, emissive: 0x553300 }));
        m.rotation.z = Math.PI / 2; g.add(m);
    } else if (t === 'goal') {
        const mat = new THREE.MeshStandardMaterial({ color: 0x00E676, emissive: 0x00E676, emissiveIntensity: 0.6 });
        const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.3, 2.6, 0.3), mat); p1.position.set(-1, 0.8, 0);
        const p2 = new THREE.Mesh(new THREE.BoxGeometry(0.3, 2.6, 0.3), mat); p2.position.set(1, 0.8, 0);
        const top = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.3, 0.3), mat); top.position.set(0, 2.1, 0);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.65, 0.08, 12, 24), mat); ring.position.set(0, 1.0, 0);
        g.add(p1, p2, top, ring);
    } else if (t === 'lava') {
        const m = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.25, 2.5), new THREE.MeshStandardMaterial({ color: 0xFF1E42, emissive: 0xFF3D00, emissiveIntensity: 0.9 }));
        m.position.y = -0.35; g.add(m);
    } else if (t === 'fire') {
        const base = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.7, 0.2, 12), new THREE.MeshStandardMaterial({ color: 0x222222 }));
        base.position.y = -0.4;
        const f1 = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.4, 10), new THREE.MeshStandardMaterial({ color: 0xFF3D00, emissive: 0xFF5722, emissiveIntensity: 1 }));
        f1.position.y = 0.3;
        const f2 = new THREE.Mesh(new THREE.ConeGeometry(0.28, 1.0, 10), new THREE.MeshStandardMaterial({ color: 0xFFD600, emissive: 0xFFEA00, emissiveIntensity: 1 }));
        f2.position.y = 0.2;
        const pLight = new THREE.PointLight(0xFF5722, 1.8, 10); pLight.position.y = 1.0;
        g.add(base, f1, f2, pLight);
        animatedVFX.push({ type: 'fire', obj: f1, obj2: f2 });
    } else if (t === 'light') {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.15, 3.5, 10), new THREE.MeshStandardMaterial({ color: 0x1E2338 }));
        pole.position.y = 1.25;
        const orb = new THREE.Mesh(new THREE.SphereGeometry(0.35, 16, 16), new THREE.MeshStandardMaterial({ color: cMain, emissive: cMain, emissiveIntensity: 1 }));
        orb.position.y = 3.1;
        const pLight = new THREE.PointLight(cMain, 2.5, 16); pLight.position.y = 3.1;
        g.add(pole, orb, pLight);
    } else if (t === 'dragon') {
        const dMat = new THREE.MeshStandardMaterial({ color: objData.color || '#FF1E42', roughness: 0.3, metalness: 0.3 });
        const body = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.0, 2.8), dMat); body.position.y = 2.5;
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.7, 1.1), dMat); head.position.set(0, 3.1, 1.7);
        const tail = new THREE.Mesh(new THREE.ConeGeometry(0.4, 2.2, 8), dMat); tail.rotation.x = -Math.PI / 2; tail.position.set(0, 2.4, -2.3);
        const wL = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.1, 1.3), dMat); wL.position.set(-1.7, 2.8, 0.2);
        const wR = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.1, 1.3), dMat); wR.position.set(1.7, 2.8, 0.2);
        const breath = new THREE.Mesh(new THREE.ConeGeometry(0.5, 2.0, 10), new THREE.MeshStandardMaterial({ color: 0xFF6D00, emissive: 0xFF3D00, emissiveIntensity: 1, transparent: true, opacity: 0.85 }));
        breath.rotation.x = Math.PI / 2; breath.position.set(0, 2.9, 3.1);
        g.add(body, head, tail, wL, wR, breath);
        animatedVFX.push({ type: 'dragon', obj: g, wL, wR, baseY: objData.y });
    } else if (t === 'sword') {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.4, 0.05), new THREE.MeshStandardMaterial({ color: 0x00E5FF, emissive: 0x0066FF, emissiveIntensity: 0.8, metalness: 0.9 }));
        blade.position.y = 1.4;
        const guard = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.15, 0.2), new THREE.MeshStandardMaterial({ color: 0xFFD700, metalness: 0.8 }));
        guard.position.y = 0.2;
        const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.5, 8), new THREE.MeshStandardMaterial({ color: 0x111111 }));
        hilt.position.y = -0.1;
        g.add(blade, guard, hilt);
        animatedVFX.push({ type: 'spin', obj: g });
    } else if (t === 'castle' || t === 'building') {
        const w = t === 'castle' ? 5 : 3, h = t === 'castle' ? 5 : 6;
        const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), new THREE.MeshStandardMaterial({ color: t === 'castle' ? 0x2C3545 : 0x161B2E, roughness: 0.6 }));
        body.position.y = h / 2 - 0.5; body.castShadow = true; g.add(body);
        if (t === 'castle') {
            [[-2.5, -2.5], [2.5, -2.5], [-2.5, 2.5], [2.5, 2.5]].forEach(p => {
                const tw = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.8, 7, 12), new THREE.MeshStandardMaterial({ color: 0x1E2338 }));
                tw.position.set(p[0], 3, p[1]);
                const roof = new THREE.Mesh(new THREE.ConeGeometry(0.95, 1.5, 12), new THREE.MeshStandardMaterial({ color: 0xFF1E42 }));
                roof.position.set(p[0], 7.2, p[1]);
                g.add(tw, roof);
            });
        } else {
            const neon = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.2, 3.1), new THREE.MeshStandardMaterial({ color: 0x0066FF, emissive: 0x0066FF, emissiveIntensity: 1 }));
            neon.position.y = 4.5; g.add(neon);
        }
    } else if (t === 'car' || t === 'spaceship') {
        const body = new THREE.Mesh(t === 'spaceship' ? new THREE.CylinderGeometry(0.6, 2.2, 0.7, 20) : new THREE.BoxGeometry(1.6, 0.55, 3.0), new THREE.MeshStandardMaterial({ color: cMain, metalness: 0.7, roughness: 0.2 }));
        body.position.y = t === 'spaceship' ? 1.5 : 0.1;
        const dome = new THREE.Mesh(new THREE.SphereGeometry(0.8, 16, 16), new THREE.MeshStandardMaterial({ color: 0x00E5FF, emissive: 0x0066FF, emissiveIntensity: 0.5 }));
        dome.position.set(0, t === 'spaceship' ? 1.9 : 0.55, 0);
        g.add(body, dome);
    } else if (t === 'tree' || t === 'mountain') {
        if (t === 'mountain') {
            const mt = new THREE.Mesh(new THREE.ConeGeometry(4.5, 7, 7), new THREE.MeshStandardMaterial({ color: 0x263238, roughness: 0.9 }));
            mt.position.y = 3; g.add(mt);
        } else {
            const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 1.6, 10), new THREE.MeshStandardMaterial({ color: 0x5D4037 })); tr.position.y = 0.3;
            const lv = new THREE.Mesh(new THREE.ConeGeometry(1.4, 2.4, 10), new THREE.MeshStandardMaterial({ color: 0x00C853 })); lv.position.y = 2.0;
            g.add(tr, lv);
        }
    } else if (t === 'water' || t === 'bridge' || t === 'road') {
        const geo = t === 'bridge' ? new THREE.BoxGeometry(2.5, 0.3, 6) : new THREE.BoxGeometry(5, 0.1, 5);
        const col = t === 'water' ? 0x00B0FF : (t === 'bridge' ? 0x8D6E63 : 0x11131A);
        const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: col, roughness: t === 'water' ? 0.1 : 0.8, metalness: t === 'water' ? 0.6 : 0 }));
        m.position.y = t === 'bridge' ? 0.2 : -0.44; g.add(m);
    } else {
        baseSpawnMesh(objData); return;
    }

    g.userData.kind = t;
    scene.add(g);
    meshes.push(g);
};
function quickSpawn(type) {
    if (!scene) return;
    const obj = { type, x: Math.round((Math.random() - 0.5) * 12), y: 0.5, z: Math.round((Math.random() - 0.5) * 12), color: '#FF1E42' };
    currentProject.objects.push(obj);
    spawnMesh(obj);
    document.getElementById('status-msg').innerText = `✨ ${type.toUpperCase()} créé dans le monde !`;
}

// Animation en direct des flammes, dragons et épées
setInterval(() => {
    const now = Date.now() * 0.005;
    animatedVFX.forEach(v => {
        if (!v.obj || !v.obj.parent) return;
        if (v.type === 'fire') {
            v.obj.scale.y = 0.85 + Math.sin(now * 3) * 0.25;
            v.obj2.scale.y = 0.8 + Math.cos(now * 4) * 0.3;
        } else if (v.type === 'dragon') {
            v.obj.position.y = v.baseY + Math.sin(now) * 0.4;
            v.wL.rotation.z = Math.sin(now * 2.5) * 0.4;
            v.wR.rotation.z = -Math.sin(now * 2.5) * 0.4;
        } else if (v.type === 'spin') {
            v.obj.rotation.y += 0.04;
        }
    });
}, 30);

// Moteur KIYO AI : Analyse intelligente de longs prompts détaillés
function injectKiyoAIModal() {
    if (document.getElementById('kiyoai-modal')) return;
    document.body.insertAdjacentHTML('beforeend', `
        <div id="kiyoai-modal" class="modal" style="z-index:450;">
            <div class="modal-content" style="max-width:520px;">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
                    <h2>🤖 KIYO AI — Création Illimitée</h2>
                    <span class="badge">Moteur Procédural 3D</span>
                </div>
                <p style="font-size:0.82rem; color:#8A94A6; margin-bottom:10px;">Décrivez n'importe quel univers : dragons, flammes, lumières, épées, châteaux, villes, voitures, vaisseaux, ponts, eau, montagnes, pièces, lave...</p>
                <div class="form-group">
                    <textarea id="kiyoai-prompt" rows="4" placeholder="Ex: Je veux un château géant entouré d'eau et de montagnes avec un dragon rouge qui crache du feu, des flammes, une épée lumineuse, des lumières bleues et 5 pièces d'or !"></textarea>
                </div>
                <div id="kiyoai-plan" style="display:none; background:#06070E; border:1px solid #0066FF; border-radius:10px; padding:12px; margin-bottom:12px; font-size:0.83rem; max-height:160px; overflow-y:auto;"></div>
                <div style="display:flex; gap:8px;">
                    <button class="btn btn-secondary" style="flex:1;" onclick="document.getElementById('kiyoai-modal').style.display='none'">Fermer</button>
                    <button class="btn btn-blue" style="flex:1;" onclick="analyzeKiyoPrompt()">1. Analyser</button>
                    <button class="btn btn-primary" style="flex:1; grid-column:auto; font-size:0.9rem;" id="btn-apply-ai" onclick="executeKiyoPlan()" disabled>2. Générer 3D</button>
                </div>
            </div>
        </div>
    `);
}

let pendingAIObjects = [];
function openKiyoAI() { document.getElementById('kiyoai-modal').style.display = 'block'; }

function analyzeKiyoPrompt() {
    const raw = document.getElementById('kiyoai-prompt').value;
    const text = raw.toLowerCase();
    if (!text.trim()) { alert("Écrivez votre idée détaillée !"); return; }

    pendingAIObjects = [];
    let log = ["<strong>🧠 Analyse détaillée de KIYO AI :</strong>"];
    const color = text.includes('bleu') ? '#0066FF' : (text.includes('vert') ? '#00E676' : (text.includes('or') || text.includes('jaune') ? '#FFD700' : '#FF1E42'));
    const scale = text.includes('géant') || text.includes('immense') ? 1.6 : (text.includes('petit') ? 0.7 : 1.0);

    const catalog = [
        { keys: ['dragon'], type: 'dragon', label: 'Dragon 3D animé cracheur de feu', pos: [0, 1, -7] },
        { keys: ['flamme', 'feu', 'torche', 'incendie'], type: 'fire', label: 'Flammes animées avec lumière dynamique', pos: [-3, 0.5, -3], count: 2 },
        { keys: ['lumière', 'lampadaire', 'néon', 'éclair'], type: 'light', label: 'Éclairages néon temps réel', pos: [3, 0.5, -3], count: 2 },
        { keys: ['épée', 'arme', 'sabre', 'excalibur'], type: 'sword', label: 'Épée légendaire lumineuse rotative', pos: [0, 0.8, -2] },
        { keys: ['château', 'forteresse', 'palais', 'tour'], type: 'castle', label: 'Château fort avec 4 tours', pos: [0, 0.5, -10] },
        { keys: ['ville', 'immeuble', 'bâtiment', 'maison'], type: 'building', label: 'Immeubles futuristes', pos: [-6, 0.5, -5], count: 2 },
        { keys: ['voiture', 'course', 'auto', 'véhicule'], type: 'car', label: 'Voitures 3D', pos: [4, 0.5, 1], count: 2 },
        { keys: ['vaisseau', 'ovni', 'espace', 'fusée'], type: 'spaceship', label: 'Vaisseau spatial futuriste', pos: [-4, 1.5, -4] },
        { keys: ['arbre', 'forêt', 'nature', 'jungle'], type: 'tree', label: 'Arbres 3D', pos: [5, 0.5, -4], count: 3 },
        { keys: ['montagne', 'rocher', 'colline'], type: 'mountain', label: 'Montagnes rocheuses', pos: [-9, 0.5, -9], count: 2 },
        { keys: ['eau', 'lac', 'rivière', 'mer', 'océan'], type: 'water', label: 'Étendues d\'eau réfléchissantes', pos: [0, 0.5, -4] },
        { keys: ['pont'], type: 'bridge', label: 'Pont de traversée', pos: [0, 0.5, -4] },
        { keys: ['route', 'chemin', 'piste'], type: 'road', label: 'Route asphaltée', pos: [0, 0.5, 0] },
        { keys: ['pièce', 'trésor', 'or', 'argent'], type: 'coin', label: 'Pièces d\'or interactives (+Score)', pos: [-2, 0.6, 0], count: 5 },
        { keys: ['lave', 'piège', 'danger'], type: 'lava', label: 'Zones de lave dangereuses', pos: [2, 0.6, 1], count: 2 }
    ];

    catalog.forEach(item => {
        if (item.keys.some(k => text.includes(k))) {
            const n = item.count || 1;
            for (let i = 0; i < n; i++) {
                pendingAIObjects.push({
                    type: item.type,
                    x: item.pos[0] + (i * 3.2),
                    y: item.pos[1],
                    z: item.pos[2] + (i % 2 === 0 ? 0 : 2.5),
                    color: color,
                    scale: scale
                });
            }
            log.push(`✅ ${item.label} (x${n})`);
        }
    });

    if (pendingAIObjects.length === 0) {
        pendingAIObjects.push({ type: 'castle', x: 0, y: 0.5, z: -8, color, scale }, { type: 'dragon', x: 0, y: 1, z: -5, color, scale }, { type: 'fire', x: -3, y: 0.5, z: -3, color });
        log.push("✨ Monde épique personnalisé généré selon votre description.");
    }

    pendingAIObjects.push({ type: 'goal', x: 0, y: 0.5, z: -12 });
    log.push("✅ Portail de Victoire (+50 KIYO Test)");

    const box = document.getElementById('kiyoai-plan');
    box.innerHTML = log.join("<br>");
    box.style.display = 'block';
    document.getElementById('btn-apply-ai').disabled = false;
}

function executeKiyoPlan() {
    if (!scene || pendingAIObjects.length === 0) return;
    pendingAIObjects.forEach(obj => {
        currentProject.objects.push(obj);
        spawnMesh(obj);
    });
    document.getElementById('kiyoai-modal').style.display = 'none';
    document.getElementById('status-msg').innerText = `🤖 KIYO AI a construit ${pendingAIObjects.length} éléments 3D !`;
    pendingAIObjects = [];
}
