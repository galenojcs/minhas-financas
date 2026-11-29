// Leitura de extratos bancários (CSV e OFX). Funções puras, sem tela:
// devolvem uma lista de { date, amount, description, importId }, em que
// amount é em centavos, positivo = entrada e negativo = saída.
import { parseAmount, normalizeText } from './core.js?v=34';

// Arquivos de bancos brasileiros costumam vir em Windows-1252 (Latin-1).
export function decodeText(buffer) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer).replace(/^﻿/, '');
  } catch {
    return new TextDecoder('windows-1252').decode(buffer);
  }
}

// Aceita 31/12/2024, 31/12/24, 31-12-2024, 2024-12-31 e 20241231.
// order 'mdy': arquivo no formato americano (12/31/2024).
const DMY = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/;
export function parseDate(text, order = 'dmy') {
  const s = String(text || '').trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/) || s.match(/^(\d{4})(\d{2})(\d{2})/);
  if (m) return valid(m[1], m[2], m[3]);
  m = s.match(DMY);
  if (m) {
    const y = m[3].length === 2 ? `20${m[3]}` : m[3];
    const [d, mo] = order === 'mdy' ? [m[2], m[1]] : [m[1], m[2]];
    return valid(y, mo.padStart(2, '0'), d.padStart(2, '0'));
  }
  return null;
}

// Descobre se as datas do arquivo são dia/mês ou mês/dia: se alguma tem o
// segundo número acima de 12 (e nenhuma o primeiro), é mês/dia.
export function dateOrder(texts) {
  let dayFirst = false;
  let monthFirst = false;
  for (const t of texts) {
    const m = String(t || '').trim().match(DMY);
    if (!m) continue;
    if (Number(m[1]) > 12) dayFirst = true;
    if (Number(m[2]) > 12) monthFirst = true;
  }
  return monthFirst && !dayFirst ? 'mdy' : 'dmy';
}

// Linhas de saldo do extrato ("Saldo anterior", "S A L D O", "Saldo do dia")
// não são lançamentos.
export const isBalanceLine = (description) => /^saldo\b/.test(normalizeText(description).replace(/\bs a l d o\b/, 'saldo'));

function valid(y, m, d) {
  const date = new Date(Number(y), Number(m) - 1, Number(d));
  if (date.getFullYear() !== Number(y) || date.getMonth() !== Number(m) - 1 || date.getDate() !== Number(d)) return null;
  return `${y}-${m}-${d}`;
}

// Valor com sinal: "-1.234,56", "1234.56", "(50,00)", "50,00 D", "R$ -12".
export function parseSignedAmount(text) {
  const s = String(text ?? '').trim();
  if (!s) return NaN;
  const negative = /^\(.*\)$/.test(s) || /-/.test(s) || /\bD$/i.test(s);
  const cents = parseAmount(s.replace(/-/g, ''));
  return Number.isFinite(cents) ? (negative ? -cents : cents) : NaN;
}

// ---- OFX ----------------------------------------------------------------

// Valor do OFX: o ponto é sempre o decimal ("-50.000" = R$ 50,00). Alguns
// bancos usam vírgula decimal ("-50,00") ou separador de milhar ("1,234.56").
export function parseOFXAmount(text) {
  let s = String(text ?? '').replace(/\s/g, '');
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  if (lastComma > lastDot) s = s.replace(/\./g, '').replace(',', '.'); // 1.234,56
  else s = s.replace(/,/g, ''); // 1,234.56 e 50.000
  if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(s)) return NaN;
  const negative = s.startsWith('-');
  const [int, frac = ''] = s.replace(/^[+-]/, '').split('.');
  const milli = Number(int || 0) * 1000 + Number(`${frac}000`.slice(0, 3));
  const cents = Math.round(milli / 10);
  return negative ? -cents : cents;
}

export function parseOFX(text) {
  const items = [];
  let skipped = 0;
  const blocks = text.split(/<STMTTRN>/i).slice(1);
  const tag = (block, name) => {
    const m = block.match(new RegExp(`<${name}>([^<\\r\\n]*)`, 'i'));
    return m ? m[1].trim() : '';
  };
  for (const raw of blocks) {
    const block = raw.split(/<\/STMTTRN>/i)[0];
    const date = parseDate(tag(block, 'DTPOSTED'));
    const amount = parseOFXAmount(tag(block, 'TRNAMT'));
    if (!date || !Number.isFinite(amount)) { skipped++; continue; }
    if (amount === 0) continue;
    const memo = tag(block, 'MEMO');
    const name = tag(block, 'NAME');
    const description = (memo && name && !memo.includes(name) ? `${name} ${memo}` : memo || name || 'Sem descrição')
      .replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
    if (isBalanceLine(description)) continue;
    const fitId = tag(block, 'FITID');
    items.push({ date, amount, description, importId: fitId ? `ofx:${fitId}` : '' });
  }
  items.skipped = skipped;
  return items;
}

// ---- CSV ----------------------------------------------------------------

function splitCSV(text, sep) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.map((r) => r.map((x) => x.trim())).filter((r) => r.some(Boolean));
}

function detectSeparator(text) {
  const firstLines = text.split(/\r?\n/).slice(0, 5).join('\n');
  const count = (ch) => firstLines.split(ch).length - 1;
  return [';', '\t', ','].sort((a, b) => count(b) - count(a))[0];
}

const COLUMN_NAMES = {
  date: /^(data|date|dt)\b|data (do )?lanc|data mov/,
  description: /descri|historico|lancamento|memo|title|titulo|estabelecimento|detalhe|nome/,
  amount: /^valor|amount|quantia|value|montante/,
  // Coluna só com o sinal: "D/C", "Tipo", "Natureza" (valores D, C, Débito, Crédito).
  sign: /^(d\s*\/\s*c|c\s*\/\s*d|deb\s*\/\s*cred|cred\s*\/\s*deb|tipo|natureza|sinal)$/,
  credit: /credito|entrada/,
  debit: /debito|saida/,
};

function findColumns(header) {
  const names = header.map((h) => normalizeText(h));
  const find = (re, skip = []) => names.findIndex((n, i) => n && re.test(n) && !skip.includes(i));
  const date = find(COLUMN_NAMES.date);
  const sign = find(COLUMN_NAMES.sign, [date]);
  const credit = find(COLUMN_NAMES.credit, [date, sign]);
  const debit = find(COLUMN_NAMES.debit, [date, sign, credit]);
  const amount = find(COLUMN_NAMES.amount, [date, sign, credit, debit]);
  const description = find(COLUMN_NAMES.description, [date, sign, amount, credit, debit]);
  if (date < 0 || (amount < 0 && credit < 0 && debit < 0)) return null;
  return { date, description, amount, credit, debit, sign };
}

// "D", "Débito", "C", "Crédito" → -1 / 1 (0 = não diz).
function signOf(text) {
  const s = normalizeText(text);
  if (/^d(ebito)?$/.test(s)) return -1;
  if (/^c(redito)?$/.test(s)) return 1;
  return 0;
}

// Sem cabeçalho: descobre as colunas pela primeira linha de dados.
function guessColumns(row) {
  const date = row.findIndex((c) => parseDate(c));
  const amount = row.findIndex((c, i) => i !== date && /\d/.test(c) && /^[\s(R$+-]*[\d.,]+\s*[)DC]?$/i.test(c) && Number.isFinite(parseSignedAmount(c)));
  let description = -1;
  row.forEach((c, i) => {
    if (i !== date && i !== amount && (description < 0 || c.length > row[description].length)) description = i;
  });
  if (date < 0 || amount < 0) return null;
  return { date, description, amount, credit: -1, debit: -1, sign: -1 };
}

// Muitos bancos põem linhas antes do cabeçalho ("Extrato", "Agência…"):
// procura o cabeçalho nas primeiras linhas; sem cabeçalho, adivinha pela
// primeira linha que já é um lançamento.
function locateColumns(rows) {
  const scan = Math.min(rows.length, 15);
  for (let i = 0; i < scan; i++) {
    const cols = findColumns(rows[i]);
    if (cols) return { cols, start: i + 1 };
  }
  for (let i = 0; i < scan; i++) {
    const cols = guessColumns(rows[i]);
    if (cols) return { cols, start: i };
  }
  return null;
}

// Devolve os lançamentos; `items.skipped` conta as linhas que pareciam
// lançamento mas tinham data ou valor que não deu para entender.
export function parseCSV(text) {
  const rows = splitCSV(text, detectSeparator(text));
  if (!rows.length) return [];
  const found = locateColumns(rows);
  if (!found) throw new Error('Não encontrei as colunas de data e valor neste arquivo.');
  const { cols, start } = found;
  const body = rows.slice(start);
  const order = dateOrder(body.map((r) => r[cols.date]));
  const items = [];
  let skipped = 0;
  for (const row of body) {
    const date = parseDate(row[cols.date], order);
    let amount;
    if (cols.amount >= 0 && row[cols.amount]) {
      amount = parseSignedAmount(row[cols.amount]);
      const sign = cols.sign >= 0 ? signOf(row[cols.sign]) : 0;
      if (sign && Number.isFinite(amount)) amount = sign * Math.abs(amount);
    } else {
      const credit = cols.credit >= 0 ? parseSignedAmount(row[cols.credit]) : NaN;
      const debit = cols.debit >= 0 ? parseSignedAmount(row[cols.debit]) : NaN;
      amount = Number.isFinite(credit) && credit ? Math.abs(credit) : Number.isFinite(debit) && debit ? -Math.abs(debit) : NaN;
    }
    const description = (cols.description >= 0 ? row[cols.description] || '' : '').replace(/\s+/g, ' ').trim() || 'Sem descrição';
    if (isBalanceLine(description)) continue;
    if (!date || !Number.isFinite(amount)) {
      // Linha de rodapé ou total sem data e sem valor não conta como erro.
      if (row[cols.date] || row[cols.amount] || row[cols.credit] || row[cols.debit]) skipped++;
      continue;
    }
    if (amount === 0) continue;
    items.push({ date, amount, description, importId: '' });
  }
  items.skipped = skipped;
  return items;
}

export function parseStatement(fileName, text) {
  const isOFX = /\.(ofx|qfx)$/i.test(fileName) || /<OFX>|OFXHEADER/i.test(text.slice(0, 2000));
  const items = isOFX ? parseOFX(text) : parseCSV(text);
  if (!items.length) {
    throw new Error(items.skipped ? `Nenhum lançamento entendido: ${items.skipped} linha(s) com data ou valor em formato desconhecido.` : 'Nenhum lançamento encontrado no arquivo.');
  }
  return { format: isOFX ? 'OFX' : 'CSV', items, skipped: items.skipped || 0 };
}

// ---- Preparar a importação ----------------------------------------------

// Lançamento já existe? Mesmo id de importação, ou mesma data + valor + tipo
// + descrição parecida na mesma conta ou cartão (dest: id da conta ou
// "card:<id>"; sem dest, vale qualquer conta).
export function isDuplicate(item, transactions, dest = '') {
  const desc = normalizeText(item.description);
  const sameSource = (t) => !dest || (dest.startsWith('card:') ? t.cardId === dest.slice(5) : t.accountId === dest);
  return transactions.some((t) => (item.importId && t.importId === item.importId)
    || (t.date === item.date && t.amount === Math.abs(item.amount)
      && t.type === (item.amount > 0 ? 'income' : 'expense')
      && normalizeText(t.description || '') === desc && sameSource(t)));
}

// Sugere a categoria usada da última vez em um lançamento com a mesma
// descrição (ou que começa com a mesma palavra).
export function guessCategory(description, type, transactions, categories) {
  const desc = normalizeText(description);
  const first = (s) => normalizeText(s).split(/[^a-z0-9]+/).find(Boolean) || '';
  const firstWord = first(description);
  const valid = new Set(categories.filter((c) => c.type === type).map((c) => c.id));
  const sorted = transactions.filter((t) => t.type === type && valid.has(t.categoryId))
    .sort((a, b) => b.date.localeCompare(a.date));
  const exact = sorted.find((t) => normalizeText(t.description || '') === desc);
  if (exact) return exact.categoryId;
  const similar = firstWord.length >= 4 && sorted.find((t) => first(t.description || '') === firstWord);
  if (similar) return similar.categoryId;
  const fallback = type === 'income' ? ['cat-extra', 'cat-salario'] : ['cat-outros'];
  return fallback.find((id) => valid.has(id)) || [...valid][0] || '';
}
