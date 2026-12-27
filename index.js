const http = require('http');
const { MongoClient } = require('mongodb');
const {
  Client, GatewayIntentBits, PermissionFlagsBits: P, EmbedBuilder,
  StringSelectMenuBuilder, ActionRowBuilder, MessageFlags,
} = require('discord.js');

const PREFIX = '-';
const OK = '<:ok:1552499203811450891>';     // use <a:...> if animated
const DOT = '<:dot:1555866911378776144>';
const LUCK = '<:luck:1555867064516874341>';

// Keeps Render's web service port open
http.createServer((_, res) => res.end('Bot is running')).listen(process.env.PORT || 3000);

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent],
  allowedMentions: { parse: ['users'], repliedUser: false },
  presence: { status: 'dnd' },
});

let warns, tempbans;
const afk = new Map();

// ---------- helpers ----------
const UNITS = { s: 1e3, m: 6e4, h: 36e5, d: 864e5, w: 6048e5 };
const parseTime = (t = '') => {
  const m = t.match(/^([1-9]\d*)([smhdw])$/i);
  return m ? m[1] * UNITS[m[2].toLowerCase()] : null;
};
const getId = (t = '') => t.match(/^(?:<@!?)?(\d{17,20})>?$/)?.[1];

const PUNISH = {
  3: { timeout: 10 * UNITS.m, label: '10 min timeout' },
  5: { timeout: 30 * UNITS.m, label: '30 min timeout' },
  8: { timeout: 24 * UNITS.m, label: '24 min timeout' },
  12: { ban: UNITS.w, label: '1 week ban' },
  14: { ban: 3 * UNITS.w, label: '3 week ban' },
  16: { ban: 0, label: 'permanent ban' },
};

const NEEDS = {
  warn: P.ModerateMembers, warns: P.ModerateMembers, clearwarns: P.Administrator,
  timeout: P.ModerateMembers, untimeout: P.ModerateMembers,
  kick: P.KickMembers, ban: P.BanMembers, unban: P.BanMembers,
  purge: P.ManageMessages, lock: P.ManageChannels, unlock: P.ManageChannels,
  slowmode: P.ManageChannels,
};

// ---------- help menu ----------
const line = (usage, text) => `${DOT} \`${PREFIX}${usage}\` : ${text}`;
const PAGES = {
  staff: { emoji: '👑', title: 'Staff Hierarchy', text: [
    '`Head` > `Senior Admin` > `Junior Admin` > `Senior Moderator` > `Moderator` > `Junior Moderator` > `Staff`',
  ] },
  warns: { emoji: '🚨', title: 'Warnings', text: [
    line('warn @user [reason]', 'Warn a member'),
    line('warns @user', 'Check warnings'),
    line('clearwarns @user', 'Reset warnings'),
    '', '**Warn Punishments**',
    ...Object.entries(PUNISH).map(([n, p]) => `\`${n}\` : ${p.label}`),
  ] },
  punish: { emoji: '⚔️', title: 'Punishments', text: [
    line('timeout @user 10m [reason]', 'Timeout'),
    line('untimeout @user', 'Remove timeout'),
    line('kick @user [reason]', 'Kick'),
    line('ban @user [1d] [reason]', 'Ban (time optional)'),
    line('unban <user_id>', 'Unban'),
    line('purge <1-100>', 'Delete messages'),
    line('lock', 'Lock channel'),
    line('unlock', 'Unlock channel'),
    line('slowmode <seconds>', 'Set slowmode'),
  ] },
  general: { emoji: '🌸', title: 'General Commands', text: [
    line('afk [reason]', 'Set AFK'),
    line('av [@user]', 'View avatar'),
    line('coinflip', 'Heads or tails'),
    line('help', 'Show this menu'),
  ] },
};

const embed = (title, text) => new EmbedBuilder().setColor(0x5865f2)
  .setTitle(title).setDescription(text)
  .setFooter({ text: 'goodluck moderators' }).setTimestamp();

// ---------- commands ----------
client.on('messageCreate', async (msg) => {
  if (msg.author.bot || !msg.guild) return;
  const say = (content) => msg.channel.send(content);

  try {
    // AFK: clear on return, notify on mention
    const key = (id) => `${msg.guild.id}:${id}`;
    if (afk.delete(key(msg.author.id))) await say(`Welcome back ${msg.author}, AFK removed.`);
    for (const u of msg.mentions.users.values()) {
      if (afk.has(key(u.id))) await say(`**${u.username}** is AFK: ${afk.get(key(u.id))}`);
    }

    const mention = msg.content.match(new RegExp(`^<@!?${client.user.id}>\\s*`));
    const used = mention?.[0] ?? (msg.content.startsWith(PREFIX) ? PREFIX : null);
    if (!used) return;
    const args = msg.content.slice(used.length).trim().split(/\s+/);
    const cmd = args.shift().toLowerCase();

    if (Object.hasOwn(NEEDS, cmd) && !msg.member.permissions.has(NEEDS[cmd])) {
      return await say("You don't have permission to use this.");
    }

    // General
    if (cmd === 'help') {
      const menu = new StringSelectMenuBuilder().setCustomId('help_menu')
        .setPlaceholder('✨ Pick a category...')
        .addOptions(Object.entries(PAGES).map(([value, p]) => ({ value, label: p.title, emoji: p.emoji })));
      const list = Object.values(PAGES).map((p) => `${p.emoji} **${p.title}**`).join('\n\n');
      return await msg.reply({
        embeds: [embed('📖 Command Guide', `Choose a category below.\n\n${list}\n\n${LUCK}`)],
        components: [new ActionRowBuilder().addComponents(menu)],
      });
    }
    if (cmd === 'afk') {
      const reason = args.join(' ') || 'AFK';
      afk.set(key(msg.author.id), reason);
      return await say(`${msg.author} is now AFK: ${reason}`);
    }
    if (cmd === 'av') {
      const user = getId(args[0]) ? await client.users.fetch(getId(args[0])) : msg.author;
      return await say({ embeds: [new EmbedBuilder().setTitle(`${user.username}'s avatar`)
        .setImage(user.displayAvatarURL({ size: 1024 }))] });
    }
    if (cmd === 'coinflip') return await say(Math.random() < 0.5 ? '🪙 Heads' : '🪙 Tails');

    // Channel tools
    if (cmd === 'purge') {
      const n = Number(args[0]);
      if (!Number.isInteger(n) || n < 1 || n > 100) return await say('Use a number from 1 to 100.');
      await msg.delete();
      const gone = await msg.channel.bulkDelete(n, true);
      return await say(`${gone.size} messages purged by ${msg.author} ${OK}`);
    }
    if (cmd === 'lock' || cmd === 'unlock') {
      await msg.channel.permissionOverwrites.edit(msg.guild.roles.everyone,
        { SendMessages: cmd === 'lock' ? false : null });
      return await say(`Channel is ${cmd}ed by ${msg.author} ${OK}`);
    }
    if (cmd === 'slowmode') {
      const s = Number(args[0]);
      if (!Number.isInteger(s) || s < 0 || s > 21600) return await say('Use 0 to 21600 seconds.');
      await msg.channel.setRateLimitPerUser(s);
      return await say(`Slowmode set to ${s}s by ${msg.author} ${OK}`);
    }

    if (!Object.hasOwn(NEEDS, cmd)) return;

    // Member moderation
    const id = getId(args.shift());
    if (!id) return await say('Mention a user or give their ID.');
    const filter = { guild: msg.guild.id, user: id };
    const who = `<@${id}>`;

    if (cmd === 'warns') {
      const doc = await warns.findOne(filter);
      const list = doc?.reasons.slice(-10).map((r) => `• ${r}`).join('\n') || '';
      return await say(`${who} has ${doc?.count ?? 0} warns\n${list}`.slice(0, 2000));
    }
    if (cmd === 'clearwarns') {
      await warns.deleteOne(filter);
      return await say(`${who} warns are cleared by ${msg.author} ${OK}`);
    }
    if (cmd === 'unban') {
      await msg.guild.members.unban(id);
      await tempbans.deleteOne(filter);
      return await say(`${who} is unbanned by ${msg.author} ${OK}`);
    }

    const target = await msg.guild.members.fetch(id).catch(() => null);
    if (!target && cmd !== 'ban') return await say('That user is not in the server.');
    if (id === msg.author.id || id === client.user.id) return await say("You can't use that on this user.");
    if (target && msg.author.id !== msg.guild.ownerId &&
        msg.member.roles.highest.comparePositionTo(target.roles.highest) <= 0) {
      return await say('Their role is equal to or higher than yours.');
    }

    let duration = parseTime(args[0]);
    if (duration !== null && (cmd === 'timeout' || cmd === 'ban')) args.shift();
    const reason = args.join(' ').slice(0, 400) || 'No reason';

    const ban = async (ms) => {
      await msg.guild.members.ban(id, { reason });
      if (ms) await tempbans.updateOne(filter, { $set: { until: Date.now() + ms } }, { upsert: true });
      else await tempbans.deleteOne(filter);
    };
    const done = (action) => say(`${who} is ${action} by ${msg.author} ${reason} ${OK}`);

    if (cmd === 'ban') { await ban(duration); return await done('banned'); }
    if (cmd === 'kick') { await target.kick(reason); return await done('kicked'); }
    if (cmd === 'timeout') {
      if (!duration || duration > 28 * UNITS.d) return await say('Give a time like 10m, 2h or 1d (max 28d).');
      await target.timeout(duration, reason);
      return await done('timed out');
    }
    if (cmd === 'untimeout') { await target.timeout(null); return await done('untimed out'); }
    if (cmd === 'warn') {
      const doc = await warns.findOneAndUpdate(filter,
        { $inc: { count: 1 }, $push: { reasons: reason } },
        { upsert: true, returnDocument: 'after' });
      await say(`${who} is warned by ${msg.author} ${reason} #${doc.count} ${OK}`);
      const p = PUNISH[doc.count] ?? (doc.count > 16 ? PUNISH[16] : null);
      if (!p) return;
      if (p.timeout) await target.timeout(p.timeout, `${doc.count} warns`);
      else await ban(p.ban);
      return await say(`${who} got a ${p.label} for ${doc.count} warns ${OK}`);
    }
  } catch (err) {
    console.error(err);
    await say("Couldn't do that. Check my permissions and role position.").catch(() => {});
  }
});

client.on('interactionCreate', async (i) => {
  if (!i.isStringSelectMenu() || i.customId !== 'help_menu') return;
  const p = PAGES[i.values[0]];
  if (!p) return;
  await i.reply({ embeds: [embed(`${p.emoji} ${p.title}`, p.text.join('\n'))],
    flags: MessageFlags.Ephemeral }).catch(console.error);
});

// Lift expired temp bans every minute
async function liftBans() {
  for (const b of await tempbans.find({ until: { $lte: Date.now() } }).toArray()) {
    const guild = client.guilds.cache.get(b.guild);
    if (!guild) continue;
    try {
      await guild.members.unban(b.user, 'Temp ban ended');
    } catch (err) {
      if (err.code !== 10026) { console.error(err); continue; } // 10026 = not banned
    }
    await tempbans.deleteOne({ _id: b._id });
  }
}

(async () => {
  const mongo = await new MongoClient(process.env.MONGODB_URI).connect();
  warns = mongo.db('bot').collection('warns');
  tempbans = mongo.db('bot').collection('tempbans');
  client.once('clientReady', () => {
    console.log(`Logged in as ${client.user.tag}`);
    setInterval(() => liftBans().catch(console.error), 60000);
  });
  await client.login(process.env.TOKEN);
})().catch((err) => { console.error(err); process.exit(1); });
