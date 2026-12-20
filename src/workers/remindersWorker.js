import { loadReminders, saveReminders } from '../utils/database.js';

let currentBot = null;
let intervalStarted = false;
let processing = false;

export const startRemindersWorker = (bot) => {
  if (bot) currentBot = bot;
  if (intervalStarted) return;
  intervalStarted = true;

  try {
    setInterval(async () => {
      if (processing) return;
      processing = true;
      try {
        if (!currentBot) return;
        const list = loadReminders();
        if (!Array.isArray(list) || list.length === 0) return;
        const now = Date.now();
        const sentUpdates = new Map();
        for (const r of list) {
          if (!r || r.status === 'sent') continue;
          if (typeof r.at !== 'number') continue;
          if (r.at <= now) {
            const textMsg = `⏰ Lembrete${r.createdByName ? ` de ${r.createdByName}` : ''}: ${r.message}`;
            try {
              if (r.chatId && String(r.chatId).endsWith('@g.us')) {
                await currentBot.sendMessage(r.chatId, { text: textMsg, mentions: r.userId ? [r.userId] : [] });
              } else {
                const dest = r.chatId || r.userId;
                if (dest) await currentBot.sendMessage(dest, { text: textMsg });
              }
              sentUpdates.set(r.id, new Date().toISOString());
            } catch (e) {
              console.warn("Failed to send reminder:", e);
            }
          }
        }
        if (sentUpdates.size > 0) {
          // O envio é assíncrono. Releia antes de salvar para preservar
          // lembretes criados/removidos enquanto aguardávamos o WhatsApp.
          const latestList = loadReminders();
          for (const reminder of latestList) {
            const sentAt = sentUpdates.get(reminder?.id);
            if (sentAt) {
              reminder.status = 'sent';
              reminder.sentAt = sentAt;
            }
          }
          saveReminders(latestList);
        }
      } catch (err) {
        console.error("Reminder worker error:", err);
      } finally {
        processing = false;
      }
    }, 30 * 1000);
  } catch (e) {
    console.error("Start reminder worker error:", e);
  }
};

