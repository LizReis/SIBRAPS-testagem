import { contratoExperimental } from './services/configuracao-contrato';
import { Routes } from '@angular/router';
import { Login } from './pages/login/login';
import { AuthLayout } from './layouts/auth-layout/auth-layout';
import { MainLayout } from './layouts/main-layout/main-layout';
import { Inicio } from './pages/inicio/inicio';
import { Painel } from './pages/painel/painel';
import { Agenda } from './pages/agenda/agenda';
import { Pacientes } from './pages/pacientes/pacientes';
import { CadastroPaciente } from './pages/cadastro-paciente/cadastro-paciente';
import { loginGuard } from './auth/login-guard';
import { authGuard } from './auth/auth-guard';
import { Profissionais } from './pages/profissionais/profissionais';
import { CadastroProfissional } from './pages/cadastro-profissional/cadastro-profissional';
import { DetalheProfissional } from './pages/detalhe-profissional/detalhe-profissional';
import { ConfiguracaoAgenda } from './pages/configuracao-agenda/configuracao-agenda';
import { HistoricoPaciente } from './pages/historico-paciente/historico-paciente';
import { AgendamentosPaciente } from './pages/agendamentos-paciente/agendamentos-paciente';
import { RevisoesPaciente } from './pages/revisoes-paciente/revisoes-paciente';
import { ReconciliacaoPaciente } from './pages/reconciliacao-paciente/reconciliacao-paciente';
import { AuditoriaCorrecoes } from './pages/auditoria-correcoes/auditoria-correcoes';
import { roleGuard } from './auth/role-guard';
import { GruposTerapeuticos } from './pages/grupos-terapeuticos/grupos-terapeuticos';
import { AgendarGrupoTerapeutico } from './pages/agendar-grupo-terapeutico/agendar-grupo-terapeutico';
import { DetalheGrupoTerapeutico } from './pages/detalhe-grupo-terapeutico/detalhe-grupo-terapeutico';

const TODOS = ['ADMINISTRADOR', 'RECEPCAO', 'PROFISSIONAL'];
const ADMIN_RECEPCAO = ['ADMINISTRADOR', 'RECEPCAO'];
const CADASTRO_PACIENTE = ['ADMINISTRADOR', 'RECEPCAO', 'PROFISSIONAL'];
const ADMIN = ['ADMINISTRADOR'];

export const routes: Routes = [
  { path: '', redirectTo: 'login', pathMatch: 'full' },

  {
    path: '',
    component: AuthLayout,
    children: [{ path: 'login', component: Login, canActivate: [loginGuard] }],
  },

  {
    path: '',
    component: MainLayout,
    canActivate: [authGuard],
    children: [
      { path: 'inicio', component: Inicio },
      { path: 'painel', component: Painel },
      { path: 'agenda', component: Agenda },
      { path: 'agenda/configuracoes', component: ConfiguracaoAgenda, canActivate: [roleGuard], data: { roles: TODOS } },
      { path: 'agenda/novo', loadComponent: () => import('./pages/novo-agendamento/novo-agendamento').then(m => m.NovoAgendamento), canActivate: [roleGuard], data: { roles: contratoExperimental ? TODOS : ADMIN_RECEPCAO } },
      { path: 'pacientes', component: Pacientes, canActivate: [roleGuard], data: { roles: TODOS } },
      { path: 'pacientes/detalhes/:id', loadComponent: () => import('./pages/detalhe-paciente/detalhe-paciente').then(m => m.DetalhePaciente), canActivate: [roleGuard], data: { roles: TODOS } },
      { path: 'pacientes/detalhes/:id/revisoes/:vinculo/origem/:ticket', component: ReconciliacaoPaciente, canActivate: [roleGuard], data: { roles: ADMIN, origem: true } },
      { path: 'pacientes/detalhes/:id/revisoes/:vinculo/resolucoes/:ticket', component: ReconciliacaoPaciente, canActivate: [roleGuard], data: { roles: ADMIN } },
      { path: 'pacientes/detalhes/:id/revisoes/:vinculo/resolucoes', component: ReconciliacaoPaciente, canActivate: [roleGuard], data: { roles: ['ADMINISTRADOR', 'PROFISSIONAL'] } },
      { path: 'pacientes/detalhes/:id/revisoes/:vinculo', component: RevisoesPaciente, canActivate: [roleGuard], data: { roles: ['ADMINISTRADOR', 'PROFISSIONAL'] } },
      { path: 'pacientes/detalhes/:id/historico', component: HistoricoPaciente, canActivate: [roleGuard], data: { roles: TODOS } },
      { path: 'pacientes/detalhes/:id/agendamentos', component: AgendamentosPaciente, canActivate: [roleGuard], data: { roles: TODOS } },
      { path: 'pacientes/novo', component: CadastroPaciente, canActivate: [roleGuard], data: { roles: CADASTRO_PACIENTE } },
      { path: 'pacientes/editar/:id', component: CadastroPaciente, canActivate: [roleGuard], data: { roles: contratoExperimental ? TODOS : ADMIN_RECEPCAO } },
      { path: 'profissionais', component: Profissionais, canActivate: [roleGuard], data: { roles: ADMIN_RECEPCAO } },
      { path: 'profissionais/novo', component: CadastroProfissional, canActivate: [roleGuard], data: { roles: ADMIN } },
      { path: 'profissionais/detalhes/:id', component: DetalheProfissional, canActivate: [roleGuard], data: { roles: ADMIN_RECEPCAO } },
      { path: 'profissionais/editar/:id', component: CadastroProfissional, canActivate: [roleGuard], data: { roles: ADMIN } },
      { path: 'grupos-terapeuticos', component: GruposTerapeuticos, canActivate: [roleGuard], data: { roles: TODOS } },
      { path: 'grupos-terapeuticos/detalhes/:grupoId/sessao/:sessaoId', component: DetalheGrupoTerapeutico, canActivate: [roleGuard], data: { roles: TODOS } },
      { path: 'grupos-terapeuticos/novo', component: AgendarGrupoTerapeutico, canActivate: [roleGuard], data: { roles: TODOS } },
      { path: 'grupos-terapeuticos/editar/:grupoId', component: AgendarGrupoTerapeutico, canActivate: [roleGuard], data: { roles: TODOS } },
      { path: 'auditoria-correcoes/individual/:registro', component: AuditoriaCorrecoes, canActivate: [roleGuard], data: { roles: ['ADMINISTRADOR', 'PROFISSIONAL'], tipo: 'individual' } },
      { path: 'auditoria-correcoes/coletiva/:registro', component: AuditoriaCorrecoes, canActivate: [roleGuard], data: { roles: ['ADMINISTRADOR', 'PROFISSIONAL'], tipo: 'coletiva' } },
      { path: 'relatorios', loadComponent: () => import('./pages/relatorios/relatorios').then(m => m.Relatorios) },
      { path: 'pendencias-clinicas', loadComponent: () => import('./pages/pendencias-clinicas/pendencias-clinicas').then(m => m.PendenciasClinicas), canActivate: [roleGuard], data: { roles: ADMIN } },
      { path: 'auditoria', loadComponent: () => import('./pages/auditoria/auditoria').then(m => m.Auditoria), canActivate: [roleGuard], data: { roles: ADMIN } },
    ],
  },
];
