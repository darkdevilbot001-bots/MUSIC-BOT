import { SlashCommandBuilder } from "discord.js";

export const commands = [
  new SlashCommandBuilder()
    .setName("play")
    .setDescription("Play or queue a song")
    .addStringOption((option) => option.setName("query").setDescription("Song name or URL").setRequired(true)),
  new SlashCommandBuilder().setName("join").setDescription("Join your current voice channel"),
  new SlashCommandBuilder().setName("leave").setDescription("Leave the voice channel and clear the queue"),
  new SlashCommandBuilder().setName("pause").setDescription("Pause the current track"),
  new SlashCommandBuilder().setName("resume").setDescription("Resume the current track"),
  new SlashCommandBuilder().setName("skip").setDescription("Skip the current track"),
  new SlashCommandBuilder().setName("stop").setDescription("Stop playback without leaving the voice channel"),
  new SlashCommandBuilder()
    .setName("volume")
    .setDescription("Set playback volume")
    .addIntegerOption((option) => option.setName("level").setDescription("0 to 100").setMinValue(0).setMaxValue(100).setRequired(true)),
  new SlashCommandBuilder()
    .setName("seek")
    .setDescription("Jump to a timestamp in the current song (seconds)")
    .addIntegerOption((option) => option.setName("seconds").setDescription("Position in seconds").setMinValue(0).setRequired(true)),
  new SlashCommandBuilder().setName("loop").setDescription("Toggle repeat for the current track"),
  new SlashCommandBuilder().setName("queue").setDescription("Show the current queue"),
  new SlashCommandBuilder().setName("nowplaying").setDescription("Show the current track"),
  new SlashCommandBuilder().setName("shuffle").setDescription("Shuffle the queued tracks"),
  new SlashCommandBuilder().setName("autoplay").setDescription("Toggle automatic queue continuation"),
  new SlashCommandBuilder()
    .setName("bot")
    .setDescription("Customize the bot profile in this server only")
    .addSubcommand((sub) =>
      sub
        .setName("avatar")
        .setDescription("Change bot DP in this server (image or GIF)")
        .addAttachmentOption((opt) => opt.setName("file").setDescription("Upload an image or GIF"))
        .addStringOption((opt) => opt.setName("url").setDescription("Direct image or GIF URL"))
    )
    .addSubcommand((sub) =>
      sub
        .setName("banner")
        .setDescription("Change bot background/banner in this server (image or GIF)")
        .addAttachmentOption((opt) => opt.setName("file").setDescription("Upload an image or GIF"))
        .addStringOption((opt) => opt.setName("url").setDescription("Direct image or GIF URL"))
    )
    .addSubcommand((sub) =>
      sub
        .setName("name")
        .setDescription("Change bot nickname in this server")
        .addStringOption((opt) => opt.setName("text").setDescription("New bot name in this server (1-32 chars)").setMinLength(1).setMaxLength(32).setRequired(true))
    )
    .addSubcommand((sub) =>
      sub
        .setName("bio")
        .setDescription("Change bot bio in this server (supports emojis)")
        .addStringOption((opt) => opt.setName("text").setDescription("New bio with text & emojis (max 190 chars)").setMaxLength(190).setRequired(true))
    )
    .addSubcommand((sub) =>
      sub
        .setName("status")
        .setDescription("Change bot online status and activity")
        .addStringOption((opt) =>
          opt
            .setName("state")
            .setDescription("Online status")
            .setRequired(true)
            .addChoices(
              { name: "Online", value: "online" },
              { name: "Idle", value: "idle" },
              { name: "Do Not Disturb", value: "dnd" },
              { name: "Invisible", value: "invisible" }
            )
        )
        .addStringOption((opt) => opt.setName("text").setDescription("Activity status text"))
        .addStringOption((opt) =>
          opt
            .setName("type")
            .setDescription("Activity type")
            .addChoices(
              { name: "Listening", value: "Listening" },
              { name: "Playing", value: "Playing" },
              { name: "Watching", value: "Watching" },
              { name: "Competing", value: "Competing" }
            )
        )
    )
].map((command) => command.toJSON());
