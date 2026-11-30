import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { lerCSV, lerPreco, reais, montarItens, ajustarCarrinho, totais, mensagemCarrinho, mensagemAviso, linkZap, filtrar, maximo, lerRetirada, valor, grupos } from '../logica.js';

const HOJE = new Date(2026, 10, 30, 12);
const cab = 'Código,Nome,Categoria,Descrição,Preço,Quantidade,Status,Retirada,Parcelas até,Preço do lote\n';
const it = l => montarItens(cab + l, HOJE);

test('CSV com vírgula, aspas e quebra dentro do campo', () => {
  assert.deepEqual(lerCSV('a,"b, ""x""\ny"\r\nc,d'), [['a', 'b, "x"\ny'], ['c', 'd']]);
});
test('preço em formatos brasileiros', () => {
  for (const [s, v] of [['R$ 1.234,50', 1234.5], ['R$ 1.500', 1500], ['350', 350], ['99,9', 99.9], ['1234.50', 1234.5], ['R$ 2.000,00', 2000], ['', null], ['a combinar', null], ['0', null]]) assert.equal(lerPreco(s), v, s);
});
test('reais', () => assert.match(reais(1234.5), /R\$\s1\.234,50/));
test('status: vazio é disponível, erro de digitação não libera venda', () => {
  const a = it('1,A,X,,,1,,,,\n2,B,X,,,1,VENDIDO,,,\n3,C,X,,,1,Vendiod,,,');
  assert.deepEqual(a.map(x => x.nome + x.status), ['Adisponivel', 'Creservado', 'Bvendido']);
});
test('linha incompleta ou repetida é ignorada; zero unidades vira vendido', () => {
  const a = it(',A,X\n1,,X\n2,B,X\n2,C,X\n3,D,X,,,0');
  assert.deepEqual(a.map(x => x.nome + x.status), ['Bdisponivel', 'Dvendido']);
});
test('resposta que não é o catálogo dá erro', () => {
  assert.throws(() => montarItens('<html>login</html>'));
  assert.throws(() => montarItens(cab));
});
test('carrinho salvo perde vendido e sumido, limita ao estoque', () => {
  const a = it('1,A,X,,10,2,Disponível,,,\n2,B,X,,,1,Vendido,,,\n3,C,X,,,8,Disponível,,,\n4,D,X,,,,Disponível,,,\n5,E,X,,,1,Reservado,,,');
  assert.deepEqual(ajustarCarrinho({ 1: 9, 2: 1, 3: 5, 4: 40, 5: 1, zz: 1 }, a), { 1: 2, 3: 5, 4: 40 });
  assert.deepEqual(ajustarCarrinho({ 1: -1 }, a), {});
  assert.deepEqual(ajustarCarrinho(null, a), {});
  assert.equal(maximo(a.find(x => x.codigo === '4')), 99);
});
test('total separa o que é a combinar', () => {
  const a = it('1,A,X,,"R$ 1.000,50",2,,,,\n2,B,X,,,1,,,,');
  assert.deepEqual(totais({ 1: 2, 2: 1 }, a), { soma: 2001, qtd: 3, linhas: 2, semPreco: 1 });
});
test('mensagem do carrinho e link', () => {
  const a = it('1,Chapa & Cia,X,,100,3,,26/12/2026,,\n2,Pia,X,,,1,,Imediata,,');
  const m = mensagemCarrinho({ 1: 2, 2: 1 }, a);
  assert.match(m, /2x Chapa & Cia \(1\): R\$\s200,00, retirada a partir de 26\/12/);
  assert.match(m, /1x Pia \(2\): a combinar\n/);
  assert.match(m, /Total: R\$\s200,00 \+ 1 item a combinar/);
  const l = linkZap('5561998606389', m);
  assert.ok(l.startsWith('https://wa.me/5561998606389?text='));
  assert.equal(new URL(l).searchParams.get('text'), m);
  assert.match(mensagemAviso(a[0]), /avisar se liberar/);
});
test('tudo a combinar não mostra total zero', () => assert.match(mensagemCarrinho({ 2: 1 }, it('2,Pia,X')), /Total: a combinar/));
test('lote: separado ou completo com desconto', () => {
  const [a] = it('1,Banqueta,X,,100,8,,,,"R$ 700,00"');
  assert.equal(valor(a, 7), 700); assert.equal(valor(a, 8), 700); assert.equal(valor(a, 2), 200);
  assert.match(mensagemCarrinho({ 1: 8 }, [a]), /lote completo: R\$\s700,00/);
  assert.deepEqual(totais({ 1: 8 }, [a]), { soma: 700, qtd: 8, linhas: 1, semPreco: 0 });
  const [caro] = it('1,B,X,,100,8,,,,900'); assert.equal(valor(caro, 8), 800);
  const [sem] = it('1,B,X,,,8,,,,900'); assert.equal(valor(sem, 8), 900); assert.equal(valor(sem, 1), null);
  const [um] = it('1,B,X,,100,1,,,,50'); assert.equal(valor(um, 1), 100);
});
test('retirada: imediata, data futura, data que chegou e texto livre', () => {
  assert.equal(lerRetirada('', HOJE).imediata, true);
  assert.equal(lerRetirada('Imediata', HOJE).imediata, true);
  assert.equal(lerRetirada('26/12/2026', HOJE).texto, 'A partir de 26/12');
  assert.equal(lerRetirada('26/12/2026', new Date(2026, 11, 26, 8)).imediata, true);
  assert.equal(lerRetirada('26/12/2026', new Date(2026, 11, 25, 23)).imediata, false);
  assert.equal(lerRetirada('A combinar', HOJE).texto, 'A combinar');
});
test('grupos: imediata, datas em ordem, vendidos no fim', () => {
  const g = grupos(it('1,A,X,,,1,Vendido,,,\n2,B,X,,,1,,05/01/2027,,\n3,C,X,,,1,,26/12/2026,,\n4,D,X,,,1,,Imediata,,\n5,E,X,,,1,,A combinar,,'));
  assert.deepEqual(g.map(x => x.titulo), ['Retirada imediata', 'Retirada a partir de 26/12', 'Retirada a partir de 05/01', 'Retirada a combinar', 'Vendidos']);
});
test('busca ignora acento; filtros', () => {
  const a = it('1,Fogão,Cocção,,,1,,Imediata,,\n2,Pia,Inox,,,1,Vendido,,,\n3,Mesa,Inox,,,1,,26/12/2026,,');
  assert.equal(filtrar(a, { busca: 'fogao' }).length, 1);
  assert.equal(filtrar(a, { categoria: 'Inox' }).length, 2);
  assert.equal(filtrar(a, { soDisponiveis: true }).length, 2);
  assert.deepEqual(filtrar(a, { retirada: 'Imediata' }).map(x => x.nome), ['Fogão']);
});
test('arquivo real: 79 itens, 31 com data de retirada', () => {
  const a = montarItens(fs.readFileSync(new URL('../dados/itens.csv', import.meta.url), 'utf8'), HOJE);
  assert.equal(a.length, 79);
  assert.equal(a.filter(x => !x.imediata).length, 31);
});
