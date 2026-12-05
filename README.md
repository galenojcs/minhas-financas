# Guardião — finanças pessoais (PWA)

App de finanças pessoais que se instala no celular (Android e iPhone) e funciona sem internet.
Os dados ficam guardados só no aparelho (IndexedDB).

## Funções
- Receitas, despesas e transferências com valor, descrição, categoria, conta e data
- Lançamento rápido: atalhos "⚡ Repetir" com os lançamentos mais frequentes (um toque preenche tudo),
  categoria e conta sugeridas pela descrição e atalhos "Nova despesa" / "Nova receita" ao segurar o ícone do app
- Várias contas (Carteira, bancos) com saldo inicial
- Investimentos (Tesouro, CDB, poupança, corretora): aplicar e resgatar são transferências, não despesas;
  "Atualizar o valor" guarda a diferença como rendimento (não conta como receita). O saldo atual mostra só
  as contas comuns e o investido aparece à parte, com quanto rendeu no mês e no total
- Situação pago/pendente: saldo atual (só o que foi pago) e saldo previsto no fim do mês
- Lançamentos parcelados (divide o total) e fixos mensais (repete o valor)
- Cartões de crédito: limite, fechamento, vencimento, fatura aberta/fechada/paga/vencida,
  compras parceladas na fatura certa, pagamento total ou parcial, adiantamento de fatura (aberta ou fechada,
  com valor próprio que abate da fatura), reembolso/estorno no cartão (abate da fatura e do gasto da categoria)
  pagar uma fatura com o limite de outro cartão (à vista ou parcelado, com juros à parte)
  e "melhor cartão para comprar hoje"
- Juros e multas: ao marcar como paga uma conta vencida, o app pergunta quanto saiu de fato e guarda a diferença
  como juros/multa; encargos do cartão (rotativo, multa, IOF) lançados na fatura; juros das parcelas de dívidas
  (parcelamento de fatura, fatura paga com outro cartão e empréstimos com o valor emprestado informado).
  Relatório "Juros" do mês (por atraso x juros de parcelas, comparação e últimos 12 meses), passo no
  "Meu desempenho" e quadro de fechamento do mês no Início
- O Ralo: juros, multas e encargos mês a mês (12 meses), com quanto foi por atraso, o pior mês e quantas horas
  ou dias da sua renda média foram só para pagar juros. Fica em Ajustes e no quadro do Início
- Navegação entre meses
- Planejamento mensal em 3 passos: renda + % de economia → orçamento; limite por categoria
  (com sugestão do que foi gasto no mês passado); cartão pela data da compra ou da fatura.
  Copiar do mês anterior, gastos fora do planejamento e alerta a partir de 80%
- Gráficos: despesas por categoria e receitas x despesas dos últimos 6 meses
- Relatórios: despesas ou receitas por categoria, por dia do mês (linha) e balanço mensal (3, 6 ou 12 meses)
- Busca em todos os meses (descrição, categoria, conta, cartão, valor) e filtros por conta/cartão, categoria e situação;
  saldo no fim de cada dia na lista
- Calendário de contas a pagar e a receber, com faturas dos cartões
- Lembretes: quadro "Contas a vencer" na tela inicial e notificações no Android (app instalado pelo Chrome)
- Objetivos: metas de economia com valor, prazo e quanto guardar por mês
- Tags nos lançamentos (busca, filtro e relatório por tag)
- Comprovantes: em qualquer lançamento (despesa, receita, transferência, pagamento de fatura, golpe crítico)
  dá para anexar uma foto ou PDF. Com o Google Drive ligado, ele vai para a pasta visível
  `Guardião · Comprovantes/ano/mês` (o mês da data do lançamento; se a data mudar, o arquivo muda de pasta).
  Sem internet, fica guardado no aparelho e sobe na próxima sincronização. Fotos grandes são reduzidas
- Importar extrato do banco (CSV ou OFX), com revisão, categoria sugerida e aviso de repetidos
- Exportar lançamentos em CSV (abre no Excel e no Google Planilhas)
- Categorias personalizáveis
- Chefões: cada dívida (consignado, empréstimo, financiamento, parcelamento de fatura) é um chefão cuja vida é o
  que falta pagar; parcelas criadas sozinhas, golpe crítico ao amortizar, cura com atraso, vitória e Salão dos
  derrotados. Fatura de cartão vencida e não paga inteira vira chefão sozinha
- Herói (Guerreiro, Maga, Arqueira ou Ladino): vida = dinheiro livre do mês, escudo = reserva de emergência,
  nível e experiência pelos hábitos, equipamentos conquistados e pergaminho que simula pagamento extra
- Tema automático, claro ou escuro
- Sincronização entre aparelhos pelo Google Drive (pasta escondida do próprio usuário)
- Backup: exportar e importar um arquivo `.json`
- Proteção dos dados: pede ao navegador para não apagar os dados sozinho e avisa quando a sincronização
  está parada há mais de 7 dias ou quando não há nenhuma cópia há mais de 30 dias

## Estrutura
| Arquivo | Papel |
|---|---|
| `js/core.js` | Regras e cálculos (sem tela, sem banco): é reaproveitado no Android |
| `js/db.js` | Salva os dados no aparelho e faz o backup |
| `js/charts.js` | Gráficos em SVG, sem bibliotecas |
| `js/statement.js` | Leitura de extratos CSV e OFX (sem tela) |
| `js/sync.js` + `js/config.js` | Sincronização com o Google Drive |
| `js/receipts.js` | Comprovantes: campo dos formulários, fila no aparelho e envio para a pasta do Drive |
| `js/bosses-art.js` | Chefões da Arena: imagem, movimento e marcas de cada fase |
| `js/hero.js` + `js/hero-art.js` | Regras e desenhos do herói |
| `img/herois/`, `img/chefoes/` | Ilustrações dos personagens (WebP com fundo transparente) |
| `design/` | Arte original (`personagens.jpg`) e `recortar.py`, que gera as imagens de `img/` |
| `js/app.js` | Ponto de entrada: liga os eventos e começa (importá-lo inicia o app) |
| `js/data.js` | Carrega os dados do aparelho para a memória, com as correções de versões antigas |
| `js/rows.js` | Linha de um lançamento (usada na lista, nas faturas e na Arena) |
| `js/ui.js` | Estado do app, painel inferior, avisos e tema |
| `js/views.js` | Telas principais (início, lançamentos, calendário, relatórios, contas, orçamento, ajustes) |
| `js/forms.js` | Formulários de lançamento, conta, cartão, fatura, planejamento e categorias |
| `js/goals-ui.js` | Objetivos |
| `js/arena.js` | Arena: herói e chefões |
| `js/files.js` | Backup, CSV, importação de extrato e lembretes |
| `js/sync-ui.js` | Telas e controle da sincronização |
| `tests/` | Testes das contas de dinheiro (`tests/index.html`) e conferência dos desenhos (`tests/arte.html`) |
| `sw.js` + `manifest.webmanifest` | Instalação e funcionamento offline |

## Rodar no PC
```powershell
python -m http.server 8080
```
Depois, abra http://localhost:8080.

Testes: com o servidor ligado, abra http://localhost:8080/tests/ (regras, extratos, sincronização e banco) e
http://localhost:8080/tests/telas.html (abre todas as telas e painéis) e confira se tudo passa antes de publicar.
Os dois usam bancos de teste à parte: seus dados não são tocados.
A cada envio para o GitHub, os testes das regras rodam sozinhos (aba Actions); com o Node instalado, `npm test` faz o mesmo no PC.
Desenhos: http://localhost:8080/tests/arte.html mostra todos os heróis e chefões em todas as fases.

## Usar no celular
O PWA precisa estar num endereço `https`. O jeito mais simples e gratuito é o GitHub Pages:
envie esta pasta para um repositório e, em Settings → Pages, escolha Source = "GitHub Actions".
A cada envio para a `main`, o GitHub roda os testes e só publica se todos passarem
(`.github/workflows/testes.yml`). No celular, abra o link e escolha
"Adicionar à tela inicial" ou "Instalar app".

Ao alterar arquivos do app, rode `python versao.py <número>` (ex.: `python versao.py 11`) antes de publicar.
Ele muda a versão em todos os arquivos, para os celulares baixarem tudo de novo sem misturar arquivos antigos.

## Sincronização (Google Drive)
O `js/config.js` tem o ID do cliente OAuth do projeto "Minhas Financas" no Google Cloud
(não é segredo). O app está em modo de teste: só quem estiver em Google Auth Platform → Público →
Usuários de teste consegue entrar. Endereços autorizados: `https://galenojcs.github.io` e `http://localhost:8080`.

## Futuro: app Android nativo
1. Instalar o Node.js e o Android Studio.
2. Adicionar o Capacitor: `npm init -y`, `npm i @capacitor/core @capacitor/cli @capacitor/android`, `npx cap init`, `npx cap add android`.
3. Os dados do PWA não passam sozinhos para o app: exporte o backup no PWA e importe no app.
