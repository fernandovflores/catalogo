import { CONFIG } from './config.js?v=3';
import { montarItens, filtrar, ajustarCarrinho, totais, textoTotal, mensagemCarrinho, mensagemAviso, linkZap, maximo, reais, valor, ehLote, comDescontoLote, grupos, minuscula } from './logica.js';

const $ = id => document.getElementById(id);
const ROTULO = { disponivel: 'Disponível', reservado: 'Reservado', vendido: 'Vendido' };
const CHAVE = 'kika-carrinho';
let itens = [], carrinho = {}, aberto = null, empurrado = false;
const f = { busca: '', categoria: '', soDisponiveis: false, retirada: '' };

// Cria elementos por texto: nada da planilha vira HTML.
function el(tag, props = {}, ...filhos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v === true) e.setAttribute(k, '');
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  e.append(...filhos.filter(x => x != null && x !== false));
  return e;
}
const ICONES = {
  'Cocção': '<path d="M4 9h16v7a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4zM2 9h20M9 5c0-1 1-1 1-2M14 5c0-1 1-1 1-2"/>',
  'Refrigeração': '<rect x="6" y="2" width="12" height="19" rx="2"/><path d="M6 9h12M9 5v1.500M9 12v3M8 21v1M16 21v1"/>',
  'Máquinas': '<path d="M5 3h11a3 3 0 0 1 0 6H5zM8 9v3M5 13h8l-1 5H6zM16 9v9M4 21h15M16 18l1 3"/>',
  'Inox e cozinha': '<path d="M2 8h20M4 8v13M20 8v13M4 16h16"/>',
  'Salão e móveis': '<path d="M7 3v10h10M7 13v8M17 13v8M7 8h9v5"/>',
  'Exaustão, ar e som': '<path d="M9 3h6v6l6 7H3l6-7zM6 20h.01M12 20h.01M18 20h.01"/>',
  'Informática': '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M12 16v4M8 20h8"/>',
};
function icone(cat) {
  const m = document.createElement('template');
  m.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONES[cat] ?? '<path d="M4 8h16l-1.500 12h-13zM8 8a4 4 0 0 1 8 0"/>'}</svg>`;
  return m.content.firstChild;
}
const svg = d => { const m = document.createElement('template'); m.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`; return m.content.firstChild; };
const fotosDe = i => (CONFIG.fotos[i.codigo] ?? []).map(n => `fotos/${n}`);

function imagem(i, src, extra = {}) {
  const im = el('img', { src, alt: i.nome, ...extra });
  im.addEventListener('error', () => im.replaceWith(icone(i.categoria)));
  return im;
}
function preco(i, q = 1) {
  const v = valor(i, q);
  if (v === null) return el('span', { class: 'preco comb' }, 'A combinar');
  const [int, cent] = reais(v).split(',');
  return el('span', { class: 'preco' }, int, el('small', {}, ',' + cent));
}
// Mantém número e unidade juntos na quebra de linha.
const nome = i => i.nome.replace(/(\d) (cm|m|L|kg)(?![a-zà-ú])/g, '$1\u00a0$2');
const quantidade = i => i.qtd === null ? '' : i.qtd > 1 ? `${i.qtd} unidades` : '';
const retirada = i => i.imediata ? 'Retirada imediata' : `Retirada ${minuscula(i.retirada)}`;

function salvar() { try { localStorage.setItem(CHAVE, JSON.stringify(carrinho)); } catch { /* sem armazenamento: vale só nesta visita */ } }
function definir(cod, q) {
  const i = itens.find(x => x.codigo === cod);
  if (!i) return;
  if (q <= 0) delete carrinho[cod]; else carrinho[cod] = Math.min(q, maximo(i));
  salvar(); desenhar(); desenharBarra();
}
function avisar(i) { return el('a', { class: 'pil no', style: 'display:inline-flex;align-items:center;text-decoration:none', href: linkZap(CONFIG.whatsapp, mensagemAviso(i)), target: '_blank', rel: 'noopener' }, 'Avisar se liberar'); }
function botao(i) {
  if (i.status === 'vendido') return null;
  if (i.status === 'reservado') return avisar(i);
  return carrinho[i.codigo]
    ? el('button', { class: 'pil no', onclick: () => abrirCarrinho() }, '✓ Na lista')
    : el('button', { class: 'pil', 'aria-label': `Adicionar ${i.nome}`, onclick: () => definir(i.codigo, 1) }, 'Adicionar');
}
function card(i) {
  const [foto] = fotosDe(i), abrir = () => { empurrado = true; location.hash = 'item/' + encodeURIComponent(i.codigo); };
  return el('article', { class: 'card ' + i.status },
    el('button', { class: 'foto', tabindex: '-1', 'aria-hidden': 'true', onclick: abrir },
      foto ? imagem(i, foto, { loading: 'lazy' }) : icone(i.categoria), el('span', { class: 'etq' }, ROTULO[i.status])),
    el('div', { class: 'txt' },
      el('h2', {}, el('button', { onclick: abrir }, nome(i))),
      el('p', { class: 'meta' }, [quantidade(i), i.qtd > 1 && i.status !== 'vendido' && 'desconto no lote'].filter(Boolean).join(' · ')),
      i.status !== 'vendido' && el('p', { class: 'ret' + (i.imediata ? '' : ' data') }, retirada(i)),
      el('div', { class: 'pe' }, preco(i), botao(i))));
}
function desenhar() {
  const r = filtrar(itens, f);
  $('lista').replaceChildren(...(r.length ? grupos(r).flatMap(g => [el('h3', { class: 'grupo' }, g.titulo, el('span', {}, String(g.itens.length))), ...g.itens.map(card)]) : [el('p', { class: 'vazio' }, 'Nenhum item encontrado.')]));
}
function desenharRetirada() {
  const gs = grupos(itens).filter(g => !g.vendidos);
  $('retirada').replaceChildren(...gs.map(g => el('button', {
    class: g.imediata ? 'ja' : 'data', 'aria-pressed': String(f.retirada === g.retirada),
    onclick: () => { f.retirada = f.retirada === g.retirada ? '' : g.retirada; desenharRetirada(); desenhar(); },
  }, el('small', {}, 'Retirada'), el('b', {}, g.imediata ? 'Imediata' : g.retirada), el('span', {}, `${g.itens.length} ${g.itens.length > 1 ? 'itens' : 'item'}`))));
}
function desenharCategorias() {
  const cs = ['', ...new Set([...itens].sort((a, b) => a.ordem - b.ordem).map(i => i.categoria))];
  $('categorias').replaceChildren(...cs.map(c => el('button', {
    'aria-pressed': String(f.categoria === c), onclick: () => { f.categoria = c; desenharCategorias(); desenhar(); },
  }, c || 'Tudo')));
}
function desenharBarra() {
  const t = totais(carrinho, itens);
  $('barra').hidden = !t.qtd;
  $('barra').replaceChildren(el('span', {}, `Ver lista (${t.qtd})`), el('span', {}, t.qtd ? textoTotal(t) : ''));
}
function controle(q, max, muda, min, nome) {
  return el('div', { class: 'qtd' },
    el('button', { 'aria-label': `Diminuir ${nome}`, disabled: q <= min, onclick: () => muda(q - 1) }, '−'),
    el('output', {}, String(q)),
    el('button', { 'aria-label': `Aumentar ${nome}`, disabled: q >= max, onclick: () => muda(q + 1) }, '+'));
}
function desenharDetalhe(i, q) {
  const fs = fotosDe(i), max = maximo(i), dados = [];
  const add = (k, v) => v && dados.push(el('dt', {}, k), el('dd', {}, v));
  add('Código', i.codigo); add('Categoria', i.categoria); add('Quantidade', quantidade(i) || (i.qtd === null ? 'Consulte' : '1 unidade'));
  if (i.qtd > 1 && i.status !== 'vendido') add(`Lote com ${i.qtd}`, i.precoLote === null ? 'Com desconto, consulte' : reais(i.precoLote));
  add('Pagamento', i.parcelas ? `Pix ou cartão em até ${i.parcelas}x` : 'Pix ou cartão de crédito');
  let acao = null;
  if (i.status === 'reservado') acao = avisar(i);
  else if (i.status === 'disponivel') acao = el('button', { class: 'cta', onclick: () => { definir(i.codigo, q); fecharDetalhe(); } }, carrinho[i.codigo] ? 'Atualizar lista' : 'Adicionar à lista');
  $('detalhe').replaceChildren(
    el('div', { class: 'topo' },
      el('button', { class: 'quadrado fechar', 'aria-label': 'Voltar', onclick: fecharDetalhe }, svg('m15 5-7 7 7 7')),
      navigator.share && el('button', { class: 'quadrado partilhar', 'aria-label': 'Compartilhar item', onclick: () => navigator.share({ title: i.nome, url: location.href }).catch(() => {}) }, svg('M12 15V3M8 7l4-4 4 4M5 12v8h14v-8')),
      el('div', { class: 'galeria' }, ...(fs.length ? fs.map(s => imagem(i, s)) : [el('div', {}, icone(i.categoria))]))),
    el('div', { class: 'corpo ' + i.status },
      el('div', { class: 'linha' }, el('h2', {}, nome(i)), el('span', { class: 'etq' }, ROTULO[i.status])),
      i.status !== 'vendido' && el('p', { class: 'ret grande' + (i.imediata ? '' : ' data') }, retirada(i)),
      i.descricao && el('p', { class: 'desc' }, i.descricao),
      el('dl', {}, ...dados),
      i.status === 'disponivel' && max > 1 && el('div', { class: 'linha', style: 'margin-top:20px;align-items:center' }, el('b', {}, 'Quantas?'),
        controle(q, max, n => desenharDetalhe(i, n), 1, i.nome))),
    el('div', { class: 'base' }, el('div', {}, preco(i, q), comDescontoLote(i, q) && el('p', { class: 'meta', style: 'margin:0' }, 'Preço do lote')), acao));
}
function fecharDetalhe() { $('detalhe').close(); }
function rota() {
  let cod = null;
  try { cod = decodeURIComponent((location.hash.match(/^#item\/(.+)$/) ?? [])[1] ?? ''); } catch { cod = ''; }
  const i = itens.find(x => x.codigo === cod);
  if (i) {
    aberto = i.codigo; desenharDetalhe(i, carrinho[i.codigo] ?? 1);
    if (!$('detalhe').open) $('detalhe').showModal();
    $('detalhe').scrollTop = 0;
  } else if ($('detalhe').open) { aberto = null; empurrado = false; $('detalhe').close(); }
}
$('detalhe').addEventListener('close', () => { if (!aberto) return;
  aberto = null;
  // Desfaz a entrada do histórico, para o Voltar do celular não reabrir o item.
  if (empurrado) { empurrado = false; history.back(); } else history.replaceState(null, '', location.pathname + location.search);
 });

function desenharCarrinho() {
  const l = itens.filter(i => carrinho[i.codigo]);
  if (!l.length) { $('carrinho').close(); return; }
  const t = totais(carrinho, itens);
  $('carrinho').replaceChildren(
    el('div', { class: 'cab' }, el('h2', {}, 'Sua lista'), el('button', { class: 'quadrado', 'aria-label': 'Fechar lista', onclick: () => $('carrinho').close() }, svg('M6 6l12 12M18 6 6 18'))),
    ...l.map(i => el('div', { class: 'li' },
      el('div', {}, el('b', {}, i.nome), el('p', {}, [ehLote(i, carrinho[i.codigo]) && 'Lote completo', valor(i, carrinho[i.codigo]) === null ? 'A combinar' : reais(valor(i, carrinho[i.codigo])), retirada(i)].filter(Boolean).join(' · '))),
      controle(carrinho[i.codigo], maximo(i), n => { definir(i.codigo, n); desenharCarrinho(); }, 0, i.nome))),
    el('div', { class: 'base fim' },
      el('div', { class: 'tot' }, el('span', {}, 'Total'), el('b', {}, textoTotal(t))),
      el('a', { class: 'cta zap', target: '_blank', rel: 'noopener', href: linkZap(CONFIG.whatsapp, mensagemCarrinho(carrinho, itens)) }, 'Enviar pelo WhatsApp'),
      el('small', {}, 'Enviar não reserva os itens. A confirmação é pelo WhatsApp. Pix ou cartão; alguns em até 12x.')));
}
function abrirCarrinho() { desenharCarrinho(); if (!$('carrinho').open) $('carrinho').showModal(); }

for (const d of [$('detalhe'), $('carrinho')]) d.addEventListener('click', e => { if (e.target === d) d.close(); });
$('barra').addEventListener('click', abrirCarrinho);
$('busca').addEventListener('input', e => { f.busca = e.target.value; desenhar(); });
$('btFiltro').addEventListener('click', () => { const h = !$('filtros').hidden; $('filtros').hidden = h; $('btFiltro').setAttribute('aria-expanded', String(!h)); });
const marcar = () => { f.soDisponiveis = $('soDisp').checked; $('btFiltro').classList.toggle('ativo', f.soDisponiveis); desenhar(); };
$('soDisp').addEventListener('change', marcar);
window.addEventListener('hashchange', rota);

async function buscar(url) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 8000);
  try {
    const r = await fetch(url, { cache: 'no-store', signal: c.signal });
    if (!r.ok) throw new Error(r.status);
    return montarItens(await r.text());
  } finally { clearTimeout(t); }
}
async function iniciar() {
  try {
    if (!CONFIG.planilha) itens = await buscar('dados/itens.csv');
    else {
      try { itens = await buscar(CONFIG.planilha); } catch {
        itens = await buscar('dados/itens.csv');
        $('aviso').textContent = 'Não consegui carregar a lista mais recente. Confirme preço e disponibilidade pelo WhatsApp.';
        $('aviso').hidden = false;
      }
    }
  } catch {
    $('lista').replaceChildren(el('p', { class: 'vazio' }, 'Não foi possível carregar os itens. ', el('a', { href: linkZap(CONFIG.whatsapp, 'Olá! Não consegui abrir o catálogo da Kika Cakes.') }, 'Chame no WhatsApp')));
    return;
  }
  let salvo = {};
  try { salvo = JSON.parse(localStorage.getItem(CHAVE)); } catch { /* ignora */ }
  carrinho = ajustarCarrinho(salvo, itens); salvar();
  desenharRetirada(); desenharCategorias(); desenhar(); desenharBarra(); rota();
}
iniciar();
