// Leitura de extratos bancários (CSV e OFX). Funções puras, sem tela:
// devolvem uma lista de { date, amount, description, importId }, em que
// amount é em centavos, positivo = entrada e negativo = saída.
import { parseAmount, normalizeText } from './core.js?v=11';

// Arquivos de bancos brasileiros costumam vir em Windows-1252 (Latin-1).
export function decodeText(buffer) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer).replace(/^﻿/, '');
  } catch {
    return new TextDecoder('windows-1252').decode(buffer);
  }
}

// Aceita 31/12/2024, 31/12/24, 31-12-2024, 2024-12-31 e 20241231.
export function parseDate(text) {
  const s = String(text || '').trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/) || s.match(/^(\d{4})(\d{2})(\d{2})/);
  if (m) return valid(m[1], m[2], m[3]);
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/);
  if (m) {
    const y = m[3].length === 2 ? `20${m[3]}` : m[3];
    return valid(y, m[2].padStart(2, '0'), m[1].padStart(2, '0'));
  }
  return null;
}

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

export function parseOFX(text) {
  const items = [];
  const blocks = text.split(/<STMTTRN>/i).slice(1);
  const tag = (block, name) => {
    const m = block.match(new RegExp(`<${name}>([^<\\r\\n]*)`, 'i'));
    return m ? m[1].trim() : '';
  };
  for (const raw of blocks) {
    const block = raw.split(/<\/STMTTRN>/i)[0];
    const date = parseDate(tag(block, 'DTPOSTED'));
    const amount = parseSignedAmount(tag(block, 'TRNAMT').replace(',', '.'));
    if (!date || !Number.isFinite(amount) || amount === 0) continue;
    const memo = tag(block, 'MEMO');
    const name = tag(block, 'NAME');
    const description = (memo && name && !memo.includes(name) ? `${name} ${memo}` : memo || name || 'Sem descrição')
      .replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
    const fitId = tag(block, 'FITID');
    items.push({ date, amount, description, importId: fitId ? `ofx:${fitId}` : '' });
  }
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
  credit: /credito|entrada/,
  debit: /debito|saida/,
};

function findColumns(header) {
  const names = header.map((h) => normalizeText(h));
  const find = (re, skip = []) => names.findIndex((n, i) => n && re.test(n) && !skip.includes(i));
  const date = find(COLUMN_NAMES.date);
  const credit = find(COLUMN_NAMES.credit, [date]);
  const debit = find(COLUMN_NAMES.debit, [date, credit]);
  const amount = find(COLUMN_NAMES.amount, [date, credit, debit]);
  const description = find(COLUMN_NAMES.description, [date, amount, credit, debit]);
  if (date < 0 || (amount < 0 && credit < 0 && debit < 0)) return null;
  return { date, description, amount, credit, debit };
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
  return { date, description, amount, credit: -1, debit: -1 };
}

export function parseCSV(text) {
  const rows = splitCSV(text, detectSeparator(text));
  if (!rows.length) return [];
  let cols = findColumns(rows[0]);
  let start = 1;
  if (!cols) { cols = guessColumns(rows[0]); start = 0; }
  if (!cols) throw new Error('Não encontrei as colunas de data e valor neste arquivo.');
  const items = [];
  for (const row of rows.slice(start)) {
    const date = parseDate(row[cols.date]);
    let amount;
    if (cols.amount >= 0 && row[cols.amount]) amount = parseSignedAmount(row[cols.amount]);
    else {
      const credit = cols.credit >= 0 ? parseSignedAmount(row[cols.credit]) : NaN;
      const debit = cols.debit >= 0 ? parseSignedAmount(row[cols.debit]) : NaN;
      amount = Number.isFinite(credit) && credit ? Math.abs(credit) : Number.isFinite(debit) && debit ? -Math.abs(debit) : NaN;
    }
    if (!date || !Number.isFinite(amount) || amount === 0) continue;
    const description = (cols.description >= 0 ? row[cols.description] : '').replace(/\s+/g, ' ').trim() || 'Sem descrição';
    items.push({ date, amount, description, importId: '' });
  }
  return items;
}

export function parseStatement(fileName, text) {
  const isOFX = /\.(ofx|qfx)$/i.test(fileName) || /<OFX>|OFXHEADER/i.test(text.slice(0, 2000));
  const items = isOFX ? parseOFX(text) : parseCSV(text);
  if (!items.length) throw new Error('Nenhum lançamento encontrado no arquivo.');
  return { format: isOFX ? 'OFX' : 'CSV', items };
}

// ---- Preparar a importação ----------------------------------------------

// Lançamento já existe? Mesmo id de importação, ou mesma data + valor + tipo
// + descrição parecida.
export function isDuplicate(item, transactions) {
  const desc = normalizeText(item.description);
  return transactions.some((t) => (item.importId && t.importId === item.importId)
    || (t.date === item.date && t.amount === Math.abs(item.amount)
      && t.type === (item.amount > 0 ? 'income' : 'expense')
      && normalizeText(t.description || '') === desc));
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
