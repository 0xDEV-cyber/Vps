import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {
  sanitizeRelativePath,
  resolveConfinedPath,
  validateEntryFile,
  validatePackageName,
  validateEnvKey,
  isLikelySecretKey,
  maskSecretValue,
  redactTokensFromText,
  buildBotEnvironment,
  formatBytes,
  formatUptime,
  formatIntervalLabel,
  buildDiscordInviteUrl,
  sanitizeWhatsAppPhone,
  buildWhatsAppChatUrl,
  extractPairingCodeFromLine,
  computeRestartBackoffMs,
  formatStartupCommand,
  slugifyBotId,
} from './panel-logic';

test('sanitizeRelativePath allows clean nested paths and rejects traversal', () => {
  assert.equal(sanitizeRelativePath(''), '');
  assert.equal(sanitizeRelativePath('/commands/ping.js'), 'commands/ping.js');
  assert.equal(sanitizeRelativePath('src\\events\\ready.js'), 'src/events/ready.js');
  assert.throws(() => sanitizeRelativePath('../secret.txt'));
  assert.throws(() => sanitizeRelativePath('commands/../../etc/passwd'));
  assert.throws(() => sanitizeRelativePath('file\0.js'));
});

test('resolveConfinedPath confines target strictly inside base directory', () => {
  const base = path.resolve('/tmp/relayhost-test/bot-1');
  assert.equal(resolveConfinedPath(base, ''), base);
  assert.equal(
    resolveConfinedPath(base, 'commands/help.js'),
    path.join(base, 'commands', 'help.js')
  );
  assert.throws(() => resolveConfinedPath(base, '../bot-2/index.js'));
});

test('validateEntryFile blocks flags, traversal, and shell syntax', () => {
  assert.equal(validateEntryFile('index.js'), true);
  assert.equal(validateEntryFile('src/bot.py'), true);
  assert.equal(validateEntryFile('../index.js'), false);
  assert.equal(validateEntryFile('-e'), false);
  assert.equal(validateEntryFile('index.js; rm -rf /'), false);
  assert.equal(validateEntryFile('/etc/passwd'), false);
});

test('validatePackageName accepts scoped and versioned packages only', () => {
  assert.equal(validatePackageName('discord.js'), true);
  assert.equal(validatePackageName('@discordjs/voice'), true);
  assert.equal(validatePackageName('axios@1.7.2'), true);
  assert.equal(validatePackageName('--prefix=/tmp'), false);
  assert.equal(validatePackageName('discord.js && whoami'), false);
  assert.equal(validatePackageName(''), false);
});

test('env validation and secret masking redact sensitive values', () => {
  assert.equal(validateEnvKey('DISCORD_TOKEN'), true);
  assert.equal(validateEnvKey('PREFIX'), true);
  assert.equal(validateEnvKey('lowercase_bad'), false);
  assert.equal(validateEnvKey('123BAD'), false);
  assert.equal(isLikelySecretKey('DISCORD_TOKEN'), true);
  assert.equal(isLikelySecretKey('BOT_PREFIX'), false);
  assert.equal(maskSecretValue('abcdef123456'), 'abc••••••••456');
  assert.equal(maskSecretValue('1234'), '••••••');

  const redacted = redactTokensFromText('Logging in with secret-token-999999999 failed', [
    { key: 'DISCORD_TOKEN', value: 'secret-token-999999999', isSecret: true },
  ]);
  assert.equal(redacted, 'Logging in with [REDACTED] failed');
});

test('buildBotEnvironment strips host secrets like GEMINI_API_KEY', () => {
  const env = buildBotEnvironment(
    {
      PATH: '/usr/bin',
      GEMINI_API_KEY: 'super-secret-host-key',
      AWS_SECRET_ACCESS_KEY: 'also-secret',
    },
    '/data/bots/test',
    [{ key: 'BOT_PREFIX', value: '!', isSecret: false }]
  );
  assert.equal(env.BOT_PREFIX, '!');
  assert.equal(env.HOME, '/data/bots/test');
  assert.equal(env.GEMINI_API_KEY, undefined);
  assert.equal(env.AWS_SECRET_ACCESS_KEY, undefined);
});

test('formatting and invite URL helpers behave deterministically', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(1536), '1.5 KB');
  assert.equal(formatBytes(1024 * 1024 * 24), '24 MB');
  assert.equal(formatUptime(45), '45s');
  assert.equal(formatUptime(125), '2m 5s');
  assert.equal(formatUptime(3661), '1h 1m 1s');
  assert.equal(formatIntervalLabel(30), 'Every 30m');
  assert.equal(formatIntervalLabel(60), 'Hourly');
  assert.equal(formatIntervalLabel(1440), 'Daily');
  assert.equal(formatStartupCommand('node', 'src/index.js'), 'node src/index.js');
  assert.equal(formatStartupCommand('python', 'bot.py'), 'python3 bot.py');
  assert.equal(
    buildDiscordInviteUrl('123456789012345678', '8'),
    'https://discord.com/oauth2/authorize?client_id=123456789012345678&permissions=8&scope=bot%20applications.commands'
  );
  assert.equal(buildDiscordInviteUrl('not-an-id'), null);
  assert.equal(slugifyBotId('Nova Moderation!', 'Ab12Cd'), 'nova-moderation-ab12cd');
});

test('WhatsApp phone sanitization, wa.me URL builder, and pairing code extraction', () => {
  assert.equal(sanitizeWhatsAppPhone('+1 (415) 555-0199'), '14155550199');
  assert.equal(sanitizeWhatsAppPhone('123'), null);
  assert.equal(buildWhatsAppChatUrl('+234 801 234 5678'), 'https://wa.me/2348012345678');
  assert.equal(
    buildWhatsAppChatUrl('+1-415-555-0199', '!help menu'),
    'https://wa.me/14155550199?text=!help%20menu'
  );
  assert.equal(buildWhatsAppChatUrl('invalid'), null);
  assert.equal(extractPairingCodeFromLine('[whatsapp] Pairing code: ab12cd34'), 'AB12-CD34');
  assert.equal(extractPairingCodeFromLine('[whatsapp] Your Pairing Code is W9X2-K4M8'), 'W9X2-K4M8');
  assert.equal(extractPairingCodeFromLine('[info] No pairing here'), null);
});

test('computeRestartBackoffMs scales exponentially and caps at maxMs', () => {
  assert.equal(computeRestartBackoffMs(0), 3000);
  assert.equal(computeRestartBackoffMs(1), 6000);
  assert.equal(computeRestartBackoffMs(2), 12000);
  assert.equal(computeRestartBackoffMs(3), 24000);
  assert.equal(computeRestartBackoffMs(4), 48000);
  assert.equal(computeRestartBackoffMs(5), 60000);
  assert.equal(computeRestartBackoffMs(20), 60000);
});

test('zip extraction helpers skip junk, unwrap single top-level folder, and detect entry file', async () => {
  const logic = await import('./panel-logic');
  assert.equal(logic.shouldSkipZipEntry('__MACOSX/._index.js'), true);
  assert.equal(logic.shouldSkipZipEntry('my-bot/node_modules/ws/index.js'), true);
  assert.equal(logic.shouldSkipZipEntry('my-bot/.git/config'), true);
  assert.equal(logic.shouldSkipZipEntry('my-bot/src/'), true);
  assert.equal(logic.shouldSkipZipEntry('my-bot/index.js'), false);

  assert.equal(
    logic.computeCommonZipPrefix(['my-bot/index.js', 'my-bot/package.json', 'my-bot/src/cmd.js']),
    'my-bot/'
  );
  assert.equal(logic.computeCommonZipPrefix(['index.js', 'my-bot/package.json']), '');

  assert.equal(logic.detectBotEntryFile(['bot.js', 'package.json'], './src/start.js'), 'bot.js');
  assert.equal(logic.detectBotEntryFile(['src/start.js', 'package.json'], './src/start.js'), 'src/start.js');
  assert.equal(logic.detectBotEntryFile(['README.md', 'main.py']), 'main.py');
  assert.equal(logic.detectBotEntryFile(['README.md', 'config.json']), null);
});
