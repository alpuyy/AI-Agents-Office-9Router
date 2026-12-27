import * as THREE from 'three';
import { AGENT_PROFILES, WORKSTATION_SLOTS } from './agents.js';

export function buildWaypointsToDestination(homeX, homeZ, destType, slotIdx) {
    const inRoom101 = homeX < 0, roomAisleX = inRoom101 ? -7.5 : 7.5, pts = [];
    if (homeZ < -3.0) pts.push({ x: roomAisleX, z: -2.8 });
    pts.push({ x: roomAisleX, z: 2.3 });
    if (destType === 'NEED_COFFEE') {
        if (!inRoom101) { pts.push({ x: 0, z: 2.3 }); pts.push({ x: -7.5, z: 2.3 }); }
        pts.push({ x: -8.0 + (slotIdx % 3) * 0.9, z: 5.6 });
    } else {
        if (inRoom101) pts.push({ x: 0, z: 2.3 });
        pts.push({ x: 3.8, z: 5.2 }); pts.push({ x: 6.2, z: 5.2 }); pts.push({ x: 8.6 + (slotIdx % 2) * 1.1, z: 5.8 });
    }
    return pts;
}

export function buildWaypointsHome(fromType, homeX, homeZ) {
    const inRoom101 = homeX < 0, roomAisleX = inRoom101 ? -7.5 : 7.5, pts = [];
    if (fromType === 'NEED_COFFEE') {
        pts.push({ x: -7.5, z: 2.3 });
        if (!inRoom101) { pts.push({ x: 0, z: 2.3 }); pts.push({ x: 7.5, z: 2.3 }); }
    } else {
        pts.push({ x: 6.2, z: 5.2 }); pts.push({ x: 3.8, z: 5.2 });
        if (inRoom101) { pts.push({ x: 0, z: 2.3 }); pts.push({ x: -7.5, z: 2.3 }); }
        else pts.push({ x: 7.5, z: 2.3 });
    }
    if (homeZ < -3.0) pts.push({ x: roomAisleX, z: -2.8 });
    pts.push({ x: homeX, z: homeZ });
    return pts;
}

export function buildCharacters(scene) {
    const workers = [];
    function createWorker(profile, id, slot) {
        const g = new THREE.Group();
        const skinMat = new THREE.MeshStandardMaterial({ color: 0xFFE6D5, roughness: 0.45 });
        const outfitMat = new THREE.MeshStandardMaterial({ color: profile.color, roughness: 0.4 });
        const hairMat = new THREE.MeshStandardMaterial({ color: 0x4A3B32, roughness: 0.5 });

        const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.35, 0.44, 8, 16), outfitMat);
        body.position.y = 0.65; body.castShadow = true; g.add(body);
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.48, 24, 24), skinMat);
        head.position.y = 1.48; head.castShadow = true; g.add(head);
        const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.5, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.55), hairMat);
        hairCap.position.set(0, 1.52, 0.03); g.add(hairCap);

        if (profile.style === 'catEars') {
            for (const side of [-1, 1]) {
                const ear = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.26, 12), outfitMat);
                ear.position.set(side * 0.28, 1.96, 0); ear.rotation.z = -side * 0.25; g.add(ear);
            }
        } else if (profile.style === 'beret') {
            const beret = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.32, 0.14, 16), outfitMat);
            beret.position.set(0.08, 1.94, 0); beret.rotation.z = -0.22; g.add(beret);
        } else if (profile.style === 'bun') {
            const bun = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 14), hairMat);
            bun.position.set(0, 2.02, 0.12); g.add(bun);
        } else if (profile.style === 'antenna') {
            const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.28, 8), outfitMat);
            stem.position.set(0, 2.05, 0); g.add(stem);
            const orb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 12), new THREE.MeshBasicMaterial({ color: 0xFF9EB5 }));
            orb.position.set(0, 2.2, 0); g.add(orb);
        }

        const eyeMat = new THREE.MeshBasicMaterial({ color: 0x2E3440 }), cheekMat = new THREE.MeshBasicMaterial({ color: 0xFF9EB5 }), eyes = [];
        for (const side of [-1, 1]) {
            const eye = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 12), eyeMat);
            eye.position.set(side * 0.16, 1.5, -0.44); g.add(eye); eyes.push(eye);
            const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 12), cheekMat);
            cheek.scale.set(1.25, 0.7, 0.5); cheek.position.set(side * 0.25, 1.38, -0.42); g.add(cheek);
        }

        const arms = [];
        for (const side of [-1, 1]) {
            const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.3, 6, 12), outfitMat);
            arm.position.set(side * 0.43, 0.86, -0.18); arm.castShadow = true; g.add(arm); arms.push(arm);
        }

        const shieldMesh = new THREE.Mesh(
            new THREE.SphereGeometry(1.15, 20, 16, 0, Math.PI * 2, 0, Math.PI * 0.65),
            new THREE.MeshBasicMaterial({ color: 0x5EF2D6, transparent: true, opacity: 0.32, wireframe: true })
        );
        shieldMesh.position.y = 0.8; shieldMesh.visible = false; g.add(shieldMesh);

        g.position.set(slot.x, 0.35, slot.z);
        g.userData = {
            id, type: 'worker', name: profile.name, role: profile.role, specialty: profile.specialty,
            systemPrompt: profile.systemPrompt, keywords: profile.keywords,
            model: '',
            homeX: slot.x, homeZ: slot.z, deskIndex: slot.deskIndex,
            energy: 100 - id * 5, state: 'WORKING', breakOrigin: 'NEED_COFFEE',
            waypoints: [], stateTimer: 0, shieldTimer: 0,
            bodyMesh: body, headMesh: head, shieldMesh, eyes, arms
        };
        return g;
    }

    function spawnWorker(index) {
        if (index >= WORKSTATION_SLOTS.length || workers.length > index) return null;
        const w = createWorker(AGENT_PROFILES[index % AGENT_PROFILES.length], index, WORKSTATION_SLOTS[index]);
        scene.add(w); workers.push(w); return w;
    }
    for (let i = 0; i < 6; i++) spawnWorker(i);

    function createPet(col) {
        const g = new THREE.Group(), mat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.45 });
        const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.36, 8, 12), mat);
        body.rotation.x = Math.PI / 2; body.position.y = 0.28; body.castShadow = true; g.add(body);
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 16), mat);
        head.position.set(0, 0.48, 0.28); head.castShadow = true; g.add(head);
        for (const side of [-1, 1]) {
            const ear = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.18, 8), mat);
            ear.position.set(side * 0.14, 0.72, 0.28); g.add(ear);
            const eye = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 10), new THREE.MeshBasicMaterial({ color: 0x2E3440 }));
            eye.position.set(side * 0.1, 0.52, 0.53); g.add(eye);
        }
        const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.22, 6, 8), mat);
        tail.position.set(0, 0.42, -0.34); tail.rotation.x = -0.6; g.add(tail);
        return g;
    }

    const cat = createPet(0xFFB88C); cat.position.set(-2.5, 0.4, 8.2); cat.userData = { type: 'pet', name: 'Mochi (Calico)', jumpTimer: 0 }; scene.add(cat);
    const dog = createPet(0xE8C39E); dog.position.set(-5.6, 0.4, 8.6); dog.userData = { type: 'pet', name: 'Boba (Corgi)', jumpTimer: 0 }; scene.add(dog);

    function followPath(w, dt, elapsed, speed) {
        const u = w.userData;
        if (!u.waypoints || u.waypoints.length === 0) return true;
        const target = u.waypoints[0], dx = target.x - w.position.x, dz = target.z - w.position.z, dist = Math.hypot(dx, dz);
        if (dist > 0.18) {
            w.position.x += (dx / dist) * speed * dt; w.position.z += (dz / dist) * speed * dt;
            w.position.y = 0.35 + Math.abs(Math.sin(elapsed * 11 + u.id)) * 0.12;
            w.rotation.y = Math.atan2(-dx, -dz);
            u.bodyMesh.scale.set(1.04, 0.95 + Math.abs(Math.sin(elapsed * 11)) * 0.08, 1.04);
            u.arms.forEach((arm, idx) => { arm.rotation.x = Math.sin(elapsed * 11 + idx * Math.PI) * 0.45; });
            return false;
        }
        w.position.x = target.x; w.position.z = target.z; u.waypoints.shift();
        return u.waypoints.length === 0;
    }

    function updateWorker(w, dt, elapsed) {
        const u = w.userData; u.stateTimer += dt;
        if (u.shieldTimer > 0) { u.shieldTimer = Math.max(0, u.shieldTimer - dt); u.shieldMesh.visible = true; u.shieldMesh.rotation.y = elapsed * 2.5; }
        else u.shieldMesh.visible = false;

        const eyeScaleY = ((elapsed + u.id * 0.7) % 3.6) > 3.45 ? 0.12 : 1.0;
        u.eyes.forEach(eye => { eye.scale.y = eyeScaleY; });

        if (u.state === 'WORKING' || u.state === 'BUSY_PROMPT') {
            w.position.x += (u.homeX - w.position.x) * Math.min(1, dt * 8);
            w.position.z += (u.homeZ - w.position.z) * Math.min(1, dt * 8);
            w.position.y = 0.35; w.rotation.y += (0 - w.rotation.y) * Math.min(1, dt * 8);
            const sm = u.state === 'BUSY_PROMPT' ? 1.8 : 1.0;
            u.bodyMesh.scale.set(1, 1 + Math.sin(elapsed * 5 * sm + u.id) * 0.035, 1);
            u.headMesh.position.y = 1.48 + Math.sin(elapsed * 5 * sm + u.id) * 0.035;
            u.headMesh.rotation.y = Math.sin(elapsed * 1.8 * sm + u.id) * 0.16;
            u.arms.forEach((arm, idx) => { arm.rotation.x = -0.85 + Math.sin(elapsed * 18 * sm + u.id + idx * Math.PI) * 0.32; });
            if (u.state === 'WORKING') {
                u.energy = Math.max(15, u.energy - dt * (0.95 + (u.id % 3) * 0.25));
                if (u.energy <= 20 && u.stateTimer > 12) {
                    const nextBreak = u.id % 2 === 0 ? 'NEED_COFFEE' : 'RESTROOM_BREAK';
                    u.state = nextBreak; u.breakOrigin = nextBreak;
                    u.waypoints = buildWaypointsToDestination(u.homeX, u.homeZ, nextBreak, u.id); u.stateTimer = 0;
                }
            }
        } else if (u.state === 'RATE_LIMITED') {
            w.position.set(u.homeX, 0.35, u.homeZ); u.headMesh.rotation.y = Math.sin(elapsed * 9) * 0.28;
            u.arms.forEach(arm => { arm.rotation.x = -0.2; });
        } else if (u.state === 'NEED_COFFEE' || u.state === 'RESTROOM_BREAK') {
            if (followPath(w, dt, elapsed, 3.4)) {
                w.position.y = 0.35; u.bodyMesh.scale.set(1, 1 + Math.sin(elapsed * 6) * 0.04, 1);
                u.energy = Math.min(100, u.energy + dt * 30);
                if (u.energy >= 99) { u.state = 'RETURNING'; u.waypoints = buildWaypointsHome(u.breakOrigin, u.homeX, u.homeZ); u.stateTimer = 0; }
            }
        } else if (u.state === 'RETURNING') {
            if (followPath(w, dt, elapsed, 3.8)) { w.position.set(u.homeX, 0.35, u.homeZ); w.rotation.y = 0; u.state = 'WORKING'; u.stateTimer = 0; }
        } else if (u.state === 'CELEBRATE') {
            const p = Math.min(1, u.stateTimer / 1.05);
            w.position.y = 0.35 + Math.sin(p * Math.PI) * 0.85; w.rotation.y = p * Math.PI * 2;
            u.arms.forEach(arm => { arm.rotation.x = -2.4; });
            if (p >= 1) { w.position.y = 0.35; w.rotation.y = 0; u.state = 'WORKING'; u.stateTimer = 0; }
        }
    }

    return {
        workers, spawnWorker,
        recallToDesk: (w) => {
            if (!w) return;
            w.userData.waypoints = []; w.userData.energy = Math.max(50, w.userData.energy);
            w.userData.state = 'BUSY_PROMPT'; w.userData.stateTimer = 0;
        },
        update: (dt, elapsed) => {
            workers.forEach(w => updateWorker(w, dt, elapsed));
            cat.position.x = -2.5 + Math.sin(elapsed * 0.85) * 2.1;
            cat.rotation.y = Math.cos(elapsed * 0.85) >= 0 ? Math.PI / 2 : -Math.PI / 2;
            cat.position.y = cat.userData.jumpTimer > 0 ? (cat.userData.jumpTimer = Math.max(0, cat.userData.jumpTimer - dt), 0.4 + Math.sin((cat.userData.jumpTimer / 0.5) * Math.PI) * 0.65) : 0.4 + Math.abs(Math.sin(elapsed * 5)) * 0.04;
            dog.position.z = 8.4 + Math.cos(elapsed * 0.95) * 1.4;
            dog.rotation.y = Math.sin(elapsed * 0.95) >= 0 ? Math.PI : 0;
            dog.position.y = dog.userData.jumpTimer > 0 ? (dog.userData.jumpTimer = Math.max(0, dog.userData.jumpTimer - dt), 0.4 + Math.sin((dog.userData.jumpTimer / 0.5) * Math.PI) * 0.65) : 0.4 + Math.abs(Math.cos(elapsed * 5)) * 0.04;
        }
    };
}
