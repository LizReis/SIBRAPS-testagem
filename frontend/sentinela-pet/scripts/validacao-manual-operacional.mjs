import assert from 'node:assert/strict';
import { createServer, request } from 'node:http';
import { readFile, mkdir, writeFile, rename } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { createRequire } from 'node:module';
import { once } from 'node:events';

const build = resolve(process.argv[2]);
const output = resolve(process.argv[3]);
const senha = process.env.SIBRAPS_DEV_FIXTURE_PASSWORD;
assert(senha?.length >= 16, 'A jornada exige uma senha sintética efêmera.');
const { chromium } = createRequire(resolve(process.env.PLAYWRIGHT_PREFIX, 'package.json'))('playwright');
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ico': 'image/x-icon' };
const proxy = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  if (url.pathname.startsWith('/api/')) {
    const upstream = request({ hostname: '127.0.0.1', port: 8080, path: url.pathname + url.search,
      method: req.method, headers: req.headers }, response => {
      res.writeHead(response.statusCode, response.headers);
      response.pipe(res);
    });
    upstream.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end(); });
    req.pipe(upstream);
    return;
  }
  const arquivo = resolve(build, '.' + url.pathname);
  if (!arquivo.startsWith(build + sep) && arquivo !== build) { res.writeHead(403).end(); return; }
  try {
    const destino = extname(arquivo) ? arquivo : resolve(build, 'index.html');
    const conteudo = await readFile(destino);
    res.writeHead(200, { 'Content-Type': mime[extname(destino)] ?? 'application/octet-stream' });
    res.end(conteudo);
  } catch { res.writeHead(404).end(); }
});
proxy.listen(0, '127.0.0.1');
await once(proxy, 'listening');
const base = 'http://127.0.0.1:' + proxy.address().port;
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE });
const nome = 'Pessoa Sintética Validação';
const cpf = '52998224725';
const fases = [];

async function fase(nomeFase, fn) {
  await fn();
  fases.push(nomeFase);
  console.log('PASS ' + nomeFase);
}

async function aguardarExpansao(page, botao, aberto) {
  await botao.and(page.locator(`[aria-expanded="${aberto}"]`)).waitFor();
}

async function resposta(page, metodo, rota, status, filtro = () => true) {
  const r = await page.waitForResponse(response => {
    const url = new URL(response.url());
    return url.pathname === rota && response.request().method() === metodo && filtro(url);
  });
  assert.equal(r.status(), status, metodo + ' ' + rota);
  return r;
}

async function login(perfil, grupo) {
  const context = await browser.newContext({ locale: 'pt-BR', timezoneId: 'America/Bahia' });
  await context.route('**/*', route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  await page.clock.install({ time: new Date('2026-11-24T11:00:00Z') });
  await page.goto(base + '/login');
  const icone = page.locator('.logo-icon use[href="icons/sibraps.svg#diversity_1"]');
  await icone.waitFor();
  await page.waitForFunction(() => document.querySelector('.logo-icon use')?.getBBox().width > 0);
  await page.locator('#email').fill(perfil.toLowerCase() + '.' + grupo + '@test.local');
  await page.locator('#password').fill(senha);
  const [sessao] = await Promise.all([resposta(page, 'POST', '/api/auth/login', 200),
    page.locator('button[type=submit]').click()]);
  await page.waitForURL('**/inicio');
  await page.waitForFunction(() => document.querySelector('.sidebar .logo-icon use')?.getBBox().width > 0);
  const token = (await sessao.json()).token;
  const consulta = async (rota, status = 200, data) => {
    const r = await page.request.fetch(base + rota, { method: data ? 'POST' : 'GET', data,
      headers: { Authorization: 'Bearer ' + token } });
    assert.equal(r.status(), status, rota);
    return r.json();
  };
  const me = await consulta('/api/usuarios/me');
  assert.equal(me.tipoUsuario, perfil);
  return { page, consulta, me };
}

try {
  await mkdir(output, { recursive: true });
  let profissional, recepcao, admin, cadastro, grupo, reservaPropria;
  await fase('login dos três perfis e símbolo oficial renderizado', async () => {
    profissional = await login('PROFISSIONAL', 'a');
    recepcao = await login('RECEPCAO', 'b');
    admin = await login('ADMINISTRADOR', 'a');
    assert.notEqual(profissional.me.usfAtuacao.id, recepcao.me.usfAtuacao.id);
  });
  const { page } = profissional;
  await fase('USFs na API e no formulário', async () => {
    const unidades = await profissional.consulta('/api/unidades-saude');
    assert.deepEqual(unidades.map(u => u.cnes), ['9000001', '9000002']);
    await page.goto(base + '/pacientes/novo');
    await page.locator('#usfReferencia option').filter({ hasText: 'USF sintética A' }).waitFor({ state: 'attached' });
  });
  await fase('pesquisa exata ausente e cadastro imediato com primeiro vínculo', async () => {
    await profissional.consulta('/api/pacientes', 404, {
      nome, nomeMae: 'Responsável Sintética', dataNascimento: '1984-12-05',
      cpf, cns: '700000000000005', telefone: '81999990001', sexo: 'FEMININO', racacor: 'PARDA',
      usfReferencia: { id: profissional.me.usfAtuacao.id }, capsReferencia: 'CAPS_AD',
      tipoAcompanhamento: 'AMBOS', situacaoRua: true, profissionalReferenciaId: '00000000-0000-4000-8000-000000000001',
    });
    await page.locator('#cpf-existente').fill(cpf);
    const [ausente] = await Promise.all([resposta(page, 'POST', '/api/pacientes/cadastro-unico/conferencia', 404),
      page.getByRole('button', { name: 'Conferir cadastro existente' }).click()]);
    assert.equal((await ausente.json()).code, 'PATIENT_NOT_FOUND');
    await page.waitForFunction(() => document.activeElement?.id === 'nome');
    assert.equal((await page.locator('#cpf').inputValue()).replace(/\D/g, ''), cpf);
    for (const [id, valor] of Object.entries({ nome, nomeMae: 'Responsável Sintética', dataNascimento: '1984-12-05',
      cns: '700000000000005', telefone: '81999990001' })) await page.locator('#' + id).fill(valor);
    for (const [id, valor] of Object.entries({ sexo: 'FEMININO', racacor: 'PARDA', capsReferencia: 'CAPS_AD', tipoAcompanhamento: 'AMBOS' }))
      await page.locator('#' + id).selectOption(valor);
    await page.locator('#situacaoRua').selectOption({ label: 'Sim' });
    const usf = page.locator('#usfReferencia');
    await page.waitForFunction(() => document.querySelector('#usfReferencia')?.selectedOptions[0]?.textContent?.trim() === 'USF sintética A');
    assert(await usf.locator('option').filter({ hasText: 'USF sintética B' }).evaluate(opcao => opcao.disabled));
    const [criado] = await Promise.all([resposta(page, 'POST', '/api/pacientes', 201),
      page.locator('#form-novo-paciente button[type=submit]').click()]);
    cadastro = await criado.json();
    assert(cadastro.paciente && cadastro.vinculo);
    await page.getByRole('heading', { name: nome, exact: true }).waitFor();
  });
  await fase('lista, painel, início e busca ativa com escopo local', async () => {
    await page.goto(base + '/pacientes');
    await page.getByText(nome, { exact: true }).waitFor();
    const lista = await profissional.consulta('/api/pacientes/pesquisa?status=ATIVO');
    assert.equal(lista.totalRegistros, 1);
    assert.equal(lista.pacientes[0].vinculo, cadastro.vinculo);
    assert.equal((await profissional.consulta('/api/painel/resumo')).totalPacientesAtivos, 1);
    assert.equal((await profissional.consulta('/api/inicio/resumo')).totalPacientesAtivos, 1);
    const busca = await profissional.consulta('/api/pacientes/busca-ativa?requisicao=' + crypto.randomUUID());
    assert.equal(busca.alertas.length, 0);
    assert.equal((await recepcao.consulta('/api/pacientes/pesquisa?q=' + cpf)).totalRegistros, 0);
    await recepcao.consulta('/api/pacientes/' + cadastro.paciente + '/detalhe', 404);
  });
  await fase('seleção clínica local e agendamento na própria agenda profissional', async () => {
    const p = profissional.page;
    await p.goto(base + '/agenda/novo');
    await p.locator('#busca').fill(cpf);
    await p.getByRole('option').filter({ hasText: nome }).click();
    await p.getByText('Como profissional, você agenda e remarca apenas na sua própria agenda.').waitFor();
    assert.equal(await p.locator('#prof').inputValue(), profissional.me.idPublico);
    assert(await p.locator('#prof').isDisabled());
    const dia = p.locator('[data-dia="2026-11-25"]');
    await dia.waitFor();
    assert(await dia.isEnabled());
    assert(await p.locator('[data-dia="2026-11-23"]').isDisabled());
    await p.getByRole('button', { name: 'Próximo mês' }).click();
    await p.locator('[data-dia="2026-12-01"]').waitFor();
    await p.getByRole('button', { name: 'Mês anterior' }).click();
    await dia.click();
    await p.locator('.turns button').filter({ hasText: /Manhã|Manha/i }).click();
    await p.getByRole('button', { name: '09:00 disponível', exact: true }).click();
    for (const width of [1280, 390]) {
      await p.setViewportSize({ width, height: 850 });
      assert(await p.locator('.steps > .actions').evaluate(el =>
        Math.abs(el.getBoundingClientRect().right - el.previousElementSibling.getBoundingClientRect().right) < 2));
    }
    await p.setViewportSize({ width: 1280, height: 850 });
    const [reserva] = await Promise.all([resposta(p, 'POST', '/api/agendamentos', 201),
      p.getByRole('button', { name: 'Confirmar agendamento', exact: true }).click()]);
    reservaPropria = await reserva.json();
    assert.equal(reservaPropria.situacaoReserva, 'AGENDADA');
    assert.equal(reservaPropria.usuarioId, profissional.me.idPublico);
  });
  await fase('agendamentos renderizados após HTTP sem interação', async () => {
    const p = profissional.page;
    const pessoa = '/pacientes/detalhes/' + cadastro.paciente;
    await p.goto(base + pessoa + '?vinculo=' + cadastro.vinculo);
    const retorno = p.getByRole('link', { name: 'Agendamentos', exact: true });
    await Promise.all([resposta(p, 'GET', '/api/pacientes/' + cadastro.paciente + '/agendamentos', 200), retorno.click()]);
    await p.getByRole('heading', { name: new RegExp(nome) }).waitFor();
    await p.locator('tbody').getByText('09:00', { exact: true }).waitFor();
    const novaReserva = p.getByRole('link', { name: 'Novo atendimento', exact: true });
    await novaReserva.waitFor();
    assert(await novaReserva.evaluate(link => {
      const card = link.closest('main').querySelector('.card');
      const botao = link.getBoundingClientRect();
      const lista = card.getBoundingClientRect();
      return Math.abs(lista.top - botao.bottom - 16) <= 1 && Math.abs(lista.left - botao.left) <= 1;
    }));
    assert.equal(new URL(p.url()).searchParams.get('vinculo'), cadastro.vinculo);
  });
  await fase('confirmação explícita na outra unidade e seleção em grupo', async () => {
    const p = recepcao.page;
    await p.goto(base + '/pacientes/novo');
    await p.locator('#cpf-existente').fill(cpf);
    await p.getByRole('button', { name: 'Conferir cadastro existente' }).click();
    await p.getByRole('heading', { name: 'Confira com o usuário antes de continuar' }).waitFor();
    const confirmar = p.getByRole('button', { name: 'Confirmar e vincular à minha unidade' });
    assert(await confirmar.isDisabled());
    await p.locator('app-cadastro-existente input[type=checkbox]').check();
    await p.locator('#modalidade-vinculo').selectOption('GRUPO_TERAPEUTICO');
    await Promise.all([resposta(p, 'POST', '/api/pacientes/cadastro-unico/confirmar-vinculo', 204), confirmar.click()]);
    await p.getByRole('button', { name: 'Voltar à lista de usuários' }).click();
    await p.getByText(nome, { exact: true }).waitFor();
    const detalhe = await recepcao.consulta('/api/pacientes/' + cadastro.paciente + '/detalhe');
    assert.notEqual(detalhe.paciente.vinculo, cadastro.vinculo);
    assert.equal(detalhe.paciente.indicadores.tipoAcompanhamento, 'GRUPO_TERAPEUTICO');
    assert.deepEqual(await recepcao.consulta('/api/pacientes/' + cadastro.paciente + '/agendamentos'), []);
    await p.goto(base + '/grupos-terapeuticos/novo');
    await p.locator('#paciente').fill(cpf);
    await p.locator('ul.results button').filter({ hasText: nome }).waitFor();
  });
  await fase('pendências abaixo de Relatórios somente para administradores', async () => {
    const menu = admin.page.getByRole('navigation', { name: 'Menu principal' });
    await menu.getByRole('link', { name: 'Pendências clínicas' }).waitFor();
    assert.deepEqual((await menu.getByRole('link').allTextContents()).slice(-3).map(t => t.trim()),
      ['Relatórios', 'Pendências clínicas', 'Auditoria']);
    await Promise.all([resposta(admin.page, 'GET', '/api/relatorios/pendencias', 200),
      menu.getByRole('link', { name: 'Pendências clínicas' }).click()]);
    await admin.page.getByRole('heading', { name: 'Pendências clínicas' }).waitFor();
    for (const pessoa of [profissional, recepcao]) {
      await pessoa.page.getByRole('navigation', { name: 'Menu principal' })
        .getByRole('link', { name: 'Usuários', exact: true }).waitFor({ state: 'attached' });
      assert.equal(await pessoa.page.getByRole('link', { name: 'Pendências clínicas' }).count(), 0);
      assert.equal(await pessoa.page.getByRole('link', { name: 'Auditoria', exact: true }).count(), 0);
      await pessoa.consulta('/api/relatorios/pendencias', 403);
    }
  });
  await admin.page.screenshot({ path: resolve(output, 'pendencias-administrador.png') });
  await fase('agenda usa a mesma textura nos eventos, no resumo e na legenda', async () => {
    const p = admin.page;
    await p.goto(base + '/agenda');
    const data = '2026-11-25';
    const [consultaAgenda] = await Promise.all([
      resposta(p, 'GET', '/api/agendamentos/agenda', 200, url =>
        url.searchParams.get('dataInicio') === data && url.searchParams.get('dataFim') === data &&
        !url.searchParams.has('profissionalId')),
      p.getByRole('button', { name: 'Selecionar ' + data, exact: true }).click(),
    ]);
    const registros = await consultaAgenda.json();
    assert.equal(registros.filter(a => a.situacaoReserva === 'AGENDADA').length, 1);
    assert(registros.some(a => a.id === reservaPropria.id && a.dataAgendamento === data &&
      a.situacaoReserva === 'AGENDADA'), 'A agenda deve retornar a reserva criada neste cenário.');
    await p.getByRole('button', { name: 'Data selecionada ' + data, exact: true }).waitFor();
    await p.locator('.day-view .appointment-card').filter({ hasText: nome }).filter({ hasText: '09:00' }).waitFor();
    const marca = 'pattern-agendado';
    const textura = locator => locator.evaluate(elemento => getComputedStyle(elemento).backgroundImage);
    const lenda = p.locator('.legend-card .legend-item').filter({ hasText: 'Reserva: Agendada' });
    await lenda.locator('.' + marca).waitFor();
    const esperado = await textura(lenda.locator('.' + marca));
    assert.match(esperado, /gradient/);
    const resumo = p.locator('.summary-line').filter({ hasText: 'Reserva: Agendada' });
    assert.equal(await textura(resumo.locator('.' + marca)), esperado);
    await resumo.locator('strong').filter({ hasText: /^1$/ }).waitFor();
    assert.equal(await resumo.locator('strong').textContent(), '1');
    for (const [modo, seletor] of [['Dia', '.day-view'], ['Semana', '.week-view'], ['Mês', '.month-view']]) {
      await p.getByRole('button', { name: modo, exact: true }).click();
      await p.waitForFunction(({ seletor, marca, esperado }) => {
        const indicador = document.querySelector(seletor + ' .' + marca);
        return indicador && getComputedStyle(indicador).backgroundImage === esperado;
      }, { seletor, marca, esperado });
    }
    await p.getByRole('button', { name: 'Dia', exact: true }).click();
    await p.locator('.day-view .' + marca).waitFor();
    const comandos = p.getByRole('button', { name: '+ Novo Atendimento', exact: true });
    assert(await comandos.evaluate(elemento => elemento.getBoundingClientRect().right <= innerWidth));
    await p.screenshot({ path: resolve(output, 'agenda-texturas.png'), fullPage: true });
  });
  await fase('auditoria administrativa separada do resumo operacional', async () => {
    const p = admin.page;
    await p.goto(base + '/painel');
    const painel = p.locator('app-busca-ativa-local');
    await painel.getByRole('link', { name: 'Ver auditoria' }).waitFor();
    assert.equal(await painel.locator('.audit-item').count(), 0);
    await painel.getByRole('link', { name: 'Ver auditoria' }).click();
    await p.getByRole('heading', { name: 'Auditoria', exact: true }).waitFor();
    const trilha = await admin.consulta('/api/auditoria/busca-ativa');
    const evento = trilha.content.find(item => item.tipoEvento === 'CONSULTA_LISTA_BUSCA_ATIVA');
    assert(evento?.nomeAutor);
    assert.equal(evento.nomeUnidade, 'USF sintética A');
    const consulta = p.locator('.audit-item').filter({ hasText: 'Consulta de alertas' }).first();
    await consulta.locator(':scope > summary').click();
    await consulta.getByText(evento.nomeAutor, { exact: true }).waitFor();
    await consulta.getByText(evento.nomeUnidade, { exact: true }).waitFor();
    await consulta.getByText('Lista de alertas da unidade', { exact: true }).waitFor();
    const tecnico = consulta.locator('.audit-technical');
    assert(!(await tecnico.getByText(evento.id, { exact: true }).isVisible()));
    await tecnico.locator('summary').click();
    await tecnico.getByText(evento.id, { exact: true }).waitFor();
    await tecnico.getByText(evento.unidade, { exact: true }).waitFor();
    await tecnico.locator('summary').click();
    await p.screenshot({ path: resolve(output, 'auditoria-desktop.png'), animations: 'disabled' });
    await p.setViewportSize({ width: 390, height: 844 });
    await p.waitForFunction(() => document.querySelector('.menu-button')?.getAttribute('aria-expanded') === 'false');
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await p.screenshot({ path: resolve(output, 'auditoria-390px.png'), animations: 'disabled' });
    await p.goto(base + '/pendencias-clinicas');
    await p.getByText('Nenhuma solicitação nesta página.', { exact: true }).waitFor();
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await p.screenshot({ path: resolve(output, 'pendencias-390px.png'), animations: 'disabled' });
  });
  await fase('modais mantêm foco, ações e campos em tela estreita', async () => {
    const p = admin.page;
    await p.goto(base + '/pacientes/detalhes/' + cadastro.paciente + '?vinculo=' + cadastro.vinculo);
    const abrirAcompanhamento = p.getByRole('button', { name: 'Configurar vínculo' });
    await abrirAcompanhamento.waitFor();
    const acoes = p.locator('.head-actions').locator('a, button');
    assert.deepEqual((await acoes.allTextContents()).map(texto => texto.trim()),
      ['Voltar', 'Editar Cadastro', 'Configurar vínculo', 'Inativar vínculo']);
    const inativar = p.getByRole('button', { name: 'Inativar vínculo', exact: true });
    assert.deepEqual(await inativar.evaluate(botao => {
      const estilo = getComputedStyle(botao);
      return [estilo.backgroundColor, estilo.color];
    }), ['rgb(200, 59, 75)', 'rgb(255, 255, 255)']);
    await abrirAcompanhamento.focus();
    await abrirAcompanhamento.press('Enter');
    const acompanhamento = p.getByRole('dialog', { name: 'Configurar vínculo' });
    await acompanhamento.waitFor();
    await p.waitForFunction(() => document.activeElement?.id === 'modalidade-acompanhamento');
    await p.keyboard.press('Escape');
    await acompanhamento.waitFor({ state: 'hidden' });
    await p.waitForFunction(() => document.activeElement?.textContent?.trim() === 'Configurar vínculo');
    await abrirAcompanhamento.click();
    const salvar = acompanhamento.getByRole('button', { name: 'Salvar acompanhamento' });
    await p.waitForFunction(() => {
      const referencia = document.querySelector('#referencia-acompanhamento');
      return !!referencia && !referencia.disabled;
    });
    await p.screenshot({ path: resolve(output, 'acompanhamento-390px.png'), animations: 'disabled' });
    await Promise.all([resposta(p, 'PATCH', '/api/pacientes/' + cadastro.paciente + '/vinculos/' + cadastro.vinculo + '/acompanhamento', 200), salvar.click()]);

    grupo = await admin.consulta('/api/grupos', 200, {
      tema: 'Grupo sintético de organização visual', coordenadorId: profissional.me.idPublico, recorrencia: 'UNICA',
      dataPrimeiraSessao: '2026-11-25', horario: '10:00', participantesIds: [cadastro.paciente],
    });
    await p.goto(base + '/grupos-terapeuticos/detalhes/' + grupo.grupo + '/sessao/' + grupo.sessoes[0]);
    const abrirSessao = p.getByRole('button', { name: 'Adicionar sessão', exact: true });
    await abrirSessao.click();
    const sessao = p.getByRole('dialog', { name: 'Adicionar sessão ao grupo' });
    await sessao.waitFor();
    await p.waitForFunction(() => document.activeElement?.id === 'data-nova-sessao');
    await sessao.getByText('Crie uma ocorrência extra sem alterar a recorrência do grupo.', { exact: true }).waitFor();
    await p.screenshot({ path: resolve(output, 'sessao-extra-390px.png'), animations: 'disabled' });
    await p.keyboard.press('Escape');
    await sessao.waitFor({ state: 'hidden' });
    await p.waitForFunction(() => document.activeElement?.textContent?.trim() === 'Adicionar sessão');
    await abrirSessao.click();
    const criar = sessao.getByRole('button', { name: 'Criar sessão' });
    assert(await criar.isDisabled());
    await sessao.getByLabel('Data da sessão').fill('2026-11-26');
    await Promise.all([resposta(p, 'POST', '/api/grupos/sessoes', 200), criar.click()]);
    await p.waitForURL('**/grupos-terapeuticos?*');
    assert.equal((await admin.consulta('/api/grupos/' + grupo.grupo)).recorrencia, 'UNICA');
    const extras = await admin.consulta('/api/grupos/sessoes?dataInicio=2026-11-26&dataFim=2026-11-26');
    assert(extras.some(extra => extra.grupoId === grupo.grupo && extra.dataSessao === '2026-11-26'));
  });

  await fase('relatórios nas duas abas e menu lateral em alturas diferentes', async () => {
    const p = admin.page;
    const sidebar = p.locator('.sidebar');
    await p.setViewportSize({ width: 1280, height: 720 });
    const [busca] = await Promise.all([resposta(p, 'GET', '/api/relatorios/busca-ativa', 200), p.goto(base + '/relatorios')]);
    const conferirPeriodo = async (r, largura) => {
      const periodo = p.locator('.periodo-consultado');
      const esperado = 'Período consultado: ' + (await r.json()).periodo;
      await periodo.waitFor();
      await p.waitForFunction(texto =>
        document.querySelector('.periodo-consultado')?.textContent?.trim() === texto, esperado);
      assert.equal((await periodo.textContent()).trim(), esperado);
      assert(await periodo.evaluate(el => {
        const estilo = getComputedStyle(el);
        const pai = el.parentElement.getBoundingClientRect();
        const caixa = el.getBoundingClientRect();
        return parseFloat(estilo.paddingInlineStart) >= 10 && caixa.left - pai.left >= 12 && pai.right - caixa.right >= 12;
      }));
      assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await p.screenshot({ path: resolve(output, 'relatorios-' + largura + '.png'), animations: 'disabled' });
    };
    await conferirPeriodo(busca, '1280');
    assert(await sidebar.evaluate(el => el.scrollHeight <= el.clientHeight + 1));
    await p.setViewportSize({ width: 390, height: 844 });
    const [frequencia] = await Promise.all([resposta(p, 'GET', '/api/relatorios/frequencia-grupos', 200),
      p.getByRole('tab', { name: 'Frequência de grupo' }).click()]);
    await conferirPeriodo(frequencia, '390');
    await p.setViewportSize({ width: 390, height: 520 });
    await p.locator('.menu-button').click();
    await p.waitForFunction(() => document.querySelector('.menu-button')?.getAttribute('aria-expanded') === 'true');
    const sair = sidebar.getByRole('button', { name: 'Sair', exact: true });
    await sair.focus();
    assert(await sidebar.evaluate(el => el.scrollHeight > el.clientHeight && el.scrollTop > 0 && getComputedStyle(el).scrollbarWidth === 'thin'));
    await p.screenshot({ path: resolve(output, 'menu-390x520.png'), animations: 'disabled' });
  });
  await fase('participação no histórico em desktop e celular', async () => {
    const p = admin.page;
    const rota = '/pacientes/detalhes/' + cadastro.paciente + '/historico';
    const prontuario = await admin.consulta('/api/pacientes/' + cadastro.paciente + '/prontuario');
    const participacao = prontuario.sessoes.find(item => item.grupo === grupo.grupo);
    assert(participacao, 'A sessão com inscrição deve constar no prontuário local.');
    await p.setViewportSize({ width: 1280, height: 800 });
    await p.goto(base + rota);
    const painel = p.getByRole('region', { name: 'Participações em grupos terapêuticos' });
    const cartao = painel.getByRole('listitem').filter({ hasText: participacao.tema });
    await cartao.getByRole('heading', { name: participacao.tema }).waitFor();
    const texto = await cartao.textContent();
    assert.match(texto, /25\/11\/2026/);
    assert.match(texto, /10:00/);
    assert.match(texto, /Agendada|Programada/);
    assert.match(texto, /Sem frequência confirmada/);
    assert(await painel.evaluate(el => el.previousElementSibling?.getAttribute('aria-labelledby') === 'timeline-titulo'));
    for (const largura of [1280, 390]) {
      await p.setViewportSize({ width: largura, height: 800 });
      assert(await painel.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
      await painel.screenshot({ path: resolve(output, 'historico-grupos-' + largura + '.png'), animations: 'disabled' });
    }
  });
  if (process.env.SIBRAPS_ENSAIO_RELOGIO) {
    await fase('correção retroativa de frequência nos dois sentidos', async () => {
      const p = admin.page;
      await p.goto(base + '/agenda/novo?pacienteId=' + cadastro.paciente);
      await p.locator('#prof').selectOption(profissional.me.idPublico);
      await p.locator('[data-dia="2026-11-24"]').click();
      await p.locator('.turns button').filter({ hasText: /Manhã|Manha/i }).click();
      const horarioLivre = p.getByRole('button', { name: '08:30 disponível', exact: true });
      await horarioLivre.waitFor();
      assert.equal(await p.getByRole('button', { name: '08:00 disponível', exact: true }).count(), 0);
      await horarioLivre.click();
      const [reserva] = await Promise.all([resposta(p, 'POST', '/api/agendamentos', 201),
        p.getByRole('button', { name: 'Confirmar agendamento', exact: true }).click()]);
      const id = (await reserva.json()).id;
      const arquivo = process.env.SIBRAPS_ENSAIO_RELOGIO;
      const ajustar = async instante => {
        await writeFile(arquivo + '.next', instante + '\n', { mode: 0o600 });
        await rename(arquivo + '.next', arquivo);
        await p.clock.setSystemTime(new Date(instante));
      };
      await ajustar('2026-11-24T16:00:00Z');
      try {
        await p.setViewportSize({ width: 390, height: 844 });
        await p.goto(base + '/agenda?data=2026-11-24');
        const cartao = p.locator('.appointment-card').filter({ hasText: '08:30' }).filter({ hasText: nome }).first();
        await Promise.all([resposta(p, 'PATCH', '/api/agendamentos/' + id + '/status', 200),
          cartao.getByRole('button', { name: 'Registrar presença de ' + nome }).click()]);
        const abrir = cartao.getByRole('button', { name: 'Corrigir para Faltou' });
        const dialogo = p.getByRole('dialog', { name: 'Correção de frequência' });
        await abrir.click();
        await dialogo.waitFor();
        const confirmar = dialogo.getByRole('button', { name: 'Confirmar correção' });
        assert(await confirmar.isDisabled());
        await p.keyboard.press('Escape');
        await dialogo.waitFor({ state: 'hidden' });
        await p.waitForFunction(() => document.activeElement?.textContent?.includes('Corrigir para Faltou'));
        assert.equal((await admin.consulta('/api/agendamentos/' + id)).frequenciaAssistencial, 'PRESENTE');
        for (const [acao, destino] of [['Faltou', 'FALTOU'], ['Presente', 'PRESENTE']]) {
          await cartao.getByRole('button', { name: 'Corrigir para ' + acao }).click();
          await dialogo.locator('.transicao-correcao').getByText(acao, { exact: false }).waitFor();
          await dialogo.getByLabel('Justificativa').fill('Frequência confirmada no ensaio sintético.');
          const [r] = await Promise.all([resposta(p, 'PATCH', '/api/agendamentos/' + id + '/frequencia/correcao', 200), confirmar.click()]);
          assert.equal((await r.json()).frequenciaAssistencial, destino);
          await dialogo.waitFor({ state: 'hidden' });
          await p.waitForFunction(() => document.activeElement?.hasAttribute('data-acao-correcao'));
        }
        assert.equal((await admin.consulta('/api/pacientes/' + cadastro.paciente + '/detalhe')).paciente.indicadores.countFaltas, 0);
      } finally {
        await ajustar('2026-11-24T11:00:00Z');
      }
    });
  }
  await fase('revisões clínicas, origem, resoluções e retorno com vínculo', async () => {
    const p = profissional.page;
    const a = admin.page;
    const detalhe = '/pacientes/detalhes/' + cadastro.paciente;
    const tela = detalhe + '/revisoes/' + cadastro.vinculo;
    await p.goto(base + tela);
    const registros = p.getByRole('table', { name: 'Registros disponíveis para revisão' });
    const linha = registros.getByRole('row').filter({ hasText: '25/11/2026 09:00' }).first();
    await linha.waitFor();
    assert.equal(await p.getByRole('heading', { name: 'Fila administrativa' }).count(), 0);
    const voltar = p.getByRole('link', { name: 'Voltar aos detalhes' });
    assert.equal(await voltar.getAttribute('href'), detalhe + '?vinculo=' + cadastro.vinculo);
    await voltar.click();
    await p.waitForURL('**' + detalhe + '?vinculo=' + cadastro.vinculo);
    await p.getByRole('link', { name: 'Revisões clínicas', exact: true }).click();
    await linha.getByRole('button', { name: 'Selecionar', exact: true }).click();
    const registrar = p.getByRole('button', { name: 'Registrar solicitação', exact: true });
    assert(await registrar.isDisabled());
    await p.getByLabel('Justificativa (10 a 2.000 caracteres)', { exact: true }).fill('Justificativa de conferência no ensaio exclusivamente sintético.');
    await Promise.all([resposta(p, 'POST', '/api/pacientes/' + cadastro.paciente + '/vinculos/' + cadastro.vinculo + '/revisoes', 200), registrar.click()]);
    await p.getByText('Solicitação registrada.', { exact: false }).waitFor();
    await p.getByRole('link', { name: 'Conferir duplicidades e consultar resoluções de frequência' }).click();
    await p.getByRole('heading', { name: 'Auditoria das resoluções de frequência' }).waitFor();

    await a.goto(base + tela);
    await a.getByRole('link', { name: 'Consultar fila administrativa' }).waitFor();
    await Promise.all([
      resposta(a, 'GET', '/api/pacientes/' + cadastro.paciente + '/vinculos/' + cadastro.vinculo + '/revisoes/candidatos-origem', 200),
      a.getByRole('button', { name: 'Consultar evidências' }).click(),
    ]);
    for (const largura of [1280, 390]) {
      await a.setViewportSize({ width: largura, height: 850 });
      await a.waitForFunction(aberto => document.querySelector('.menu-button')?.getAttribute('aria-expanded') === aberto, String(largura > 768));
      await a.locator('.content-area').evaluate(el => el.scrollTo(0, 0));
      const tabela = a.getByRole('table', { name: 'Registros disponíveis para revisão' });
      assert(await tabela.evaluate(el => el.scrollWidth <= el.parentElement.clientWidth + 1));
      await a.screenshot({ path: resolve(output, 'revisoes-clinicas-' + largura + '.png'), animations: 'disabled' });
    }
  });
  await fase('profissional remarca e cancela a reserva própria', async () => {
    const p = profissional.page;
    await p.goto(base + '/agenda?data=2026-11-25');
    const original = p.locator('.day-view .appointment-card').filter({ hasText: '09:00' }).filter({ hasText: nome });
    await original.getByRole('button', { name: 'Remarcar atendimento de ' + nome }).click();
    await p.getByText('Como profissional, você agenda e remarca apenas na sua própria agenda.').waitFor();
    assert.equal(await p.locator('#prof').inputValue(), profissional.me.idPublico);
    await p.locator('[data-dia="2026-11-26"]').click();
    await p.locator('.turns button').filter({ hasText: /Manhã|Manha/i }).click();
    await p.getByRole('button', { name: '09:30 disponível', exact: true }).click();
    const [r] = await Promise.all([resposta(p, 'POST', '/api/agendamentos', 201),
      p.getByRole('button', { name: 'Confirmar remarcação', exact: true }).click()]);
    const sucessor = await r.json();
    assert.equal(r.request().postDataJSON().agendamentoOriginalId, reservaPropria.id);
    assert.equal(sucessor.usuarioId, profissional.me.idPublico);
    await p.waitForURL('**/agenda?data=2026-11-26');
    const atual = p.locator('.day-view .appointment-card').filter({ hasText: '09:30' }).filter({ hasText: nome });
    await Promise.all([resposta(p, 'PATCH', '/api/agendamentos/' + sucessor.id + '/status', 200),
      atual.getByRole('button', { name: 'Cancelar reserva', exact: true }).click()]);
    await atual.getByText('Reserva: Cancelada', { exact: true }).waitFor();
  });
  await fase('inativação com motivo válido, persistência e reativação', async () => {
    const p = admin.page;
    const detalhe = '/pacientes/detalhes/' + cadastro.paciente;
    const comando = '/api/pacientes/' + cadastro.paciente + '/vinculos/' + cadastro.vinculo;
    await p.goto(base + detalhe + '?vinculo=' + cadastro.vinculo);
    const abrir = p.getByRole('button', { name: 'Inativar vínculo', exact: true });
    await abrir.press('Enter');
    const modal = p.getByRole('dialog', { name: 'Inativar vínculo' });
    const motivo = modal.getByLabel('Motivo da inativação');
    const confirmar = modal.getByRole('button', { name: 'Confirmar inativação' });
    assert(await confirmar.isDisabled());
    assert.deepEqual(await motivo.locator('option').evaluateAll(opcoes => opcoes.map(o => o.value)),
      ['', 'INATIVO', 'ALTA_TERAPEUTICA', 'TRANSFERENCIA_OUTRA_UNIDADE', 'ABANDONO_TRATAMENTO', 'OUTRO', 'OBITO']);
    await motivo.selectOption('OUTRO');
    assert(await confirmar.isDisabled());
    await modal.getByLabel('Descreva o motivo').fill('  ');
    assert(await confirmar.isDisabled());
    await modal.getByLabel('Descreva o motivo').fill('Motivo sintético de validação.');
    assert(await confirmar.isEnabled());
    await modal.screenshot({ path: resolve(output, 'inativacao-390.png'), animations: 'disabled' });
    await p.keyboard.press('Escape');
    await modal.waitFor({ state: 'hidden' });
    await p.waitForFunction(() => document.activeElement?.textContent?.trim() === 'Inativar vínculo');
    await abrir.click();
    assert(await confirmar.isDisabled());
    await motivo.selectOption('ALTA_TERAPEUTICA');
    const [alta] = await Promise.all([resposta(p, 'PATCH', comando + '/encerrar', 200), confirmar.click()]);
    assert.deepEqual(alta.request().postDataJSON(), { motivo: 'ALTA_TERAPEUTICA', statusPaciente: 'ALTA_TERAPEUTICA' });
    assert.equal((await alta.json()).status, 'ALTA_TERAPEUTICA');
    await p.getByText('Alta terapêutica', { exact: true }).waitFor();
    await p.goto(base + detalhe + '/historico');
    await p.getByText('Encerramento local de Ativo para Alta terapêutica. Motivo: Alta terapêutica.', { exact: true }).waitFor();
    await p.goto(base + detalhe + '?vinculo=' + cadastro.vinculo);
    await p.getByRole('button', { name: 'Reativar vínculo', exact: true }).click();
    const reativacao = p.getByRole('dialog', { name: 'Reativar vínculo' });
    await reativacao.getByLabel('Motivo da reativação').fill('Reativação sintética para validar a inativação administrativa.');
    await Promise.all([resposta(p, 'PATCH', comando + '/reativar', 200), reativacao.getByRole('button', { name: 'Confirmar reativação' }).click()]);
    await abrir.click();
    await motivo.selectOption('INATIVO');
    const [inativo] = await Promise.all([resposta(p, 'DELETE', comando, 200), confirmar.click()]);
    assert.equal((await inativo.json()).status, 'INATIVO');
    await p.getByText('Inativo', { exact: true }).waitFor();
    await p.goto(base + detalhe + '/historico');
    await p.getByText(/Motivo: Inativação administrativa/).waitFor();
  });

  await fase('sininho fecha por ação externa e navegação sem alterar o contador', async () => {
    const p = admin.page;
    await p.setViewportSize({ width: 1280, height: 820 });
    await p.goto(base + '/relatorios');
    const sino = p.getByRole('button', { name: 'Notificações', exact: true });
    const painel = p.getByRole('region', { name: 'Notificações' });
    await aguardarExpansao(p, sino, false);
    await sino.click();
    await painel.waitFor();
    await p.locator('.profile-avatar').click();
    await painel.waitFor({ state: 'hidden' });
    await aguardarExpansao(p, sino, false);
    await sino.click();
    await aguardarExpansao(p, sino, true);
    await painel.waitFor();
    await p.keyboard.press('Escape');
    await painel.waitFor({ state: 'hidden' });
    await aguardarExpansao(p, sino, false);
    await p.waitForFunction(() => document.activeElement === document.querySelector('.notification-button'));
    assert(await sino.evaluate(el => el === document.activeElement));
    await sino.click();
    await aguardarExpansao(p, sino, true);
    await painel.waitFor();
    await sino.click();
    await painel.waitFor({ state: 'hidden' });
    await aguardarExpansao(p, sino, false);
    await sino.click();
    await aguardarExpansao(p, sino, true);
    await painel.waitFor();
    await p.getByRole('link', { name: 'Usuários', exact: true }).click();
    await p.waitForURL('**/pacientes');
    await painel.waitFor({ state: 'hidden' });
    await aguardarExpansao(p, sino, false);
  });
  await fase('solicitação profissional, aprovação, sininho em outra unidade e correção de óbito', async () => {
    const a = admin.page;
    const p = profissional.page;
    const r = recepcao.page;
    const paciente = '/pacientes/detalhes/' + cadastro.paciente;
    const vinculo = '/api/pacientes/' + cadastro.paciente + '/vinculos/' + cadastro.vinculo;
    await a.goto(base + paciente + '?vinculo=' + cadastro.vinculo);
    await a.getByRole('button', { name: 'Reativar vínculo' }).click();
    const reativar = a.getByRole('dialog', { name: 'Reativar vínculo' });
    await reativar.getByLabel('Motivo da reativação').fill('Retomada sintética para testar o registro de óbito.');
    await Promise.all([resposta(a, 'PATCH', vinculo + '/reativar', 200), reativar.getByRole('button', { name: 'Confirmar reativação' }).click()]);

    await p.setViewportSize({ width: 390, height: 820 });
    await p.goto(base + paciente);
    const abrirEncerramento = p.getByRole('button', { name: 'Encerrar acompanhamento', exact: true });
    await abrirEncerramento.waitFor();
    assert.equal(await p.getByRole('button', { name: 'Inativar vínculo', exact: true }).count(), 0);
    await abrirEncerramento.click();
    const encerramento = p.getByRole('dialog', { name: 'Encerrar acompanhamento' });
    await encerramento.getByLabel('Motivo do encerramento').selectOption('OBITO');
    await encerramento.getByRole('button', { name: 'Continuar para registro de óbito' }).click();
    const solicitacao = p.getByRole('dialog', { name: 'Solicitar registro de óbito' });
    const enviar = solicitacao.getByRole('button', { name: 'Enviar solicitação' });
    await p.waitForFunction(() => document.activeElement?.getAttribute('name') === 'dataObito');
    assert(await enviar.isDisabled());
    await solicitacao.getByLabel('Data exata desconhecida').check();
    await p.waitForFunction(() => document.querySelector('dialog input[name="dataObito"]')?.disabled === true);
    await solicitacao.getByLabel('Fonte da informação').selectOption('OUTRA');
    await solicitacao.getByLabel('Justificativa').fill('Solicitação sintética de registro de óbito.');
    const aceiteObito = solicitacao.getByLabel('Estou ciente dos efeitos de uma eventual confirmação.');
    assert(!(await aceiteObito.isChecked()));
    await aceiteObito.check();
    await solicitacao.getByLabel('Descreva a fonte').waitFor();
    assert(await enviar.isDisabled());
    await solicitacao.getByLabel('Descreva a fonte').fill('Informação sintética para validação.');
    await solicitacao.screenshot({ path: resolve(output, 'solicitacao-obito-390.png'), animations: 'disabled' });
    await Promise.all([resposta(p, 'POST', vinculo + '/obito', 201), enviar.click()]);
    await p.locator('.feedback-toast').filter({ hasText: 'Solicitação enviada à administração da unidade.' }).waitFor();
    assert.equal((await admin.consulta('/api/pacientes/' + cadastro.paciente + '/detalhe')).paciente.indicadores.statusPaciente, 'ATIVO');

    await a.setViewportSize({ width: 1280, height: 800 });
    await a.clock.runFor(45001);
    await a.locator('.notification-badge').waitFor();
    const sinoAdmin = a.locator('.notification-button');
    await aguardarExpansao(a, sinoAdmin, false);
    await sinoAdmin.click();
    const caixa = a.getByRole('region', { name: 'Notificações' });
    await caixa.getByText('Solicitação de registro de óbito', { exact: true }).waitFor();
    await caixa.getByRole('link', { name: 'Ver solicitações' }).click();
    const fila = a.getByRole('region', { name: 'Registro de óbito' });
    await fila.locator('summary').filter({ hasText: nome }).click();
    await fila.getByRole('button', { name: 'Aprovar', exact: true }).click();
    const aprovar = a.getByRole('dialog', { name: 'Aprovar registro de óbito' });
    await aprovar.getByLabel('Justificativa').fill('Aprovação sintética e justificada.');
    const confirmar = aprovar.getByRole('button', { name: 'Confirmar decisão' });
    assert(await confirmar.isDisabled());
    await aprovar.getByLabel('Confirmo os efeitos em todas as unidades vinculadas.').check();
    const pedidos = await admin.consulta('/api/pendencias/obito/solicitacoes');
    await Promise.all([resposta(a, 'POST', vinculo + '/obito/solicitacoes/' + pedidos[0].id + '/decisao', 200), confirmar.click()]);
    await fila.getByText('Decisão registrada.', { exact: true }).waitFor();

    await r.setViewportSize({ width: 390, height: 844 });
    await r.goto(base + paciente);
    await r.getByText('Óbito confirmado no cadastro único', { exact: true }).waitFor();
    await r.getByText('Data exata desconhecida', { exact: true }).waitFor();
    assert.equal(await r.getByRole('button', { name: /Registrar óbito|Corrigir registro de óbito|Reativar vínculo/ }).count(), 0);
    await r.locator('.notification-button').click();
    const painel = r.getByRole('region', { name: 'Notificações' });
    await painel.getByText('Óbito confirmado no cadastro único', { exact: true }).waitFor();
    const notificada = (await recepcao.consulta('/api/notificacoes')).itens.find(n => n.tipo === 'CONFIRMADO');
    assert(notificada && !notificada.lida);
    await r.locator('.notification-badge').waitFor();
    await Promise.all([resposta(r, 'PUT', '/api/notificacoes/' + notificada.id + '/leitura', 204),
      painel.getByRole('button', { name: 'Marcar como lida' }).click()]);
    await r.waitForFunction(() => !document.querySelector('.notification-badge'));
    const profissionalNotificado = await profissional.consulta('/api/notificacoes');
    assert(profissionalNotificado.itens.some(n => n.tipo === 'APROVADO' && !n.lida));
    await r.locator('.notification-button').press('Escape');
    await r.waitForFunction(() => document.querySelector('.notification-button')?.getAttribute('aria-expanded') === 'false');

    await a.goto(base + paciente);
    await a.getByRole('button', { name: 'Corrigir registro de óbito' }).click();
    const corrigir = a.getByRole('dialog', { name: 'Corrigir registro de óbito' });
    await corrigir.getByLabel('Justificativa').fill('Correção sintética após verificação administrativa.');
    await corrigir.getByLabel('Confirmo a correção em todos os vínculos.').check();
    await corrigir.screenshot({ path: resolve(output, 'correcao-obito-1280.png'), animations: 'disabled' });
    await Promise.all([resposta(a, 'POST', vinculo + '/obito/correcao', 200),
      corrigir.getByRole('button', { name: 'Confirmar correção' }).click()]);
    await a.locator('.feedback-toast').filter({ hasText: 'Correção do registro de óbito concluída.' }).waitFor();
    await r.reload();
    await r.getByText('USF sintética B', { exact: true }).waitFor();
    assert.equal((await admin.consulta('/api/pacientes/' + cadastro.paciente + '/detalhe')).paciente.indicadores.statusPaciente, 'ATIVO');
    assert((await recepcao.consulta('/api/notificacoes')).itens.some(n => n.tipo === 'CORRIGIDO'));
  });
  await fase('alinhamento de páginas internas com menu aberto e fechado', async () => {
    const p = admin.page;
    const pessoa = '/pacientes/detalhes/' + cadastro.paciente;
    const grupoBase = '/grupos-terapeuticos/detalhes/' + grupo.grupo + '/sessao/' + grupo.sessoes[0];
    const profissionalBase = profissional.me.idPublico;
    const [reserva] = await admin.consulta('/api/pacientes/' + cadastro.paciente + '/agendamentos');
    const rotas = ['/inicio', '/painel', '/agenda', '/agenda/configuracoes', '/agenda/novo', '/pacientes', '/pacientes/novo',
      '/pacientes/editar/' + cadastro.paciente, pessoa, pessoa + '/historico', pessoa + '/agendamentos',
      pessoa + '/revisoes/' + cadastro.vinculo, pessoa + '/revisoes/' + cadastro.vinculo + '/resolucoes',
      '/auditoria-correcoes/individual/' + reserva.id, '/auditoria-correcoes/coletiva/' + grupo.sessoes[0], '/profissionais', '/profissionais/novo',
      '/profissionais/detalhes/' + profissionalBase, '/profissionais/editar/' + profissionalBase,
      '/grupos-terapeuticos', '/grupos-terapeuticos/novo', '/grupos-terapeuticos/editar/' + grupo.grupo, grupoBase,
      '/relatorios', '/pendencias-clinicas', '/auditoria'];
    const checar = () => p.locator('.sibraps-page').evaluate(el => {
      const shell = el.closest('.content-area');
      const caixa = shell.getBoundingClientRect();
      const estilo = getComputedStyle(shell);
      const pagina = el.getBoundingClientRect();
      return Math.abs(pagina.left - caixa.left - parseFloat(estilo.paddingLeft)) <= 1
        && Math.abs(pagina.width - (shell.clientWidth - parseFloat(estilo.paddingLeft) - parseFloat(estilo.paddingRight))) <= 1;
    });
    for (const largura of [1280, 390]) {
      await p.setViewportSize({ width: largura, height: 820 });
      for (const rota of rotas) {
        await p.goto(base + rota);
        await p.locator('.sibraps-page').waitFor();
        assert(await checar(), rota + ' a ' + largura + ' px');
        if (rota === '/pacientes')
          await p.locator('td[data-label="Unidade"]').filter({ hasText: 'USF sintética A' }).first().waitFor();
      }
      const menu = p.locator('.menu-button');
      const inicial = largura > 768;
      await aguardarExpansao(p, menu, inicial);
      await menu.click();
      await aguardarExpansao(p, menu, !inicial);
      assert(await checar());
      if (largura === 390) await p.keyboard.press('Escape');
      else await menu.click();
      await aguardarExpansao(p, menu, inicial);
      assert(await checar());
    }
  });

} finally {
  await writeFile(resolve(output, 'resultado.json'), JSON.stringify(fases, null, 2));
  await browser.close();
  await new Promise(r => proxy.close(r));
}
