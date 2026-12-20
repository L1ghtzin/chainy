import { updateConfigFields } from '../../utils/database.js';

export default {
  name: "numerodono",
  description: "Altera o número do dono do bot",
  commands: ["numerodono", "numero-dono"],
  usage: `${global.prefixo}numerodono <novo_numero>`,
  handle: async ({
    reply,
    q,
    prefix,
    command,
    MESSAGES
  }) => {
    try {
      if (!q) return reply(MESSAGES.owner.numerodono.missingParams(prefix, command));
      
      await updateConfigFields({ numerodono: q });
      
      await reply(MESSAGES.owner.numerodono.success(q));
    } catch (e) {
      console.error(e);
      await reply(MESSAGES.error.general);
    }
  }
};
