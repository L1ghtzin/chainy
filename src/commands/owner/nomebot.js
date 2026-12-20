import { updateConfigFields } from '../../utils/database.js';

export default {
  name: "nomebot",
  description: "Altera o nome global do bot",
  commands: ["nomebot", "botname", "nome-bot"],
  usage: `${global.prefixo}nomebot <novo_nome>`,
  handle: async ({
    reply,
    q,
    prefix,
    command,
    MESSAGES
  }) => {
    try {
      if (!q) return reply(MESSAGES.owner.nomebot.missingName(prefix, command));
      
      await updateConfigFields({ nomebot: q });
      
      await reply(MESSAGES.owner.nomebot.success(q));
      
    } catch (e) {
      console.error(e);
      await reply(MESSAGES.error.general);
    }
  }
};
