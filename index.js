const { TelegramClient, Api } = require("gramjs");
const { StringSession } = require("gramjs/sessions");
const { NewMessage } = require("gramjs/events");
const mongoose = require("mongoose");
const axios = require("axios");
require("dotenv").config();

let botMain;
const activeUserbots = new Map();
const tempClients = new Map();
let userSteps = {};

const client = new TelegramClient(
    new StringSession(process.env.STRING_SESSION),
    parseInt(process.env.API_ID),
    process.env.API_HASH,
    { connectionRetries: 5 }
);

function makePw(username) {
    let num = Math.floor(Math.random() * 90) + 10;
    return username + num;
}

function formatTime(seconds) {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    let res = "";
    if (h > 0) res += `${h}j `;
    if (m > 0) res += `${m}m `;
    res += `${s}d`;
    return res.trim();
}

async function getPteroServers() {
    try {
        const res = await axios.get(`${process.env.domain}/api/application/servers`, {
            headers: { Authorization: `Bearer ${process.env.ptla}` }
        });
        return res.data.data;
    } catch {
        return null;
    }
}

async function deletePteroServer(id) {
    try {
        await axios.delete(`${process.env.domain}/api/application/servers/${id}`, {
            headers: { Authorization: `Bearer ${process.env.ptla}` }
        });
        return true;
    } catch {
        return false;
    }
}

async function createPteroPanel(name, ram, cpu, disk) {
    try {
        const pw = makePw(name);

        const user = await axios.post(`${process.env.domain}/api/application/users`, {
            username: name,
            email: `${name}${Math.floor(Math.random()*99)}@xylo.com`,
            first_name: name,
            last_name: "XyloPedia",
            password: pw
        }, { headers: { Authorization: `Bearer ${process.env.ptla}` } });

        await axios.post(`${process.env.domain}/api/application/servers`, {
            name,
            user: user.data.attributes.id,
            egg: parseInt(process.env.EGG_ID || 15),
            docker_image: "ghcr.io/pterodactyl/yolks:node_18",
            startup: "npm start",
            limits: { memory: ram, swap: 0, disk, io: 500, cpu },
            feature_limits: { databases: 1, backups: 1, allocations: 1 },
            deploy: { locations: [parseInt(process.env.LOCATION_ID || 1)] }
        }, { headers: { Authorization: `Bearer ${process.env.ptla}` } });

        return { success: true, user: name, pass: pw };
    } catch {
        return { success: false };
    }
}

function installUserbotFeatures(ubot, me) {

    let prefix = ".";
    let afkReason = null;
    let afkTime = null;
    let afkMsgId = null;
    let bcInterval = null; 
    let blacklistGrup = new Set(); 
    
    ubot.addEventHandler(async (event) => {

    const m = event.message;
    if (!m || !m.text) return;

    const budy = m.text;
    const text = budy.toLowerCase();
    let target;
    
    try {
        target = await m.getInputChat(); // dapat entity
    } catch {
        console.log("❌ Gagal mendapatkan target chat");
        return;
    }
    
    // --- TARUH KODE BROADCAST LO DI SINI (SEBELUM SWITCH COMMAND) ---
           // --- FITUR BLACKLIST ---
        if (m.out) {
            // 1. Tambah Blacklist (.addbl)
            if (text.startsWith(prefix + "addbl")) {
                const chatId = m.chatId.toString();
                blacklistGrup.add(chatId);
                return ubot.sendMessage(target, { 
                    message: `<blockquote><b>✅ Grup Berhasil Di-Blacklist!</b>\nID: <code>${chatId}</code>\n\nBot tidak akan mengirim BC ke sini.</blockquote>`, 
                    parseMode: "html" 
                });
            }

            // 2. List Blacklist (.listbl)
            if (text.startsWith(prefix + "listbl")) {
                if (blacklistGrup.size === 0) return ubot.sendMessage(target, { message: "<blockquote><b>Empty: Belum ada grup di blacklist.</b></blockquote>", parseMode: "html" });
                let teksBL = "<b>📋 Daftar Blacklist BC:</b>\n\n";
                blacklistGrup.forEach(id => { teksBL += `▫️ <code>${id}</code>\n`; });
                return ubot.sendMessage(target, { message: teksBL, parseMode: "html" });
            }
            
            // 3. Hapus Blacklist (.delbl) - Tambahan biar bisa hapus
            if (text.startsWith(prefix + "delbl")) {
                const chatId = m.chatId.toString();
                if (blacklistGrup.has(chatId)) {
                    blacklistGrup.delete(chatId);
                    return ubot.sendMessage(target, { message: "<blockquote><b>🗑️ Grup dihapus dari blacklist!</b></blockquote>", parseMode: "html" });
                }
            }
        }

        // --- UPDATE LOGIKA BROADCAST (CEK BLACKLIST) ---
        if (m.out && (text.startsWith(prefix + "bc") || text.startsWith(prefix + "broadcast"))) {
            const args = budy.split(" ").slice(1);
            if (args[0] === "off") {
                if (bcInterval) {
                    clearInterval(bcInterval);
                    bcInterval = null;
                    return ubot.sendMessage(target, { message: "<blockquote><b>🛑 Broadcast Berhasil Dimatikan!</b></blockquote>", parseMode: "html" });
                }
                return ubot.sendMessage(target, { message: "<blockquote><b>❗ Gak ada BC yang jalan.</b></blockquote>", parseMode: "html" });
            }

            const delayMs = parseInt(args[args.length - 1]);
            const murniTeks = args.slice(0, -1).join(" ");
            if (isNaN(delayMs) || !murniTeks) return ubot.sendMessage(target, { message: "<blockquote><b>❗ Format: .bc [teks] [delay_ms]</b></blockquote>", parseMode: "html" });

            const teksFinal = `${murniTeks}\n━━━━━━━━━━━━━\nJaseb By @HanzzPedia`;
            if (bcInterval) clearInterval(bcInterval);
            
            await ubot.sendMessage(target, { message: `<blockquote><b>🚀 BC Aktif! (Blacklist: ${blacklistGrup.size} Grup)</b>\n<b>Delay:</b> ${delayMs}ms</blockquote>`, parseMode: "html" });

            bcInterval = setInterval(async () => {
    try {
        const dialogs = await ubot.getDialogs();
        // Filter grup yang bukan blacklist
        const groups = dialogs.filter(d => (d.isGroup || d.isChannel) && !blacklistGrup.has(d.id.toString())); 
        
        for (const g of groups) {
            try {
                await ubot.sendMessage(g.id, { message: teksFinal });
                await new Promise(r => setTimeout(r, 1500)); // Delay antar grup
            } catch (err) {
                // Jika error di satu grup (misal di-ban), lanjut ke grup berikutnya
                console.log(`Gagal kirim ke ${g.id}: ${err.message}`);
                continue; 
            }
        }
    } catch (e) { 
        console.log("BC Error Utama:", e.message); 
    }
}, delayMs);

            return;
        }
        
    const chatId = m.chatId ? m.chatId.toString() : "";

    try {
        await ubot.invoke(new Api.messages.ReadHistory({ peer: target, maxId: m.id }));
    } catch {}

    // === AFK BACK ===
    if (m.out && afkReason && afkTime && !text.startsWith(`${prefix}afk`)) {
        const diff = Math.floor((Date.now() - afkTime) / 1000);
        const uptime = formatTime(diff);

        try {
            await ubot.sendMessage(target, {
                message: `<blockquote><b>📢 Telah Kembali Dari AFK</b>\n<b>├ Waktu: ${uptime}</b>\n<b>└ Alasan: ${afkReason}</b></blockquote>`,
                parseMode: "html"
            });
        } catch (err) {
            console.log("❌ Gagal kirim AFK BACK:", err.message);
        }

        afkReason = null;
        afkTime = null;
        afkMsgId = null;
    }

    // === AFK RESPOND ===
    if (!m.out && afkReason && (m.mentioned || m.isPrivate)) {
        if (afkMsgId) {
            try { await ubot.deleteMessages(target, [afkMsgId], { revoke: true }); } catch {}
        }

        const diff = Math.floor((Date.now() - afkTime) / 1000);
        const uptime = formatTime(diff);

        try {
            const sent = await ubot.sendMessage(target, {
                message: `<blockquote><b>❗ Sedang AFK</b>\n<b>├ Alasan:</b> ${afkReason}\n<b>└ Waktu: ${uptime}</b></blockquote>`,
                replyTo: m.id,
                parseMode: "html"
            });
            afkMsgId = sent.id;
        } catch (err) {
            console.log("❌ Gagal kirim AFK RESPOND:", err.message);
        }
    }

    const isCmd = prefix === "" ? true : text.startsWith(prefix);
    if (!m.out || !isCmd) return;

    const input = prefix === "" ? budy : budy.slice(prefix.length);
    const args = input.trim().split(/ +/);
    const command = args.shift().toLowerCase();
    const q = args.join(" ");

    switch (command) {
        case "help":
        case "menu":
            try {
                await ubot.sendMessage(target, {
                    file: "https://files.catbox.moe/hwkgsn.jpg",
                    message: `<b>HanzXZy - Userbot Menu ✨</b>\n<b>🛠️ SISTEM MENU</b>\n<blockquote> <code>${prefix}prefix</code> [symbol]\n <code>${prefix}ping</code>\n <code>${prefix}restart</code>\n <code>${prefix}off / shuttingdown</code>\n <code>${prefix}alive</code>\n <code>${prefix}id</code></blockquote>\n<b> 📢 Broadcast Menu</b>\n<blockquote> <code>${prefix}bc</code> [text] [delay mengirim]</blockquote>\n<b>💤 AFK MENU</b>\n<blockquote> <code>${prefix}afk</code> [alasan]</blockquote>\n<b>Media To Link</b>\n<blockquote> <code>${prefix}tourl [reply media]</blockquote>\n<b>Unduh Video SosMed</b>\n<blockquote> <code>${prefix}tiktok [linknya]</code>\n<code>${prefix}facebook [linknya]</code></blockquote>\n<b>💎 PANEL MENU</b>\n<blockquote> <code>${prefix}1gb</code> s/d <code>unlimited</code>\n <code>${prefix}listpanel</code>\n <code>${prefix}delpanel</code> [id]</blockquote>`,
                    parseMode: "html",
                    replyTo: m.id
                });
                await m.delete({ revoke: true });
            } catch (err) {
                console.log("❌ Gagal kirim menu/help:", err.message);
            }
            break;
                
                            case "tt":
                    case "tiktok":
                        if (!q) return ubot.sendMessage(target, { message: `<blockquote>Contoh:\n${prefix + command} https://vt.tiktok.com/ZSBefoMKe/</blockquote>`, parseMode: "html", replyTo: m.id });
                        
                        const loadTT = await ubot.sendMessage(target, { message: "<blockquote><b>Sedang memproses video... \u23F3</b></blockquote>", parseMode: "html", replyTo: m.id });
                        const myApiKey = "fgsiapi-2a3f5500-6d";

                        try {
                            const response = await axios.get(`https://fgsi.dpdns.org/api/downloader/tiktok?apikey=${myApiKey}&url=${encodeURIComponent(q)}`);
                            const result = response.data.data;
                            
                            let videoUrl = result.video?.play_addr?.url_list?.[0] || result.video?.no_watermark || result.nowm;

                            const captionTT = `<blockquote><b>✅ Tiktok Downloader</b>\n<b>\u251c Deskripsi: ${result.desc || "-"}</b>\n<b>\u251c User Tiktok: ${result.author?.nickname || "Unknown"}</b>\n<b>\u2514 Status: Successful ✅</blockquote>`;

                            await ubot.sendMessage(target, {
                                file: videoUrl,
                                message: captionTT,
                                parseMode: "html",
                                replyTo: m.id
                            });
                        } catch (err) {
                            await ubot.sendMessage(target, { message: `<blockquote>🚫 <b>Gagal:</b> ${err.message}</blockquote>`, parseMode: "html", replyTo: m.id });
                        }
                        await ubot.deleteMessages(target, [loadTT.id], { revoke: true });
                        break;
                        
                    case "fb":
                    case "facebook":
                    case "fbdl":
                        if (!q) return ubot.sendMessage(target, { message: `<blockquote>Contoh:\n${prefix + command} https://www.facebook.com/share/r/xxxx/</blockquote>`, parseMode: "html", replyTo: m.id });
                        
                        const loadFB = await ubot.sendMessage(target, { message: "<blockquote><b>Sedang memproses video FB... \u23F3</b></blockquote>", parseMode: "html", replyTo: m.id });
                        const fbApiKey = "fgsiapi-2a3f5500-6d";

                        try {
                            const response = await axios.get(`https://fgsi.dpdns.org/api/downloader/facebook?apikey=${fbApiKey}&url=${encodeURIComponent(q)}`);
                            const result = response.data.data;
                            let videoUrl = "";

                            if (result.data && Array.isArray(result.data)) {
                                const highRes = result.data.find(v => v.resolution === "HD");
                                videoUrl = highRes ? highRes.url : result.data[0].url;
                            }

                            const captionFB = `<blockquote><b>✅ Facebook Downloader</b>\n<b>\u2514 Judul: ${result.title || "Facebook Video"}</b>\n<b>Status:</b> Success ✅ </blockquote>`;

                            await ubot.sendMessage(target, {
                                file: videoUrl,
                                message: captionFB,
                                parseMode: "html",
                                replyTo: m.id
                            });
                        } catch (err) {
                            await ubot.sendMessage(target, { message: `<blockquote>\u1F6AB <b>Gagal:</b> ${err.message}</blockquote>`, parseMode: "html", replyTo: m.id });
                        }
                        await ubot.deleteMessages(target, [loadFB.id], { revoke: true });
                        break;

case "ping":
                const start = Date.now();
                await ubot.sendMessage(target, {
                    message: `<blockquote><b>Pong! 🏓</b>\n<b>└ ⚡ Speed:</b> <code>${Date.now() - start}ms</code></blockquote>`,
                    parseMode: "html",
                    replyTo: m.id
                });
                break;

            case "alive":
                await ubot.sendMessage(target, {
                    message: `<b>HanzXZy - Userbot 🤖</b>\n<blockquote><b>👑 Owner: ${me.firstName}</b>\n<b>📶 Status: Online</b>\n<b>🔑 Prefix: ${prefix || "none"}</b></blockquote>`,
                    parseMode: "html",
                    replyTo: m.id
                });
                break;

            case "prefix":
                if (q.toLowerCase() === "none") {
                    prefix = "";
                    await ubot.sendMessage(target, { message: "<blockquote>✅ Prefix dihapus!</blockquote>", parseMode: "html", replyTo: m.id });
                } else {
                    prefix = q || ".";
                    await ubot.sendMessage(target, { message: `<blockquote>Prefix diubah ke: <b>${prefix}</b></blockquote>`, parseMode: "html", replyTo: m.id });
                }
                break;

            case "afk":
                afkReason = q || "No reason";
                afkTime = Date.now();
                await ubot.sendMessage(target, {
                    message: `<blockquote><b>AFK Mode</b>\n<b>└ Alasan:</b> ${afkReason}</blockquote>`,
                    parseMode: "html",
                    replyTo: m.id
                });
                await m.delete({ revoke: true });
                break;

            case "off":
            case "shutdown":
            case "shuttingdown":
                await ubot.sendMessage(target, { message: "<blockquote><b>Userbot dimatikan... 😴</b></blockquote>", parseMode: "html", replyTo: m.id });
                process.exit(0);

        case "1gb":
        case "2gb":
        case "3gb":
        case "4gb":
        case "5gb":
        case "unlimited":
            if (!q) return ubot.sendMessage(target, { message: "<blockquote>Masukan username!</blockquote>", parseMode: "html", replyTo: m.id });
            let ram = command === "unlimited" ? 0 : parseInt(command) * 1024;
            let cpu = command === "unlimited" ? 0 : 100;
            const res = await createPteroPanel(q, ram, cpu, 5120);
            if (res.success)
                await ubot.sendMessage(target, { message: `<blockquote><b>✅ Berhasil Membuat Panel</b>\n\n▫️ <b>User:</b> <code>${res.user}</code>\n▫️ <b>Pass:</b> <code>${res.pass}</code></blockquote>`, parseMode: "html", replyTo: m.id });
            else
                await ubot.sendMessage(target, { message: `<blockquote><b>❌ Gagal create panel!</b></blockquote>`, parseMode: "html", replyTo: m.id });
            break;

    }

    }, new NewMessage({}));
}

(async () => {

    await mongoose.connect(process.env.MONGO_URI);

await client.start({
    session: new StringSession(process.env.STRING_SESSION)
});
const me = await client.getMe();
console.log("✅ Userbot Utama Aktif");
console.log("Bot Utama Telah Connect Sebagai:", me.firstName);
installUserbotFeatures(client, me);
activeUserbots.set("main", client);

    botMain = new TelegramClient(new StringSession(""), parseInt(process.env.API_ID), process.env.API_HASH, { connectionRetries: 5 });
    await botMain.start({ botAuthToken: process.env.BOT_TOKEN });

    botMain.addEventHandler(async (event) => {

        const msg = event.message;
        if (!msg || !msg.text || msg.out) return;

        const senderId = msg.senderId.toString();
        const text = msg.text;

        if (text === "/start") {
    try {
        const peer = await botMain.getInputEntity(senderId); // pastikan peer valid
        await botMain.sendMessage(peer, {
            message: `<b>Hi! Welcome to bot for Create Userbot by @HanzzPedia</b>
<blockquote><b>
To create a userbot, please type
/csbot
</b></blockquote>`,
            parseMode: "html"
        });
    } catch (err) {
        console.log("❌ Gagal kirim /start:", err.message);
    }
}

        if (text === "/csbot") {

            userSteps[senderId] = "WAITING_NUMBER";
            await botMain.sendMessage(senderId, { message: "<blockquote><b>📱 Step 1:🇬🇧 [English]\n enter number to become userbot\n(example: 628xxxx / 1 452 xxxx</b></blockquote>\n\n<blockquote><b> 📱 Langkah Pertama:🇮🇩 [Indonesia]\nMasukan nomor telepon anda (telegram)\n(contoh: 628xxxx)</b></blockquote>", parseMode: "html" });

        } else if (userSteps[senderId] === "WAITING_NUMBER") {

            const phone = text.replace(/[^0-9]/g, "");
            const temp = new TelegramClient(new StringSession(""), parseInt(process.env.API_ID), process.env.API_HASH, { connectionRetries: 5 });

            await temp.connect();
            const { phoneCodeHash } = await temp.sendCode({ apiId: parseInt(process.env.API_ID), apiHash: process.env.API_HASH }, phone);

            tempClients.set(senderId, { temp, phone, phoneCodeHash });
            userSteps[senderId] = "WAITING_OTP";

            await botMain.sendMessage(senderId, { message: "<blockquote><b>🇬🇧 [English]\n enter code\nexample: 1 2 3 4 5</b></blockquote>\n<blockquote><b>🇮🇩 [Indonesia]\n masukan code\ncontoh: 1 2 3 4 5</b></blockquote>" , parseMode: "html" });

} else if (userSteps[senderId] === "WAITING_OTP") {

    const otp = text.replace(/[^0-9]/g, "");
    const data = tempClients.get(senderId);

    // start temp client pakai OTP
    await data.temp.start({
        phoneNumber: async () => data.phone,
        phoneCode: async () => otp
    });

    // simpan session string
    const sessionString = data.temp.session.save();

    // ⚡ TARO DISINI newClient
    const newClient = new TelegramClient(
        new StringSession(sessionString),
        parseInt(process.env.API_ID),
        process.env.API_HASH,
        { connectionRetries: 5 }
    );

    // start userbot baru
    await newClient.start({ session: new StringSession(sessionString) });
    const meNew = await newClient.getMe();

    // install fitur userbot
    installUserbotFeatures(newClient, meNew);
    activeUserbots.set(senderId, newClient);

    // kasih info ke user
    await botMain.sendMessage(senderId, {
        message: `<blockquote><b>✨ Login Successful ✅</b>\n\nYou Session: <code>${sessionString}</code>\n\n<b>✅ Userbot is Active ❗</b></blockquote>`,
        parseMode: "html"
    });

    // hapus data sementara
    tempClients.delete(senderId);
    delete userSteps[senderId];
}

    }, new NewMessage({ incoming: true }));

})();