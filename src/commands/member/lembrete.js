import crypto from 'crypto';
import { loadReminders, saveReminders } from '../../utils/database.js';
import { getTimeZoneDateParts, zonedDateTimeToTimestamp } from '../../utils/timeHelpers.js';

const BRAZIL_TIMEZONE = 'America/Sao_Paulo';
const tzFormat = (date) => new Date(date).toLocaleString('pt-BR', { timeZone: BRAZIL_TIMEZONE });

const parseAbsoluteDateTime = (str) => {
  if (!str) return null;
  const cleaned = str.toLowerCase().replace(/\s+às\s+/g, ' ').replace(/\s+as\s+/g, ' ').trim();
  let m = cleaned.match(/\b(\d{1,2})[\/](\d{1,2})(?:[\/](\d{2,4}))?\s+(\d{1,2}):(\d{2})\b/);
  if (m) {
    let [ , d, mo, y, h, mi ] = m;
    d = parseInt(d); mo = parseInt(mo); h = parseInt(h); mi = parseInt(mi);
    y = y ? parseInt(y) : getTimeZoneDateParts(Date.now(), BRAZIL_TIMEZONE).year;
    if (y < 100) y += 2000;
    const timestamp = zonedDateTimeToTimestamp(y, mo, d, h, mi, 0, BRAZIL_TIMEZONE);
    if (!Number.isNaN(timestamp)) return timestamp;
  }
  m = cleaned.match(/\b(\d{1,2}):(\d{2})\s+(\d{1,2})[\/](\d{1,2})(?:[\/](\d{2,4}))?\b/);
  if (m) {
    let [ , h, mi, d, mo, y ] = m;
    d = parseInt(d); mo = parseInt(mo); h = parseInt(h); mi = parseInt(mi);
    y = y ? parseInt(y) : getTimeZoneDateParts(Date.now(), BRAZIL_TIMEZONE).year;
    if (y < 100) y += 2000;
    const timestamp = zonedDateTimeToTimestamp(y, mo, d, h, mi, 0, BRAZIL_TIMEZONE);
    if (!Number.isNaN(timestamp)) return timestamp;
  }
  m = cleaned.match(/\bhoje\b\s*(\d{1,2}):(\d{2})/);
  if (m) {
    const now = getTimeZoneDateParts(Date.now(), BRAZIL_TIMEZONE);
    const h = parseInt(m[1]); const mi = parseInt(m[2]);
    return zonedDateTimeToTimestamp(now.year, now.month, now.day, h, mi, 0, BRAZIL_TIMEZONE);
  }
  m = cleaned.match(/\bamanh[ãa]\b\s*(\d{1,2}):(\d{2})/);
  if (m) {
    const now = getTimeZoneDateParts(Date.now(), BRAZIL_TIMEZONE);
    const h = parseInt(m[1]); const mi = parseInt(m[2]);
    const nextDate = new Date(Date.UTC(now.year, now.month - 1, now.day + 1));
    return zonedDateTimeToTimestamp(nextDate.getUTCFullYear(), nextDate.getUTCMonth() + 1, nextDate.getUTCDate(), h, mi, 0, BRAZIL_TIMEZONE);
  }
  return null;
};

const parseRelative = (str) => {
  if (!str) return null;
  const m = str.toLowerCase().match(/\bem\s+(\d{1,5})\s*(m|min|mins|minutos?|h|hora?s?|d|dias?)\b/);
  if (!m) return null;
  const n = parseInt(m[1]);
  const unit = m[2];
  let ms = 0;
  if (/^m(in|ins|inutos?)?$/.test(unit)) ms = n * 60 * 1000;
  else if (/^h|hora/.test(unit)) ms = n * 60 * 60 * 1000;
  else if (/^d|dia/.test(unit)) ms = n * 24 * 60 * 60 * 1000;
  else return null;
  return Date.now() + ms;
};

const parseReminderInput = (text) => {
  if (!text) return null;
  const relTs = parseRelative(text);
  if (relTs) {
    const after = text.toLowerCase().replace(/\bem\s+\d{1,5}\s*(m|min|mins|minutos?|h|hora?s?|d|dias?)\b\s*/,'');
    const msg = after.trim();
    return { at: relTs, message: msg || 'Seu lembrete!' };
  }
  let m = text.toLowerCase().replace(/\s+às\s+/g, ' ').match(/(\d{1,2}[\/]\d{1,2}(?:[\/]\d{2,4})?\s+\d{1,2}:\d{2})/);
  if (!m) m = text.toLowerCase().match(/(\d{1,2}:\d{2}\s+\d{1,2}[\/]\d{1,2}(?:[\/]\d{2,4})?)/);
  if (!m) {
    let hm = text.toLowerCase().match(/(hoje\s*\d{1,2}:\d{2}|amanh[ãa]\s*\d{1,2}:\d{2})/);
    if (hm) {
      const ts = parseAbsoluteDateTime(hm[1]);
      const msg = text.toLowerCase().replace(hm[1], '').replace(/\s+às\s+/g, ' ').trim();
      if (ts) return { at: ts, message: msg || 'Seu lembrete!' };
    }
    return null;
  }
  const whenStr = m[1];
  const ts = parseAbsoluteDateTime(whenStr);
  if (!ts) return null;
  const msg = text.toLowerCase().replace(whenStr, '').replace(/\s+às\s+/g, ' ').trim();
  return { at: ts, message: msg || 'Seu lembrete!' };
};

export default {
  name: "lembrete",
  description: "Agenda lembretes para serem enviados no futuro",
  commands: ["lembrete", "lembrar", "meuslembretes", "listalembretes", "apagalembrete", "removerlembrete"],
  usage: `${global.prefix}lembrete em 10m tomar remédio`,
  handle: async ({ 
    reply,
    q,
    sender,
    from,
    pushname,
    prefix,
    command,
    MESSAGES
  }) => {
    const sub = command.toLowerCase();

    // ADICIONAR LEMBRETE
    if (['lembrete', 'lembrar'].includes(sub)) {
      if (!q) return reply(MESSAGES.member.lembrete.usageAdd(prefix));
      const parsed = parseReminderInput(q);
      if (!parsed) return reply(MESSAGES.member.lembrete.invalidDate);
      const { at, message } = parsed;
      const minDelay = 10 * 1000;
      if (at - Date.now() < minDelay) return reply(MESSAGES.member.lembrete.tooSoon);
      
      const newReminder = {
        id: (() => {
          try {
            return crypto.randomBytes(6).toString('hex');
          } catch (error) {
            return Math.random().toString(16).substring(2, 14);
          }
        })(),
        userId: sender,
        chatId: from,
        createdByName: pushname || '',
        createdAt: new Date().toISOString(),
        at,
        message: message,
        status: 'pending'
      };

      const list = loadReminders();
      list.push(newReminder);
      saveReminders(list);
      await reply(MESSAGES.member.lembrete.addSuccess(tzFormat(at), message));
      return;
    }

    // LISTAR MEUS LEMBRETES
    if (['meuslembretes', 'listalembretes'].includes(sub)) {
      const allReminders = loadReminders();
      const list = allReminders.filter(r => r.userId === sender && r.status !== 'sent');
      if (!list.length) return reply(MESSAGES.member.lembrete.emptyList);
      const lines = list
        .sort((a,b)=>a.at-b.at)
        .map((r,i)=>`${i+1}. [${r.id.slice(0,6)}] ${tzFormat(r.at)} — ${r.message}`);
      await reply(MESSAGES.member.lembrete.listHeader + lines.join('\n'));
      return;
    }

    // APAGAR LEMBRETE
    if (['apagalembrete', 'removerlembrete'].includes(sub)) {
      const idArg = (q||'').trim();
      if (!idArg) return reply(MESSAGES.member.lembrete.usageRemove(prefix));
      
      let list = loadReminders();

      if (['tudo','todos','all'].includes(idArg.toLowerCase())) {
        const before = list.length;
        list = list.filter(r => !(r.userId === sender && r.status !== 'sent'));
        const removed = before - list.length;
        saveReminders(list);
        return reply(MESSAGES.member.lembrete.removedAll(removed));
      }

      const idx = list.findIndex(r => r.id.startsWith(idArg) && r.userId === sender && r.status !== 'sent');
      if (idx === -1) return reply(MESSAGES.member.lembrete.notFound);
      const removed = list.splice(idx,1)[0];
      saveReminders(list);
      await reply(MESSAGES.member.lembrete.removeSuccess(removed.message));
      return;
    }
  }
};
