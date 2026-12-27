import { SlashCommandBuilder } from "discord.js";

export const commands = [
  new SlashCommandBuilder()
    .setName("play")
    .setDescription("Search YouTube or play a YouTube URL")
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
  new SlashCommandBuilder().setName("247").setDescription("Toggle 24/7 mode to keep the bot in the voice channel"),
  new SlashCommandBuilder()
    .setName("playlist")
    .setDescription("Play or queue all tracks from a YouTube playlist URL")
    .addStringOption((option) => option.setName("url").setDescription("YouTube playlist URL").setRequired(true))
].map((command) => command.toJSON());
