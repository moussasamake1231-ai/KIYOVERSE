// MODULE PHASE 5 — KIYOVERSE STUDIO (Textures HD Procédérales + Modèles 3D Détaillés + Zoom Caméra)
setTimeout(() => {
    const toolbar = document.querySelector('.studio-toolbar');
    if (toolbar) {
        toolbar.insertAdjacentHTML('afterbegin', `
            <button class="tool-btn" onclick="zoomCam(-3)">🔍+</button>
            <button class="tool-btn" onclick="zoomCam(3)">🔎-</button>
        `);
    }
    if (scene) {
        scene.fog = new THREE.FogExp2(0x090d1a, 0.018);
    }
}, 2200);

function zoomCam(delta) {
    if (typeof camDist !== 'undefined') {
        camDist = Math.max(4, Math.min(35, camDist + delta));
        updateCameraPosition();
    }
}

// Générateur de Textures HD Procédérales (0 FCFA, 100% hors-ligne)
function createProceduralTex(type) {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    const ctx = c.getContext('2d');

    if (type === 'stone') {
        ctx.fillStyle = '#262d3d'; ctx.fillRect(0, 0, 256, 256);
        ctx.strokeStyle = '#121620'; ctx.lineWidth = 4;
        for (let y = 0; y < 256; y += 32) {
            const offset = (y / 32) % 2 === 0 ? 0 : 32;
            for (let x = -32; x < 256; x += 64) {
                ctx.fillStyle = (x + y) % 64 === 0 ? '#2e364a' : '#222836';
                ctx.fillRect(x + offset + 2, y + 2, 60, 28);
                ctx.strokeRect(x + offset, y, 64, 32);
            }
        }
    } else if (type === 'windows') {
        ctx.fillStyle = '#0d111f'; ctx.fillRect(0, 0, 256, 256);
        for (let y = 16; y < 240; y += 36) {
            for (let x = 18; x < 240; x += 36) {
                const lit = Math.sin(x * y) > -0.2;
                ctx.fillStyle = lit ? '#00d4ff' : '#182038';
                ctx.fillRect(x, y, 20, 24);
            }
        }
    } else if (type === 'magma') {
        ctx.fillStyle = '#3b050c'; ctx.fillRect(0, 0, 256, 256);
        for (let i = 0; i < 45; i++) {
            ctx.fillStyle = i % 2 === 0 ? '#ff1e42' : '#ff9100';
            ctx.beginPath();
            ctx.arc((i * 53) % 256, (i * 97) % 256, 14 + (i % 18), 0, Math.PI * 2);
            ctx.fill();
        }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    return tex;
}

const texStone = createProceduralTex('stone');
const texWindows = createProceduralTex('windows');
const texMagma = createProceduralTex('magma');

// Surcharge Haute Qualité des modèles 3D
const v4SpawnMesh = spawnMesh;
spawnMesh = function(objData) {
    const t = objData.type;
    const g = new THREE.Group();
    g.position.set(objData.x, objData.y, objData.z);
    if (objData.scale) g.scale.setScalar(objData.scale);

    if (t === 'dragon') {
        const dMat = new THREE.MeshStandardMaterial({ color: objData.color || '#FF1E42', roughness: 0.25, metalness: 0.45 });
        const bellyMat = new THREE.MeshStandardMaterial({ color: 0xFFD54F, roughness: 0.4 });
        const eyeMat = new THREE.MeshStandardMaterial({ color: 0x00E5FF, emissive: 0x00E5FF, emissiveIntensity: 1 });

        // Corps + Ventre blindé
        const body = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.9, 2.6), dMat); body.position.y = 2.6;
        const belly = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.2, 2.4), bellyMat); belly.position.y = 2.1;
        // Cou + Tête détaillée + Cornes + Yeux lumineux
        const neck = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.1, 0.6), dMat); neck.position.set(0, 3.2, 1.3); neck.rotation.x = 0.45;
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.55, 1.2), dMat); head.position.set(0, 3.7, 1.85);
        const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.2, 1.0), bellyMat); jaw.position.set(0, 3.35, 1.8);
        const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.15), eyeMat); eyeL.position.set(-0.38, 3.78, 2.1);
        const eyeR = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.15), eyeMat); eyeR.position.set(0.38, 3.78, 2.1);
        const hornL = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.7, 8), bellyMat); hornL.position.set(-0.25, 4.1, 1.4); hornL.rotation.x = -0.5;
        const hornR = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.7, 8), bellyMat); hornR.position.set(0.25, 4.1, 1.4); hornR.rotation.x = -0.5;
        // Queue articulée
        const tail1 = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.5, 1.6), dMat); tail1.position.set(0, 2.5, -1.9); tail1.rotation.x = -0.15;
        const tail2 = new THREE.Mesh(new THREE.ConeGeometry(0.28, 1.8, 8), dMat); tail2.position.set(0, 2.3, -3.3); tail2.rotation.x = -Math.PI / 2;
        // Ailes doubles (bras + membrane)
        const wL = new THREE.Group(); wL.position.set(-0.55, 2.9, 0.4);
        const wingMeshL = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.08, 1.4), dMat); wingMeshL.position.set(-1.4, 0, 0);
        wL.add(wingMeshL);
        const wR = new THREE.Group(); wR.position.set(0.55, 2.9, 0.4);
        const wingMeshR = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.08, 1.4), dMat); wingMeshR.position.set(1.4, 0, 0);
        wR.add(wingMeshR);
        // Souffle de feu lumineux
        const breath = new THREE.Mesh(new THREE.ConeGeometry(0.55, 2.4, 12), new THREE.MeshStandardMaterial({ color: 0xFF6D00, emissive: 0xFF3D00, emissiveIntensity: 1, transparent: true, opacity: 0.85 }));
        breath.rotation.x = Math.PI / 2; breath.position.set(0, 3.45, 3.4);

        g.add(body, belly, neck, head, jaw, eyeL, eyeR, hornL, hornR, tail1, tail2, wL, wR, breath);
        animatedVFX.push({ type: 'dragon', obj: g, wL, wR, baseY: objData.y });
    } else if (t === 'castle') {
        const stoneMat = new THREE.MeshStandardMaterial({ map: texStone, roughness: 0.7 });
        const roofMat = new THREE.MeshStandardMaterial({ color: 0xFF1E42, roughness: 0.3, metalness: 0.3 });
        const goldMat = new THREE.MeshStandardMaterial({ color: 0xFFD700, metalness: 0.8, roughness: 0.2 });

        // Donjon central + remparts + créneaux
        const keep = new THREE.Mesh(new THREE.BoxGeometry(4.5, 5.5, 4.5), stoneMat); keep.position.y = 2.25; keep.castShadow = true;
        const gate = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2.2, 0.4), new THREE.MeshStandardMaterial({ color: 0x3e2723 })); gate.position.set(0, 0.6, 2.2);
        g.add(keep, gate);

        [[-2.4, -2.4], [2.4, -2.4], [-2.4, 2.4], [2.4, 2.4]].forEach(p => {
            const tw = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.85, 7.2, 16), stoneMat); tw.position.set(p[0], 3.1, p[1]); tw.castShadow = true;
            const roof = new THREE.Mesh(new THREE.ConeGeometry(1.0, 1.8, 16), roofMat); roof.position.set(p[0], 7.5, p[1]);
            const tip = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 10), goldMat); tip.position.set(p[0], 8.45, p[1]);
            g.add(tw, roof, tip);
        });
    } else if (t === 'building') {
        const bMat = new THREE.MeshStandardMaterial({ map: texWindows, roughness: 0.2, metalness: 0.6 });
        const body = new THREE.Mesh(new THREE.BoxGeometry(3.2, 7.5, 3.2), bMat); body.position.y = 3.25; body.castShadow = true;
        const roof = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.3, 3.4), new THREE.MeshStandardMaterial({ color: 0x0066FF, emissive: 0x0066FF, emissiveIntensity: 0.8 }));
        roof.position.y = 7.1;
        g.add(body, roof);
    } else if (t === 'lava') {
        const m = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.25, 2.6), new THREE.MeshStandardMaterial({ map: texMagma, emissive: 0xFF3D00, emissiveIntensity: 0.7 }));
        m.position.y = -0.35; g.add(m);
    } else if (t === 'sword') {
        const bladeMat = new THREE.MeshStandardMaterial({ color: 0xE0F7FA, emissive: 0x00B0FF, emissiveIntensity: 0.7, metalness: 0.95, roughness: 0.1 });
        const goldMat = new THREE.MeshStandardMaterial({ color: 0xFFD700, metalness: 0.85, roughness: 0.2 });
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.3, 0.06), bladeMat); blade.position.y = 1.45;
        const tip = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.45, 4), bladeMat); tip.position.y = 2.8; tip.rotation.y = Math.PI / 4;
        const guard = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.16, 0.24), goldMat); guard.position.y = 0.25;
        const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.16), new THREE.MeshStandardMaterial({ color: 0xFF1E42, emissive: 0xFF1E42, emissiveIntensity: 1 }));
        gem.position.set(0, 0.25, 0.12);
        const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.55, 10), new THREE.MeshStandardMaterial({ color: 0x111111 })); hilt.position.y = -0.08;
        g.add(blade, tip, guard, gem, hilt);
        animatedVFX.push({ type: 'spin', obj: g });
    } else {
        v4SpawnMesh(objData);
        return;
    }

    g.userData.kind = t;
    scene.add(g);
    meshes.push(g);
};
