// Regras do catálogo, sem tela: é o que os testes cobrem.
export const semAcento = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

export function lerCSV(t) {
  const linhas = []; let l = [], c = '', asp = false; t = t.replace(/^﻿/, '');
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (asp) { if (ch === '"') { if (t[i + 1] === '"') { c += '"'; i++; } else asp = false; } else c += ch; }
    else if (ch === '"') asp = true;
    else if (ch === ',') { l.push(c); c = ''; }
    else if (ch === '\n') { l.push(c); linhas.push(l); l = []; c = ''; }
    else if (ch !== '\r') c += ch;
  }
  if (c || l.length) { l.push(c); linhas.push(l); }
  return linhas;
}

export function lerPreco(s) {
  let t = String(s ?? '').replace(/[^\d.,]/g, '');
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  const n = parseFloat(t);
  return n > 0 ? n : null;
}
export const reais = n => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const ORDEM = { disponivel: 0, reservado: 1, vendido: 2 };
// Retirada: data dd/mm/aaaa no futuro = "a partir de"; vazia, "Imediata" ou data que já chegou = imediata.
export function lerRetirada(s, hoje = new Date()) {
  const t = String(s ?? '').trim();
  if (['', 'imediata'].includes(semAcento(t))) return { imediata: true, texto: 'Imediata', ordem: 0 };
  const m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return { imediata: false, texto: t, ordem: Infinity };
  const d = new Date(+m[3], m[2] - 1, +m[1]);
  if (d <= hoje) return { imediata: true, texto: 'Imediata', ordem: 0 };
  return { imediata: false, texto: `A partir de ${m[1].padStart(2, '0')}/${m[2].padStart(2, '0')}`, ordem: d.getTime() };
}

export function montarItens(csv, hoje = new Date()) {
  const [cab = [], ...linhas] = lerCSV(csv), pos = {};
  cab.forEach((h, i) => { pos[semAcento(h)] = i; });
  if (pos.codigo === undefined || pos.nome === undefined) throw new Error('Não é o CSV do catálogo');
  const vistos = new Set(), itens = [];
  for (const l of linhas) {
    const v = k => (l[pos[k]] ?? '').trim(), codigo = v('codigo'), nome = v('nome');
    if (!codigo || !nome || vistos.has(codigo)) continue;
    vistos.add(codigo);
    const q = parseInt(v('quantidade'), 10), qtd = Number.isFinite(q) ? q : null, s = semAcento(v('status'));
    // Status digitado errado não libera venda.
    let status = s === '' ? 'disponivel' : s in ORDEM ? s : 'reservado';
    if (qtd !== null && qtd <= 0) status = 'vendido';
    const r = lerRetirada(v('retirada'), hoje), p = parseInt(v('parcelas ate'), 10);
    itens.push({
      codigo, nome, categoria: v('categoria') || 'Outros', descricao: v('descricao'), preco: lerPreco(v('preco')), qtd, status, retirada: r.texto,
      imediata: r.imediata, ordemRetirada: r.ordem, ordem: itens.length, parcelas: p > 1 ? p : null, precoLote: lerPreco(v('preco do lote')),
    });
  }
  if (!itens.length) throw new Error('Catálogo vazio');
  return itens.sort((a, b) => ORDEM[a.status] - ORDEM[b.status]);
}

export const maximo = i => i.qtd ?? 99;
// Levando todas as unidades, vale o preço do lote (se houver e for menor).
export const ehLote = (i, q) => i.qtd > 1 && q === i.qtd;
export const comDescontoLote = (i, q) => ehLote(i, q) && i.precoLote !== null && (i.preco === null || i.precoLote < i.preco * q);
export const valor = (i, q) => (comDescontoLote(i, q) ? i.precoLote : i.preco === null ? null : i.preco * q);
// Grupos da tela: retirada imediata, cada data futura e, por último, vendidos.
export function grupos(itens) {
  const g = new Map();
  for (const i of itens) {
    const k = i.status === 'vendido' ? 'Vendidos' : i.imediata ? 'Retirada imediata' : `Retirada ${minuscula(i.retirada)}`;
    if (!g.has(k)) g.set(k, { titulo: k, ordem: i.status === 'vendido' ? Infinity : i.ordemRetirada, vendidos: i.status === 'vendido', imediata: i.imediata, retirada: i.retirada, itens: [] });
    g.get(k).itens.push(i);
  }
  return [...g.values()].sort((a, b) => a.vendidos - b.vendidos || (a.ordem === b.ordem ? 0 : a.ordem - b.ordem));
}
export const minuscula = s => s.charAt(0).toLowerCase() + s.slice(1);
export function ajustarCarrinho(c, itens) {
  const r = {};
  for (const i of itens) {
    const q = Math.floor(Number(c?.[i.codigo]));
    if (q > 0 && i.status === 'disponivel') r[i.codigo] = Math.min(q, maximo(i));
  }
  return r;
}
const noCarrinho = (c, itens) => itens.filter(i => c[i.codigo]);
export function totais(c, itens) {
  const l = noCarrinho(c, itens);
  return {
    soma: l.reduce((s, i) => s + (valor(i, c[i.codigo]) ?? 0), 0), qtd: l.reduce((s, i) => s + c[i.codigo], 0),
    linhas: l.length, semPreco: l.filter(i => valor(i, c[i.codigo]) === null).length,
  };
}
export function textoTotal(t) {
  if (t.semPreco === t.linhas) return 'a combinar';
  return reais(t.soma) + (t.semPreco ? ` + ${t.semPreco} ${t.semPreco > 1 ? 'itens' : 'item'} a combinar` : '');
}
export function mensagemCarrinho(c, itens) {
  const l = noCarrinho(c, itens).map(i =>
    `• ${c[i.codigo]}x ${i.nome} (${i.codigo})${ehLote(i, c[i.codigo]) ? ', lote completo' : ''}: ` +
    (valor(i, c[i.codigo]) === null ? 'a combinar' : reais(valor(i, c[i.codigo]))) +
    (i.imediata ? '' : `, retirada ${minuscula(i.retirada)}`));
  return `Olá! Tenho interesse nestes itens do catálogo da Kika Cakes:\n\n${l.join('\n')}\n\nTotal: ${textoTotal(totais(c, itens))}\n\nAinda estão disponíveis?`;
}
export const mensagemAviso = i => `Olá! Vi no catálogo da Kika Cakes que o item ${i.nome} (${i.codigo}) está reservado. Pode me avisar se liberar?`;
export const linkZap = (n, m) => `https://wa.me/${n}?text=${encodeURIComponent(m)}`;

export function filtrar(itens, { busca = '', categoria = '', soDisponiveis = false, retirada = '' } = {}) {
  const b = semAcento(busca).split(/\s+/).filter(Boolean);
  return itens.filter(i => (!categoria || i.categoria === categoria) && (!soDisponiveis || i.status === 'disponivel') &&
    (!retirada || (i.retirada === retirada && i.status !== 'vendido')) &&
    b.every(p => semAcento(`${i.nome} ${i.descricao} ${i.categoria} ${i.codigo}`).includes(p)));
}
