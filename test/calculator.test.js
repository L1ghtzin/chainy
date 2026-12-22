import test from 'node:test';
import assert from 'node:assert/strict';
import {calculate, convert} from '../src/funcs/utils/calculator.js';
test('precedence and arguments', () => {
 for (const [expr, expected] of [['2+2*5','12'],['-2^2','-4'],['2^-2','0.25'],['pow(2,3)','8']]) assert.equal(calculate(expr).result,expected);
});
test('invalid expressions', () => {
 for (const expr of ['1.2.3','1e','constructor()','1/0','process.exit()']) assert.equal(calculate(expr).success,false);
});
test('conversion', () => {assert.equal(convert(2,'m','cm').result,200); assert.equal(convert('invalid','m','cm').success,false);});
