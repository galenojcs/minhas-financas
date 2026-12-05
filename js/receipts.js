// Comprovantes dos lançamentos: campo "📎 Comprovante" dos formulários,
// fila no aparelho e envio para o Google Drive (pasta visível, por mês).
//
// Salvar um lançamento nunca espera a internet: o arquivo fica na fila do
// aparelho (store "receipts") e o lançamento recebe receipt.pending. Na
// próxima sincronização ele sobe para "Guardião · Comprovantes/ano/mês" e o
// lançamento passa a guardar o id do arquivo (que vai para os outros
// aparelhos pela sincronização normal).
import * as db from './db.js?v=86';
import * as core from './core.js?v=86';
import * as sync from './sync.js?v=86';
import { $, esc, state, toast } from './ui.js?v=86';

const ACCEPT = 'image/*,application/pdf';
const MAX_SIDE = 2000; // fotos maiores são reduzidas (continuam legíveis)

// ---- Campo do formulário ------------------------------------------------

export function receiptFieldHtml(tx) {
  return `<div class="field receipt-field" id="rc-field">
    <label>📎 Comprovante <span class="muted small">(opcional: foto ou PDF)</span></label>
    <div id="rc-box"></div>
    <input type="file" id="rc-file" accept="${ACCEPT}" hidden>
    <p class="muted small" id="rc-hint"></p>
  </div>`;
}

// Liga o campo. Devolve { choice } para o salvar: null (nada mudou),
// { file } (novo ou troca) ou { remove: true }.
export function bindReceiptField(tx, { onChange } = {}) {
  const ctl = { choice: null };
  const input = $('#rc-file');
  let localUrl = '';

  async function draw() {
    const box = $('#rc-box');
    if (!box) return;
    onChange?.(ctl.choice);
    const current = tx?.receipt;
    const hint = $('#rc-hint');
    hint.textContent = state.sync.enabled ? ''
      : 'O comprovante fica guardado neste aparelho e vai para o seu Google Drive quando a sincronização estiver ligada (Ajustes).';
    if (ctl.choice?.file) {
      const f = ctl.choice.file;
      box.innerHTML = `<div class="rc-chip"><span class="rc-ico">${f.type.includes('pdf') ? '📄' : '🖼️'}</span>
        <span class="rc-name">${esc(f.name || 'Comprovante')}<small>${sizeText(f.size)} · vai para o Drive ao salvar</small></span>
        <button type="button" class="chip" data-rc="pick">Trocar</button><button type="button" class="chip" data-rc="clear" aria-label="Tirar o comprovante">✕</button></div>`;
      return;
    }
    if (current && !ctl.choice?.remove) {
      const link = core.receiptLink(current);
      let open = link ? `<a class="chip" href="${esc(link)}" target="_blank" rel="noopener">Abrir</a>` : '';
      let status = link ? `No Drive · ${esc(monthFolderText(current.month || core.monthKey(tx.date)))}` : 'Esperando para subir ao Drive';
      if (!link) {
        const queued = await db.get('receipts', tx.id).catch(() => null);
        if (queued?.blob) {
          if (localUrl) URL.revokeObjectURL(localUrl);
          localUrl = URL.createObjectURL(queued.blob);
          open = `<a class="chip" href="${esc(localUrl)}" target="_blank" rel="noopener">Ver</a>`;
        } else status = 'Enviado por outro aparelho · aparece quando ele sincronizar';
      }
      box.innerHTML = `<div class="rc-chip"><span class="rc-ico">${/pdf/.test(current.type || '') ? '📄' : '🖼️'}</span>
        <span class="rc-name">${esc(current.name || 'Comprovante')}<small>${status}</small></span>
        ${open}<button type="button" class="chip" data-rc="pick">Trocar</button><button type="button" class="chip" data-rc="remove" aria-label="Remover o comprovante">✕</button></div>`;
      return;
    }
    box.innerHTML = `<button type="button" class="btn secondary rc-add" data-rc="pick">📎 Anexar comprovante</button>
      ${ctl.choice?.remove ? '<p class="small warn-text">O comprovante será removido ao salvar (vai para a lixeira do Drive).</p>' : ''}`;
  }

  $('#rc-field').addEventListener('click', (e) => {
    const b = e.target.closest('[data-rc]');
    if (!b) return;
    if (b.dataset.rc === 'pick') input.click();
    if (b.dataset.rc === 'clear') { ctl.choice = null; draw(); }
    if (b.dataset.rc === 'remove') { ctl.choice = { remove: true }; draw(); }
  });
  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (!/^image\/|pdf/i.test(file.type) && !/\.pdf$/i.test(file.name)) { toast('Escolha uma foto ou um PDF.'); return; }
    try {
      const ready = await shrinkImage(file);
      if (ready.size > core.RECEIPT_MAX_BYTES) { toast('Arquivo grande demais (máximo 15 MB).'); return; }
      ctl.choice = { file: ready };
      draw();
    } catch {
      toast('Não foi possível ler este arquivo.');
    }
  });
  draw();
  return ctl;
}

const sizeText = (bytes) => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
function monthFolderText(month) {
  const label = core.monthLabel(month);
  return `pasta ${label.toLowerCase()}`;
}

// Foto do celular (4–8 MB) vira um JPEG de até 2000 px: cabe fácil no Drive
// e continua legível. PDF e imagens pequenas ficam como estão.
async function shrinkImage(file) {
  const named = (blob, name) => Object.assign(blob, { name });
  if (!file.type.startsWith('image/') || /gif|svg/.test(file.type)) return named(file.slice(0, file.size, file.type || 'application/pdf'), file.name);
  if (file.size < 400 * 1024 || typeof createImageBitmap !== 'function') return named(file.slice(0, file.size, file.type), file.name);
  const img = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  img.close?.();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.82));
  if (!blob || blob.size >= file.size) return named(file.slice(0, file.size, file.type), file.name);
  return named(blob, file.name.replace(/\.\w+$/, '') + '.jpg');
}

// ---- Salvar -------------------------------------------------------------

// Aplica a escolha do campo no registro ANTES de salvá-lo (põe ou tira
// record.receipt) e cuida da fila do aparelho.
export async function applyReceipt(record, choice, before = null) {
  if (!choice) return;
  const old = before?.receipt;
  if (old?.fileId) await queueTrash(old.fileId);
  if (choice.remove) {
    delete record.receipt;
    await db.remove('receipts', record.id).catch(() => {});
    return;
  }
  const f = choice.file;
  record.receipt = { pending: true, name: f.name || 'Comprovante', type: f.type || '', size: f.size };
  await db.put('receipts', { key: record.id, txId: record.id, action: 'upload', blob: f, type: f.type, at: Date.now() });
}

// Lançamentos excluídos: o comprovante vai para a lixeira do Drive.
export async function forgetReceipts(txs) {
  for (const t of txs) {
    if (t.receipt?.fileId) await queueTrash(t.receipt.fileId);
    if (t.receipt) await db.remove('receipts', t.id).catch(() => {});
  }
}

async function queueTrash(fileId) {
  await db.put('receipts', { key: `trash:${fileId}`, action: 'trash', fileId, at: Date.now() });
}

// ---- Enviar para o Drive (chamado pela sincronização) -------------------

let running = false;

// Sobe a fila deste aparelho, leva para o mês certo os comprovantes de
// lançamentos que mudaram de data e esvazia a lixeira pendente. Devolve
// quantos lançamentos mudaram (para salvar e sincronizar de novo).
export async function processReceipts(token) {
  if (running) return 0;
  running = true;
  const changed = [];
  try {
    const queue = await db.getAll('receipts');
    for (const item of queue) {
      if (item.action === 'trash') {
        await sync.trashFile(token, item.fileId);
        await db.remove('receipts', item.key);
        continue;
      }
      const t = state.transactions.find((x) => x.id === item.txId);
      if (!t || !t.receipt?.pending) { await db.remove('receipts', item.key); continue; }
      const month = core.monthKey(t.date);
      const folder = await sync.receiptFolder(token, core.receiptFolders(t.date));
      const name = core.receiptFileName(t, item.type);
      const fileId = await sync.uploadReceipt(token, folder, name, item.blob);
      // Durante o envio a pessoa pode ter trocado o arquivo ou excluído o
      // lançamento: aí este arquivo já não vale e vai para a lixeira.
      const now = state.transactions.find((x) => x.id === t.id);
      const still = await db.get('receipts', item.key);
      if (now?.receipt?.pending && still?.at === item.at) {
        now.receipt = { fileId, name, type: item.type || '', month };
        changed.push(now);
        await db.remove('receipts', item.key);
      } else {
        await sync.trashFile(token, fileId);
        if (!now && still?.at === item.at) await db.remove('receipts', item.key);
      }
    }
    for (const t of core.receiptsToMove(state.transactions)) {
      const folder = await sync.receiptFolder(token, core.receiptFolders(t.date));
      await sync.moveFile(token, t.receipt.fileId, folder);
      t.receipt = { ...t.receipt, month: core.monthKey(t.date) };
      changed.push(t);
    }
  } finally {
    if (changed.length) await db.putMany('transactions', changed);
    running = false;
  }
  return changed.length;
}

// Quantos comprovantes deste aparelho ainda esperam o Drive.
export async function pendingCount() {
  try { return (await db.getAll('receipts')).filter((r) => r.action === 'upload').length; } catch { return 0; }
}
