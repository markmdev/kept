import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { pairs } from "../benchmark/load.js";
import { compare, counted, recount } from "../guard/facts.js";
import { check, guard } from "../guard/index.js";
import { beside, duty, lists } from "../guard/limits.js";

// measured.json is what the checks said of each rewrite when they were last measured, on 1 December 2026. The numbers
// the README gives were counted from those verdicts.
test("every rewrite of the labelled set gets the verdict it got when the checks were measured", () => {
  const measured = JSON.parse(readFileSync(new URL("measured.json", import.meta.url), "utf8"));
  let seen = 0;
  for (const { run, id, original, rewrite, sameLanguage } of pairs()) {
    const figures = compare(original, rewrite);
    const now = {
      lost: figures.lost, added: figures.added, fewer: recount(original, rewrite).fewer,
      beside: beside(original, rewrite), duty: sameLanguage ? duty(original, rewrite) : [], lists: lists(original, rewrite),
    };
    assert.deepEqual(now, measured[run][id], `${run} ${id}`);
    seen++;
  }
  assert.equal(seen, 1981);
});

test("a refused rewrite never reaches the page, and says why", () => {
  const page = [];
  const replace = guard((text, where) => { page.push([where, text]); return "replaced"; });
  const refused = [
    ["You need to spend at least 35 hours a week caring.", "You must care for someone for 35 hours a week.", /'at least' beside 35h is gone/],
    ["Tell HMRC by 5 October.", "Tell HMRC before 5 October.", /'by' beside 10-05 became 'before'/],
    ["You'll get a penalty if you miss the deadline for your return.", "You may get a penalty if you miss the deadline for your return.", /'will get' or 'must get' became 'may get'/],
    ["You may be able to claim Marriage Allowance to reduce your partner's tax.", "You can claim Marriage Allowance to reduce your partner's tax.", /'may' is gone/],
    ["Apprentices get it if they both:\n- are aged 19 or over\n- have completed the first year", "Apprentices get it if they are 19 or over. Apprentices get it if they have finished their first year.", /the list of 2 under 'both' or 'all'/],
    ["Pay by 11:59pm on 31 January 2027.", "Pay by 11:59pm on 31 January 2028.", /missing from the rewrite: 2027-01-31/],
    ["It is paid for up to 39 weeks.", "It is paid for up to 39 months.", /missing from the rewrite: 39w/],
    ["The rate is £194.32 a week. You get £194.32 for each week you are off.", "You get £194.32 for each week you are off.", /given fewer times than in the original: £194.32/],
    ["You need at least 35 hours.", "You need 35 or fewer hours.", /'at least' beside 35h became 'up to'/],
    ["Pay by 5pm.", "Pay before 17:00.", /'by' beside 17:00 became 'before'/],
    ["Pay by midnight.", "Pay after midnight.", /'by' beside midnight became 'after'/],
    ["The first job needs at least 35 hours. The second job needs at least 35 hours.", "The first job needs 35 hours. The second job needs at least 35 hours.", /'at least' beside 35h is kept 1 of 2 times/],
    ["Your balance is -£100.", "Your balance is £100.", /missing from the rewrite: -£100/],
    ["Your balance is -100.", "Your balance is 100.", /missing from the rewrite: -100/],
    ["|A|-£100|", "|A|£100|", /missing from the rewrite: -£100/],
    ["The adjustment is -5 hours.", "The adjustment is 5 hours.", /missing from the rewrite: -5h/],
    ["You need two or more hours.", "You need two or fewer hours.", /'at least' beside 2h became 'up to'/],
    ["£100\n-5%", "£100\n5%", /missing from the rewrite: -5%/],
  ];
  for (const [original, rewrite, why] of refused) {
    const said = replace(original, rewrite, "s1");
    assert.equal(said.ok, false, rewrite);
    assert.match(said.reasons.join("; "), why);
  }
  assert.deepEqual(page, []);

  const said = replace("You need to spend at least 35 hours a week caring.", "You must care for someone at least 35 hours each week.", "s1");
  assert.deepEqual([said.ok, said.reasons, said.result], [true, [], "replaced"]);
  assert.deepEqual(page, [["s1", "You must care for someone at least 35 hours each week."]]);
});

test("the same figures and limits in other words are accepted", () => {
  for (const [original, rewrite] of [
    ["You need at least 35 hours.", "You need 35 or more hours."],
    ["Pay by 5pm.", "Pay by 17:00."],
    ["The fee is £100-200.", "The fee is £100 to 200."],
    ["Your balance is −£100.", "You have a balance of -£100."],
    ["If your pension is £86.45 a week or more, you will not get a payment.", "If your pension is at least £86.45 a week, you will not get a payment."],
    ["You're not studying for 21 hours a week or more.", "You're not studying for 21 or more hours each week."],
    ["Care costs that are less than or equal to 50% of your earnings.", "Care costs that are 50% or less of your earnings."],
    ["Care costs that are less than or equal to 50% of your earnings.", "Care costs that are no more than 50% of your earnings."],
    ["The carer must not be your spouse.", "The carer cannot be your spouse."],
  ]) assert.equal(check(original, rewrite).ok, true, rewrite);
});

test("a translation is not held to the duty words of another language", () => {
  const original = "You'll get a penalty if you miss the deadline.", rewrite = "Recibirá una multa si no cumple el plazo.";
  assert.equal(check(original, rewrite, { sameLanguage: false }).ok, true);
});

test("'or more' after a rate still marks the figure as a lower limit", () => {
  const said = check("If your pension is £86.45 a week or more, you will not get a payment.", "If your pension is more than £86.45 a week, you will not get a payment.");
  assert.equal(said.ok, false);
  assert.match(said.reasons.join("; "), /'at least' beside £86.45 became 'more than'/);
});

test("'or more' after a counted period and its rate still marks it as a lower limit", () => {
  const said = check("You're not studying for 21 hours a week or more.", "You're not studying for more than 21 hours a week.");
  assert.equal(said.ok, false);
  assert.match(said.reasons.join("; "), /'at least' beside 21h became 'more than'/);
});

test("'less than or equal to' is a ceiling that 'less than' does not keep", () => {
  const said = check("You can treat care costs that are less than or equal to 50% of your earnings as an expense.", "You can treat care costs that are less than 50% of your earnings as an expense.");
  assert.equal(said.ok, false);
  assert.match(said.reasons.join("; "), /'up to' beside 50% became 'less than'/);
});

test("'must not' can't become 'does not have to'", () => {
  const said = check("The carer must not be your spouse, partner, parent, child or sibling.", "The carer does not have to be your spouse, partner, parent, child or sibling.");
  assert.equal(said.ok, false);
  assert.match(said.reasons.join("; "), /'must not be' became 'does not have to be'/);
});

test("an age keeps its limit word in Spanish when the rewrite says 'la edad de'", () => {
  const original = "You may also have to pay an additional tax of 10% or 25% unless you are at least age 59½.";
  for (const rewrite of [
    "También puede tener que pagar un impuesto adicional del 10% o del 25%, a menos que tenga como mínimo la edad de 59½.",
    "También puede tener que pagar un impuesto adicional del 10% o del 25%, a menos que tenga al menos una edad de 59½ años.",
  ]) assert.equal(check(original, rewrite, { sameLanguage: false }).ok, true, rewrite);
  const said = check(original, "También puede tener que pagar un impuesto adicional del 10% o del 25%, a menos que tenga la edad de 59½.", { sameLanguage: false });
  assert.match(said.reasons.join("; "), /'at least' beside 59.5 is gone/);
});

test("half a year is part of the figure: 59½ can't become 59", () => {
  const original = "You don't have to pay additional taxes if you are age 59½ or older.";
  for (const rewrite of ["You don't have to pay more tax if you are 59 or older.", "No tiene que pagar impuestos adicionales si tiene 59 años o más."]) {
    assert.match(check(original, rewrite, { sameLanguage: false }).reasons.join("; "), /missing from the rewrite: 59.5/, rewrite);
  }
  for (const rewrite of ["You don't have to pay more tax if you are 59 ½ or older.", "No tiene que pagar impuestos adicionales si tiene 59½ años o más.", "No tiene que pagar impuestos adicionales si tiene 59 años y medio o más.", "No tiene que pagar impuestos adicionales si tiene 59,5 años o más."]) {
    assert.equal(check(original, rewrite, { sameLanguage: false }).ok, true, rewrite);
  }
});

test("'después del período de 2 años' keeps the 'after' of 'after the 2-year period'", () => {
  const original = "After the 2-year period, you can make tax-free rollovers.";
  assert.equal(check(original, "Después del período de 2 años, puede hacer rollovers libres de impuestos.", { sameLanguage: false }).ok, true);
  assert.match(check(original, "Durante el período de 2 años, puede hacer rollovers libres de impuestos.", { sameLanguage: false }).reasons.join("; "), /'after' beside 2 is gone/);
});

const irs = JSON.parse(readFileSync(new URL("../second/irs-simple-ira.json", import.meta.url), "utf8"));
const transfersTo = irs.sections.find((s) => s.heading === "Transfers to SIMPLE IRAs");
const ROLLOVERS_ES = "Antes, un SIMPLE IRA solo podía aceptar transferencias de otro plan SIMPLE IRA. Una nueva ley de 2015 ahora permite que un SIMPLE IRA también acepte transferencias de IRA tradicionales y SEP IRA, así como de planes de jubilación patrocinados por el empleador, como un plan 401(k), 403(b) o 457(b). Sin embargo, se aplican estas restricciones:\n\n- Un SIMPLE IRA no puede aceptar rollovers de Roth IRA ni de cuentas Roth designadas de planes patrocinados por el empleador.\n- El cambio se aplica solo a los rollovers hechos después del período de dos años que comienza en la fecha en que el participante participó por primera vez en el plan SIMPLE IRA de su empleador.\n- La nueva ley solo se aplica a las transferencias a SIMPLE IRA hechas después del 18 de diciembre de 2015, la fecha de promulgación.\n- El límite de 1 transferencia al año que se aplica a los rollovers de IRA a IRA también se aplica a los rollovers de un IRA tradicional, SIMPLE IRA o SEP IRA a un SIMPLE IRA.";

test("on the IRS's 'Transfers to SIMPLE IRAs', how often a rollover may happen and each plan's letter are figures", () => {
  const original = `${transfersTo.heading}\n${transfersTo.text}`;
  const english = (rewrite) => check(original, `${transfersTo.heading}\n${rewrite}`);
  const monthly = english(transfersTo.text.replace("one-per-year", "once-per-month"));
  assert.equal(monthly.ok, false);
  assert.match(monthly.reasons.join("; "), /missing from the rewrite: 1\/y/);
  const planB = english(transfersTo.text.replace("such as a 401(k)", "such as a 401(b)"));
  assert.equal(planB.ok, false);
  assert.match(planB.reasons.join("; "), /missing from the rewrite: 401\(k\)/);
  assert.equal(english(transfersTo.text.replace("one-per-year", "once-a-year")).ok, true);
  assert.deepEqual(check(original, ROLLOVERS_ES, { sameLanguage: false }).reasons, []);
  assert.equal(check(original, ROLLOVERS_ES.replace("1 transferencia al año", "1 transferencia al mes"), { sameLanguage: false }).ok, false);
});

test("'paid monthly' and 'paid once a month' say the same, but 'once' is not the Spanish eleven", () => {
  assert.equal(check("Universal Credit is paid monthly.", "Universal Credit is paid once a month.").ok, true);
  assert.equal(check("You pay this deductible once each year.", "Paga este deducible una vez cada año.", { sameLanguage: false }).ok, true);
  assert.equal(check("You pay this deductible once each year.", "Paga este deducible una vez cada mes.", { sameLanguage: false }).ok, false);
});

test("a strict threshold before a counted period keeps its limit word", () => {
  for (const [original, rewrite, why] of [
    ["You must care for them for over 35 hours a week.", "You must care for them for 35 hours a week.", /'more than' beside 35h is gone/],
    ["You can claim if you are under 18 years old.", "You can claim if you are 18 years old.", /'less than' beside 18 is gone/],
  ]) assert.match(check(original, rewrite).reasons.join("; "), why, rewrite);
  for (const [original, rewrite] of [
    ["It is paid if it is zero degrees or below over 7 consecutive days.", "It is paid if it is zero degrees or below for 7 consecutive days."],
    ["Your earnings over the 12 weeks before the claim count.", "Your earnings in the 12 weeks before the claim count."],
    ["Apprentices get it if they are aged under 19.", "Apprentices get it if they are under 19 years old."],
  ]) assert.equal(check(original, rewrite).ok, true, rewrite);
});

test("'no more than' is one ceiling: 'at most' keeps it", () => {
  assert.deepEqual(check("If your pension is no more than £86.45 a week, you get a payment.", "If your pension is at most £86.45 a week, you get a payment.").reasons, []);
  assert.deepEqual(check("You'll pay no more than $12.65 in 2026 for each drug.", "Pagará como máximo $12.65 en 2026 por cada medicamento.", { sameLanguage: false }).reasons, []);
  assert.deepEqual(check("Send it no later than 5 April.", "Send it by 5 April.").reasons, []);
  assert.match(check("If your pension is no more than £86.45 a week, you get a payment.", "If your pension is less than £86.45 a week, you get a payment.").reasons.join("; "), /'up to' beside £86.45 became 'less than'/);
});

test("a numeric date is one date, in the order the source writes its dates", () => {
  const original = "Send it by 04/06/2026.";
  assert.match(check(original, "Send it by 06/04/2026.").reasons.join("; "), /missing from the rewrite: 2026-06-04/);
  assert.match(check(original, "Send it before 04/06/2026.").reasons.join("; "), /'by' beside 2026-06-04 became 'before'/);
  assert.match(check(original, "Send it on 04/06/2026.").reasons.join("; "), /'by' beside 2026-06-04 is gone/);
  for (const rewrite of ["Send it by 4 June 2026.", "Send it by 4.6.2026."]) assert.deepEqual(check(original, rewrite).reasons, [], rewrite);
  assert.deepEqual(check(original, "Envíelo a más tardar el 4 de junio de 2026.", { sameLanguage: false }).reasons, []);
  assert.deepEqual(check(original, "Send it by April 6, 2026.", { dateOrder: "mdy" }).reasons, []);
  assert.equal(check(original, "Send it by April 6, 2026.").ok, false);
  assert.deepEqual(check("Coverage lost on or after 12/18/2015.", "Coverage lost on or after 18/12/2015.", { dateOrder: "mdy" }).reasons, []);
});

test("'once a month' and 'monthly' are one figure given once, in either direction, but a second 'once a month' can't go", () => {
  for (const [a, b] of [["You are paid once a month.", "You are paid monthly."], ["The one-per-year limit applies.", "The limit applies annually."]]) {
    assert.deepEqual(check(a, b).reasons, [], b);
    assert.deepEqual(check(b, a).reasons, [], a);
  }
  const said = check("You are paid once a month. You report your earnings once a month.", "You are paid once a month. You report your earnings.");
  assert.match(said.reasons.join("; "), /given fewer times than in the original: 1\/mo/);
});

test("'once' before a counted noun or in a Spanish phrase is the Spanish eleven; alone in English it is one", () => {
  assert.equal(check("Se permiten once transferencias al año.", "Se permite 1 transferencia al año.", { sameLanguage: false }).ok, false);
  assert.equal(check("Se permiten 11 transferencias al año.", "Se permiten once transferencias al año.", { sameLanguage: false }).ok, true);
  assert.deepEqual("once a year|once per month|once every week".split("|").map((t) => [...counted(t).keys()]), [["rate:1/y"], ["rate:1/mo"], ["rate:1/w"]]);
  assert.deepEqual([...counted("once veces al año").keys()], ["rate:11/y"]);
});

test("'once a minute' can't vanish, and text that says 'once a month' and 'monthly' isn't counted as saying it more often than itself", () => {
  assert.equal(check("Send once a minute.", "Send when ready.").ok, false);
  const t = "You can transfer once a month. Check your monthly statement.";
  assert.deepEqual(recount(t, t), { fewer: [], more: [] });
});
