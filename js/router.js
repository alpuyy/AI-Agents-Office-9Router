// ===== 9ROUTER CLIENT =====
const MAX_TOKENS = 4096, IDLE_TIMEOUT_MS = 60000;
const AGENT_MODELS_KEY = 'pastelAgentModelsV1';
let statusListener = () => {};
let telemetryListener = () => {};

function readStorage(key, fallback = null, persistent = true) {
    try { return (persistent ? localStorage : sessionStorage).getItem(key) ?? fallback; }
    catch (error) {
        console.warn(`Could not read saved setting "${key}".`, error);
        return fallback;
    }
}

function readAgentModels() {
    const raw = readStorage(AGENT_MODELS_KEY);
    if (!raw) return {};
    try {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
        return Object.fromEntries(Object.entries(parsed).filter(([id, model]) =>
            /^\d+$/.test(id) && typeof model === 'string'
        ));
    } catch (error) {
        console.warn('Could not parse saved agent model choices.', error);
        return {};
    }
}

export function setRouterListeners({ onStatusChange, onTelemetry } = {}) {
    statusListener = onStatusChange || (() => {});
    telemetryListener = onTelemetry || (() => {});
}

function notifyRouterStatus() { statusListener(routerState); }
export const RETRY_DELAY_MS = 3000;
export const rememberKey = readStorage('pastelRouterRememberKey') !== '0';
export const routerState = {
    baseUrl: readStorage('pastelRouterUrl') || 'http://127.0.0.1:20128',
    apiKey: readStorage('pastelRouterApiKey', '', rememberKey),
    status: 'offline', latencyMs: 0, models: [],
    activeModel: readStorage('pastelRouterModel') || 'gemini-2.5-flash',
    fallbackModel: readStorage('pastelRouterFallback') || '',
    agentModels: readAgentModels(),
    logs: [], history: []
};

export function saveAgentModel(agentId, model) {
    const key = String(agentId);
    if (model) routerState.agentModels[key] = model;
    else delete routerState.agentModels[key];
    try {
        localStorage.setItem(AGENT_MODELS_KEY, JSON.stringify(routerState.agentModels));
        return true;
    } catch (error) {
        console.warn('Could not save the agent model choice.', error);
        return false;
    }
}

export function modelForAgent(agent) {
    const model = agent?.userData?.model;
    return typeof model === 'string' && model.trim() ? model.trim() : routerState.activeModel;
}

function buildAuthHeaders(isJson = false) {
    const h = {};
    if (isJson) h['Content-Type'] = 'application/json';
    if (routerState.apiKey.trim()) h['Authorization'] = `Bearer ${routerState.apiKey.trim()}`;
    return h;
}

export function addTelemetryLog(model, agentName, latency, isError = false) {
    const now = new Date();
    const ts = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
    routerState.logs.unshift({ ts, model, agentName, latency, isError });
    if (routerState.logs.length > 8) routerState.logs.pop();
    telemetryListener(routerState.logs);
}

export async function probeLocalRouter() {
    const cleanUrl = routerState.baseUrl.replace(/\/+$/, ''), t0 = performance.now();
    try {
        const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 3000);
        const resp = await fetch(`${cleanUrl}/v1/models`, { method: 'GET', headers: buildAuthHeaders(false), signal: controller.signal });
        clearTimeout(timer);
        const ms = Math.max(1, Math.round(performance.now() - t0));
        if (resp.ok) {
            const data = await resp.json();
            const list = Array.isArray(data.data) ? data.data.map(m => m.id).filter(Boolean) : [];
            routerState.status = 'online'; routerState.latencyMs = ms; routerState.models = list;
            notifyRouterStatus(); return 'online';
        } else if (resp.status === 401 || resp.status === 403) {
            routerState.status = 'auth'; routerState.latencyMs = ms; notifyRouterStatus(); return 'auth';
        }
    } catch (_) {}
    routerState.status = 'offline'; routerState.latencyMs = 0; notifyRouterStatus(); return 'offline';
}

async function isRouterReachable() {
    try {
        const c = new AbortController(), t = setTimeout(() => c.abort(), 3000);
        const r = await fetch(`${routerState.baseUrl.replace(/\/+$/, '')}/v1/models`, { headers: buildAuthHeaders(false), signal: c.signal });
        clearTimeout(t); return r.ok;
    } catch (_) { return false; }
}

export async function call9RouterChat(messages, { model = routerState.activeModel, signal = null, onDelta = null } = {}) {
    if (signal?.aborted) return { aborted: true, text: '' };
    const cleanUrl = routerState.baseUrl.replace(/\/+$/, ''), t0 = performance.now();
    const controller = new AbortController();
    const forwardAbort = () => controller.abort();
    signal?.addEventListener('abort', forwardAbort, { once: true });
    let timer = null, timedOut = false;
    // Batas waktu dihitung sejak data terakhir, jadi jawaban panjang tidak terputus
    const armTimer = () => { clearTimeout(timer); timer = setTimeout(() => { timedOut = true; controller.abort(); }, IDLE_TIMEOUT_MS); };

    let text = '', usage = {}, finish = null, respModel = model, sawDone = false, streamError = '', gotResponse = false;
    const done = (notice = '', interrupted = false) => ({
        ok: true, text: text.trim(), model: respModel, notice, interrupted,
        latencyMs: Math.max(1, Math.round(performance.now() - t0)), totalTokens: Number(usage.total_tokens) || 0
    });
    const handleLine = (line) => {
        if (!line.startsWith('data:')) return;
        const payload = line.slice(5).trim();
        if (payload === '[DONE]') { sawDone = true; return; }
        let chunk; try { chunk = JSON.parse(payload); } catch (_) { return; }
        if (chunk.error) { streamError = String(chunk.error.message || chunk.error); return; }
        if (chunk.model) respModel = String(chunk.model);
        if (chunk.usage) usage = chunk.usage;
        const choice = chunk.choices?.[0];
        if (choice?.finish_reason) finish = choice.finish_reason;
        const piece = choice?.delta?.content;
        if (typeof piece === 'string' && piece) { text += piece; if (onDelta) onDelta(text); }
    };

    try {
        armTimer();
        const resp = await fetch(`${cleanUrl}/v1/chat/completions`, {
            method: 'POST', headers: buildAuthHeaders(true), signal: controller.signal,
            body: JSON.stringify({ model, messages, max_tokens: MAX_TOKENS, stream: true })
        });
        gotResponse = true;
        if (!resp.ok) {
            if (resp.status === 401 || resp.status === 403) {
                routerState.status = 'auth'; notifyRouterStatus();
                return { error: `HTTP ${resp.status}: akses ditolak. Periksa API Key 9Router Anda di tab 📡 9Router.`, retryable: false };
            }
            const errBody = await resp.text().catch(() => '');
            return {
                error: `HTTP ${resp.status}: ${errBody.slice(0, 200) || resp.statusText}`,
                rateLimited: resp.status === 429,
                retryable: resp.status === 429 || resp.status === 408 || resp.status >= 500
            };
        }
        routerState.status = 'online'; routerState.latencyMs = Math.max(1, Math.round(performance.now() - t0)); notifyRouterStatus();

        if ((resp.headers.get('content-type') || '').includes('application/json')) {
            const data = await resp.json();
            text = data.choices?.[0]?.message?.content || ''; usage = data.usage || {};
            finish = data.choices?.[0]?.finish_reason || 'stop'; respModel = data.model || model;
        } else {
            const reader = resp.body.getReader(), decoder = new TextDecoder();
            let buffer = '';
            while (!sawDone && !streamError) {
                const { value, done: eof } = await reader.read();
                if (eof) break;
                armTimer();
                buffer += decoder.decode(value, { stream: true });
                const lines = buffer.split(/\r?\n/); buffer = lines.pop();
                lines.forEach(handleLine);
            }
            handleLine(buffer + decoder.decode());
            reader.cancel().catch(() => {});
        }

        if (!text.trim()) return { error: streamError || 'Model tidak mengirim teks jawaban.', retryable: true };
        if (streamError) return done(`Aliran jawaban terputus: ${streamError}`, true);
        if (finish === 'length') return done(`Jawaban terpotong karena mencapai batas ${MAX_TOKENS} token. Aktifkan "Konteks" lalu minta "lanjutkan".`);
        if (!finish && !sawDone) return done('Koneksi berakhir sebelum jawaban selesai.', true);
        return done();
    } catch (err) {
        if (signal?.aborted) return { aborted: true, text: text.trim(), model: respModel };
        const reason = timedOut ? `Tidak ada data dari model selama ${IDLE_TIMEOUT_MS / 1000} detik.` : `Gagal terhubung ke ${cleanUrl} (${err.message || 'Network/CORS'}).`;
        if (text.trim()) return done(`Aliran jawaban terputus. ${reason}`, true);
        // 9Router 0.5.123 mengirim sebagian balasan 429 tanpa header CORS, sehingga browser
        // hanya melihat "Failed to fetch". Jika router masih menjawab, anggap model ini ditolak.
        if (!gotResponse && !timedOut && await isRouterReachable()) {
            return { error: `9Router aktif, tetapi permintaan ke ${model} gagal dan browser tidak bisa membaca detailnya (biasanya semua akun model ini sedang kena limit / 429).`, reason: 'kemungkinan 429', retryable: true };
        }
        return { error: reason, retryable: timedOut };
    } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', forwardAbort);
    }
}
