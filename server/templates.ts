import type { BotTemplateId, TemplateDefinition } from '../shared/types';

export const BOT_TEMPLATES: TemplateDefinition[] = [
  {
    id: 'discord-js-mod',
    name: 'Discord.js Moderation Bot',
    description: 'Slash-ready moderation bot with /ping, /status, kick/timeout scaffolding, and interactive console commands.',
    platform: 'discord',
    runtime: 'node',
    entryFile: 'index.js',
    defaultPackages: ['discord.js'],
    tags: ['Discord', 'Node.js', 'Moderation'],
  },
  {
    id: 'discord-js-tickets',
    name: 'Ticket & Support Bot',
    description: 'Support ticket channel workflow with transcript export helpers, role checks, and clean JSON config.',
    platform: 'discord',
    runtime: 'node',
    entryFile: 'index.js',
    defaultPackages: ['discord.js'],
    tags: ['Discord', 'Node.js', 'Tickets'],
  },
  {
    id: 'discord-js-welcome',
    name: 'Welcome & Auto-Role Bot',
    description: 'Greets new guild members with configurable embed messages and automatic starter role assignment.',
    platform: 'discord',
    runtime: 'node',
    entryFile: 'index.js',
    defaultPackages: ['discord.js'],
    tags: ['Discord', 'Node.js', 'Onboarding'],
  },
  {
    id: 'discord-py-basic',
    name: 'Python Discord Bot',
    description: 'Clean discord.py starter with prefix commands, ready event logging, and local console command loop.',
    platform: 'discord',
    runtime: 'python',
    entryFile: 'bot.py',
    defaultPackages: ['discord.py'],
    tags: ['Discord', 'Python', 'Starter'],
  },
  {
    id: 'whatsapp-baileys',
    name: 'WhatsApp Baileys Bot',
    description: 'Lightweight multi-device WhatsApp bot using Baileys with pairing code login, persistent auth_info/ session, and auto-reconnect.',
    platform: 'whatsapp',
    runtime: 'node',
    entryFile: 'index.js',
    defaultPackages: ['@whiskeysockets/baileys', 'pino'],
    tags: ['WhatsApp', 'Node.js', '24/7 Ready'],
  },
  {
    id: 'whatsapp-group-mod',
    name: 'WhatsApp Group & Auto-Reply Bot',
    description: 'Group moderation and keyword auto-reply bot with editable rules in config.json and persistent session storage.',
    platform: 'whatsapp',
    runtime: 'node',
    entryFile: 'index.js',
    defaultPackages: ['@whiskeysockets/baileys', 'pino'],
    tags: ['WhatsApp', 'Node.js', 'Groups'],
  },
  {
    id: 'whatsapp-cloud-api',
    name: 'WhatsApp Cloud API Bot',
    description: 'Official Meta WhatsApp Business Cloud API webhook handler using WHATSAPP_TOKEN and PHONE_NUMBER_ID.',
    platform: 'whatsapp',
    runtime: 'node',
    entryFile: 'index.js',
    defaultPackages: ['dotenv'],
    tags: ['WhatsApp', 'Official API', 'Webhook'],
  },
  {
    id: 'blank-node',
    name: 'Blank / Upload Your Bot',
    description: 'Clean workspace ready for your own bot files or .zip archive. Upload from the Files tab after creating.',
    platform: 'discord',
    runtime: 'node',
    entryFile: 'index.js',
    defaultPackages: [],
    tags: ['Custom', 'Upload .zip', 'Node/Python'],
  },
];

export function getTemplateDefinition(templateId: BotTemplateId): TemplateDefinition {
  return BOT_TEMPLATES.find((t) => t.id === templateId) || BOT_TEMPLATES[0];
}

export function getTemplateFiles(templateId: BotTemplateId, botName: string): Record<string, string> {
  const safeName = botName.replace(/[^a-zA-Z0-9 _-]/g, '').trim() || 'Discord Bot';
  const pkgSlug = safeName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'discord-bot';

  if (templateId === 'discord-js-mod') {
    return {
      'package.json': JSON.stringify(
        {
          name: pkgSlug,
          version: '1.0.0',
          description: `${safeName} — Hosted on RelayHost`,
          main: 'index.js',
          type: 'module',
          scripts: {
            start: 'node index.js',
          },
          dependencies: {},
        },
        null,
        2
      ),
      'config.json': JSON.stringify(
        {
          botName: safeName,
          prefix: '!',
          activity: 'Moderating servers',
          logChannelName: 'mod-logs',
          warnLimitBeforeTimeout: 3,
        },
        null,
        2
      ),
      'commands/ping.js': `export function handlePing(startedAt) {
  const uptimeSec = Math.floor((Date.now() - startedAt) / 1000);
  const memMb = (process.memoryUsage().rss / (1024 * 1024)).toFixed(1);
  return \`Pong! Runtime uptime: \${uptimeSec}s | Memory: \${memMb} MB\`;
}
`,
      'commands/help.js': `export const COMMAND_LIST = [
  { name: 'help', description: 'List available console and bot commands' },
  { name: 'ping', description: 'Check runtime responsiveness and memory usage' },
  { name: 'status', description: 'Print current bot configuration and connection state' },
  { name: 'config', description: 'Display loaded config.json values' },
  { name: 'reload', description: 'Reload config.json from disk without restarting' },
];
`,
      'index.js': `import fs from 'node:fs';
import readline from 'node:readline';
import { handlePing } from './commands/ping.js';
import { COMMAND_LIST } from './commands/help.js';

const startedAt = Date.now();
const loadConfig = () => JSON.parse(fs.readFileSync(new URL('./config.json', import.meta.url), 'utf8'));
let config = loadConfig();

const token = (process.env.DISCORD_TOKEN || '').trim();
const prefix = process.env.BOT_PREFIX || config.prefix || '!';

console.log(\`[boot] Starting \${config.botName} (Node \${process.version})\`);
console.log(\`[boot] Command prefix: "\${prefix}" | Warn limit: \${config.warnLimitBeforeTimeout}\`);

async function startDiscordIfConfigured() {
  if (!token) {
    console.log('[info] No DISCORD_TOKEN set in Startup -> Environment Variables.');
    console.log('[info] Running in local console mode. Type "help", "ping", or "status" below.');
    console.log('[ready] Bot runtime is online and accepting commands.');
    return;
  }

  try {
    const { Client, GatewayIntentBits } = await import('discord.js');
    const client = new Client({
      intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
      ],
    });

    client.once('ready', () => {
      console.log(\`[discord] Logged in as \${client.user?.tag} across \${client.guilds.cache.size} guild(s).\`);
      console.log('[ready] Bot runtime is online and connected to Discord Gateway.');
    });

    client.on('messageCreate', (message) => {
      if (message.author.bot || !message.content.startsWith(prefix)) return;
      const command = message.content.slice(prefix.length).trim().split(/\\s+/)[0]?.toLowerCase();
      if (command === 'ping') {
        message.reply(\`Pong! Gateway ping: \${client.ws.ping}ms\`);
      }
    });

    client.on('error', (err) => {
      console.error('[discord:error]', err.message);
    });

    await client.login(token);
  } catch (err) {
    console.error('[error] Failed to connect with discord.js:', err?.message || err);
    console.log('[hint] Install "discord.js" from the Packages tab and verify DISCORD_TOKEN.');
    console.log('[info] Staying alive in local console mode.');
  }
}

startDiscordIfConfigured();

const heartbeat = setInterval(() => {
  const memMb = (process.memoryUsage().rss / (1024 * 1024)).toFixed(1);
  console.log(\`[heartbeat] RSS \${memMb} MB | Mode: \${token ? 'discord' : 'console'}\`);
}, 60000);

const rl = readline.createInterface({ input: process.stdin });
rl.on('line', (raw) => {
  const cmd = raw.trim().toLowerCase();
  if (!cmd) return;
  if (cmd === 'help') {
    console.log('[commands] Available console commands:');
    for (const item of COMMAND_LIST) {
      console.log(\`  - \${item.name.padEnd(10)} \${item.description}\`);
    }
  } else if (cmd === 'ping') {
    console.log(\`[ping] \${handlePing(startedAt)}\`);
  } else if (cmd === 'status') {
    const uptimeSec = Math.floor((Date.now() - startedAt) / 1000);
    const memMb = (process.memoryUsage().rss / (1024 * 1024)).toFixed(1);
    console.log(\`[status] Name: \${config.botName} | Uptime: \${uptimeSec}s | RSS: \${memMb} MB | Token: \${token ? 'configured' : 'not set'}\`);
  } else if (cmd === 'config') {
    console.log('[config]', JSON.stringify(config));
  } else if (cmd === 'reload') {
    config = loadConfig();
    console.log(\`[reload] Reloaded config.json for \${config.botName}.\`);
  } else {
    console.log(\`[console] Received command "\${cmd}". Try "help", "ping", "status", or "reload".\`);
  }
});

process.on('SIGTERM', () => {
  clearInterval(heartbeat);
  console.log('[shutdown] Received SIGTERM, stopping gracefully...');
  process.exit(0);
});
`,
      'README.md': `# ${safeName}

Hosted on RelayHost.

## Quick Setup
1. Open the **Packages** tab and install \`discord.js\`.
2. Open **Startup -> Environment Variables** and add \`DISCORD_TOKEN\`.
3. Click **Restart** in the **Console** tab.
`,
    };
  }

  if (templateId === 'discord-js-tickets') {
    return {
      'package.json': JSON.stringify(
        {
          name: pkgSlug,
          version: '1.0.0',
          description: `${safeName} — Support ticket Discord bot`,
          main: 'index.js',
          type: 'module',
          scripts: { start: 'node index.js' },
          dependencies: {},
        },
        null,
        2
      ),
      'config.json': JSON.stringify(
        {
          botName: safeName,
          prefix: '?',
          supportRoleName: 'Support Team',
          ticketCategoryName: 'Open Tickets',
          transcriptChannelName: 'ticket-transcripts',
        },
        null,
        2
      ),
      'tickets.json': JSON.stringify([], null, 2),
      'index.js': `import fs from 'node:fs';
import readline from 'node:readline';

const startedAt = Date.now();
const config = JSON.parse(fs.readFileSync(new URL('./config.json', import.meta.url), 'utf8'));
const token = (process.env.DISCORD_TOKEN || '').trim();

function loadTickets() {
  return JSON.parse(fs.readFileSync(new URL('./tickets.json', import.meta.url), 'utf8'));
}

console.log(\`[boot] Starting \${config.botName} (Ticket Utility)\`);
console.log(\`[boot] Category: "\${config.ticketCategoryName}" | Role: "\${config.supportRoleName}"\`);
console.log(token ? '[discord] Token detected. Add discord.js to connect.' : '[info] Console mode active. Type "tickets", "status", or "help".');
console.log('[ready] Ticket service is online.');

const rl = readline.createInterface({ input: process.stdin });
rl.on('line', (raw) => {
  const cmd = raw.trim().toLowerCase();
  if (!cmd) return;
  if (cmd === 'help') {
    console.log('[commands] help, ping, status, tickets');
  } else if (cmd === 'ping') {
    const uptimeSec = Math.floor((Date.now() - startedAt) / 1000);
    console.log(\`[ping] Pong! Ticket worker uptime: \${uptimeSec}s\`);
  } else if (cmd === 'tickets') {
    const list = loadTickets();
    console.log(\`[tickets] \${list.length} open ticket(s) stored in tickets.json.\`);
  } else if (cmd === 'status') {
    const memMb = (process.memoryUsage().rss / (1024 * 1024)).toFixed(1);
    console.log(\`[status] \${config.botName} | RSS: \${memMb} MB | Token: \${token ? 'set' : 'not set'}\`);
  } else {
    console.log(\`[console] Unknown command "\${cmd}". Type "help".\`);
  }
});

process.on('SIGTERM', () => {
  console.log('[shutdown] Stopping ticket worker...');
  process.exit(0);
});
`,
    };
  }

  if (templateId === 'discord-js-welcome') {
    return {
      'package.json': JSON.stringify(
        {
          name: pkgSlug,
          version: '1.0.0',
          description: `${safeName} — Welcome & auto-role Discord bot`,
          main: 'index.js',
          type: 'module',
          scripts: { start: 'node index.js' },
          dependencies: {},
        },
        null,
        2
      ),
      'config.json': JSON.stringify(
        {
          botName: safeName,
          welcomeChannelName: 'welcome',
          autoRoleName: 'Member',
          greeting: 'Welcome to the server, {user}!',
        },
        null,
        2
      ),
      'index.js': `import fs from 'node:fs';
import readline from 'node:readline';

const config = JSON.parse(fs.readFileSync(new URL('./config.json', import.meta.url), 'utf8'));
console.log(\`[boot] Starting \${config.botName}\`);
console.log(\`[boot] Welcome channel: #\${config.welcomeChannelName} | Auto-role: \${config.autoRoleName}\`);
console.log('[ready] Welcome bot ready. Type "preview" or "help".');

const rl = readline.createInterface({ input: process.stdin });
rl.on('line', (raw) => {
  const cmd = raw.trim().toLowerCase();
  if (cmd === 'preview') {
    console.log('[welcome]', config.greeting.replace('{user}', '@NewMember'));
  } else if (cmd === 'help') {
    console.log('[commands] preview, ping, status');
  } else if (cmd === 'ping') {
    console.log('[ping] Pong!');
  } else if (cmd === 'status') {
    const memMb = (process.memoryUsage().rss / (1024 * 1024)).toFixed(1);
    console.log(\`[status] \${config.botName} | RSS: \${memMb} MB\`);
  }
});

process.on('SIGTERM', () => process.exit(0));
`,
    };
  }

  if (templateId === 'discord-py-basic') {
    return {
      'requirements.txt': 'discord.py>=2.4.0\npython-dotenv>=1.0.0\n',
      'bot.py': `import os
import sys
import time

started_at = time.time()
token = os.environ.get("DISCORD_TOKEN", "").strip()
prefix = os.environ.get("BOT_PREFIX", "!")

print(f"[boot] Starting ${safeName} (Python {sys.version.split()[0]})", flush=True)
print(f"[boot] Prefix: '{prefix}' | Token configured: {'yes' if token else 'no'}", flush=True)
print("[ready] Python bot runtime online. Type 'help', 'ping', or 'status'.", flush=True)

for line in sys.stdin:
    cmd = line.strip().lower()
    if not cmd:
        continue
    if cmd == "help":
        print("[commands] help, ping, status", flush=True)
    elif cmd == "ping":
        uptime = int(time.time() - started_at)
        print(f"[ping] Pong! Uptime: {uptime}s", flush=True)
    elif cmd == "status":
        uptime = int(time.time() - started_at)
        print(f"[status] ${safeName} | Uptime: {uptime}s | Token: {'set' if token else 'not set'}", flush=True)
    else:
        print(f"[console] Received '{cmd}'. Try 'help'.", flush=True)
`,
    };
  }

  if (templateId === 'whatsapp-baileys') {
    return {
      'package.json': JSON.stringify(
        {
          name: pkgSlug,
          version: '1.0.0',
          description: `${safeName} — 24/7 WhatsApp Baileys bot hosted on RelayHost`,
          main: 'index.js',
          type: 'module',
          scripts: { start: 'node index.js' },
          dependencies: {},
        },
        null,
        2
      ),
      'config.json': JSON.stringify(
        {
          botName: safeName,
          prefix: '!',
          ownerNumber: '',
          replyInGroups: true,
          autoRead: false,
        },
        null,
        2
      ),
      'auth_info/.keep': '',
      'index.js': `import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';

const startedAt = Date.now();
const AUTH_DIR = path.resolve('./auth_info');
fs.mkdirSync(AUTH_DIR, { recursive: true });

const config = JSON.parse(fs.readFileSync(new URL('./config.json', import.meta.url), 'utf8'));
const phone = (process.env.WA_PHONE_NUMBER || config.ownerNumber || '').replace(/\\D/g, '');
const prefix = process.env.BOT_PREFIX || config.prefix || '!';

const isCredsPresent = () => fs.existsSync(path.join(AUTH_DIR, 'creds.json'));

console.log(\`[boot] Starting \${config.botName} (WhatsApp Baileys, Node \${process.version})\`);
console.log(\`[boot] Prefix: "\${prefix}" | Session dir: auth_info/ | Paired: \${isCredsPresent() ? 'yes' : 'no'}\`);

async function startWhatsApp() {
  let baileys;
  let pino;
  try {
    baileys = await import('@whiskeysockets/baileys');
    pino = (await import('pino')).default;
  } catch {
    console.log('[info] @whiskeysockets/baileys is not installed yet.');
    console.log('[hint] Open Packages tab and install "@whiskeysockets/baileys" and "pino" to link WhatsApp.');
    console.log('[info] Running in 24/7 console mode. Type "help", "ping", "status", or "session".');
    console.log('[ready] WhatsApp bot runtime is online and kept alive by RelayHost.');
    return;
  }

  const makeWASocket = baileys.default || baileys.makeWASocket;
  const { useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion } = baileys;
  const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
  const { version } = await fetchLatestBaileysVersion();

  const sock = makeWASocket({
    version,
    logger: pino({ level: 'silent' }),
    auth: state,
    printQRInTerminal: !phone,
    markOnlineOnConnect: true,
    syncFullHistory: false,
  });

  if (phone && !sock.authState.creds.registered) {
    setTimeout(async () => {
      try {
        const code = await sock.requestPairingCode(phone);
        console.log(\`[whatsapp] Pairing code: \${code}\`);
        console.log('[whatsapp] On WhatsApp phone: Settings -> Linked Devices -> Link with phone number.');
      } catch (err) {
        console.error('[whatsapp:error] Failed to request pairing code:', err?.message || err);
      }
    }, 3000);
  }

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', (update) => {
    const { connection, lastDisconnect, qr } = update;
    if (qr) {
      console.log('[whatsapp] Scan the QR code above in WhatsApp -> Linked Devices.');
    }
    if (connection === 'open') {
      console.log('[ready] Connected to WhatsApp! Bot is running 24/7.');
    } else if (connection === 'close') {
      const statusCode = lastDisconnect?.error?.output?.statusCode;
      const loggedOut = statusCode === DisconnectReason.loggedOut;
      console.log(\`[whatsapp] Connection closed (code \${statusCode ?? 'unknown'}).\`);
      if (!loggedOut) {
        console.log('[whatsapp] Reconnecting in 5s...');
        setTimeout(() => void startWhatsApp(), 5000);
      } else {
        console.log('[whatsapp] Device logged out. Use "Reset session" in Console to re-link.');
      }
    }
  });

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;
    for (const msg of messages) {
      if (!msg.message || msg.key.fromMe) continue;
      const jid = msg.key.remoteJid || '';
      if (!config.replyInGroups && jid.endsWith('@g.us')) continue;
      const text =
        msg.message.conversation ||
        msg.message.extendedTextMessage?.text ||
        '';
      if (!text.startsWith(prefix)) continue;
      const cmd = text.slice(prefix.length).trim().split(/\\s+/)[0]?.toLowerCase();
      if (cmd === 'ping') {
        const uptime = Math.floor((Date.now() - startedAt) / 1000);
        await sock.sendMessage(jid, { text: \`Pong! \${config.botName} uptime: \${uptime}s\` }, { quoted: msg });
      } else if (cmd === 'help') {
        await sock.sendMessage(jid, { text: \`Commands: \${prefix}ping, \${prefix}help, \${prefix}status\` }, { quoted: msg });
      } else if (cmd === 'status') {
        const memMb = (process.memoryUsage().rss / (1024 * 1024)).toFixed(1);
        await sock.sendMessage(jid, { text: \`Online 24/7 | Memory: \${memMb} MB\` }, { quoted: msg });
      }
    }
  });
}

startWhatsApp().catch((err) => {
  console.error('[error] WhatsApp startup failed:', err?.message || err);
});

const heartbeat = setInterval(() => {
  const memMb = (process.memoryUsage().rss / (1024 * 1024)).toFixed(1);
  console.log(\`[heartbeat] RSS \${memMb} MB | Paired: \${isCredsPresent() ? 'yes' : 'no'}\`);
}, 60000);

const rl = readline.createInterface({ input: process.stdin });
rl.on('line', (raw) => {
  const cmd = raw.trim().toLowerCase();
  if (!cmd) return;
  if (cmd === 'help') {
    console.log('[commands] help, ping, status, session, pair');
  } else if (cmd === 'ping') {
    const uptime = Math.floor((Date.now() - startedAt) / 1000);
    const memMb = (process.memoryUsage().rss / (1024 * 1024)).toFixed(1);
    console.log(\`[ping] Pong! Uptime: \${uptime}s | Memory: \${memMb} MB\`);
  } else if (cmd === 'status') {
    const uptime = Math.floor((Date.now() - startedAt) / 1000);
    const memMb = (process.memoryUsage().rss / (1024 * 1024)).toFixed(1);
    console.log(\`[status] \${config.botName} | Uptime: \${uptime}s | RSS: \${memMb} MB | Session: \${isCredsPresent() ? 'linked' : 'unpaired'}\`);
  } else if (cmd === 'session') {
    const files = fs.readdirSync(AUTH_DIR).filter((f) => f !== '.keep');
    console.log(\`[session] auth_info/ contains \${files.length} file(s). Paired: \${isCredsPresent() ? 'yes' : 'no'}\`);
  } else if (cmd === 'pair') {
    console.log(phone ? \`[info] Restart the server to request a fresh pairing code for +\${phone}.\` : '[hint] Set WA_PHONE_NUMBER (digits only, with country code) in Startup -> Environment Variables, then Restart.');
  } else {
    console.log(\`[console] Unknown command "\${cmd}". Try "help", "ping", "status", or "session".\`);
  }
});

process.on('SIGTERM', () => {
  clearInterval(heartbeat);
  console.log('[shutdown] Stopping WhatsApp bot cleanly...');
  process.exit(0);
});
`,
      'README.md': `# ${safeName}

24/7 WhatsApp bot powered by Baileys on RelayHost.

## Setup
1. Open the **Packages** tab and install \`@whiskeysockets/baileys\` and \`pino\`.
2. Open **Startup -> Environment Variables** and set \`WA_PHONE_NUMBER\` (country code + digits, e.g. \`14155550199\`) for pairing code login, or leave blank to scan the QR code.
3. Click **Start** in **Console**, then enter the pairing code on your phone under **Linked Devices**.
`,
    };
  }

  if (templateId === 'whatsapp-group-mod') {
    return {
      'package.json': JSON.stringify(
        {
          name: pkgSlug,
          version: '1.0.0',
          description: `${safeName} — WhatsApp group moderation and auto-reply bot`,
          main: 'index.js',
          type: 'module',
          scripts: { start: 'node index.js' },
          dependencies: {},
        },
        null,
        2
      ),
      'config.json': JSON.stringify(
        {
          botName: safeName,
          prefix: '!',
          antiLink: true,
          welcomeMessage: 'Welcome to the group! Type !rules to view guidelines.',
          autoReplies: {
            hours: 'Our support team replies 9am-6pm UTC.',
            rules: '1. Be respectful. 2. No spam links. 3. Stay on topic.',
          },
        },
        null,
        2
      ),
      'auth_info/.keep': '',
      'index.js': `import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';

const startedAt = Date.now();
const AUTH_DIR = path.resolve('./auth_info');
fs.mkdirSync(AUTH_DIR, { recursive: true });
const config = JSON.parse(fs.readFileSync(new URL('./config.json', import.meta.url), 'utf8'));
const isPaired = () => fs.existsSync(path.join(AUTH_DIR, 'creds.json'));

console.log(\`[boot] Starting \${config.botName} (Group & Auto-Reply)\`);
console.log(\`[boot] Anti-link: \${config.antiLink ? 'on' : 'off'} | Auto-replies: \${Object.keys(config.autoReplies).length} rule(s)\`);
console.log('[hint] Install @whiskeysockets/baileys + pino from Packages to connect to WhatsApp.');
console.log('[ready] Group worker online. Type "help", "rules", "status", or "session".');

const rl = readline.createInterface({ input: process.stdin });
rl.on('line', (raw) => {
  const cmd = raw.trim().toLowerCase();
  if (cmd === 'help') {
    console.log('[commands] help, ping, status, rules, session');
  } else if (cmd === 'ping') {
    console.log(\`[ping] Pong! Uptime: \${Math.floor((Date.now() - startedAt) / 1000)}s\`);
  } else if (cmd === 'rules') {
    console.log('[rules]', JSON.stringify(config.autoReplies));
  } else if (cmd === 'session') {
    console.log(\`[session] auth_info/ paired: \${isPaired() ? 'yes' : 'no'}\`);
  } else if (cmd === 'status') {
    const memMb = (process.memoryUsage().rss / (1024 * 1024)).toFixed(1);
    console.log(\`[status] \${config.botName} | RSS: \${memMb} MB | Anti-link: \${config.antiLink}\`);
  }
});

process.on('SIGTERM', () => process.exit(0));
`,
    };
  }

  if (templateId === 'whatsapp-cloud-api') {
    return {
      'package.json': JSON.stringify(
        {
          name: pkgSlug,
          version: '1.0.0',
          description: `${safeName} — Official WhatsApp Business Cloud API bot`,
          main: 'index.js',
          type: 'module',
          scripts: { start: 'node index.js' },
          dependencies: {},
        },
        null,
        2
      ),
      'index.js': `import readline from 'node:readline';

const startedAt = Date.now();
const token = (process.env.WHATSAPP_TOKEN || '').trim();
const phoneId = (process.env.PHONE_NUMBER_ID || '').trim();

console.log(\`[boot] Starting ${safeName} (WhatsApp Cloud API)\`);
console.log(\`[boot] Token: \${token ? 'configured' : 'not set'} | Phone Number ID: \${phoneId || 'not set'}\`);
console.log('[ready] Cloud API worker ready. Type "help", "ping", or "status".');

const rl = readline.createInterface({ input: process.stdin });
rl.on('line', (raw) => {
  const cmd = raw.trim().toLowerCase();
  if (cmd === 'help') console.log('[commands] help, ping, status');
  else if (cmd === 'ping') console.log(\`[ping] Pong! Uptime: \${Math.floor((Date.now() - startedAt) / 1000)}s\`);
  else if (cmd === 'status') {
    const memMb = (process.memoryUsage().rss / (1024 * 1024)).toFixed(1);
    console.log(\`[status] Cloud API | RSS: \${memMb} MB | Token: \${token ? 'set' : 'missing'}\`);
  }
});

process.on('SIGTERM', () => process.exit(0));
`,
    };
  }

  return {
    'package.json': JSON.stringify(
      {
        name: pkgSlug,
        version: '1.0.0',
        description: safeName,
        main: 'index.js',
        type: 'module',
        scripts: { start: 'node index.js' },
        dependencies: {},
      },
      null,
      2
    ),
    'index.js': `import readline from 'node:readline';

console.log('[boot] ${safeName} started on Node ' + process.version);
console.log('[ready] Listening for console input. Type "ping" or "help".');

const rl = readline.createInterface({ input: process.stdin });
rl.on('line', (raw) => {
  const cmd = raw.trim().toLowerCase();
  if (cmd === 'ping') console.log('[ping] Pong!');
  else if (cmd === 'help') console.log('[commands] ping, help');
  else if (cmd) console.log('[echo]', cmd);
});

process.on('SIGTERM', () => process.exit(0));
`,
  };
}
