// MODULE PHASE 3 — KIYOVERSE STUDIO (Mode Paysage Plein Écran + Règles de Jeu + Atelier de Milliers de Skins KIYO)
let kiyoBalance = parseInt(localStorage.getItem('kiyoverse_kiyo_test')) || 250;
let gameScore = 0;
let customSkin = JSON.parse(localStorage.getItem('kiyoverse_active_skin')) || {
    head: 'none', torso: 'classic', back: 'none', primary: '#0066FF', accent: '#FF1E42'
};

// 1. Ajouter les boutons Phase 3 dans la barre du Studio
setTimeout(() => {
    const toolbar = document.querySelector('.studio-toolbar');
    if (toolbar) {
        toolbar.innerHTML = `
            <button class="tool-btn" style="background:#0066FF;font-weight:bold;" onclick="startLandscapeTest()" id="btn-test">🎮 TESTER</button>
            <button class="tool-btn" style="background:#FF1E42;font-weight:bold;" onclick="openSkinShop()">👕 Skins (KIYO)</button>
            <button class="tool-btn" onclick="addInteractiveObj('coin')">🪙 + Pièce</button>
            <button class="tool-btn" onclick="addInteractiveObj('lava')">🔥 + Lave</button>
            <button class="tool-btn" onclick="addInteractiveObj('goal')">🏁 + Victoire</button>
            <button class="tool-btn" onclick="addObject('cube')">+ Bloc</button>
            <button class="tool-btn" onclick="addObject('pillar')">+ Pilier</button>
            <button class="tool-btn" onclick="moveSelObj(-1, 0, 0)">⬅️ X-</button>
            <button class="tool-btn" onclick="moveSelObj(1, 0, 0)">➡️ X+</button>
            <button class="tool-btn" onclick="moveSelObj(0, 0, -1)">⬆️ Z-</button>
            <button class="tool-btn" onclick="moveSelObj(0, 0, 1)">⬇️ Z+</button>
            <button class="tool-btn" onclick="moveSelObj(0, 1, 0)">🔼 Haut</button>
            <button class="tool-btn" onclick="colorSelObj()">🎨 Couleur</button>
            <button class="tool-btn" style="border-color:#FF1E42;color:#FF1E42;" onclick="deleteSelObj()">🗑️</button>
        `;
    }
    injectSkinModalAndHUD();
}, 1500);


// 2. HUD en jeu (Mode Horizontal Plein Écran) + Boutique de Milliers de Skins
function injectSkinModalAndHUD() {
    if (document.getElementById('game-hud')) return;
    const hudHTML = `
        <div id="game-hud" style="display:none; position:fixed; top:12px; left:16px; right:16px; justify-content:space-between; align-items:center; z-index:300; pointer-events:none;">
            <div style="background:rgba(6,7,14,0.85); border:1px solid #0066FF; padding:8px 14px; border-radius:10px; font-weight:bold; font-size:0.9rem;">
                ⭐ Score : <span id="hud-score">0</span> &nbsp;|&nbsp; 💎 <span id="hud-kiyo">${kiyoBalance}</span> KIYO <span style="font-size:0.7rem;color:#8A94A6;">(Test Fictif)</span>
            </div>
            <button onclick="stopLandscapeTest()" style="pointer-events:auto; background:#FF1E42; color:#fff; border:none; padding:10px 16px; border-radius:10px; font-weight:bold; font-size:0.9rem; box-shadow:0 4px 12px rgba(255,30,66,0.4);">⏹️ Quitter le jeu</button>
        </div>

        <div id="skin-modal" class="modal" style="z-index:400;">
            <div class="modal-content" style="max-width:480px;">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:14px;">
                    <h2>Atelier de Skins 3D</h2>
                    <span class="badge">💎 <span id="shop-kiyo">${kiyoBalance}</span> KIYO (Fictif)</span>
                </div>
                <p style="font-size:0.8rem; color:#8A94A6; margin-bottom:14px;">Combinez les pièces pour créer parmi +6 000 skins uniques. Solde de test 100% fictif.</p>
                
                <div class="form-group">
                    <label>Casque / Tête (Rareté : Rare - 50 KIYO Test)</label>
                    <select id="skin-head">
                        <option value="none">Classique (Gratuit)</option>
                        <option value="visor">Visière Cyber Néon (50 KIYO)</option>
                        <option value="crown">Couronne Royale Dorée (100 KIYO)</option>
                        <option value="horns">Cornes de Dragon (80 KIYO)</option>
                        <option value="hood">Capuche Ninja (60 KIYO)</option>
                    </select>
                </div>
                <div class="form-group">
                    <label>Armure / Tenue (Rareté : Épique - 80 KIYO Test)</label>
                    <select id="skin-torso">
                        <option value="classic">T-Shirt Créateur (Gratuit)</option>
                        <option value="armor">Armure Cyber Plaques (80 KIYO)</option>
                        <option value="core">Réacteur Lumineux (120 KIYO)</option>
                    </select>
                </div>
                <div class="form-group">
                    <label>Accessoire Dorsal (Rareté : Légendaire - 150 KIYO Test)</label>
                    <select id="skin-back">
                        <option value="none">Aucun (Gratuit)</option>
                        <option value="wings">Ailes d'Énergie (150 KIYO)</option>
                        <option value="sword">Sabre Cyber Dorsal (100 KIYO)</option>
                        <option value="jetpack">Jetpack Double (120 KIYO)</option>
                    </select>
                </div>
                <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; margin-bottom:16px;">
                    <div>
                        <label style="font-size:0.8rem; color:#8A94A6;">Couleur Principale</label>
                        <input type="color" id="skin-primary" value="${customSkin.primary}" style="width:100%; height:42px; border:none; background:none;">
                    </div>
                    <div>
                        <label style="font-size:0.8rem; color:#8A94A6;">Couleur Néon / Détails</label>
                        <input type="color" id="skin-accent" value="${customSkin.accent}" style="width:100%; height:42px; border:none; background:none;">
                    </div>
                </div>
                <div style="display:flex; gap:10px;">
                    <button class="btn btn-secondary" style="flex:1;" onclick="closeSkinShop()">Fermer</button>
                    <button class="btn btn-blue" style="flex:2;" onclick="buyAndEquipSkin()">Débloquer & Équiper (KIYO Test)</button>
                </div>
            </div>
        </div>
    `;
    document.body.insertAdjacentHTML('beforeend', hudHTML);
}

function openSkinShop() {
    document.getElementById('shop-kiyo').innerText = kiyoBalance;
    document.getElementById('skin-head').value = customSkin.head;
    document.getElementById('skin-torso').value = customSkin.torso;
    document.getElementById('skin-back').value = customSkin.back;
    document.getElementById('skin-modal').style.display = 'block';
}
function closeSkinShop() { document.getElementById('skin-modal').style.display = 'none'; }

function buyAndEquipSkin() {
    const head = document.getElementById('skin-head').value;
    const torso = document.getElementById('skin-torso').value;
    const back = document.getElementById('skin-back').value;
    let cost = 0;
    if (head !== 'none') cost += 50;
    if (torso !== 'classic') cost += 80;
    if (back !== 'none') cost += 100;

    if (kiyoBalance < cost) {
        alert(`Solde insuffisant (${cost} KIYO Test requis). Ramassez des pièces ou atteignez un portail Victoire en testant un jeu pour gagner des KIYO fictifs !`);
        return;
    }
    kiyoBalance -= cost;
    localStorage.setItem('kiyoverse_kiyo_test', kiyoBalance);
    customSkin = {
        head, torso, back,
        primary: document.getElementById('skin-primary').value,
        accent: document.getElementById('skin-accent').value
    };
    localStorage.setItem('kiyoverse_active_skin', JSON.stringify(customSkin));
    closeSkinShop();
    document.getElementById('status-msg').innerText = `✅ Skin équipé ! Solde restant : ${kiyoBalance} KIYO (Test Fictif)`;
}

// 3. Surcharger la construction du personnage pour afficher le Skin 3D complet
buildRobloxCharacter = function() {
    if (playerGroup) scene.remove(playerGroup);
    playerGroup = new THREE.Group();

    const skinMat = new THREE.MeshStandardMaterial({ color: 0xffcc99 });
    const primMat = new THREE.MeshStandardMaterial({ color: customSkin.primary, roughness: 0.3, metalness: 0.3 });
    const accMat = new THREE.MeshStandardMaterial({ color: customSkin.accent, emissive: customSkin.accent, emissiveIntensity: 0.4 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1E2338 });

    // Tête + Accessoires de tête
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 0.6), skinMat);
    head.position.y = 2.1; head.castShadow = true;
    playerGroup.add(head);

    if (customSkin.head === 'visor') {
        const visor = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.2, 0.64), accMat);
        visor.position.set(0, 2.15, 0.05); playerGroup.add(visor);
    } else if (customSkin.head === 'crown') {
        const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.25, 8), new THREE.MeshStandardMaterial({ color: 0xFFD700, metalness: 0.8 }));
        crown.position.set(0, 2.5, 0); playerGroup.add(crown);
    } else if (customSkin.head === 'horns') {
        const h1 = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.4, 8), accMat); h1.position.set(-0.25, 2.55, 0);
        const h2 = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.4, 8), accMat); h2.position.set(0.25, 2.55, 0);
        playerGroup.add(h1, h2);
    } else if (customSkin.head === 'hood') {
        const hood = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.68, 0.68), primMat); hood.position.set(0, 2.12, -0.04);
        playerGroup.add(hood);
    }

    // Torse + Armure
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.0, 0.45), primMat);
    torso.position.y = 1.3; torso.castShadow = true;
    playerGroup.add(torso);

    if (customSkin.torso === 'armor') {
        const padL = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.3, 0.55), accMat); padL.position.set(-0.65, 1.75, 0);
        const padR = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.3, 0.55), accMat); padR.position.set(0.65, 1.75, 0);
        playerGroup.add(padL, padR);
    } else if (customSkin.torso === 'core') {
        const core = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 16), accMat); core.position.set(0, 1.4, 0.22);
        playerGroup.add(core);
    }

    if (customSkin.back === 'wings') {
        const wL = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.1, 0.08), accMat); wL.position.set(-0.6, 1.5, -0.3); wL.rotation.y = 0.3;
        const wR = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.1, 0.08), accMat); wR.position.set(0.6, 1.5, -0.3); wR.rotation.y = -0.3;
        playerGroup.add(wL, wR);
    } else if (customSkin.back === 'sword') {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.5, 0.06), accMat); blade.position.set(0, 1.5, -0.3); blade.rotation.z = 0.5;
        playerGroup.add(blade);
    } else if (customSkin.back === 'jetpack') {
        const jp = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.8, 0.3), accMat); jp.position.set(0, 1.4, -0.35);
        playerGroup.add(jp);
    }

    leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.95, 0.35), skinMat); leftArm.position.set(-0.65, 1.3, 0);
    rightArm = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.95, 0.35), skinMat); rightArm.position.set(0.65, 1.3, 0);
    leftLeg = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.8, 0.4), pantsMat); leftLeg.position.set(-0.23, 0.4, 0);
    rightLeg = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.8, 0.4), pantsMat); rightLeg.position.set(0.23, 0.4, 0);

    playerGroup.add(leftArm, rightArm, leftLeg, rightLeg);
    playerPos = { x: 0, y: 0, z: 3 };
    playerGroup.position.set(playerPos.x, playerPos.y, playerPos.z);
    scene.add(playerGroup);
};

function addInteractiveObj(kind) {
    if (!scene) return;
    const rx = Math.round((Math.random() - 0.5) * 10);
    const rz = Math.round((Math.random() - 0.5) * 10);
    const color = kind === 'coin' ? '#FFD700' : (kind === 'lava' ? '#FF1E42' : '#00E676');
    const newObj = { type: kind, x: rx, y: 0.6, z: rz, color: color };
    currentProject.objects.push(newObj);
    spawnMesh(newObj);
    meshes[meshes.length - 1].userData.kind = kind;
    document.getElementById('status-msg').innerText = `Objet interactif (${kind}) ajouté !`;
}

async function startLandscapeTest() {
    if (!scene) return;
    document.querySelector('.studio-topbar').style.display = 'none';
    document.querySelector('.studio-toolbar').style.display = 'none';
    document.getElementById('status-msg').style.display = 'none';
    document.getElementById('game-hud').style.display = 'flex';
    gameScore = 0;
    document.getElementById('hud-score').innerText = gameScore;
    document.getElementById('hud-kiyo').innerText = kiyoBalance;

    try {
        if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen();
        if (screen.orientation && screen.orientation.lock) await screen.orientation.lock('landscape');
    } catch (e) {}

    setTimeout(() => {
        const c = document.getElementById('canvas-container');
        if (renderer && camera) {
            camera.aspect = c.clientWidth / c.clientHeight;
            camera.updateProjectionMatrix();
            renderer.setSize(c.clientWidth, c.clientHeight);
        }
    }, 300);

    if (!isTesting) toggleTestMode();
}

async function stopLandscapeTest() {
    try {
        if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock();
        if (document.fullscreenElement) await document.exitFullscreen();
    } catch (e) {}

    document.querySelector('.studio-topbar').style.display = 'flex';
    document.querySelector('.studio-toolbar').style.display = 'flex';
    document.getElementById('status-msg').style.display = 'block';
    document.getElementById('game-hud').style.display = 'none';

    setTimeout(() => {
        const c = document.getElementById('canvas-container');
        if (renderer && camera) {
            camera.aspect = c.clientWidth / c.clientHeight;
            camera.updateProjectionMatrix();
            renderer.setSize(c.clientWidth, c.clientHeight);
        }
    }, 300);

    if (isTesting) toggleTestMode();
}

setInterval(() => {
    if (!isTesting || !playerGroup || !meshes) return;
    meshes.forEach((m, i) => {
        if (!m.visible) return;
        const kind = (currentProject.objects[i] && currentProject.objects[i].type) || m.userData.kind;
        if (kind === 'coin') m.rotation.y += 0.08;

        const dist = Math.hypot(playerPos.x - m.position.x, playerPos.z - m.position.z);
        if (dist < 1.1 && Math.abs(playerPos.y - m.position.y) < 1.5) {
            if (kind === 'coin') {
                m.visible = false;
                gameScore += 10;
                kiyoBalance += 5;
                localStorage.setItem('kiyoverse_kiyo_test', kiyoBalance);
                document.getElementById('hud-score').innerText = gameScore;
                document.getElementById('hud-kiyo').innerText = kiyoBalance;
            } else if (kind === 'lava') {
                playerPos = { x: 0, y: 0, z: 3 };
            } else if (kind === 'goal') {
                kiyoBalance += 50;
                localStorage.setItem('kiyoverse_kiyo_test', kiyoBalance);
                alert("🏆 VICTOIRE ! Vous avez gagné +50 KIYO (Test Fictif) !");
                stopLandscapeTest();
            }
        }
    });
}, 50);
