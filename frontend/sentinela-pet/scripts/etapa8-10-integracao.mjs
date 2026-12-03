// Browser + actual Spring Boot HTTP + isolated in-memory H2. No API fixtures.
import assert from 'node:assert/strict';
import { createServer, request } from 'node:http';
import { readFile, mkdir, writeFile, rename } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { createRequire } from 'node:module';
import { once } from 'node:events';

const root=resolve(process.argv[2]||'dist/sentinela-pet/browser');
const output=resolve(process.argv[3]||'integracao-evidence');
const password=process.env.SIBRAPS_ENSAIO_SENHA;
assert(password && password.length>=16,'Senha efêmera obrigatória');
const {chromium}=createRequire(resolve(process.env.PLAYWRIGHT_PREFIX||'.','package.json'))('playwright');
const api='/api/ensaio-escritores';
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.woff2':'font/woff2','.woff':'font/woff','.ico':'image/x-icon'};
await mkdir(output,{recursive:true});
const server=createServer(async(req,res)=>{
  try {
    const url=new URL(req.url,'http://127.0.0.1');
    if(url.pathname.startsWith('/api/')){
      const upstream=request({hostname:'127.0.0.1',port:8080,path:url.pathname+url.search,method:req.method,headers:req.headers},r=>{res.writeHead(r.statusCode,r.headers);r.pipe(res);});
      upstream.on('error',()=>{if(!res.headersSent)res.writeHead(502);res.end();});
      req.pipe(upstream);return;
    }
    const file=resolve(root,'.'+decodeURIComponent(url.pathname));
    if(file!==root&&!file.startsWith(root+sep)){res.writeHead(403);res.end();return;}
    const target=extname(file)?file:resolve(root,'index.html');
    const data=await readFile(target);
    res.writeHead(200,{'Content-Type':mime[extname(target)]||'application/octet-stream'});res.end(data);
  } catch {res.writeHead(404);res.end();}
});
server.listen(0,'127.0.0.1');await once(server,'listening');
const base='http://127.0.0.1:'+server.address().port;
const cpf='52998224725',cns='700000000000005',nome='Paciente Sintético Integração';
const results=[],http=[],pageErrors=[],contexts=[],groupRequests=[],groupForms=[];
let browser,phase='inicialização';
function expectResponse(page,method,path,status,filter=()=>true){
  const pending=page.waitForResponse(r=>new URL(r.url()).pathname===path&&r.request().method()===method&&filter(new URL(r.url()))).then(r=>{
    assert.equal(r.status(),status,method+' '+path+' deve retornar '+status);return r;
  }).catch(e=>{throw new Error('Falha aguardando '+method+' '+path+': '+e.message,{cause:e});});
  // Preserve the rejection for await, but never abort Node before the scenario's catch.
  void pending.catch(()=>{});
  return pending;
}
async function step(name,fn){
  phase=name;await fn();results.push({name,status:'PASS'});console.log('PASS '+name);
}
async function login(perfil,unidade){
  const ctx=await browser.newContext({viewport:{width:1366,height:768},locale:'pt-BR',timezoneId:'America/Bahia'});
  contexts.push(ctx);
  await ctx.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
  const page=await ctx.newPage();page.setDefaultTimeout(15000);
  // Keep the clinical date deterministic without freezing Date.now(): RxJS debounceTime uses it.
  await page.clock.install({time:new Date('2026-11-24T22:00:00Z')});
  page.on('pageerror',e=>pageErrors.push(e.message));
  page.on('request',r=>{const u=new URL(r.url());if(u.pathname.startsWith(api+'/grupos'))groupRequests.push({perfil,unidade,method:r.method(),path:u.pathname});});
  page.on('response',r=>{const u=new URL(r.url());if(u.pathname.startsWith('/api/'))http.push({perfil,unidade,method:r.request().method(),path:u.pathname,status:r.status()});});
  await page.goto(base+'/login');
  await page.locator('#email').fill(perfil.toLowerCase()+'.'+unidade+'@test.local');
  await page.locator('#password').fill(password);
  const resp=expectResponse(page,'POST','/api/auth/login',200);
  await page.locator('button[type=submit]').click();await resp;
  await page.waitForURL('**/inicio');
  await page.getByRole('heading',{name:'Visão geral da unidade'}).waitFor();
  await page.locator('.quick-action[href="/pacientes/novo"]').waitFor();
  const token=await page.evaluate(()=>localStorage.getItem('token'));
  assert(token,'Login deve gerar sessão');
  return {page,token};
}
async function get(actor,path,status=200){
  const r=await actor.page.request.get(base+path,{headers:{Authorization:'Bearer '+actor.token}});
  assert.equal(r.status(),status,'GET '+path);return status===200?r.json():undefined;
}
async function detail(actor,paciente){
  return get(actor,api+'/pacientes/'+paciente+'/detalhe');
}
async function shot(page,name){await page.screenshot({path:resolve(output,name+'.png'),animations:'disabled'});}
async function openForm(page){
  const unidades=expectResponse(page,'GET','/api/unidades-saude',200);
  await page.goto(base+'/pacientes/novo');await page.getByRole('heading',{name:'Cadastrar usuário',exact:true}).waitFor();
  const dados=await (await unidades).json();
  assert(Array.isArray(dados)&&dados.some(u=>u.nomeUsf==='USF sintética A'),'API deve retornar a USF sintética A');
  await page.locator('#usfReferencia option').filter({hasText:'USF sintética A'}).waitFor({state:'attached'});
}
try {
  browser=await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE });
  let a,b,admin,pessoa,localA,localB;
  await step('login real dos três perfis em contextos independentes',async()=>{
    a=await login('PROFISSIONAL','a');b=await login('RECEPCAO','b');admin=await login('ADMINISTRADOR','a');
    for(const [actor,perfil] of [[a,'PROFISSIONAL'],[b,'RECEPCAO'],[admin,'ADMINISTRADOR']]){
      const me=await get(actor,'/api/usuarios/me');assert.equal(me.tipoUsuario,perfil);
    }
  });
  await step('profissional cria paciente pelo formulário real',async()=>{
    const p=a.page;await openForm(p);
    for(const [id,value] of Object.entries({nome,nomeMae:'Responsável Sintética Integração',dataNascimento:'1984-12-05',cpf,cns,telefone:'81999990001'}))await p.locator('#'+id).fill(value);
    for(const [id,value] of Object.entries({sexo:'FEMININO',racacor:'PARDA',capsReferencia:'CAPS_AD',tipoAcompanhamento:'AMBOS'}))await p.locator('#'+id).selectOption(value);
    await p.locator('#situacaoRua').selectOption({label:'Sim'});
    await p.locator('#usfReferencia').selectOption({label:'USF sintética A'});
    const resp=expectResponse(p,'POST',api+'/pacientes',201);
    await p.locator('form').filter({has:p.locator('#nome')}).locator('button[type=submit]').click();
    const created=await (await resp).json();pessoa=created.paciente;localA=created.vinculo;
    assert(pessoa&&localA,'Cadastro retorna identidade e vínculo');
    await p.waitForURL('**/pacientes/detalhes/'+pessoa+'?*');
    await p.getByRole('heading',{name:nome,exact:true}).waitFor();
    const d=await detail(a,pessoa);assert.equal(d.paciente.vinculo,localA);
    assert.equal(d.paciente.indicadores.tipoAcompanhamento,'AMBOS');await shot(p,'cadastro-usf-a');
  });
  await step('unidade B não consulta prontuário antes de possuir vínculo',async()=>{
    await get(b,api+'/pacientes/'+pessoa+'/detalhe',404);
    const p=b.page;await p.goto(base+'/pacientes');await p.getByRole('heading',{name:'Usuários',exact:true}).waitFor();
    const consulta=expectResponse(p,'GET',api+'/pacientes/pesquisa',200,u=>u.searchParams.get('q')===cpf);
    await p.getByPlaceholder('Nome, CPF ou CNS').fill(cpf);
    const r=await consulta;assert.equal((await r.json()).pacientes.length,0,'Sem paciente local na USF B');
    await p.getByText('Nenhum usuário encontrado.',{exact:true}).waitFor();
  });
  await step('recepção B confirma identidade e cria somente vínculo local',async()=>{
    const p=b.page;await openForm(p);await p.locator('#cpf-existente').fill(cpf);
    const consulta=expectResponse(p,'POST',api+'/pacientes/cadastro-unico/conferencia',200);
    await p.getByRole('button',{name:'Conferir cadastro existente'}).click();
    const identity=await (await consulta).json();assert.equal(identity.nome,nome);
    assert.equal(identity.idPublico,undefined,'Conferência não devolve identidade técnica');
    await p.getByRole('heading',{name:'Confira com o usuário antes de continuar'}).waitFor();
    const confirmar=p.getByRole('button',{name:'Confirmar e vincular à minha unidade'});
    assert(await confirmar.isDisabled());await p.locator('app-cadastro-existente input[type=checkbox]').check();
    await p.locator('#modalidade-vinculo').selectOption('GRUPO_TERAPEUTICO');
    const vinculo=expectResponse(p,'POST',api+'/pacientes/cadastro-unico/confirmar-vinculo',204);
    await confirmar.click();await vinculo;
    await p.getByText('Vínculo com a sua unidade confirmado. Não foi criado outro cadastro.',{exact:true}).waitFor();
    const d=await detail(b,pessoa);localB=d.paciente.vinculo;
    assert(localB&&localB!==localA);assert.equal(d.paciente.idPublico,pessoa);
    assert.equal(d.paciente.indicadores.tipoAcompanhamento,'GRUPO_TERAPEUTICO');
    await shot(p,'vinculacao-usf-b');
  });
  await step('recepção edita cadastro compartilhado sem alterar modalidade local',async()=>{
    const p=b.page;await p.goto(base+'/pacientes/detalhes/'+pessoa+'?vinculo='+localB);
    await p.getByRole('link',{name:'Editar Cadastro'}).click();
    await p.waitForURL('**/pacientes/editar/'+pessoa);
    await p.waitForFunction(n=>document.querySelector('#nome')?.value===n,nome);
    assert.equal(await p.locator('#tipoAcompanhamento').count(),0);
    await p.locator('#telefone').fill('81999990002');
    const resp=expectResponse(p,'PUT',api+'/pacientes/'+pessoa+'/vinculos/'+localB+'/cadastro',200);
    await p.locator('form').filter({has:p.locator('#nome')}).locator('button[type=submit]').click();await resp;
    await p.waitForURL('**/pacientes/detalhes/'+pessoa+'?*');
    const da=await detail(a,pessoa),db=await detail(b,pessoa);
    assert.equal(da.cadastro.telefone,'81999990002');assert.equal(db.cadastro.telefone,'81999990002');
    assert.equal(da.paciente.indicadores.tipoAcompanhamento,'AMBOS');
    assert.equal(db.paciente.indicadores.tipoAcompanhamento,'GRUPO_TERAPEUTICO');
    assert.equal(da.paciente.versaoCadastro,db.paciente.versaoCadastro);
    assert.equal((await detail(admin,pessoa)).paciente.vinculo,localA);
    const denied=await b.page.request.put(base+api+'/pacientes/'+pessoa+'/vinculos/'+localA+'/cadastro?versaoCadastro='+db.paciente.versaoCadastro,{headers:{Authorization:'Bearer '+b.token},data:{nome,nomeMae:'Responsável Sintética Integração',dataNascimento:'1984-12-05',cpf,cns,telefone:'81999990003',sexo:'FEMININO',racacor:'PARDA',situacaoRua:true,usfReferencia:{id:da.cadastro.usfReferenciaId},capsReferencia:'CAPS_AD'}});
    assert.equal(denied.status(),404,'Escrita com vínculo de outra unidade deve ser recusada');
    assert.equal((await detail(a,pessoa)).cadastro.telefone,'81999990002');
    await shot(p,'edicao-compartilhada');
  });
  let recepcaoA,primeiro,segundo,sucessor;
  const hoje='2026-11-24',amanha='2026-11-25';
  const agendaPath=api+'/agendamentos';
  async function abrirAgenda(actor,data=hoje){
    const p=actor.page;
    await p.goto(base+'/agenda');
    const dia=p.getByRole('button',{name:new RegExp('^(Selecionar|Data selecionada) '+data+'$')});
    await dia.waitFor();
    if((await dia.getAttribute('aria-label'))==='Selecionar '+data) await dia.click();
    return p;
  }
  function cartao(p,hora){
    return p.locator('.appointment-card').filter({has:p.locator('.appointment-time').filter({hasText:hora})}).filter({hasText:nome});
  }
  async function escolherHorario(p,data,hora){
    const vagas=expectResponse(p,'GET',agendaPath+'/vagas',200,u=>u.searchParams.get('data')===data);
    await p.locator(`[data-dia="${data}"]`).click();
    assert((await (await vagas).json()).MANHA>0,'Oferta sintética deve ter vagas pela manhã');
    const horarios=expectResponse(p,'GET',agendaPath+'/horarios-disponiveis',200,u=>u.searchParams.get('data')===data&&u.searchParams.get('turno')==='MANHA');
    await p.locator('.turns button').filter({hasText:/Manhã|Manha/i}).click();
    const disponiveis=await (await horarios).json();
    assert(disponiveis.horarios.some(h=>h.hora.slice(0,5)===hora&&h.disponivel),'API deve ofertar o horário escolhido: '+hora);
    await p.getByRole('button',{name:hora+' disponível',exact:true}).click();
  }
  async function ajustarRelogio(instante) {
    const arquivo=process.env.SIBRAPS_ENSAIO_RELOGIO;
    assert(arquivo,'Arquivo temporário de relógio obrigatório');
    await writeFile(arquivo+'.next',instante+'\n',{mode:0o600});
    await rename(arquivo+'.next',arquivo);
    for(const c of contexts) for(const p of c.pages()) await p.clock.setSystemTime(new Date(instante));
  }
  async function criar(hora){
    await ajustarRelogio('2026-11-24T11:00:00Z');
    const p=recepcaoA.page;
    await p.goto(base+'/agenda/novo');
    await p.getByRole('heading',{name:'Novo Agendamento',exact:true}).waitFor();
    const inicioRelogio=await p.evaluate(()=>Date.now());
    await p.waitForFunction(inicio=>Date.now()>inicio,inicioRelogio);
    const pesquisa=expectResponse(p,'GET',api+'/pacientes/pesquisa',200,u=>u.searchParams.get('q')===cpf);
    await p.locator('#busca').fill(cpf);
    const resultado=await (await pesquisa).json();
    assert(resultado.pacientes.some(x=>x.idPublico===pessoa&&x.vinculo===localA),'Pesquisa da recepção A deve retornar o paciente e o vínculo local correto');
    await p.getByRole('option').filter({hasText:nome}).click();
    const profissional=(await get(a,'/api/usuarios/me')).idPublico;
    await p.locator('#prof').selectOption(profissional);
    await escolherHorario(p,hoje,hora);
    const resp=expectResponse(p,'POST',agendaPath,201);
    await p.getByRole('button',{name:'Confirmar agendamento',exact:true}).click();
    const dados=await (await resp).json();
    await p.waitForURL('**/agenda?*');
    assert.equal(dados.situacaoReserva,'AGENDADA');
    assert.equal(dados.frequenciaAssistencial,'NAO_REGISTRADA');
    await ajustarRelogio('2026-11-24T22:00:00Z');
    return dados;
  }
  async function falta(ag,hora){
    const p=await abrirAgenda(recepcaoA);
    const card=cartao(p,hora);
    await card.getByText('Frequência: Não registrada',{exact:true}).waitFor();
    const resp=expectResponse(p,'PATCH',agendaPath+'/'+ag.id+'/status',200,u=>u.searchParams.get('novoStatus')==='FALTOU');
    await card.getByRole('button',{name:'Registrar falta de '+nome,exact:true}).click();
    const dados=await (await resp).json();
    assert.equal(dados.situacaoReserva,'AGENDADA');
    assert.equal(dados.frequenciaAssistencial,'FALTOU');
    await card.getByText('Frequência: Faltou',{exact:true}).waitFor();
    assert.equal(await card.getByRole('button',{name:'Corrigir para Presente'}).count(),0);
    return dados;
  }
  await step('recepção cria reserva individual e registra primeira falta',async()=>{
    recepcaoA=await login('RECEPCAO','a');
    primeiro=await criar('09:00');
    primeiro=await falta(primeiro,'09:00');
    const fora=await get(b,agendaPath+'/agenda/'+hoje);
    assert(!fora.some(x=>x.id===primeiro.id),'USF B não enxerga reserva A mesmo com identidade compartilhada');
    await get(b,agendaPath+'/'+primeiro.id,404);
    const d=await detail(a,pessoa);assert.equal(d.paciente.indicadores.countFaltas,1);
  });
  await step('recepção não corrige e profissional responsável corrige com justificativa',async()=>{
    const rota=agendaPath+'/'+primeiro.id+'/frequencia/correcao';
    const motivo='Correção de frequência comprovada no ensaio sintético.';
    const payload={novaFrequencia:'PRESENTE',version:primeiro.version,justificativa:motivo};
    const denied=await recepcaoA.page.request.patch(base+rota,{headers:{Authorization:'Bearer '+recepcaoA.token},data:payload});
    assert.equal(denied.status(),403);
    const p=await abrirAgenda(a);
    await cartao(p,'09:00').getByRole('button',{name:'Corrigir para Presente'}).click();
    const confirmar=p.getByRole('button',{name:'Confirmar correção'});
    assert(await confirmar.isDisabled());
    await p.getByLabel('Justificativa').fill(motivo);
    const resp=expectResponse(p,'PATCH',rota,200);
    await confirmar.click();const corrigido=await (await resp).json();
    assert.equal(corrigido.frequenciaAssistencial,'PRESENTE');
    assert.equal(corrigido.situacaoReserva,'AGENDADA');
    await cartao(p,'09:00').getByText('Frequência: Presente',{exact:true}).waitFor();
    assert.equal((await detail(a,pessoa)).paciente.indicadores.countFaltas,0);
    assert.equal((await detail(b,pessoa)).paciente.indicadores.countFaltas,0);
    await shot(p,'agenda-correcao');
  });
  await step('remarcação mantém falta original e sucessor sem frequência registrada',async()=>{
    segundo=await criar('09:30');
    segundo=await falta(segundo,'09:30');
    const p=recepcaoA.page;
    await cartao(p,'09:30').getByRole('button',{name:'Remarcar atendimento de '+nome}).click();
    await p.waitForURL('**/agenda/novo?*');
    await p.getByRole('heading',{name:'Remarcar Atendimento'}).waitFor();
    await p.locator('.selected').filter({hasText:nome}).waitFor();
    await escolherHorario(p,amanha,'09:30');
    const resp=expectResponse(p,'POST',agendaPath,201);
    await p.getByRole('button',{name:'Confirmar remarcação',exact:true}).click();
    sucessor=await (await resp).json();
    assert.equal(sucessor.agendamentoOriginalId,segundo.id);
    assert.equal(sucessor.situacaoReserva,'REMARCADA');
    assert.equal(sucessor.frequenciaAssistencial,'NAO_REGISTRADA');
    const original=await get(a,agendaPath+'/'+segundo.id);
    assert.equal(original.situacaoReserva,'SUBSTITUIDA');
    assert.equal(original.frequenciaAssistencial,'FALTOU');
    assert.equal((await detail(a,pessoa)).paciente.indicadores.countFaltas,1);
    assert.equal((await detail(b,pessoa)).paciente.indicadores.countFaltas,0);
    await p.waitForURL('**/agenda?*');
    await abrirAgenda(recepcaoA,amanha);
    await cartao(p,'09:30').getByText('Frequência: Não registrada',{exact:true}).waitFor();
    await shot(p,'agenda-remarcacao');
  });
  let alertaConfirmado;
  const buscaPath=api+'/pacientes/busca-ativa';
  async function buscarAlertas(actor){
    return get(actor,buscaPath+'?requisicao='+crypto.randomUUID());
  }
  async function avancarDia(){
    const arquivo=process.env.SIBRAPS_ENSAIO_RELOGIO;
    assert(arquivo,'Arquivo temporário de relógio obrigatório');
    assert.equal((await readFile(arquivo,'utf8')).trim(),'2026-11-24T22:00:00Z');
    await ajustarRelogio('2026-11-25T22:00:00Z');
  }
  await step('falta na remarcação aciona RF22 apenas no vínculo local',async()=>{
    assert.equal((await detail(a,pessoa)).paciente.indicadores.gatilhoVisitaAcionado,false);
    await avancarDia();
    const p=await abrirAgenda(recepcaoA,amanha);
    const card=cartao(p,'09:30');
    await card.getByText('Frequência: Não registrada',{exact:true}).waitFor();
    const resp=expectResponse(p,'PATCH',agendaPath+'/'+sucessor.id+'/status',200,u=>u.searchParams.get('novoStatus')==='FALTOU');
    await card.getByRole('button',{name:'Registrar falta de '+nome,exact:true}).click();
    const faltaSucessor=await (await resp).json();
    assert.equal(faltaSucessor.situacaoReserva,'REMARCADA');
    assert.equal(faltaSucessor.frequenciaAssistencial,'FALTOU');
    await card.getByText('Frequência: Faltou',{exact:true}).waitFor();
    const da=await detail(a,pessoa),db=await detail(b,pessoa);
    assert.equal(da.paciente.indicadores.countFaltas,2);
    assert.equal(da.paciente.indicadores.gatilhoVisitaAcionado,true);
    assert.equal(db.paciente.indicadores.countFaltas,0);
    assert.equal(db.paciente.indicadores.gatilhoVisitaAcionado,false);
    alertaConfirmado=(await buscarAlertas(a)).alertas.find(x=>x.vinculo===localA&&x.idPublico===pessoa);
    assert(alertaConfirmado,'Paciente deve estar na busca ativa A');
    assert.equal(alertaConfirmado.gatilhoVisitaAcionado,true);
    assert.equal(alertaConfirmado.acao,'CONFERIR_REFERENCIA');
    assert.equal(alertaConfirmado.alerta,'Busca em ponto de referência necessária');
    assert.equal(alertaConfirmado.avisoAdicional,'Nenhum ponto de referência cadastrado — verificar com a equipe antes de acionar a busca.');
    assert(!(await buscarAlertas(b)).alertas.some(x=>x.idPublico===pessoa),'Unidade B não recebe alerta A');
    await shot(p,'agenda-segunda-falta');
  });
  await step('busca ativa exibe RF22 e registra visualização auditável RNF17',async()=>{
    const p=a.page;
    await p.goto(base+'/painel');
    const item=p.locator('app-busca-ativa-local li').filter({has:p.getByText(nome,{exact:true})});
    await item.getByText(alertaConfirmado.alerta,{exact:true}).waitFor();
    await item.getByText(alertaConfirmado.avisoAdicional,{exact:true}).waitFor();
    await shot(p,'busca-ativa-rf22');
    const resp=expectResponse(p,'POST',api+'/pacientes/'+pessoa+'/vinculos/'+localA+'/busca-ativa/visualizacao',200);
    await item.getByRole('button',{name:'Ver usuário',exact:true}).click();
    const registro=await (await resp).json();
    assert.equal(registro.evento.tipoEvento,'VISUALIZACAO_ALERTA');
    assert.equal(registro.evento.pacienteId,pessoa);
    assert.equal(registro.evento.gatilhoConfirmado,true);
    await p.waitForURL(u=>u.pathname==='/pacientes/detalhes/'+pessoa&&u.searchParams.get('vinculo')===localA);
    const audit=await get(admin,api+'/auditoria/busca-ativa');
    assert(audit.content.some(x=>x.id===registro.evento.id),'Visualização deve persistir na auditoria local');
    await get(recepcaoA,api+'/auditoria/busca-ativa',403);
  });
  await step('correção de dia anterior desativa gatilho sem apagar sucessor nem auditoria',async()=>{
    const p=await abrirAgenda(a,hoje);
    const card=cartao(p,'09:30');
    await card.getByText('Frequência: Faltou',{exact:true}).waitFor();
    await card.getByRole('button',{name:'Corrigir para Presente'}).click();
    const confirmar=p.getByRole('button',{name:'Confirmar correção'});
    assert(await confirmar.isDisabled());
    await p.getByLabel('Justificativa').fill('Correção retroativa comprovada em ensaio sintético.');
    const resp=expectResponse(p,'PATCH',agendaPath+'/'+segundo.id+'/frequencia/correcao',200);
    await confirmar.click();
    const corrigido=await (await resp).json();
    assert.equal(corrigido.situacaoReserva,'SUBSTITUIDA');
    assert.equal(corrigido.frequenciaAssistencial,'PRESENTE');
    await card.getByText('Frequência: Presente',{exact:true}).waitFor();
    const mantido=await get(a,agendaPath+'/'+sucessor.id);
    assert.equal(mantido.agendamentoOriginalId,segundo.id);
    assert.equal(mantido.situacaoReserva,'REMARCADA');
    assert.equal(mantido.frequenciaAssistencial,'FALTOU');
    const da=await detail(a,pessoa),db=await detail(b,pessoa);
    assert.equal(da.paciente.indicadores.countFaltas,1);
    assert.equal(da.paciente.indicadores.gatilhoVisitaAcionado,false);
    assert.equal(db.paciente.indicadores.countFaltas,0);
    assert.equal(db.paciente.indicadores.gatilhoVisitaAcionado,false);
    assert(!(await buscarAlertas(a)).alertas.some(x=>x.idPublico===pessoa),'Alerta deixa a lista quando não atende mais os critérios');
    const audit=await get(admin,api+'/auditoria/busca-ativa');
    assert(audit.content.some(x=>x.pacienteId===pessoa&&x.tipoEvento==='VISUALIZACAO_ALERTA'&&x.gatilhoConfirmado),'Auditoria preserva contexto histórico');
    await p.goto(base+'/painel');
    await p.locator('app-busca-ativa-local').getByText('Nenhum alerta confirmado.',{exact:true}).waitFor();
    await shot(p,'busca-ativa-apos-correcao');
  });
  const gruposPath=api+'/grupos',tema='Grupo sintético integração';
  const dataGrupo=amanha,horarioGrupo='19:30';
  let grupoId,sessaoId,sessaoRealizada,coordenador,indicadoresAntes;
  async function sessaoAtual(actor){
    const lista=await get(actor,gruposPath+'/sessoes?dataInicio='+dataGrupo+'&dataFim='+dataGrupo);
    const sessao=lista.find(x=>x.id===sessaoId&&x.grupoId===grupoId);
    assert(sessao,'Sessão local deve existir');return sessao;
  }
  async function abrirSessao(actor){
    const p=actor.page;
    await p.goto(base+'/grupos-terapeuticos?data='+dataGrupo);
    await p.getByRole('heading',{name:'Grupos Terapêuticos',exact:true}).waitFor();
    const row=p.getByRole('row').filter({hasText:tema});
    await row.getByRole('button',{name:/^(Gerenciar|Ver detalhes)$/}).click();
    await p.waitForURL(u=>u.pathname==='/grupos-terapeuticos/detalhes/'+grupoId+'/sessao/'+sessaoId);
    await p.getByRole('heading',{name:'Gerenciar grupo terapêutico'}).waitFor();
    await p.getByRole('tab',{name:'Ocorrência da sessão'}).click();
    return p;
  }
  const participante=s=>s.participantes.find(x=>x.pacienteId===pessoa);
  await step('recepção agenda grupo e inscreve paciente no vínculo da unidade A',async()=>{
    indicadoresAntes=(await detail(a,pessoa)).paciente.indicadores;
    assert.equal(indicadoresAntes.countFaltas,1);
    coordenador=(await get(a,'/api/usuarios/me')).idPublico;
    const p=recepcaoA.page;
    await p.goto(base+'/grupos-terapeuticos/novo');
    await p.getByRole('heading',{name:'Agendar grupo terapêutico',exact:true}).waitFor();
    await p.locator('#tema').fill(tema);
    await p.locator('#data').fill(dataGrupo);
    await p.locator('#horario').fill(horarioGrupo);
    await p.locator('#recorrencia').selectOption('UNICA');
    const busca=expectResponse(p,'GET',api+'/pacientes/pesquisa',200,u=>u.searchParams.get('q')===cpf);
    await p.locator('#paciente').fill(cpf);
    const retorno=await (await busca).json();
    assert(retorno.pacientes.some(x=>x.idPublico===pessoa&&x.vinculo===localA));
    await p.locator('ul.results button').filter({hasText:nome}).click();
    await p.getByRole('button',{name:'Adicionar usuário',exact:true}).click();
    await p.locator('ul.selected').getByText(nome,{exact:true}).waitFor();
    // Select the dynamic option after the other fields and async search have settled.
    await p.locator('#coordenador').selectOption(coordenador);
    const form=p.locator('form');
    await p.locator('.summary dd').filter({hasText:'Não selecionado'}).waitFor({state:'hidden'});
    for(const [id,valor] of Object.entries({tema,coordenador,data:dataGrupo,horario:horarioGrupo,recorrencia:'UNICA'})){
      assert.equal(await p.locator('#'+id).inputValue(),valor,'Valor do campo '+id+' antes do envio');
    }
    assert.equal(await p.locator('#data').getAttribute('min'),dataGrupo,'Data mínima do formulário deve acompanhar o relógio clínico');
    await form.and(p.locator('.ng-valid')).waitFor({timeout:5000});
    const botaoSubmit=form.locator('button[type="submit"]');
    assert.equal(await botaoSubmit.count(),1,'Formulário deve possuir exatamente um botão de envio');
    assert.equal((await botaoSubmit.innerText()).trim(),'Agendar grupo','Rótulo visível do envio');
    assert.equal(await botaoSubmit.locator('i').getAttribute('aria-hidden'),'true','Ícone decorativo não deve compor o nome acessível');
    const nomeAcessivel=await botaoSubmit.ariaSnapshot();
    assert.equal(await form.getByRole('button',{name:'Agendar grupo',exact:true}).count(),1,'Nome acessível esperado; árvore: '+nomeAcessivel);
    const enviar=form.getByRole('button',{name:'Agendar grupo',exact:true});
    await enviar.scrollIntoViewIfNeeded();
    await enviar.click({trial:true,timeout:5000});
    await shot(p,'grupo-antes-envio');
    const resp=expectResponse(p,'POST',gruposPath,200);
    const erroFormulario=p.locator('.submit-error').waitFor({state:'visible',timeout:15000}).then(async()=>{
      throw new Error('Formulário recusou o envio: '+await p.locator('.submit-error').innerText());
    });
    const [resposta]=await Promise.all([Promise.race([resp,erroFormulario]),enviar.click({timeout:8000})]);
    const criado=await resposta.json();grupoId=criado.grupo;
    assert.equal(criado.sessoes.length,1);sessaoId=criado.sessoes[0];
    await p.waitForURL('**/grupos-terapeuticos?*');
    const sessao=await sessaoAtual(a);
    assert.equal(sessao.status,'AGENDADA');assert.equal(sessao.statusExibicao,'AGENDADO');
    assert.equal(sessao.quantidadeParticipantes,1);
    assert.equal(participante(sessao).statusPresenca,'NAO_REGISTRADA');
    assert.equal(sessao.profissionalDesignadoId,coordenador);
    await get(b,gruposPath+'/'+grupoId,404);
    const externas=await get(b,gruposPath+'/sessoes?dataInicio='+dataGrupo+'&dataFim='+dataGrupo);
    assert(!externas.some(x=>x.id===sessaoId),'USF B não consulta sessão de A');
    await p.getByRole('row').filter({hasText:tema}).waitFor();
    await shot(p,'grupo-agendado');
  });
  await step('frequência coletiva provisória não altera indicadores até confirmação',async()=>{
    const arquivo=process.env.SIBRAPS_ENSAIO_RELOGIO;
    assert.equal((await readFile(arquivo,'utf8')).trim(),'2026-11-25T22:00:00Z');
    const instante='2026-11-25T23:00:00Z';
    await writeFile(arquivo+'.next',instante+'\n',{mode:0o600});
    await rename(arquivo+'.next',arquivo);
    for(const c of contexts) for(const p of c.pages()) await p.clock.setSystemTime(new Date(instante));
    const inicial=await sessaoAtual(a);assert.equal(inicial.statusExibicao,'EM_ANDAMENTO');
    const rota=gruposPath+'/sessoes/'+sessaoId;
    const negada=await recepcaoA.page.request.patch(base+rota+'/participantes/'+pessoa+'/presenca?version='+inicial.version,{headers:{Authorization:'Bearer '+recepcaoA.token},data:{statusPresenca:'FALTOU'}});
    assert.equal(negada.status(),403);
    const p=await abrirSessao(a);
    const row=p.locator('section.occurrence .person').filter({hasText:nome});
    await row.getByRole('button',{name:'Faltou',exact:true}).click();
    const provisoria=expectResponse(p,'PATCH',rota+'/participantes/'+pessoa+'/presenca',200);
    await row.getByRole('button',{name:'Salvar provisória'}).click();
    const provis=await (await provisoria).json();
    assert.equal(provis.status,'AGENDADA');assert.equal(participante(provis).statusPresenca,'FALTOU');
    await row.getByText('Provisória salva: Faltou',{exact:true}).waitFor();
    assert.equal((await detail(a,pessoa)).paciente.indicadores.countFaltas,indicadoresAntes.countFaltas);
    assert.equal((await detail(b,pessoa)).paciente.indicadores.countFaltas,0);
    await shot(p,'grupo-provisoria');
    const confirmacao=expectResponse(p,'POST',rota+'/confirmacao-ocorrencia',200);
    await p.getByRole('button',{name:'Confirmar realização',exact:true}).click();
    sessaoRealizada=await (await confirmacao).json();
    assert.equal(sessaoRealizada.status,'REALIZADA');
    assert.equal(sessaoRealizada.responsavelAtendimentoId,coordenador);
    assert.equal(participante(sessaoRealizada).statusPresenca,'FALTOU');
    await row.getByText('Confirmada: Faltou',{exact:true}).waitFor();
    assert.equal((await detail(a,pessoa)).paciente.indicadores.countFaltas,2);
    assert.equal((await detail(b,pessoa)).paciente.indicadores.countFaltas,0);
    await shot(p,'grupo-realizado');
  });
  await step('correção coletiva exige justificativa e preserva autoria e isolamento',async()=>{
    const p=await abrirSessao(a),rota=gruposPath+'/sessoes/'+sessaoId;
    const motivo='Correção coletiva comprovada no ensaio sintético.';
    const negada=await recepcaoA.page.request.patch(base+rota+'/frequencias',{headers:{Authorization:'Bearer '+recepcaoA.token},data:{version:sessaoRealizada.version,frequencias:[{pacienteId:pessoa,statusPresenca:'PRESENTE'}],justificativa:motivo}});
    assert.equal(negada.status(),403);
    await p.getByRole('button',{name:'Corrigir frequência',exact:true}).click();
    const row=p.locator('section.occurrence .person').filter({hasText:nome});
    await row.getByRole('button',{name:'Presente',exact:true}).click();
    await p.getByRole('button',{name:'Revisar correções'}).click();
    const dialog=p.getByRole('dialog',{name:'Confirmar correção de frequência?'});
    const confirmar=dialog.getByRole('button',{name:'Confirmar correção',exact:true});
    assert(await confirmar.isDisabled());
    await dialog.getByLabel('Justificativa').fill(motivo);
    const resp=expectResponse(p,'PATCH',rota+'/frequencias',200);
    await confirmar.click();const corrigida=await (await resp).json();
    assert.equal(corrigida.status,'REALIZADA');
    assert.equal(corrigida.responsavelAtendimentoId,coordenador);
    assert.equal(participante(corrigida).statusPresenca,'PRESENTE');
    assert.equal(corrigida.quantidadePresencasConfirmadas,1);
    await row.getByText('Confirmada: Presente',{exact:true}).waitFor();
    assert.equal((await detail(a,pessoa)).paciente.indicadores.countFaltas,0);
    assert.equal((await detail(b,pessoa)).paciente.indicadores.countFaltas,0);
    const auditoria=await get(admin,rota+'/auditoria-correcoes');
    const registro=auditoria.content.find(x=>x.justificativa===motivo);
    assert(registro,'Justificativa coletiva deve persistir');
    assert.equal(registro.pacienteId,pessoa);
    assert.equal(registro.sessaoId,sessaoId);
    assert.equal(registro.tipoCorrecao,'GRUPO');
    assert.equal(registro.frequenciaAnterior,'FALTOU');
    assert.equal(registro.frequenciaNova,'PRESENTE');
    assert.equal(registro.responsavelAtendimentoId,coordenador);
    await get(recepcaoA,rota+'/auditoria-correcoes',403);
    await shot(p,'grupo-correcao');
    const consulta=expectResponse(p,'GET',rota+'/auditoria-correcoes',200);
    await p.getByRole('link',{name:'Consultar auditoria de correções',exact:true}).click();
    const trilha=await (await consulta).json();
    assert(trilha.content.some(x=>x.id===registro.id),'Responsável deve consultar a mesma trilha');
    await p.getByRole('heading',{name:'Auditoria de correções de frequência'}).waitFor();
    await p.getByText(motivo,{exact:true}).waitFor();
    await shot(p,'grupo-auditoria');
  });
  const temaSerie='Série semanal sintética',datasSerie=['2026-11-25','2026-12-02','2026-12-09'];
  const nomeRetro='Participante Retroativo Sintético',cpfRetro='39053344705',cnsRetro='800000000000028';
  let serieId,idsSerie,retroId;
  async function lerSerie(actor){
    const dados=await get(actor,gruposPath+'/sessoes?dataInicio='+datasSerie[0]+'&dataFim='+datasSerie[2]);
    return dados.filter(x=>x.grupoId===serieId).sort((x,y)=>x.dataSessao.localeCompare(y.dataSessao));
  }
  async function abrirSerie(actor,i,aba){
    const p=actor.page;
    await p.goto(base+'/grupos-terapeuticos?data='+datasSerie[i]);
    await p.getByRole('heading',{name:'Grupos Terapêuticos',exact:true}).waitFor();
    await p.getByRole('row').filter({hasText:temaSerie}).getByRole('button',{name:/^(Gerenciar|Ver detalhes)$/}).click();
    await p.waitForURL(u=>u.pathname==='/grupos-terapeuticos/detalhes/'+serieId+'/sessao/'+idsSerie[i]);
    await p.getByRole('heading',{name:'Gerenciar grupo terapêutico'}).waitFor();
    await p.getByRole('tab',{name:aba,exact:true}).click();
    return p;
  }
  await step('recorrência semanal replica participantes até a data limite',async()=>{
    const p=recepcaoA.page;
    await p.goto(base+'/grupos-terapeuticos/novo');
    await p.getByRole('heading',{name:'Agendar grupo terapêutico',exact:true}).waitFor();
    await p.locator('#tema').fill(temaSerie);
    await p.locator('#data').fill(datasSerie[0]);
    await p.locator('#horario').fill('21:00');
    await p.locator('#recorrencia').selectOption('SEMANAL');
    await p.locator('#dataFimRecorrencia').fill(datasSerie[2]);
    const busca=expectResponse(p,'GET',api+'/pacientes/pesquisa',200,u=>u.searchParams.get('q')===cpf);
    await p.locator('#paciente').fill(cpf);
    assert((await (await busca).json()).pacientes.some(x=>x.idPublico===pessoa&&x.vinculo===localA));
    await p.locator('ul.results button').filter({hasText:nome}).click();
    await p.getByRole('button',{name:'Adicionar usuário',exact:true}).click();
    await p.locator('ul.selected').getByText(nome,{exact:true}).waitFor();
    await p.locator('#coordenador').selectOption(coordenador);
    await p.locator('form.ng-valid').waitFor();
    const enviar=p.getByRole('button',{name:'Agendar grupo',exact:true});
    const resp=expectResponse(p,'POST',gruposPath,200);
    await enviar.click();const criada=await (await resp).json();
    serieId=criada.grupo;
    assert.equal(criada.sessoes.length,3);
    await p.waitForURL('**/grupos-terapeuticos?*');
    const sessoes=await lerSerie(a);
    assert.deepEqual(sessoes.map(x=>x.dataSessao),datasSerie);
    idsSerie=sessoes.map(x=>x.id);
    assert.deepEqual(new Set(idsSerie),new Set(criada.sessoes));
    for(const sessao of sessoes){
      assert.equal(sessao.status,'AGENDADA');
      assert.equal(sessao.profissionalDesignadoId,coordenador);
      assert.equal(sessao.quantidadeParticipantes,1);
      assert.equal(participante(sessao).statusPresenca,'NAO_REGISTRADA');
    }
    assert.equal((await lerSerie(b)).length,0,'Série não pode aparecer em outra unidade');
    assert.equal((await detail(a,pessoa)).paciente.indicadores.countFaltas,0);
    await p.getByRole('row').filter({hasText:temaSerie}).waitFor();
    await shot(p,'serie-semanal');
  });
  await step('cancelamento de sessão futura não gera falta nem cancela a série',async()=>{
    const p=await abrirSerie(a,1,'Ocorrência da sessão');
    const motivo='Cancelamento sintético por indisponibilidade da sala.';
    const anterior=(await lerSerie(a))[1];
    const rota=gruposPath+'/sessoes/'+idsSerie[1]+'/confirmacao-ocorrencia';
    const negada=await recepcaoA.page.request.post(base+rota,{headers:{Authorization:'Bearer '+recepcaoA.token},data:{ocorreu:false,frequencias:[],motivoCancelamento:motivo,version:anterior.version}});
    assert.equal(negada.status(),403);
    await p.getByRole('radio',{name:'Cancelar sessão',exact:true}).check();
    await p.getByLabel('Motivo do cancelamento (opcional)').fill(motivo);
    const resp=expectResponse(p,'POST',rota,200);
    await p.getByRole('button',{name:'Confirmar cancelamento',exact:true}).click();
    const cancelada=await (await resp).json();
    assert.equal(cancelada.status,'CANCELADA');
    assert.equal(cancelada.motivoCancelamento,motivo);
    assert.equal(participante(cancelada).statusPresenca,'NAO_REGISTRADA');
    await p.getByText('Sessão cancelada. Nenhuma falta foi atribuída.',{exact:true}).waitFor();
    assert.deepEqual((await lerSerie(a)).map(x=>x.status),['AGENDADA','CANCELADA','AGENDADA']);
    assert.equal((await detail(a,pessoa)).paciente.indicadores.countFaltas,0);
    assert.equal((await detail(b,pessoa)).paciente.indicadores.countFaltas,0);
    await shot(p,'serie-cancelamento');
  });
  await step('inscrição retroativa exige frequência realizada e ignora sessão cancelada',async()=>{
    const arquivo=process.env.SIBRAPS_ENSAIO_RELOGIO;
    assert.equal((await readFile(arquivo,'utf8')).trim(),'2026-11-25T23:00:00Z');
    const instante='2026-11-26T00:30:00Z';
    await writeFile(arquivo+'.next',instante+'\n',{mode:0o600});await rename(arquivo+'.next',arquivo);
    for(const c of contexts)for(const p of c.pages())await p.clock.setSystemTime(new Date(instante));
    let p=await abrirSerie(a,0,'Ocorrência da sessão');
    const card=p.locator('section.occurrence .person').filter({hasText:nome});
    await card.getByRole('button',{name:'Presente',exact:true}).click();
    const confirmacao=expectResponse(p,'POST',gruposPath+'/sessoes/'+idsSerie[0]+'/confirmacao-ocorrencia',200);
    await p.getByRole('button',{name:'Confirmar realização',exact:true}).click();
    const realizada=await (await confirmacao).json();
    assert.equal(realizada.status,'REALIZADA');assert.equal(participante(realizada).statusPresenca,'PRESENTE');
    await card.getByText('Confirmada: Presente',{exact:true}).waitFor();
    // Second synthetic identity, created through the same real registration form.
    await openForm(p);
    for(const [id,value] of Object.entries({nome:nomeRetro,nomeMae:'Responsável Retroativa Sintética',dataNascimento:'1996-03-12',cpf:cpfRetro,cns:cnsRetro,telefone:'81999990004'}))await p.locator('#'+id).fill(value);
    for(const [id,value] of Object.entries({sexo:'FEMININO',racacor:'PARDA',capsReferencia:'CAPS_AD',tipoAcompanhamento:'AMBOS'}))await p.locator('#'+id).selectOption(value);
    await p.locator('#situacaoRua').selectOption({label:'Sim'});
    await p.locator('#usfReferencia').selectOption({label:'USF sintética A'});
    const cadastro=expectResponse(p,'POST',api+'/pacientes',201);
    await p.locator('form').filter({has:p.locator('#nome')}).locator('button[type=submit]').click();
    const criada=await (await cadastro).json();retroId=criada.paciente;
    assert(retroId&&retroId!==pessoa);
    await p.waitForURL('**/pacientes/detalhes/'+retroId+'?*');
    await p.getByRole('heading',{name:nomeRetro,exact:true}).waitFor();
    assert.equal((await detail(a,retroId)).paciente.indicadores.countFaltas,0);
    const rota=gruposPath+'/'+serieId+'/inscricoes-retroativas';
    const negada=await recepcaoA.page.request.post(base+rota,{headers:{Authorization:'Bearer '+recepcaoA.token},data:{pacienteId:retroId,frequenciasPassadas:[{sessaoId:idsSerie[0],statusPresenca:'FALTOU'}]}});
    assert.equal(negada.status(),403);
    p=await abrirSerie(a,0,'Participantes');
    await p.getByLabel('Alcance da inscrição').selectOption('RETROATIVA');
    await p.getByPlaceholder('Nome, CPF ou CNS').fill(cpfRetro);
    const pesquisa=expectResponse(p,'GET',api+'/pacientes/pesquisa',200,u=>u.searchParams.get('q')===cpfRetro);
    await p.getByRole('button',{name:'Buscar',exact:true}).click();
    assert((await (await pesquisa).json()).pacientes.some(x=>x.idPublico===retroId));
    await p.getByRole('button',{name:nomeRetro,exact:true}).click();
    const confirmar=p.getByRole('button',{name:'Confirmar inscrição',exact:true});
    assert(await confirmar.isDisabled(),'Frequência realizada obrigatória');
    const passadas=p.locator('.past-session');
    assert.equal(await passadas.count(),3);
    await passadas.filter({hasText:'02/12/2026'}).getByText('Sessão cancelada • sem falta',{exact:true}).waitFor();
    assert.equal(await passadas.filter({hasText:'02/12/2026'}).getByRole('button').count(),0);
    await passadas.filter({hasText:'25/11/2026'}).getByRole('button',{name:'Faltou',exact:true}).click();
    await shot(p,'serie-inscricao-retroativa');
    const resp=expectResponse(p,'POST',rota,200);
    await confirmar.click();
    const alteradas=await (await resp).json();
    assert.deepEqual(new Set(alteradas),new Set([idsSerie[0],idsSerie[2]]));
    await p.getByText('Inscrição na série registrada.',{exact:true}).waitFor();
    const sessoes=await lerSerie(a),retro=x=>x.participantes.find(y=>y.pacienteId===retroId);
    assert.equal(retro(sessoes[0]).statusPresenca,'FALTOU');
    assert.equal(retro(sessoes[1]),undefined);
    assert.equal(retro(sessoes[2]).statusPresenca,'NAO_REGISTRADA');
    assert.equal(participante(sessoes[0]).statusPresenca,'PRESENTE');
    assert.equal((await detail(a,retroId)).paciente.indicadores.countFaltas,1);
    assert.equal((await detail(a,pessoa)).paciente.indicadores.countFaltas,0);
    assert.equal((await detail(b,pessoa)).paciente.indicadores.countFaltas,0);
    await get(b,api+'/pacientes/'+retroId+'/detalhe',404);
    await shot(p,'serie-inscricao-confirmada');
  });
  const revisoes=api+'/pacientes/'+pessoa+'/vinculos/'+localA+'/revisoes';
  const fila=api+'/relatorios/pendencias';
  const motivoIndividual='Solicitação sintética para conferência do atendimento remarcado.';
  const motivoColetivo='Solicitação sintética para conferência da sessão coletiva.';
  const motivoAprovacao='Aprovação sintética para análise posterior, sem alterar frequência.';
  const motivoRejeicao='Rejeição sintética após conferência dos registros da sessão.';
  let ticketIndividual,ticketColetivo,adminB,estadoAntes;
  async function estadoClinico(){
    const pa=await get(a,api+'/pacientes/'+pessoa+'/prontuario');
    const pb=await get(b,api+'/pacientes/'+pessoa+'/prontuario');
    const individual=await get(a,agendaPath+'/'+sucessor.id);
    const coletiva=await sessaoAtual(a);
    return {
      a:{versao:pa.paciente.versao,indicadores:pa.paciente.indicadores,atendimentos:pa.atendimentos,sessoes:pa.sessoes,historico:pa.historico,presencas:pa.presencasComprovadas,faltas:pa.faltasComprovadas},
      b:{versao:pb.paciente.versao,indicadores:pb.paciente.indicadores,atendimentos:pb.atendimentos,sessoes:pb.sessoes,historico:pb.historico,presencas:pb.presencasComprovadas,faltas:pb.faltasComprovadas},
      individual:{id:individual.id,version:individual.version,reserva:individual.situacaoReserva,frequencia:individual.frequenciaAssistencial},
      coletiva:{id:coletiva.id,version:coletiva.version,status:coletiva.status,participantes:coletiva.participantes}
    };
  }
  async function abrirRevisoes(){
    const p=a.page;
    await p.goto(base+'/pacientes/detalhes/'+pessoa+'?vinculo='+localA);
    await p.getByRole('link',{name:'Revisões clínicas',exact:true}).click();
    await p.getByRole('heading',{name:'Revisões clínicas',exact:true}).waitFor();
    return p;
  }
  function linhaRevisao(p, tipo, id) {
    const rotulo = { AGENDAMENTO: 'Atendimento individual', SESSAO_GRUPO: 'Sessão de grupo' }[tipo];
    return p.getByRole('row')
      .filter({ has: p.getByRole('cell', { name: rotulo, exact: true }) })
      .filter({ has: p.getByText('Referência ' + id, { exact: true }) });
  }
  async function solicitarRevisao(tipo,id,motivo){
    const p=await abrirRevisoes();
    await linhaRevisao(p, tipo, id).getByRole('button',{name:'Selecionar',exact:true}).click();
    const registrar=p.getByRole('button',{name:'Registrar solicitação',exact:true});
    assert(await registrar.isDisabled(),'Justificativa obrigatória na solicitação');
    await p.getByLabel('Justificativa (10 a 2.000 caracteres)').fill('curta');
    assert(await registrar.isDisabled());
    await p.getByLabel('Justificativa (10 a 2.000 caracteres)').fill(motivo);
    const resp=expectResponse(p,'POST',revisoes,200,u=>u.searchParams.get('version')===String(estadoAntes.a.versao));
    await registrar.click();
    const ticket=await (await resp).json();
    assert.match(ticket,/^[0-9a-f-]{36}$/i);
    await p.getByText('Solicitação registrada. O atendimento e sua frequência não foram alterados.',{exact:true}).waitFor();
    assert.equal(await p.getByRole('button',{name:'Selecionar',exact:true}).first().isDisabled(),true,'Nova solicitação exige consulta atualizada');
    await shot(p,'revisao-'+tipo.toLowerCase());
    return ticket;
  }
  function linhaFila(p,tipo,id){
    return p.getByRole('row').filter({has:p.getByRole('cell',{name:nome,exact:true})}).filter({has:p.getByRole('cell',{name:tipo.replaceAll('_',' ')+' · '+id,exact:true})});
  }
  await step('solicitações clínicas individuais e coletivas não alteram fatos nem indicadores',async()=>{
    estadoAntes=await estadoClinico();
    ticketIndividual=await solicitarRevisao('AGENDAMENTO',sucessor.id,motivoIndividual);
    ticketColetivo=await solicitarRevisao('SESSAO_GRUPO',sessaoId,motivoColetivo);
    assert.notEqual(ticketIndividual,ticketColetivo);
    assert.deepEqual(await estadoClinico(),estadoAntes);
    const pendentes=await get(admin,fila+'?estado=PENDENTE');
    assert.equal(pendentes.pendentes,2);
    for(const [ticket,registro,justificativa] of [[ticketIndividual,sucessor.id,motivoIndividual],[ticketColetivo,sessaoId,motivoColetivo]]){
      const item=pendentes.itens.find(x=>x.ticket===ticket);
      assert(item);assert.equal(item.vinculo,localA);assert.equal(item.registro,registro);
      assert.equal(item.justificativaSolicitacao,justificativa);
      assert.equal(item.aplicacao,'SEM_APLICACAO');
    }
    const payload={tipo:'AGENDAMENTO',registro:sucessor.id,justificativa:motivoIndividual};
    const negada=await recepcaoA.page.request.post(base+revisoes+'?version='+estadoAntes.a.versao,{headers:{Authorization:'Bearer '+recepcaoA.token},data:payload});
    assert.equal(negada.status(),403);
    adminB=await login('ADMINISTRADOR','b');
    const externa=await adminB.page.request.post(base+api+'/pacientes/'+pessoa+'/vinculos/'+localB+'/revisoes?version='+estadoAntes.b.versao,{headers:{Authorization:'Bearer '+adminB.token},data:payload});
    assert.equal(externa.status(),404,'Vínculo B não autoriza revisão de fato A');
    await get(a,fila,403);await get(recepcaoA,fila,403);
    assert.equal((await get(adminB,fila)).total,0);
  });
  await step('administrador aprova solicitação sem executar correção clínica',async()=>{
    const p=admin.page;await p.goto(base+'/pendencias-clinicas');
    await p.getByRole('heading',{name:'Pendências clínicas',exact:true}).waitFor();
    await p.getByLabel('Situação da decisão').selectOption('PENDENTE');
    await linhaFila(p,'AGENDAMENTO',sucessor.id).getByRole('button',{name:'Detalhes',exact:true}).click();
    const detalhes=p.getByRole('region',{name:'Detalhes da solicitação'});
    await detalhes.getByText(motivoIndividual,{exact:true}).waitFor();
    const aprovar=detalhes.getByRole('button',{name:'Aprovar',exact:true});
    assert(await aprovar.isDisabled());
    const caminho=revisoes+'/'+ticketIndividual+'/decisao';
    const data={decisao:'APROVAR',justificativa:motivoAprovacao};
    for(const actor of [a,recepcaoA]){
      const negada=await actor.page.request.post(base+caminho+'?version='+estadoAntes.a.versao,{headers:{Authorization:'Bearer '+actor.token},data});
      assert.equal(negada.status(),403);
    }
    const externa=await adminB.page.request.post(base+api+'/pacientes/'+pessoa+'/vinculos/'+localB+'/revisoes/'+ticketIndividual+'/decisao?version='+estadoAntes.b.versao,{headers:{Authorization:'Bearer '+adminB.token},data});
    assert.equal(externa.status(),404);
    await detalhes.getByLabel('Justificativa da decisão (10 a 2.000 caracteres)').fill(motivoAprovacao);
    const resp=expectResponse(p,'POST',caminho,200);
    await aprovar.click();const decisao=await (await resp).json();
    await p.getByText('Decisão registrada. Nenhuma correção clínica foi aplicada por esta ação.',{exact:true}).waitFor();
    const aprovadas=await get(admin,fila+'?estado=APROVADA');
    const item=aprovadas.itens.find(x=>x.ticket===ticketIndividual);
    assert(item);assert.equal(item.decisao,decisao);assert.equal(item.justificativaDecisao,motivoAprovacao);assert.equal(item.aplicacao,'SEM_APLICACAO');
    assert.deepEqual(await estadoClinico(),estadoAntes);
    await p.getByLabel('Situação da decisão').selectOption('APROVADA');
    await linhaFila(p,'AGENDAMENTO',sucessor.id).getByRole('button',{name:'Detalhes',exact:true}).click();
    await detalhes.getByText(motivoAprovacao,{exact:true}).waitFor();
    await detalhes.getByRole('link',{name:'Conferir fatos para resolução vinculada à decisão'}).waitFor();
    assert.equal(await detalhes.getByRole('button',{name:'Aprovar',exact:true}).count(),0);
    await shot(p,'pendencia-aprovada');
  });
  await step('rejeição preserva registros e decisão anterior, com fila isolada',async()=>{
    const p=admin.page;
    await p.getByLabel('Situação da decisão').selectOption('PENDENTE');
    await linhaFila(p,'SESSAO_GRUPO',sessaoId).getByRole('button',{name:'Detalhes',exact:true}).click();
    const detalhes=p.getByRole('region',{name:'Detalhes da solicitação'});
    await detalhes.getByText(motivoColetivo,{exact:true}).waitFor();
    const rejeitar=detalhes.getByRole('button',{name:'Rejeitar',exact:true});
    assert(await rejeitar.isDisabled());
    await detalhes.getByLabel('Justificativa da decisão (10 a 2.000 caracteres)').fill(motivoRejeicao);
    const caminho=revisoes+'/'+ticketColetivo+'/decisao';
    const resp=expectResponse(p,'POST',caminho,200);
    await rejeitar.click();const decisao=await (await resp).json();
    await p.getByText('Nenhuma solicitação nesta página.',{exact:true}).waitFor();
    const rejeitadas=await get(admin,fila+'?estado=REJEITADA');
    const item=rejeitadas.itens.find(x=>x.ticket===ticketColetivo);
    assert(item);assert.equal(item.decisao,decisao);assert.equal(item.justificativaDecisao,motivoRejeicao);assert.equal(item.aplicacao,'SEM_APLICACAO');
    const todas=await get(admin,fila);
    assert.equal(todas.pendentes,0);assert.equal(todas.aprovadas,1);assert.equal(todas.rejeitadas,1);
    const repetida=await admin.page.request.post(base+revisoes+'/'+ticketIndividual+'/decisao?version='+estadoAntes.a.versao,{headers:{Authorization:'Bearer '+admin.token},data:{decisao:'REJEITAR',justificativa:motivoRejeicao}});
    assert.equal(repetida.status(),422,'Decisão anterior não pode ser sobrescrita');
    const erroRepeticao=await repetida.json();
    assert.equal(erroRepeticao.code,'VALIDATION_FAILED','Decisão duplicada deve ser recusada por validação de domínio, não por versão obsoleta');
    assert.equal(erroRepeticao.message,'Ja existe uma decisao para esta pendencia.');
    const aposRepeticao=await get(admin,fila);
    assert.deepEqual(aposRepeticao,todas,'A recusa deve preservar integralmente os tickets, decisões, justificativas, totais e aplicações');
    assert.equal((await get(adminB,fila)).total,0);
    assert.deepEqual(await estadoClinico(),estadoAntes);
    await p.getByLabel('Situação da decisão').selectOption('REJEITADA');
    await linhaFila(p,'SESSAO_GRUPO',sessaoId).getByRole('button',{name:'Detalhes',exact:true}).click();
    await detalhes.getByText(motivoRejeicao,{exact:true}).waitFor();
    assert.equal(await detalhes.getByRole('link',{name:'Conferir fatos para resolução vinculada à decisão'}).count(),0);
    await shot(p,'pendencia-rejeitada');
  });
  const nomeDup='Caso Sintético Duplicidade',cpfDup='11144477735';
  let profB,dup,vd,rotaDup,rotaRev,refsDup,ticketDup,decisaoDup,resolucaoDup,originaisDup,estadoA;
  const justificativaDup='Conferência sintética: os dois registros representam o mesmo atendimento.';
  const justificativaDecDup='Aprovação administrativa sintética para conferência da duplicidade.';
  const justificativaResolucao='Duplicidade comprovada pela origem sintética dos dois registros; preservar ambos.';
  const justificativaDesfazer='Nova conferência sintética: desfazer a resolução e restaurar a contribuição.';
  async function prontuarioDup(){return get(profB,api+'/pacientes/'+dup+'/prontuario');}
  async function conferirOriginais(){
    const atuais=await Promise.all(refsDup.map(r=>get(profB,agendaPath+'/'+r.id)));
    assert.deepEqual(atuais,originaisDup,'Os registros de atendimento originais devem permanecer íntegros');
  }
  function linhaDup(p){return p.getByRole('row').filter({has:p.getByRole('cell',{name:nomeDup,exact:true})});}
  await step('duplicidade histórica sintética exige análise e decisão sem aplicação automática',async()=>{
    profB=await login('PROFISSIONAL','b');
    await profB.page.clock.setSystemTime(new Date('2026-11-26T00:30:00Z'));
    const pesquisa=await get(profB,api+'/pacientes/pesquisa?q='+cpfDup);
    assert.equal(pesquisa.pacientes.length,1);
    dup=pesquisa.pacientes[0].idPublico;vd=pesquisa.pacientes[0].vinculo;
    rotaDup=api+'/pacientes/'+dup+'/vinculos/'+vd+'/resolucoes-frequencia';
    rotaRev=api+'/pacientes/'+dup+'/vinculos/'+vd+'/revisoes';
    const candidatos=await get(profB,rotaDup+'/candidatos');
    assert.equal(candidatos.total,1);const grupo=candidatos.candidatos[0];
    assert.equal(grupo.tipo,'FREQUENCIAS_COINCIDENTES');assert.equal(grupo.fatos.length,2);
    assert(grupo.fatos.every(f=>!f.presente&&f.podeDesconsiderar&&f.referencia.fonte==='ATENDIMENTO_INDIVIDUAL'));
    refsDup=grupo.fatos.map(f=>f.referencia).sort((x,y)=>x.id-y.id);
    originaisDup=await Promise.all(refsDup.map(r=>get(profB,agendaPath+'/'+r.id)));
    assert(originaisDup.every(x=>x.frequenciaAssistencial==='FALTOU'));
    const antes=await prontuarioDup();assert.equal(antes.faltasComprovadas,2);
    assert.equal(antes.paciente.indicadores.countFaltas,2);
    assert.deepEqual(antes.atendimentosDesconsiderados,[]);
    estadoA=await estadoClinico();
    await get(a,rotaDup+'/candidatos',404);await get(b,rotaDup+'/candidatos',403);
    const p=profB.page;await p.goto(base+'/pacientes/detalhes/'+dup+'?vinculo='+vd);
    await p.getByRole('link',{name:'Revisões clínicas',exact:true}).click();
    await linhaRevisao(p, 'AGENDAMENTO', refsDup[1].id).getByRole('button',{name:'Selecionar',exact:true}).click();
    await p.getByLabel('Justificativa (10 a 2.000 caracteres)').fill(justificativaDup);
    const resp=expectResponse(p,'POST',rotaRev,200);
    await p.getByRole('button',{name:'Registrar solicitação',exact:true}).click();
    ticketDup=await (await resp).json();
    await p.getByText('Solicitação registrada. O atendimento e sua frequência não foram alterados.',{exact:true}).waitFor();
    const q=adminB.page;await q.goto(base+'/pendencias-clinicas');
    await linhaDup(q).getByRole('button',{name:'Detalhes',exact:true}).click();
    const detalhes=q.getByRole('region',{name:'Detalhes da solicitação'});
    await detalhes.getByLabel('Justificativa da decisão (10 a 2.000 caracteres)').fill(justificativaDecDup);
    const aprovar=expectResponse(q,'POST',rotaRev+'/'+ticketDup+'/decisao',200);
    await detalhes.getByRole('button',{name:'Aprovar',exact:true}).click();
    decisaoDup=await (await aprovar).json();
    await q.getByText('Decisão registrada. Nenhuma correção clínica foi aplicada por esta ação.',{exact:true}).waitFor();
    const pendencia=(await get(adminB,fila+'?estado=APROVADA')).itens.find(x=>x.ticket===ticketDup);
    assert.equal(pendencia.aplicacao,'SEM_APLICACAO');assert.equal(pendencia.decisao,decisaoDup);
    assert.deepEqual(await prontuarioDup(),antes);
    assert.equal((await get(adminB,rotaDup)).total,0);
    await conferirOriginais();await shot(q,'duplicidade-aprovada-sem-aplicacao');
  });
  await step('resolução vinculada retira apenas contribuição duplicada e preserva fatos',async()=>{
    const p=adminB.page;
    await linhaDup(p).getByRole('button',{name:'Detalhes',exact:true}).click();
    await p.getByRole('link',{name:'Conferir fatos para resolução vinculada à decisão'}).click();
    await p.getByRole('heading',{name:'Resoluções de frequência',exact:true}).waitFor();
    await p.getByRole('button',{name:'Conferir fatos',exact:true}).click();
    await p.getByRole('heading',{name:'Selecionar registros distintos',exact:true}).waitFor();
    const label=r=>'Atendimento individual · '+r.id+' — Faltou';
    const valido=p.getByRole('combobox',{name:'Fato válido',exact:true});
    const desconsiderado=p.getByRole('combobox',{name:'Fato a desconsiderar',exact:true});
    for(const campo of [valido,desconsiderado]){
      await campo.waitFor();
      assert.equal(await campo.count(),1,'Seletor deve possuir nome acessível inequívoco');
      assert.equal(await campo.locator('option').count(),3,'Seleção inicial e dois fatos');
    }
    await valido.selectOption({label:label(refsDup[0])});
    await desconsiderado.selectOption({label:label(refsDup[1])});
    assert.equal(await valido.locator('option:checked').innerText(),label(refsDup[0]));
    assert.equal(await desconsiderado.locator('option:checked').innerText(),label(refsDup[1]));
    const enviar=p.getByRole('button',{name:'Registrar resolução',exact:true});
    await p.getByLabel('Justificativa da operação (10 a 2.000 caracteres)').fill(justificativaResolucao);
    assert(await enviar.isDisabled(),'Confirmação explícita de duplicidade obrigatória');
    await p.getByRole('checkbox',{name:/Conferi as evidências/}).check();
    const versao=(await get(adminB,rotaDup+'/candidatos')).versaoVinculo;
    const payload={valido:refsDup[0],desconsiderado:refsDup[1],justificativa:justificativaResolucao,ticket:ticketDup};
    const negada=await b.page.request.post(base+rotaDup+'?version='+versao,{headers:{Authorization:'Bearer '+b.token},data:payload});
    assert.equal(negada.status(),403);
    const externa=await admin.page.request.post(base+rotaDup+'?version='+versao,{headers:{Authorization:'Bearer '+admin.token},data:payload});
    assert.equal(externa.status(),404);
    const resp=expectResponse(p,'POST',rotaDup,201);await enviar.click();
    resolucaoDup=(await (await resp).json()).id;
    await p.getByText('Operação registrada. Atualize a consulta para verificar o estado e a trilha resultantes.',{exact:true}).waitFor();
    const apos=await prontuarioDup();
    assert.equal(apos.faltasComprovadas,1);assert.equal(apos.paciente.indicadores.countFaltas,1);
    assert.deepEqual(apos.atendimentosDesconsiderados,[refsDup[1].id]);
    assert.equal(apos.atendimentos.length,2);
    assert(apos.historico.some(x=>x.agendamentoId===refsDup[1].id&&x.desconsiderado),'Histórico do duplicado continua consultável');
    await conferirOriginais();
    const trilha=await get(adminB,rotaDup);assert.equal(trilha.total,1);
    const r=trilha.registros[0];assert.equal(r.id,resolucaoDup);assert.equal(r.ticket,ticketDup);assert.equal(r.decisao,decisaoDup);
    assert.equal(r.fatoValido,refsDup[0].id);assert.equal(r.fatoDesconsiderado,refsDup[1].id);
    assert.equal(r.justificativa,justificativaResolucao);assert.equal(r.reversao,null);
    const pendencia=(await get(adminB,fila+'?estado=APROVADA')).itens.find(x=>x.ticket===ticketDup);
    assert.equal(pendencia.aplicacao,'RESOLUCAO_REGISTRADA');assert.equal(pendencia.resolucaoAtiva,resolucaoDup);
    assert.deepEqual(await estadoClinico(),estadoA);
    await p.getByRole('button',{name:'Atualizar consulta',exact:true}).click();
    await p.getByText(justificativaResolucao,{exact:true}).waitFor();
    await shot(p,'duplicidade-resolvida');
  });
  await step('reversão justificada restaura contribuição e preserva resolução e decisão',async()=>{
    const p=adminB.page;await p.getByRole('button',{name:'Preparar reversão',exact:true}).click();
    const regiao=p.getByRole('region',{name:'Confirmação da reversão'});
    const enviar=regiao.getByRole('button',{name:'Confirmar reversão',exact:true});
    assert(await enviar.isDisabled());
    await regiao.getByLabel('Nova justificativa da reversão (10 a 2.000 caracteres)').fill(justificativaDesfazer);
    const versao=(await get(adminB,rotaDup)).versaoVinculo;
    const rota=rotaDup+'/'+resolucaoDup+'/desfazer';
    const negada=await b.page.request.post(base+rota+'?version='+versao,{headers:{Authorization:'Bearer '+b.token},data:{justificativa:justificativaDesfazer}});
    assert.equal(negada.status(),403);
    const resp=expectResponse(p,'POST',rota,201);
    await enviar.click();const reversao=(await (await resp).json()).id;
    await p.getByText('Operação registrada. Atualize a consulta para verificar o estado e a trilha resultantes.',{exact:true}).waitFor();
    const apos=await prontuarioDup();
    assert.equal(apos.faltasComprovadas,2);assert.equal(apos.paciente.indicadores.countFaltas,2);
    assert.deepEqual(apos.atendimentosDesconsiderados,[]);assert.equal(apos.atendimentos.length,2);
    await conferirOriginais();
    const trilha=await get(adminB,rotaDup);assert.equal(trilha.total,1);
    const r=trilha.registros[0];assert.equal(r.id,resolucaoDup);assert.equal(r.reversao,reversao);
    assert.equal(r.justificativa,justificativaResolucao);assert.equal(r.justificativaReversao,justificativaDesfazer);
    assert.equal(r.ticket,ticketDup);assert.equal(r.decisao,decisaoDup);
    const pendencia=(await get(adminB,fila+'?estado=APROVADA')).itens.find(x=>x.ticket===ticketDup);
    assert.equal(pendencia.aplicacao,'REVERTIDA');assert.equal(pendencia.decisao,decisaoDup);assert.equal(pendencia.resolucaoAtiva,null);
    assert.equal((await get(profB,rotaDup+'/candidatos')).total,1);
    assert.deepEqual(await estadoClinico(),estadoA);
    await p.getByRole('button',{name:'Atualizar consulta',exact:true}).click();
    await p.getByRole('heading',{name:/Resolução revertida/}).waitFor();
    await p.getByText(justificativaDesfazer,{exact:false}).waitFor();
    assert.equal(await p.getByRole('button',{name:'Preparar reversão',exact:true}).count(),0);
    await shot(p,'duplicidade-revertida');
  });
  const nomeOrigem='Caso Sintético Origem',cpfOrigem='12345678909';
  let po,vo,revOrigem,fonteOrigem,histOrigem,ticketOrigem,decOrigem,apOrigem,revEvento,novoTicket,antesOrigem,estadoOutros;
  const motivosOrigem={
    solicitacao:'Solicitação sintética de conferência da fonte histórica local.',
    decisao:'Aprovação sintética após comprovação da fonte do atendimento.',
    aplicar:'Reconhecimento sintético da origem comprovada do registro.',
    desfazer:'Nova análise sintética para retirar o reconhecimento anterior.',
    reabrir:'Reabertura sintética para nova decisão administrativa independente.',
    novaDecisao:'Nova aprovação sintética após conferir novamente a fonte.',
    novaAplicacao:'Novo reconhecimento sintético após nova decisão registrada.'
  };
  const auditoriaO=ticket=>get(adminB,revOrigem+'/'+ticket+'/origem/auditoria');
  const prontuarioO=()=>get(adminB,api+'/pacientes/'+po+'/prontuario');
  async function conferirFilaOrigem(ticket,estado,aplicacaoOrigem,registroAplicacaoOrigem=null,registroReversaoOrigem=null){
    const pagina=await get(adminB,fila+'?estado='+estado);
    const item=pagina.itens.find(x=>x.ticket===ticket);
    assert(item,'Solicitação deve constar na fila local: '+ticket);
    assert.equal(item.paciente,po);assert.equal(item.vinculo,vo);assert.equal(item.registro,histOrigem);
    assert.equal(item.revisaoOrigem,true);assert.equal(item.estado,estado);
    assert.equal(item.aplicacao,'SEM_APLICACAO','Reconhecer origem não aplica resolução de duplicidade');
    assert.equal(item.resolucaoAtiva,null);
    assert.equal(item.aplicacaoOrigem,aplicacaoOrigem,'Estado específico de origem na fila');
    assert.equal(item.registroAplicacaoOrigem,registroAplicacaoOrigem);
    assert.equal(item.registroReversaoOrigem,registroReversaoOrigem);
    return item;
  }
  async function conferirFonteOrigem(){
    const atual=await get(adminB,agendaPath+'/'+fonteOrigem.id);
    assert.deepEqual(atual,fonteOrigem,'Reconhecimento não modifica o atendimento fonte');
    const pr=await prontuarioO();
    assert.deepEqual(pr.atendimentos,antesOrigem.atendimentos);
    assert.equal(pr.presencasComprovadas,antesOrigem.presencasComprovadas);
    assert.equal(pr.faltasComprovadas,antesOrigem.faltasComprovadas,'Não criar frequência adicional');
    assert.deepEqual(await estadoClinico(),estadoOutros);
    return pr;
  }
  async function abrirFilaOrigem(estado){
    const p=adminB.page;await p.goto(base+'/pendencias-clinicas');
    await p.getByRole('heading',{name:'Pendências clínicas',exact:true}).waitFor();
    const rotulo=estado==='PENDENTE'?'Pendente de revisão':'Decisão aprovada — sem aplicação automática';
    await p.getByLabel('Situação da decisão').selectOption(estado);
    const row=p.getByRole('row')
      .filter({has:p.getByRole('cell',{name:nomeOrigem,exact:true})})
      .filter({has:p.getByRole('cell',{name:'HISTORICO · '+histOrigem,exact:true})})
      .filter({has:p.getByRole('cell',{name:rotulo,exact:true})});
    await row.getByRole('button',{name:'Detalhes',exact:true}).click();
    return p;
  }
  async function aprovarOrigem(ticket,motivo){
    const p=await abrirFilaOrigem('PENDENTE');
    const detalhes=p.getByRole('region',{name:'Detalhes da solicitação'});
    await detalhes.getByText('Revisão de origem histórica',{exact:true}).waitFor();
    const enviar=detalhes.getByRole('button',{name:'Aprovar',exact:true});
    assert(await enviar.isDisabled());
    await detalhes.getByLabel('Justificativa da decisão (10 a 2.000 caracteres)').fill(motivo);
    const resp=expectResponse(p,'POST',revOrigem+'/'+ticket+'/decisao',200);
    await enviar.click();const id=await (await resp).json();
    await p.getByText('Decisão registrada. Nenhuma correção clínica foi aplicada por esta ação.',{exact:true}).waitFor();
    return id;
  }
  async function abrirTrilhaOrigem(ticket){
    const p=adminB.page;
    await p.goto(base+'/pacientes/detalhes/'+po+'/revisoes/'+vo+'/origem/'+ticket);
    await p.getByRole('heading',{name:'Revisão de origem histórica',exact:true}).waitFor();
    await p.getByRole('heading',{name:'Trilha da origem — histórico '+histOrigem,exact:true}).waitFor();
    return p;
  }
  async function comandoO(p,caminho,rotulo,motivo){
    const botao=p.getByRole('button',{name:rotulo,exact:true});
    assert(await botao.isDisabled(),'Justificativa obrigatória: '+rotulo);
    await p.getByLabel('Justificativa da operação (10 a 2.000 caracteres)').fill(motivo);
    const resp=expectResponse(p,'POST',caminho,201);
    await botao.click();const id=(await (await resp).json()).id;
    await p.getByText('Operação registrada. Atualize a consulta para verificar o estado e a trilha resultantes.',{exact:true}).waitFor();
    await p.getByRole('button',{name:'Atualizar consulta',exact:true}).click();
    return id;
  }
  await step('origem histórica exige fonte comprovada e aprovação administrativa sem aplicação',async()=>{
    const busca=await get(adminB,api+'/pacientes/pesquisa?q='+cpfOrigem);
    assert.equal(busca.pacientes.length,1);po=busca.pacientes[0].idPublico;vo=busca.pacientes[0].vinculo;
    revOrigem=api+'/pacientes/'+po+'/vinculos/'+vo+'/revisoes';
    const candidatos=await get(adminB,revOrigem+'/candidatos-origem');
    assert.equal(candidatos.candidatos.length,1);
    const candidato=candidatos.candidatos[0];histOrigem=candidato.historico;
    assert.equal(candidato.fonte,'AGENDAMENTO');assert.equal(candidato.frequencia,'FALTOU');
    fonteOrigem=await get(adminB,agendaPath+'/'+candidato.registroFonte);
    assert.equal(fonteOrigem.frequenciaAssistencial,'FALTOU');
    antesOrigem=await prontuarioO();estadoOutros=await estadoClinico();
    assert(!antesOrigem.historico.some(x=>x.id===histOrigem),'Histórico sem origem não deve ser exposto no prontuário');
    await get(admin,revOrigem+'/candidatos-origem',404);
    await get(profB,revOrigem+'/candidatos-origem',403);
    await get(b,revOrigem+'/candidatos-origem',403);
    const p=adminB.page;await p.goto(base+'/pacientes/detalhes/'+po+'?vinculo='+vo);
    await p.getByRole('link',{name:'Revisões clínicas',exact:true}).click();
    await p.getByRole('button',{name:'Consultar evidências',exact:true}).click();
    const dataOrigem = candidato.ocorridoEm.slice(0, 10).split('-').reverse().join('/');
    const horarioOrigem = candidato.ocorridoEm.slice(11, 16);
    await p.getByRole('heading', {name:'Atendimento individual · '+dataOrigem+' '+horarioOrigem,exact:true}).waitFor();
    await p.getByText('Histórico '+histOrigem+' · fonte '+candidato.registroFonte,{exact:true}).waitFor();
    await p.getByRole('button',{name:'Selecionar histórico',exact:true}).click();
    const registrar=p.getByRole('button',{name:'Registrar solicitação',exact:true});
    assert(await registrar.isDisabled());
    await p.getByLabel('Justificativa (10 a 2.000 caracteres)').fill(motivosOrigem.solicitacao);
    const resp=expectResponse(p,'POST',revOrigem,200);
    await registrar.click();ticketOrigem=await (await resp).json();
    await p.getByText('Solicitação registrada. O atendimento e sua frequência não foram alterados.',{exact:true}).waitFor();
    const pendente=await auditoriaO(ticketOrigem);
    assert.equal(pendente.decisao,null);assert.equal(pendente.aplicacao,null);
    const negada=await adminB.page.request.post(base+revOrigem+'/'+ticketOrigem+'/origem/aplicar?version='+pendente.versaoVinculo,{headers:{Authorization:'Bearer '+adminB.token},data:{justificativa:motivosOrigem.aplicar}});
    assert.equal(negada.status(),409,'Aplicação antes de aprovação deve ser recusada');
    decOrigem=await aprovarOrigem(ticketOrigem,motivosOrigem.decisao);
    const audit=await auditoriaO(ticketOrigem);
    assert.equal(audit.decisao.evento.id,decOrigem);assert.equal(audit.decisao.resultado,'APROVAR');
    assert.equal(audit.prova.fonte,'AGENDAMENTO');assert.equal(audit.prova.registroFonte,fonteOrigem.id);
    assert.equal(audit.prova.versaoFonte,fonteOrigem.version);assert.equal(audit.prova.frequencia,'FALTOU');
    assert.equal(audit.estadoAplicacao,'SEM_APLICACAO');assert.equal(audit.integridadeEventos,true);
    assert.deepEqual(await prontuarioO(),antesOrigem);
    const item=await conferirFilaOrigem(ticketOrigem,'APROVADA','SEM_APLICACAO');
    assert.equal(item.decisao,decOrigem);
    const q=await abrirFilaOrigem('APROVADA');
    await q.getByRole('link',{name:'Consultar prova, aplicação e auditoria de origem',exact:true}).click();
    await q.getByRole('heading',{name:'Prova registrada na aprovação',exact:true}).waitFor();
    await shot(q,'origem-prova-aprovada');
  });
  await step('reconhecimento de origem não cria frequência e mantém auditoria isolada',async()=>{
    const p=adminB.page;
    const caminho=revOrigem+'/'+ticketOrigem+'/origem/aplicar';
    const audit=await auditoriaO(ticketOrigem);
    for(const actor of [profB,b,admin]){
      const r=await actor.page.request.post(base+caminho+'?version='+audit.versaoVinculo,{headers:{Authorization:'Bearer '+actor.token},data:{justificativa:motivosOrigem.aplicar}});
      assert.equal(r.status(),actor===admin?404:403);
    }
    apOrigem=await comandoO(p,caminho,'Aplicar reconhecimento de origem',motivosOrigem.aplicar);
    await p.getByText('Aplicação: Origem reconhecida',{exact:true}).waitFor();
    const depois=await auditoriaO(ticketOrigem);
    assert.equal(depois.aplicacao.id,apOrigem);assert.equal(depois.aplicacao.justificativa,motivosOrigem.aplicar);
    assert.deepEqual(depois.prova,audit.prova);assert.deepEqual(depois.decisao,audit.decisao);
    assert.equal(depois.integridadeEventos,true);
    const pr=await conferirFonteOrigem();const evento=pr.historico.find(x=>x.id===histOrigem);
    assert(evento?.origemCorrigida);assert.equal(evento.agendamentoId,fonteOrigem.id);
    assert.equal(pr.historico.filter(x=>x.id===histOrigem).length,1);
    await get(admin,revOrigem+'/'+ticketOrigem+'/origem/auditoria',404);
    await get(profB,revOrigem+'/'+ticketOrigem+'/origem/auditoria',403);
    const filaO=await conferirFilaOrigem(ticketOrigem,'APROVADA','ORIGEM_RECONHECIDA',apOrigem);
    assert.equal(filaO.decisao,decOrigem);
    await shot(p,'origem-reconhecida');
  });
  await step('reversão e reabertura preservam trilha e exigem nova decisão',async()=>{
    const p=adminB.page;
    const original=await auditoriaO(ticketOrigem);
    revEvento=await comandoO(p,revOrigem+'/origem/aplicacoes/'+apOrigem+'/desfazer','Desfazer aplicação',motivosOrigem.desfazer);
    await p.getByText('Aplicação: Revertida',{exact:true}).waitFor();
    const revertida=await auditoriaO(ticketOrigem);
    assert.equal(revertida.reversao.id,revEvento);assert.equal(revertida.reversao.justificativa,motivosOrigem.desfazer);
    assert.deepEqual(revertida.aplicacao,original.aplicacao);assert.deepEqual(revertida.decisao,original.decisao);
    assert(!(await conferirFonteOrigem()).historico.some(x=>x.id===histOrigem));
    await conferirFilaOrigem(ticketOrigem,'APROVADA','REVERTIDA',apOrigem,revEvento);
    await shot(p,'origem-revertida');
    novoTicket=await comandoO(p,revOrigem+'/'+ticketOrigem+'/origem/reabrir','Reabrir revisão',motivosOrigem.reabrir);
    assert.notEqual(novoTicket,ticketOrigem);
    const anterior=await auditoriaO(ticketOrigem),nova=await auditoriaO(novoTicket);
    assert.deepEqual(anterior.reaberturaPosterior,{anterior:ticketOrigem,nova:novoTicket,motivo:'APLICACAO_REVERTIDA'});
    assert.deepEqual(nova.reaberturaAnterior,anterior.reaberturaPosterior);
    assert.equal(nova.decisao,null);assert.equal(nova.prova,null);assert.equal(nova.aplicacao,null);
    assert.equal(nova.solicitacao.justificativa,motivosOrigem.reabrir);
    assert.deepEqual(anterior.reversao,revertida.reversao);
    assert.equal(anterior.integridadeEventos,true);assert.equal(nova.integridadeEventos,true);
    const anteriorFila=await conferirFilaOrigem(ticketOrigem,'APROVADA','REVERTIDA',apOrigem,revEvento);
    const novaFila=await conferirFilaOrigem(novoTicket,'PENDENTE','SEM_APLICACAO');
    assert.equal(anteriorFila.novaSolicitacao,novoTicket);assert.equal(novaFila.solicitacaoAnterior,ticketOrigem);
    assert.equal(novaFila.decisao,null);
    await p.getByRole('link',{name:novoTicket,exact:true}).click();
    await p.getByText('Aplicação: Sem aplicacao',{exact:true}).waitFor();
    assert(await p.getByRole('button',{name:'Aplicar reconhecimento de origem',exact:true}).isDisabled());
    const negada=await adminB.page.request.post(base+revOrigem+'/'+novoTicket+'/origem/aplicar?version='+nova.versaoVinculo,{headers:{Authorization:'Bearer '+adminB.token},data:{justificativa:motivosOrigem.novaAplicacao}});
    assert.equal(negada.status(),409);
    const novaDec=await aprovarOrigem(novoTicket,motivosOrigem.novaDecisao);
    assert.notEqual(novaDec,decOrigem);
    const q=await abrirTrilhaOrigem(novoTicket);
    const novoReconhecimento=await comandoO(q,revOrigem+'/'+novoTicket+'/origem/aplicar','Aplicar reconhecimento de origem',motivosOrigem.novaAplicacao);
    assert.notEqual(novoReconhecimento,apOrigem);
    await q.getByText('Aplicação: Origem reconhecida',{exact:true}).waitFor();
    const final=await auditoriaO(novoTicket);
    assert.equal(final.decisao.evento.id,novaDec);assert.equal(final.aplicacao.id,novoReconhecimento);
    assert.equal(final.integridadeEventos,true);
    assert.equal((await auditoriaO(ticketOrigem)).estadoAplicacao,'REVERTIDA');
    assert.deepEqual((await auditoriaO(ticketOrigem)).reversao,revertida.reversao);
    assert((await conferirFonteOrigem()).historico.some(x=>x.id===histOrigem&&x.origemCorrigida));
    const antigaFila=await conferirFilaOrigem(ticketOrigem,'APROVADA','REVERTIDA',apOrigem,revEvento);
    const atualFila=await conferirFilaOrigem(novoTicket,'APROVADA','ORIGEM_RECONHECIDA',novoReconhecimento);
    assert.equal(antigaFila.decisao,decOrigem);assert.equal(atualFila.decisao,novaDec);
    assert.equal(antigaFila.novaSolicitacao,novoTicket);assert.equal(atualFila.solicitacaoAnterior,ticketOrigem);
    await shot(q,'origem-nova-aplicacao');
    await q.goto(base+'/pendencias-clinicas');
    await q.getByLabel('Situação da decisão').selectOption('APROVADA');
    const linhas=q.getByRole('row').filter({has:q.getByRole('cell',{name:nomeOrigem,exact:true})});
    await linhas.getByRole('cell',{name:'Origem reconhecida',exact:true}).waitFor();
    await linhas.getByRole('cell',{name:'Revertida',exact:true}).waitFor();
    assert.equal(await linhas.count(),2,'As duas solicitações permanecem na fila');
    await shot(q,'origem-fila-final');
  });
  const casosBusca=[
    {nome:'Caso Sintético Domicílio',cpf:'48372615900',rua:false,acao:'VISITA_DOMICILIAR',texto:'Visita domiciliar recomendada',local:'Rua sintética, 10, Bairro sintético, Cidade sintética, BA'},
    {nome:'Caso Sintético Referência',cpf:'68429315764',rua:true,acao:'PONTO_REFERENCIA',texto:'Busca em ponto de referência recomendada',local:'Ponto sintético da equipe'}
  ];
  const trilhaBusca=api+'/auditoria/busca-ativa';
  const encaminhamentos=[];
  const secBusca=p=>p.locator('app-busca-ativa-local');
  const itemBusca=(p,n)=>secBusca(p).locator('li').filter({has:p.getByText(n,{exact:true})});
  const rotaEnc=c=>api+'/pacientes/'+c.id+'/vinculos/'+c.vinculo+'/busca-ativa/encaminhamento';
  const auditoriaBusca=actor=>get(actor,trilhaBusca+'?tamanho=100');
  const estadoCaso=actor=>Promise.all(casosBusca.map(c=>get(actor,api+'/pacientes/'+c.id+'/prontuario')));
  let estadoCasosAntes,estadoAantes;
  await step('risco vermelho com três faltas apresenta ação adequada à moradia e isolamento',async()=>{
    const lista=await buscarAlertas(profB);
    const externa=await buscarAlertas(a);
    for(const c of casosBusca){
      const pesquisa=await get(profB,api+'/pacientes/pesquisa?q='+c.cpf);
      assert.equal(pesquisa.pacientes.length,1);
      c.id=pesquisa.pacientes[0].idPublico;c.vinculo=pesquisa.pacientes[0].vinculo;
      const d=await detail(profB,c.id);
      assert.equal(d.paciente.indicadores.countFaltas,3);
      assert.equal(d.paciente.indicadores.classificacaoRisco,'VERMELHO');
      assert.equal(d.paciente.indicadores.gatilhoVisitaAcionado,false,'Três faltas independentes não são gatilho de remarcação');
      const alerta=lista.alertas.find(x=>x.idPublico===c.id&&x.vinculo===c.vinculo);
      assert(alerta,'Risco vermelho deve integrar a busca ativa');
      assert.equal(alerta.classificacaoRisco,'VERMELHO');assert.equal(alerta.faltasConsecutivas,3);
      assert.equal(alerta.acao,c.acao);assert.equal(alerta.alerta,c.texto);
      assert.equal(alerta.localBusca,c.local);assert.equal(alerta.avisoAdicional,null);
      assert.equal(alerta.gatilhoVisitaAcionado,false);
      assert(!externa.alertas.some(x=>x.idPublico===c.id));
      await get(a,api+'/pacientes/'+c.id+'/detalhe',404);
    }
    estadoCasosAntes=await estadoCaso(profB);estadoAantes=await estadoClinico();
    const painel=await get(adminB,api+'/painel/resumo');
    assert(painel.distribuicaoClassificacao.vermelhos>=2);
    for(const c of casosBusca)assert(painel.pacientesPrioritarios.some(x=>x.idPublico===c.id&&x.vinculo===c.vinculo));
    const p=profB.page;await p.goto(base+'/painel');
    for(const c of casosBusca){
      const item=itemBusca(p,c.nome);
      await item.getByText(c.texto,{exact:true}).waitFor();
      await item.getByText(c.local,{exact:true}).waitFor();
      await item.getByRole('button',{name:'Registrar encaminhamento',exact:true}).waitFor();
    }
    await shot(p,'busca-ativa-risco-vermelho');
    const recep=b.page;await recep.goto(base+'/painel');
    await itemBusca(recep,casosBusca[0].nome).getByText(casosBusca[0].texto,{exact:true}).waitFor();
    assert.equal(await secBusca(recep).getByRole('button',{name:'Registrar encaminhamento',exact:true}).count(),0);
    assert.equal(await secBusca(recep).getByRole('link',{name:'Ver auditoria',exact:true}).count(),0);
  });
  await step('encaminhamentos RNF17 são auditados sem alterar fatos clínicos',async()=>{
    const p=profB.page;
    for(const c of casosBusca){
      await p.goto(base+'/painel');
      const item=itemBusca(p,c.nome);
      await item.getByRole('button',{name:'Registrar encaminhamento',exact:true}).click();
      const form=secBusca(p).locator('form');
      await form.getByRole('heading',{name:'Encaminhamento de '+c.nome,exact:true}).waitFor();
      const salvar=form.getByRole('button',{name:'Salvar encaminhamento',exact:true});
      assert(await salvar.isDisabled());
      const destino=c.rua?'Equipe sintética de busca em referência':'Equipe sintética de visita domiciliar';
      const descricao=c.rua?'Conferir ponto de referência com a equipe local.':'Organizar avaliação domiciliar com a equipe local.';
      await form.getByLabel('Destino',{exact:true}).fill(destino);
      await form.getByLabel('Descrição',{exact:true}).fill('curta');
      assert(await salvar.isDisabled());
      await form.getByLabel('Descrição',{exact:true}).fill(descricao);
      const resp=expectResponse(p,'POST',rotaEnc(c),200);
      await salvar.click();const resposta=await resp;
      const payload=resposta.request().postDataJSON(),registro=await resposta.json();
      assert.equal(registro.criado,true);
      const e=registro.evento;
      assert.equal(e.tipoEvento,'ENCAMINHAMENTO_ALERTA');assert.equal(e.pacienteId,c.id);
      assert.equal(e.usuarioId,(await get(profB,'/api/usuarios/me')).idPublico);
      assert.equal(e.perfil,'PROFISSIONAL');assert.equal(e.risco,'VERMELHO');
      assert.equal(e.gatilhoConfirmado,false);assert.equal(e.indicadoresPendentes,false);
      assert.equal(e.situacao,'RISCO_VERMELHO');assert.equal(e.situacaoRua,c.rua);
      assert.equal(e.destino,destino);assert.equal(e.descricao,descricao);
      assert.equal(e.idRequisicao,payload.requisicao);
      encaminhamentos.push({c,payload,e});
      await secBusca(p).getByText('Encaminhamento registrado na auditoria da unidade.',{exact:true}).waitFor();
      assert(await item.getByRole('button',{name:'Registrar encaminhamento',exact:true}).isDisabled(),'Atualizar alertas antes de nova ação');
      await shot(p,'busca-encaminhamento-'+(c.rua?'referencia':'domicilio'));
    }
    assert.deepEqual(await estadoCaso(profB),estadoCasosAntes);
    assert.deepEqual(await estadoClinico(),estadoAantes);
    const audit=await auditoriaBusca(adminB),fora=await auditoriaBusca(admin);
    for(const {e} of encaminhamentos){
      assert(audit.content.some(x=>x.id===e.id));
      assert(!fora.content.some(x=>x.pacienteId===e.pacienteId));
    }
    await get(b,trilhaBusca,403);await get(profB,trilhaBusca,403);
    const q=adminB.page;await q.goto(base+'/painel');
    await secBusca(q).getByRole('link',{name:'Ver auditoria',exact:true}).click();
    await q.getByRole('heading',{name:'Auditoria',exact:true}).waitFor();
    for(const {e} of encaminhamentos){
      await q.locator('details.audit-item').filter({hasText:e.descricao}).locator(':scope > summary').click();
      await q.getByText(e.descricao,{exact:true}).waitFor();
    }
    await shot(q,'busca-auditoria-encaminhamentos');
  });
  await step('RNF17 deduplica solicitações e recusa operações indevidas sem perder trilha',async()=>{
    const {c,payload,e}=encaminhamentos[0];
    async function postEnc(actor,dados){
      return actor.page.request.post(base+rotaEnc(c),{headers:{Authorization:'Bearer '+actor.token},data:dados});
    }
    const repetida=await postEnc(profB,payload);
    assert.equal(repetida.status(),200);
    const confirmada=await repetida.json();
    assert.equal(confirmada.criado,false);assert.deepEqual(confirmada.evento,e);
    const alterada=await postEnc(profB,{...payload,descricao:'Tentativa sintética de alteração da solicitação original.'});
    assert.equal(alterada.status(),409);
    assert.equal((await postEnc(b,{...payload,requisicao:crypto.randomUUID()})).status(),403);
    assert.equal((await postEnc(admin,{...payload,requisicao:crypto.randomUUID()})).status(),404);
    const chaveLista=crypto.randomUUID();
    const lista1=await get(profB,buscaPath+'?requisicao='+chaveLista);
    const lista2=await get(profB,buscaPath+'?requisicao='+chaveLista);
    assert.deepEqual(lista2,lista1);
    const antes=await auditoriaBusca(adminB);
    const consultas=antes.content.filter(x=>x.idRequisicao===chaveLista);
    assert.equal(consultas.length,1);
    assert.equal(consultas[0].tipoEvento,'CONSULTA_LISTA_BUSCA_ATIVA');
    assert.equal(consultas[0].quantidade,lista1.alertas.length);
    assert.equal(consultas[0].pacienteId,null);
    const clinico=await get(profB,api+'/pacientes/'+c.id+'/prontuario');
    const fatos=clinico.atendimentos;
    assert.equal(fatos.length,3);
    const ultimo=[...fatos].sort((x,y)=>x.dataAgendamento.localeCompare(y.dataAgendamento)).at(-1);
    const reserva=await get(profB,agendaPath+'/'+ultimo.id);
    const correcao=await profB.page.request.patch(base+agendaPath+'/'+reserva.id+'/frequencia/correcao',{
      headers:{Authorization:'Bearer '+profB.token},data:{novaFrequencia:'PRESENTE',version:reserva.version,justificativa:'Correção sintética após conferência da frequência mais recente.'}
    });
    assert.equal(correcao.status(),200);
    const apos=await detail(profB,c.id);
    assert.equal(apos.paciente.indicadores.countFaltas,0);
    assert.notEqual(apos.paciente.indicadores.classificacaoRisco,'VERMELHO');
    assert(!(await buscarAlertas(profB)).alertas.some(x=>x.idPublico===c.id));
    const outro=casosBusca[1];
    assert((await buscarAlertas(profB)).alertas.some(x=>x.idPublico===outro.id));
    const semAlerta=await postEnc(profB,{...payload,version:apos.paciente.versao,requisicao:crypto.randomUUID()});
    assert.equal(semAlerta.status(),409,'Não registrar novo encaminhamento quando alerta não existe');
    const depois=await auditoriaBusca(adminB);
    const autor=await get(profB,'/api/usuarios/me');
    for(const {c,e} of encaminhamentos){
      const esperado={...e,nomeAutor:autor.nome,nomePaciente:c.nome,nomeUnidade:'USF sintética B'};
      assert.deepEqual(depois.content.filter(x=>x.tipoEvento==='ENCAMINHAMENTO_ALERTA'&&x.pacienteId===e.pacienteId),[esperado]);
    }
    assert.deepEqual(await get(profB,api+'/pacientes/'+outro.id+'/prontuario'),estadoCasosAntes[1]);
    assert.deepEqual(await estadoClinico(),estadoAantes);
    const p=profB.page;await p.goto(base+'/painel');
    await itemBusca(p,outro.nome).getByText(outro.texto,{exact:true}).waitFor();
    assert.equal(await itemBusca(p,c.nome).count(),0);
    await shot(p,'busca-ativa-apos-recalculo');
  });
  let capsProf,capsAdmin,capsRecep,localCaps,profCapsId,reservaCaps,grupoCaps,sessaoCaps,estadoUsfs;
  const temaCaps='Grupo sintético CAPS AD',horaCaps='10:30',horaGrupoCaps='20:30';
  const motivoCaps='Correção sintética do atendimento realizado no CAPS AD.';
  const motivoGrupoCaps='Correção sintética da frequência do grupo no CAPS AD.';
  async function prontuarioCaps(actor=capsProf){return get(actor,api+'/pacientes/'+pessoa+'/prontuario');}
  async function escreverCaps(actor,metodo,rota,dados){
    return actor.page.request[metodo](base+rota,{headers:{Authorization:'Bearer '+actor.token},data:dados});
  }
  await step('CAPS não recebe vínculo automático e confirma identidade sem duplicar cadastro',async()=>{
    capsProf=await login('PROFISSIONAL','caps');capsAdmin=await login('ADMINISTRADOR','caps');capsRecep=await login('RECEPCAO','caps');
    for(const [actor,perfil] of [[capsProf,'PROFISSIONAL'],[capsAdmin,'ADMINISTRADOR'],[capsRecep,'RECEPCAO']]){
      await actor.page.clock.setSystemTime(new Date('2026-11-26T00:30:00Z'));
      const me=await get(actor,'/api/usuarios/me');
      assert.equal(me.tipoUsuario,perfil);assert.equal(me.unidadeAtuacao,'CAPS_AD');
      const busca=await get(actor,api+'/pacientes/pesquisa?q='+cpf);
      assert.equal(busca.pacientes.length,0,'CAPS de referência não implica vínculo assistencial');
      await get(actor,api+'/pacientes/'+pessoa+'/detalhe',404);
      await get(actor,api+'/pacientes/'+pessoa+'/prontuario',404);
    }
    profCapsId=(await get(capsProf,'/api/usuarios/me')).idPublico;
    const antesA=await detail(a,pessoa),antesB=await detail(b,pessoa);
    assert.equal(antesA.cadastro.capsReferencia,'CAPS_AD');
    const p=capsRecep.page;await openForm(p);
    await p.locator('#cpf-existente').fill(cpf);
    const consulta=expectResponse(p,'POST',api+'/pacientes/cadastro-unico/conferencia',200);
    await p.getByRole('button',{name:'Conferir cadastro existente'}).click();
    const identidade=await (await consulta).json();
    assert.equal(identidade.nome,nome);assert.equal(identidade.idPublico,undefined);
    await p.getByRole('heading',{name:'Confira com o usuário antes de continuar'}).waitFor();
    const confirmar=p.getByRole('button',{name:'Confirmar e vincular à minha unidade'});
    assert(await confirmar.isDisabled());
    await p.locator('app-cadastro-existente input[type=checkbox]').check();
    await p.locator('#modalidade-vinculo').selectOption('AMBOS');
    const vincular=expectResponse(p,'POST',api+'/pacientes/cadastro-unico/confirmar-vinculo',204);
    await confirmar.click();await vincular;
    await p.getByText('Vínculo com a sua unidade confirmado. Não foi criado outro cadastro.',{exact:true}).waitFor();
    const dc=await detail(capsProf,pessoa);
    localCaps=dc.paciente.vinculo;
    assert(localCaps&&localCaps!==localA&&localCaps!==localB);
    assert.equal(dc.paciente.idPublico,pessoa);assert.equal(dc.paciente.indicadores.tipoAcompanhamento,'AMBOS');
    assert.equal(dc.paciente.indicadores.countFaltas,0);
    const pr=await prontuarioCaps();
    assert.equal(pr.atendimentos.length,0);assert.equal(pr.sessoes.length,0);
    assert.equal(pr.presencasComprovadas,0);assert.equal(pr.faltasComprovadas,0);
    assert.deepEqual((await detail(a,pessoa)).paciente.indicadores,antesA.paciente.indicadores);
    assert.deepEqual((await detail(b,pessoa)).paciente.indicadores,antesB.paciente.indicadores);
    await shot(p,'caps-vinculo-confirmado');
    await p.goto(base+'/pacientes/detalhes/'+pessoa+'?vinculo='+localCaps);
    await p.getByRole('link',{name:'Editar Cadastro'}).click();
    await p.waitForURL('**/pacientes/editar/'+pessoa);
    await p.waitForFunction(n=>document.querySelector('#nome')?.value===n,nome);
    assert.equal(await p.locator('#tipoAcompanhamento').count(),0);
    await p.locator('#telefone').fill('81999990009');
    const salvar=expectResponse(p,'PUT',api+'/pacientes/'+pessoa+'/vinculos/'+localCaps+'/cadastro',200);
    await p.locator('form').filter({has:p.locator('#nome')}).locator('button[type=submit]').click();await salvar;
    await p.waitForURL('**/pacientes/detalhes/'+pessoa+'?*');
    const detalhes=await Promise.all([a,b,capsProf].map(actor=>detail(actor,pessoa)));
    for(const d of detalhes){
      assert.equal(d.paciente.idPublico,pessoa);assert.equal(d.cadastro.telefone,'81999990009');
      assert.equal(d.paciente.versaoCadastro,detalhes[0].paciente.versaoCadastro);
    }
    assert.deepEqual(detalhes.map(x=>x.paciente.vinculo),[localA,localB,localCaps]);
    assert.deepEqual(detalhes.map(x=>x.paciente.indicadores.tipoAcompanhamento),['AMBOS','GRUPO_TERAPEUTICO','AMBOS']);
    assert.deepEqual(detalhes[0].paciente.indicadores,antesA.paciente.indicadores);
    assert.deepEqual(detalhes[1].paciente.indicadores,antesB.paciente.indicadores);
    estadoUsfs=await estadoClinico();
    await shot(p,'caps-cadastro-compartilhado');
  });
  await step('CAPS registra e corrige atendimento local sem modificar falta da USF',async()=>{
    await ajustarRelogio('2026-11-25T11:00:00Z');
    const p=capsRecep.page;
    await p.goto(base+'/agenda/novo');
    await p.getByRole('heading',{name:'Novo Agendamento',exact:true}).waitFor();
    const pesquisa=expectResponse(p,'GET',api+'/pacientes/pesquisa',200,u=>u.searchParams.get('q')===cpf);
    await p.locator('#busca').fill(cpf);
    assert((await (await pesquisa).json()).pacientes.some(x=>x.idPublico===pessoa&&x.vinculo===localCaps));
    await p.getByRole('option').filter({hasText:nome}).click();
    await p.locator('#prof').selectOption(profCapsId);
    const opcoes=await p.locator('#prof option').evaluateAll(els=>els.map(x=>x.value));
    assert(!opcoes.includes(coordenador),'Profissional USF não deve ser selecionável no CAPS');
    await escolherHorario(p,amanha,horaCaps);
    const criar=expectResponse(p,'POST',agendaPath,201);
    await p.getByRole('button',{name:'Confirmar agendamento',exact:true}).click();
    const ag=await (await criar).json();
    assert.equal(ag.frequenciaAssistencial,'NAO_REGISTRADA');
    assert.equal(ag.usuarioId,profCapsId);
    await p.waitForURL('**/agenda?*');
    await abrirAgenda(capsRecep,amanha);
    const card=cartao(p,horaCaps);
    await card.getByText('Frequência: Não registrada',{exact:true}).waitFor();
    await ajustarRelogio('2026-11-26T00:30:00Z');
    const faltaC=expectResponse(p,'PATCH',agendaPath+'/'+ag.id+'/status',200,u=>u.searchParams.get('novoStatus')==='FALTOU');
    await card.getByRole('button',{name:'Registrar falta de '+nome,exact:true}).click();
    const faltou=await (await faltaC).json();
    assert.equal(faltou.frequenciaAssistencial,'FALTOU');
    assert.equal((await detail(capsProf,pessoa)).paciente.indicadores.countFaltas,1);
    assert.deepEqual(await estadoClinico(),estadoUsfs);
    const rota=agendaPath+'/'+ag.id+'/frequencia/correcao';
    const dados={novaFrequencia:'PRESENTE',version:faltou.version,justificativa:motivoCaps};
    assert.equal((await escreverCaps(capsRecep,'patch',rota,dados)).status(),403);
    for(const actor of [a,admin,adminB])assert.equal((await escreverCaps(actor,'patch',rota,dados)).status(),404);
    const q=await abrirAgenda(capsProf,amanha);
    await cartao(q,horaCaps).getByRole('button',{name:'Corrigir para Presente'}).click();
    const confirmar=q.getByRole('button',{name:'Confirmar correção'});
    assert(await confirmar.isDisabled());await q.getByLabel('Justificativa').fill(motivoCaps);
    const corr=expectResponse(q,'PATCH',rota,200);
    await confirmar.click();reservaCaps=await (await corr).json();
    assert.equal(reservaCaps.frequenciaAssistencial,'PRESENTE');
    await cartao(q,horaCaps).getByText('Frequência: Presente',{exact:true}).waitFor();
    const pc=await prontuarioCaps();
    assert.equal(pc.atendimentos.length,1);assert.equal(pc.atendimentos[0].id,reservaCaps.id);
    assert.equal(pc.presencasComprovadas,1);assert.equal(pc.faltasComprovadas,0);
    assert.equal((await detail(capsProf,pessoa)).paciente.indicadores.countFaltas,0);
    const usf=await get(a,agendaPath+'/'+sucessor.id);
    assert.equal(usf.frequenciaAssistencial,'FALTOU','Presença CAPS e falta USF podem coexistir');
    assert.deepEqual(await estadoClinico(),estadoUsfs);
    const audit=await get(capsAdmin,agendaPath+'/'+reservaCaps.id+'/auditoria-correcoes');
    assert(audit.content.some(x=>x.justificativa===motivoCaps&&x.frequenciaNova==='PRESENTE'));
    for(const actor of [a,admin,adminB]){
      await get(actor,agendaPath+'/'+reservaCaps.id,404);
      await get(actor,agendaPath+'/'+reservaCaps.id+'/auditoria-correcoes',404);
    }
    for(const actor of [capsProf,capsAdmin]){
      await get(actor,agendaPath+'/'+sucessor.id,404);
      await get(actor,agendaPath+'/'+primeiro.id+'/auditoria-correcoes',404);
    }
    await shot(q,'caps-correcao-individual');
  });
  await step('CAPS mantém grupo, auditoria, prontuário e painel separados das USFs',async()=>{
    await ajustarRelogio('2026-11-25T22:00:00Z');
    const p=capsRecep.page;await p.goto(base+'/grupos-terapeuticos/novo');
    await p.getByRole('heading',{name:'Agendar grupo terapêutico',exact:true}).waitFor();
    await p.locator('#tema').fill(temaCaps);await p.locator('#data').fill(amanha);
    await p.locator('#horario').fill(horaGrupoCaps);await p.locator('#recorrencia').selectOption('UNICA');
    const busca=expectResponse(p,'GET',api+'/pacientes/pesquisa',200,u=>u.searchParams.get('q')===cpf);
    await p.locator('#paciente').fill(cpf);
    assert((await (await busca).json()).pacientes.some(x=>x.idPublico===pessoa&&x.vinculo===localCaps));
    await p.locator('ul.results button').filter({hasText:nome}).click();
    await p.getByRole('button',{name:'Adicionar usuário',exact:true}).click();
    await p.locator('ul.selected').getByText(nome,{exact:true}).waitFor();
    await p.locator('#coordenador').selectOption(profCapsId);
    await p.locator('form.ng-valid').waitFor();
    const resp=expectResponse(p,'POST',gruposPath,200);
    await p.getByRole('button',{name:'Agendar grupo',exact:true}).click();
    const criado=await (await resp).json();grupoCaps=criado.grupo;assert.equal(criado.sessoes.length,1);sessaoCaps=criado.sessoes[0];
    await p.waitForURL('**/grupos-terapeuticos?*');
    await ajustarRelogio('2026-11-26T00:30:00Z');
    const q=capsProf.page;await q.goto(base+'/grupos-terapeuticos?data='+amanha);
    await q.getByRole('row').filter({hasText:temaCaps}).getByRole('button',{name:/^(Gerenciar|Ver detalhes)$/}).click();
    await q.waitForURL(u=>u.pathname==='/grupos-terapeuticos/detalhes/'+grupoCaps+'/sessao/'+sessaoCaps);
    await q.getByRole('tab',{name:'Ocorrência da sessão',exact:true}).click();
    const row=q.locator('section.occurrence .person').filter({hasText:nome});
    await row.getByRole('button',{name:'Faltou',exact:true}).click();
    const rota=gruposPath+'/sessoes/'+sessaoCaps;
    const realizar=expectResponse(q,'POST',rota+'/confirmacao-ocorrencia',200);
    await q.getByRole('button',{name:'Confirmar realização',exact:true}).click();
    const realizada=await (await realizar).json();
    assert.equal(realizada.status,'REALIZADA');assert.equal(participante(realizada).statusPresenca,'FALTOU');
    await row.getByText('Confirmada: Faltou',{exact:true}).waitFor();
    assert.equal((await detail(capsProf,pessoa)).paciente.indicadores.countFaltas,1);
    assert.deepEqual(await estadoClinico(),estadoUsfs);
    const dados={version:realizada.version,frequencias:[{pacienteId:pessoa,statusPresenca:'PRESENTE'}],justificativa:motivoGrupoCaps};
    assert.equal((await escreverCaps(capsRecep,'patch',rota+'/frequencias',dados)).status(),403);
    for(const actor of [admin,adminB])assert.equal((await escreverCaps(actor,'patch',rota+'/frequencias',dados)).status(),404);
    await q.getByRole('button',{name:'Corrigir frequência',exact:true}).click();
    await row.getByRole('button',{name:'Presente',exact:true}).click();
    await q.getByRole('button',{name:'Revisar correções'}).click();
    const dialog=q.getByRole('dialog',{name:'Confirmar correção de frequência?'});
    const confirmar=dialog.getByRole('button',{name:'Confirmar correção',exact:true});
    assert(await confirmar.isDisabled());await dialog.getByLabel('Justificativa').fill(motivoGrupoCaps);
    const corr=expectResponse(q,'PATCH',rota+'/frequencias',200);
    await confirmar.click();const corrigida=await (await corr).json();
    assert.equal(participante(corrigida).statusPresenca,'PRESENTE');
    assert.equal(corrigida.responsavelAtendimentoId,profCapsId);
    await row.getByText('Confirmada: Presente',{exact:true}).waitFor();
    const pr=await prontuarioCaps();
    assert.equal(pr.atendimentos.length,1);assert.equal(pr.sessoes.length,1);
    assert.equal(pr.presencasComprovadas,2);assert.equal(pr.faltasComprovadas,0);
    assert.equal((await detail(capsProf,pessoa)).paciente.indicadores.countFaltas,0);
    assert.deepEqual(await estadoClinico(),estadoUsfs);
    const audit=await get(capsAdmin,rota+'/auditoria-correcoes');
    assert(audit.content.some(x=>x.justificativa===motivoGrupoCaps&&x.frequenciaNova==='PRESENTE'));
    for(const actor of [a,admin,adminB]){
      await get(actor,gruposPath+'/'+grupoCaps,404);
      await get(actor,rota+'/auditoria-correcoes',404);
    }
    for(const actor of [capsProf,capsAdmin]){
      await get(actor,gruposPath+'/'+grupoId,404);
      await get(actor,gruposPath+'/sessoes/'+sessaoId+'/auditoria-correcoes',404);
    }
    const sessA=await sessaoAtual(a);
    const externa=await escreverCaps(capsAdmin,'patch',gruposPath+'/sessoes/'+sessaoId+'/frequencias',
      {version:sessA.version,frequencias:[{pacienteId:pessoa,statusPresenca:'FALTOU'}],justificativa:motivoGrupoCaps});
    assert.equal(externa.status(),404);
    const painelC=await get(capsAdmin,api+'/painel/resumo');
    assert.equal(painelC.totalPacientesAtivos,1);
    assert.equal(painelC.atividade.reservasIndividuaisComprovadas,1);
    assert.equal(painelC.atividade.sessoesDistintasComprovadas,1);
    assert.equal(painelC.atividade.presencasComprovadas,2);assert.equal(painelC.atividade.faltasComprovadas,0);
    assert.equal((await buscarAlertas(capsProf)).alertas.length,0);
    const pendenciasCaps=await get(capsAdmin,fila);
    assert.equal(pendenciasCaps.total,0,'Não importar pendências de USFs');
    await get(capsRecep,rota+'/auditoria-correcoes',403);
    await get(capsAdmin,revOrigem+'/'+ticketOrigem+'/origem/auditoria',404);
    await get(capsAdmin,rotaDup,404);
    const auditC=await get(capsAdmin,trilhaBusca+'?tamanho=100');
    assert(!auditC.content.some(x=>x.tipoEvento==='ENCAMINHAMENTO_ALERTA'||x.tipoEvento==='VISUALIZACAO_ALERTA'),'Não importar eventos RNF17 das USFs');
    assert.deepEqual(await estadoClinico(),estadoUsfs);
    await shot(q,'caps-grupo-corrigido');
    await q.goto(base+'/painel');
    await secBusca(q).getByText('Nenhum alerta confirmado.',{exact:true}).waitFor();
    await shot(q,'caps-painel-local');
  });
  assert.deepEqual(pageErrors,[],'Erros JavaScript não tratados');
  assert(!http.some(r=>r.status>=500),'Não deve haver erro técnico nas chamadas da interface');
} catch(e){
  results.push({name:phase,status:'FAIL',message:String(e),stack:e instanceof Error?e.stack:undefined,cause:e?.cause?.stack});
  for(const [i,c] of contexts.entries())for(const p of c.pages()){
    if(new URL(p.url()).pathname==='/grupos-terapeuticos/novo'){
      const estado=await p.evaluate(()=>({
        form:document.querySelector('form')?.className,
        campos:['tema','coordenador','data','horario','recorrencia','dataFimRecorrencia'].map(id=>{
          const el=document.getElementById(id);
          return {id,value:el?.value,classes:el?.className,min:el?.getAttribute('min'),validation:el?.validationMessage};
        }),
        erros:[...document.querySelectorAll('form small, .submit-error')].map(el=>el.textContent.trim()),
        dataNavegador:new Date().toISOString()
      })).catch(()=>null);
      groupForms.push({...estado,submit:await p.locator('form button[type="submit"]').ariaSnapshot({timeout:2000}).catch(e=>String(e))});
    }
    if(/\/revisoes\/[^/]+\/resolucoes(?:\/|$)/.test(new URL(p.url()).pathname)){
      const arvore=await p.locator('app-reconciliacao-paciente').ariaSnapshot({timeout:2000}).catch(e=>String(e));
      await writeFile(resolve(output,'reconciliacao-acessibilidade-'+i+'.txt'),arvore,'utf8').catch(()=>{});
    }
    await shot(p,'falha-'+i).catch(()=>{});
  }
  process.exitCode=1;
} finally {
  await browser?.close();server.close();
  await writeFile(resolve(output,'resultados.json'),JSON.stringify({mode:'Spring Boot real, H2 em memória, sem mocks HTTP',results,http,pageErrors,groupRequests,groupForms},null,2));
}
console.log(JSON.stringify({results,http,pageErrors,groupRequests,groupForms},null,2));
if(!process.exitCode) assert.equal(results.filter(r=>r.status==='PASS').length,32,'Todas as trinta e duas fases devem passar');
