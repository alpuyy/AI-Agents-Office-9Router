import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { AGENT_PROFILES } from './agents.js';
import { escapeHtml, renderDeliverableMarkdown } from './markdown.js';
import { buildWorld, createPacketSystem } from './world.js';
import { buildCharacters } from './characters.js';
import { addTelemetryLog, call9RouterChat, modelForAgent, probeLocalRouter, rememberKey, RETRY_DELAY_MS, routerState, saveAgentModel, setRouterListeners } from './router.js';

window.addEventListener('error', (e) => {
    const b = document.getElementById('error-banner');
    b.style.display = 'block';
    b.textContent = '⚠️ Error: ' + e.message;
});

function createSoundFX() {
    let muted = false, ctx = null;
    function tone(f1, f2, dur, type = 'sine', vol = 0.13) {
        if (muted) return;
        try {
            if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
            if (ctx.state === 'suspended') ctx.resume();
            const osc = ctx.createOscillator(), gain = ctx.createGain();
            osc.type = type;
            osc.frequency.setValueAtTime(f1, ctx.currentTime);
            osc.frequency.exponentialRampToValueAtTime(f2, ctx.currentTime + dur);
            gain.gain.setValueAtTime(vol, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
            osc.connect(gain); gain.connect(ctx.destination);
            osc.start(); osc.stop(ctx.currentTime + dur);
        } catch (_) {}
    }
    return {
        toggleMute: () => { muted = !muted; return muted; },
        pop: () => tone(680, 380, 0.09, 'sine', 0.13),
        ting: () => tone(880, 1320, 0.16, 'triangle', 0.12),
        pet: () => tone(520, 780, 0.18, 'sine', 0.13),
        alert: () => tone(340, 220, 0.22, 'sawtooth', 0.09),
        shield: () => tone(560, 1120, 0.24, 'triangle', 0.12)
    };
}

function spawnFloatPopup(x, y, text) {
    const el = document.createElement('div');
    el.className = 'float-popup';
    el.textContent = text;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 1400);
}

function fillSelect(sel, entries, value) {
    sel.replaceChildren(...entries.map(([val, label]) => new Option(label, val)));
    sel.value = value;
}

function populateModelDropdown(list) {
    const sel = document.getElementById('select-model'); if (!sel) return;
    const candidates = list.length > 0 ? list : [routerState.activeModel];
    if (!candidates.includes(routerState.activeModel)) { routerState.activeModel = candidates[0]; localStorage.setItem('pastelRouterModel', routerState.activeModel); }
    fillSelect(sel, candidates.map(id => [id, id]), routerState.activeModel);

    const backups = [...new Set([...candidates, routerState.fallbackModel].filter(Boolean))];
    fillSelect(document.getElementById('select-fallback-model'),
        [['', '— Tanpa cadangan (ulangi model utama sekali) —'], ...backups.map(id => [id, id])], routerState.fallbackModel);
}

function renderTelemetryLog() {
    const logEl = document.getElementById('telemetry-log');
    if (logEl) {
        logEl.innerHTML = routerState.logs.map(i => `<div class="telemetry-item"><span><strong>[${i.ts}]</strong> ${escapeHtml(i.model)} → ${escapeHtml(i.agentName)}</span><span style="color:${i.isError ? '#B4233C' : '#2B8A6E'};font-weight:700">${escapeHtml(i.latency)}</span></div>`).join('');
    }
}

function updateRouterStatusUI() {
    const pill = document.getElementById('hud-router-status'), modelInfo = document.getElementById('router-model-info');
    if (routerState.status === 'online') {
        pill.className = 'hud-box router-pill online'; pill.textContent = `🟢 9Router (${routerState.latencyMs}ms)`;
        modelInfo.textContent = `Terhubung ke ${routerState.baseUrl} • ${routerState.models.length > 0 ? routerState.models.length + ' model tersedia' : 'terhubung'}`;
    } else if (routerState.status === 'auth') {
        pill.className = 'hud-box router-pill auth'; pill.textContent = '🔑 9Router: Butuh Key';
        modelInfo.textContent = `Endpoint merespons (${routerState.latencyMs}ms) — masukkan API Key 9Router lalu klik Ping`;
    } else {
        pill.className = 'hud-box router-pill offline'; pill.textContent = '🟡 9Router: Offline';
        modelInfo.textContent = `Tidak dapat menjangkau ${routerState.baseUrl}`;
    }
}

setRouterListeners({
    onStatusChange: () => {
        updateRouterStatusUI();
        populateModelDropdown(routerState.models);
        if (selectedWorker) populateAgentModelDropdown(selectedWorker);
    },
    onTelemetry: renderTelemetryLog
});

// ===== SAFE MARKDOWN, TABLE & CODE RENDERER =====
function loadSavedGameState() {
    try {
        const raw = localStorage.getItem('pastelOfficeTycoonV3');
        const saved = raw ? JSON.parse(raw) : null;
        return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : null;
    } catch (error) {
        console.warn('Could not read saved office progress.', error);
        return null;
    }
}

async function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return;
    }
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand('copy');
    textarea.remove();
    if (!copied) throw new Error('Browser tidak mengizinkan menyalin teks.');
}

// ===== MAIN INITIALIZATION =====
const saved = loadSavedGameState();
const gameState = {
    money: saved?.money ?? 1500, tokens: saved?.tokens ?? 250,
    level: saved?.level ?? 1, gems: saved?.gems ?? 5,
    incomePer30s: 100, currentRate: 250, gameMinutes: 9 * 60, isPaused: false
};

const sound = createSoundFX();
const scene = new THREE.Scene(); scene.background = new THREE.Color(0xE8ECF8);
const aspect = window.innerWidth / window.innerHeight, frustum = 14.5;
const camera = new THREE.OrthographicCamera(-frustum * aspect, frustum * aspect, frustum, -frustum, 0.1, 120);
camera.position.set(20, 20, 20); camera.lookAt(0, 0, -1);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true; controls.dampingFactor = 0.08;
controls.maxPolarAngle = Math.PI / 2.25; controls.minPolarAngle = Math.PI / 5;
controls.minZoom = 0.55; controls.maxZoom = 2.2; controls.target.set(0, 0, -1);

const world = buildWorld(scene);
const packetFX = createPacketSystem(scene);
const characters = buildCharacters(scene);

if (saved?.workerCount && saved.workerCount > 6) {
    for (let i = 6; i < saved.workerCount; i++) characters.spawnWorker(i);
}
if (Array.isArray(saved?.deskLevels)) {
    saved.deskLevels.forEach((lvl, idx) => world.setDeskLevel(idx, lvl || 1));
}
characters.workers.forEach(worker => {
    worker.userData.model = routerState.agentModels[String(worker.userData.id)] || '';
});

function syncTargetAgentDropdown() {
    const sel = document.getElementById('select-target-agent');
    const prev = sel.value || 'auto';
    sel.innerHTML = `<option value="auto">🤖 Auto-Route</option>` +
        characters.workers.map((w, idx) => `<option value="${idx}">${w.userData.name} (${w.userData.role})</option>`).join('');
    if ([...sel.options].some(o => o.value === prev)) sel.value = prev;
}
syncTargetAgentDropdown();

let cameraTargetGoal = null, followWorker = null;
const isNarrow = () => window.matchMedia('(max-width: 640px)').matches;
const fitZoom = () => Math.min(1, Math.max(0.55, (window.innerWidth / window.innerHeight) / 0.9));
camera.zoom = fitZoom(); camera.updateProjectionMatrix();
function setFollowWorker(w) {
    followWorker = w;
    const btn = document.getElementById('btn-follow-agent');
    if (btn) btn.textContent = followWorker ? '🎥 Ikuti Kamera: ON' : '🎥 Ikuti Kamera: OFF';
}
function focusCameraAt(x, z) { setFollowWorker(null); cameraTargetGoal = new THREE.Vector3(x, 0, z); }
function resetCamera() {
    setFollowWorker(null); camera.position.set(20, 20, 20); camera.zoom = fitZoom();
    camera.updateProjectionMatrix(); cameraTargetGoal = new THREE.Vector3(0, 0, -1);
}
controls.addEventListener('start', () => { if (followWorker) setFollowWorker(null); });

let selectedWorker = null;
function openAgentCard(w) {
    selectedWorker = w;
    if (isNarrow()) document.getElementById('output-panel').classList.remove('open');
    document.getElementById('agent-name').textContent = w.userData.name;
    document.getElementById('agent-role').textContent = w.userData.role;
    document.getElementById('agent-specialty').textContent = `Keahlian: ${w.userData.specialty}`;
    populateAgentModelDropdown(w);
    document.getElementById('agent-card').classList.add('open');
    document.getElementById('btn-follow-agent').textContent = (followWorker === w) ? '🎥 Ikuti Kamera: ON' : '🎥 Ikuti Kamera: OFF';
    updateUI();
}

function populateAgentModelDropdown(worker) {
    const select = document.getElementById('select-agent-model');
    const models = [...new Set([routerState.activeModel, ...routerState.models, worker.userData.model].filter(Boolean))];
    select.replaceChildren(
        new Option(`Gunakan model aktif (${routerState.activeModel})`, ''),
        ...models.map(model => new Option(model, model))
    );
    select.value = worker.userData.model || '';
}

document.getElementById('select-agent-model').addEventListener('change', event => {
    if (!selectedWorker) return;
    const model = event.currentTarget.value;
    selectedWorker.userData.model = model;
    if (!saveAgentModel(selectedWorker.userData.id, model)) {
        spawnFloatPopup(window.innerWidth / 2, window.innerHeight / 2, 'Model hanya tersimpan selama sesi ini.');
    }
});

// Kata umum bernilai 1, kata yang khas untuk satu bidang bernilai 2
const WEAK_KEYWORDS = new Set(['apa', 'jelaskan', 'bandingkan', 'analisis', 'ide', 'strategi', 'script', 'cepat', 'install', 'ai', 'model', 'data', 'form', 'halaman', 'server', 'button', 'next']);
function hasKeyword(text, kw) {
    // Cocokkan kata utuh, supaya "rapi" tidak dianggap "api"
    return new RegExp(`(^|[^a-z0-9])${kw}(nya|s)?(?![a-z0-9])`).test(text);
}
function selectSpecialistForPrompt(promptText, targetChoice) {
    if (targetChoice !== 'auto') {
        const idx = Number(targetChoice);
        if (characters.workers[idx]) return characters.workers[idx];
    }
    const lower = promptText.toLowerCase();
    let bestWorker = characters.workers[0], bestScore = 0;
    for (const w of characters.workers) {
        let score = 0;
        for (const kw of (w.userData.keywords || [])) if (hasKeyword(lower, kw)) score += WEAK_KEYWORDS.has(kw) ? 1 : 2;
        if (score > bestScore) { bestScore = score; bestWorker = w; }
    }
    return bestWorker;
}

let currentDeliverable = null;
const noticeHtml = (notice) => notice ? `<div class="run-notice">⚠️ ${escapeHtml(notice)}</div>` : '';
const promptChip = (label) => `<div class="prompt-chip-box"><strong>Perintah Anda:</strong> ${escapeHtml(label)}</div>`;

function bindCodeCopy(root, codeBlocks) {
    root.querySelectorAll('.code-copy-mini').forEach(btn => {
        btn.onclick = async () => {
            const b = codeBlocks[Number(btn.dataset.codeIdx)];
            if (!b) return;
            try {
                await copyText(b.code);
                btn.textContent = '✓ Tersalin';
            } catch (_) {
                btn.textContent = '⚠️ Gagal';
            }
            setTimeout(() => { btn.textContent = 'Salin Kode'; }, 1500);
        };
    });
}

function displayDeliverable(item, { open = true } = {}) {
    currentDeliverable = item;
    if (open) document.getElementById('output-panel').classList.add('open');
    document.getElementById('out-title').textContent = `📋 ${item.agentName} — ${item.role}`;
    document.getElementById('out-subtitle').textContent = `Model: ${item.model} • ${item.modeLabel}`;
    document.getElementById('out-meta').innerHTML = `<span>⏱️ Waktu: <strong>${escapeHtml(item.latencyStr)}</strong></span><span>🪙 Token: <strong>${escapeHtml(item.totalTokens || '—')}</strong></span>`;
    const rendered = renderDeliverableMarkdown(item.output);
    const bodyEl = document.getElementById('out-body');
    bodyEl.innerHTML = `${promptChip(item.prompt)}${noticeHtml(item.notice)}<div>${rendered.html}</div>`;
    bindCodeCopy(bodyEl, rendered.codeBlocks);
    bodyEl.scrollTop = 0;
}

// Tampilan sementara saat jawaban masih mengalir
function createLiveView(label) {
    const body = document.getElementById('out-body');
    body.innerHTML = `${promptChip(label)}<p class="live-status"></p><div></div>`;
    const statusEl = body.querySelector('.live-status'), outEl = body.lastElementChild;
    let latest = '', timer = null;
    const paint = () => {
        timer = null;
        const nearBottom = body.scrollHeight - body.scrollTop - body.clientHeight < 60;
        const rendered = renderDeliverableMarkdown(latest);
        outEl.innerHTML = rendered.html; bindCodeCopy(outEl, rendered.codeBlocks);
        if (nearBottom) body.scrollTop = body.scrollHeight;
    };
    return {
        status: (msg) => { statusEl.textContent = msg; },
        text: (t) => { latest = t; if (!timer) timer = setTimeout(paint, 120); },
        clear: () => { latest = ''; clearTimeout(timer); timer = null; outEl.innerHTML = ''; }
    };
}

// ===== RIWAYAT (tersimpan di browser) =====
const HISTORY_KEY = 'pastelHistoryV1', HISTORY_MAX = 15;

function saveHistory() {
    const list = routerState.history.slice();
    while (list.length > 0) {
        try { localStorage.setItem(HISTORY_KEY, JSON.stringify(list)); return; }
        catch (_) { list.pop(); } // penyimpanan penuh: buang yang paling lama
    }
    localStorage.removeItem(HISTORY_KEY);
}

function renderHistoryOptions() {
    const sel = document.getElementById('select-history'), list = routerState.history;
    if (list.length === 0) { sel.replaceChildren(new Option('Riwayat (0)', '')); return; }
    const options = list.map((h, i) => new Option(`#${list.length - i} ${h.agentName}: ${h.prompt.length > 26 ? h.prompt.slice(0, 26) + '...' : h.prompt}`, String(i)));
    sel.replaceChildren(...options, new Option('🗑️ Hapus semua riwayat', 'clear'));
    sel.value = '0';
}

function recordHistory(item) {
    routerState.history.unshift(item);
    if (routerState.history.length > HISTORY_MAX) routerState.history.pop();
    saveHistory(); renderHistoryOptions();
}

function loadHistory() {
    try {
        const list = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
        if (Array.isArray(list)) routerState.history = list.filter(h => h && typeof h.prompt === 'string' && typeof h.output === 'string' && typeof h.agentName === 'string').slice(0, HISTORY_MAX);
    } catch (_) {}
    renderHistoryOptions();
    if (routerState.history[0]) displayDeliverable(routerState.history[0], { open: false });
}

// ===== EKSEKUSI =====
let activeRun = null;

function setRunningUI(running) {
    const runBtn = document.getElementById('btn-run-prompt');
    runBtn.textContent = running ? '⏹️ Stop' : '🚀 Jalankan';
    runBtn.classList.toggle('stop', running);
    for (const id of ['btn-copy-output', 'btn-download-output', 'btn-review-director', 'btn-compress-rtk', 'select-history']) document.getElementById(id).disabled = running;
}

function setWorkerState(w, state) { w.userData.state = state; w.userData.stateTimer = 0; }

function popupAtWorker(w, message) {
    const v = new THREE.Vector3(w.position.x, w.position.y + 1.9, w.position.z).project(camera);
    spawnFloatPopup((v.x * 0.5 + 0.5) * window.innerWidth, (-v.y * 0.5 + 0.5) * window.innerHeight - 16, message);
}

function sleep(ms, signal) {
    return new Promise(resolve => {
        const t = setTimeout(resolve, ms);
        signal.addEventListener('abort', () => { clearTimeout(t); resolve(); }, { once: true });
    });
}

// Satu percobaan ke model utama; jika gagal sementara, satu percobaan lagi ke model cadangan
async function callWithFallback(messages, agent, signal, live) {
    const primary = modelForAgent(agent);
    const first = await call9RouterChat(messages, { model: primary, signal, onDelta: live.text });
    if (first.ok || first.aborted || !first.retryable) return first;

    const next = routerState.fallbackModel || primary;
    const reason = first.rateLimited ? 'HTTP 429' : (first.reason || first.error.slice(0, 80));
    addTelemetryLog(primary, agent.userData.name, first.rateLimited ? '429' : 'Gagal', true);
    setWorkerState(agent, 'RATE_LIMITED'); sound.alert();
    const guard = characters.workers.find(w => w.userData.name === '9Router Guard') || characters.workers[0];
    guard.userData.shieldTimer = 3.2;
    live.clear(); live.status(`🛡️ ${primary} gagal (${reason}). Mencoba ${next}...`);
    if (next === primary) await sleep(RETRY_DELAY_MS, signal);
    if (signal.aborted) return { aborted: true, text: '' };

    setWorkerState(agent, 'BUSY_PROMPT'); sound.shield();
    const second = await call9RouterChat(messages, { model: next, signal, onDelta: live.text });
    if (second.ok) {
        gameState.gems += 1;
        const note = next === primary ? `Percobaan pertama gagal (${reason}); berhasil saat diulang.` : `Model ${primary} gagal (${reason}); dijawab oleh model cadangan ${next}.`;
        second.notice = [note, second.notice].filter(Boolean).join(' ');
    } else if (!second.aborted) {
        second.error = `${first.error} — Percobaan kedua (${next}) juga gagal: ${second.error}`;
    }
    return second;
}

async function executeUserPrompt({ prompt = null, worker = null, mode = null, label = null, systemPrompt = null } = {}) {
    const inputEl = document.getElementById('prompt-input');
    const fromInput = prompt === null;
    const promptText = (fromInput ? inputEl.value : prompt).trim();
    if (!promptText) { inputEl.focus(); return; }
    if (activeRun) { spawnFloatPopup(window.innerWidth / 2, window.innerHeight / 2, '⏳ Masih ada tugas berjalan. Tunggu atau tekan Stop.'); return; }

    if (!routerState.apiKey.trim() && routerState.status === 'auth') {
        if (!document.getElementById('drawer-missions').classList.contains('open')) toggleDrawer('drawer-missions');
        document.getElementById('mission-text').className = 'mission-box error';
        document.getElementById('mission-text').innerHTML = '<strong>[API Key Dibutuhkan]</strong><br>🔑 Tempel API Key 9Router di atas terlebih dahulu agar perintah dapat dijalankan.';
        return;
    }

    const targetChoice = document.getElementById('select-target-agent').value;
    const execMode = mode || document.getElementById('select-exec-mode').value;
    const useMemory = fromInput && document.getElementById('chk-memory-context').checked;
    const shownPrompt = label || promptText;

    const routerAgent = characters.workers[0];
    const specialist = worker || selectSpecialistForPrompt(promptText, targetChoice);
    const director = characters.workers.find(w => w.userData.name === 'Director') || routerAgent;

    const messages = [{ role: 'system', content: systemPrompt || specialist.userData.systemPrompt }];
    if (useMemory && currentDeliverable) {
        messages.push({ role: 'user', content: `Konteks tugas sebelumnya: ${currentDeliverable.prompt}` });
        messages.push({ role: 'assistant', content: currentDeliverable.output.slice(-6000) });
    }
    messages.push({ role: 'user', content: promptText });

    const run = new AbortController();
    activeRun = run; setRunningUI(true);
    if (fromInput) { inputEl.value = ''; inputEl.style.height = '42px'; }
    const restoreInput = () => { if (fromInput && !inputEl.value) inputEl.value = promptText; };

    try {
        characters.recallToDesk(specialist);
        focusCameraAt(specialist.position.x, specialist.position.z);
        document.getElementById('output-panel').classList.add('open');
        document.getElementById('out-title').textContent = `⚡ ${specialist.userData.name} sedang bekerja...`;
        document.getElementById('out-subtitle').textContent = `Merutekan via ${modelForAgent(specialist)}...`;
        document.getElementById('out-meta').innerHTML = `<span>Status: <strong>Memproses di 9Router</strong></span><span>Mode: <strong>${execMode === 'pipeline' ? 'Multi-Agent Pipeline' : 'Single Agent'}</strong></span>`;
        let live = createLiveView(shownPrompt);
        live.status(`📡 Paket dikirim ke ${specialist.userData.name} (${specialist.userData.role})...`);

        const serverPos = new THREE.Vector3(-12.7, 2.3, -8.2);
        const routerPos = new THREE.Vector3(routerAgent.position.x, routerAgent.position.y + 1.7, routerAgent.position.z);
        const specPos = new THREE.Vector3(specialist.position.x, specialist.position.y + 1.6, specialist.position.z);
        packetFX.spawnPacket(serverPos, routerPos, 0x90E0EF, () => {
            if (specialist !== routerAgent) packetFX.spawnPacket(routerPos, specPos, 0x5EF2D6);
        });

        const res1 = await callWithFallback(messages, specialist, run.signal, live);

        if (!res1.ok && !(res1.aborted && res1.text)) {
            setWorkerState(specialist, 'WORKING'); restoreInput();
            if (res1.aborted) {
                document.getElementById('out-title').textContent = '⏹️ Dibatalkan';
                document.getElementById('out-body').innerHTML = `${promptChip(shownPrompt)}<p>Tugas dihentikan sebelum ada jawaban.</p>`;
            } else {
                sound.alert();
                addTelemetryLog(routerState.activeModel, specialist.userData.name, 'Error', true);
                document.getElementById('out-title').textContent = '❌ Gagal Memproses Perintah';
                document.getElementById('out-body').innerHTML = `${promptChip(shownPrompt)}<div class="mission-box error"><strong>Error 9Router:</strong><br>${escapeHtml(res1.error)}</div>`;
            }
            return;
        }

        let finalOutput = res1.text, finalModel = res1.model || routerState.activeModel, totalLatency = res1.latencyMs || 0, totalTokens = res1.totalTokens || 0;
        let finalAgent = specialist, modeLabel = 'Single Agent';
        const notices = [res1.aborted ? 'Dihentikan oleh Anda; jawaban belum lengkap.' : res1.notice];

        if (execMode === 'pipeline' && director !== specialist && !res1.aborted) {
            if (res1.interrupted) {
                modeLabel = 'Pipeline (review dilewati)'; notices.push('Review Director dilewati karena draf belum lengkap.');
            } else {
                setWorkerState(specialist, 'WORKING');
                characters.recallToDesk(director); focusCameraAt(director.position.x, director.position.z);
                document.getElementById('out-title').textContent = `🧐 ${director.userData.name} meninjau hasil ${specialist.userData.name}...`;
                live = createLiveView(shownPrompt);
                live.status(`🔄 Tahap 1 selesai oleh ${specialist.userData.name}. Kini ${director.userData.name} menyempurnakan hasil akhir...`);
                packetFX.spawnPacket(specPos, new THREE.Vector3(director.position.x, director.position.y + 1.6, director.position.z), 0xFF9EB5);

                const res2 = await callWithFallback([
                    { role: 'system', content: director.userData.systemPrompt },
                    { role: 'user', content: `Perintah asli pengguna:\n"${promptText}"\n\nDraf awal dari ${specialist.userData.name}:\n${res1.text}\n\nTugasmu: Tinjau, perbaiki jika ada kekurangan atau bug, dan sajikan versi final terbaik secara langsung.` }
                ], director, run.signal, live);

                if (res2.ok && !res2.interrupted) {
                    finalOutput = res2.text; finalModel = res2.model; totalLatency += res2.latencyMs; totalTokens += res2.totalTokens;
                    finalAgent = director; modeLabel = `Pipeline (${specialist.userData.name} → Director)`;
                    notices.push(res2.notice);
                } else {
                    setWorkerState(director, 'WORKING'); sound.alert();
                    modeLabel = 'Pipeline (review tidak selesai)';
                    const why = res2.aborted ? 'dihentikan oleh Anda' : (res2.error || res2.notice);
                    notices.push(`Review Director tidak selesai (${why}). Yang ditampilkan adalah draf dari ${specialist.userData.name}.`);
                }
            }
        }

        setWorkerState(finalAgent, res1.aborted ? 'WORKING' : 'CELEBRATE');
        if (specialist !== finalAgent) setWorkerState(specialist, 'WORKING');

        if (!res1.aborted) {
            const earnedTokens = totalTokens > 0 ? Math.max(80, totalTokens) : 200;
            gameState.tokens += earnedTokens; gameState.money += Math.max(120, Math.round(earnedTokens * 0.4)); gameState.gems += 1;
            sound.ting(); popupAtWorker(finalAgent, `✅ Selesai! +${earnedTokens} ✨`);
        }

        const latencyStr = totalLatency ? `${(totalLatency / 1000).toFixed(2)}s` : '—';
        const item = { prompt: shownPrompt, output: finalOutput, agentName: finalAgent.userData.name, role: finalAgent.userData.role, model: finalModel, latencyStr, totalTokens, modeLabel, notice: notices.filter(Boolean).join(' ') };
        recordHistory(item); displayDeliverable(item); addTelemetryLog(finalModel, finalAgent.userData.name, latencyStr, false); updateUI();
    } catch (err) {
        restoreInput();
        document.getElementById('out-title').textContent = '❌ Terjadi kesalahan';
        document.getElementById('out-body').innerHTML = `<div class="mission-box error">${escapeHtml(err.message || err)}</div>`;
    } finally {
        // Tidak boleh ada agen yang tertinggal dalam status sibuk
        characters.workers.forEach(w => { if (w.userData.state === 'BUSY_PROMPT') setWorkerState(w, 'WORKING'); });
        for (const w of [specialist, director]) if (w.userData.state === 'RATE_LIMITED') setWorkerState(w, 'WORKING');
        activeRun = null; setRunningUI(false);
    }
}

function triggerIncident429(targetWorker = null) {
    const candidates = characters.workers.filter(w => w.userData.state === 'WORKING' && w.userData.id !== 0);
    const victim = targetWorker || candidates[Math.floor(Math.random() * candidates.length)];
    if (!victim) return;
    victim.userData.state = 'RATE_LIMITED'; victim.userData.stateTimer = 0; sound.alert();
    const guard = characters.workers.find(w => w.userData.name === '9Router Guard') || characters.workers[0];
    if (guard) guard.userData.shieldTimer = 3.2;
    addTelemetryLog('HTTP 429', `${victim.userData.name} → Fallback`, 'Failover', true);

    setTimeout(() => {
        if (victim.userData.state !== 'RATE_LIMITED') return;
        const start = new THREE.Vector3(guard.position.x, guard.position.y + 1.8, guard.position.z);
        const end = new THREE.Vector3(victim.position.x, victim.position.y + 1.6, victim.position.z);
        packetFX.spawnPacket(start, end, 0xFFE5A5, () => {
            victim.userData.state = 'WORKING'; victim.userData.stateTimer = 0; sound.shield();
            const tempV = end.clone().project(camera);
            spawnFloatPopup((tempV.x * 0.5 + 0.5) * window.innerWidth, (-tempV.y * 0.5 + 0.5) * window.innerHeight - 16, '🛡️ Simulasi fallback');
            updateUI();
        });
    }, 1300);
}

function updateUI() {
    document.getElementById('hud-level').textContent = `Lv.${gameState.level}`;
    document.getElementById('hud-money').textContent = '$' + Math.floor(gameState.money).toLocaleString();
    document.getElementById('hud-rate').textContent = `+$${gameState.currentRate}/30s`;
    document.getElementById('hud-tokens').textContent = Math.floor(gameState.tokens).toLocaleString();
    document.getElementById('hud-gems').textContent = gameState.gems;

    const hrs = String(Math.floor(gameState.gameMinutes / 60)).padStart(2, '0');
    const mins = String(Math.floor(gameState.gameMinutes % 60)).padStart(2, '0');
    document.getElementById('hud-clock').textContent = `${hrs}:${mins}`;

    const nextDeskIdx = world.desks.findIndex(d => d.userData.level < 3);
    const btnDesk = document.getElementById('btn-upgrade-desk');
    if (nextDeskIdx === -1) {
        btnDesk.textContent = 'MAX'; btnDesk.disabled = true;
        document.getElementById('desk-upgrade-info').textContent = 'Semua 8 meja sudah Level 3!';
    } else {
        const nextLvl = world.desks[nextDeskIdx].userData.level + 1, cost = nextLvl * 350;
        btnDesk.textContent = `$${cost}`; btnDesk.disabled = gameState.money < cost;
        document.getElementById('desk-upgrade-info').textContent = `Meja #${nextDeskIdx + 1} → Level ${nextLvl}`;
    }

    const count = characters.workers.length, btnHire = document.getElementById('btn-hire-worker');
    document.getElementById('worker-hire-info').textContent = `${count} / 8 Agen Aktif`;
    if (count >= 8) { btnHire.textContent = 'PENUH'; btnHire.disabled = true; }
    else { const hireCost = 500 + (count - 6) * 300; btnHire.textContent = `$${hireCost}`; btnHire.disabled = gameState.money < hireCost; }

    const teamList = document.getElementById('team-list');
    if (teamList.children.length !== characters.workers.length) {
        teamList.innerHTML = characters.workers.map((w, idx) => `<div class="team-card" data-worker-idx="${idx}"><div><div style="font-weight:700;font-size:.84rem">${w.userData.name} <span style="font-weight:600;color:#2B8A6E">(${w.userData.role})</span></div><div style="font-size:.71rem;color:var(--gray)">${w.userData.specialty}</div></div><span class="team-energy" style="font-size:.72rem;font-weight:700"></span></div>`).join('');
    }
    teamList.querySelectorAll('.team-energy').forEach((el, idx) => { el.textContent = `${Math.round(characters.workers[idx].userData.energy)}%`; });

    if (selectedWorker) {
        const e = Math.round(selectedWorker.userData.energy);
        document.getElementById('agent-energy-val').textContent = `${e}%`;
        document.getElementById('agent-energy-bar').style.width = `${e}%`;
    }
}

const bubbleLayer = document.createElement('div'); document.body.appendChild(bubbleLayer);
const bubbles = new Map();
const stateIcons = { WORKING: '💻 Siap Tugas', BUSY_PROMPT: '⚡ Memproses Prompt...', NEED_COFFEE: '☕ Ngopi', RESTROOM_BREAK: '🚻 Istirahat', RETURNING: '👟 Kembali', CELEBRATE: '🎉 Tugas Selesai!', RATE_LIMITED: '⚠️ 429 Limit' };

const raycaster = new THREE.Raycaster(), pointer = new THREE.Vector2();
let downPos = { x: 0, y: 0 };
renderer.domElement.addEventListener('pointerdown', e => { downPos = { x: e.clientX, y: e.clientY }; });
renderer.domElement.addEventListener('pointerup', e => {
    if (Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 6) return;
    pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
    pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    for (const hit of raycaster.intersectObjects(scene.children, true)) {
        let obj = hit.object;
        while (obj) {
            if (obj.userData?.type === 'worker') { sound.pop(); focusCameraAt(obj.position.x, obj.position.z); openAgentCard(obj); return; }
            if (obj.userData?.type === 'pet') { sound.pet(); obj.userData.jumpTimer = 0.5; gameState.gems += 1; spawnFloatPopup(e.clientX, e.clientY - 24, '♥ +1 Gem'); updateUI(); return; }
            if (obj.userData?.isDesk) { sound.pop(); focusCameraAt(obj.position.x, obj.position.z); return; }
            obj = obj.parent;
        }
    }
});

const drawers = ['drawer-upgrade', 'drawer-missions', 'drawer-team'];
function closeAllDrawers() { drawers.forEach(id => document.getElementById(id).classList.remove('open')); }
function toggleDrawer(id) {
    sound.pop();
    const target = document.getElementById(id), wasOpen = target.classList.contains('open');
    closeAllDrawers();
    if (!wasOpen) target.classList.add('open');
    updateUI();
}

document.getElementById('team-list').onclick = (e) => {
    const card = e.target.closest('.team-card'); if (!card) return;
    const w = characters.workers[Number(card.dataset.workerIdx)];
    if (w) { sound.pop(); focusCameraAt(w.position.x, w.position.z); openAgentCard(w); closeAllDrawers(); }
};

document.getElementById('dock-output').onclick = () => {
    sound.pop(); closeAllDrawers();
    const opened = document.getElementById('output-panel').classList.toggle('open');
    if (opened && isNarrow()) closeAgentCard();
};
document.getElementById('close-output-panel').onclick = () => { sound.pop(); document.getElementById('output-panel').classList.remove('open'); };
document.getElementById('dock-upgrade').onclick = () => toggleDrawer('drawer-upgrade');
document.getElementById('dock-missions').onclick = () => toggleDrawer('drawer-missions');
document.getElementById('hud-router-status').onclick = () => toggleDrawer('drawer-missions');
document.getElementById('dock-team').onclick = () => toggleDrawer('drawer-team');
document.getElementById('dock-camera').onclick = () => { sound.pop(); resetCamera(); };
document.querySelectorAll('[data-close]').forEach(btn => btn.onclick = () => { sound.pop(); closeAllDrawers(); });
function closeAgentCard() { selectedWorker = null; setFollowWorker(null); document.getElementById('agent-card').classList.remove('open'); }
document.getElementById('close-agent-card').onclick = closeAgentCard;

document.getElementById('btn-assign-this-agent').onclick = () => {
    if (!selectedWorker) return;
    sound.pop();
    document.getElementById('select-target-agent').value = String(selectedWorker.userData.id);
    const input = document.getElementById('prompt-input');
    input.placeholder = `Tulis perintah langsung untuk ${selectedWorker.userData.name} (${selectedWorker.userData.role})...`;
    input.focus();
};

document.getElementById('btn-follow-agent').onclick = () => { if (selectedWorker) { sound.pop(); setFollowWorker(followWorker === selectedWorker ? null : selectedWorker); } };
document.getElementById('btn-boost-coffee').onclick = () => {
    if (!selectedWorker) return;
    sound.ting(); selectedWorker.userData.energy = 100;
    if (!['BUSY_PROMPT', 'RATE_LIMITED'].includes(selectedWorker.userData.state)) { selectedWorker.userData.waypoints = []; setWorkerState(selectedWorker, 'CELEBRATE'); }
    updateUI();
};

document.getElementById('btn-copy-output').onclick = async () => {
    if (!currentDeliverable) return;
    const btn = document.getElementById('btn-copy-output'); btn.textContent = '✅ Tersalin!';
    try {
        await copyText(currentDeliverable.output);
        sound.pop();
    } catch (err) {
        btn.textContent = '⚠️ Gagal menyalin';
        spawnFloatPopup(window.innerWidth / 2, window.innerHeight / 2, err.message);
    }
    setTimeout(() => { btn.textContent = '📋 Salin Hasil'; }, 1500);
};

document.getElementById('btn-download-output').onclick = () => {
    if (!currentDeliverable) return;
    sound.pop();
    const md = `# Hasil ${currentDeliverable.agentName} (${currentDeliverable.role})\n\n**Perintah:** ${currentDeliverable.prompt}\n**Model:** ${currentDeliverable.model} | **Waktu:** ${currentDeliverable.latencyStr}\n\n---\n\n${currentDeliverable.output}`;
    const url = URL.createObjectURL(new Blob([md], { type: 'text/markdown;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url;
    a.download = `agent-${currentDeliverable.agentName.toLowerCase().replace(/\s+/g, '-')}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
};

const basePrompt = (p) => p.replace(/^(Review|Ringkas): /, '');
document.getElementById('btn-review-director').onclick = () => {
    if (!currentDeliverable) return;
    const director = characters.workers.find(w => w.userData.name === 'Director') || characters.workers[0];
    executeUserPrompt({ prompt: `Tinjau, audit kualitas/keamanan, dan sempurnakan hasil kerja berikut untuk perintah "${currentDeliverable.prompt}":\n\n${currentDeliverable.output}`, worker: director, mode: 'single', label: `Review: ${basePrompt(currentDeliverable.prompt)}` });
};

document.getElementById('btn-compress-rtk').onclick = () => {
    if (!currentDeliverable) return;
    const rtk = characters.workers.find(w => w.userData.name === 'RTK Compressor') || characters.workers[0];
    const rtkProfile = AGENT_PROFILES.find(p => p.name === 'RTK Compressor');
    executeUserPrompt({ prompt: `Ringkas dan padatkan hasil berikut menjadi poin-poin inti yang tajam dan mudah dieksekusi:\n\n${currentDeliverable.output}`, worker: rtk, mode: 'single', label: `Ringkas: ${basePrompt(currentDeliverable.prompt)}`, systemPrompt: rtkProfile.systemPrompt });
};

document.getElementById('select-history').onchange = (e) => {
    if (e.target.value === 'clear') {
        if (confirm('Hapus semua riwayat tugas di browser ini?')) { routerState.history = []; saveHistory(); }
        renderHistoryOptions(); return;
    }
    const item = routerState.history[Number(e.target.value)];
    if (item) displayDeliverable(item);
};

const promptInput = document.getElementById('prompt-input');
promptInput.addEventListener('input', () => {
    promptInput.style.height = '42px';
    promptInput.style.height = Math.min(120, promptInput.scrollHeight) + 'px';
});
document.getElementById('btn-run-prompt').onclick = () => {
    if (activeRun) { activeRun.abort(); return; }
    if (syncRouterConfig()) executeUserPrompt();
};
promptInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (syncRouterConfig()) executeUserPrompt(); }
});

document.getElementById('btn-upgrade-desk').onclick = () => {
    const idx = world.desks.findIndex(d => d.userData.level < 3); if (idx === -1) return;
    const nextLvl = world.desks[idx].userData.level + 1, cost = nextLvl * 350;
    if (gameState.money < cost) return;
    gameState.money -= cost; gameState.level += 1; world.setDeskLevel(idx, nextLvl); sound.ting();
    focusCameraAt(world.desks[idx].position.x, world.desks[idx].position.z);
    spawnFloatPopup(window.innerWidth / 2, window.innerHeight / 2, `Meja #${idx + 1} Lv.${nextLvl}!`);
    updateUI();
};

document.getElementById('btn-hire-worker').onclick = () => {
    const count = characters.workers.length; if (count >= 8) return;
    const cost = 500 + (count - 6) * 300; if (gameState.money < cost) return;
    gameState.money -= cost; const w = characters.spawnWorker(count); sound.ting();
    if (w) {
        w.userData.model = routerState.agentModels[String(w.userData.id)] || '';
        focusCameraAt(w.position.x, w.position.z);
        syncTargetAgentDropdown();
    }
    updateUI();
};

const inputEndpoint = document.getElementById('input-endpoint'), inputApiKey = document.getElementById('input-apikey'), selectModel = document.getElementById('select-model');
const selectFallback = document.getElementById('select-fallback-model'), chkRemember = document.getElementById('chk-remember-key');
chkRemember.checked = rememberKey;
inputEndpoint.value = routerState.baseUrl; inputApiKey.value = routerState.apiKey; populateModelDropdown([routerState.activeModel]);

function normalizeRouterUrl(rawUrl) {
    const value = (rawUrl || '').trim();
    if (!value) return 'http://127.0.0.1:20128';
    try {
        const url = new URL(value);
        if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
        url.pathname = url.pathname.replace(/\/+$/, '');
        url.search = '';
        url.hash = '';
        return url.toString().replace(/\/$/, '');
    } catch (_) { return null; }
}

function syncRouterConfig() {
    const normalizedUrl = normalizeRouterUrl(inputEndpoint.value);
    if (!normalizedUrl) {
        routerState.status = 'offline';
        updateRouterStatusUI();
        const missionBox = document.getElementById('mission-text');
        if (missionBox) {
            missionBox.className = 'mission-box error';
            missionBox.innerHTML = '<strong>[Endpoint tidak valid]</strong><br>Gunakan URL http:// atau https://, tanpa kredensial atau fragment.';
        }
        inputEndpoint.focus();
        return false;
    }
    routerState.baseUrl = normalizedUrl;
    inputEndpoint.value = normalizedUrl;
    routerState.apiKey = inputApiKey.value.trim();
    routerState.activeModel = selectModel.value || routerState.activeModel;
    localStorage.setItem('pastelRouterUrl', routerState.baseUrl);
    routerState.fallbackModel = selectFallback.value;
    const keep = chkRemember.checked;
    (keep ? localStorage : sessionStorage).setItem('pastelRouterApiKey', routerState.apiKey);
    (keep ? sessionStorage : localStorage).removeItem('pastelRouterApiKey');
    localStorage.setItem('pastelRouterRememberKey', keep ? '1' : '0');
    localStorage.setItem('pastelRouterModel', routerState.activeModel);
    localStorage.setItem('pastelRouterFallback', routerState.fallbackModel);
    return true;
}
inputApiKey.addEventListener('change', syncRouterConfig);
selectModel.addEventListener('change', syncRouterConfig);
selectFallback.addEventListener('change', syncRouterConfig);
chkRemember.addEventListener('change', syncRouterConfig);
inputEndpoint.addEventListener('change', syncRouterConfig);
document.getElementById('btn-toggle-key').onclick = () => { inputApiKey.type = inputApiKey.type === 'password' ? 'text' : 'password'; };

document.getElementById('btn-ping-router').onclick = async () => {
    sound.pop(); if (!syncRouterConfig()) return;
    document.getElementById('hud-router-status').textContent = '🔄 Ping...';
    const state = await probeLocalRouter(), missionBox = document.getElementById('mission-text');
    if (state === 'online') {
        sound.ting(); missionBox.className = 'mission-box';
        missionBox.innerHTML = `<strong>[Terhubung! ${routerState.models.length} Model Dimuat]</strong><br>✅ Siap menerima perintah Anda di kolom input bawah.`;
    } else if (state === 'auth') {
        sound.alert(); missionBox.className = 'mission-box error';
        missionBox.innerHTML = '<strong>[401 Unauthorized]</strong><br>🔑 Server 9Router aktif, tapi memerlukan <strong>API Key</strong> yang valid.';
    } else {
        sound.alert(); missionBox.className = 'mission-box error';
        missionBox.innerHTML = `<strong>[Offline]</strong><br>Tidak bisa menjangkau ${escapeHtml(routerState.baseUrl)}. Pastikan 9Router sedang berjalan.`;
    }
};

document.getElementById('btn-sim-429').onclick = () => { sound.pop(); triggerIncident429(); };
document.getElementById('btn-pause').onclick = e => { gameState.isPaused = !gameState.isPaused; e.target.textContent = gameState.isPaused ? '▶️' : '⏸️'; };
document.getElementById('btn-mute').onclick = e => { e.target.textContent = sound.toggleMute() ? '🔇' : '🔊'; };
document.getElementById('btn-reset').onclick = () => {
    if (confirm('Reset progres kantor dan semua data tersimpan di browser ini?')) {
        try {
            localStorage.removeItem('pastelOfficeTycoonV3');
            location.reload();
        } catch (error) {
            console.warn('Could not reset saved office progress.', error);
            spawnFloatPopup(window.innerWidth / 2, window.innerHeight / 2, 'Tidak dapat menghapus progres tersimpan.');
        }
    }
};

window.addEventListener('resize', () => {
    const a = window.innerWidth / window.innerHeight;
    camera.left = -frustum * a; camera.right = frustum * a;
    camera.updateProjectionMatrix(); renderer.setSize(window.innerWidth, window.innerHeight);
});

const rootStyle = document.documentElement.style;
const hudEl = document.querySelector('.hud'), dockEl = document.querySelector('.command-dock'), panelEl = document.getElementById('output-panel');
const sizeWatcher = new ResizeObserver(() => {
    rootStyle.setProperty('--hud-h', `${hudEl.offsetHeight}px`);
    rootStyle.setProperty('--dock-h', `${dockEl.offsetHeight}px`);
});
sizeWatcher.observe(hudEl); sizeWatcher.observe(dockEl);
new MutationObserver(() => document.body.classList.toggle('panel-open', panelEl.classList.contains('open'))).observe(panelEl, { attributes: true, attributeFilter: ['class'] });

loadHistory();
probeLocalRouter();

const clock = new THREE.Clock(), tempVec = new THREE.Vector3();
let saveTimer = 0;

function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05), elapsed = clock.getElapsedTime();

    if (!gameState.isPaused) {
        const activeWorkers = characters.workers.filter(w => w.userData.state === 'WORKING' || w.userData.state === 'BUSY_PROMPT').length;
        gameState.currentRate = gameState.incomePer30s + activeWorkers * 25;
        gameState.money += (gameState.currentRate * dt) / 30;
        gameState.gameMinutes = (gameState.gameMinutes + dt * 4) % (24 * 60);

        world.update(dt, elapsed); characters.update(dt, elapsed); packetFX.update(dt, elapsed);

        saveTimer += dt;
        if (saveTimer >= 3) {
            saveTimer = 0;
            localStorage.setItem('pastelOfficeTycoonV3', JSON.stringify({
                money: gameState.money, tokens: gameState.tokens, level: gameState.level,
                gems: gameState.gems, workerCount: characters.workers.length,
                deskLevels: world.desks.map(d => d.userData.level)
            }));
        }
    }

    characters.workers.forEach(w => {
        let b = bubbles.get(w);
        if (!b) { b = document.createElement('div'); b.className = 'status-bubble'; bubbleLayer.appendChild(b); bubbles.set(w, b); }
        tempVec.set(w.position.x, w.position.y + 2.35, w.position.z).project(camera);
        b.style.left = `${(tempVec.x * 0.5 + 0.5) * window.innerWidth}px`;
        b.style.top = `${(-tempVec.y * 0.5 + 0.5) * window.innerHeight}px`;
        b.className = w.userData.state === 'RATE_LIMITED' ? 'status-bubble alert' : (w.userData.state === 'BUSY_PROMPT' ? 'status-bubble busy' : 'status-bubble');
        b.textContent = stateIcons[w.userData.state] || '💻 Siap Tugas';
    });

    if (followWorker) {
        controls.target.lerp(new THREE.Vector3(followWorker.position.x, 0, followWorker.position.z), Math.min(1, dt * 6));
    } else if (cameraTargetGoal) {
        controls.target.lerp(cameraTargetGoal, Math.min(1, dt * 6));
        if (controls.target.distanceTo(cameraTargetGoal) < 0.05) cameraTargetGoal = null;
    }

    controls.update();
    renderer.render(scene, camera);
}

setInterval(updateUI, 400);
updateUI();
animate();
