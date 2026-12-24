// CAMÉRA LIBRE 360° AU DOIGT (Comme Roblox Mobile : glisser le doigt à droite tourne la vue)
let playCamYaw = 0, playCamPitch = 0.45, camTouchId = null, lastCamTouch = { x: 0, y: 0 };

window.addEventListener('touchstart', (e) => {
    if (!isTesting) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        // Ignorer le côté gauche réservé au joystick et les boutons d'action
        if (t.clientX > window.innerWidth * 0.38 && !t.target.closest('#joy-zone, #jump-btn, #atk-btn, button')) {
            camTouchId = t.identifier;
            lastCamTouch = { x: t.clientX, y: t.clientY };
        }
    }
}, { passive: true });

window.addEventListener('touchmove', (e) => {
    if (!isTesting || camTouchId === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === camTouchId) {
            const dx = t.clientX - lastCamTouch.x;
            const dy = t.clientY - lastCamTouch.y;
            playCamYaw -= dx * 0.008;
            playCamPitch = Math.max(0.15, Math.min(1.25, playCamPitch + dy * 0.006));
            lastCamTouch = { x: t.clientX, y: t.clientY };
        }
    }
}, { passive: true });

window.addEventListener('touchend', (e) => {
    for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === camTouchId) camTouchId = null;
    }
});

// Déplacement relatif à la caméra + Rotation fluide 360° autour du joueur
setInterval(() => {
    if (!isTesting || !playerGroup || !camera) return;
    const speed = 0.14;
    const sinY = Math.sin(playCamYaw), cosY = Math.cos(playCamYaw);

    // Le personnage avance par rapport à l'angle de la caméra
    const worldMoveX = moveDir.x * cosY + moveDir.z * sinY;
    const worldMoveZ = -moveDir.x * sinY + moveDir.z * cosY;

    playerPos.x += worldMoveX * speed;
    playerPos.z += worldMoveZ * speed;
    playerGroup.position.set(playerPos.x, playerPos.y, playerPos.z);

    if (Math.hypot(worldMoveX, worldMoveZ) > 0.05) {
        playerGroup.rotation.y = Math.atan2(worldMoveX, worldMoveZ);
    }

    const camRadius = 8.0;
    const cx = playerPos.x + Math.sin(playCamYaw) * Math.cos(playCamPitch) * camRadius;
    const cy = playerPos.y + 1.5 + Math.sin(playCamPitch) * camRadius;
    const cz = playerPos.z + Math.cos(playCamYaw) * Math.cos(playCamPitch) * camRadius;

    camera.position.set(cx, cy, cz);
    camera.lookAt(playerPos.x, playerPos.y + 1.6, playerPos.z);
}, 20);
// SYSTÈME DE TAILLE LIBRE PAR L'UTILISATEUR (Prompt intelligent + Boutons +Taille / -Taille)
setTimeout(() => {
    const toolbar = document.querySelector('.studio-toolbar');
    if (toolbar && !document.getElementById('btn-scale-up')) {
        toolbar.insertAdjacentHTML('afterbegin', `
            <button class="tool-btn" id="btn-scale-up" onclick="resizeSelectedObj(1.5)">➕ Taille</button>
            <button class="tool-btn" id="btn-scale-down" onclick="resizeSelectedObj(0.65)">➖ Taille</button>
        `);
    }
}, 2600);

function resizeSelectedObj(factor) {
    const idx = typeof getTargetIndex === 'function' ? getTargetIndex() : (meshes.length - 1);
    if (idx < 0 || !meshes[idx]) return;
    const newScale = Math.max(0.15, Math.min(40, meshes[idx].scale.x * factor));
    meshes[idx].scale.setScalar(newScale);
    if (currentProject && currentProject.objects[idx]) {
        currentProject.objects[idx].scale = newScale;
    }
    document.getElementById('status-msg').innerText = `📏 Taille de l'objet #${idx + 1} : ${newScale.toFixed(2)}x`;
}

// Améliorer l'analyse de KIYO AI pour détecter les multiplicateurs écrits par l'utilisateur (ex: "10 fois plus grand", "minuscule", "50x")
const baseAnalyzePrompt = analyzeKiyoPrompt;
analyzeKiyoPrompt = function() {
    baseAnalyzePrompt();
    const text = document.getElementById('kiyoai-prompt').value.toLowerCase();
    let userScale = 1.0;

    // Détecter un nombre suivi de "fois" ou "x" (ex: "10 fois plus grand", "5x", "100 fois")
    const matchMult = text.match(/(\d+)\s*(fois|x)/);
    if (matchMult) {
        const num = parseFloat(matchMult[1]);
        if (text.includes('petit') || text.includes('moins')) {
            userScale = Math.max(0.15, 1 / Math.min(num, 10));
        } else {
            // Plafonné à 25x pour garder un rendu fluide et visible sur mobile
            userScale = Math.min(25, Math.max(1.5, num));
        }
    } else if (text.includes('minuscule') || text.includes('tout petit')) {
        userScale = 0.35;
    } else if (text.includes('petit')) {
        userScale = 0.65;
    } else if (text.includes('immense') || text.includes('colossal') || text.includes('gigantesque')) {
        userScale = 4.0;
    } else if (text.includes('géant') || text.includes('grand')) {
        userScale = 2.2;
    }

    if (userScale !== 1.0 && pendingAIObjects.length > 0) {
        pendingAIObjects.forEach(obj => {
            if (obj.type !== 'coin' && obj.type !== 'goal') obj.scale = userScale;
        });
        const box = document.getElementById('kiyoai-plan');
        box.innerHTML += `<br>📏 <strong>Échelle personnalisée appliquée : ${userScale.toFixed(1)}x</strong>`;
    }
};
