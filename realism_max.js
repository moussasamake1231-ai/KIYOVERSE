// Architecte Monde Ouvert : Placement géographique intelligent (Zéro chevauchement)
analyzeKiyoPrompt = function() {
    const text = document.getElementById('kiyoai-prompt').value.toLowerCase();
    if (!text.trim()) { alert("Décrivez votre monde !"); return; }

    pendingAIObjects = [];
    let log = ["<strong>🌍 Plan Monde Ouvert — Réalisme Max :</strong>"];
    const color = text.includes('bleu') ? '#0066FF' : (text.includes('vert') ? '#00E676' : (text.includes('or') ? '#FFD700' : '#FF1E42'));

    let userScale = 1.0;
    const matchMult = text.match(/(\d+)\s*(fois|x)/);
    if (matchMult) {
        const num = parseFloat(matchMult[1]);
        userScale = text.includes('petit') ? Math.max(0.2, 1 / Math.min(num, 10)) : Math.min(12, Math.max(1.3, num));
    } else if (text.includes('géant') || text.includes('grand') || text.includes('immense')) {
        userScale = 1.8;
    }

    if (text.includes('château') || text.includes('forteresse') || text.includes('palais')) {
        pendingAIObjects.push({ type: 'castle', x: 0, y: 0.5, z: -38, scale: userScale });
        pendingAIObjects.push({ type: 'fire', x: -4, y: 0.5, z: -28 }, { type: 'fire', x: 4, y: 0.5, z: -28 });
        log.push(`✅ Château Royal Monumental avec braseros (Échelle ${userScale.toFixed(1)}x)`);
    }
    if (text.includes('dragon')) {
        pendingAIObjects.push({ type: 'dragon', x: 0, y: 8.5, z: -26, color: color, scale: Math.min(2.5, userScale) });
        log.push("✅ Dragon 3D sculpté survolant le château");
    }
    if (text.includes('eau') || text.includes('lac') || text.includes('rivière')) {
        pendingAIObjects.push({ type: 'water', x: 0, y: 0.5, z: -16 });
        log.push("✅ Grand lac réfléchissant");
    }
    if (text.includes('pont')) {
        pendingAIObjects.push({ type: 'bridge', x: 0, y: 0.5, z: -16 });
        log.push("✅ Pont en bois traversant le lac");
    }
    if (text.includes('ville') || text.includes('immeuble')) {
        [[-22, -22], [-22, -10], [-22, 2], [-30, -16]].forEach(p => {
            pendingAIObjects.push({ type: 'building', x: p[0], y: 0.5, z: p[1] });
        });
        log.push("✅ Quartier urbain moderne à l'Ouest (4 immeubles)");
    }
    if (text.includes('route') || text.includes('voiture')) {
        pendingAIObjects.push({ type: 'road', x: -12, y: 0.5, z: -5 });
        pendingAIObjects.push({ type: 'car', x: -12, y: 0.5, z: 4, color: '#FF1E42' }, { type: 'car', x: -12, y: 0.5, z: -10, color: '#0066FF' });
        log.push("✅ Route asphaltée et voitures 3D");
    }
    if (text.includes('arbre') || text.includes('forêt')) {
        [[16, -20], [22, -14], [18, -6], [25, 2], [15, 8], [23, 14]].forEach(p => {
            pendingAIObjects.push({ type: 'tree', x: p[0], y: 0.5, z: p[1] });
        });
        log.push("✅ Forêt dense à l'Est (6 arbres)");
    }
    if (text.includes('montagne')) {
        [[-26, -42], [26, -42], [32, -28], [-32, -30]].forEach(p => {
            pendingAIObjects.push({ type: 'mountain', x: p[0], y: 0.5, z: p[1], scale: 1.8 });
        });
        log.push("✅ Chaîne de montagnes en arrière-plan");
    }
    if (text.includes('épée')) {
        pendingAIObjects.push({ type: 'sword', x: 0, y: 1.2, z: -6 });
        log.push("✅ Épée légendaire lumineuse au centre");
    }
    if (text.includes('lumière') || text.includes('néon')) {
        [[-4, -6], [4, -6], [-4, -22], [4, -22]].forEach(p => {
            pendingAIObjects.push({ type: 'light', x: p[0], y: 0.5, z: p[1], color: '#0066FF' });
        });
        log.push("✅ Allée de lampadaires lumineux");
    }
    if (text.includes('pièce') || text.includes('or')) {
        for (let i = 0; i < 5; i++) pendingAIObjects.push({ type: 'coin', x: 0, y: 0.8, z: 2 - i * 3.5 });
        log.push("✅ Chemin de 5 pièces d'or");
    }
    pendingAIObjects.push({ type: 'goal', x: 0, y: 0.5, z: -30 });
    log.push("✅ Portail de Victoire devant le château");

    const box = document.getElementById('kiyoai-plan');
    box.innerHTML = log.join("<br>");
    box.style.display = 'block';
    document.getElementById('btn-apply-ai').disabled = false;
};
