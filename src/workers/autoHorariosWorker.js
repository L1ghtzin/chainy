import db from '../utils/database/io.js';
import { createRequire } from 'module';
import { MESSAGES } from '../utils/messages.js';
import { AUTO_HORARIOS_FILE } from '../utils/paths.js';

// Carrega lista de jogos a partir do JSON estático (separado do código)
const require = createRequire(import.meta.url);
const FORTUNE_GAMES = require('../funcs/json/autoHorariosGames.json');

let currentBot = null;
let intervalStarted = false;
let lastSentHour = null;

export const startAutoHorariosWorker = (bot) => {
  if (bot) currentBot = bot;
  if (intervalStarted) return;
  intervalStarted = true;

  try {
    setInterval(async () => {
      try {
        if (!currentBot) return;
        const now = new Date();
        const currentBrazilTime = new Date(now.toLocaleString('en-US', { timeZone: 'America/Sao_Paulo' }));
        const hourKey = `${currentBrazilTime.getFullYear()}-${currentBrazilTime.getMonth()}-${currentBrazilTime.getDate()}-${currentBrazilTime.getHours()}`;

        // O worker pode iniciar em qualquer segundo do minuto. Um intervalo
        // de 10s garante que a janela do minuto :00 seja observada sem
        // duplicar o envio.
        if (currentBrazilTime.getMinutes() !== 0 || lastSentHour === hourKey) return;
        
        if (!db.existsSync(AUTO_HORARIOS_FILE)) return;
        
        const autoSchedules = await db.readAsync(AUTO_HORARIOS_FILE, {});
        let eligibleGroups = 0;
        let successfulSends = 0;
        const sentAtByGroup = new Map();
        const disabledGroups = new Set();
        
        for (const [chatId, config] of Object.entries(autoSchedules)) {
          if (!config.enabled) continue;
          if (!chatId.endsWith('@g.us')) continue;
          eligibleGroups++;
          
          try {
            let responseText = MESSAGES.workers.autoHorarios.header;
            responseText += MESSAGES.workers.autoHorarios.updated(
              currentBrazilTime.toLocaleDateString('pt-BR'),
              currentBrazilTime.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
            );
            
            FORTUNE_GAMES.forEach(game => {
              const todayHours = game.hours.map(baseHour => {
                const variation = Math.floor(Math.random() * 21) - 10;
                const totalMinutes = ((baseHour * 60 + variation) % (24 * 60) + (24 * 60)) % (24 * 60);
                const displayHour = Math.floor(totalMinutes / 60);
                const finalMinutes = totalMinutes % 60;
                return `${displayHour.toString().padStart(2, '0')}:${finalMinutes.toString().padStart(2, '0')}`;
              });
              
              responseText += `${game.name}\n`;
              responseText += `🕐 ${todayHours.join(' • ')}\n\n`;
            });
            
            if (config.link) {
              responseText += MESSAGES.workers.autoHorarios.linkHeader;
              responseText += `${config.link}\n\n`;
            }
            
            responseText += MESSAGES.workers.autoHorarios.warnings;
            responseText += MESSAGES.workers.autoHorarios.footer;
            
            await currentBot.sendMessage(chatId, { text: responseText });
            successfulSends++;
            
            sentAtByGroup.set(chatId, Date.now());
            
          } catch (e) {
            console.error(`Erro ao enviar auto horários para ${chatId}:`, e.message || e);
            if (e && (e.message === 'item-not-found' || e.data === 404)) {
              console.log(`[AutoHorarios] 🗑️ Desativando horários para grupo que não existe mais: ${chatId}`);
              config.enabled = false;
              disabledGroups.add(chatId);
            }
          }
        }
        
        if (!db.existsSync(AUTO_HORARIOS_FILE)) return;
        // Preserve alterações administrativas feitas enquanto os envios
        // aguardavam o WhatsApp; apenas os campos deste ciclo são mesclados.
        const latestSchedules = await db.readAsync(AUTO_HORARIOS_FILE, {});
        for (const [chatId, sentAt] of sentAtByGroup) {
          if (latestSchedules[chatId]) latestSchedules[chatId].lastSent = sentAt;
        }
        for (const chatId of disabledGroups) {
          if (latestSchedules[chatId]) latestSchedules[chatId].enabled = false;
        }
        const persisted = await db.queue(AUTO_HORARIOS_FILE, latestSchedules);
        // Se todos os envios falharam, tente novamente na próxima passagem
        // deste mesmo minuto em vez de perder a hora inteira.
        if (persisted && (eligibleGroups === 0 || successfulSends > 0)) lastSentHour = hourKey;
        
      } catch (err) {
        console.error('Erro no auto horários worker:', err);
      }
    }, 10 * 1000);
    
  } catch (e) {
    console.error('Erro ao iniciar auto horários worker:', e);
  }
};
