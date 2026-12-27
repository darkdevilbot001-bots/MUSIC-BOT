import {
  Client,
  Events,
  GatewayIntentBits,
  MessageFlags
} from "discord.js";
import http from "node:http";
import musicPlayer from "./musicPlayer.cjs";
import { commands } from "./commands.js";
import { config, validateConfig } from "./config.js";

validateConfig();

if (process.env.PORT) {
  http.createServer((_request, response) => {
    response.writeHead(200, { "Content-Type": "text/plain" });
    response.end("Music bot is running.");
  }).listen(Number(process.env.PORT), "0.0.0.0", () => {
    console.log(`Health server listening on port ${process.env.PORT}`);
  });
}

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates]
});

async function handleCommand(interaction) {
  if (!interaction.isChatInputCommand()) return;
  if (!interaction.guild) {
    await interaction.reply({ content: "Music commands are only available in a server.", flags: MessageFlags.Ephemeral });
    return;
  }

  const guildId = interaction.guildId;
  const command = interaction.commandName;
  const ephemeral = { flags: MessageFlags.Ephemeral };

  switch (command) {
    case "play": {
      await interaction.deferReply(ephemeral);
      const result = await musicPlayer.addTrack(interaction, interaction.options.getString("query", true));
      await interaction.editReply(result);
      break;
    }
    case "join": {
      const result = await musicPlayer.connect(interaction);
      await interaction.reply({ content: result, ...ephemeral });
      break;
    }
    case "leave": {
      const left = musicPlayer.leave(guildId);
      await interaction.reply({ content: left ? "Left the voice channel and cleared the queue." : "I am not connected to a voice channel.", ...ephemeral });
      break;
    }
    case "pause": {
      const paused = musicPlayer.pause(guildId);
      await interaction.reply({ content: paused ? "Playback paused." : "Nothing is playing.", ...ephemeral });
      break;
    }
    case "resume": {
      const resumed = musicPlayer.resume(guildId);
      await interaction.reply({ content: resumed ? "Playback resumed." : "Playback is not paused.", ...ephemeral });
      break;
    }
    case "skip": {
      const skipped = musicPlayer.skip(guildId);
      await interaction.reply({ content: skipped ? "Skipped the current track." : "Nothing is queued to skip.", ...ephemeral });
      break;
    }
    case "stop": {
      const stopped = musicPlayer.stop(guildId);
      await interaction.reply({ content: stopped ? "Stopped playback and cleared the queue." : "Nothing is playing.", ...ephemeral });
      break;
    }
    case "volume": {
      const volume = musicPlayer.setVolume(guildId, interaction.options.getInteger("level", true));
      await interaction.reply({ content: `Volume set to **${volume}%**.`, ...ephemeral });
      break;
    }
    case "loop": {
      const enabled = musicPlayer.setLoop(guildId, !musicPlayer.status(guildId)?.loop);
      await interaction.reply({ content: `Track loop ${enabled ? "enabled" : "disabled"}.`, ...ephemeral });
      break;
    }
    case "queue": {
      const tracks = musicPlayer.status(guildId)?.tracks ?? [];
      const content = tracks.length
        ? tracks.map((track, index) => `${index + 1}. ${track.title}`).join("\n").slice(0, 1900)
        : "The queue is empty.";
      await interaction.reply({ content, ...ephemeral });
      break;
    }
    case "nowplaying": {
      const state = musicPlayer.status(guildId);
      const current = state?.current;
      const content = current
        ? `**${current.title}**\n${current.url}\nQueue: ${state.tracks.length} · Volume: ${state.volume}% · Loop: ${state.loop ? "On" : "Off"} · Autoplay: ${state.autoplay ? "On" : "Off"}`
        : "Nothing is playing right now.";
      await interaction.reply({ content, ...ephemeral });
      break;
    }
    case "shuffle": {
      const count = musicPlayer.shuffle(guildId);
      const content = count
        ? `Shuffled **${count}** queued tracks.`
        : "Add at least two tracks before shuffling.";
      await interaction.reply({ content, ...ephemeral });
      break;
    }
    case "autoplay": {
      const enabled = musicPlayer.setAutoplay(guildId, !musicPlayer.status(guildId)?.autoplay);
      await interaction.reply({ content: `Internet Archive autoplay ${enabled ? "enabled" : "disabled"}.`, ...ephemeral });
      break;
    }
    default:
      await interaction.reply({ content: "Unknown music command.", ...ephemeral });
  }
}

client.on(Events.InteractionCreate, async (interaction) => {
  try {
    await handleCommand(interaction);
  } catch (error) {
    console.error(`Music command failed (${interaction.commandName || "interaction"}):`, error);
    const message = "The music command failed. Check the bot logs and Internet Archive availability.";
    if (interaction.deferred || interaction.replied) {
      await interaction.editReply(message).catch((replyError) => {
        console.error("Could not send music command error response:", replyError.message);
      });
    } else if (interaction.isRepliable()) {
      await interaction.reply({ content: message, flags: MessageFlags.Ephemeral }).catch((replyError) => {
        console.error("Could not send music command error response:", replyError.message);
      });
    }
  }
});

client.once(Events.ClientReady, async (readyClient) => {
  try {
    if (readyClient.guilds.cache.size) {
      await Promise.all(readyClient.guilds.cache.map((guild) => guild.commands.set(commands)));
      await readyClient.application.commands.set([]);
      console.log(`Synced slash commands to ${readyClient.guilds.cache.size} guild(s).`);
    } else {
      await readyClient.application.commands.set(commands);
      console.log("Synced global slash commands.");
    }
  } catch (error) {
    console.error("Could not sync slash commands:", error);
  }
  console.log(`Logged in as ${readyClient.user.tag}`);
});

client.on(Events.GuildCreate, async (guild) => {
  try {
    await guild.commands.set(commands);
    console.log(`Synced music commands to ${guild.name} (${guild.id}).`);
  } catch (error) {
    console.error(`Could not sync commands to guild ${guild.id}:`, error);
  }
});

client.on(Events.Error, (error) => console.error("Discord client error:", error));
console.log("Connecting to Discord...");
client.login(config.token).catch((error) => console.error("Discord login failed:", error));
