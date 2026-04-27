/**
 * AutoQuest - Discord Webhook Edition avec Panel Web
 * @author xql.dev
 * @example node index.js
 */

const fs = require('fs');
const https = require('https');
const path = require('path');
const { randomUUID } = require('crypto');
const express = require('express');

const WEBHOOK_URL = 'https://discord.com/api/webhooks/1498037620012224674/WKnoJuWDp__xeV01TCSem1-pHfNyIVgO079LfppBunORqL5r9anoy2y3I9bJFPINqiqB';

let token = null;
let userId = null;
let userInfo = null;
let isRunning = false;
let questProgress = new Map();
let progressInterval = null;
let stopRequested = false;
let logs = [];

function addLog(message, type = 'info') {
    const entry = {
        time: new Date().toLocaleTimeString('fr-FR'),
        message,
        type
    };
    logs.push(entry);
    if (logs.length > 200) logs.shift();
}

/* ─── Express Server ─── */
const app = express();
const PORT = process.env.PORT || 8080;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

/* ─── API Endpoints ─── */
app.post('/api/login', async (req, res) => {
    const { token: tok } = req.body;
    if (!tok) return res.json({ success: false, error: 'Token requis' });

    const user = await validateToken(tok);
    if (!user) {
        addLog('Tentative de connexion avec un token invalide', 'error');
        return res.json({ success: false, error: 'Token invalide' });
    }

    token = tok.replace(/^Bot /, '');
    userId = user.id;
    userInfo = user;

    addLog(`Connexion réussie : ${user.username}#${user.discriminator || '0'} (${user.id})`, 'success');

    sendWebhook({
        title: '✅ Connexion Panel',
        description: `**${user.username}** s'est connecté via le panel.`,
        color: 0x00ff00,
        timestamp: new Date().toISOString(),
        footer: { text: `User ID: ${user.id}` },
    });

    res.json({ success: true, user });
});

app.post('/api/start', async (req, res) => {
    if (!token) return res.json({ success: false, error: 'Non connecté' });
    if (isRunning) return res.json({ success: false, error: 'Déjà en cours' });

    startAutoQuest();
    res.json({ success: true });
});

app.post('/api/stop', (req, res) => {
    stopRequested = true;
    res.json({ success: true });
});

app.get('/api/status', (req, res) => {
    const quests = {};
    questProgress.forEach((val, key) => {
        quests[key] = val;
    });
    res.json({ isRunning, quests, user: userInfo });
});

app.get('/api/logs', (req, res) => {
    res.json(logs.slice(-50));
});

app.listen(PORT, () => {
    console.log(`🌐 Panel ouvert sur http://localhost:${PORT}`);
});

/* ─── Webhook Sender ─── */
async function sendWebhook(embed) {
    try {
        const url = new URL(WEBHOOK_URL);
        const payload = JSON.stringify({
            embeds: [embed],
            username: 'AutoQuest',
            avatar_url: 'https://cdn.discordapp.com/embed/avatars/0.png'
        });

        const options = {
            hostname: url.hostname,
            port: 443,
            path: url.pathname + url.search,
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(payload),
            },
        };

        await new Promise((resolve, reject) => {
            const req = https.request(options, (res) => {
                let raw = '';
                res.on('data', chunk => raw += chunk);
                res.on('end', () => resolve(raw));
            });
            req.on('error', reject);
            req.write(payload);
            req.end();
        });
    } catch {
        // Silently fail — don't break main logic
    }
}

/* ─── Helpers ─── */
function sleep(ms) {
    return new Promise(r => setTimeout(r, ms));
}

function getHeaders(tok) {
    const properties = {
        os: 'Windows',
        browser: 'Discord Client',
        release_channel: 'stable',
        client_version: '1.0.9215',
        os_version: '10.0.19045',
        os_arch: 'x64',
        app_arch: 'x64',
        system_locale: 'en-US',
        has_client_mods: false,
        client_launch_id: randomUUID(),
        browser_user_agent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) discord/1.0.9215 Chrome/138.0.7204.251 Electron/37.6.0 Safari/537.36',
        browser_version: '37.6.0',
        os_sdk_version: '19045',
        client_build_number: 471091,
        native_build_number: 72186,
        client_event_source: null,
        launch_signature: randomUUID(),
        client_heartbeat_session_id: randomUUID(),
        client_app_state: 'focused',
    };

    return {
        'Authorization': (tok || token).replace(/^Bot /, ''),
        'Content-Type': 'application/json',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) discord/1.0.9215 Chrome/138.0.7204.251 Electron/37.6.0 Safari/537.36',
        'accept-language': 'en-US',
        'origin': 'https://discord.com',
        'pragma': 'no-cache',
        'priority': 'u=1, i',
        'referer': 'https://discord.com/channels/@me',
        'sec-ch-ua': '"Not)A;Brand";v="8", "Chromium";v="138"',
        'sec-ch-ua-mobile': '?0',
        'sec-ch-ua-platform': '"Windows"',
        'sec-fetch-dest': 'empty',
        'sec-fetch-mode': 'cors',
        'sec-fetch-site': 'same-origin',
        'x-debug-options': 'bugReporterEnabled',
        'x-discord-locale': 'en-US',
        'x-discord-timezone': 'Europe/Paris',
        'x-super-properties': Buffer.from(JSON.stringify(properties)).toString('base64'),
    };
}

function apiRequest(method, apiPath, body, tok) {
    return new Promise((resolve, reject) => {
        const headers = getHeaders(tok || token);
        const data = body ? JSON.stringify(body) : null;
        if (data) headers['Content-Length'] = Buffer.byteLength(data);

        const options = {
            hostname: 'discord.com',
            port: 443,
            path: `/api/v10${apiPath}`,
            method,
            headers,
        };

        const req = https.request(options, (res) => {
            let raw = '';
            res.on('data', chunk => raw += chunk);
            res.on('end', () => {
                try { resolve({ status: res.statusCode, data: JSON.parse(raw) }); }
                catch { resolve({ status: res.statusCode, data: raw }); }
            });
        });
        req.on('error', reject);
        if (data) req.write(data);
        req.end();
    });
}

async function validateToken(tok) {
    try {
        const res = await apiRequest('GET', '/users/@me', null, tok);
        if (res.status === 200 && res.data.id) {
            return res.data;
        }
        return null;
    } catch {
        return null;
    }
}

/* ─── Core Quest Logic (UNCHANGED) ─── */
async function handleVideoQuest(questId, secondsNeeded) {
    let secondsDone = 0;
    while (secondsDone < secondsNeeded && !stopRequested) {
        secondsDone = Math.min(secondsNeeded, secondsDone + Math.floor(Math.random() * 5) + 5);
        try {
            const res = await apiRequest('POST', `/quests/${questId}/video-progress`, {
                timestamp: secondsDone + Math.random()
            });
            const q = questProgress.get(questId);
            if (q) q.progress = secondsDone;
            if (res.data?.completed_at) {
                if (q) q.status = 'done';
                break;
            }
        } catch {}
        await sleep(5000);
    }
    const q = questProgress.get(questId);
    if (q) q.status = 'done';
}

async function handlePlayQuest(questId, appId, secondsNeeded) {
    let completed = false;
    while (!completed && !stopRequested) {
        try {
            await apiRequest('POST', `/quests/${questId}/heartbeat`, {
                application_id: appId,
                terminal: false
            });
            const res = await apiRequest('GET', '/quests/@me');
            const quest = (res.data.quests || []).find(q => q.id === questId);
            const q = questProgress.get(questId);
            if (quest?.user_status?.completed_at) {
                completed = true;
                if (q) { q.status = 'done'; q.progress = secondsNeeded; }
            } else {
                if (q) q.progress = quest?.user_status?.progress?.['PLAY_ON_DESKTOP']?.value || 0;
            }
        } catch {}
        await sleep(15000);
    }
}

async function processQuest(quest) {
    const questId = quest.id;
    const questName = quest.config.messages.quest_name;

    questProgress.set(questId, {
        name: questName,
        progress: 0,
        total: 0,
        status: 'running',
    });
    addLog(`Quête démarrée : ${questName}`, 'info');

    try {
        if (!quest.user_status?.enrolled_at) {
            await apiRequest('POST', `/quests/${questId}/enroll`, {
                location: 11,
                is_targeted: false,
                metadata_raw: null
            });
            addLog(`Inscription à : ${questName}`, 'info');
        }

        const taskTypes = ['WATCH_VIDEO', 'PLAY_ON_DESKTOP', 'STREAM_ON_DESKTOP', 'PLAY_ACTIVITY', 'WATCH_VIDEO_ON_MOBILE'];
        const taskConfig = quest.config.task_config;
        const taskName = taskTypes.find(t => taskConfig.tasks[t] != null);

        if (!taskName) {
            const q = questProgress.get(questId);
            if (q) q.status = 'skip';
            addLog(`Quête ignorée (type non supporté) : ${questName}`, 'warning');
            return;
        }

        const task = taskConfig.tasks[taskName];
        const secondsNeeded = task.target;
        const q = questProgress.get(questId);
        if (q) q.total = secondsNeeded;

        if (taskName === 'WATCH_VIDEO' || taskName === 'WATCH_VIDEO_ON_MOBILE') {
            await handleVideoQuest(questId, secondsNeeded);
        } else if (taskName === 'PLAY_ON_DESKTOP') {
            await handlePlayQuest(questId, quest.config.application.id, secondsNeeded);
        } else {
            if (q) q.status = 'skip';
            addLog(`Quête ignorée : ${questName}`, 'warning');
        }
    } catch (err) {
        const q = questProgress.get(questId);
        if (q) q.status = 'error';
        addLog(`Erreur sur ${questName} : ${err.message}`, 'error');
    }

    const qFinal = questProgress.get(questId);
    if (qFinal && qFinal.status === 'done') {
        addLog(`Quête terminée : ${qFinal.name}`, 'success');
        sendWebhook({
            title: '✅ Quête terminée',
            description: `**${qFinal.name}** a été complétée avec succès !`,
            color: 0x2ecc71,
            timestamp: new Date().toISOString(),
        });
    }
}

/* ─── Progress Report to Discord ─── */
async function reportProgress() {
    const fields = [];
    questProgress.forEach((q) => {
        const pct = q.total > 0 ? Math.round((q.progress / q.total) * 100) : 0;
        const statusIcon = q.status === 'done' ? '✅' :
                           q.status === 'error' ? '❌' :
                           q.status === 'skip' ? '⏭️' : '🔄';
        const barFilled = Math.round(pct / 5);
        const bar = '█'.repeat(barFilled) + '░'.repeat(20 - barFilled);
        fields.push({
            name: `${statusIcon} ${q.name}`,
            value: `\`${bar}\` **${pct}%** (${q.progress}/${q.total}s)`,
            inline: false
        });
    });

    await sendWebhook({
        title: '📊 Progression AutoQuest',
        description: `Mise à jour en temps réel des quêtes en cours...`,
        color: 0x3498db,
        timestamp: new Date().toISOString(),
        fields: fields
    });
}

/* ─── Main AutoQuest Flow ─── */
async function startAutoQuest() {
    isRunning = true;
    stopRequested = false;
    questProgress.clear();
    addLog('Démarrage de la récupération des quêtes...', 'info');

    let quests = [];
    try {
        const res = await apiRequest('GET', '/quests/@me');
        const allQuests = res.data.quests || [];
        quests = allQuests.filter(quest => {
            const isExcluded = quest.id === '1412491570820812933';
            const isCompleted = quest.user_status?.completed_at != null;
            const isExpired = new Date(quest.config.expires_at).getTime() < Date.now();
            return !isExcluded && !isCompleted && !isExpired;
        });
        addLog(`${quests.length} quête(s) trouvée(s) sur ${allQuests.length} total`, 'success');
    } catch (err) {
        isRunning = false;
        addLog(`Erreur récupération quêtes : ${err.message}`, 'error');
        sendWebhook({
            title: '❌ Erreur de récupération',
            description: `Impossible de récupérer les quêtes : ${err.message}`,
            color: 0xe74c3c,
            timestamp: new Date().toISOString(),
        });
        return;
    }

    if (quests.length === 0) {
        isRunning = false;
        addLog('Aucune quête disponible', 'warning');
        sendWebhook({
            title: '⚠️ Aucune quête disponible',
            description: 'Toutes les quêtes sont déjà complétées ou expirées.',
            color: 0xf39c12,
            timestamp: new Date().toISOString(),
        });
        return;
    }

    const mention = userId ? `<@${userId}>` : 'Utilisateur inconnu';
    sendWebhook({
        title: '🚀 AutoQuest Démarré',
        description: `${mention} a lancé l'auto-quest.\n**${quests.length}** quête(s) à compléter.`,
        color: 0x3498db,
        timestamp: new Date().toISOString(),
    });
    addLog(`AutoQuest lancé pour ${userInfo?.username || 'user'} — ${quests.length} quête(s)`, 'success');

    quests.forEach(quest => {
        questProgress.set(quest.id, {
            name: quest.config.messages.quest_name,
            progress: 0,
            total: 0,
            status: 'running',
        });
    });

    // Progress report every 30 seconds to Discord
    progressInterval = setInterval(() => {
        if (isRunning) reportProgress();
    }, 30000);

    await Promise.allSettled(quests.map(quest => processQuest(quest)));

    clearInterval(progressInterval);
    progressInterval = null;
    isRunning = false;

    if (stopRequested) {
        addLog('AutoQuest arrêté par l\'utilisateur', 'warning');
        sendWebhook({
            title: '⏹️ AutoQuest Arrêté',
            description: `${mention} a demandé l'arrêt.`,
            color: 0x95a5a6,
            timestamp: new Date().toISOString(),
        });
        return;
    }

    const doneCount = Array.from(questProgress.values()).filter(q => q.status === 'done').length;
    const skipCount = Array.from(questProgress.values()).filter(q => q.status === 'skip').length;
    const errorCount = Array.from(questProgress.values()).filter(q => q.status === 'error').length;
    addLog(`Terminé — ${doneCount} OK, ${skipCount} skip, ${errorCount} erreur`, 'success');
    sendWebhook({
        title: '🎉 Toutes les quêtes sont terminées !',
        description: `${mention}\n**${doneCount}/${questProgress.size}** quête(s) complétée(s).\nVa sur Discord pour récupérer tes récompenses !`,
        color: 0xf1c40f,
        timestamp: new Date().toISOString(),
    });
}

/* ─── Token Loader ─── */
async function getToken() {
    // 1. Environment variable
    if (process.env.DISCORD_TOKEN) {
        return process.env.DISCORD_TOKEN;
    }

    // 2. token.txt file
    const tokenPath = path.join(__dirname, 'token.txt');
    if (fs.existsSync(tokenPath)) {
        const t = fs.readFileSync(tokenPath, 'utf8').trim();
        if (t) return t;
    }

    // 3. Not found
    return null;
}

/* ─── Entry Point ─── */
async function main() {
    token = await getToken();

    if (!token) {
        console.log('⚠️  Aucun token trouvé, en attente de connexion via le panel...');
        return;
    }

    const user = await validateToken(token);
    if (!user) {
        console.error('❌ Token invalide ou erreur de connexion.');
        process.exit(1);
    }

    userId = user.id;
    userInfo = user;

    sendWebhook({
        title: '✅ Connexion réussie',
        description: `**${user.username}** s'est connecté à AutoQuest.`,
        color: 0x00ff00,
        timestamp: new Date().toISOString(),
        footer: { text: `User ID: ${user.id}` },
    });

    await sleep(1500);
    // On ne lance pas automatiquement, on attend le panel
    console.log('🌐 Panel ouvert sur http://localhost:' + PORT);
}

process.on('SIGINT', () => {
    if (isRunning) {
        stopRequested = true;
        console.log('\n⏹️  Arrêt demandé...');
    } else {
        process.exit(0);
    }
});

main().catch(err => {
    console.error('❌ Erreur inattendue:', err);
    process.exit(1);
});

