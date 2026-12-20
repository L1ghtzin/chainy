import cron from 'node-cron';
import { loadDonoDivulgacao, saveDonoDivulgacao } from '../utils/database.js';
import { isGroupId } from '../utils/helpers.js';
import { normalizeScheduleTime, getTodayStr, hasRunForScheduleToday } from '../utils/timeHelpers.js';

let currentBot = null;
let workerStarted = false;
let donoDivulgacaoCronJob = null;

const unscheduleDonoDivulgacaoJob = () => {
  if (donoDivulgacaoCronJob && typeof donoDivulgacaoCronJob.stop === 'function') {
    try { donoDivulgacaoCronJob.stop(); } catch (e) { console.error('Error stopping donoDivulgacaoCronJob:', e); }
  }
  donoDivulgacaoCronJob = null;
};

export const runDonoDivulgacaoSend = async (bot, messageText, source = 'manual') => {
  const sockToUse = bot || currentBot;
  if (!sockToUse) {
    return { success: false, message: '❌ Conexão não disponível para divulgação.' };
  }
  const config = loadDonoDivulgacao();
  const groups = Array.isArray(config.groups) ? config.groups : [];
  const text = (messageText || config.message || '').trim();

  if (!text) {
    return { success: false, message: '❌ Nenhuma mensagem configurada para divulgar.' };
  }
  if (groups.length === 0) {
    return { success: false, message: '❌ Nenhum grupo registrado para divulgação.' };
  }

  let sent = 0;
  let failed = 0;

  for (const groupId of groups) {
    if (!isGroupId(groupId)) {
      failed++;
      continue;
    }
    try {
      await sockToUse.sendMessage(groupId, { text });
      sent++;
    } catch (e) {
      failed++;
    }
  }

  if (sent === 0) {
    return { success: false, sent, failed, message: '❌ Nenhum grupo recebeu a divulgação.' };
  }

  // Preserve alterações de grupos/mensagem/horário feitas durante os envios.
  const latestConfig = loadDonoDivulgacao();
  latestConfig.stats = latestConfig.stats || { totalSent: 0, lastManual: null, lastAuto: null };
  latestConfig.stats.totalSent = (latestConfig.stats.totalSent || 0) + sent;
  if (source === 'auto') {
    latestConfig.stats.lastAuto = new Date().toISOString();
  } else {
    latestConfig.stats.lastManual = new Date().toISOString();
  }

  saveDonoDivulgacao(latestConfig);

  return { success: true, sent, failed };
};

const scheduleDonoDivulgacaoJob = (timeStr, bot) => {
  if (bot) currentBot = bot;
  const normalized = normalizeScheduleTime(timeStr);
  if (!normalized) return false;
  const [hh, mm] = normalized.split(':');
  if (typeof hh === 'undefined' || typeof mm === 'undefined') return false;

  unscheduleDonoDivulgacaoJob();

  const cronExpr = `${parseInt(mm, 10)} ${parseInt(hh, 10)} * * *`;
  try {
    const task = cron.schedule(cronExpr, async () => {
      try {
        const config = loadDonoDivulgacao();
        const schedule = config.schedule || {};

        if (!schedule.enabled || !schedule.time) return;
        const targetTime = normalizeScheduleTime(schedule.time);
        if (!targetTime) return;

        const today = getTodayStr();
        if (hasRunForScheduleToday(schedule.lastRun, today, targetTime)) return;

        const result = await runDonoDivulgacaoSend(currentBot, null, 'auto');
        if (result.success) {
          const latestConfig = loadDonoDivulgacao();
          const latestSchedule = latestConfig.schedule || {};
          latestSchedule.lastRun = { date: today, time: targetTime };
          latestConfig.schedule = latestSchedule;
          saveDonoDivulgacao(latestConfig);
        }
      } catch (e) {
        console.error('[DivDono] Erro no agendamento:', e);
      }
    }, { timezone: 'America/Sao_Paulo' });

    task.start();
    donoDivulgacaoCronJob = task;
    return true;
  } catch (e) {
    console.error('[DivDono] Falha ao agendar job', cronExpr, e);
    return false;
  }
};

export const startDonoDivulgacaoWorker = (bot) => {
  if (bot) currentBot = bot;
  if (workerStarted) return;
  workerStarted = true;

  try {
    refreshDonoDivulgacaoSchedule(bot);
  } catch (e) {
    console.error('[DivDono] Erro ao iniciar worker:', e);
  }
};

export const refreshDonoDivulgacaoSchedule = (bot) => {
  if (bot) currentBot = bot;
  const config = loadDonoDivulgacao();
  unscheduleDonoDivulgacaoJob();
  if (config.schedule?.enabled && config.schedule?.time) {
    return scheduleDonoDivulgacaoJob(config.schedule.time, bot);
  }
  return false;
};

