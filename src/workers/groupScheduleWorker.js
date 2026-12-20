import fs from 'fs';
import cron from 'node-cron';
import pathz from 'path';
import db from '../utils/database/io.js';
import { GRUPOS_DIR } from '../utils/paths.js';
import { normalizeScheduleTime, getTodayStr, recordScheduleRun } from '../utils/timeHelpers.js';
import { ensureDirectoryExists } from '../utils/helpers.js';
import { MESSAGES } from '../utils/messages.js';
import config from '../config.js';

const isDebug = config.debug === true || process.env.CHAINY_DEBUG === '1' || process.env.NAZUNA_DEBUG === '1';

const gpCronJobs = {};

let currentBot = null;
let schedulesLoaded = false;

export const unscheduleGroupJob = (groupId, type) => {
  const key = `${groupId}:${type}`;
  const j = gpCronJobs[key];
  if (j && typeof j.stop === 'function') {
    try { j.stop(); } catch (e) { console.error('Error stopping task:', e); }
  }
  delete gpCronJobs[key];
};

export const scheduleGroupJob = (groupId, type, timeStr, bot) => {
  if (bot) currentBot = bot;
  const activeBot = bot || currentBot;
  if (!groupId || !timeStr) return;
  const normalized = normalizeScheduleTime(timeStr);
  if (!normalized) return;
  const [hh, mm] = normalized.split(':');
  if (typeof hh === 'undefined' || typeof mm === 'undefined') return;
  const key = `${groupId}:${type}`;
  unscheduleGroupJob(groupId, type);

  const cronExpr = `${parseInt(mm, 10)} ${parseInt(hh, 10)} * * *`;
  try {
    const task = cron.schedule(cronExpr, async () => {
      try {
        const sockToUse = currentBot || activeBot;
        if (!sockToUse) return;

        const filePath = pathz.join(GRUPOS_DIR, `${groupId}.json`);
        if (!db.existsSync(filePath)) {
          unscheduleGroupJob(groupId, type);
          return;
        }

        let actionSucceeded = false;

        if (type === 'open') {
          try {
            await sockToUse.groupSettingUpdate(groupId, 'not_announcement');
            await sockToUse.sendMessage(groupId, { text: MESSAGES.workers.schedule.groupOpened });
            actionSucceeded = true;
            console.log(`[Cron] ✅ Grupo ABERTO automaticamente: ${groupId.substring(0, 15)}... às ${normalized}`);
          } catch (e) {
            console.error(`[Cron Error] open ${groupId}:`, e.message || e);
            if (e && (e.message === 'item-not-found' || e.data === 404)) {
              console.log(`[Cron] 🗑️ Removendo agendamento (${type}) para grupo que não existe mais: ${groupId}`);
              unscheduleGroupJob(groupId, type);
            }
          }
        } else {
          try {
            await sockToUse.groupSettingUpdate(groupId, 'announcement');
            await sockToUse.sendMessage(groupId, { text: MESSAGES.workers.schedule.groupClosed });
            actionSucceeded = true;
            console.log(`[Cron] ✅ Grupo FECHADO automaticamente: ${groupId.substring(0, 15)}... às ${normalized}`);
          } catch (e) {
            console.error(`[Cron Error] close ${groupId}:`, e.message || e);
            if (e && (e.message === 'item-not-found' || e.data === 404)) {
              console.log(`[Cron] 🗑️ Removendo agendamento (${type}) para grupo que não existe mais: ${groupId}`);
              unscheduleGroupJob(groupId, type);
            }
          }
        }

        if (!actionSucceeded) return;

        // Releia o snapshot mais recente para não sobrescrever uma alteração
        // feita no grupo enquanto o WhatsApp processava a ação agendada.
        const latestData = await db.readAsync(filePath, {});
        latestData.schedule = latestData.schedule || {};
        recordScheduleRun(latestData.schedule, type, getTodayStr(), normalized);
        await db.queue(filePath, latestData);
      } catch (e) {
        console.error('[Cron] Unexpected error in scheduled job:', e);
      }
    }, { timezone: 'America/Sao_Paulo' });

    gpCronJobs[key] = task;
  } catch (e) {
    console.error('[Cron] Failed to schedule job', cronExpr, e);
  }
};

const loadAllGroupSchedules = async (bot) => {
  try {
    if (!ensureDirectoryExists(GRUPOS_DIR)) return;
    const files = await fs.promises.readdir(GRUPOS_DIR);
    const jsonFiles = files.filter(f => f.endsWith('.json'));
    let loadedCount = 0;
    
    await Promise.all(jsonFiles.map(async (f) => {
      const groupId = f.replace(/\.json$/, '');
      if (!groupId.endsWith('@g.us')) return;
      const filePath = pathz.join(GRUPOS_DIR, f);
      const data = await db.readAsync(filePath, {});
      const schedule = data.schedule && typeof data.schedule === 'object' ? data.schedule : {};
      if (schedule.openTime) {
        scheduleGroupJob(groupId, 'open', schedule.openTime, bot);
        if (isDebug) {
          console.log(`[Cron] ✅ Agendamento ABRIR carregado: Grupo ${groupId.substring(0, 15)}... às ${schedule.openTime}`);
        }
        loadedCount++;
      }
      if (schedule.closeTime) {
        scheduleGroupJob(groupId, 'close', schedule.closeTime, bot);
        if (isDebug) {
          console.log(`[Cron] ✅ Agendamento FECHAR carregado: Grupo ${groupId.substring(0, 15)}... às ${schedule.closeTime}`);
        }
        loadedCount++;
      }
    }));
    if (loadedCount > 0 && isDebug) {
      console.log(`[Cron] 📅 Total de ${loadedCount} agendamento(s) carregado(s) com sucesso`);
    }
  } catch (e) {
    console.error('[Cron] Failed to load group schedules:', e);
  }
};

export const startGpScheduleWorker = (bot) => {
  if (bot) currentBot = bot;
  if (schedulesLoaded) return;
  schedulesLoaded = true;

  try {
    loadAllGroupSchedules(bot);
  } catch (e) {
    console.error('[Cron] startGpScheduleWorker error:', e);
  }
};

