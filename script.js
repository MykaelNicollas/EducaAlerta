'use strict';

/* ===== Configuração ===== */
const CHAVE = 'educaalerta:registros';
const CHAVE_LEMBRETES = 'educaalerta:lembretes';
// Calendário segue o ano atual: só aceita datas de 1º de janeiro a 31 de dezembro do ano corrente
const ANO = new Date().getFullYear();
const INICIO_ANO = `${ANO}-01-01`, FIM_ANO = `${ANO}-12-31`;
const doAno = (d) => d >= INICIO_ANO && d <= FIM_ANO;
const TIPOS = {
  presenca:    { rotulo: 'Fui à escola',      delta: +2,  cor: 'var(--azul)'      },
  falta:       { rotulo: 'Faltei',            delta: -10, cor: 'var(--vermelho)'  }, // queda maior
  justificada: { rotulo: 'Falta justificada', delta: -4,  cor: 'var(--amarelo)' }, // queda menor
  sem_aula:    { rotulo: 'Sem aula hoje',     delta: 0,   cor: 'var(--mute)' }  // não altera o gráfico
};

/* ===== Utilitários ===== */
const $ = (s) => document.querySelector(s);
function criar(tag, classe, texto) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (texto !== undefined) e.textContent = texto; // textContent evita injeção de HTML
  return e;
}
const paraISO = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const paraBR = (iso) => iso.split('-').reverse().join('/');
const diaDaSemana = (iso) => new Date(iso + 'T00:00:00').getDay(); // 0 = dom, 6 = sáb
const NOMES = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

/* ===== Persistência (localStorage) ===== */
function carregar() {
  try {
    const dados = JSON.parse(localStorage.getItem(CHAVE));
    return Array.isArray(dados) ? dados : null;
  } catch { return null; }
}
function salvar() {
  try { localStorage.setItem(CHAVE, JSON.stringify(registros)); }
  catch { avisar('Não foi possível salvar os dados neste navegador.', 'erro'); }
}

function carregarLembretes() {
  try { const d = JSON.parse(localStorage.getItem(CHAVE_LEMBRETES)); return Array.isArray(d) ? d : []; }
  catch { return []; }
}
function salvarLembretes() {
  try { localStorage.setItem(CHAVE_LEMBRETES, JSON.stringify(lembretes)); }
  catch { avisar('Não foi possível salvar os dados neste navegador.', 'erro'); }
}

/* ===== Pré-população: roda só se o localStorage estiver vazio ===== */
function ultimosDiasUteis(n) {
  const lista = [];
  const d = new Date();
  while (lista.length < n) {
    d.setDate(d.getDate() - 1);
    if (d.getDay() !== 0 && d.getDay() !== 6) lista.unshift(paraISO(d));
  }
  return lista;
}
function exemplosIniciais() {
  const [a, b, c, d] = ultimosDiasUteis(4);
  return [
    { id: 1, data: a, tipo: 'presenca' },
    { id: 2, data: b, tipo: 'falta' },
    { id: 3, data: c, tipo: 'justificada', atividade: 'Prova de Matemática', feito: false },
    { id: 4, data: d, tipo: 'presenca' }
  ];
}

let registros = carregar();
if (!registros || registros.length === 0) {
  registros = exemplosIniciais().filter((r) => doAno(r.data));
  salvar();
}
let lembretes = carregarLembretes();
let relatorioAberto = false;

/* ===== Feedback visual (Nielsen: visibilidade do estado do sistema) ===== */
let tToast;
function avisar(msg, tipo) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = `toast ${tipo} mostrar`;
  clearTimeout(tToast);
  tToast = setTimeout(() => t.classList.remove('mostrar'), 3000);
}

/* ===== Cálculos ===== */
const ordenados = () => registros.filter((r) => doAno(r.data)).sort((a, b) => a.data.localeCompare(b.data)); // só o ano atual

function serie() { // nível de frequência após cada dia letivo (0 a 100)
  let nivel = 100;
  return ordenados().filter((r) => r.tipo !== 'sem_aula').map((r) => {
    nivel = Math.min(100, Math.max(0, nivel + TIPOS[r.tipo].delta));
    return { r, nivel };
  });
}
function resumo() {
  const c = { presenca: 0, falta: 0, justificada: 0 };
  ordenados().forEach((r) => { if (c[r.tipo] !== undefined) c[r.tipo]++; });
  const letivos = c.presenca + c.falta + c.justificada;
  const freq = letivos ? Math.round((c.presenca / letivos) * 100) : 100;
  return { ...c, letivos, freq };
}

/* ===== Renderização (manipulação do DOM) ===== */
function renderResumo() {
  const s = resumo();
  const stats = $('#stats');
  stats.replaceChildren();
  [['Frequência', s.freq + '%'], ['Presenças', s.presenca], ['Faltas', s.falta], ['Justificadas', s.justificada]]
    .forEach(([nome, valor]) => {
      const box = criar('div', 'stat');
      box.append(criar('b', '', String(valor)), criar('span', '', nome));
      stats.append(box);
    });

  const alerta = $('#alerta');
  if (s.freq >= 85)      { alerta.className = 'alerta ok';      alerta.textContent = 'Tudo certo! Sua frequência está boa.'; }
  else if (s.freq >= 75) { alerta.className = 'alerta atencao'; alerta.textContent = 'Atenção: você está perto do limite de 75% de presença.'; }
  else                   { alerta.className = 'alerta perigo';  alerta.textContent = 'Alerta: frequência abaixo de 75%. Risco de reprovação por faltas!'; }
}

function renderGrafico() {
  const g = $('#grafico');
  g.replaceChildren();
  const dados = serie().slice(-14); // últimos 14 dias letivos
  if (!dados.length) { g.append(criar('p', 'vazio', 'Nenhum dia letivo registrado ainda.')); return; }
  const limite = criar('div', 'linha-limite');
  limite.append(criar('span', '', '75%'));
  g.append(limite);
  dados.forEach(({ r, nivel }) => {
    const col = criar('div', 'coluna');
    col.title = `${paraBR(r.data)}: ${TIPOS[r.tipo].rotulo} (nível ${nivel}%)`;
    const barra = criar('div', 'barra');
    barra.style.height = `${Math.max(Math.round(nivel * 1.3), 6)}px`; // 100% = 130px
    barra.style.background = TIPOS[r.tipo].cor;
    col.append(criar('div', 'valor', String(nivel)), barra, criar('div', 'dia', NOMES[diaDaSemana(r.data)]));
    g.append(col);
  });
}

function itensLembretes() {
  const deFalta = ordenados().filter((r) => r.tipo === 'justificada').map((r) => ({
    data: r.data, feito: !!r.feito, texto: r.atividade || 'Atividades do dia', sub: `Falta em ${paraBR(r.data)}`, cor: 'justificada',
    alternar: (v) => { r.feito = v; salvar(); } }));
  const avulsos = lembretes.filter((l) => doAno(l.data)).map((l) => ({
    data: l.data, feito: !!l.feito, texto: l.titulo, sub: `Prazo: ${paraBR(l.data)}`, cor: 'presenca',
    alternar: (v) => { l.feito = v; salvarLembretes(); } }));
  return [...deFalta, ...avulsos].sort((a, b) => (a.feito - b.feito) || a.data.localeCompare(b.data)); // pendentes primeiro
}

function renderLembretes() {
  const ul = $('#lembretes');
  ul.replaceChildren();
  const lista = itensLembretes();
  if (!lista.length) { ul.append(criar('li', 'vazio', 'Sem pendências. Adicione um lembrete ou registre uma falta justificada.')); return; }
  lista.forEach((it) => {
    const li = criar('li', `item ${it.cor}${it.feito ? ' feito' : ''}`);
    const chk = criar('input');
    chk.type = 'checkbox';
    chk.checked = it.feito;
    chk.setAttribute('aria-label', `Marcar como feita: ${it.texto}`);
    chk.addEventListener('change', () => {
      it.alternar(chk.checked);
      renderTudo();
      avisar(chk.checked ? 'Atividade marcada como feita.' : 'Atividade reaberta.', 'sucesso');
    });
    const txt = criar('div', 'texto', it.texto);
    txt.append(criar('small', '', it.sub));
    li.append(chk, txt);
    ul.append(li);
  });
}

function renderHistorico() {
  const ul = $('#historico');
  ul.replaceChildren();
  const lista = ordenados().reverse();
  if (!lista.length) { ul.append(criar('li', 'vazio', 'Nenhum registro. Use o formulário para começar.')); return; }
  lista.forEach((r) => {
    const li = criar('li', `item ${r.tipo}`);
    const txt = criar('div', 'texto', TIPOS[r.tipo].rotulo);
    txt.append(criar('small', '', `${NOMES[diaDaSemana(r.data)]}, ${paraBR(r.data)}`));
    li.append(txt);
    ul.append(li);
  });
}

function renderTudo() { renderResumo(); renderGrafico(); renderLembretes(); renderHistorico(); if (relatorioAberto) gerarRelatorio(); }

/* ===== Formulário: validação e eventos ===== */
const form = $('#form');
const campoData = $('#data');
const campoAtividade = $('#atividade');

campoData.value = paraISO(new Date());
campoData.max = paraISO(new Date());
campoData.min = INICIO_ANO;

function erro(id, msg, campo) {
  $(id).textContent = msg;
  if (campo) campo.classList.toggle('invalido', !!msg);
}
function limparErros() {
  erro('#erro-data', '', campoData); erro('#erro-tipo', ''); erro('#erro-atividade', '', campoAtividade);
}

form.addEventListener('change', (e) => { // mostra o campo de atividade só para falta justificada
  if (e.target.name === 'tipo') $('#bloco-atividade').hidden = e.target.value !== 'justificada';
});

form.addEventListener('submit', (e) => {
  e.preventDefault();
  limparErros();
  const data = campoData.value;
  const marcado = form.querySelector('input[name="tipo"]:checked');
  const atividade = campoAtividade.value.trim();
  let ok = true;

  if (!data) { erro('#erro-data', 'Escolha uma data.', campoData); ok = false; }
  else if (data < INICIO_ANO) { erro('#erro-data', `Só é possível registrar datas de ${ANO}.`, campoData); ok = false; }
  else if (data > paraISO(new Date())) { erro('#erro-data', 'Não é possível registrar dias futuros.', campoData); ok = false; }

  if (!marcado) { erro('#erro-tipo', 'Escolha como foi o dia.'); ok = false; }
  else {
    const fimDeSemana = data && (diaDaSemana(data) === 0 || diaDaSemana(data) === 6);
    if (fimDeSemana && marcado.value !== 'sem_aula') {
      erro('#erro-data', 'Fim de semana não é dia letivo. Use "Sem aula hoje".', campoData); ok = false;
    }
    if (marcado.value === 'justificada' && atividade.length < 3) {
      erro('#erro-atividade', 'Descreva as atividades perdidas (mínimo 3 letras).', campoAtividade); ok = false;
    }
  }
  if (!ok) { avisar('Corrija os campos destacados.', 'erro'); return; }

  const existente = registros.find((r) => r.data === data);
  if (existente) {
    if (!confirm(`Já existe um registro em ${paraBR(data)}. Deseja substituir?`)) return;
    registros = registros.filter((r) => r !== existente);
  }
  const novo = { id: Date.now(), data, tipo: marcado.value };
  if (novo.tipo === 'justificada') { novo.atividade = atividade; novo.feito = false; }
  registros.push(novo);

  salvar();
  renderTudo();
  form.reset();
  $('#bloco-atividade').hidden = true;
  campoData.value = paraISO(new Date());
  avisar('Registro salvo com sucesso!', 'sucesso');
});

renderTudo();

/* Botão "Limpar": volta o formulário ao estado inicial */
$('#limpar').addEventListener('click', () => {
  form.reset();
  limparErros();
  $('#bloco-atividade').hidden = true;
  campoData.value = paraISO(new Date());
});


/* ===== Lembretes avulsos (atividades fora das faltas justificadas) ===== */
const formLem = $('#form-lembrete'), campoLemTexto = $('#lem-texto'), campoLemData = $('#lem-data');
campoLemData.value = paraISO(new Date());
campoLemData.min = INICIO_ANO;
campoLemData.max = FIM_ANO;

formLem.addEventListener('submit', (e) => {
  e.preventDefault();
  const titulo = campoLemTexto.value.trim(), data = campoLemData.value;
  erro('#erro-lem-texto', '', campoLemTexto); erro('#erro-lem-data', '', campoLemData);
  let ok = true;
  if (titulo.length < 3) { erro('#erro-lem-texto', 'Descreva a atividade (mínimo 3 letras).', campoLemTexto); ok = false; }
  if (!data || !doAno(data)) { erro('#erro-lem-data', `Escolha uma data de ${ANO}.`, campoLemData); ok = false; }
  if (!ok) { avisar('Corrija os campos destacados.', 'erro'); return; }
  lembretes.push({ id: Date.now(), titulo, data, feito: false });
  salvarLembretes();
  renderTudo();
  formLem.reset();
  campoLemData.value = paraISO(new Date());
  avisar('Lembrete adicionado!', 'sucesso');
});

/* ===== Relatório de desempenho (semanal ou mensal) ===== */
function intervalo(tipo, qual) { // qual: 0 = atual, 1 = anterior
  const h = new Date();
  if (tipo === 'semanal') {
    const seg = new Date(h.getFullYear(), h.getMonth(), h.getDate() - ((h.getDay() + 6) % 7) - 7 * qual);
    const dom = new Date(seg.getFullYear(), seg.getMonth(), seg.getDate() + 6);
    const sex = new Date(seg.getFullYear(), seg.getMonth(), seg.getDate() + 4);
    return { ini: paraISO(seg), fim: paraISO(dom), boa: 'Semana boa, sem faltas! Continue assim.',
      titulo: `Relatório semanal · ${paraBR(paraISO(seg)).slice(0, 5)} a ${paraBR(paraISO(sex)).slice(0, 5)}` };
  }
  const ini = new Date(h.getFullYear(), h.getMonth() - qual, 1), fim = new Date(h.getFullYear(), h.getMonth() - qual + 1, 0);
  return { ini: paraISO(ini), fim: paraISO(fim), boa: 'Mês excelente, sem nenhuma falta!',
    titulo: `Relatório mensal · ${ini.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })}` };
}

function atualizarPeriodos() {
  const tipo = document.querySelector('input[name="rel-tipo"]:checked').value;
  const sel = $('#rel-periodo'), anterior = sel.value;
  const ops = tipo === 'semanal' ? ['Esta semana', 'Semana passada'] : ['Este mês', 'Mês passado'];
  sel.replaceChildren();
  ops.forEach((t, i) => {
    if (i === 1 && tipo === 'mensal' && new Date().getMonth() === 0) return; // janeiro: mês anterior é de outro ano
    const o = criar('option', '', t); o.value = String(i); sel.append(o);
  });
  if ([...sel.options].some((o) => o.value === anterior)) sel.value = anterior;
}

function gerarRelatorio() {
  const tipo = document.querySelector('input[name="rel-tipo"]:checked').value;
  const p = intervalo(tipo, Number($('#rel-periodo').value));
  const regs = ordenados().filter((r) => r.data >= p.ini && r.data <= p.fim);
  const c = { presenca: 0, falta: 0, justificada: 0 };
  regs.forEach((r) => { if (c[r.tipo] !== undefined) c[r.tipo]++; });
  const letivos = c.presenca + c.falta + c.justificada;
  const pend = [
    ...regs.filter((r) => r.tipo === 'justificada' && !r.feito).map((r) => `${r.atividade} (falta em ${paraBR(r.data)})`),
    ...lembretes.filter((l) => !l.feito && l.data >= p.ini && l.data <= p.fim).map((l) => `${l.titulo} (prazo ${paraBR(l.data)})`)
  ];
  relatorioAberto = true;
  const out = $('#relatorio-saida');
  out.replaceChildren(criar('h3', '', p.titulo));

  const msg = criar('div', 'alerta');
  if (!letivos) { msg.classList.add('atencao'); msg.textContent = 'Nenhum dia letivo registrado neste período.'; }
  else if (c.falta === 0 && c.justificada === 0) { msg.classList.add('ok'); msg.textContent = p.boa; }
  else if (c.falta === 0) { msg.classList.add('atencao'); msg.textContent = `Sem faltas não justificadas, mas houve ${c.justificada} falta(s) justificada(s).`; }
  else { msg.classList.add('perigo'); msg.textContent = `Houve ${c.falta} falta(s) não justificada(s). Cuidado com o limite de 75%.`; }
  out.append(msg);

  const st = criar('div', 'stats');
  [['Frequência', letivos ? Math.round((c.presenca / letivos) * 100) + '%' : '—'], ['Presenças', c.presenca], ['Faltas', c.falta], ['Justificadas', c.justificada]]
    .forEach(([n, v]) => { const b = criar('div', 'stat'); b.append(criar('b', '', String(v)), criar('span', '', n)); st.append(b); });
  out.append(st);

  const bloco = criar('div', pend.length ? 'pendencias' : 'sem-pendencias');
  bloco.append(criar('strong', '', pend.length ? `Atividades pendentes (${pend.length})` : 'Nenhuma atividade pendente neste período.'));
  if (pend.length) { const ul = criar('ul'); pend.forEach((t) => ul.append(criar('li', '', t))); bloco.append(ul); }
  out.append(bloco);

  if (regs.length) {
    const ul = criar('ul', 'lista');
    regs.forEach((r) => {
      const li = criar('li', `item ${r.tipo}`);
      const t = criar('div', 'texto', TIPOS[r.tipo].rotulo);
      t.append(criar('small', '', `${NOMES[diaDaSemana(r.data)]}, ${paraBR(r.data)}`));
      li.append(t); ul.append(li);
    });
    out.append(ul);
  }
}

document.querySelectorAll('input[name="rel-tipo"]').forEach((r) => r.addEventListener('change', () => { atualizarPeriodos(); if (relatorioAberto) gerarRelatorio(); }));
$('#rel-periodo').addEventListener('change', () => { if (relatorioAberto) gerarRelatorio(); });
$('#gerar-relatorio').addEventListener('click', gerarRelatorio);
atualizarPeriodos();
