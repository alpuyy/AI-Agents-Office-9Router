import * as THREE from 'three';

function makeWoodTexture() {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ECC396'; ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = 'rgba(198,146,94,0.22)';
    for (let y = 0; y < 256; y += 14) ctx.fillRect(0, y, 256, 4 + (y % 3));
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; return tex;
}

function makeCarpetTexture(baseHex, dotHex) {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = baseHex; ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = dotHex;
    for (let y = 0; y < 128; y += 16) for (let x = (y % 32 === 0 ? 0 : 8); x < 128; x += 16) ctx.fillRect(x, y, 4, 4);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(6, 5); tex.colorSpace = THREE.SRGBColorSpace; return tex;
}

function makeSignTexture(label, bgHex) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = bgHex; ctx.fillRect(8, 8, 240, 112);
    ctx.strokeStyle = '#FFF'; ctx.lineWidth = 8; ctx.strokeRect(8, 8, 240, 112);
    ctx.fillStyle = '#2E3440'; ctx.font = 'bold 48px Segoe UI, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(label, 128, 66);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; return tex;
}

function makeCodeScreenTexture(accentHex) {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#1E2433'; ctx.fillRect(0, 0, 256, 256);
    const palette = [accentHex, '#FF9EB5', '#FFE5A5', '#BCECE0', '#C8E4FA'];
    for (let y = 10; y < 250; y += 16) {
        const indent = ((y / 16) % 3) * 18, w1 = 42 + ((y * 7) % 85);
        ctx.fillStyle = palette[(y / 16) % palette.length];
        ctx.fillRect(14 + indent, y, w1, 8);
        if (w1 < 95) { ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.fillRect(22 + indent + w1, y, 36, 8); }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace; return tex;
}

function makeKanbanTexture() {
    const c = document.createElement('canvas'); c.width = 320; c.height = 180;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#FFF'; ctx.fillRect(0, 0, 320, 180);
    ctx.strokeStyle = '#B8C4DC'; ctx.lineWidth = 8; ctx.strokeRect(4, 4, 312, 172);
    const cols = ['#FFD4B8', '#C8E4FA', '#BCECE0'];
    for (let col = 0; col < 3; col++) {
        const cx = 22 + col * 98;
        ctx.fillStyle = cols[col]; ctx.fillRect(cx, 18, 82, 18);
        for (let row = 0; row < 3; row++) {
            if ((col + row) % 2 === 0 || row === 0) {
                ctx.fillStyle = cols[(col + row) % 3]; ctx.fillRect(cx + 6, 46 + row * 38, 70, 28);
            }
        }
    }
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; return tex;
}

export function buildWorld(scene) {
    scene.add(new THREE.HemisphereLight(0xFFFDF9, 0xD6D8F0, 1.15));
    const dir = new THREE.DirectionalLight(0xFFF9EE, 0.95);
    dir.position.set(22, 32, 18); dir.castShadow = true; dir.shadow.mapSize.set(2048, 2048);
    dir.shadow.camera.near = 5; dir.shadow.camera.far = 85;
    const d = 24;
    dir.shadow.camera.left = -d; dir.shadow.camera.right = d; dir.shadow.camera.top = d; dir.shadow.camera.bottom = -d;
    dir.shadow.bias = -0.0005; scene.add(dir);

    const ground = new THREE.Mesh(new THREE.PlaneGeometry(110, 110), new THREE.MeshStandardMaterial({ color: 0xBDE4D8, roughness: 0.9 }));
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

    const sidewalk = new THREE.Mesh(new THREE.BoxGeometry(96, 0.18, 11), new THREE.MeshStandardMaterial({ color: 0xE6EAF4, roughness: 0.8 }));
    sidewalk.position.set(0, 0.09, -18); sidewalk.receiveShadow = true; scene.add(sidewalk);

    const road = new THREE.Mesh(new THREE.BoxGeometry(96, 0.12, 7.5), new THREE.MeshStandardMaterial({ color: 0x8D96A8, roughness: 0.85 }));
    road.position.set(0, 0.06, -18.5); road.receiveShadow = true; scene.add(road);

    for (let x = -40; x <= 40; x += 8) {
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.14, 0.35), new THREE.MeshBasicMaterial({ color: 0xFFF9EC }));
        stripe.position.set(x, 0.07, -18.5); scene.add(stripe);
    }

    const woodTex = makeWoodTexture(), kanbanTex = makeKanbanTexture();
    const codeTextures = [makeCodeScreenTexture('#90E0EF'), makeCodeScreenTexture('#FFB5E8'), makeCodeScreenTexture('#B5EAD7')];
    const desks = [], serverLeds = [];

    function createPottedPlant(potColor) {
        const g = new THREE.Group();
        const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.28, 0.55, 16), new THREE.MeshStandardMaterial({ color: potColor, roughness: 0.5 }));
        pot.position.y = 0.28; pot.castShadow = true; g.add(pot);
        const leafMat = new THREE.MeshStandardMaterial({ color: 0x6BCB9F, roughness: 0.55 });
        for (const p of [{ x: 0, y: 0.85, z: 0, s: 0.45 }, { x: -0.22, y: 0.72, z: 0.14, s: 0.32 }, { x: 0.22, y: 0.74, z: -0.12, s: 0.34 }]) {
            const puff = new THREE.Mesh(new THREE.SphereGeometry(p.s, 14, 14), leafMat);
            puff.position.set(p.x, p.y, p.z); puff.castShadow = true; g.add(puff);
        }
        return g;
    }

    function createServerRack(x, z, accentColor) {
        const g = new THREE.Group();
        const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.25, 0.95), new THREE.MeshStandardMaterial({ color: 0x3B4252, roughness: 0.45 }));
        chassis.position.y = 1.12; chassis.castShadow = chassis.receiveShadow = true; g.add(chassis);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.16, 1.0), new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.35 }));
        cap.position.y = 2.28; g.add(cap);
        const ledPalette = [0x5EF2D6, 0xFF9EB5, 0xFFE5A5, 0x90E0EF];
        for (let row = 0; row < 5; row++) {
            const slot = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.22, 0.06), new THREE.MeshStandardMaterial({ color: 0x2E3440, roughness: 0.5 }));
            slot.position.set(0, 0.45 + row * 0.38, 0.48); g.add(slot);
            for (let col = 0; col < 3; col++) {
                const led = new THREE.Mesh(new THREE.SphereGeometry(0.038, 8, 8), new THREE.MeshBasicMaterial({ color: ledPalette[(row + col) % ledPalette.length] }));
                led.position.set(-0.28 + col * 0.18, 0.45 + row * 0.38, 0.52); g.add(led);
                serverLeds.push({ mesh: led, phase: row * 0.9 + col * 1.4 });
            }
        }
        g.position.set(x, 0.4, z); scene.add(g); return g;
    }

    function createDesk(pos, accentColor, deskIndex) {
        const g = new THREE.Group();
        g.userData = { isDesk: true, deskIndex, level: 1 };
        const top = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.18, 1.6), new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.45 }));
        top.position.y = 0.96; top.castShadow = top.receiveShadow = true; g.add(top);
        const legMat = new THREE.MeshStandardMaterial({ color: 0x6C7689, roughness: 0.5 });
        for (const lp of [{ x: -1.38, z: -0.62 }, { x: 1.38, z: -0.62 }, { x: -1.38, z: 0.62 }, { x: 1.38, z: 0.62 }]) {
            const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.92, 0.14), legMat);
            leg.position.set(lp.x, 0.46, lp.z); leg.castShadow = true; g.add(leg);
        }
        const stand = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.35, 0.22), legMat);
        stand.position.set(0, 1.15, -0.35); g.add(stand);
        const upgradeProps = new THREE.Group(); upgradeProps.name = 'upgradeProps'; g.add(upgradeProps);
        const kb = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.07, 0.32), new THREE.MeshStandardMaterial({ color: 0xFFFFFF, roughness: 0.35 }));
        kb.position.set(0, 1.08, 0.18); g.add(kb);
        const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.09, 0.2, 16), new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.4 }));
        mug.position.set(1.18, 1.15, 0.25); mug.castShadow = true; g.add(mug);
        const chairMat = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.5 });
        const seat = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.18, 0.82), chairMat);
        seat.position.set(0, 0.52, 1.05); seat.castShadow = true; g.add(seat);
        const backRest = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.72, 0.18), chairMat);
        backRest.position.set(0, 0.92, 1.38); backRest.castShadow = true; g.add(backRest);
        const basePost = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.45, 12), legMat);
        basePost.position.set(0, 0.25, 1.05); g.add(basePost);
        g.position.set(pos.x, 0.2, pos.z); return g;
    }

    function buildRoom(offsetX, offsetZ, roomCode, accentColor, carpetHex) {
        const floor = new THREE.Mesh(new THREE.BoxGeometry(13.2, 0.4, 11.2), new THREE.MeshStandardMaterial({ map: makeCarpetTexture(carpetHex, '#FFFFFF'), roughness: 0.85 }));
        floor.position.set(offsetX, 0.2, offsetZ); floor.receiveShadow = true; scene.add(floor);
        const wallT = 0.36, wallH = 1.9;
        const wallMat = new THREE.MeshStandardMaterial({ color: 0xFFF9F0, roughness: 0.55 });
        const trimMat = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.4 });
        const backW = new THREE.Mesh(new THREE.BoxGeometry(13.2, wallH, wallT), wallMat);
        backW.position.set(offsetX, wallH / 2 + 0.2, offsetZ - 5.4); backW.castShadow = backW.receiveShadow = true; scene.add(backW);
        const backTrim = new THREE.Mesh(new THREE.BoxGeometry(13.26, 0.44, wallT + 0.04), trimMat);
        backTrim.position.set(offsetX, wallH - 0.08, offsetZ - 5.4); scene.add(backTrim);
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.75), new THREE.MeshBasicMaterial({ map: makeSignTexture(roomCode, roomCode === '101' ? '#FFD4B8' : '#BCECE0') }));
        sign.position.set(offsetX, 1.35, offsetZ - 5.19); scene.add(sign);
        const kanban = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 1.25), new THREE.MeshBasicMaterial({ map: kanbanTex }));
        kanban.position.set(offsetX + (roomCode === '101' ? 3.2 : -3.2), 1.32, offsetZ - 5.19); scene.add(kanban);
        for (const side of [-1, 1]) {
            const sW = new THREE.Mesh(new THREE.BoxGeometry(wallT, wallH, 11.2), wallMat);
            sW.position.set(offsetX + side * 6.45, wallH / 2 + 0.2, offsetZ); sW.castShadow = sW.receiveShadow = true; scene.add(sW);
            const frontSeg = new THREE.Mesh(new THREE.BoxGeometry(4.6, 1.15, wallT), wallMat);
            frontSeg.position.set(offsetX + side * 4.2, 0.77, offsetZ + 5.4); frontSeg.castShadow = frontSeg.receiveShadow = true; scene.add(frontSeg);
            const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1.65, 0.44), trimMat);
            pillar.position.set(offsetX + side * 1.9, 1.02, offsetZ + 5.4); pillar.castShadow = true; scene.add(pillar);
        }
        [{ x: -3.2, z: -2.2 }, { x: 3.2, z: -2.2 }, { x: -3.2, z: 2.3 }, { x: 3.2, z: 2.3 }].forEach(p => {
            const desk = createDesk({ x: offsetX + p.x, z: offsetZ + p.z }, accentColor, desks.length);
            scene.add(desk); desks.push(desk);
        });
        const plant = createPottedPlant(accentColor);
        plant.position.set(offsetX + (roomCode === '101' ? -5.5 : 5.5), 0.4, offsetZ - 4.4); scene.add(plant);
    }

    buildRoom(-7.5, -4, '101', 0xFFD4B8, '#DCE2F0');
    buildRoom(7.5, -4, '102', 0xBCECE0, '#DCE8E5');
    createServerRack(-12.7, -8.2, 0xFFD4B8);
    createServerRack(12.7, -8.2, 0xBCECE0);

    const corridorFloor = new THREE.Mesh(new THREE.BoxGeometry(26.5, 0.22, 2.2), new THREE.MeshStandardMaterial({ color: 0xEDEFF7, roughness: 0.85 }));
    corridorFloor.position.set(0, 0.11, 2.3); corridorFloor.receiveShadow = true; scene.add(corridorFloor);

    const lobbyFloor = new THREE.Mesh(new THREE.BoxGeometry(16.5, 0.4, 10.2), new THREE.MeshStandardMaterial({ color: 0xF7F1E5, roughness: 0.75 }));
    lobbyFloor.position.set(-4, 0.2, 7.2); lobbyFloor.receiveShadow = true; scene.add(lobbyFloor);

    const mat = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.06, 2.2), new THREE.MeshStandardMaterial({ color: 0xFF9EB5, roughness: 0.8 }));
    mat.position.set(-4, 0.42, 10.8); scene.add(mat);

    const counter = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.05, 1.1), new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.45 }));
    counter.position.set(-8.2, 0.72, 4.6); counter.castShadow = counter.receiveShadow = true; scene.add(counter);

    const espresso = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.85, 0.65), new THREE.MeshStandardMaterial({ color: 0xFF9EB5, roughness: 0.35 }));
    espresso.position.set(-8.2, 1.65, 4.6); espresso.castShadow = true; scene.add(espresso);

    const steamParticles = [], steamMat = new THREE.MeshBasicMaterial({ color: 0xFFFFFF, transparent: true, opacity: 0.65 });
    for (let i = 0; i < 6; i++) {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(0.09 + (i % 3) * 0.03, 10, 10), steamMat.clone());
        puff.position.set(-8.2 + ((i % 3) - 1) * 0.14, 2.2 + i * 0.22, 4.6); scene.add(puff);
        steamParticles.push({ mesh: puff, offset: i * 0.55 });
    }

    const sofaBase = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.55, 1.35), new THREE.MeshStandardMaterial({ color: 0xC8E4FA, roughness: 0.6 }));
    sofaBase.position.set(-0.4, 0.52, 5.0); sofaBase.castShadow = true; scene.add(sofaBase);
    const sofaBack = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.7, 0.35), new THREE.MeshStandardMaterial({ color: 0xB3D8F7, roughness: 0.6 }));
    sofaBack.position.set(-0.4, 0.95, 4.5); sofaBack.castShadow = true; scene.add(sofaBack);

    const lobbyPlant = createPottedPlant(0xFFD4B8); lobbyPlant.position.set(2.5, 0.4, 3.6); scene.add(lobbyPlant);

    const restFloor = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.4, 10.2), new THREE.MeshStandardMaterial({ map: makeCarpetTexture('#EEF2FA', '#DCE4F5'), roughness: 0.65 }));
    restFloor.position.set(9.5, 0.2, 7.2); restFloor.receiveShadow = true; scene.add(restFloor);

    const restWallMat = new THREE.MeshStandardMaterial({ color: 0xE0D4FC, roughness: 0.45 });
    const restWallNorth = new THREE.Mesh(new THREE.BoxGeometry(0.36, 1.9, 2.1), restWallMat);
    restWallNorth.position.set(5.1, 1.15, 3.15); restWallNorth.castShadow = true; scene.add(restWallNorth);
    const restWallSouth = new THREE.Mesh(new THREE.BoxGeometry(0.36, 1.9, 6.1), restWallMat);
    restWallSouth.position.set(5.1, 1.15, 9.25); restWallSouth.castShadow = true; scene.add(restWallSouth);
    const restDoorHeader = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.35, 2.0), restWallMat);
    restDoorHeader.position.set(5.1, 1.92, 5.2); scene.add(restDoorHeader);

    for (let i = 0; i < 2; i++) {
        const stall = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.6, 2.2), new THREE.MeshStandardMaterial({ color: 0xFFF9F0, roughness: 0.5 }));
        stall.position.set(11.3, 1.0, 4.8 + i * 3.2); stall.castShadow = true; scene.add(stall);
    }

    const car = new THREE.Group();
    const carBody = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.85, 1.45), new THREE.MeshStandardMaterial({ color: 0xFF9EB5, roughness: 0.35 }));
    carBody.position.y = 0.62; carBody.castShadow = true; car.add(carBody);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.68, 1.25), new THREE.MeshStandardMaterial({ color: 0xFFFDF9, roughness: 0.3 }));
    cabin.position.set(-0.1, 1.22, 0); cabin.castShadow = true; car.add(cabin);
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x2E3440, roughness: 0.7 });
    for (const wp of [{ x: -0.78, z: -0.75 }, { x: 0.78, z: -0.75 }, { x: -0.78, z: 0.75 }, { x: 0.78, z: 0.75 }]) {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.22, 16), wheelMat);
        w.rotation.x = Math.PI / 2; w.position.set(wp.x, 0.32, wp.z); car.add(w);
    }
    car.position.set(-28, 0.12, -18.5); scene.add(car);

    for (let x = -26; x <= 26; x += 13) {
        const tg = new THREE.Group();
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 1.4, 12), new THREE.MeshStandardMaterial({ color: 0xA87C56 }));
        trunk.position.y = 0.7; trunk.castShadow = true; tg.add(trunk);
        const c1 = new THREE.Mesh(new THREE.SphereGeometry(1.15, 16, 16), new THREE.MeshStandardMaterial({ color: 0x7ED6A8 }));
        c1.position.y = 2.1; c1.castShadow = true; tg.add(c1);
        tg.position.set(x, 0, -13.3); scene.add(tg);
    }

    const clouds = [];
    for (let i = 0; i < 4; i++) {
        const cg = new THREE.Group();
        const cMat = new THREE.MeshStandardMaterial({ color: 0xFFFFFF, transparent: true, opacity: 0.78 });
        for (const p of [{ x: 0, y: 0, s: 1.1 }, { x: -0.95, y: -0.15, s: 0.8 }, { x: 0.95, y: -0.1, s: 0.85 }]) {
            const m = new THREE.Mesh(new THREE.SphereGeometry(p.s, 14, 14), cMat);
            m.position.set(p.x, p.y, 0); cg.add(m);
        }
        cg.position.set(-24 + i * 16, 11.5, -10 + (i % 2) * 12); scene.add(cg); clouds.push(cg);
    }

    function setDeskLevel(deskIndex, level) {
        const desk = desks[deskIndex]; if (!desk) return;
        desk.userData.level = level;
        const propGroup = desk.getObjectByName('upgradeProps'); if (!propGroup) return;
        while (propGroup.children.length > 0) propGroup.remove(propGroup.children[0]);
        const frameMat = new THREE.MeshStandardMaterial({ color: 0x2E3440, roughness: 0.4 });
        const screenMat = new THREE.MeshBasicMaterial({ map: codeTextures[(level - 1) % codeTextures.length] });
        if (level === 1) {
            const mon = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.82, 0.1), frameMat);
            mon.position.set(0, 1.55, -0.35); mon.castShadow = true; propGroup.add(mon);
            const scr = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.68), screenMat);
            scr.position.set(0, 1.55, -0.29); propGroup.add(scr);
        } else if (level === 2) {
            for (const side of [-1, 1]) {
                const mon = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.78, 0.1), frameMat);
                mon.position.set(side * 0.62, 1.55, -0.32); mon.rotation.y = -side * 0.18; mon.castShadow = true; propGroup.add(mon);
                const scr = new THREE.Mesh(new THREE.PlaneGeometry(1.02, 0.65), screenMat);
                scr.position.set(side * 0.61, 1.55, -0.26); scr.rotation.y = -side * 0.18; propGroup.add(scr);
            }
        } else {
            const ultra = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.88, 0.12), frameMat);
            ultra.position.set(-0.2, 1.58, -0.35); ultra.castShadow = true; propGroup.add(ultra);
            const scr = new THREE.Mesh(new THREE.PlaneGeometry(1.94, 0.74), screenMat);
            scr.position.set(-0.2, 1.58, -0.28); propGroup.add(scr);
            const pc = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.72, 0.56), new THREE.MeshStandardMaterial({ color: 0xFFFFFF, roughness: 0.3 }));
            pc.position.set(1.22, 1.4, -0.2); pc.castShadow = true; propGroup.add(pc);
            const rgbStrip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.56, 0.44), new THREE.MeshBasicMaterial({ color: 0xFF9EB5 }));
            rgbStrip.position.set(1.0, 1.4, -0.2); propGroup.add(rgbStrip);
        }
    }

    desks.forEach((_, idx) => setDeskLevel(idx, 1));

    return {
        desks, setDeskLevel,
        update: (dt, elapsed) => {
            car.position.x += dt * 4.5; if (car.position.x > 34) car.position.x = -34;
            clouds.forEach((c, i) => {
                c.position.x += dt * (0.45 + i * 0.12); if (c.position.x > 34) c.position.x = -34;
                c.position.y = 11.5 + Math.sin(elapsed * 0.8 + i) * 0.25;
            });
            codeTextures.forEach((tex, idx) => { tex.offset.y = (elapsed * (0.18 + idx * 0.05)) % 1; });
            serverLeds.forEach(item => { item.mesh.visible = Math.sin(elapsed * 5.5 + item.phase) > -0.2; });
            steamParticles.forEach(sp => {
                const cycle = (elapsed * 0.7 + sp.offset) % 1;
                sp.mesh.position.y = 2.15 + cycle * 1.15;
                sp.mesh.position.x = -8.2 + Math.sin(elapsed * 2.5 + sp.offset * 4) * 0.16;
                const s = 0.7 + cycle * 0.8; sp.mesh.scale.set(s, s, s);
                sp.mesh.material.opacity = (1 - cycle) * 0.6;
            });
        }
    };
}

export function createPacketSystem(scene) {
    const packets = [], pulses = [];
    function spawnPacket(startPos, endPos, colorHex = 0x5EF2D6, onArrive = null) {
        const g = new THREE.Group();
        g.add(new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 16), new THREE.MeshBasicMaterial({ color: colorHex })));
        const halo = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.42, 20), new THREE.MeshBasicMaterial({ color: 0xFFFFFF, side: THREE.DoubleSide, transparent: true, opacity: 0.88 }));
        halo.rotation.x = -Math.PI / 2; g.add(halo);
        g.position.copy(startPos); scene.add(g);
        packets.push({ mesh: g, start: startPos.clone(), end: endPos.clone(), t: 0, duration: 0.85, colorHex, onArrive });
    }
    function spawnImpactRing(pos, colorHex) {
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.25, 0.45, 24), new THREE.MeshBasicMaterial({ color: colorHex, side: THREE.DoubleSide, transparent: true, opacity: 0.95 }));
        ring.rotation.x = -Math.PI / 2; ring.position.set(pos.x, pos.y + 0.1, pos.z);
        scene.add(ring); pulses.push({ mesh: ring, t: 0, duration: 0.65 });
    }
    return {
        spawnPacket, spawnImpactRing,
        update: (dt, elapsed) => {
            for (let i = packets.length - 1; i >= 0; i--) {
                const p = packets[i]; p.t += dt / p.duration;
                const alpha = Math.min(1, p.t);
                p.mesh.position.lerpVectors(p.start, p.end, alpha);
                p.mesh.position.y += Math.sin(alpha * Math.PI) * 2.4;
                p.mesh.rotation.y = elapsed * 6;
                const s = 1 + Math.sin(alpha * Math.PI) * 0.35; p.mesh.scale.set(s, s, s);
                if (p.t >= 1) {
                    spawnImpactRing(p.end, p.colorHex);
                    if (p.onArrive) p.onArrive();
                    scene.remove(p.mesh); packets.splice(i, 1);
                }
            }
            for (let i = pulses.length - 1; i >= 0; i--) {
                const r = pulses[i]; r.t += dt / r.duration;
                const sc = 1 + r.t * 3.2; r.mesh.scale.set(sc, sc, sc);
                r.mesh.material.opacity = Math.max(0, 1 - r.t);
                if (r.t >= 1) {
                    scene.remove(r.mesh); r.mesh.geometry.dispose(); r.mesh.material.dispose(); pulses.splice(i, 1);
                }
            }
        }
    };
}
