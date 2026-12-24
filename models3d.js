// MODULE MODÈLES 3D SCULPTÉS — KIYOVERSE STUDIO (Dragon Organique, Particules de Feu & Château Sculpté)
let fireParticles = [];

const ultraSpawnMesh = spawnMesh;
spawnMesh = function(objData) {
    const t = objData.type;
    const g = new THREE.Group();
    g.position.set(objData.x, objData.y, objData.z);
    if (objData.scale) g.scale.setScalar(objData.scale);

    if (t === 'dragon') {
        const scaleColor = objData.color || '#D50000';
        const bodyMat = new THREE.MeshStandardMaterial({ color: scaleColor, roughness: 0.25, metalness: 0.5 });
        const bellyMat = new THREE.MeshStandardMaterial({ color: 0xFFB300, roughness: 0.35, metalness: 0.3 });
        const clawMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.2, metalness: 0.8 });
        const fireGlow = new THREE.MeshStandardMaterial({ color: 0x00E5FF, emissive: 0x00E5FF, emissiveIntensity: 1.5 });

        // Torse musculaire profilé (Sphéroïde allongé)
        const torso = new THREE.Mesh(new THREE.SphereGeometry(0.85, 20, 20), bodyMat);
        torso.scale.set(0.85, 0.8, 1.9); torso.position.y = 2.6; torso.castShadow = true;
        g.add(torso);

        // Épines dorsales tout le long du dos et de la queue
        for (let i = 0; i < 6; i++) {
            const spike = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.45, 6), bellyMat);
            spike.position.set(0, 3.25 - i * 0.12, 0.9 - i * 0.65);
            spike.rotation.x = -0.3;
            g.add(spike);
        }

        // Cou articulé en 3 segments + Tête de dragon sculptée + Mâchoire + Cornes recourbées
        for (let n = 0; n < 3; n++) {
            const seg = new THREE.Mesh(new THREE.SphereGeometry(0.42 - n * 0.04, 14, 14), bodyMat);
            seg.position.set(0, 2.9 + n * 0.35, 1.3 + n * 0.35);
            g.add(seg);
        }
        const skull = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.42, 1.15), bodyMat);
        skull.position.set(0, 3.95, 2.45);
        const snout = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.85, 6), bodyMat);
        snout.rotation.x = Math.PI / 2; snout.position.set(0, 3.92, 3.2);
        const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.18, 0.95), bellyMat);
        jaw.position.set(0, 3.65, 2.5); jaw.rotation.x = 0.25;

        const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 10), fireGlow); eyeL.position.set(-0.34, 4.02, 2.65);
        const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 10), fireGlow); eyeR.position.set(0.34, 4.02, 2.65);

        const hornL = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.95, 10), clawMat); hornL.position.set(-0.26, 4.4, 1.95); hornL.rotation.x = -0.7; hornL.rotation.z = 0.15;
        const hornR = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.95, 10), clawMat); hornR.position.set(0.26, 4.4, 1.95); hornR.rotation.x = -0.7; hornR.rotation.z = -0.15;
        g.add(skull, snout, jaw, eyeL, eyeR, hornL, hornR);

        // Queue sinueuse en 5 segments + pointe en flèche
        for (let q = 0; q < 5; q++) {
            const tSeg = new THREE.Mesh(new THREE.SphereGeometry(0.45 - q * 0.06, 12, 12), bodyMat);
            tSeg.position.set(Math.sin(q * 0.5) * 0.25, 2.4 - q * 0.12, -1.4 - q * 0.55);
            g.add(tSeg);
        }
        const tailTip = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.8, 4), bellyMat);
        tailTip.rotation.x = -Math.PI / 2; tailTip.position.set(0.15, 1.8, -4.2);
        g.add(tailTip);

        // 4 Pattes griffues
        [[-0.65, 1.9, 0.8], [0.65, 1.9, 0.8], [-0.65, 1.9, -0.8], [0.65, 1.9, -0.8]].forEach(p => {
            const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.14, 0.9, 10), bodyMat);
            leg.position.set(p[0], p[1], p[2]);
            const claw = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.3, 6), clawMat);
            claw.position.set(p[0], p[1] - 0.45, p[2] + 0.1);
            g.add(leg, claw);
        });

        // Grandes ailes membraneuses articulées (os + 3 membranes chacune)
        const wL = new THREE.Group(); wL.position.set(-0.55, 3.0, 0.5);
        const wR = new THREE.Group(); wR.position.set(0.55, 3.0, 0.5);
        const wingMat = new THREE.MeshStandardMaterial({ color: 0x880E4F, emissive: 0x311B92, emissiveIntensity: 0.3, side: THREE.DoubleSide, roughness: 0.4 });
        for (let f = 0; f < 3; f++) {
            const ribL = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.03, 2.8, 8), clawMat);
            ribL.rotation.z = Math.PI / 2; ribL.rotation.y = (f - 1) * 0.35; ribL.position.set(-1.3, 0, (f - 1) * 0.45);
            const memL = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.75), wingMat);
            memL.rotation.x = Math.PI / 2; memL.rotation.z = (f - 1) * 0.3; memL.position.set(-1.3, -0.02, (f - 1) * 0.45);
            wL.add(ribL, memL);

            const ribR = ribL.clone(); ribR.position.x = 1.3; ribR.rotation.y = -(f - 1) * 0.35;
            const memR = memL.clone(); memR.position.x = 1.3; memR.rotation.z = -(f - 1) * 0.3;
            wR.add(ribR, memR);
        }
        g.add(wL, wR);

        // Vraies particules de flammes animées sortant de la gueule
        for (let p = 0; p < 14; p++) {
            const spark = new THREE.Mesh(
                new THREE.SphereGeometry(0.18 + Math.random() * 0.18, 8, 8),
                new THREE.MeshBasicMaterial({ color: p % 2 === 0 ? 0xFF3D00 : 0xFFD600, transparent: true, opacity: 0.9 })
            );
            g.add(spark);
            fireParticles.push({ mesh: spark, offset: p * 0.4, originZ: 3.3, originY: 3.75 });
        }

        animatedVFX.push({ type: 'dragon', obj: g, wL, wR, baseY: objData.y });
    } else {
        ultraSpawnMesh(objData);
        return;
    }

    g.userData.kind = t;
    scene.add(g);
    meshes.push(g);
};

// Animation des vraies boules de feu qui jaillissent de la gueule du dragon
setInterval(() => {
    const t = Date.now() * 0.004;
    fireParticles.forEach(fp => {
        if (!fp.mesh || !fp.mesh.parent) return;
        const cycle = (t + fp.offset) % 1.0;
        fp.mesh.position.set(
            Math.sin(t * 5 + fp.offset * 10) * (0.1 + cycle * 0.55),
            fp.originY - cycle * 0.4 + Math.cos(t * 4) * 0.1,
            fp.originZ + cycle * 3.2
        );
        const s = 1.1 - cycle * 0.85;
        fp.mesh.scale.setScalar(Math.max(0.05, s));
    });
}, 25);
