const {
  EmbedBuilder,
  MessageFlags,
  SlashCommandBuilder,
} = require('discord.js');
const music = require('../musicPlayer');

const commands = [
  new SlashCommandBuilder()
    .setName('play')
    .setDescription('Play an authorized, direct HTTPS audio stream')
    .addStringOption((option) =>
      option
        .setName('url')
        .setDescription('Direct audio URL on an allowed host')
        .setRequired(true)
        .setMaxLength(2048),
    ),
  new SlashCommandBuilder().setName('join').setDescription('Join your voice channel'),
  new SlashCommandBuilder().setName('pause').setDescription('Pause the current track'),
  new SlashCommandBuilder().setName('resume').setDescription('Resume playback'),
  new SlashCommandBuilder().setName('skip').setDescription('Skip the current track'),
  new SlashCommandBuilder().setName('stop').setDescription('Stop playback and clear the queue'),
  new SlashCommandBuilder().setName('queue').setDescription('Show the current track and queue'),
  new SlashCommandBuilder()
    .setName('remove')
    .setDescription('Remove a queued track by its position')
    .addIntegerOption((option) =>
      option
        .setName('position')
        .setDescription('Position in the upcoming queue')
        .setRequired(true)
        .setMinValue(1)
        .setMaxValue(100),
    ),
  new SlashCommandBuilder()
    .setName('loop')
    .setDescription('Turn track looping on or off')
    .addBooleanOption((option) =>
      option.setName('enabled').setDescription('Whether to loop the current track').setRequired(true),
    ),
  new SlashCommandBuilder()
    .setName('volume')
    .setDescription('Set playback volume')
    .addIntegerOption((option) =>
      option
        .setName('level')
        .setDescription('Volume from 0 to 200 percent')
        .setRequired(true)
        .setMinValue(0)
        .setMaxValue(200),
    ),
  new SlashCommandBuilder().setName('leave').setDescription('Leave voice and clear the queue'),
];

function queueEmbed(guildId) {
  const state = music.status(guildId);
  const current = state?.current;
  const upcoming = state?.tracks ?? [];
  const lines = upcoming.slice(0, 8).map((track, index) =>
    `**${index + 1}.** ${track.title.slice(0, 95)}`,
  );

  const embed = new EmbedBuilder()
    .setColor(state?.paused ? 0xf59e0b : current ? 0xe11d48 : 0x5865f2)
    .setTitle('Music queue')
    .setDescription(
      current
        ? `**${state.paused ? 'Paused' : 'Now playing'}:** ${current.title}`
        : 'Nothing is playing.',
    )
    .addFields(
      { name: 'Up next', value: lines.length ? lines.join('\n') : 'The queue is empty.' },
      {
        name: 'Player',
        value: `Volume **${state?.volume ?? 100}%** · Loop **${state?.loop ? 'On' : 'Off'}** · ${upcoming.length} queued`,
      },
    );

  if (current?.thumbnail) {
    embed.setThumbnail(current.thumbnail);
  }
  return embed;
}

async function rejectOutsideGuild(interaction) {
  if (interaction.guildId) return false;
  await interaction.reply({
    content: 'Music commands are only available inside a server.',
    flags: MessageFlags.Ephemeral,
  });
  return true;
}

async function handleCommand(interaction) {
  if (await rejectOutsideGuild(interaction)) return;

  const guildId = interaction.guildId;
  switch (interaction.commandName) {
    case 'play': {
      await interaction.deferReply();
      const result = await music.addTrack(interaction, interaction.options.getString('url', true));
      await interaction.editReply({
        content: result,
        embeds: [queueEmbed(guildId)],
        allowedMentions: { parse: [] },
      });
      return;
    }
    case 'join': {
      const result = await music.connect(interaction);
      await interaction.reply({ content: result, flags: MessageFlags.Ephemeral });
      return;
    }
    case 'pause': {
      const paused = music.pause(guildId);
      await interaction.reply({
        content: paused ? 'Playback paused.' : 'Nothing is playing.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    case 'resume': {
      const resumed = music.resume(guildId);
      await interaction.reply({
        content: resumed ? 'Playback resumed.' : 'Nothing is paused.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    case 'skip': {
      const skipped = music.skip(guildId);
      await interaction.reply({
        content: skipped ? 'Skipped the current track.' : 'There is nothing to skip.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    case 'stop': {
      music.stop(guildId);
      await interaction.reply({ content: 'Playback stopped and the queue was cleared.' });
      return;
    }
    case 'queue': {
      await interaction.reply({ embeds: [queueEmbed(guildId)], allowedMentions: { parse: [] } });
      return;
    }
    case 'remove': {
      const position = interaction.options.getInteger('position', true);
      const track = music.list(guildId)[position - 1];
      if (!track) {
        await interaction.reply({
          content: 'That queue position does not exist.',
          flags: MessageFlags.Ephemeral,
        });
        return;
      }
      const removed = music.removeTrackAt(guildId, position - 1);
      await interaction.reply({
        content: removed ? `Removed **${removed.title}** from the queue.` : 'That track is no longer queued.',
        flags: MessageFlags.Ephemeral,
        allowedMentions: { parse: [] },
      });
      return;
    }
    case 'loop': {
      const enabled = interaction.options.getBoolean('enabled', true);
      music.setLoop(guildId, enabled);
      await interaction.reply({
        content: `Track loop ${enabled ? 'enabled' : 'disabled'}.`,
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    case 'volume': {
      const level = interaction.options.getInteger('level', true);
      const volume = music.setVolume(guildId, level);
      await interaction.reply({
        content: `Volume set to ${volume}%.`,
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    case 'leave': {
      const left = music.leave(guildId);
      await interaction.reply({
        content: left ? 'Left voice and cleared the queue.' : 'The bot is not connected.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    default:
      return;
  }
}

module.exports = { commands, handleCommand };
