import { calculate, convert } from '../../funcs/utils/calculator.js';

export default {
  name: 'calculadora',
  description: 'Calculadora científica ou conversor de unidades matemáticas simples',
  commands: ['calc', 'calcular', 'calculadora'],
  usage: `${global.prefix}calc <expressão>`,
  handle: async ({ reply, q, args, prefix, MESSAGES }) => {
    const messages = MESSAGES.member.calculadora;
    if (!q) return reply(messages.menu(prefix));

    if (['converter', 'convert'].includes(args[0]?.toLowerCase())) {
      const value = Number(args[1]?.replace(',', '.'));
      const from = args[2]?.toLowerCase();
      const to = args[3]?.toLowerCase();
      if (!Number.isFinite(value) || !from || !to) {
        return reply(messages.invalidFormat(prefix));
      }
      const conversion = convert(value, from, to);
      return reply(conversion.success
        ? messages.conversionResult(value, from, conversion.result, to)
        : messages.unsupportedConversion);
    }

    const calculation = calculate(q, prefix);
    return reply(calculation.success
      ? messages.calcResult(q, calculation.result)
      : messages.invalidMath);
  }
};
