// MODULE PHASE 2 COMPLET — KIYOVERSE STUDIO (Joystick 360° + Sélection tactile + Skins)
let isTesting = false, selectedIdx = -1;
let playerGroup = null, leftLeg, rightLeg, leftArm, rightArm;
let playerPos = { x: 0, y: 0, z: 3 }, playerVelY = 0, isGrounded = true;
let moveDir = { x: 0, z: 0 }, walkTime = 0;
let avatarColors = { skin: '#ffcc99', shirt: '#0066FF', pants: '#1E2338' };

window.addEventListener('load', () => {
    const toolbar = document.querySelector('.studio-toolbar');
    if (toolbar) {
        toolbar.innerHTML = `
            <button class="tool-btn" style="background:#0066FF;font-weight:bold;" onclick="toggleTestMode()" id="btn-test">🎮 TESTER</button>
            <button class="tool-btn" onclick="addObject('cube')">+ Bloc</button>
            <button class="tool-btn" onclick="addObject('pillar')">+ Pilier</button>
            <button class="tool-btn" onclick="moveSelObj(-1, 0, 0)">⬅️ X-</button>
            <button class="tool-btn" onclick="moveSelObj(1, 0, 0)">➡️ X+</button>
            <button class="tool-btn" onclick="moveSelObj(0, 0, -1)">⬆️ Z-</button>
            <button class="tool-btn" onclick="moveSelObj(0, 0, 1)">⬇️ Z+</button>
            <button class="tool-btn" onclick="moveSelObj(0, 1, 0)">🔼 Haut</button>
            <button class="tool-btn" onclick="colorSelObj()">🎨 Couleur</button>
            <button class="tool-btn" onclick="changeAvatarSkin()">👕 Skin</button>
            <button class="tool-btn" onclick="changeSkyColor()">☀️ Ciel</button>
            <button class="tool-btn" style="border-color:#FF1E42;color:#FF1E42;" onclick="deleteSelObj()">🗑️</button>
        `;
    }

    const container = document.getElementById('canvas-container');
    container.addEventListener('click', (e) => {
        if (isTesting || !camera || !meshes || meshes.length === 0) return;
        const rect = renderer.domElement.getBoundingClientRect();
        const mouse = new THREE.Vector2(
            ((e.clientX - rect.left) / rect.width) * 2 - 1,
            -((e.clientY - rect.top) / rect.height) * 2 + 1
        );
        const raycaster = new THREE.Raycaster();
        raycaster.setFromCamera(mouse, camera);
        const hits = raycaster.intersectObjects(meshes);
        if (hits.length > 0) {
            selectedIdx = meshes.indexOf(hits[0].object);
            document.getElementById('status-msg').innerText = `✅ Objet #${selectedIdx + 1} sélectionné ! Utilisez X/Z/Haut/Couleur.`;
        }
    });
});

function getTargetIndex() {
    if (!meshes || meshes.length === 0) return -1;
    return (selectedIdx >= 0 && selectedIdx < meshes.length) ? selectedIdx : meshes.length - 1;
}

function moveSelObj(dx, dy, dz) {
    const idx = getTargetIndex();
    if (idx === -1) return;
    meshes[idx].position.x += dx;
    meshes[idx].position.y = Math.max(0.5, meshes[idx].position.y + dy);
    meshes[idx].position.z += dz;
    currentProject.objects[idx].x = meshes[idx].position.x;
    currentProject.objects[idx].y = meshes[idx].position.y;
    currentProject.objects[idx].z = meshes[idx].position.z;
    document.getElementById('status-msg').innerText = `Objet #${idx + 1} : X=${meshes[idx].position.x}, Y=${meshes[idx].position.y}, Z=${meshes[idx].position.z}`;
}

function colorSelObj() {
    const idx = getTargetIndex();
    if (idx === -1) return;
    const palette = ['#FF1E42', '#0066FF', '#FFFFFF', '#00E676', '#FFD600', '#1E2338'];
    const nextColor = palette[Math.floor(Math.random() * palette.length)];
    meshes[idx].material.color.set(nextColor);
    currentProject.objects[idx].color = nextColor;
}

function deleteSelObj() {
    const idx = getTargetIndex();
    if (idx === -1) return;
    scene.remove(meshes[idx]);
    meshes.splice(idx, 1);
    currentProject.objects.splice(idx, 1);
    selectedIdx = -1;
    document.getElementById('status-msg').innerText = "Objet supprimé.";
}

function changeAvatarSkin() {
    const shirts = ['#0066FF', '#FF1E42', '#FFFFFF', '#00E676', '#FF9100'];
    const next = shirts[(shirts.indexOf(avatarColors.shirt) + 1) % shirts.length];
    avatarColors.shirt = next;
    if (isTesting) buildRobloxCharacter();
    document.getElementById('status-msg').innerText = "👕 Nouveau skin appliqué au personnage !";
}

function buildRobloxCharacter() {
    if (playerGroup) scene.remove(playerGroup);
    playerGroup = new THREE.Group();

    const skinMat = new THREE.MeshStandardMaterial({ color: avatarColors.skin });
    const shirtMat = new THREE.MeshStandardMaterial({ color: avatarColors.shirt });
    const pantsMat = new THREE.MeshStandardMaterial({ color: avatarColors.pants });

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 0.6), skinMat);
    head.position.y = 2.1; head.castShadow = true;

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.0, 0.45), shirtMat);
    torso.position.y = 1.3; torso.castShadow = true;

    leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.95, 0.35), skinMat);
    leftArm.position.set(-0.65, 1.3, 0);
    rightArm = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.95, 0.35), skinMat);
    rightArm.position.set(0.65, 1.3, 0);

    leftLeg = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.8, 0.4), pantsMat);
    leftLeg.position.set(-0.23, 0.4, 0);
    rightLeg = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.8, 0.4), pantsMat);
    rightLeg.position.set(0.23, 0.4, 0);

    playerGroup.add(head, torso, leftArm, rightArm, leftLeg, rightLeg);
    playerPos = { x: 0, y: 0, z: 3 };
    playerGroup.position.set(playerPos.x, playerPos.y, playerPos.z);
    scene.add(playerGroup);
}

function setupAnalogJoystick() {
    const zone = document.getElementById('joy-zone');
    const knob = document.getElementById('joy-knob');
    if (!zone || !knob) return;

    let startX = 0, startY = 0, active = false;
    const maxDist = 45;

    zone.addEventListener('touchstart', (e) => {
        e.preventDefault(); active = true;
        const rect = zone.getBoundingClientRect();
        startX = rect.left + rect.width / 2;
        startY = rect.top + rect.height / 2;
    }, { passive: false });

    zone.addEventListener('touchmove', (e) => {
        if (!active) return; e.preventDefault();
        const t = e.touches[0];
        let dx = t.clientX - startX, dy = t.clientY - startY;
        const dist = Math.hypot(dx, dy);
        if (dist > maxDist) { dx = (dx / dist) * maxDist; dy = (dy / dist) * maxDist; }
        knob.style.transform = `translate(${dx}px, ${dy}px)`;
        moveDir.x = dx / maxDist; moveDir.z = dy / maxDist;
    }, { passive: false });

    const resetJoy = () => { active = false; knob.style.transform = 'translate(0px,0px)'; moveDir = { x: 0, z: 0 }; };
    zone.addEventListener('touchend', resetJoy);
    zone.addEventListener('touchcancel', resetJoy);
}

function toggleTestMode() {
    if (!scene) return;
    isTesting = !isTesting;
    const btn = document.getElementById('btn-test');
    let pad = document.getElementById('play-controls');

    if (!pad) {
        const padHTML = `
            <div id="play-controls" style="display:none; position:absolute; bottom:75px; left:0; width:100%; height:160px; padding:0 24px; justify-content:space-between; align-items:center; pointer-events:none; z-index:99; user-select:none; -webkit-user-select:none;">
                <div id="joy-zone" style="pointer-events:auto; width:130px; height:130px; border-radius:50%; background:rgba(255,255,255,0.06); border:2px solid rgba(255,255,255,0.2); display:flex; justify-content:center; align-items:center; touch-action:none;">
                    <div id="joy-knob" style="width:48px; height:48px; border-radius:50%; background:rgba(0,102,255,0.75); border:2px solid #fff; pointer-events:none;"></div>
                </div>
                <div id="jump-btn" style="pointer-events:auto; width:76px; height:76px; border-radius:50%; background:rgba(255,30,66,0.85); border:2px solid #fff; color:#fff; font-weight:bold; display:flex; justify-content:center; align-items:center; font-size:0.9rem; touch-action:none;">SAUT</div>
            </div>`;
        document.getElementById('canvas-container').insertAdjacentHTML('beforeend', padHTML);
        pad = document.getElementById('play-controls');
        setupAnalogJoystick();
        document.getElementById('jump-btn').addEventListener('touchstart', (e) => { e.preventDefault(); jumpPlayer(); }, { passive: false });
    }

    if (isTesting) {
        btn.innerText = "⏹️ ARRÊTER"; btn.style.background = "#FF1E42";
        pad.style.display = "flex";
        buildRobloxCharacter();
        document.getElementById('status-msg').innerText = "Glissez le joystick à gauche pour diriger votre personnage !";
    } else {
        btn.innerText = "🎮 TESTER"; btn.style.background = "#0066FF";
        pad.style.display = "none";
        moveDir = { x: 0, z: 0 };
        if (playerGroup) scene.remove(playerGroup);
        updateCameraPosition();
        document.getElementById('status-msg').innerText = "Touchez un objet pour le sélectionner ou ajoutez des blocs.";
    }
}

function jumpPlayer() { if (isGrounded) { playerVelY = 0.22; isGrounded = false; } }

setInterval(() => {
    if (!isTesting || !playerGroup || !camera) return;
    const speed = 0.14;
    playerPos.x += moveDir.x * speed;
    playerPos.z += moveDir.z * speed;

    playerPos.y += playerVelY;
    if (playerPos.y > 0) { playerVelY -= 0.015; isGrounded = false; }
    else { playerPos.y = 0; playerVelY = 0; isGrounded = true; }

    playerGroup.position.set(playerPos.x, playerPos.y, playerPos.z);

    if (Math.hypot(moveDir.x, moveDir.z) > 0.05) {
        playerGroup.rotation.y = Math.atan2(moveDir.x, moveDir.z);
        walkTime += 0.25;
        leftLeg.rotation.x = Math.sin(walkTime) * 0.6;
        rightLeg.rotation.x = -Math.sin(walkTime) * 0.6;
        leftArm.rotation.x = -Math.sin(walkTime) * 0.5;
        rightArm.rotation.x = Math.sin(walkTime) * 0.5;
    } else {
        leftLeg.rotation.x = rightLeg.rotation.x = leftArm.rotation.x = rightArm.rotation.x = 0;
    }
    camera.position.set(playerPos.x, playerPos.y + 4.5, playerPos.z + 7);
    camera.lookAt(playerPos.x, playerPos.y + 1.5, playerPos.z);
}, 20);
