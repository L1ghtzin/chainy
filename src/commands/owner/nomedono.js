import { updateConfigFields } from '../../utils/database.js';

export default {
  name: "nomedono",
  description: "Altera o nome global do dono",
  commands: ["nomedono", "nome-dono"],
  usage: `${global.prefixo}nomedono <novo_nome>`,
  handle: async ({
    reply,
    q,
    prefix,
    command,
    MESSAGES
  }) => {
    try {
      if (!q) return reply(MESSAGES.owner.nomedono.missingName(prefix, command));
      
      await updateConfigFields({ nomedono: q });
      
      await reply(MESSAGES.owner.nomedono.success(q));
      
    } catch (e) {
      console.error(e);
      await reply(MESSAGES.error.general);
    }
  }
};
