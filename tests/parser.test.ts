import assert from 'node:assert/strict';
import test from 'node:test';
import { parseAmountToken, parseExpenseInput } from '../src/parser.ts';

test('parses common Vietnamese shorthand inputs', () => {
  const cf = parseExpenseInput('45k cf');
  assert.ok(cf);
  assert.equal(cf.amount, 45_000);
  assert.equal(cf.categoryId, 'cafe');
  assert.equal(cf.note, 'cf');
  assert.equal(cf.assumedThousands, false);

  const gas = parseExpenseInput('120k xăng');
  assert.ok(gas);
  assert.equal(gas.amount, 120_000);
  assert.equal(gas.categoryId, 'transport');
  assert.equal(gas.note, 'xăng');

  const reversed = parseExpenseInput('cf 45k');
  assert.ok(reversed);
  assert.equal(reversed.amount, 45_000);
  assert.equal(reversed.categoryId, 'cafe');
  assert.equal(reversed.note, 'cf');
});

test('parses million, decimal, compound, and dotted VND formats', () => {
  const rent1 = parseExpenseInput('2tr5 tiền nhà');
  assert.ok(rent1);
  assert.equal(rent1.amount, 2_500_000);
  assert.equal(rent1.categoryId, 'bills');
  assert.equal(rent1.note, 'tiền nhà');

  const rent2 = parseExpenseInput('2.5tr tiền nhà');
  assert.ok(rent2);
  assert.equal(rent2.amount, 2_500_000);
  assert.equal(rent2.categoryId, 'bills');

  const bunBo = parseExpenseInput('35k5 bún bò');
  assert.ok(bunBo);
  assert.equal(bunBo.amount, 35_500);
  assert.equal(bunBo.categoryId, 'food');

  const pho = parseExpenseInput('35,5k phở');
  assert.ok(pho);
  assert.equal(pho.amount, 35_500);
  assert.equal(pho.categoryId, 'food');

  const market = parseExpenseInput('150.000 siêu thị');
  assert.ok(market);
  assert.equal(market.amount, 150_000);
  assert.equal(market.categoryId, 'shopping');

  const compound = parseExpenseInput('30k+15k bún trà đá');
  assert.ok(compound);
  assert.equal(compound.amount, 45_000);
  assert.equal(compound.categoryId, 'food');
});

test('handles bare numbers as thousands and explicit currency suffix as literal', () => {
  const lunch = parseExpenseInput('45 cơm trưa');
  assert.ok(lunch);
  assert.equal(lunch.amount, 45_000);
  assert.equal(lunch.assumedThousands, true);
  assert.equal(lunch.categoryId, 'food');

  const parking = parseExpenseInput('500đ gửi xe');
  assert.ok(parking);
  assert.equal(parking.amount, 500);
  assert.equal(parking.assumedThousands, false);
  assert.equal(parking.categoryId, 'transport');

  const largeBare = parseAmountToken('150000');
  assert.ok(largeBare);
  assert.equal(largeBare.value, 150_000);
  assert.equal(largeBare.assumedThousands, false);
});

test('matches diacritic-insensitive, multi-word precedence, and custom keywords', () => {
  assert.equal(parseExpenseInput('40k ca phe')?.categoryId, 'cafe');
  assert.equal(parseExpenseInput('40k cà phê')?.categoryId, 'cafe');
  assert.equal(parseExpenseInput('80k do xang')?.categoryId, 'transport');
  assert.equal(parseExpenseInput('80k đổ xăng')?.categoryId, 'transport');

  // "tra sua" (cafe) must take precedence over "tra" (food)
  assert.equal(parseExpenseInput('35k trà sữa')?.categoryId, 'cafe');
  assert.equal(parseExpenseInput('50k xanh sm')?.categoryId, 'transport');

  // Custom learned keyword overrides built-in fallback
  const custom = parseExpenseInput('65k boba nhà làm', { 'boba nha lam': 'cafe' });
  assert.ok(custom);
  assert.equal(custom.categoryId, 'cafe');
  assert.equal(custom.matchedKeyword, 'boba nha lam');
});

test('handles amount-only and invalid inputs', () => {
  const amountOnly = parseExpenseInput('45k');
  assert.ok(amountOnly);
  assert.equal(amountOnly.amount, 45_000);
  assert.equal(amountOnly.categoryId, 'other');
  assert.equal(amountOnly.note, '');

  assert.equal(parseExpenseInput('cf'), null);
  assert.equal(parseExpenseInput('   '), null);
  assert.equal(parseExpenseInput('0k cf'), null);
});
