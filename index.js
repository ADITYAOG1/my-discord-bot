const http = require('http');
const { MongoClient } = require('mongodb');
const {
  Client, GatewayIntentBits, PermissionFlagsBits: P, EmbedBuilder,
  StringSelectMenuBuilder, ActionRowBuilder, MessageFlags, ActivityType, ButtonBuilder, ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle, UserSelectMenuBuilder, OverwriteType, ChannelType, Partials, AuditLogEvent,
} = require('discord.js');

const PREFIX = 'c!'; // C! works too
let OK = '<:ok:1552499203811450891>';     // use <a:...> if animated
let DOT = '<:dot:1555866911378776144>';
let LUCK = '<:luck:1555867064516874341>';

// Keeps Render's web service port open
http.createServer((_, res) => res.end('Bot is running')).listen(process.env.PORT || 3000);

const client = new Client({
  partials: [Partials.GuildMember], // so leaves are seen for members not in the cache
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers, GatewayIntentBits.GuildInvites, GatewayIntentBits.GuildVoiceStates, GatewayIntentBits.GuildModeration,
    GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent],
  allowedMentions: { parse: ['users'], repliedUser: false },
  presence: { status: 'dnd', activities: [{ name: 'over the server 👀', type: ActivityType.Watching }] },
});

let warns, tempbans, flags, joins, vcs;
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
  slowmode: P.ManageChannels, promote: P.ManageRoles, addsticker: P.ManageGuildExpressions,
};

// ---------- help menu ----------
const line = (usage, text) => `${DOT} \`${PREFIX}${usage}\` : ${text}`;
const PAGES = {
  staff: { color: 0xf1c40f, emoji: '👑', title: 'Staff Hierarchy', about: 'Who is in charge', text: [
    '👑 **Head**', '┗ 💎 **Senior Admin**', '　┗ 🔷 **Junior Admin**', '　　┗ 🛡️ **Senior Moderator**',
    '　　　┗ ⚔️ **Moderator**', '　　　　┗ 🌱 **Junior Moderator**', '　　　　　┗ 🤝 **Staff**',
  ] },
  warns: { color: 0xe74c3c, emoji: '🚨', title: 'Warnings', about: 'Warn, check and reset', text: [
    line('warn @user [reason]', 'Warn a member'),
    line('warns @user', 'Warn record'),
    line('clearwarns @user', 'Reset warnings'),
    '', '**⚖️ Punishment Ladder**',
    ...Object.entries(PUNISH).map(([n, p]) => `> \`${n.padStart(2)}\` ➜ ${p.label}`),
  ] },
  punish: { color: 0x9b59b6, emoji: '⚔️', title: 'Punishments', about: 'Timeout, kick and ban', text: [
    line('timeout @user 10m [reason]', 'Timeout'),
    line('untimeout @user', 'Remove timeout'),
    line('kick @user [reason]', 'Kick'),
    line('ban @user [1d] [reason]', 'Ban'),
    line('unban <user_id>', 'Unban'),
  ] },
  tools: { color: 0x3498db, emoji: '🛠️', title: 'Server Tools', about: 'Channels and promotions', text: [
    line('purge <1-100>', 'Delete messages'),
    line('lock', 'Lock channel'),
    line('unlock', 'Unlock channel'),
    line('slowmode <seconds>', 'Set slowmode'),
    line('promote @member @role', 'Promote a member'),
    line('addsticker [names]', 'Attach images to add stickers'),
  ] },
  general: { color: 0xff79c6, emoji: '🌸', title: 'General', about: 'For everyone', text: [
    line('afk [reason]', 'Set AFK'),
    line('av [@user]', 'View avatar'),
    line('invites [@user]', 'Invite count'),
    line('inviteboard', 'Top inviters'),
    line('help', 'This menu'),
  ] },
};

const embed = (title, text, color = 0x5865f2) => new EmbedBuilder().setColor(color)
  .setTitle(title).setDescription(text)
  .setThumbnail(client.user.displayAvatarURL())
  .setFooter({ text: 'goodluck moderators' }).setTimestamp();

const bar = (value, max) => {
  const n = Math.round(Math.min(value / max, 1) * 10);
  return '🟥'.repeat(n) + '⬛'.repeat(10 - n);
};
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const card = (title, text, color) => ({ embeds: [embed(title, text, color)] });

// ---------- welcome (Cubic Nation) ----------
const HOME = '1475748787279495242';
const WELCOME_CHANNEL = '1475748787384483867';
const sendWelcome = async (member) => {
  const channel = await member.guild.channels.fetch(WELCOME_CHANNEL);
  const card = new EmbedBuilder().setColor(0xff8fc7)
    .setDescription([
      '> 🎀 **Pick your roles in** <#1475748787820695623> 💮',
      '',
      '> 🏮 **All the news drops in** <#1475748787820695625> 💮',
      '',
      '> 📜 **Peek at the rules in** <#1475791324136603780> 💮',
      '',
      '> 🫧 Enjoy `Chatting` in <#1475748787984142395>',
      '```HAVE A GREAT TIME. 🌸```',
    ].join('\n'))
    .setImage('attachment://banner.gif')
    .setFooter({ text: `🪷 Total Members ${member.guild.memberCount}` });
  await channel.send({
    content: `${member} 🌸 Welcome To **Cubic Nation**!\n__**We're So Happy You're Here**__ 🦋✨`,
    embeds: [card], files: [`${__dirname}/banner.gif`],
  });
};
client.on('guildMemberAdd', (member) => {
  if (member.guild.id === HOME && !member.user.bot) sendWelcome(member).catch(console.error);
});

// ---------- mod logs ----------
let creating;
const logChannel = async (guild) => {
  const found = guild.channels.cache.find((ch) => ch.isTextBased() && ch.name.normalize('NFKC').toLowerCase().includes('mod-logs'));
  if (found) return found;
  const staff = guild.roles.cache.filter((r) => !r.managed && r.id !== guild.id && r.permissions.has(P.ModerateMembers));
  creating ??= guild.channels.create({
    name: 'mod-logs', type: ChannelType.GuildText,
    permissionOverwrites: [
      { id: guild.id, deny: [P.ViewChannel] },
      { id: client.user.id, allow: [P.ViewChannel, P.SendMessages, P.EmbedLinks] },
      ...staff.map((r) => ({ id: r.id, allow: [P.ViewChannel] })),
    ],
  }).finally(() => { creating = null; });
  return creating;
};
const modLog = async (guild, text, avatar = null) => {
  if (guild.id !== HOME) return;
  try {
    const channel = await logChannel(guild);
    await channel.send({ embeds: [new EmbedBuilder().setColor(0xe67e22).setDescription(text.slice(0, 4000)).setThumbnail(avatar).setTimestamp()] });
  } catch (err) {
    console.error('Mod log failed:', err.message);
  }
};

// ---------- invite tracker ----------
const inviteCache = new Map();
const remember = (i) => inviteCache.set(i.code, { uses: i.uses ?? 0, max: i.maxUses, by: i.inviterId });
client.on('inviteCreate', (i) => { if (i.guild?.id === HOME) remember(i); });

async function findInviter(guild) {
  const now = await guild.invites.fetch();
  let by = now.find((i) => inviteCache.has(i.code) && i.uses > inviteCache.get(i.code).uses)?.inviterId;
  if (!by) {
    // a limited invite disappears once its last use is taken
    const gone = [...inviteCache].filter(([code, i]) => !now.has(code) && i.max && i.uses === i.max - 1);
    if (gone.length === 1) by = gone[0][1].by;
  }
  inviteCache.clear();
  now.forEach(remember);
  return by;
}
client.on('guildMemberAdd', async (member) => {
  if (member.guild.id !== HOME || member.user.bot) return;
  try {
    const by = await findInviter(member.guild);
    const filter = { guild: HOME, user: member.id };
    if (by) await joins.updateOne(filter, { $set: { by, left: false } }, { upsert: true });
    else await joins.deleteOne(filter);
    await modLog(member.guild, `📥 ${member} joined. Invited by: ${by ? `<@${by}>` : 'unknown'}`);
  } catch (err) {
    console.error('Invite tracking failed:', err.message);
  }
});
client.on('guildMemberRemove', async (member) => {
  if (member.guild.id !== HOME || member.user.bot) return;
  try {
    await joins.updateOne({ guild: HOME, user: member.id }, { $set: { left: true } });
    await modLog(member.guild, `📤 ${member} left the server.`);
  } catch (err) {
    console.error('Leave tracking failed:', err.message);
  }
});
async function setupLogs() {
  const guild = await client.guilds.fetch(HOME);
  await logChannel(guild);
  (await guild.invites.fetch()).forEach(remember);
  console.log(`Invite tracker ready: ${inviteCache.size} invites`);
}

// ---------- goodbye card ----------
const GOODBYE_CHANNEL = '1475748787384483868';
const sendGoodbye = async (member) => {
  const channel = await member.guild.channels.fetch(GOODBYE_CHANNEL);
  // uses goodbye.jpg once it is in the repo, the welcome banner until then
  const file = require('fs').existsSync(`${__dirname}/goodbye.jpg`) ? 'goodbye.jpg' : 'banner.gif';
  const card = new EmbedBuilder().setColor(0xff8fc7)
    .setDescription([
      `> 🌙 **${member.user.username}** has left **Cubic Nation**`,
      '',
      '> 🌸 Thank you for the time you spent with us',
      '',
      '> 🏮 Our doors are always open if you return',
      '```UNTIL WE MEET AGAIN. 🍃```',
    ].join('\n'))
    .setThumbnail(member.user.displayAvatarURL({ size: 256 }))
    .setImage(`attachment://${file}`)
    .setFooter({ text: `🪷 Total Members ${member.guild.memberCount}` });
  await channel.send({ content: `${member} 🥀 **Goodbye, we'll miss you**`, embeds: [card], files: [`${__dirname}/${file}`] });
};
client.on('guildMemberRemove', (member) => {
  if (member.guild.id === HOME && member.user && !member.user.bot) sendGoodbye(member).catch(console.error);
});

// ---------- promotion card for new roles ----------
const promotedBy = new Map();
// join, verification and self-pick roles are not promotions
const QUIET = new Set(['1475748787371773998', '1520112120430198957',
  '1475748787346735206', '1475748787346735207', '1475748787346735208', '1475748787346735209',
  '1493626167390109726', '1493626257282175117', '1493626322189025361', '1493626352648065157',
  '1493626493601976320', '1493626632551006480', '1493871721885859890', '1493871853251461140',
  '1493871941197758625', '1493871999259246707', '1493872065520992256']);

client.on('guildAuditLogEntryCreate', async (entry, guild) => {
  if (guild.id !== HOME || entry.action !== AuditLogEvent.MemberRoleUpdate) return;
  try {
    const added = entry.changes.filter((ch) => ch.key === '$add').flatMap((ch) => ch.new ?? [])
      .map((r) => guild.roles.cache.get(r.id)).filter((r) => r && !r.managed && (!QUIET.has(r.id) || promotedBy.has(entry.targetId + r.id)));
    if (!added.length) return;
    const member = await guild.members.fetch(entry.targetId);
    if (member.user.bot) return;
    const by = promotedBy.get(member.id + added[0].id) ?? entry.executorId;
    promotedBy.delete(member.id + added[0].id);
    const file = ['promote.gif', 'promote.png', 'promote.jpg']
      .find((f) => require('fs').existsSync(`${__dirname}/${f}`)) || 'banner.gif';
    const promo = new EmbedBuilder().setColor(0xf5c542)
      .setTitle('👑 ✦ PROMOTION ✦ 👑')
      .setDescription([
        `${DOT} **Candidate:** ${member}`,
        '',
        `${DOT} **Has been promoted to:** ${added.join(' ')}`,
        '',
        `${DOT} **Promoted by:** <@${by}>`,
        '```CONGRATULATIONS! WEAR IT WITH PRIDE. 🌟```',
      ].join('\n'))
      .setThumbnail(member.displayAvatarURL({ size: 256 }))
      .setImage(`attachment://${file}`)
      .setFooter({ text: '🏆 Cubic Nation Staff Office' }).setTimestamp();
    const channel = await guild.channels.fetch('1475748787820695625');
    await channel.send({ content: `🎉 Congratulations ${member}!`, embeds: [promo], files: [`${__dirname}/${file}`],
      allowedMentions: { users: [member.id] } });
  } catch (err) {
    console.error('Promotion card failed:', err.message);
  }
});

// ---------- tickets ----------
const TICKET_PANEL = '1475748788256641253';
const TICKET_CATEGORY = '1475748788256641252';
const opening = new Set();
const button = (id, label, emoji, style) => new ActionRowBuilder()
  .addComponents(new ButtonBuilder().setCustomId(id).setLabel(label).setEmoji(emoji).setStyle(style));
const isStaff = (member) => member.permissions.has(P.ModerateMembers);

const TYPES = {
  support: { emoji: '🌸', label: 'General Support', about: 'Questions and help', color: 0xff8fc7 },
  report: { emoji: '🚨', label: 'Report a Member', about: 'Rule breaking or scams', color: 0xe74c3c },
  staff: { emoji: '👑', label: 'Staff Application', about: 'Join the team', color: 0xf1c40f },
  partner: { emoji: '🤝', label: 'Partnership', about: 'Partner with our server', color: 0x3498db },
};

async function sendTicketPanel() {
  if (await flags.findOne({ _id: 'ticketPanel2' })) return;
  const channel = await client.channels.fetch(TICKET_PANEL);
  const old = await channel.messages.fetch({ limit: 50 });
  for (const m of old.values()) {
    if (m.author.id === client.user.id && m.components[0]?.components[0]?.customId === 'ticket_open') await m.delete();
  }
  const panel = new EmbedBuilder().setColor(0xff8fc7)
    .setTitle('˚ ₊ ✦ Cubic Nation Help Desk ✦ ₊ ˚')
    .setDescription([
      '**Need a hand? We have got you.**',
      '',
      ...Object.values(TYPES).map((t) => `> ${t.emoji} **${t.label}**\n> -# ${t.about}`),
      '',
      '🔒 Private  •  ⚡ Fast  •  🛡️ Staff only',
    ].join('\n'))
    .setThumbnail(channel.guild.iconURL({ size: 256 }))
    .setFooter({ text: 'One open ticket per member' });
  const menu = new StringSelectMenuBuilder().setCustomId('ticket_type')
    .setPlaceholder('🎫 Choose your ticket type...')
    .addOptions(Object.entries(TYPES).map(([value, t]) => ({ value, label: t.label, emoji: t.emoji, description: t.about })));
  await channel.send({ embeds: [panel], components: [new ActionRowBuilder().addComponents(menu)] });
  await flags.insertOne({ _id: 'ticketPanel2' });
  console.log('Ticket panel sent');
}

async function askTicket(i) {
  const type = i.values[0];
  const input = new TextInputBuilder().setCustomId('reason').setLabel('Tell us what you need')
    .setStyle(TextInputStyle.Paragraph).setMinLength(5).setMaxLength(900).setRequired(true);
  await i.showModal(new ModalBuilder().setCustomId(`ticket_form:${type}`).setTitle(TYPES[type].label)
    .addComponents(new ActionRowBuilder().addComponents(input)));
}

const controls = (claimed) => new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId('ticket_claim').setLabel(claimed ? 'Claimed' : 'Claim').setEmoji('🙋')
    .setStyle(ButtonStyle.Success).setDisabled(claimed),
  new ButtonBuilder().setCustomId('ticket_close').setLabel('Close').setEmoji('🔒').setStyle(ButtonStyle.Danger),
);

async function openTicket(i) {
  await i.deferReply({ flags: MessageFlags.Ephemeral });
  const t = TYPES[i.customId.split(':')[1]];
  if (opening.has(i.user.id)) return i.editReply('Your ticket is being created.');
  opening.add(i.user.id);
  try {
    const all = await i.guild.channels.fetch();
    const existing = all.find((ch) => ch?.topic === `ticket:${i.user.id}`);
    if (existing) return await i.editReply(`You already have a ticket: ${existing}`);
    const allow = [P.ViewChannel, P.SendMessages, P.ReadMessageHistory, P.AttachFiles, P.EmbedLinks];
    const staff = i.guild.roles.cache.filter((r) => !r.managed && r.id !== i.guild.id && r.permissions.has(P.ModerateMembers));
    const count = (await flags.findOneAndUpdate({ _id: 'ticketCount' }, { $inc: { n: 1 } },
      { upsert: true, returnDocument: 'after' })).n;
    const number = String(count).padStart(4, '0');
    const channel = await i.guild.channels.create({
      name: `${t.emoji}︱ticket-${number}`, type: ChannelType.GuildText,
      parent: TICKET_CATEGORY, topic: `ticket:${i.user.id}`,
      permissionOverwrites: [
        { id: i.guild.id, deny: [P.ViewChannel] },
        { id: client.user.id, allow },
        { id: i.user.id, allow },
        ...staff.map((r) => ({ id: r.id, allow })),
      ],
    });
    const hello = new EmbedBuilder().setColor(t.color)
      .setTitle(`${t.emoji} ${t.label} #${number}`)
      .setDescription([
        `${DOT} **Opened by:** ${i.user}`,
        `${DOT} **Time:** <t:${Math.floor(Date.now() / 1000)}:R>`,
        '',
        '**📝 Details**',
        `>>> ${i.fields.getTextInputValue('reason')}`,
      ].join('\n'))
      .setThumbnail(i.user.displayAvatarURL({ size: 256 }))
      .setFooter({ text: 'A staff member will be with you soon' });
    await channel.send({ content: `${i.user}`, embeds: [hello], components: [controls(false)] });
    await modLog(i.guild, `🎫 ${t.label} #${number} opened by ${i.user}: ${channel}`);
    return await i.editReply(`✨ Your ticket is ready: ${channel}`);
  } finally {
    opening.delete(i.user.id);
  }
}

async function claimTicket(i) {
  if (!isStaff(i.member)) return i.reply({ content: 'Only staff can claim tickets.', flags: MessageFlags.Ephemeral });
  await i.update({ components: [controls(true)] });
  await i.channel.send({ embeds: [new EmbedBuilder().setColor(0x2ecc71)
    .setDescription(`🙋 ${i.user} has claimed this ticket and will help you.`)] });
}

async function closeTicket(i) {
  const owner = i.channel.topic?.match(/^ticket:(\d+)$/)?.[1];
  if (!owner) return;
  if (i.user.id !== owner && !isStaff(i.member)) {
    return i.reply({ content: 'Only staff or the ticket owner can close this.', flags: MessageFlags.Ephemeral });
  }
  await i.reply('🔒 Saving the chat and closing in 5 seconds...');
  const messages = await i.channel.messages.fetch({ limit: 100 });
  const text = [...messages.values()].reverse()
    .map((m) => `[${m.createdAt.toISOString()}] ${m.author.username}: ${m.content} ${m.attachments.map((a) => a.url).join(' ')}`)
    .join('\n');
  const log = await logChannel(i.guild);
  const user = await client.users.fetch(owner).catch(() => null);
  await user?.send({ content: '🔒 Your Cubic Nation ticket was closed. Here is a copy of the chat.',
    files: [{ attachment: Buffer.from(text || 'No messages'), name: 'ticket.txt' }] }).catch(() => {});
  await log.send({ content: `🔒 Ticket of <@${owner}> closed by ${i.user}`, allowedMentions: { parse: [] },
    files: [{ attachment: Buffer.from(text || 'No messages'), name: `ticket-${owner}.txt` }] });
  setTimeout(() => i.channel.delete().catch(console.error), 5000);
}

client.on('interactionCreate', async (i) => {
  if (!i.guild || i.guild.id !== HOME) return;
  try {
    if (i.isStringSelectMenu() && i.customId === 'ticket_type') await askTicket(i);
    if (i.isModalSubmit() && i.customId.startsWith('ticket_form:')) await openTicket(i);
    if (i.isButton() && i.customId === 'ticket_claim') await claimTicket(i);
    if (i.isButton() && i.customId === 'ticket_close') await closeTicket(i);
  } catch (err) {
    console.error('Ticket failed:', err.message);
    const note = { content: 'Something went wrong. Please tell a staff member.', flags: MessageFlags.Ephemeral };
    await (i.deferred || i.replied ? i.followUp(note) : i.reply(note)).catch(() => {});
  }
});

// ---------- personal voice channels ----------
const VC_TRIGGER = '1475748788466483340';
const VC_CATEGORY = '1475748788466483335';
const making = new Set();

// rebuilds a room's permissions from the Private VC channel plus the owner's choices
const vcPerms = (guild, room) => {
  const list = guild.channels.cache.get(VC_TRIGGER).permissionOverwrites.cache.map((o) => ({
    id: o.id, type: o.type, allow: new Set(o.allow.toArray()), deny: new Set(o.deny.toArray()),
  }));
  const entry = (id, type) => {
    let found = list.find((o) => o.id === id);
    if (!found) list.push(found = { id, type, allow: new Set(), deny: new Set() });
    return found;
  };
  const set = (o, perm, yes) => {
    (yes ? o.deny : o.allow).delete(perm);
    (yes ? o.allow : o.deny).add(perm);
  };
  entry(guild.id, OverwriteType.Role);
  for (const o of list.filter((p) => p.type === OverwriteType.Role)) {
    if (room.locked) set(o, 'Connect', false);
    if (room.hidden) set(o, 'ViewChannel', false);
  }
  for (const id of [room.owner, client.user.id, ...room.allowed]) {
    for (const perm of ['ViewChannel', 'Connect', 'Speak']) set(entry(id, OverwriteType.Member), perm, true);
  }
  for (const id of room.blocked) set(entry(id, OverwriteType.Member), 'Connect', false);
  return list.map((o) => ({ id: o.id, type: o.type, allow: [...o.allow], deny: [...o.deny] }));
};

const vcPanel = (ownerId) => {
  const btn = (id, label, emoji) => new ButtonBuilder().setCustomId(id).setLabel(label).setEmoji(emoji)
    .setStyle(ButtonStyle.Secondary);
  const pick = (id, text) => new ActionRowBuilder().addComponents(
    new UserSelectMenuBuilder().setCustomId(id).setPlaceholder(text));
  const panel = new EmbedBuilder().setColor(0x22d3ee)
    .setAuthor({ name: '🎙️ VOICE CONTROL DECK' })
    .setDescription([
      `### Your room, your rules <@${ownerId}>`,
      '```',
      '✏️ Rename    👥 Limit     🔒 Lock',
      '👻 Hide      👑 Claim     ➕ Invite',
      '```',
      '-# The room disappears when everyone leaves.',
    ].join('\n'));
  return { embeds: [panel], components: [
    new ActionRowBuilder().addComponents(btn('vc_name', 'Rename', '✏️'), btn('vc_limit', 'Limit', '👥'),
      btn('vc_lock', 'Lock', '🔒'), btn('vc_hide', 'Hide', '👻'), btn('vc_claim', 'Claim', '👑')),
    pick('vc_invite', '➕ Invite a member'),
    pick('vc_remove', '🚫 Remove a member'),
  ] };
};

async function makeRoom(state) {
  const { member, guild } = state;
  if (making.has(member.id)) return;
  making.add(member.id);
  try {
    const mine = await vcs.findOne({ owner: member.id });
    const old = mine && guild.channels.cache.get(mine._id);
    if (old) return await state.setChannel(old);
    const room = { owner: member.id, locked: false, hidden: false, allowed: [], blocked: [] };
    const channel = await guild.channels.create({
      name: `🍷〢${member.displayName}'s VC`.slice(0, 100), type: ChannelType.GuildVoice,
      parent: VC_CATEGORY, permissionOverwrites: vcPerms(guild, room),
    });
    await vcs.insertOne({ _id: channel.id, ...room });
    try {
      await state.setChannel(channel);
    } catch (err) {
      await dropRoom(channel);
      throw err;
    }
    await channel.send(vcPanel(member.id));
  } finally {
    making.delete(member.id);
  }
}

async function dropRoom(channel) {
  await vcs.deleteOne({ _id: channel.id });
  await channel.delete().catch(() => {});
}

client.on('voiceStateUpdate', async (before, after) => {
  if (after.guild.id !== HOME || before.channelId === after.channelId) return;
  try {
    const left = before.channel;
    if (left && left.members.size === 0 && await vcs.findOne({ _id: left.id })) await dropRoom(left);
    if (after.channelId === VC_TRIGGER && !after.member.user.bot) await makeRoom(after);
  } catch (err) {
    console.error('Voice room failed:', err.message);
  }
});

async function cleanRooms() {
  const guild = await client.guilds.fetch(HOME);
  for (const room of await vcs.find().toArray()) {
    const channel = guild.channels.cache.get(room._id);
    if (!channel) await vcs.deleteOne({ _id: room._id });
    else if (channel.members.size === 0) await dropRoom(channel);
  }
  console.log('Voice rooms ready');
}

client.on('interactionCreate', async (i) => {
  if (!i.customId?.startsWith('vc_') || !i.guild) return;
  const say = (content) => {
    const note = { content, flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } };
    return i.deferred || i.replied ? i.followUp(note) : i.reply(note);
  };
  try {
    const room = await vcs.findOne({ _id: i.channelId });
    if (!room) return await say('This room no longer exists.');
    const channel = i.channel;

    if (i.customId === 'vc_claim') {
      if (channel.members.has(room.owner)) return await say('The owner is still here.');
      if (!channel.members.has(i.user.id)) return await say('Join the room first.');
      room.owner = i.user.id;
    } else if (i.user.id !== room.owner) {
      return await say('Only the room owner can do that.');
    }

    if (i.customId === 'vc_name' || i.customId === 'vc_limit') {
      const isName = i.customId === 'vc_name';
      const input = new TextInputBuilder().setCustomId('value').setStyle(TextInputStyle.Short)
        .setLabel(isName ? 'New room name' : 'Member limit (0 = no limit)').setMaxLength(isName ? 80 : 2).setRequired(true);
      return await i.showModal(new ModalBuilder().setCustomId(`${i.customId}_form`)
        .setTitle(isName ? 'Rename your room' : 'Set the limit')
        .addComponents(new ActionRowBuilder().addComponents(input)));
    }
    if (i.customId === 'vc_name_form') {
      const name = i.fields.getTextInputValue('value').trim();
      if (!name) return await say('Type a name first.');
      // Discord allows only 2 renames per 10 minutes, so don't wait for it
      channel.setName(`🍷〢${name}`).catch((err) => console.error(err.message));
      return await say(`✏️ Renaming to **${name}**. Discord allows 2 renames per 10 minutes.`);
    }
    if (i.customId === 'vc_limit_form') {
      const limit = Number(i.fields.getTextInputValue('value').trim());
      if (!Number.isInteger(limit) || limit < 0 || limit > 99) return await say('Use a number from 0 to 99.');
      await channel.setUserLimit(limit);
      return await say(`👥 Limit set to ${limit || 'no limit'}.`);
    }

    await i.deferReply({ flags: MessageFlags.Ephemeral });
    let done = '👑 This room is yours now.';
    if (i.customId === 'vc_lock') {
      room.locked = !room.locked;
      done = room.locked ? '🔒 Room locked. Invite people from the menu.' : '🔓 Room unlocked.';
    }
    if (i.customId === 'vc_hide') {
      room.hidden = !room.hidden;
      done = room.hidden ? '👻 Room hidden.' : '👀 Room visible again.';
    }
    if (i.customId === 'vc_invite' || i.customId === 'vc_remove') {
      const id = i.values[0];
      if (id === room.owner || id === client.user.id) return await i.editReply("You can't pick that user.");
      room.allowed = room.allowed.filter((u) => u !== id);
      room.blocked = room.blocked.filter((u) => u !== id);
      const invite = i.customId === 'vc_invite';
      (invite ? room.allowed : room.blocked).push(id);
      done = invite ? `➕ <@${id}> can now join.` : `🚫 <@${id}> has been removed.`;
    }
    await channel.permissionOverwrites.set(vcPerms(i.guild, room));
    await vcs.replaceOne({ _id: room._id }, room);
    if (i.customId === 'vc_remove') {
      const target = channel.members.get(i.values[0]);
      await target?.voice.disconnect().catch(() => {});
    }
    await i.editReply({ content: done, allowedMentions: { parse: [] } });
  } catch (err) {
    console.error('Voice control failed:', err.message);
    await say("That didn't work. Please try again.").catch(() => {});
  }
});

// ---------- commands ----------
client.on('messageCreate', async (msg) => {
  if (msg.author.bot || !msg.guild) return;
  let isMod = false;
  const say = async (content) => {
    const sent = await msg.channel.send(content);
    if (isMod && typeof content === 'string' && content.includes(OK)) {
      await modLog(msg.guild, `${content}\nChannel: ${msg.channel}`);
    }
    return sent;
  };

  // one card style for every staff action
  const report = async (headline, { user, reason, extra = [] } = {}) => {
    const target = user ? await client.users.fetch(user).catch(() => null) : null;
    const text = [
      `${DOT} **${headline}** ${OK}`,
      '',
      user ? `${DOT} **User:** <@${user}>` : null,
      `${DOT} **Moderator:** ${msg.author}`,
      reason ? `${DOT} **Reason:** ${reason}` : null,
      ...extra.map((e) => `${DOT} ${e}`),
    ].filter((l) => l !== null).join('\n');
    const avatar = (target ?? msg.author).displayAvatarURL({ size: 256 });
    const card = new EmbedBuilder().setColor(0xff8fc7).setDescription(text)
      .setThumbnail(avatar).setFooter({ text: 'Cubic Nation Moderation' }).setTimestamp();
    await msg.channel.send({ content: user ? `<@${user}>` : undefined, embeds: [card] });
    await modLog(msg.guild, `${text}\n${DOT} **Channel:** ${msg.channel}`, avatar);
  };

  try {
    // AFK: clear on return, notify on mention
    const key = (id) => `${msg.guild.id}:${id}`;
    if (afk.delete(key(msg.author.id))) await say(`Welcome back ${msg.author}, AFK removed.`);
    for (const u of msg.mentions.users.values()) {
      if (afk.has(key(u.id))) await say(`**${u.username}** is AFK: ${afk.get(key(u.id))}`);
    }

    const mention = msg.content.match(new RegExp(`^<@!?${client.user.id}>\\s*`));
    const used = mention?.[0] ?? (msg.content.toLowerCase().startsWith(PREFIX) ? PREFIX : null);
    if (!used) return;
    const args = msg.content.slice(used.length).trim().split(/\s+/);
    const cmd = args.shift().toLowerCase();

    isMod = Object.hasOwn(NEEDS, cmd);
    if (Object.hasOwn(NEEDS, cmd) && !msg.member.permissions.has(NEEDS[cmd])) {
      return await say("You don't have permission to use this.");
    }

    // General
    if (cmd === 'help') {
      const menu = new StringSelectMenuBuilder().setCustomId('help_menu')
        .setPlaceholder('🌸 Open a category...')
        .addOptions(Object.entries(PAGES).map(([value, p]) => ({ value, label: p.title, emoji: p.emoji, description: p.about })));
      const home = embed('˚ ₊ ✦ Cubic Nation Command Center ✦ ₊ ˚', [
        `Hey ${msg.author}, what do you need today?`,
        '',
        ...Object.values(PAGES).map((p) => `> ${p.emoji} **${p.title}**\n> -# ${p.about}`),
        '',
        `${LUCK} Prefix: \`${PREFIX}\``,
      ].join('\n'), 0xff8fc7);
      return await msg.reply({ embeds: [home],
        components: [new ActionRowBuilder().addComponents(menu)] });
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



    if (cmd === 'invites') {
      const id = getId(args[0]) || msg.author.id;
      const total = await joins.countDocuments({ guild: msg.guild.id, by: id });
      const left = await joins.countDocuments({ guild: msg.guild.id, by: id, left: true });
      return await say(card('📨 Invites', `<@${id}> has **${total - left}** invites\nJoined: ${total} | Left: ${left}`, 0x3498db));
    }
    if (cmd === 'inviteboard') {
      const top = await joins.aggregate([{ $match: { guild: msg.guild.id, left: false } },
        { $group: { _id: '$by', n: { $sum: 1 } } }, { $sort: { n: -1 } }, { $limit: 10 }]).toArray();
      const list = top.map((t, i) => `**${i + 1}.** <@${t._id}> : ${t.n}`).join('\n') || 'No invites tracked yet.';
      return await say(card('🏆 Invite Leaderboard', list, 0x3498db));
    }


    if (cmd === 'promote') {
      if (msg.guild.id !== HOME) return;
      const userId = getId(args[0]);
      const roleId = args[1]?.match(/^(?:<@&)?(\d{17,20})>?$/)?.[1];
      const role = roleId && msg.guild.roles.cache.get(roleId);
      if (!userId || !role || role.id === msg.guild.id || role.managed) {
        return await say(`Use it like this: ${PREFIX}promote @member @role`);
      }
      if (msg.author.id !== msg.guild.ownerId && msg.member.roles.highest.comparePositionTo(role) <= 0) {
        return await say('That role is equal to or higher than yours.');
      }
      const member = await msg.guild.members.fetch(userId);
      if (member.roles.cache.has(role.id)) {
        return await say('They already have that role. Remove it first to post a new card.');
      }
      promotedBy.set(userId + role.id, msg.author.id);
      const given = await member.roles.add(role, `Promoted by ${msg.author.tag}`).then(() => true).catch(() => false);
      if (!given) return await say("I couldn't give that role. Move my role above it in Server Settings, then try again.");

      return await report('The user has been promoted', { user: userId, extra: [`**Role:** ${role}`, '**Card:** <#1475748787820695625>'] });
    }

    if (cmd === 'addsticker') {
      // images can be on this message or on the one it replies to
      const source = msg.attachments.size ? msg
        : msg.reference ? await msg.fetchReference().catch(() => msg) : msg;
      const images = [...source.attachments.values()].filter((a) => a.contentType?.startsWith('image/'));
      if (!images.length) return await say(`Attach images with ${PREFIX}addsticker, or reply to a message that has images.`);
      await say(`Adding ${images.length} sticker(s)...`);
      let added = 0;
      const problems = [];
      for (const [n, a] of images.entries()) {
        // Discord's image server resizes to sticker size and converts to PNG
        const gif = a.contentType === 'image/gif';
        const scale = 320 / Math.max(a.width, a.height);
        const url = `${a.proxyURL}${a.proxyURL.includes('?') ? '&' : '?'}width=${Math.round(a.width * scale)}&height=${Math.round(a.height * scale)}${gif ? '' : '&format=png'}`;
        const name = (args[n] || `cubic_${msg.id.slice(-4)}_${n + 1}`).slice(0, 30).padEnd(2, '_');
        try {
          await msg.guild.stickers.create({ file: { attachment: url, name: gif ? 'sticker.gif' : 'sticker.png' }, name, tags: '😄' });
          added++;
        } catch (err) {
          problems.push(`#${n + 1}: ${err.message}`);
          console.error('Add sticker failed:', err.message);
        }
      }
      console.log(`Stickers added: ${added} of ${images.length}`);
      return await say(`Added ${added} of ${images.length} stickers.${problems.length ? `\n${problems.join('\n')}` : ''}`.slice(0, 2000));
    }

    // Channel tools
    if (cmd === 'purge') {
      const n = Number(args[0]);
      if (!Number.isInteger(n) || n < 1 || n > 100) return await say('Use a number from 1 to 100.');
      await msg.delete();
      const gone = await msg.channel.bulkDelete(n, true);
      return await report('Messages have been purged', { extra: [`**Amount:** ${gone.size}`] });
    }
    if (cmd === 'lock' || cmd === 'unlock') {
      await msg.channel.permissionOverwrites.edit(msg.guild.roles.everyone,
        { SendMessages: cmd === 'lock' ? false : null });
      return await report(`The channel has been ${cmd}ed`, { extra: [`**Channel:** ${msg.channel}`] });
    }
    if (cmd === 'slowmode') {
      const s = Number(args[0]);
      if (!Number.isInteger(s) || s < 0 || s > 21600) return await say('Use 0 to 21600 seconds.');
      await msg.channel.setRateLimitPerUser(s);
      return await report('Slowmode has been set', { extra: [`**Delay:** ${s}s`] });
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
      const count = doc?.count ?? 0;
      const next = Object.keys(PUNISH).map(Number).find((n) => n > count);
      const progress = next ? `${bar(count, next)}\nNext: **${PUNISH[next].label}** at ${next}` : 'Top of the ladder';
      return await say(card('🚨 Warn Record',
        `${who} has **${count}** warns\n${progress}\n\n${list}`.slice(0, 4000), 0xe74c3c));
    }
    if (cmd === 'clearwarns') {
      await warns.deleteOne(filter);
      return await report('The warnings have been cleared', { user: id });
    }
    if (cmd === 'unban') {
      await msg.guild.members.unban(id);
      await tempbans.deleteOne(filter);
      return await report('The user has been unbanned', { user: id });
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
    const done = (action) => report(`The user has been ${action}`, { user: id, reason,
      extra: duration && (cmd === 'ban' || cmd === 'timeout') ? [`**Ends:** <t:${Math.floor((Date.now() + duration) / 1000)}:R>`] : [] });

    if (cmd === 'ban') { await ban(duration); return await done('banned'); }
    if (cmd === 'kick') { await target.kick(reason); return await done('kicked'); }
    if (cmd === 'timeout') {
      if (!duration || duration > 28 * UNITS.d) return await say('Give a time like 10m, 2h or 1d (max 28d).');
      await target.timeout(duration, reason);
      return await done('timed out');
    }
    if (cmd === 'untimeout') { await target.timeout(null); return await done('released from timeout'); }
    if (cmd === 'warn') {
      const doc = await warns.findOneAndUpdate(filter,
        { $inc: { count: 1 }, $push: { reasons: reason } },
        { upsert: true, returnDocument: 'after' });
      await report('The user has been warned', { user: id, reason, extra: [`**Warn count:** #${doc.count}`] });
      const p = PUNISH[doc.count] ?? (doc.count > 16 ? PUNISH[16] : null);
      if (!p) return;
      if (p.timeout) await target.timeout(p.timeout, `${doc.count} warns`);
      else await ban(p.ban);
      return await report('Auto punishment applied', { user: id, extra: [`**Punishment:** ${p.label}`, `**Warn count:** #${doc.count}`] });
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
  await i.reply({ embeds: [embed(`${p.emoji} ${p.title}`, p.text.join('\n'), p.color)],
    flags: MessageFlags.Ephemeral }).catch(console.error);
});

// Copies the custom emojis into the bot's own emoji list, so they work in any server
async function loadEmojis() {
  const have = await client.application.emojis.fetch();
  const get = async (name, id, old) => {
    try {
      const emoji = have.find((e) => e.name === name) ?? await client.application.emojis.create({
        name, attachment: `https://cdn.discordapp.com/emojis/${id}.gif?size=128`,
      });
      const tag = emoji.toString();
      for (const p of Object.values(PAGES)) p.text = p.text.map((t) => t.replaceAll(old, tag));
      return tag;
    } catch (err) {
      console.error(`Emoji ${name} failed:`, err.message);
      return old;
    }
  };
  OK = await get('ok', '1552499203811450891', OK);
  DOT = await get('dot', '1555866911378776144', DOT);
  LUCK = await get('luck', '1555867064516874341', LUCK);
  console.log('Emojis ready');
}

// One-time removal of the symbols before channel emojis, remembered in the database
const NAMES = {
  '1475748787384483867': "🎀│𒄠・𝚆𝙴𝙻𝙲𝙾𝙼𝙴",
  '1475748787384483868': "🎀│𒄠・𝙶𝙾𝙾𝙳𝙱𝚈𝙴",
  '1475748787820695623': "🎀│𒄠・𝚂𝙴𝙻𝙵𝚁𝙾𝙻𝙴",
  '1475748787820695625': "🌸︙𝙿𝚁𝙾𝙼𝙾𝚃𝙸𝙾𝙽",
  '1475748787820695626': "🌸︙𝙴𝚅𝙴𝙽𝚃",
  '1475748787820695629': "🚀│𝙱𝙾𝙾𝚂𝚃・⚘",
  '1475748787820695630': "🚀│𝙱𝙾𝙾𝚂𝚃-𝙿𝙴𝚁𝙺・⚘",
  '1475748787984142388': "🎁〢𝙶𝙸𝚅𝙴𝙰𝚆𝙰𝚈𝚂",
  '1475748787984142389': "🎁〢𝚀𝚄𝙸𝙲𝙺-𝙳𝚁𝙾𝙿¹",
  '1475748787984142394': "🎰〢𝙶𝙰𝙼𝙸𝙽𝙶-𝙲𝙷𝙰𝚃⊹",
  '1475748787984142395': "🎰〢𝙶𝙴𝙽𝙴𝚁𝙰𝙻-𝙲𝙷𝙰𝚃⊹",
  '1475748787984142396': "🎰〢𝙿𝙾𝙺𝙴-𝚃𝚆𝙾⊹",
  '1475748788256641247': "🎰〢𝙱𝙾𝚃-𝙲𝙾𝙼𝙼𝙰𝙽𝙳⊹",
  '1475791324136603780': "🌸︙𝚁𝚄𝙻𝙴𝚂",
  '1475791586968469615': "🎰〢𝙸𝙽𝚃𝙴𝚁𝙽𝙰𝚃𝙸𝙾𝙽𝙰𝙻⊹",
  '1475792365766574141': "🎰〢𝚂𝙴𝙻𝙵𝙸𝙴𝚂⊹",
  '1475799831849992202': "🍰₊˚│ᴘᴀʀᴛɴᴇʀꜱ・⚘",
  '1475799970752893088': "🍰│ꜱᴇʀᴠᴇʀ-ᴀᴅ-・⚘",
  '1476304334240223323': "🌸︙𝙻𝙴𝚅𝙴𝙻𝚂",
};
async function cleanNames() {
  if (await flags.findOne({ _id: 'trimNames' })) return;
  let renamed = 0, failed = 0;
  for (const [id, name] of Object.entries(NAMES)) {
    try {
      const channel = await client.channels.fetch(id);
      if (channel.name !== name) { await channel.setName(name); renamed++; }
    } catch (err) {
      failed++;
      console.error(`Rename ${name} failed:`, err.message);
    }
  }
  if (!failed) await flags.insertOne({ _id: 'trimNames' });
  console.log(`Channel names: ${renamed} renamed, ${failed} failed`);
}

// One-time channel layout setup
const styled = (text, upper, digit) => [...text.toUpperCase()].map((c) => {
  if (c >= 'A' && c <= 'Z') return String.fromCodePoint(upper + c.charCodeAt(0) - 65);
  if (c >= '0' && c <= '9') return String.fromCodePoint(digit + Number(c));
  return c;
}).join('');
const mono = (t) => styled(t, 0x1d670, 0x1d7f6);
const plain = (t) => t.normalize('NFKC').toLowerCase();

async function arrangeChannels() {
  if (await flags.findOne({ _id: 'layout1' })) return;
  const guild = await client.guilds.fetch(HOME);
  await logChannel(guild);
  const all = await guild.channels.fetch();
  const find = (word) => all.find((ch) => ch && ch.type !== ChannelType.GuildCategory && plain(ch.name).includes(word));
  const place = async (channel, parent, name) => {
    if (!channel) return console.log(`Layout: ${name} not found`);
    await channel.edit({ name, parent, lockPermissions: false }); // keeps who can see it
  };

  await place(find('verification'), '1475748787820695624', `🌸︙${mono('verification')}`);

  const mod = all.find((ch) => ch?.type === ChannelType.GuildCategory && plain(ch.name).includes('moderation'))
    ?? await guild.channels.create({
      name: `𒇲 ❯ ❯ ❯ 「${styled('moderation', 0x1d400, 0x1d7ce)}」〣`, type: ChannelType.GuildCategory,
    });
  await place(find('mod-logs'), mod.id, `🛡︙${mono('mod-logs')}`);
  await place(find('bump'), mod.id, `🛡︙${mono('bump')}`);

  for (const word of ['p2-incense', 'owo']) {
    if (!find(word)) {
      await guild.channels.create({ name: `🎰〢${mono(word)}⊹`, parent: '1475748787984142393' });
    }
  }
  await flags.insertOne({ _id: 'layout1' });
  console.log('Layout done');
}

// One-time restyle of the staff channels
const SMALL = 'ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀꜱᴛᴜᴠᴡxʏᴢ';
const readable = (t) => [...plain(t)].map((c) => {
  if (c === 'ᴩ') return 'p';
  const i = SMALL.indexOf(c);
  return i < 0 ? c : String.fromCharCode(97 + i);
}).join('');
async function restyleStaff() {
  if (await flags.findOne({ _id: 'layout2' })) return;
  const guild = await client.guilds.fetch(HOME);
  const all = await guild.channels.fetch();
  let done = 0;
  for (const [word, emoji] of [['staff-chat', '⚙️'], ['moderation-log', '🛡️']]) {
    const channel = all.find((ch) => ch?.type === ChannelType.GuildText && readable(ch.name).includes(word));
    if (!channel) { console.log(`Restyle: ${word} not found (${all.map((ch) => ch?.name).join(' | ')})`); continue; }
    await channel.setName(`${emoji}︙${mono(word)}`);
    done++;
  }
  if (done === 2) await flags.insertOne({ _id: 'layout2' });
  console.log(`Restyle done: ${done} of 2`);
}

// One-time move of the bump channel into Gateway
async function moveBump() {
  if (await flags.findOne({ _id: 'layout3' })) return;
  const guild = await client.guilds.fetch(HOME);
  const all = await guild.channels.fetch();
  const bump = all.find((ch) => ch?.type === ChannelType.GuildText && readable(ch.name).includes('bump'));
  if (!bump) return console.log('Move: bump not found');
  await bump.edit({ name: `🎀│・${mono('bump')}`, parent: '1475748787384483866', lockPermissions: false });
  await flags.insertOne({ _id: 'layout3' });
  console.log('Move done: bump');
}

// One-time: open the new Fun Zone channels the same way as general chat
async function openChat() {
  if (await flags.findOne({ _id: 'open1' })) return;
  const guild = await client.guilds.fetch(HOME);
  const all = await guild.channels.fetch();
  const general = all.get('1475748787984142395');
  for (const word of ['p2-incense', 'owo']) {
    const channel = all.find((ch) => ch?.type === ChannelType.GuildText && readable(ch.name).includes(word));
    if (!channel) { console.log(`Open: ${word} not found`); continue; }
    await channel.permissionOverwrites.set(general.permissionOverwrites.cache);
    console.log(`Open: ${word} now matches general chat`);
  }
  const members = guild.roles.cache.get('1475748787371773998');
  const need = [P.ViewChannel, P.SendMessages];
  const chats = ['1475748787984142395', '1475791586968469615', '1475748787984142394', '1475792365766574141',
    '1475748787984142396', '1475748788256641247', '1475748787984142389'];
  const blocked = chats.filter((id) => !all.get(id)?.permissionsFor(members)?.has(need));
  console.log(`Open check: blocked chats = ${blocked.map((id) => readable(all.get(id)?.name ?? id)).join(', ') || 'none'}`);
  await flags.insertOne({ _id: 'open1' });
}

// One-time: recreate the deleted verification channel
async function makeVerification() {
  if (await flags.findOne({ _id: 'verify1' })) return;
  const guild = await client.guilds.fetch(HOME);
  const all = await guild.channels.fetch();
  let channel = all.find((ch) => ch?.type === ChannelType.GuildText && readable(ch.name).includes('verification'));
  const roles = await guild.roles.fetch();
  for (const id of ['1520112120430198957', '1475748787371773997']) {
    if (!roles.has(id)) console.log(`Verification: role ${id} no longer exists`);
  }
  console.log(`Verification roles: ${roles.filter((r) => /verif/i.test(r.name)).map((r) => `${r.name}=${r.id}`).join(', ') || 'none'}`);
  channel ??= await guild.channels.create({
    name: `🌸︙${mono('verification')}`, type: ChannelType.GuildText, parent: '1475748787820695624',
    permissionOverwrites: [
      { id: guild.id, deny: [P.SendMessages] },
      { id: '1520112120430198957', allow: [P.ViewChannel, P.ReadMessageHistory], deny: [P.SendMessages] },
      { id: '1475748787371773997', allow: [P.ViewChannel, P.SendMessages] },
    ].filter((o) => o.id === guild.id || roles.has(o.id)),
  });
  await flags.insertOne({ _id: 'verify1' });
  console.log(`Verification ready: ${channel.id}`);
}

// One-time: split game and fun-bot channels into their own category
async function makeGames() {
  if (await flags.findOne({ _id: 'games1' })) return;
  const guild = await client.guilds.fetch(HOME);
  const all = await guild.channels.fetch();
  const fun = all.get('1475748787984142393');
  const title = `「${styled('games', 0x1d400, 0x1d7ce)}」`;
  const name = /「.*」/.test(fun.name) ? fun.name.replace(/「.*」/, title) : title;
  const games = all.find((ch) => ch?.type === ChannelType.GuildCategory && ch.name === name)
    ?? await guild.channels.create({ name, type: ChannelType.GuildCategory,
      permissionOverwrites: fun.permissionOverwrites.cache });
  await games.setPosition(fun.position + 1).catch((err) => console.log(`Games position: ${err.message}`));
  let moved = 0;
  for (const word of ['gaming-chat', 'poke-two', 'bot-command', 'p2-incense', 'owo']) {
    const channel = all.find((ch) => ch?.type === ChannelType.GuildText && readable(ch.name).includes(word));
    if (!channel) { console.log(`Games: ${word} not found`); continue; }
    const renamed = channel.name.includes('🎰') ? channel.name.replace('🎰', '🧊') : `🧊〢${mono(word)}⊹`;
    await channel.edit({ name: renamed, parent: games.id, lockPermissions: false });
    moved++;
  }
  await flags.insertOne({ _id: 'games1' });
  console.log(`Games done: ${moved} of 5`);
}

// One-time: bot command back to Fun Zone, selfies renamed to images
async function tidyFun() {
  if (await flags.findOne({ _id: 'games2' })) return;
  const guild = await client.guilds.fetch(HOME);
  const all = await guild.channels.fetch();
  const find = (word) => all.find((ch) => ch?.type === ChannelType.GuildText && readable(ch.name).includes(word));
  const bot = find('bot-command');
  const pics = find('selfies');
  if (bot) await bot.edit({ name: bot.name.replace('🧊', '🎰'), parent: '1475748787984142393', lockPermissions: false });
  if (pics) await pics.setName(pics.name.includes(mono('selfies')) ? pics.name.replace(mono('selfies'), mono('images')) : `🎰〢${mono('images')}⊹`);
  if (bot && pics) await flags.insertOne({ _id: 'games2' });
  console.log(`Tidy done: bot-command ${bot ? 'moved' : 'not found'}, selfies ${pics ? 'renamed' : 'not found'}`);
}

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
    await modLog(guild, `⏰ Temp ban ended for <@${b.user}>`);
  }
}

(async () => {
  const mongo = await new MongoClient(process.env.MONGODB_URI || process.env.MONGO_URI).connect();
  warns = mongo.db('bot').collection('warns');
  tempbans = mongo.db('bot').collection('tempbans');
  flags = mongo.db('bot').collection('flags');
  joins = mongo.db('bot').collection('joins');
  vcs = mongo.db('bot').collection('vcs');
  client.once('clientReady', () => {
    console.log(`Logged in as ${client.user.tag}`);
    loadEmojis().catch(console.error);
    cleanNames().catch(console.error);
    sendTicketPanel().catch((err) => console.error('Ticket panel failed:', err.message));
    cleanRooms().catch((err) => console.error('Voice rooms failed:', err.message));
    setupLogs().then(arrangeChannels).then(restyleStaff).then(moveBump).then(openChat).then(makeVerification).then(makeGames).then(tidyFun).catch((err) => console.error('Layout error:', err.message));
    setInterval(() => liftBans().catch(console.error), 60000);
  });
  await client.login(process.env.TOKEN);
})().catch((err) => { console.error(err); process.exit(1); });
