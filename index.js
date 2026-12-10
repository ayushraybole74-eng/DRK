require("dotenv").config();
const http = require("node:http");
const {
  Client, GatewayIntentBits, REST, Routes, SlashCommandBuilder,
  EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, PermissionFlagsBits
} = require("discord.js");
const { LavalinkManager } = require("lavalink-client");

const required = ["DISCORD_TOKEN", "CLIENT_ID", "LAVALINK_HOST", "LAVALINK_PASSWORD"];
for (const key of required) {
  if (!process.env[key]) {
    console.error("[CONFIG] Missing environment variable: " + key);
    process.exit(1);
  }
}
const cfg = {
  token: process.env.DISCORD_TOKEN,
  clientId: process.env.CLIENT_ID,
  host: String(process.env.LAVALINK_HOST || "").trim().replace(/^(?:LAVALINK_HOST|lavalink_host)=/i, "").replace(/^wss?:\/\//i, "").replace(/^https?:\/\//i, "").replace(/\/$/, ""),
  port: Number(process.env.LAVALINK_PORT || 443),
  password: process.env.LAVALINK_PASSWORD,
  secure: String(process.env.LAVALINK_SECURE || "true").toLowerCase() === "true",
  volume: Math.min(247, Math.max(1, Number(process.env.DEFAULT_VOLUME || 100))),
  guildId: process.env.COMMAND_GUILD_ID || null
};

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates]
});
const BRAND = 0x7c3aed;
const footer = { text: "DRK MUSIC • Powered by Lavalink" };

client.lavalink = new LavalinkManager({
  nodes: [{
    id: "DRK-MAIN", host: cfg.host, port: cfg.port,
    authorization: cfg.password, secure: cfg.secure,
    retryAmount: 10, retryDelay: 5000
  }],
  sendToShard: (guildId, payload) => {
    const guild = client.guilds.cache.get(guildId);
    if (guild) guild.shard.send(payload);
  },
  autoSkip: true,
  client: { id: cfg.clientId, username: "DRK MUSIC" },
  playerOptions: {
    defaultSearchPlatform: "ytmsearch",
    volumeDecrementer: 1,
    onDisconnect: { autoReconnect: true, destroyPlayer: false },
    onEmptyQueue: { destroyAfterMs: 60000 },
    useUnresolvedData: false
  },
  advancedOptions: { enableDebugEvents: false }
});

const commands = [
  new SlashCommandBuilder().setName("join").setDescription("Join your current voice channel"),
  new SlashCommandBuilder().setName("play").setDescription("Play a YouTube / YouTube Music track")
    .addStringOption(o => o.setName("query").setDescription("Song name or YouTube URL").setRequired(true).setMaxLength(200)),
  new SlashCommandBuilder().setName("pause").setDescription("Pause playback"),
  new SlashCommandBuilder().setName("resume").setDescription("Resume playback"),
  new SlashCommandBuilder().setName("skip").setDescription("Skip current track"),
  new SlashCommandBuilder().setName("stop").setDescription("Stop and clear queue"),
  new SlashCommandBuilder().setName("leave").setDescription("Disconnect from voice"),
  new SlashCommandBuilder().setName("queue").setDescription("Show music queue"),
  new SlashCommandBuilder().setName("nowplaying").setDescription("Show current track"),
  new SlashCommandBuilder().setName("volume").setDescription("Set volume from 1 to 247")
    .addIntegerOption(o => o.setName("amount").setDescription("Volume").setRequired(true).setMinValue(1).setMaxValue(247)),
  new SlashCommandBuilder().setName("loop").setDescription("Set repeat mode")
    .addStringOption(o => o.setName("mode").setDescription("Repeat mode").setRequired(true)
      .addChoices({ name: "Off", value: "off" }, { name: "Track", value: "track" }, { name: "Queue", value: "queue" })),
  new SlashCommandBuilder().setName("shuffle").setDescription("Shuffle upcoming tracks"),
  new SlashCommandBuilder().setName("music-help").setDescription("Show music commands")
].map(x => x.toJSON());

function embed(title, description) {
  return new EmbedBuilder().setColor(BRAND).setTitle(title).setDescription(description)
    .setFooter(footer).setTimestamp();
}
function duration(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return "LIVE";
  const s = Math.floor(ms / 1000), h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60), sec = s % 60;
  return h ? [h, String(m).padStart(2, "0"), String(sec).padStart(2, "0")].join(":")
    : [m, String(sec).padStart(2, "0")].join(":");
}
function title(track) { return track && track.info && track.info.title || "Unknown track"; }
function playerOf(guildId) { return client.lavalink.getPlayer(guildId); }
function controls(player) {
  const paused = Boolean(player && player.paused);
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("drk:pause").setEmoji(paused ? "▶️" : "⏸️").setLabel(paused ? "Resume" : "Pause").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("drk:skip").setEmoji("⏭️").setLabel("Skip").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("drk:stop").setEmoji("⏹️").setLabel("Stop").setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId("drk:queue").setEmoji("📜").setLabel("Queue").setStyle(ButtonStyle.Secondary)
  );
}
function nowPlayingEmbed(track) {
  const info = track.info || {};
  const link = info.uri || "https://www.youtube.com/";
  const e = embed("🎶 Now Playing", "**[" + (info.title || "Unknown track") + "](" + link + ")**")
    .addFields(
      { name: "Artist", value: info.author || "Unknown", inline: true },
      { name: "Duration", value: info.isStream ? "LIVE" : duration(info.duration), inline: true },
      { name: "Requested by", value: track.requester && track.requester.username || "DRK MUSIC", inline: true }
    );
  if (info.artworkUrl) e.setThumbnail(info.artworkUrl);
  else if (info.identifier) e.setThumbnail("https://img.youtube.com/vi/" + info.identifier + "/hqdefault.jpg");
  return e;
}
async function voiceChannelFor(interaction) {
  const channel = interaction.member && interaction.member.voice && interaction.member.voice.channel;
  if (!channel) {
    await interaction.reply({ content: "Pehle kisi voice channel mein join karo.", ephemeral: true });
    return null;
  }
  const botChannel = interaction.guild.members.me.voice.channel;
  if (botChannel && botChannel.id !== channel.id) {
    await interaction.reply({ content: "Main already " + botChannel.name + " mein hoon.", ephemeral: true });
    return null;
  }
  const perms = channel.permissionsFor(interaction.guild.members.me);
  if (!perms || !perms.has(PermissionFlagsBits.Connect) || !perms.has(PermissionFlagsBits.Speak)) {
    await interaction.reply({ content: "Mujhe Connect aur Speak permissions chahiye.", ephemeral: true });
    return null;
  }
  return channel;
}
async function getOrCreatePlayer(interaction, voiceChannel) {
  let player = playerOf(interaction.guildId);
  if (!player) {
    player = client.lavalink.createPlayer({
      guildId: interaction.guildId, voiceChannelId: voiceChannel.id,
      textChannelId: interaction.channelId, selfDeaf: true, volume: cfg.volume
    });
  } else {
    player.textChannelId = interaction.channelId;
    if (player.voiceChannelId !== voiceChannel.id) {
      await player.changeVoiceState({ voiceChannelId: voiceChannel.id });
    }
  }
  if (!player.connected) await player.connect();
  return player;
}
function requirePlayer(interaction) {
  const player = playerOf(interaction.guildId);
  if (!player || !player.connected) {
    interaction.reply({ content: "Music session active nahi hai. /play use karo.", ephemeral: true });
    return null;
  }
  return player;
}
async function registerCommands() {
  const rest = new REST({ version: "10" }).setToken(cfg.token);
  const route = cfg.guildId
    ? Routes.applicationGuildCommands(cfg.clientId, cfg.guildId)
    : Routes.applicationCommands(cfg.clientId);
  await rest.put(route, { body: commands });
  console.log("[COMMANDS] Registered " + commands.length + " slash commands.");
}
async function queueReply(interaction, player) {
  const current = player.queue.current;
  const tracks = player.queue.tracks || [];
  const upcoming = tracks.slice(0, 10).map((t, i) =>
    "**" + (i + 1) + ".** " + title(t) + " — " + duration(t.info && t.info.duration));
  let desc = current ? "**Now:** " + title(current) + " (" + duration(current.info && current.info.duration) + ")" : "**Now:** Nothing playing";
  desc += "\n\n" + (upcoming.length ? upcoming.join("\n") : "Queue is empty.");
  if (tracks.length > 10) desc += "\n…and " + (tracks.length - 10) + " more track(s).";
  return interaction.reply({ embeds: [embed("📜 Queue • " + tracks.length + " upcoming", desc)], ephemeral: true });
}
async function joinCommand(interaction) {
  const voice = await voiceChannelFor(interaction);
  if (!voice) return;
  await interaction.deferReply();
  try {
    const player = await getOrCreatePlayer(interaction, voice);
    return interaction.editReply({ embeds: [embed("Connected", "DRK MUSIC joined **" + voice.name + "**. Use /play to start music.")] });
  } catch (err) {
    console.error("[JOIN]", err);
    return interaction.editReply("Voice connection nahi ho paya. Lavalink node connection check karo.");
  }
}
async function playCommand(interaction) {
  const voice = await voiceChannelFor(interaction);
  if (!voice) return;
  await interaction.deferReply();
  try {
    const player = await getOrCreatePlayer(interaction, voice);
    const query = interaction.options.getString("query", true).trim();
    const result = await player.search(query, interaction.user);
    if (!result || !result.tracks || !result.tracks.length) {
      return interaction.editReply("Koi track nahi mila. Dusra song name ya YouTube URL try karo.");
    }
    if (result.loadType === "error") return interaction.editReply("YouTube search fail hua. Thodi der baad try karo.");
    if (result.loadType === "playlist") {
      await player.queue.add(result.tracks);
      if (!player.playing && !player.paused) await player.play();
      return interaction.editReply({ embeds: [embed("📚 Playlist Added", result.tracks.length + " tracks queue mein add hue.")], components: [controls(player)] });
    }
    const track = result.tracks[0];
    await player.queue.add(track);
    const alreadyPlaying = player.playing || player.paused;
    if (!alreadyPlaying) await player.play();
    const url = track.info && track.info.uri || "https://www.youtube.com/";
    return interaction.editReply({
      embeds: [embed(alreadyPlaying ? "➕ Added to Queue" : "🎶 Starting Playback", "**[" + title(track) + "](" + url + ")**")],
      components: [controls(player)]
    });
  } catch (err) {
    console.error("[PLAY]", err);
    return interaction.editReply("Track load nahi hua. Lavalink node aur YouTube plugin connection check karo.");
  }
}
async function buttonCommand(interaction) {
  const action = interaction.customId.split(":")[1];
  const player = playerOf(interaction.guildId);
  if (!player) return interaction.reply({ content: "Music session active nahi hai.", ephemeral: true });
  const memberVoice = interaction.member && interaction.member.voice && interaction.member.voice.channel;
  if (!memberVoice || memberVoice.id !== player.voiceChannelId) {
    return interaction.reply({ content: "Controls use karne ke liye bot ke same voice channel mein hona zaroori hai.", ephemeral: true });
  }
  try {
    if (action === "pause") {
      if (player.paused) await player.resume(); else await player.pause();
      return interaction.update({ components: [controls(player)] });
    }
    if (action === "skip") {
      await player.skip();
      return interaction.reply({ content: "⏭️ Track skipped.", ephemeral: true });
    }
    if (action === "stop") {
      await player.stopPlaying(true, false);
      await player.destroy();
      return interaction.reply({ content: "⏹️ Playback stopped and queue cleared.", ephemeral: true });
    }
    if (action === "queue") return queueReply(interaction, player);
  } catch (err) {
    console.error("[BUTTON]", err);
    return interaction.reply({ content: "Action complete nahi ho paya. Dobara try karo.", ephemeral: true });
  }
}

client.on("raw", data => client.lavalink.sendRawData(data));
client.once("ready", async () => {
  console.log("[BOT] Logged in as " + client.user.tag);
  client.lavalink.init({ ...client.user });
  try { await registerCommands(); }
  catch (err) { console.error("[COMMANDS] Registration failed:", err); }
});
client.lavalink.nodeManager.on("connect", node => console.log("[LAVALINK] Connected: " + node.id));
client.lavalink.nodeManager.on("reconnecting", node => console.warn("[LAVALINK] Reconnecting: " + node.id));
client.lavalink.nodeManager.on("disconnect", (node, reason) => console.warn("[LAVALINK] Disconnected: " + node.id, reason || ""));
client.lavalink.nodeManager.on("error", (node, err) => console.error("[LAVALINK] Node error:", err && err.message || err));
client.lavalink.on("trackStart", async (player, track) => {
  const channel = client.channels.cache.get(player.textChannelId);
  if (channel && channel.isTextBased()) {
    try { await channel.send({ embeds: [nowPlayingEmbed(track)], components: [controls(player)] }); }
    catch (err) { console.error("[NOW PLAYING]", err); }
  }
});
client.lavalink.on("trackError", (player, track, payload) => {
  console.error("[TRACK ERROR] " + title(track), payload && payload.exception && payload.exception.message || payload);
  const channel = client.channels.cache.get(player.textChannelId);
  if (channel && channel.isTextBased()) channel.send("⚠️ " + title(track) + " play nahi ho paya; next track try kiya jayega.").catch(() => {});
});
client.lavalink.on("trackStuck", (player, track, payload) => {
  console.error("[TRACK STUCK] " + title(track) + " | thresholdMs=" + (payload && payload.thresholdMs || "unknown"));
  const channel = client.channels.cache.get(player.textChannelId);
  if (channel && channel.isTextBased()) {
    channel.send("⚠️ Audio stream ruk gaya for **" + title(track) + "**. Agla track auto-skip hoga.").catch(() => {});
  }
});
client.lavalink.on("queueEnd", player => {
  const channel = client.channels.cache.get(player.textChannelId);
  if (channel && channel.isTextBased()) {
    channel.send({ embeds: [embed("Queue Finished", "Queue complete ho gayi. Naya song add karne ke liye /play use karo.")] }).catch(() => {});
  }
});

client.on("interactionCreate", async interaction => {
  try {
    if (interaction.isButton() && interaction.customId.startsWith("drk:")) return await buttonCommand(interaction);
    if (!interaction.isChatInputCommand()) return;
    const name = interaction.commandName;

    if (name === "join") return await joinCommand(interaction);
    if (name === "play") return await playCommand(interaction);
    if (name === "music-help") {
      return interaction.reply({
        embeds: [embed("🎧 DRK MUSIC Commands", [
          "/join — Join your current voice channel", "/play query — YouTube song search or URL", "/pause and /resume — Playback controls",
          "/skip, /stop, /leave — Manage playback", "/queue and /nowplaying — View music",
          "/volume amount — Volume 1 to 247", "/loop mode — Off, track, queue",
          "/shuffle — Shuffle upcoming tracks", "", "YouTube + YouTube Music only."
        ].join("\n"))],
        ephemeral: true
      });
    }
    if (name === "leave") {
      const player = playerOf(interaction.guildId);
      if (!player) return interaction.reply({ content: "Main kisi voice channel mein nahi hoon.", ephemeral: true });
      await player.destroy();
      return interaction.reply({ embeds: [embed("Disconnected", "DRK MUSIC voice channel se disconnect ho gaya.")] });
    }
    if (name === "queue") {
      const player = playerOf(interaction.guildId);
      if (!player) return interaction.reply({ content: "Queue empty hai.", ephemeral: true });
      return queueReply(interaction, player);
    }
    if (name === "nowplaying") {
      const player = playerOf(interaction.guildId);
      const track = player && player.queue && player.queue.current;
      if (!track) return interaction.reply({ content: "Abhi kuch play nahi ho raha.", ephemeral: true });
      return interaction.reply({ embeds: [nowPlayingEmbed(track)], components: [controls(player)] });
    }

    const player = requirePlayer(interaction);
    if (!player) return;
    if (name === "pause") {
      await player.pause();
      return interaction.reply({ content: "⏸️ Playback paused." });
    }
    if (name === "resume") {
      await player.resume();
      return interaction.reply({ content: "▶️ Playback resumed." });
    }
    if (name === "skip") {
      await player.skip();
      return interaction.reply({ content: "⏭️ Skipped current track." });
    }
    if (name === "stop") {
      await player.stopPlaying(true, false);
      await player.destroy();
      return interaction.reply({ content: "⏹️ Playback stopped and queue cleared." });
    }
    if (name === "volume") {
      const amount = interaction.options.getInteger("amount", true);
      await player.setVolume(amount, true);
      return interaction.reply({ content: "🔊 Volume set to " + amount + "%." });
    }
    if (name === "loop") {
      const mode = interaction.options.getString("mode", true);
      await player.setRepeatMode(mode);
      return interaction.reply({ content: "🔁 Repeat mode: " + mode + "." });
    }
    if (name === "shuffle") {
      const tracks = player.queue.tracks || [];
      if (tracks.length < 2) return interaction.reply({ content: "Shuffle ke liye kam se kam 2 upcoming tracks chahiye.", ephemeral: true });
      await player.queue.shuffle();
      return interaction.reply({ content: "🔀 " + tracks.length + " upcoming tracks shuffled." });
    }
  } catch (err) {
    console.error("[INTERACTION]", err);
    const msg = "Command complete nahi ho paya. Bot permissions aur Lavalink connection check karo.";
    if (interaction.deferred || interaction.replied) await interaction.followUp({ content: msg, ephemeral: true }).catch(() => {});
    else await interaction.reply({ content: msg, ephemeral: true }).catch(() => {});
  }
});

client.on("error", err => console.error("[DISCORD CLIENT]", err));
process.on("unhandledRejection", err => console.error("[UNHANDLED REJECTION]", err));
process.on("uncaughtException", err => {
  console.error("[UNCAUGHT EXCEPTION]", err);
  process.exit(1);
});

const server = http.createServer((req, res) => {
  if (req.url === "/" || req.url === "/health") {
    const connected = Boolean(client.lavalink.nodeManager.nodes && Array.from(client.lavalink.nodeManager.nodes.values()).some(n => n.connected));
    const status = client.isReady();
    res.writeHead(status ? 200 : 503, { "content-type": "application/json" });
    return res.end(JSON.stringify({ status: status ? "online" : "starting", botReady: status, lavalinkConnected: connected, bot: client.user ? client.user.tag : null }));
  }
  res.writeHead(404);
  res.end("Not found");
});
server.listen(Number(process.env.PORT || 3000), "0.0.0.0", () => console.log("[HTTP] Health endpoint listening."));

client.login(cfg.token);
