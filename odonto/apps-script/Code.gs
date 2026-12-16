/**
 * LEGAL SANITY BRASIL — DIAGNÓSTICO RDC 1.002/2025 (ODONTOLOGIA)
 * ---------------------------------------------------------------
 * Backend em Google Apps Script para o formulário
 * odonto/diagnostico-odonto.html
 *
 * O que este script faz:
 *  1. Recebe as respostas do formulário (POST).
 *  2. Calcula o score de conformidade e o nível de risco.
 *  3. Gera um relatório em Google Docs e exporta em PDF.
 *  4. Salva o lead em uma planilha do Google Sheets.
 *  5. Notifica a equipe por e-mail e, se o lead informar e-mail,
 *     envia uma cópia do relatório para ele.
 *  6. Devolve uma página de resultado com o PDF e o WhatsApp.
 *
 * INSTALAÇÃO RÁPIDA
 *  1. script.google.com → Novo projeto.
 *  2. Cole este arquivo em Code.gs.
 *  3. Execute a função setup() uma vez e autorize.
 *  4. Implantar → Nova implantação → App da Web:
 *       Executar como: Eu
 *       Quem tem acesso: Qualquer pessoa
 *  5. Copie a URL /exec e cole no atributo action do formulário,
 *     no lugar de SEU_DEPLOY_ID.
 *
 * Dúvidas de implantação: odonto/apps-script/README.md
 */

// ============================================================
// CONFIGURAÇÃO
// ============================================================

var CONFIG = {
  NOME_EMPRESA: 'Legal Sanity Brasil',
  WHATSAPP: '5512991632742',                    // somente dígitos, com 55
  EMAIL_NOTIFICACAO: 'legalsanitybrasil@gmail.com',
  PRAZO_ENVIO: 'até 2 dias úteis',
  SITE_URL: 'https://legalsanitybrasil.com.br',
  PRAZO_RDC: '2026-12-11T23:59:59-03:00',       // fim dos 360 dias (art. 182)
  PREFIXO_PROTOCOLO: 'LSB-ODO',
  MAX_TENTATIVAS_PDF: 3
};

var HEADERS = [
  'data_hora',
  'protocolo',
  'nome_servico',
  'cidade',
  'tipo_servico',
  'num_consultorios',
  'sedacao',
  'licenciado_antes',
  'visita_visa',
  'autoavaliacao',
  'whatsapp',
  'email',
  'score',
  'nivel',
  'criticas',
  'respostas_json',
  'ref',
  'pdf_url',
  'doc_url',
  'docx_url',
  'origem',
  'pagina',
  'nome_responsavel',
  'cargo'
];

var SECOES = [
  '1. Marco regulatório e prazo',
  '2. Estrutura física',
  '3. Processamento de instrumentais',
  '4. Documentação — SDBPF',
  '5. Equipe, EPI e emergência',
  '6. Radiologia odontológica',
  '7. Gestão de tecnologias'
];

function O(label, score) {
  return { label: label, score: score };
}

// ============================================================
// BASE DE PERGUNTAS
// ============================================================

var QUESTIONS = [
  {
    id: 'q1',
    secao: '1. Marco regulatório e prazo',
    titulo: 'Licença sanitária vigente',
    pergunta: 'A licença sanitária do serviço está vigente?',
    peso: 3,
    critica: true,
    artigo: 'RDC 1.002/2025, art. 8º',
    porque: 'A licença sanitária é a base do funcionamento regular. Sem ela, o serviço é tratado como estabelecimento novo e não tem o prazo de 360 dias.',
    recomendacao: 'Protocole a regularização ou a renovação na VISA municipal e mantenha o protocolo disponível na recepção. Se a licença está vencida, não espere a fiscalização.',
    opcoes: {
      sim: O('Sim, vigente', 1),
      renovacao: O('Em renovação ou vencida com pedido protocolado', 0.5),
      nao: O('Não possui', 0),
      nao_sei: O('Não sei', 0)
    }
  },
  {
    id: 'q2',
    secao: '1. Marco regulatório e prazo',
    titulo: 'Responsável Técnico e substituto',
    pergunta: 'Há cirurgião-dentista designado como RT e um RT substituto?',
    peso: 3,
    critica: true,
    artigo: 'RDC 1.002/2025, art. 5º, §§ 1º e 2º',
    porque: 'A RDC exige RT e RT substituto formalmente designados. A ausência de substituto deixa o serviço sem responsável em férias, afastamentos ou troca de plantão.',
    recomendacao: 'Formalize a designação por escrito, com aceite dos profissionais, e mantenha a documentação na SDBPF. Atualize a VISA quando houver troca.',
    opcoes: {
      sim_ambos: O('Sim, RT e substituto designados', 1),
      so_rt: O('Só o RT, sem substituto', 0.5),
      nao: O('Não há designação formal', 0),
      nao_sei: O('Não sei', 0)
    }
  },
  {
    id: 'q3',
    secao: '1. Marco regulatório e prazo',
    titulo: 'Projeto Básico de Arquitetura (PBA)',
    pergunta: 'O PBA está aprovado pela Vigilância Sanitária?',
    peso: 3,
    critica: true,
    artigo: 'RDC 1.002/2025, art. 13',
    porque: 'O PBA é obrigatório para abertura, reforma, ampliação e mudança de endereço ou atividade. Quem não era regularizado em 16/12/2025 não tem o prazo de adequação.',
    recomendacao: 'Verifique se o PBA aprovado corresponde à planta atual. Reformas sem projeto aprovado precisam ser regularizadas antes de nova vistoria.',
    opcoes: {
      sim: O('Sim, aprovado', 1),
      em_analise: O('Em análise', 0.5),
      nao: O('Não possui', 0),
      nao_sei: O('Não sei', 0)
    }
  },
  {
    id: 'q4',
    secao: '1. Marco regulatório e prazo',
    titulo: 'Classificação de complexidade e metragem',
    pergunta: 'A classificação está definida e a sala atende à área mínima?',
    peso: 3,
    critica: true,
    artigo: 'RDC 1.002/2025, arts. 11 e 14',
    porque: 'A classificação define metragem, equipamentos de emergência e estrutura de processamento permitida. Sala fora da metragem é uma das não conformidades mais objetivas da norma.',
    recomendacao: 'Meça a sala e confira a classe no PBA. Se a metragem não fecha, avalie reorganização de layout ou mudança de classe com apoio técnico.',
    opcoes: {
      sim: O('Sim, classificada e dentro da metragem', 1),
      parcial: O('Classificação definida, mas metragem ou layout irregular', 0.5),
      nao: O('Não há classificação ou a sala está fora da metragem', 0),
      nao_sei: O('Não sei', 0)
    }
  },
  {
    id: 'q5',
    secao: '2. Estrutura física',
    titulo: 'Lavatório exclusivo para as mãos',
    pergunta: 'Há lavatório exclusivo para higiene das mãos, com torneira sem contato manual, papel toalha em suporte fechado, sabão líquido e lixeira com pedal?',
    peso: 2,
    critica: false,
    artigo: 'RDC 1.002/2025, art. 14',
    porque: 'O lavatório exclusivo para mãos é exigência de todos os consultórios e não pode ser compartilhado com o processamento de instrumentais.',
    recomendacao: 'Instale torneira sem contato manual, sabão líquido, papel toalha em suporte fechado e lixeira com pedal. Sinalize o uso exclusivo para higiene das mãos.',
    opcoes: {
      sim: O('Sim, completo', 1),
      parcial: O('Parcialmente (falta um item)', 0.5),
      nao: O('Não atende', 0),
      nao_sei: O('Não sei', 0)
    }
  },
  {
    id: 'q6',
    secao: '2. Estrutura física',
    titulo: 'Recepção, sanitários, DML e acessibilidade',
    pergunta: 'Recepção/espera, sanitário e DML estão separados, com sanitário acessível conforme o número de consultórios?',
    peso: 2,
    critica: false,
    artigo: 'RDC 1.002/2025, arts. 17 a 21',
    porque: 'A separação de fluxos e a acessibilidade são verificadas na visita. O número de consultórios muda a exigência de sanitários.',
    recomendacao: 'Revise o layout com a RDC 1.002 e a NBR 9050. Se a clínica tem 3 ou mais consultórios, separe sanitários de pacientes e funcionários.',
    opcoes: {
      sim: O('Sim, atende', 1),
      parcial: O('Parcialmente', 0.5),
      nao: O('Não atende', 0),
      nao_sei: O('Não sei', 0)
    }
  },
  {
    id: 'q7',
    secao: '2. Estrutura física',
    titulo: 'Acabamentos e instalações',
    pergunta: 'Pisos, paredes, teto e bancadas são lisos, impermeáveis e laváveis, com instalações embutidas ou em canaletas?',
    peso: 1,
    critica: false,
    artigo: 'RDC 1.002/2025, art. 22',
    porque: 'Superfícies porosas e instalações aparentes dificultam a limpeza e são achados frequentes de inspeção.',
    recomendacao: 'Programe a correção de revestimentos, forros e fiação. Priorize áreas de atendimento, processamento e expurgo.',
    opcoes: {
      sim: O('Sim, em todas as áreas', 1),
      parcial: O('Parcialmente', 0.5),
      nao: O('Não atende', 0),
      nao_sei: O('Não sei', 0)
    }
  },
  {
    id: 'q8',
    secao: '2. Estrutura física',
    titulo: 'Compressor e climatização',
    pergunta: 'O compressor é próprio para serviço de saúde, tem filtro regulador e proteção acústica; a ventilação/climatização segue a NBR 7256?',
    peso: 2,
    critica: false,
    artigo: 'RDC 1.002/2025, art. 14',
    porque: 'Compressor inadequado e climatização sem respaldo técnico comprometem a qualidade do ar e a segurança do atendimento.',
    recomendacao: 'Confira o filtro regulador, a proteção acústica e o laudo de climatização conforme a NBR 7256. Guarde o manual e a manutenção.',
    opcoes: {
      sim: O('Sim, atende', 1),
      parcial: O('Parcialmente', 0.5),
      nao: O('Não atende', 0),
      nao_sei: O('Não sei', 0)
    }
  },
  {
    id: 'q9',
    secao: '3. Processamento de instrumentais',
    titulo: 'Estrutura de processamento permitida',
    pergunta: 'A estrutura de processamento é uma das três permitidas?',
    peso: 3,
    critica: true,
    artigo: 'RDC 1.002/2025, art. 25',
    porque: 'A RDC só permite três estruturas de processamento. Adaptações informais, como uma bancada sem barreira ou uma sala sem metragem, não atendem.',
    recomendacao: 'Escolha uma das três estruturas e ajuste o layout. Consultório coletivo e centro cirúrgico não podem usar bancada setorizada.',
    opcoes: {
      sim: O('Sim, uma das três', 1),
      parcial: O('Parcialmente (estrutura adaptada)', 0.5),
      nao: O('Não, uso outra estrutura', 0),
      nao_sei: O('Não sei', 0)
    }
  },
  {
    id: 'q10',
    secao: '3. Processamento de instrumentais',
    titulo: 'Processamento durante o atendimento',
    pergunta: 'Quando o processamento é feito na bancada do consultório, ele ocorre fora do horário de atendimento?',
    peso: 3,
    critica: true,
    artigo: 'RDC 1.002/2025, art. 44',
    porque: 'Processar instrumentais durante o atendimento contamina o ambiente e viola o fluxo previsto na norma.',
    recomendacao: 'Defina horários de processamento fora do atendimento ou implante sala exclusiva. Registre a rotina no POP.',
    opcoes: {
      sim: O('Sim, fora do atendimento', 1),
      nao: O('Não, processo durante o atendimento', 0),
      na: O('Não se aplica (sala exclusiva)', null),
      nao_sei: O('Não sei', 0)
    }
  },
  {
    id: 'q11',
    secao: '3. Processamento de instrumentais',
    titulo: 'Itens proibidos no processamento',
    pergunta: 'Nenhum item proibido está em uso no processamento?',
    peso: 3,
    critica: true,
    artigo: 'RDC 1.002/2025, arts. 54 a 56, 73, 75 e 84',
    porque: 'Estufa, UV, aldeído e outras práticas antigas estão expressamente proibidas. A fiscalização reconhece esses itens rapidamente.',
    recomendacao: 'Retire os itens proibidos de uso e substitua por autoclave e insumos regularizados. Atualize o POP e treine a equipe.',
    opcoes: {
      nenhum: O('Sim, nenhum item proibido', 1),
      um: O('Uso um item proibido', 0.5),
      dois_ou_mais: O('Uso dois ou mais', 0),
      nao_sei: O('Não sei', 0)
    }
  },
  {
    id: 'q12',
    secao: '3. Processamento de instrumentais',
    titulo: 'POP de processamento',
    pergunta: 'Existe POP de processamento escrito pelo RT, cobrindo pré-limpeza, limpeza, secagem, embalagem, esterilização e armazenamento?',
    peso: 2,
    critica: false,
    artigo: 'RDC 1.002/2025, art. 57',
    porque: 'O POP é o documento que prova que a rotina foi planejada e é seguida. POP genérico não resiste à inspeção.',
    recomendacao: 'Reescreva o POP com o fluxo real do serviço, inclua responsáveis, insumos, tempos e registros. Revise com a equipe.',
    opcoes: {
      sim: O('Sim, escrito e implementado', 1),
      parcial: O('Existe, mas desatualizado ou incompleto', 0.5),
      nao: O('Não existe', 0),
      nao_sei: O('Não sei', 0)
    }
  },
  {
    id: 'q13',
    secao: '3. Processamento de instrumentais',
    titulo: 'Registro de cargas da autoclave',
    pergunta: 'Cada carga tem registro com lote único, equipamento, operador, tempo, temperatura, pressão e resultado dos testes, guardado por 5 anos?',
    peso: 3,
    critica: true,
    artigo: 'RDC 1.002/2025, arts. 91 e 92',
    porque: 'Sem registro de carga não há como provar que o material foi esterilizado corretamente. A guarda é de 5 anos.',
    recomendacao: 'Implante um livro ou planilha de cargas com lote único, parâmetros e operador. Arquive também os testes.',
    opcoes: {
      sim: O('Sim, completo e arquivado', 1),
      parcial: O('Parcialmente', 0.5),
      nao: O('Não há registro', 0),
      nao_sei: O('Não sei', 0)
    }
  },
  {
    id: 'q14',
    secao: '3. Processamento de instrumentais',
    titulo: 'Testes e rastreabilidade',
    pergunta: 'Os testes da autoclave estão em dia (Bowie & Dick diário com vácuo, biológico semanal, integrador 5/6) e o lote é registrado no prontuário?',
    peso: 3,
    critica: true,
    artigo: 'RDC 1.002/2025, arts. 88 a 92',
    porque: 'Os testes são a evidência de que a autoclave está funcionando. A rastreabilidade liga o pacote esterilizado ao paciente atendido.',
    recomendacao: 'Coloque o Bowie & Dick no primeiro ciclo do dia, o biológico semanal e o integrador 5/6. Registre o lote no prontuário.',
    opcoes: {
      sim: O('Sim, tudo em dia', 1),
      parcial: O('Parcialmente', 0.5),
      nao: O('Não realiza ou não registra', 0),
      nao_sei: O('Não sei', 0)
    }
  },
  {
    id: 'q15',
    secao: '3. Processamento de instrumentais',
    titulo: 'Validade e armazenamento do esterilizado',
    pergunta: 'A validade do material esterilizado está definida no POP (com validação ou 6 meses) e o armazenamento é exclusivo, seco e protegido?',
    peso: 2,
    critica: false,
    artigo: 'RDC 1.002/2025, arts. 82 e 102',
    porque: 'Validade sem critério e armazenamento inadequado comprometem a esterilidade do material.',
    recomendacao: 'Defina a validade no POP (com validação ou 6 meses) e mantenha o material em local exclusivo, seco e protegido.',
    opcoes: {
      sim: O('Sim, definida e armazenada corretamente', 1),
      parcial: O('Parcialmente', 0.5),
      nao: O('Não há definição ou armazenamento adequado', 0),
      nao_sei: O('Não sei', 0)
    }
  },
  {
    id: 'q16',
    secao: '4. Documentação — SDBPF',
    titulo: 'SDBPF elaborada e implementada',
    pergunta: 'A SDBPF foi elaborada e implementada pelo RT, com termo de ciência assinado por todos os profissionais?',
    peso: 3,
    critica: true,
    artigo: 'RDC 1.002/2025, arts. 6º e 110',
    porque: 'A SDBPF é a espinha dorsal da documentação. Sem ela, os demais documentos ficam soltos e sem governança.',
    recomendacao: 'Monte a SDBPF com o RT, colete a assinatura de ciência de todos e mantenha uma via acessível à equipe e à vigilância.',
    opcoes: {
      sim: O('Sim, completa e assinada', 1),
      parcial: O('Parcialmente', 0.5),
      nao: O('Não existe', 0),
      nao_sei: O('Não sei', 0)
    }
  },
  {
    id: 'q17',
    secao: '4. Documentação — SDBPF',
    titulo: 'Aprovação e revisão da SDBPF',
    pergunta: 'A SDBPF está aprovada e assinada pelo responsável legal e é revisada pelo menos a cada 2 anos?',
    peso: 2,
    critica: false,
    artigo: 'RDC 1.002/2025, art. 111',
    porque: 'Documento sem assinatura do responsável legal ou sem revisão periódica é tratado como não implementado.',
    recomendacao: 'Inclua página de aprovação, assinatura, data e controle de revisão. Programe revisão a cada 2 anos ou quando houver mudança relevante.',
    opcoes: {
      sim: O('Sim, assinada e revisada', 1),
      parcial: O('Parcialmente', 0.5),
      nao: O('Não atende', 0),
      nao_sei: O('Não sei', 0)
    }
  },
  {
    id: 'q18',
    secao: '4. Documentação — SDBPF',
    titulo: 'Conteúdo mínimo da SDBPF',
    pergunta: 'A SDBPF contém o conteúdo mínimo exigido?',
    peso: 3,
    critica: true,
    artigo: 'RDC 1.002/2025, art. 113',
    porque: 'A norma lista o conteúdo mínimo da SDBPF. A ausência de um bloco, como PGRSS ou segurança do paciente, já caracteriza não conformidade.',
    recomendacao: 'Use a lista do art. 113 como índice. Complete os blocos faltantes e vincule cada um aos registros correspondentes.',
    opcoes: {
      sim: O('Sim, todo o conteúdo mínimo', 1),
      parcial: O('Parcialmente', 0.5),
      nao: O('Não atende', 0),
      nao_sei: O('Não sei', 0)
    }
  },
  {
    id: 'q19',
    secao: '4. Documentação — SDBPF',
    titulo: 'Notificação de eventos adversos',
    pergunta: 'Os eventos adversos são notificados mensalmente no Notivisa até o 15º dia útil e, em caso de óbito ou surto, em até 24 horas?',
    peso: 3,
    critica: true,
    artigo: 'RDC 1.002/2025, art. 120',
    porque: 'A notificação de eventos adversos é obrigatória e tem prazo. Óbito ou surto exigem notificação em 24 horas.',
    recomendacao: 'Defina quem notifica, crie lembrete mensal até o 15º dia útil e registre os protocolos. Com 2+ consultórios, constitua o NSP.',
    opcoes: {
      sim: O('Sim, com rotina e registros', 1),
      parcial: O('Parcialmente', 0.5),
      nao: O('Não notifica', 0),
      nao_sei: O('Não sei', 0)
    }
  },
  {
    id: 'q20',
    secao: '5. Equipe, EPI e emergência',
    titulo: 'Treinamento e EPI',
    pergunta: 'A equipe recebe treinamento na admissão e periodicamente sobre a SDBPF, com EPI conforme a NR 32?',
    peso: 1,
    critica: false,
    artigo: 'RDC 1.002/2025, arts. 108 e 114',
    porque: 'Treinamento e EPI são exigências de segurança do trabalho e de boas práticas. Sem registro, não há como comprovar.',
    recomendacao: 'Faça treinamento de admissão e reciclagem periódica, com lista de presença e conteúdo. Forneça EPI conforme a NR 32 e registre a entrega.',
    opcoes: {
      sim: O('Sim, com registros', 1),
      parcial: O('Parcialmente', 0.5),
      nao: O('Não realiza ou não registra', 0),
      nao_sei: O('Não sei', 0)
    }
  },
  {
    id: 'q21',
    secao: '5. Equipe, EPI e emergência',
    titulo: 'Protocolos de acidente e emergência',
    pergunta: 'Existem protocolos de acidente com material biológico e de urgência/emergência, com transferência segura; se há sedação, carro de emergência com DEA e monitor?',
    peso: 3,
    critica: true,
    artigo: 'RDC 1.002/2025, arts. 36, 115 e 116',
    porque: 'Urgências odontológicas acontecem. O protocolo e os recursos de emergência precisam estar disponíveis e a equipe treinada.',
    recomendacao: 'Escreva o protocolo, defina fluxo de transferência e, se houver sedação, mantenha carro de emergência com DEA e monitor. Teste os equipamentos.',
    opcoes: {
      sim: O('Sim, protocolos e recursos completos', 1),
      parcial: O('Parcialmente', 0.5),
      nao: O('Não atende', 0),
      nao_sei: O('Não sei', 0)
    }
  },
  {
    id: 'q22',
    secao: '6. Radiologia odontológica',
    titulo: 'Cadastro do equipamento de raio X',
    pergunta: 'O equipamento de raio X está cadastrado na Vigilância Sanitária?',
    peso: 3,
    critica: true,
    artigo: 'RDC 1.002/2025, art. 139',
    porque: 'O cadastro do equipamento é rastreável e a vigilância cruza a informação com o serviço.',
    recomendacao: 'Cadastre o equipamento e mantenha o comprovante. Se a sala tem equipamento emissor, verifique a exigência de projeto de blindagem.',
    opcoes: {
      sim: O('Sim, cadastrado', 1),
      em_processo: O('Em processo de cadastro', 0.5),
      nao_possui: O('Não possui raio X', null),
      nao_sei: O('Não sei', 0)
    }
  },
  {
    id: 'q23',
    secao: '6. Radiologia odontológica',
    titulo: 'Levantamento radiométrico e avental plumbíneo',
    pergunta: 'O levantamento radiométrico está atualizado (a cada 4 anos) e há avental plumbíneo de 0,25 mm Pb com tireoide e gônadas para cada aparelho intraoral?',
    peso: 2,
    critica: false,
    artigo: 'RDC 1.002/2025, arts. 141 e 144',
    porque: 'Levantamento vencido e ausência de avental plumbíneo são não conformidades objetivas em radiologia.',
    recomendacao: 'Renove o levantamento a cada 4 anos ou quando houver mudança. Tenha um avental por aparelho intraoral, com tireoide e gônadas.',
    opcoes: {
      sim: O('Sim, tudo em dia', 1),
      parcial: O('Parcialmente', 0.5),
      nao: O('Não atende', 0),
      na: O('Não se aplica (não possui raio X)', null),
      nao_sei: O('Não sei', 0)
    }
  },
  {
    id: 'q24',
    secao: '6. Radiologia odontológica',
    titulo: 'Programa de Proteção Radiológica',
    pergunta: 'Há Programa de Proteção Radiológica com supervisor designado e blindagem aprovada quando exigida?',
    peso: 2,
    critica: false,
    artigo: 'RDC 1.002/2025, arts. 146 a 148',
    porque: 'O programa e o supervisor são a base da proteção radiológica. A blindagem depende do tipo de equipamento e da sala.',
    recomendacao: 'Formalize o programa, designe o supervisor e mantenha o projeto de blindagem aprovado quando exigido. Arquivue com o levantamento.',
    opcoes: {
      sim: O('Sim, completo', 1),
      parcial: O('Parcialmente', 0.5),
      nao: O('Não atende', 0),
      na: O('Não se aplica (não possui raio X)', null),
      nao_sei: O('Não sei', 0)
    }
  },
  {
    id: 'q25',
    secao: '7. Gestão de tecnologias',
    titulo: 'PGTS e manutenção de equipamentos',
    pergunta: 'Existe Plano de Gestão de Tecnologias (PGTS) e registro de manutenção/calibração dos equipamentos, incluindo a incubadora de indicador biológico com manutenção anual?',
    peso: 2,
    critica: false,
    artigo: 'RDC 1.002/2025, arts. 131 a 136',
    porque: 'Equipamento sem manutenção e calibração registradas não comprova segurança nem confiabilidade dos resultados.',
    recomendacao: 'Implante o PGTS, programe manutenções preventivas e guarde os certificados. Inclua a incubadora de indicador biológico.',
    opcoes: {
      sim: O('Sim, plano e registros em dia', 1),
      parcial: O('Parcialmente', 0.5),
      nao: O('Não existe', 0),
      nao_sei: O('Não sei', 0)
    }
  }
];

var MUDANCAS = [
  'Classificação por complexidade e novas metragens: sem anestesia 7,5 m²; Classe I 9 m² com lado mínimo de 2,20 m; Classe II 12 m² com lado mínimo de 3,00 m; coletivo 9 m² por box; centro cirúrgico 20 m².',
  'PBA obrigatório para abertura, reforma, ampliação e mudança de endereço ou atividade. Quem não era regularizado em 16/12/2025 é tratado como estabelecimento novo e não tem os 360 dias.',
  'Processamento de dispositivos médicos como cadeia completa: pré-limpeza, limpeza, secagem, embalagem, esterilização e armazenamento, com fluxo unidirecional e apenas três estruturas permitidas.',
  'Proibições expressas: estufa para qualquer finalidade, luz ultravioleta, aldeído/glutaraldeído, imersão de tubete anestésico, papel kraft e fechamento de grau cirúrgico com fita zebrada.',
  'Rastreabilidade da esterilização: lote único por carga, registro de parâmetros e operador, guarda de 5 anos, Bowie & Dick diário, biológico semanal e integrador tipo 5 ou 6.',
  'SDBPF formal, elaborada pelo RT, com termo de ciência de todos os profissionais, aprovação do responsável legal e revisão pelo menos a cada 2 anos.',
  'Segurança do paciente: Núcleo de Segurança do Paciente com 2+ consultórios, notificação mensal de eventos adversos até o 15º dia útil e, em óbito ou surto, em 24 horas.',
  'Radiologia e tecnologias: cadastro do equipamento, levantamento radiométrico a cada 4 anos, avental plumbíneo por aparelho, Programa de Proteção Radiológica e PGTS com manutenção registrada.'
];

// ============================================================
// WEB APP
// ============================================================

function doGet() {
  var html = '<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
    + '<title>Diagnóstico RDC 1.002/2025</title></head><body style="font-family:Arial,sans-serif;background:#F6F8F7;color:#0F2637;padding:40px 20px;text-align:center">'
    + '<div style="max-width:560px;margin:0 auto;background:#fff;border-radius:14px;padding:30px;box-shadow:0 10px 30px rgba(0,0,0,.08)">'
    + '<h1 style="font-size:22px;margin:0 0 10px">Diagnóstico RDC 1.002/2025</h1>'
    + '<p style="color:#5b6b7a;font-size:14px;line-height:1.6">Este endereço recebe as respostas do formulário. Para fazer o diagnóstico, acesse a página oficial.</p>'
    + '<p><a href="' + CONFIG.SITE_URL + '/odonto/diagnostico-odonto" style="display:inline-block;background:#1F7A3D;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:bold">Abrir o diagnóstico</a></p>'
    + '</div></body></html>';
  return HtmlService.createHtmlOutput(html).setTitle('Diagnóstico RDC 1.002/2025');
}

function doPost(e) {
  try {
    var p = (e && e.parameter) ? e.parameter : {};
    var dados = montarDados(p);

    if (!dados.nome_servico || !dados.cidade || !dados.whatsapp) {
      throw new Error('Preencha nome do serviço, cidade e WhatsApp.');
    }

    var respostasBrutas = extrairRespostas(p);
    var respostas = avaliarRespostas(respostasBrutas);
    var resultado = avaliar(respostas);
    var protocolo = validarCodigo(p.codigo) || gerarProtocolo();
    var ref = calcularRef(resultado);

    // Trava de duplicado: mesmo protocolo ja registrado = reenvio do mesmo
    // envio (clique repetido, retry de rede, botao tentar de novo).
    // Nao gera relatorio, linha nem e-mail de novo.
    var jaRegistrado = relatorioJaRegistrado(protocolo);
    if (jaRegistrado) {
      return HtmlService.createHtmlOutput(
        paginaResultado(dados, resultado, protocolo, jaRegistrado, '', false)
      ).setTitle('Seu diagnóstico — RDC 1.002/2025');
    }

    var relatorio = null;
    var pdfErro = '';
    try {
      relatorio = gerarRelatorio(dados, respostas, resultado, protocolo);
    } catch (err) {
      pdfErro = err && err.message ? err.message : String(err);
      console.error('Falha ao gerar relatório/PDF: ' + pdfErro);
    }

    try {
      planilhaUrl = registrarLead(dados, respostasBrutas, resultado, protocolo, relatorio, pdfErro, ref);
    } catch (err) {
      console.error('Falha ao registrar lead: ' + (err && err.message ? err.message : err));
    }

    var emailEquipe = false;
    try {
      emailEquipe = notificarEquipe(dados, resultado, protocolo, relatorio, ref, planilhaUrl);
    } catch (err) {
      console.error('Falha ao notificar equipe: ' + (err && err.message ? err.message : err));
    }

    var emailLead = false;
    if (dados.email && validarEmail(dados.email)) {
      try {
        emailLead = enviarEmailLead(dados, resultado, protocolo, relatorio);
      } catch (err) {
        console.error('Falha ao enviar e-mail ao lead: ' + (err && err.message ? err.message : err));
      }
    }

    return HtmlService.createHtmlOutput(
      paginaResultado(dados, resultado, protocolo, relatorio, pdfErro, emailLead)
    ).setTitle('Seu diagnóstico — RDC 1.002/2025');
  } catch (err) {
    console.error('Erro no doPost: ' + (err && err.stack ? err.stack : err));
    return HtmlService.createHtmlOutput(paginaErro(err)).setTitle('Não foi possível gerar o diagnóstico');
  }
}

// ============================================================
// ENTRADA DE DADOS
// ============================================================

function montarDados(p) {
  var tipo = p.tipo_servico || 'consultorio_individual';
  var sedacao = p.sedacao || 'nao';
  var licenciado = p.licenciado_antes || 'nao_sei';
  var visita = p.visita_visa || 'nao_recebi';
  var auto = p.autoavaliacao || 'nao_sei';

  var tipos = {
    consultorio_individual: 'Consultório individual',
    clinica: 'Clínica com 2 ou mais consultórios',
    coletivo: 'Consultório coletivo / coworking',
    cco: 'Centro cirúrgico odontológico',
    movel: 'Unidade móvel ou portátil',
    laboratorio: 'Laboratório de prótese dentária'
  };
  var sedacoes = {
    nao: 'Não realiza sedação',
    inalatoria: 'Sedação inalatória (óxido nitroso)',
    endovenosa: 'Sedação endovenosa'
  };
  var licenciados = {
    sim: 'Já era licenciado em 16/12/2025',
    nao: 'Não estava regularizado em 16/12/2025',
    nao_sei: 'Não sabe informar'
  };
  var visitas = {
    nao_recebi: 'Não recebeu visita da VISA nos últimos 12 meses',
    sim_sem_autuacao: 'Recebeu visita sem autuação',
    sim_notificacao: 'Recebeu visita com notificação ou exigência',
    sim_multa: 'Recebeu visita com auto de infração ou multa',
    prefiro_nao: 'Prefere não responder'
  };
  var cargos = {
    proprietario: 'Proprietário(a) / sócio(a)',
    responsavel_tecnico: 'Responsável técnico (RT)',
    gerente: 'Gerente / administrador(a)',
    dentista_equipe: 'Dentista da equipe',
    outro: 'Outro'
  };
  var autos = {
    adequado: 'Considera-se totalmente adequado',
    poucas_pendencias: 'Reconhece pequenas pendências',
    muitas_pendencias: 'Reconhece muitas pendências',
    nao_sei: 'Não sabe avaliar'
  };

  return {
    nome_servico: limparTexto(p.nome_servico, 120),
    cidade: limparTexto(p.cidade, 80),
    tipo_servico: tipo,
    tipo_label: tipos[tipo] || tipo,
    num_consultorios: parseInt(p.num_consultorios, 10) || 1,
    sedacao: sedacao,
    sedacao_label: sedacoes[sedacao] || sedacao,
    licenciado_antes: licenciado,
    licenciado_label: licenciados[licenciado] || licenciados.nao_sei,
    visita_visa: visita,
    visita_label: visitas[visita] || visitas.nao_recebi,
    autoavaliacao: auto,
    auto_label: autos[auto] || autos.nao_sei,
    nome_responsavel: limparTexto(p.nome_responsavel, 80),
    cargo: limparTexto(p.cargo, 40),
    cargo_label: cargos[p.cargo] || limparTexto(p.cargo, 60),
    whatsapp: normalizarTelefone(p.whatsapp),
    whatsapp_original: limparTexto(p.whatsapp, 20),
    email: limparTexto(p.email, 120),
    origem: limparTexto(p.origem || 'direto', 120),
    pagina: limparTexto(p.pagina, 300)
  };
}

function extrairRespostas(p) {
  var r = {};
  for (var i = 0; i < QUESTIONS.length; i++) {
    var id = QUESTIONS[i].id;
    r[id] = p[id] || '';
  }
  return r;
}

function avaliarRespostas(brutas) {
  var saida = {};
  for (var i = 0; i < QUESTIONS.length; i++) {
    var q = QUESTIONS[i];
    var valor = brutas[q.id];
    var opt = q.opcoes[valor];
    if (!opt) {
      opt = { label: 'Não respondido', score: 0 };
    }
    saida[q.id] = {
      valor: valor || '',
      label: opt.label,
      score: opt.score,
      aplicavel: opt.score !== null && opt.score !== undefined
    };
  }
  return saida;
}

// ============================================================
// AVALIAÇÃO E SCORE
// ============================================================

function avaliar(respostas) {
  var pontos = 0;
  var pesoTotal = 0;
  var avaliados = 0;
  var criticas = 0;
  var falhas = [];
  var conformes = [];

  for (var i = 0; i < QUESTIONS.length; i++) {
    var q = QUESTIONS[i];
    var r = respostas[q.id];
    if (!r || !r.aplicavel) continue;

    avaliados++;
    pesoTotal += q.peso;
    pontos += q.peso * r.score;

    var item = {
      id: q.id,
      secao: q.secao,
      titulo: q.titulo,
      pergunta: q.pergunta,
      artigo: q.artigo,
      porque: q.porque,
      recomendacao: q.recomendacao,
      peso: q.peso,
      critica: q.critica,
      resposta: r.label,
      valor: r.score,
      incerto: r.valor === 'nao_sei'
    };
    item.prioridade = prioridadeDe(item);

    if (r.score < 1) {
      falhas.push(item);
      if (q.critica) criticas++;
    } else {
      conformes.push(item);
    }
  }

  falhas.sort(function (a, b) {
    var pa = a.critica ? 1 : 0;
    var pb = b.critica ? 1 : 0;
    if (pa !== pb) return pb - pa;
    if (a.peso !== b.peso) return b.peso - a.peso;
    return 0;
  });

  var score = pesoTotal > 0 ? Math.round((pontos / pesoTotal) * 100) : 0;
  var nivel = classificar(score, criticas);

  return {
    score: score,
    nivel: nivel.nome,
    cor: nivel.cor,
    criticas: criticas,
    avaliados: avaliados,
    falhas: falhas,
    conformes: conformes,
    pesoTotal: pesoTotal,
    pontos: pontos
  };
}

function prioridadeDe(item) {
  if (item.critica && item.valor === 0) return 'Crítica';
  if (item.critica) return 'Alta';
  if (item.valor === 0 && item.peso >= 2) return 'Alta';
  if (item.valor === 0) return 'Média';
  return 'Baixa';
}

function classificar(score, criticas) {
  var nome, cor;
  if (criticas >= 3) {
    nome = 'Crítico';
    cor = '#B93A2B';
  } else if (criticas >= 1) {
    nome = 'Alto';
    cor = '#C05621';
  } else if (score >= 85) {
    nome = 'Baixo';
    cor = '#1F7A3D';
  } else if (score >= 70) {
    nome = 'Moderado';
    cor = '#A66A12';
  } else if (score >= 50) {
    nome = 'Alto';
    cor = '#C05621';
  } else {
    nome = 'Crítico';
    cor = '#B93A2B';
  }
  return { nome: nome, cor: cor };
}

// ============================================================
// GERAÇÃO DO RELATÓRIO — padrão visual v6
// ============================================================
// Merge: a lógica é a do repo (25 perguntas, score, protocolo LSB-ODO);
// o layout é o v6 (capa editorial com logo, score visual, tabelas
// elegantes, CTA de plano de ação, quem somos sem foto, contatos com
// ícones). gerarRelatorio mantém a assinatura e o retorno que
// doPost/registrarLead/notificarEquipe/enviarEmailLead/paginaResultado
// esperam: { docId, docUrl, docxUrl, pdfId, pdfUrl, pdfDownload }
// (+ codigo, igual ao protocolo, por conveniência).
// Campos visuais que só existiam no CONFIG do v6 ficam em VISUAL,
// para o CONFIG do repo permanecer intacto.

var VISUAL = {
  LOGO_URL: 'https://www.legalsanitybrasil.com.br/assets/logo.png',
  COR_NAVY: '#0F2B48',
  WHATSAPP_EXIBICAO: formatarWhatsapp(CONFIG.WHATSAPP) // (12) 99163-2742
};

function gerarRelatorio(dados, respostas, resultado, protocolo) {
  var nome = textoSeguro_(dados.nome_servico) || 'Clínica odontológica';
  var codigo = protocolo; // LSB-ODO-AAAAMMDD-HHMM-XXXX (gerarProtocolo/validarCodigo)
  var titulo = codigo + ' — Diagnóstico Odontológico — ' + nome.slice(0, 60);
  var doc = DocumentApp.create(titulo);
  var body = doc.getBody();
  body.setMarginTop(48).setMarginBottom(32).setMarginLeft(54).setMarginRight(54);
  var data = Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'dd/MM/yyyy');
  var score = resultado.score;
  // Faixa visual do v6 (barra), sem substituir o nível de risco do repo.
  var nivel = score >= 85 ? 'EXCELENTE' : score >= 70 ? 'BOM' : score >= 50 ? 'ATENÇÃO' : 'CRÍTICO';
  var corRisco = resultado.nivel === 'Baixo' ? '#7FD1A3'
    : resultado.nivel === 'Moderado' ? '#F5C97B' : '#F5B5B0';
  var pendentes = resultado.falhas;
  var dias = diasAposPrazo();

  cabecalhoRodape_(doc, codigo);

  // ----- Capa -----
  try {
    var logo = UrlFetchApp.fetch(VISUAL.LOGO_URL).getBlob();
    var imgPar = body.appendParagraph('');
    imgPar.setSpacingAfter(10);
    imgPar.appendInlineImage(logo).setWidth(110).setHeight(110);
  } catch (e) { /* segue sem logo */ }
  eyebrow_(body, 'Relatório de risco sanitário · Odontologia');
  tituloCapa_(body, 'Diagnóstico de conformidade');
  paragrafo_(body, 'RDC Anvisa nº 1.002/2025 — o que a fiscalização pode pedir, onde o serviço ' +
    'está exposto e o caminho de adequação.', { tamanho: 12.5, cor: '#5B6B7C', alinhamento: 'LEFT', depois: 18 });

  var pill = body.appendTable();
  var pillCell = pill.appendTableRow().appendTableCell('');
  pillCell.setBackgroundColor('#F4F7FA');
  celula_(pillCell, 'CÓDIGO DO RELATÓRIO · cite este código ao falar com a gente',
    { tamanho: 7.5, cor: '#5B6B7C', negrito: true, centro: true });
  celula_(pillCell, '**' + codigo + '**', { tamanho: 15, cor: VISUAL.COR_NAVY, centro: true });
  semBordas_(pill);

  var card = body.appendTable();
  var linhaCard = card.appendTableRow();
  var cInfo = linhaCard.appendTableCell(''); cInfo.setBackgroundColor('#F4F7FA');
  celula_(cInfo, 'SERVIÇO AVALIADO', { tamanho: 8, cor: '#1E7A46', negrito: true });
  celula_(cInfo, '**' + nome + '**', { tamanho: 12.5, cor: VISUAL.COR_NAVY });
  celula_(cInfo, dados.tipo_label + ' · ' + textoSeguro_(dados.cidade), { tamanho: 9.5, cor: '#5B6B7C' });
  celula_(cInfo, dados.num_consultorios + ' consultório(s) · ' + dados.sedacao_label,
    { tamanho: 9.5, cor: '#5B6B7C' });
  if (dados.nome_responsavel) {
    celula_(cInfo, 'Responsável: ' + textoSeguro_(dados.nome_responsavel) +
      (dados.cargo_label ? ' · ' + textoSeguro_(dados.cargo_label) : ''),
      { tamanho: 9.5, cor: '#5B6B7C' });
  }
  if (dados.whatsapp) {
    celula_(cInfo, 'WhatsApp do responsável: ' + formatarWhatsapp(dados.whatsapp),
      { tamanho: 9.5, cor: '#5B6B7C' });
  }
  var cScore = linhaCard.appendTableCell(''); cScore.setBackgroundColor(VISUAL.COR_NAVY);
  celula_(cScore, 'LEGAL SANITY SCORE™', { tamanho: 8, cor: '#B9CBD9', negrito: true, centro: true });
  celula_(cScore, '**' + score + ' / 100**', { tamanho: 28, cor: '#FFFFFF', centro: true });
  celula_(cScore, 'RISCO ' + resultado.nivel.toUpperCase() + ' · ' + nivel,
    { tamanho: 9.5, cor: corRisco, negrito: true, centro: true });
  semBordas_(card);

  var meta = body.appendTable(); var linhaMeta = meta.appendTableRow();
  [['DATA DE EMISSÃO', data], ['NORMA DE REFERÊNCIA', 'RDC Anvisa nº 1.002/2025'],
   ['PRAZO DE ADEQUAÇÃO', dias > 0 ? 'Encerrado em 11/12/2026' : 'Até 11/12/2026']].forEach(function (par) {
    var c = linhaMeta.appendTableCell('');
    celula_(c, par[0], { tamanho: 7.5, cor: '#5B6B7C', negrito: true });
    celula_(c, '**' + par[1] + '**', { tamanho: 10, cor: VISUAL.COR_NAVY });
  });
  semBordas_(meta);
  paragrafo_(body, 'Documento orientativo, elaborado a partir das respostas declaradas no ' +
    'diagnóstico gratuito. Não substitui a análise documental completa do caso nem garante ' +
    'aprovação em fiscalização.', { tamanho: 8.5, cor: '#5B6B7C', italico: true, antes: 8 });

  eyebrow_(body, 'Neste relatório', 14);
  ['Carta executiva e indicador de desempenho', 'O que a RDC 1.002/2025 passou a cobrar',
   'Diagnóstico de conformidade por área', 'Não conformidades, riscos e enquadramento legal',
   'Plano de ação em fases', 'Próximo passo com a Legal Sanity Brasil', 'Quem somos']
    .forEach(function (t, idx) {
      paragrafo_(body, '**0' + (idx + 1) + '**   ' + t, { alinhamento: 'LEFT', depois: 2 });
    });
  body.appendPageBreak();

  // ----- 01 Carta executiva + score -----
  secao_(body, 1, 'Carta executiva e indicador de desempenho');
  paragrafo_(body, 'Prezada equipe de **' + nome + '**,', { alinhamento: 'LEFT', depois: 8 });
  paragrafo_(body, 'Este parecer foi elaborado com base nas respostas fornecidas no diagnóstico ' +
    'gratuito e em análise técnica alinhada à **RDC Anvisa nº 1.002/2025**, a primeira norma ' +
    'nacional de Boas Práticas para serviços de assistência odontológica. O prazo de **360 dias** ' +
    'concedido aos serviços já licenciados terminou em **11/12/2026**: desde então, a norma é ' +
    'exigível integralmente em fiscalização. Clínica nova ou sem licença já devia cumpri-la desde o início.');
  if (dias > 0) {
    paragrafo_(body, '**O prazo de adequação venceu** há ' + dias + ' dia(s) (art. 182). Quem não ' +
      'estava regularizado em 16/12/2025 é tratado como estabelecimento novo e precisa cumprir a ' +
      'norma na íntegra; a fiscalização pode cobrar os itens a qualquer momento.');
  }
  paragrafo_(body, resumoExecutivo(dados, resultado));
  paragrafo_(body, 'O objetivo deste relatório é mostrar, com clareza, **onde o serviço está exposto ' +
    'hoje** e qual é o caminho de adequação — para que a fiscalização encontre documentos, ' +
    'registros e rotina, e não lacunas. O indicador abaixo resume o ponto de partida; as seções ' +
    'seguintes detalham cada achado e o plano para corrigi-lo.', { depois: 12 });

  eyebrow_(body, 'Legal Sanity Score™ — preliminar');
  var barra = body.appendTable(); var linhaBarra = barra.appendTableRow();
  [['CRÍTICO', 'abaixo de 50', '#B42318'], ['ATENÇÃO', '50–69', '#B54708'],
   ['BOM', '70–84', '#1565C0'], ['EXCELENTE', '85–100', '#067647']].forEach(function (f) {
    var atual = f[0] === nivel;
    var c = linhaBarra.appendTableCell('');
    c.setBackgroundColor(atual ? f[2] : '#F4F7FA');
    celula_(c, '**' + f[0] + '**', { tamanho: 9.5, cor: atual ? '#FFFFFF' : '#5B6B7C', centro: true });
    celula_(c, f[1] + (atual ? ' · você está aqui: ' + score : ''),
      { tamanho: 8, cor: atual ? '#FFFFFF' : '#5B6B7C', centro: true });
  });
  semBordas_(barra);
  paragrafo_(body, 'Leitura do indicador: **risco ' + resultado.nivel.toLowerCase() + '**, com ' +
    resultado.criticas + ' não conformidade(s) crítica(s) e ' + pendentes.length +
    ' ponto(s) de atenção em ' + resultado.avaliados + ' itens avaliados. ' +
    (pendentes.length
      ? 'Há lacunas em áreas que a fiscalização cobra de forma direta, o que pede **plano de ação corretivo**, detalhado na seção 05.'
      : 'Nenhuma não conformidade foi identificada nas respostas; o passo seguinte é a confirmação documental.'),
    { antes: 8 });
  paragrafo_(body, 'Este resultado reflete as respostas fornecidas e não substitui uma inspeção ' +
    'sanitária presencial.', { tamanho: 8.5, cor: '#5B6B7C', italico: true });

  eyebrow_(body, 'Dados do serviço', 14);
  var dadosServico = [
    ['**Serviço**', nome],
    ['**Cidade / UF**', textoSeguro_(dados.cidade)],
    ['**Tipo**', dados.tipo_label],
    ['**Consultórios**', String(dados.num_consultorios)],
    ['**Sedação**', dados.sedacao_label],
    ['**Licença em 16/12/2025**', dados.licenciado_label],
    ['**Última visita da VISA**', dados.visita_label],
    ['**Autoavaliação**', dados.auto_label]
  ];
  if (dados.nome_responsavel) dadosServico.splice(1, 0, ['**Responsável**', textoSeguro_(dados.nome_responsavel)]);
  if (dados.cargo_label) dadosServico.splice(dados.nome_responsavel ? 2 : 1, 0, ['**Cargo**', textoSeguro_(dados.cargo_label)]);
  tabela_(body, null, dadosServico);

  // ----- 02 Alterações da RDC -----
  secao_(body, 2, 'O que a RDC 1.002/2025 passou a cobrar');
  paragrafo_(body, 'As principais alterações que passaram a ser exigíveis de clínicas e consultórios odontológicos:',
    { cor: '#5B6B7C', depois: 8 });
  tabela_(body, null, [
    ['**Responsável técnico e substituto**', 'RT e substituto **corresponsáveis** pelo serviço (art. 5º).'],
    ['**Série de Documentos de Boas Práticas**', '**POPs**, protocolos e planos escritos, aprovados pelo responsável legal, com **ciência da equipe** e revisão a cada **2 anos** (arts. 6º, 110–113).'],
    ['**Esterilização comprovada**', 'Só **autoclave** — estufa e UV proibidas (art. 84); **indicador biológico semanal** (art. 89); **registro de cada carga** guardado por **5 anos** (arts. 91–92); validade do pacote de **6 meses** sem estudo de validação (art. 82).'],
    ['**Resíduos — PGRSS**', 'Plano conforme a **RDC 222/2018**, incluindo revelador, fixador e amálgama (arts. 122–126).'],
    ['**Segurança do paciente e capacitação**', 'Plano/Núcleo de Segurança do Paciente para **2 ou mais consultórios** (arts. 117–118) e **capacitação registrada** da equipe (art. 114).'],
    ['**Licença sanitária prévia**', 'Funcionamento condicionado à **licença** compatível com atividades e estrutura (art. 8º).']
  ]);


  var notaLocal = body.appendTable();
  var notaCell = notaLocal.appendTableRow().appendTableCell('');
  notaCell.setBackgroundColor('#F4F7FA');
  celula_(notaCell, 'LEGISLAÇÃO LOCAL', { tamanho: 7.5, cor: '#1E7A46', negrito: true });
  celula_(notaCell, 'Além das normas federais da Anvisa, **estados e municípios podem editar ' +
    'legislações sanitárias próprias**, com exigências adicionais para o licenciamento e o ' +
    'funcionamento de serviços odontológicos. Por isso, a adequação completa considera também a ' +
    '**norma local aplicável** ao endereço da clínica — é essa leitura combinada que a fiscalização ' +
    'municipal ou estadual faz na visita.', { tamanho: 9.5 });
  semBordas_(notaLocal);
  eyebrow_(body, 'Detalhamento das mudanças', 14);
  MUDANCAS.forEach(function (mudanca) { bullet_(body, mudanca); });

  // ----- 03 Diagnóstico por área (seções das 25 perguntas) -----
  secao_(body, 3, 'Diagnóstico de conformidade por área');
  paragrafo_(body, 'Avaliação a partir das respostas declaradas, área por área:', { cor: '#5B6B7C', depois: 8 });
  var diag = body.appendTable();
  cabecalho_(diag, ['ÁREA', 'SITUAÇÃO', 'O QUE ENCONTRAMOS']);
  diagnosticoPorSecao_(respostas, resultado).forEach(function (x, idx) {
    var linha = diag.appendTableRow();
    var c0 = linha.appendTableCell(''); if (idx % 2) c0.setBackgroundColor('#F4F7FA');
    celula_(c0, '**' + x.area + '**', { tamanho: 9.5, cor: VISUAL.COR_NAVY });
    var c1 = linha.appendTableCell('');
    c1.setBackgroundColor(x.status === 'Vermelho' ? '#FDECEA' : x.status === 'Amarelo' ? '#FFF4E0' : '#E6F4EA');
    celula_(c1, '**' + x.status.toUpperCase() + '**',
      { tamanho: 8.5, centro: true,
        cor: x.status === 'Vermelho' ? '#B42318' : x.status === 'Amarelo' ? '#B54708' : '#067647' });
    var c2 = linha.appendTableCell(''); if (idx % 2) c2.setBackgroundColor('#F4F7FA');
    celula_(c2, x.achado, { tamanho: 9.5 });
  });
  bordasFinas_(diag);

  if (resultado.conformes.length > 0) {
    eyebrow_(body, 'Pontos em conformidade', 14);
    paragrafo_(body, 'Itens que, pelas respostas, atendem à exigência. Mantenha as evidências ' +
      'disponíveis para a fiscalização:', { cor: '#5B6B7C', depois: 8 });
    resultado.conformes.forEach(function (item) {
      bullet_(body, '**' + item.titulo + '** (' + item.artigo + ')');
    });
  }

  // ----- 04 Não conformidades -----
  secao_(body, 4, 'Não conformidades, riscos e enquadramento legal');
  if (!pendentes.length) {
    paragrafo_(body, 'Nenhuma não conformidade foi identificada a partir das respostas. Isso não ' +
      'significa dispensa de inspeção: mantenha a SDBPF, os registros e as evidências atualizadas.');
  } else {
    paragrafo_(body, 'Foram identificados **' + pendentes.length + ' ponto(s) de atenção**, do mais ' +
      'crítico ao menos urgente. A prioridade considera criticidade, peso do item e resposta fornecida.',
      { cor: '#5B6B7C', depois: 8 });
    tabela_(body, ['ITEM', 'ACHADO', 'O QUE FAZER', 'FUNDAMENTO'], pendentes.map(function (item) {
      return [
        '**' + item.titulo + '** — prioridade ' + item.prioridade,
        'Sua resposta: ' + item.resposta + '. ' + item.porque +
          (item.incerto ? ' Atenção: "não sei" foi tratado como pendência; confirme a informação.' : ''),
        item.recomendacao,
        item.artigo
      ];
    }));
  }
  paragrafo_(body, 'Descumprir a norma é **infração sanitária** (Lei nº 6.437/1977), com ' +
    'penalidades que vão de advertência e multa até **interdição** e cancelamento da licença.', { antes: 10 });

  // ----- 05 Plano em fases (horizontes 30/60/90 do repo) -----
  secao_(body, 5, 'Plano de ação em fases');
  paragrafo_(body, 'Ordem recomendada de correção, do que estanca o risco ao que mantém a conformidade:',
    { cor: '#5B6B7C', depois: 8 });
  function itensDaFase(prioridades) {
    return pendentes.filter(function (item) {
      return prioridades.indexOf(item.prioridade) !== -1;
    }).map(function (item) { return '**' + item.titulo + '** — ' + item.recomendacao; });
  }
  fase_(body, 'Fase imediata — 0 a 30 dias', 'conter o risco', '#B42318', itensDaFase(['Crítica']));
  fase_(body, 'Fase de 31 a 60 dias', 'organizar a operação', '#B54708', itensDaFase(['Alta']));
  fase_(body, 'Fase de 61 a 90 dias', 'consolidar e documentar', '#067647', itensDaFase(['Média', 'Baixa']));
  fase_(body, 'Estruturação contínua', 'manter a conformidade', '#067647', [
    'Implantar a **Série de Documentos de Boas Práticas**, com ciência da equipe e revisão programada.',
    'Rotina de **registros**: esterilização, capacitação, manutenção e manifestos de resíduos arquivados.',
    '**Auditoria interna** periódica, com evidências organizadas na Pasta Sanitária.'
  ]);

  eyebrow_(body, 'Checklist para a próxima vistoria', 14);
  [
    'Licença sanitária vigente e protocolo de renovação, se aplicável.',
    'PBA aprovado, compatível com a planta atual.',
    'Designação formal do RT e do RT substituto.',
    'SDBPF completa, assinada pelo responsável legal e com termo de ciência da equipe.',
    'POP de processamento e POP de limpeza/desinfecção.',
    'Registros de carga da autoclave dos últimos 5 anos, com lote único e parâmetros.',
    'Resultados de Bowie & Dick, indicador biológico semanal e integrador 5/6.',
    'PGRSS e contratos de terceiros (resíduos, esterilização, manutenção).',
    'Plano de Segurança do Paciente e registro do NSP, quando exigido.',
    'Comprovantes de treinamento, entrega de EPI e protocolo de acidente biológico.',
    'Levantamento radiométrico, avental plumbíneo e Programa de Proteção Radiológica.',
    'PGTS e registros de manutenção/calibração dos equipamentos.'
  ].forEach(function (item) { bullet_(body, item); });

  // ----- 06 CTA comercial -----
  body.appendPageBreak();
  secao_(body, 6, 'Próximo passo com a Legal Sanity Brasil');
  paragrafo_(body, 'Este diagnóstico gratuito mostra **onde estão as lacunas**. Fechar as lacunas é ' +
    'o trabalho da **Legal Sanity Brasil** — consultoria jurídica e sanitária com equipe jurídica ' +
    'e técnica especializada, atendimento online em todo o Brasil:');
  ['**Plano de ação** de adequação à RDC 1.002/2025, priorizado por risco e prazo;',
   '**Documentos obrigatórios** prontos e editáveis: POPs, Série de Documentos de Boas Práticas, PGRSS, protocolos e registros de esterilização;',
   '**Regularização** de licença sanitária e formalização de RT e substituto;',
   '**Defesa em auto de infração** e acompanhamento em fiscalização, quando houver;',
   '**Treinamento e implantação** com a equipe, para o documento virar rotina.'
  ].forEach(function (item) { bullet_(body, item); });

  var cta = body.appendTable();
  var ctaCell = cta.appendTableRow().appendTableCell('');
  ctaCell.setBackgroundColor(VISUAL.COR_NAVY);
  celula_(ctaCell, 'PRÓXIMO PASSO', { tamanho: 8, cor: '#7FD1A3', negrito: true, centro: true });
  celula_(ctaCell, '**Quer o plano de ação completo da sua clínica?**',
    { tamanho: 17, cor: '#FFFFFF', centro: true });
  celula_(ctaCell, 'A gente transforma este diagnóstico em **adequação feita**: documentos, ' +
    'registros, regularização e equipe treinada — com ordem, prazo e evidência para a fiscalização.',
    { tamanho: 10.5, cor: '#DCE6F0', centro: true });
  var btnPar = ctaCell.appendParagraph('');
  btnPar.setAlignment(DocumentApp.HorizontalAlignment.CENTER);
  btnPar.setBackgroundColor('#1E7A46');
  var btnTexto = btnPar.appendText('Falar agora no WhatsApp · ' + VISUAL.WHATSAPP_EXIBICAO);
  btnTexto.setFontFamily('Arial').setFontSize(12).setBold(true)
    .setForegroundColor('#FFFFFF').setUnderline(false)
    .setLinkUrl('https://wa.me/' + CONFIG.WHATSAPP +
      '?text=' + encodeURIComponent('Olá! Recebi o relatório ' + codigo +
        ' e quero o plano de ação completo da minha clínica.'));
  celula_(ctaCell, 'Cite o código **' + codigo + '** — assim a gente localiza seu relatório na hora.',
    { tamanho: 9.5, cor: '#B9CBD9', centro: true });
  celula_(ctaCell, 'Sem compromisso e sem promessa de aprovação garantida.',
    { tamanho: 8.5, cor: '#8FA6BB', centro: true });
  semBordas_(cta);

  // ----- 07 Quem somos -----
  body.appendPageBreak();
  eyebrow_(body, 'Quem somos');
  var qsTitulo = paragrafo_(body, 'Conformidade é cuidado.',
    { tamanho: 26, cor: VISUAL.COR_NAVY, negrito: true, alinhamento: 'LEFT', depois: 4 });
  qsTitulo.setLineSpacing(1.08);
  paragrafo_(body, 'Regularize. Proteja. Tranquilize.',
    { tamanho: 13, cor: '#1E7A46', negrito: true, alinhamento: 'LEFT', depois: 14 });
  paragrafo_(body, 'A **Legal Sanity Brasil** é uma consultoria **jurídico-sanitária** que une, no ' +
    'mesmo time, **advogados de Direito Sanitário** e **consultores técnicos** especializados. ' +
    'Atendemos **100% online, em todo o Brasil**, empresas e estabelecimentos sujeitos à ' +
    'vigilância sanitária — saúde, alimentação, estética e outros segmentos regulados.');
  paragrafo_(body, 'Nosso trabalho é tirar o estabelecimento do risco e colocar na ' +
    '**conformidade comprovável**: documentos obrigatórios prontos e editáveis, regularização de ' +
    'licença, plano de ação de adequação às normas da Anvisa, defesa em autos de infração e ' +
    'treinamento de equipe. Não entregamos papel por papel: entregamos **rotina que a fiscalização reconhece**.');
  paragrafo_(body, 'Atuamos com as verticais **Legal Med** (saúde) e **Legal Food** (alimentos), ' +
    'kits de documentação por segmento e diagnósticos gratuitos que mostram, antes de qualquer ' +
    'contrato, onde o estabelecimento está exposto.', { depois: 14 });

  // Contatos: um embaixo do outro, com ícone de cada canal.
  eyebrow_(body, 'Fale com a gente', 14);
  var contatos = [
    ['WHATSAPP', VISUAL.WHATSAPP_EXIBICAO, 'iVBORw0KGgoAAAANSUhEUgAAAEgAAABICAMAAABiM0N1AAAAflBMVEUUbkrT5dujybQgeyIdekUBqFSIuZ4Dai8dekYdekUA/wC31MNZnXd8sZMjmSgng08hgUgA/39VqlUAAH9VVVUdekUAAAD9/v0igkwhfEgQcTp0rIwEfT5RmHAdekYAf38AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABPfjZCAAAAIHRSTlMb//8EXQP//7TVAf///wb/TQIDAgP+AP/+////Bf+TAorKZp0AAAPtSURBVHjarZiJkqQgDIYRFK/umb1QEJD3f8sNisqhtrqbqZoaHf1MfkMMQd2pGaXIZEqh5vRKdAaJ/tmo4j7IKPtboR/5OFn+A02XFugWCBF4PsorxvhqjFVjbi9Xl0EG1EBjzezNvlnamFu3roHgieBLBFlhrM5VZ8xnEJxAh5iZVef79wVWdGo8xUyoCk3xn4BIhz5ipgDBKXMMapouZ9eMVyq8FwXuqIqzqySGgkTwQKQh1znWAhLy4rrJEUAqdkBG3ePMPqEEpLr7HEsiEUh1+QMOr76KJgDZ/HlifFxkciDzjAOk3CGQc2jcCUxY2z3wrP4iGwilgdmbBmvu7+UggYFLxQoquppHKQI3cS0pbjNnLaZSc3s+RqGGOFARrTDACE2zfscyqkWEcnpbkAlTSAx8n7Kw+CCiZPo9gUygELgj+3PLZOAUqEQmUPDKBBNt/9Ew80m1caCi9jh8iUrqyV7O5qP34pSIFwqKk3pVR5aDwK0sndEWs6FcQH07BLHZKuevMuHrowdu9XAGD+CD3v772hTnFSkAVDSVB/JeF7UgX2Mx4O2o9V+dgs9p06ndyDIqSh1KrEuOsz2QjQ0FEolhFiHDeig5nd+QfNP3fD/l5aAdS8agqBDByweKKIXLyVYPEC7kVub8ZCXXeEqAILkJSioa57A6l6Cw7nGJcUl7R+ozIA9RVzCBdiqIYAsnK3X21vTNZabFos53smwhJbsUJDzJ9cslOmXCSQZ0UCdG7YFA8dUh2VP3xl+yx1uCiSseAYiuCmXrmtDws+T8ZdDybFxuqcTKMlsz9TaIY7l6hFePcAKyGqUftA3UgkauqFDQ6BDEq+7PKah/vcRcVmBBrCVkB2TzqEi+IB4Il7p9U4ylbvUq0QGo6b6OQVDdAEZpiXu5nUxBdq11P0n8LfKrBdWM9T2klncuFRvKoy1s4wkIkvL1kuHHKQaJWhlb2GK1Q9Be6Y9AINHcUJJYo/YeCFrcLwv6laSklqem4zWrmrnRT3ri4YMlL//X0tbUO/3Mie11kq6J4OyxwfowroloGlU/B7kmGT3vRFeHtkbLdlrfjx2a+qy1k/xPzehjvWHnVsQNe8X/IbANRBB6FpiK9yLmgUzfG8fbHdlSKZ76E2z81E2f5iZ0byuqru2Mt7jI0ea46C5vIu0+Wx1v16Hwjvxi/kQzkmjfD+s4r/kFd1Q8a0lGE0Wn8nOlOKumNv/TkMUWqZOpxowpLo194CqUp1OfeVYzoi6ZixwOopqpUrk51Do7shQ7idqZ+RyPxshcrPJ8HOvJqnHMp3OFuTusM8rdYsB+uqDRk6mfDVERtUzdlCJn1/4FOKOhKuRcty4AAAAASUVORK5CYII='],
    ['E-MAIL', 'contato@legalsanitybrasil.com.br', 'iVBORw0KGgoAAAANSUhEUgAAAEgAAABICAMAAABiM0N1AAAAflBMVEUIF1BDWW8OK0iOm6nQ1dstRV8Af39gcoYIHj4jPFa7w8sADC0AAP8PK0gAAAD8/PwAHTxWan4APj4bNlIAAH8OK0gAVVVxgpK2vsfj5umeqbUNKkcDID4OKkgOKkgOKkcAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABb1oNsAAAAIHRSTlML/0n///8C/wr///8B/gD///8E/wKTA/////8v/7TVbvITy5EAAAM5SURBVHjapZiJcuMgDIZVbOfq4mAMTru+3v8tlztgbAfYfzptJ8FfJJAUIWhPxagTnK+EM8j2TTrkgxiVv28jQlxpRaNaOkAWCJj4Na4zDjRzJJfTZJCi8AXviSNpVhpIfCKa8aGW9dYy9hkkXhhPMBq1/1ygoQWOP2oe28sni0acpFVv5RHoT7viRM238FkITovOOF1jEAhQzNmQfIsyOZI07IAu2RxJgghE23wOxuDODhxnLeDgGYatRSMuErfbZEAMcKGQQYBxjJeCFupZNJQ6ppNl8ECu+PTJwpM7OQsaWmReuz+eyao74u+3BF1sCPX1M0dffjCBzDGzQ+SaxXn+ELtLVIHckZGXWVBVf08k3tTrHga0MLtHSwiqm29yrOkbV6FFIuWYAIE7ewt6PiuxX/uH3fek+924pnwDL8sUqFLLfvrpIGwmbY5c5kAzE6VenN3sg5q7Orr6i+xieh0gHak9kAwl+YN9kADoz3zt2ES+lL31nfS+RSLhZJ8whiDxtzty72V3EOMAJDYJqAtrAxJPk0a59xu6R/of9aqO6ADED0BCxr1dt/ABiO+ByNW4R/rYrQgkQvII1Bv39On15O67FYHwMchzj8jtV9RH4+xLtshLYuFeFcd7DsieXv3YuJUNcu55p3WyR+sZyKZotY3NADSLJvUgjkL3Nm7txtGwTZE4xa6vJs7gCBQlbQwie4UgTtoLXT6AdvUblZH3sRWDFnpRhQ2FZaRP4QT1iKtS+6e9BRWSTCRBk18hkSr9wiTupcSru3YJuvoWUf11BNa397dImh7+d7buAMy5NXmgF/E6Sd1ErDYfcjjVZPPj4hotMCZNTZcsFyej60b8TpQky0vYd+sH7VLcsZkO2YLG8s7Pb0bf+13caMN/Nf62gfRADIo6beQuSPC+ZI0lG3SLb0cFzfbqXdjAv6aP5Zzw4pdHQkdXUeXdXMjZ3LJF4eWp8bOZkUA0FkEp2bLS7awlGiAM7W1NMCdhyCKLFP8wz9h/rI2NamE9cHDh43aYcTaIGvbmUJIiJ1GM5YzGdLFCK+eL0sz1OKsdWO6wjlHzCBMyQ54BSqZ+8kFK7d1X/MfOlv4DCyQhcOEe9XcAAAAASUVORK5CYII='],
    ['INSTAGRAM', '@legalsanitybrasil', 'iVBORw0KGgoAAAANSUhEUgAAAEgAAABICAMAAABiM0N1AAAAflBMVEXMW5v03Oq7OXzlrc3DNYXDNYXFNYe+MIH/AP/4BX7CNISqVap/CX/biriqVVX/Vaq+NIP/f3+2KYz/AAC+NIJ/f38AAP9/AAB/fwB/f/+6HXX/f//BNYQAAAD+/P29KHwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACEpEOpAAAAIHRSTlP//wj/oV0k9gED2AMC/wMDWwIdAZ8CAQICAv8C/gD//3ni2rwAAAOdSURBVHjapZjbtqMgDEADooiirdrOFcr//+UAWuVe7eThrFNLt0lIQgLIkrQM79K3xaWQ/2rCfYAtwXIgjs1f3NQ1sXKvm8Y86cdLoJHr9zf1Q3hCSG1geDkLmrQBDelESkitF9xOgVptVE1EVroaSzZ9Bo1GG1GUrrbLyqCbxB8w1sDZ2p8HLVw24pRopaY8qG1lLU4KwbLPgfhyxqxdsMRpEG8vcQISOHZd41BDusWgZbqoz6rTGIGwfIjrMksWgLC8f8ERpHkXhA3E4vhRSaHBqsfbTSvo5xRwqAKoEgJAVRiZowPigYMUVK+MIPBJXcMP0BgYpoZXQSpBfZX6HdRLr/io6lUU5BvXtGwD3ZY6oQ8aIJYK2a9U7G8DmqQbihQ2V6Tkz6rs4JGY/GVBT99DClntVTJuYLMOfC9hC8KeQutaSHPUDnK/7xi3IH6j4VrXCatNb7u3fai8FzU6fkAr1ERbdvhACRhsIL6fVGiINs7YBmGWWdD+MzWgbcurzWtauQhEeK9BfUtyICpQIqQhDiUsW2glFlmNkBeI29ME6C4xhHnvgGwgvKojEIFmQNpJEBaiA2Qj3ASmLQZo38wEiFhQndMIOUaq41MWRNIgG1BHvBwfE6COyQJoCCJYq4S6NEgUQZWfU8b1SHyjUQiq/gtEfdMyIFoEXXD26qPc9oNX6lVx+5exFJDVUeGUOnI+E0e9nLO5ZqMZTMIDOpItA2oly+baWg8RWjPtXaUyuSZ/4849qFyN9srqVfwEaJYcwpLtlRHnxD3cHoM6/DSFrVQhddpXSEsFx7ESg4gttbqvpuHx6NT2tQFRSsQB5bhoNqA+Ph8R5FsiG1DeCUmbH/Y4Gv2QpCh6Y3y0uamjLevXI3uR0cGmW46op1oNhdSxNm5NhK/S2owkewhYAzN09bQ1Ebox9mcqVG5rggO9sQ0SJDpRWiYFPRtxGi29ezRo2VChYVNBn8UPUNj7CdOLooRUAxSb0TC8/RD0ntJwSOrDhv36AGFP/Zb5II6bbzj3fUDaZ5Fn0Exc5DhjVn+RRD2OO/jhqzrdddgkR9GLpDo3ip6d1WP/xOP6KPlJkp78cekCQQdF3Z0xiwec6CZi0Zv3cfYnjZnMPl2y6NSZySfM7dS1j1415wzsDIa1Jy+iWvPCOb776UitnThNF67GuNUdm4uxzspju86SPbt6Wcfw+pN2Yoz93Yzuly9u/YyJGG+7POr/eGntP4rm/pbApmQiAAAAAElFTkSuQmCC'],
    ['SITE', 'legalsanitybrasil.com.br', 'iVBORw0KGgoAAAANSUhEUgAAAEgAAABICAMAAABiM0N1AAAAflBMVEXS2eAVOl8VOl8VNVwvT3BziJ8UOF5bdI64w86qt8QAAP9CX32hr74AVaoRQ2IAAKoAfwAVOV4AAAD8/f0YPGIFLFMEPHZKZoMAVVWImq0nSGqXp7fl6e0APj4Af38AAH8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABX/H41AAAAIHRSTlP/oVwk///X////Af//AxUDAv4A//3/CP8D/////wQCAoW2umUAAATeSURBVHjatZjrtqMqDIDxUqvtnjkHBcT7+7/lJAGVoHa7Z63hR5dW+EhCEgKi/tiWaTLUpsl+7imuP80mGvv6BBOXouCvydI0oZamWYb/WPsjkF1g/ixNpFR7k4Az8HG6DZpfdZ0lBQ0OGtGSFOe5B4IZ0ySCBLAizepl/h5kUZpzysoq0hOhxIHzGeNQSVbPn0FLnX2HcSgQar4GvV51eoeDKBDKXoGWekruYUiojDlCAFpeP+A4kjkFvcwJJ/DHM5I9Ac1HDo7Wvrm3a9IGMnXMgYFa5s/HF7Tu+VYAU0fSEoEMrFfUSct2EM3WRPVUMUolW4YQF/4DL23ZRE08lI66JatyYjUQ6wDitKI5aeIhuVDgmTYARQaC524bO6i+V8/tteo161pkyw6CAOOc3mlVAa7U+Jd+uDcUquUkL5IHFYpxSK0y119N05IrSSUaIfuBUM+QpJTZJLJsxVbOQ+oeBaJPCkV6at2OR5KzN4JmZiElSS9QAAdveuQjiLRO0gcWVzKr/yfQzCykdOc5SopmVNvfVdPkknRsCBlayRCILZmS7cbJYclWgZSGhXto5UlDoJwq5oVAiy1CEPbroB8N3awBSo1NhX/L90E5DBRRZ6Fm4IiNt7DSQ9gfZxDIIdNxkVA3waPMCYS22EeuU6xc1ycQSSWLBZANTOQsVJFAqEu5z+sdQMmjSEp6YwdsnNZ3Z7b2czy2KWDhgmFpPQGIxb2gLsEy7aDcy+qnyyPQFJiIOjdfvvcJaNg/sW9JbTjI9XCJGh2zDXN2j+HmHyMjISh0R2fGluJdYsT2OohzDY4uXS6QYKQyUK2Y6whUIejdYssh5J7u0bU3gPxjDqYcQ6c5gL6a202wIPlnIFSt8w3EH7qwjezb+BGEKSR3O2KBIaHDBqu2P3p32210XP6nzGGJcwmgd1hDYrZV+/JXbPlt5JBvn0MuHNL7KkVkF/lRuINArI9r+vsYImiBVnJQFLRo7bdLFu0RtEqBtu7joJ1NEbn24GO8uUgje64JdiQR7bKo2zqZYCuD+riMp8tIs2KCVat/sQwZiIRqBqkWho+0jezZODAR7WuGbS7CT+e2Nbklf/iAcQq2ElwgNNF/CPrFtiMSCZVj1nWegduRWw8mkMxelGrjHbt0geT3exUkYUxPlB1HthslIAup9qrZxoYZGUk5jtkTqqMSJ9r8qZI8KSLImI14a9TG50Fa8g4qANQrdGoSaN4KrYyVNdqVVQ/MiX7daC/rfRk38LIm26qRuBIFElUv4vnAURDCOUpZvV351bE6cq0ivUSs0gKSq16akewBSRrfR/dXyznq92vZQTYqauF52FJhWZbVuL3wEjIuRiN7U1nbD8f0WrZRpa0Sa+OCPSr8YaX7gZXIY4WYaD6zlv4raMl+x1U9nSAeQzmKcRRD1+Yxhs5/Jj6LzMezozvTuKr27FQTcoLTkT07hW7nq5ODFnKms/OauXeePZWHH0Wnn5AiDj8c01n9Pme6Pq5bPB7fOq4nWXRHcjj312nxLQrEmeK7lpMrjSxVH1EkznYEvb5kAZc3ySVKOYy9de2DqLQ4eg7+UyAG74VuXUS9cEK8h1K8FXQTNc8/uBpbSHaDF2MFtcRfZ9Fl188u6+bJD5nneb14svZvbv1woDFme5qWT13/AFs/Yp12YQ9rAAAAAElFTkSuQmCC']
  ];
  var tabelaContatos = body.appendTable();
  contatos.forEach(function (contato) {
    var linha = tabelaContatos.appendTableRow();
    var cIcone = linha.appendTableCell('');
    try {
      var iconeBlob = Utilities.newBlob(Utilities.base64Decode(contato[2]), 'image/png', 'icone.png');
      cIcone.getChild(0).asParagraph().appendInlineImage(iconeBlob).setWidth(27).setHeight(27);
    } catch (e) {}
    var cTexto = linha.appendTableCell('');
    celula_(cTexto, contato[0], { tamanho: 7.5, cor: '#5B6B7C', negrito: true });
    celula_(cTexto, '**' + contato[1] + '**', { tamanho: 11.5, cor: VISUAL.COR_NAVY });
  });
  semBordas_(tabelaContatos);

  paragrafo_(body, '**Legal Sanity Brasil — Consultoria & Conformidade Sanitária**',
    { tamanho: 9, cor: '#5B6B7C', alinhamento: 'CENTER', antes: 16, depois: 2 });
  paragrafo_(body, 'Relatório ' + codigo + ' · Documento orientativo baseado nas respostas declaradas.',
    { tamanho: 8.5, cor: '#5B6B7C', alinhamento: 'CENTER', depois: 0 });
  eyebrow_(body, 'Nota metodológica e limites', 16);
  paragrafo_(body, 'Este relatório foi gerado automaticamente a partir das respostas do formulário. ' +
    'O score pondera os itens por criticidade e peso, mas não substitui a análise documental nem a ' +
    'inspeção presencial. A classificação de risco é orientativa. A palavra final sobre a adequação ' +
    'é da Vigilância Sanitária do município ou do estado e do responsável técnico do serviço.',
    { tamanho: 8.5, cor: '#5B6B7C' });
  paragrafo_(body, 'Base normativa principal: RDC ANVISA nº 1.002, de 15 de dezembro de 2025, ' +
    'publicada no DOU de 16/12/2025. Normas complementares citadas: RDC 63/2011, RDC 222/2018, ' +
    'RDC 611/2022, RDC 50/2002, NR 32 e NBR 7256. Consulte sempre o texto oficial e as orientações da Anvisa.',
    { tamanho: 8, cor: '#5B6B7C' });

  // ----- Salvar Doc + PDF + DOCX na pasta do repo -----
  // PDF e DOCX são exportados de forma INDEPENDENTE, com retentativas e
  // fallback via endpoint de exportação do Drive. Antes, o getAs('pdf')
  // sem try/catch derrubava gerarRelatorio inteiro quando a conversão
  // falhava (erro transitório do Drive logo após saveAndClose/moveTo):
  // o Doc existia, mas PDF e DOCX nunca eram gerados e o retorno era
  // null, perdendo até o link do Doc na planilha/e-mail.
  var docId = doc.getId();
  var docUrl = doc.getUrl();
  doc.saveAndClose();
  Utilities.sleep(1500); // dá tempo de o Drive consolidar o documento

  var pasta = obterPasta();
  var arquivoDoc = DriveApp.getFileById(docId);
  try { arquivoDoc.moveTo(pasta); } catch (e) {
    console.error('moveTo falhou (segue sem mover): ' + (e && e.message ? e.message : e));
  }

  var errosExportacao = [];

  var pdf = null;
  try {
    pdf = exportarRelatorio_(arquivoDoc, pasta,
      'application/pdf', 'Diagnostico-RDC-1002-' + codigo + '.pdf');
    try {
      pdf.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    } catch (e) {
      console.error('Não foi possível tornar o PDF público: ' + (e && e.message ? e.message : e));
    }
  } catch (e) {
    errosExportacao.push('PDF: ' + (e && e.message ? e.message : e));
    console.error('PDF não gerado após retentativas: ' + (e && e.stack ? e.stack : e));
  }

  var docxUrl = '';
  var docxId = '';
  try {
    var docx = exportarRelatorio_(arquivoDoc, pasta,
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'Diagnostico-RDC-1002-' + codigo + '.docx');
    docxUrl = docx.getUrl();
    docxId = docx.getId();
  } catch (e) {
    errosExportacao.push('DOCX: ' + (e && e.message ? e.message : e));
    console.error('DOCX não gerado após retentativas: ' + (e && e.stack ? e.stack : e));
  }

  // Decisao Isabella 16/12: manter so PDF + DOCX. Doc e temporario;
  // so apaga se os dois arquivos finais existirem (senao fica p/ recuperacao).
  var docMantido = true;
  if (pdf && docxUrl) {
    try { arquivoDoc.setTrashed(true); docMantido = false; } catch (e) {
      console.error('Nao foi possivel apagar Doc temporario: ' + (e && e.message ? e.message : e));
    }
  }
  return {
    codigo: codigo,
    docId: docMantido ? docId : '',
    docUrl: docMantido ? docUrl : '',
    docxUrl: docxUrl,
    docxId: docxId,
    pdfId: pdf ? pdf.getId() : '',
    pdfUrl: pdf ? pdf.getUrl() : '',
    pdfDownload: pdf ? 'https://drive.google.com/uc?export=download&id=' + pdf.getId() : '',
    errosExportacao: errosExportacao
  };
}

// Exporta o Doc para o mimeType pedido com retentativas.
// Correção DOCX (PDF gerava, DOCX não): o mimeType já era o correto
// (application/vnd.openxmlformats-officedocument.wordprocessingml.document,
// = MimeType.MICROSOFT_WORD), mas o blob ia para createFile sem
// setContentType explícito e reutilizando o handle do arquivo obtido
// antes do moveTo/exportação do PDF. Sem content-type, o Drive pode
// reimportar/converter o blob (ou recusar) em vez de gravar o .docx
// binário; e handle obsoleto faz getAs falhar de forma intermitente.
// Agora: re-busca o arquivo a cada tentativa, força nome+content-type,
// valida bytes/assinatura/mime/tamanho do arquivo criado (descartando
// inválido) e tem DOIS fallbacks HTTP autenticados.
// 1ª via: DriveApp File.getAs. Fallbacks: Drive API v3 /export e
// docs.google.com/document/d/<id>/export?format=docx|pdf.
function exportarRelatorio_(arquivoDoc, pasta, mimeType, nome) {
  var docId = arquivoDoc.getId();
  var tentativas = Math.max(1, CONFIG.MAX_TENTATIVAS_PDF || 3);
  var erros = [];

  function validarECriar_(blob, via) {
    if (!blob) throw new Error(via + ': blob vazio');
    blob.setName(nome);
    blob.setContentType(mimeType); // ESSENCIAL p/ DOCX não ser reconvertido
    var bytes = blob.getBytes();
    if (!bytes || bytes.length < 1024) {
      throw new Error(via + ': blob suspeito (' + (bytes ? bytes.length : 0) + ' bytes)');
    }
    // DOCX é um ZIP: assinatura "PK" (0x50 0x4B). Se não for, veio HTML/erro.
    if (mimeType.indexOf('wordprocessingml') !== -1 &&
        !(bytes[0] === 0x50 && bytes[1] === 0x4B)) {
      throw new Error(via + ': conteúdo não é DOCX/ZIP (início: ' +
        [bytes[0],bytes[1],bytes[2],bytes[3]].join(',') + ')');
    }
    var criado = pasta.createFile(blob);
    var mimeCriado = criado.getMimeType();
    var tamanho = criado.getSize();
    console.log('Exportado ' + nome + ' via ' + via + ' | mime=' + mimeCriado +
      ' | bytes=' + tamanho + ' | id=' + criado.getId());
    if (!tamanho || tamanho < 1024) {
      try { criado.setTrashed(true); } catch (e) {}
      throw new Error(via + ': arquivo criado vazio (' + tamanho + ' bytes)');
    }
    // Google Docs nativo aqui = reconversão indesejada, não é o .docx pedido.
    if (mimeCriado === 'application/vnd.google-apps.document') {
      try { criado.setTrashed(true); } catch (e) {}
      throw new Error(via + ': Drive reconverteu para Google Docs em vez de ' + mimeType);
    }
    return criado;
  }

  for (var i = 1; i <= tentativas; i++) {
    try {
      var fresco = DriveApp.getFileById(docId); // handle novo a cada tentativa
      return validarECriar_(fresco.getAs(mimeType), 'getAs tentativa ' + i);
    } catch (e) {
      erros.push('getAs' + i + ': ' + (e && e.message ? e.message : e));
      console.error('getAs ' + mimeType + ' tentativa ' + i + '/' + tentativas +
        ' falhou: ' + (e && e.message ? e.message : e));
      if (i < tentativas) Utilities.sleep(2000 * i);
    }
  }

  var formato = mimeType === 'application/pdf' ? 'pdf' : 'docx';
  // DOCX: docs.google PRIMEIRO. Drive v3/getAs retornaram
  // unsupportedConversion neste documento (logo/ícones/tabelas), então
  // não faz sentido gastar a 1ª via HTTP neles de novo.
  var urls = [
    'https://docs.google.com/document/d/' + docId + '/export?format=' + formato,
    'https://docs.google.com/feeds/download/documents/export/Export?id=' +
      docId + '&exportFormat=' + formato,
    'https://www.googleapis.com/drive/v3/files/' + docId +
      '/export?mimeType=' + encodeURIComponent(mimeType)
  ];
  for (var u = 0; u < urls.length; u++) {
    try {
      var resp = UrlFetchApp.fetch(urls[u], {
        headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
        muteHttpExceptions: true,
        followRedirects: true
      });
      var http = resp.getResponseCode();
      var headers = resp.getHeaders() || {};
      console.log('Export HTTP ' + nome + ' via ' + (u + 1) + ': status=' + http +
        ' content-type=' + (headers['Content-Type'] || headers['content-type'] || '?'));
      if (http !== 200) {
        throw new Error('HTTP ' + http + ': ' +
          String(resp.getContentText() || '').substring(0, 300));
      }
      return validarECriar_(resp.getBlob(), 'endpoint HTTP ' + (u + 1));
    } catch (e) {
      erros.push('http' + (u + 1) + ': ' + (e && e.message ? e.message : e));
      console.error('Fallback HTTP ' + (u + 1) + ' ' + mimeType + ' falhou: ' +
        (e && e.message ? e.message : e));
    }
  }
  if (formato === 'docx') {
    // Via 4: cópia SEM imagens (logo UrlFetch + ícones base64 são os
    // suspeitos do unsupportedConversion) e exporta a cópia.
    try {
      return validarECriar_(exportarCopiaSemImagens_(docId), 'cópia sem imagens');
    } catch (e) {
      erros.push('copiaSemImagens: ' + (e && e.message ? e.message : e));
      console.error('Cópia sem imagens falhou: ' + (e && e.message ? e.message : e));
    }
    // Via 5 (garantia): DOCX OOXML gerado por nós a partir do texto/
    // tabelas do Doc. Editável, sem depender da conversão do Google.
    try {
      return validarECriar_(gerarDocxSimplificado_(docId, nome), 'OOXML próprio');
    } catch (e) {
      erros.push('ooxml: ' + (e && e.message ? e.message : e));
      console.error('OOXML próprio falhou: ' + (e && e.stack ? e.stack : e));
    }
  }
  throw new Error('Exportação ' + nome + ' falhou em todas as vias -> ' + erros.join(' | '));
}

// Copia o Doc, remove todas as imagens inline (corpo/cabeçalho/rodapé)
// e tenta exportar a cópia como DOCX. A cópia é descartada no fim.
function exportarCopiaSemImagens_(docId) {
  var copia = DriveApp.getFileById(docId).makeCopy('tmp-sem-imagens-' + docId);
  try {
    var docCopia = DocumentApp.openById(copia.getId());
    var secoes = [docCopia.getBody()];
    try { if (docCopia.getHeader()) secoes.push(docCopia.getHeader()); } catch (e) {}
    try { if (docCopia.getFooter()) secoes.push(docCopia.getFooter()); } catch (e) {}
    secoes.forEach(function (secao) {
      try {
        var imagens = secao.getImages ? secao.getImages() : [];
        for (var i = imagens.length - 1; i >= 0; i--) {
          try { imagens[i].removeFromParent(); } catch (e) {}
        }
      } catch (e) {}
    });
    docCopia.saveAndClose();
    Utilities.sleep(1000);
    var fresco = DriveApp.getFileById(copia.getId());
    try {
      return fresco.getAs('application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    } catch (e) {
      var resp = UrlFetchApp.fetch(
        'https://docs.google.com/document/d/' + copia.getId() + '/export?format=docx', {
          headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
          muteHttpExceptions: true, followRedirects: true
        });
      if (resp.getResponseCode() !== 200) {
        throw new Error('cópia sem imagens HTTP ' + resp.getResponseCode() + ': ' +
          String(resp.getContentText() || '').substring(0, 200));
      }
      return resp.getBlob();
    }
  } finally {
    try { copia.setTrashed(true); } catch (e) {}
  }
}

function escaparXml_(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function paragrafoXml_(texto, estilo, negrito, tamanho) {
  var linhas = String(texto || '').split(/\r?\n|\u000b/);
  var runs = linhas.map(function (linha) {
    return '<w:r><w:rPr>' + (negrito ? '<w:b/>' : '') +
      '<w:sz w:val="' + (tamanho || 21) + '"/></w:rPr>' +
      '<w:t xml:space="preserve">' + escaparXml_(linha) + '</w:t></w:r>';
  }).join('<w:r><w:br/></w:r>');
  return '<w:p><w:pPr>' + (estilo ? '<w:pStyle w:val="' + estilo + '"/>' : '') +
    '<w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr>' + runs + '</w:p>';
}

// DOCX válido (OOXML) montado do conteúdo do Doc: parágrafos, títulos
// e tabelas. Perde logo/ícones/cores, mas é editável e nunca depende
// da conversão do Google — é o piso de garantia do relatório.
function gerarDocxSimplificado_(docId, nome) {
  var doc = DocumentApp.openById(docId);
  var body = doc.getBody();
  var partes = [];
  for (var i = 0; i < body.getNumChildren(); i++) {
    var filho = body.getChild(i);
    var tipo = filho.getType();
    if (tipo === DocumentApp.ElementType.TABLE) {
      var tabela = filho.asTable();
      var linhasXml = '';
      for (var r = 0; r < tabela.getNumRows(); r++) {
        var linha = tabela.getRow(r);
        var celulas = '';
        for (var c = 0; c < linha.getNumCells(); c++) {
          celulas += '<w:tc><w:tcPr><w:shd w:fill="' +
            (r === 0 ? '0F2B48' : (r % 2 ? 'F4F7FA' : 'FFFFFF')) + '"/></w:tcPr>' +
            paragrafoXml_(linha.getCell(c).getText(), null, r === 0, 19) + '</w:tc>';
        }
        linhasXml += '<w:tr>' + celulas + '</w:tr>';
      }
      var numCols = tabela.getNumRows() ? tabela.getRow(0).getNumCells() : 1;
      var grid = '<w:tblGrid>' + Array(numCols + 1).join('<w:gridCol w:w="2000"/>') + '</w:tblGrid>';
      partes.push('<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/>' +
        '<w:tblBorders>' +
        ['top','left','bottom','right','insideH','insideV'].map(function (b) {
          return '<w:' + b + ' w:val="single" w:sz="4" w:color="D9E1E8"/>';
        }).join('') + '</w:tblBorders></w:tblPr>' + grid + linhasXml + '</w:tbl>' +
        paragrafoXml_('', null, false, 10));
    } else if (tipo === DocumentApp.ElementType.PARAGRAPH ||
               tipo === DocumentApp.ElementType.LIST_ITEM) {
      var par = tipo === DocumentApp.ElementType.LIST_ITEM
        ? filho.asListItem() : filho.asParagraph();
      var texto = par.getText();
      if (!texto || !texto.replace(/\s/g, '')) continue;
      var heading = '';
      try { heading = String(par.getHeading() || ''); } catch (e) {}
      if (heading.indexOf('HEADING1') !== -1 || heading.indexOf('TITLE') !== -1) {
        partes.push(paragrafoXml_(texto, 'Heading1', true, 32));
      } else if (heading.indexOf('HEADING') !== -1) {
        partes.push(paragrafoXml_(texto, 'Heading2', true, 26));
      } else {
        partes.push(paragrafoXml_(texto, null, false, 21));
      }
    }
  }
  if (!partes.length) throw new Error('Doc sem conteúdo extraível p/ DOCX');
  var documentoXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    '<w:body>' + partes.join('') +
    '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/>' +
    '<w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134"/></w:sectPr>' +
    '</w:body></w:document>';
  var estilosXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/>' +
    '<w:sz w:val="21"/></w:rPr></w:rPrDefault></w:docDefaults>' +
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/>' +
    '<w:basedOn w:val="Normal"/><w:rPr><w:b/><w:color w:val="0F2B48"/><w:sz w:val="32"/></w:rPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/>' +
    '<w:basedOn w:val="Normal"/><w:rPr><w:b/><w:color w:val="0F2B48"/><w:sz w:val="26"/></w:rPr></w:style>' +
    '</w:styles>';
  var tiposXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
    '</Types>';
  var relsXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
    '</Relationships>';
  var docRelsXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
    '</Relationships>';
  var zip = Utilities.zip([
    Utilities.newBlob(tiposXml, 'application/xml', '[Content_Types].xml'),
    Utilities.newBlob(relsXml, 'application/xml', '_rels/.rels'),
    Utilities.newBlob(documentoXml, 'application/xml', 'word/document.xml'),
    Utilities.newBlob(estilosXml, 'application/xml', 'word/styles.xml'),
    Utilities.newBlob(docRelsXml, 'application/xml', 'word/_rels/document.xml.rels')
  ], nome);
  zip.setContentType('application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  zip.setName(nome);
  return zip;
}

// Semáforo por seção das 25 perguntas: Vermelho se há falha crítica zerada,
// Amarelo se há qualquer pendência, Verde se a seção está conforme.
function diagnosticoPorSecao_(respostas, resultado) {
  return SECOES.map(function (secao) {
    var avaliados = 0, conformes = 0;
    QUESTIONS.forEach(function (q) {
      if (q.secao !== secao) return;
      var r = respostas[q.id];
      if (!r || !r.aplicavel) return;
      avaliados++;
      if (r.score >= 1) conformes++;
    });
    var falhas = resultado.falhas.filter(function (f) { return f.secao === secao; });
    var vermelha = falhas.some(function (f) { return f.critica && f.valor === 0; });
    var status = vermelha ? 'Vermelho' : (falhas.length ? 'Amarelo' : 'Verde');
    var achado = avaliados === 0
      ? 'Não se aplica às respostas declaradas (ex.: sem equipamento de raio X).'
      : conformes + ' de ' + avaliados + ' itens conformes.' +
      (falhas.length
        ? ' Pendências: ' + falhas.map(function (f) {
            return f.titulo + ' (' + f.prioridade.toLowerCase() + ')';
          }).join('; ') + '.'
        : ' Sem pendências nas respostas.');
    return { area: secao, status: status, achado: achado };
  });
}

// Texto do lead sem a marcação **bold** dos helpers visuais.
function textoSeguro_(v) {
  return String(v == null ? '' : v).replace(/\*\*/g, '');
}

function resumoExecutivo(dados, resultado) {
  var texto = dados.nome_servico + ' atingiu ' + resultado.score + '/100 no diagnóstico de adequação à RDC 1.002/2025. ';
  if (resultado.criticas > 0) {
    texto += 'Foram identificadas ' + resultado.criticas + ' não conformidade(s) crítica(s), que devem ser tratadas com prioridade. ';
  } else {
    texto += 'Nenhuma não conformidade crítica foi identificada nas respostas. ';
  }
  texto += 'O nível de risco sanitário estimado é ' + resultado.nivel + '. ';
  if (dados.licenciado_antes === 'nao') {
    texto += 'Como o serviço não estava regularizado em 16/12/2025, ele é tratado como estabelecimento novo e precisa cumprir a norma na íntegra. ';
  }
  texto += 'O relatório lista as pendências, a base normativa e um plano de ação em 30, 60 e 90 dias.';
  return texto;
}

// ============================================================
// AJUDANTES VISUAIS v6 (escrever_/paragrafo_/secao_/tabela_/...)
// ============================================================

function escrever_(par, texto, op) {
  op = op || {};
  String(texto).split(/(\*\*.+?\*\*)/g).forEach(function (parte) {
    if (!parte) return;
    var negrito = parte.indexOf('**') === 0;
    var t = par.appendText(negrito ? parte.slice(2, -2) : parte);
    t.setFontFamily('Arial').setFontSize(op.tamanho || 10.5)
      .setBold(!!op.negrito || negrito).setItalic(!!op.italico)
      .setForegroundColor(op.cor || '#1F2937');
  });
  par.setLineSpacing(1.18).setSpacingAfter(op.depois != null ? op.depois : 6);
  if (op.antes) par.setSpacingBefore(op.antes);
  par.setAlignment(op.centro || op.alinhamento === 'CENTER'
    ? DocumentApp.HorizontalAlignment.CENTER
    : op.alinhamento === 'LEFT' ? DocumentApp.HorizontalAlignment.LEFT
    : DocumentApp.HorizontalAlignment.JUSTIFY);
  return par;
}
function paragrafo_(body, texto, op) { return escrever_(body.appendParagraph(''), texto, op); }
function celula_(celula, texto, op) {
  op = op || {}; op.depois = op.depois != null ? op.depois : 2;
  var p = null;
  try {
    if (celula.getNumChildren && celula.getNumChildren() > 0) {
      var filho = celula.getChild(0);
      if (filho && filho.getType() === DocumentApp.ElementType.PARAGRAPH) p = filho.asParagraph();
    }
  } catch (e) { p = null; }
  if (!p || p.getText()) p = celula.appendParagraph('');
  return escrever_(p, texto, op);
}
function eyebrow_(body, texto, antes) {
  var p = paragrafo_(body, texto.toUpperCase(),
    { tamanho: 8.5, cor: '#1E7A46', negrito: true, alinhamento: 'LEFT', antes: antes || 0, depois: 6 });
  return p;
}
function tituloCapa_(body, texto) {
  var p = paragrafo_(body, texto,
    { tamanho: 31, cor: VISUAL.COR_NAVY, negrito: true, alinhamento: 'LEFT', depois: 6 });
  p.setLineSpacing(1.04);
  return p;
}
function secao_(body, num, titulo) {
  var p = body.appendParagraph('');
  p.setSpacingBefore(13).setSpacingAfter(2);
  var n = p.appendText('0' + num + '  ');
  n.setFontFamily('Arial').setFontSize(11).setBold(true).setForegroundColor('#1E7A46');
  var t = p.appendText(titulo);
  t.setFontFamily('Arial').setFontSize(15).setBold(true).setForegroundColor(VISUAL.COR_NAVY);
  return p;
}
function bullet_(body, texto) {
  var p = body.appendListItem('');
  p.setGlyphType(DocumentApp.GlyphType.BULLET).setIndentStart(28).setIndentFirstLine(16);
  return escrever_(p, texto, { depois: 3 });
}
function fase_(body, titulo, sub, cor, itens) {
  var p = body.appendParagraph('');
  p.setSpacingBefore(8).setSpacingAfter(4);
  var t = p.appendText(titulo + '  ');
  t.setFontFamily('Arial').setFontSize(12).setBold(true).setForegroundColor(VISUAL.COR_NAVY);
  var s = p.appendText('— ' + sub);
  s.setFontFamily('Arial').setFontSize(10.5).setItalic(true).setForegroundColor(cor);
  if (!itens.length) bullet_(body, 'Nenhum item nesta fase a partir das respostas.');
  itens.forEach(function (item) { bullet_(body, item); });
}
function cabecalho_(tabela, titulos) {
  var linha = tabela.appendTableRow();
  titulos.forEach(function (t) {
    var c = linha.appendTableCell(''); c.setBackgroundColor(VISUAL.COR_NAVY);
    celula_(c, t, { tamanho: 8.5, cor: '#FFFFFF', negrito: true });
  });
}
function tabela_(body, cabecalho, linhas) {
  var tabela = body.appendTable();
  if (cabecalho) cabecalho_(tabela, cabecalho);
  linhas.forEach(function (cols, idx) {
    var linha = tabela.appendTableRow();
    cols.forEach(function (valor, j) {
      var c = linha.appendTableCell('');
      if (idx % 2) c.setBackgroundColor('#F4F7FA');
      celula_(c, valor, { tamanho: 9.5, cor: j === 0 ? VISUAL.COR_NAVY : '#1F2937' });
    });
  });
  bordasFinas_(tabela);
  return tabela;
}
function bordasFinas_(tabela) {
  try { tabela.setBorderColor('#D9E2EC').setBorderWidth(0.5); } catch (e) {}
}
function semBordas_(tabela) {
  try { tabela.setBorderWidth(0); } catch (e) {}
}
function cabecalhoRodape_(doc, codigo) {
  var header = null, footer = null;
  try { header = doc.getHeader(); } catch (e) { header = null; }
  if (!header) { try { header = doc.addHeader(); } catch (e) { header = null; } }
  try { footer = doc.getFooter(); } catch (e) { footer = null; }
  if (!footer) { try { footer = doc.addFooter(); } catch (e) { footer = null; } }
  try {
    if (header) {
      var hp = header.appendParagraph('LEGAL SANITY BRASIL  ·  ' + codigo);
      hp.setAlignment(DocumentApp.HorizontalAlignment.RIGHT);
      hp.editAsText().setFontFamily('Arial').setFontSize(7.5).setBold(true).setForegroundColor('#5B6B7C');
    }
  } catch (e) {}
  try {
    if (footer) {
      var fp = footer.appendParagraph('Legal Sanity Brasil · ' + codigo + ' · WhatsApp ' + VISUAL.WHATSAPP_EXIBICAO);
      fp.setAlignment(DocumentApp.HorizontalAlignment.CENTER);
      fp.editAsText().setFontFamily('Arial').setFontSize(7.5).setForegroundColor('#5B6B7C');
    }
  } catch (e) {}
}

// ============================================================
// PLANILHA, PASTA E PROTOCOLO
// ============================================================

function obterPasta() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('PASTA_DRIVE_ID');
  if (id) {
    try { return DriveApp.getFolderById(id); } catch (e) {}
  }
  var pasta = DriveApp.createFolder('Diagnósticos LSB — RDC 1.002/2025');
  props.setProperty('PASTA_DRIVE_ID', pasta.getId());
  return pasta;
}

function obterPlanilha() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('PLANILHA_ID');
  if (id) {
    try {
      var existente = SpreadsheetApp.openById(id);
      garantirCabecalho(existente);
      return existente;
    } catch (e) {}
  }
  var ss = SpreadsheetApp.create('Diagnósticos LSB — Leads');
  props.setProperty('PLANILHA_ID', ss.getId());
  var aba = ss.getSheets()[0];
  aba.setName('Leads');
  aba.appendRow(HEADERS);
  aba.getRange(1, 1, 1, HEADERS.length)
    .setFontWeight('bold')
    .setBackground('#0F2637')
    .setFontColor('#FFFFFF');
  aba.setFrozenRows(1);
  aba.setColumnWidth(1, 150);
  aba.setColumnWidth(2, 170);
  aba.setColumnWidth(3, 220);
  return ss;
}

function garantirCabecalho(ss) {
  var aba = ss.getSheetByName('Leads');
  if (!aba) {
    aba = ss.insertSheet('Leads');
    aba.appendRow(HEADERS);
    return;
  }
  if (aba.getLastColumn() === 0) {
    aba.appendRow(HEADERS);
    return;
  }
  // Planilha antiga: completa cabeçalhos novos no fim, sem mover colunas.
  var atuais = aba.getRange(1, 1, 1, HEADERS.length).getValues()[0];
  for (var i = 0; i < HEADERS.length; i++) {
    if (!atuais[i]) {
      aba.getRange(1, i + 1).setValue(HEADERS[i])
        .setFontWeight('bold').setBackground('#0F2637').setFontColor('#FFFFFF');
    }
  }
}


function relatorioJaRegistrado(protocolo) {
  try {
    var ss = obterPlanilha();
    var aba = ss.getSheetByName('Leads');
    if (!aba || aba.getLastRow() < 2) return null;
    // Coluna B = protocolo; R/S/T = PDF, Doc e DOCX ja gerados.
    var linhas = aba.getRange(2, 2, aba.getLastRow() - 1, 19).getValues();
    for (var i = 0; i < linhas.length; i++) {
      if (String(linhas[i][0]).trim().toUpperCase() === protocolo) {
        var pdfUrl = String(linhas[i][16] || '');
        if (pdfUrl.indexOf('http') !== 0) pdfUrl = '';
        return {
          pdfUrl: pdfUrl,
          pdfDownload: pdfUrl,
          docUrl: '', // Doc temporario nao e mantido
          docxUrl: String(linhas[i][18] || '')
        };
      }
    }
  } catch (err) {
    console.error('Falha ao conferir duplicado: ' + (err && err.message ? err.message : err));
  }
  return null;
}

function registrarLead(dados, respostasBrutas, resultado, protocolo, relatorio, pdfErro, ref) {
  var ss = obterPlanilha();
  var aba = ss.getSheetByName('Leads');
  if (!aba) aba = ss.insertSheet('Leads');

  var linha = [
    formatarData(new Date()),
    protocolo,
    dados.nome_servico,
    dados.cidade,
    dados.tipo_label,
    dados.num_consultorios,
    dados.sedacao_label,
    dados.licenciado_label,
    dados.visita_label,
    dados.auto_label,
    dados.whatsapp,
    dados.email,
    resultado.score,
    resultado.nivel,
    resultado.criticas,
    JSON.stringify(respostasBrutas),
    ref || '',
    relatorio && relatorio.pdfUrl ? relatorio.pdfUrl
      : ('ERRO: ' + (pdfErro || (relatorio && relatorio.errosExportacao
          ? relatorio.errosExportacao.join(' | ') : 'PDF não gerado'))),
    relatorio ? relatorio.docUrl : '',
    relatorio ? (relatorio.docxUrl || ('ERRO DOCX: ' + (relatorio.errosExportacao ? relatorio.errosExportacao.join(' | ') : 'não gerado'))) : '',
    dados.origem,
    dados.pagina,
    dados.nome_responsavel || '',
    dados.cargo_label || ''
  ];

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    aba.appendRow(linha.map(sanitizarPlanilha));
  } finally {
    lock.releaseLock();
  }
  return ss.getUrl();
}

function gerarProtocolo() {
  var carimbo = Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyyMMdd-HHmm');
  var alfabeto = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', sufixo = '';
  for (var i = 0; i < 4; i++) sufixo += alfabeto.charAt(Math.floor(Math.random() * alfabeto.length));
  return CONFIG.PREFIXO_PROTOCOLO + '-' + carimbo + '-' + sufixo;
}
function validarCodigo(c) {
  c = String(c || '').trim().toUpperCase();
  return /^LSB-ODO-\d{8}-\d{4}-[A-Z2-9]{4}$/.test(c) ? c : '';
}
function calcularRef(resultado) {
  return (resultado.criticas > 0 || resultado.score < 50) ? 'A' : (resultado.score < 85 ? 'B' : 'C');
}
// Interpretacao interna do Ref p/ equipe (cliente nunca recebe Ref).
function interpretarRef(ref) {
  var base = String(ref || '').charAt(0).toUpperCase();
  var rotulo = base === 'A' ? 'Lead quente — retorno no mesmo dia (lacunas graves/críticas ou score < 50)'
    : base === 'B' ? 'Lead morno — retorno em 1–2 dias úteis (lacunas parciais, score < 85)'
    : base === 'C' ? 'Lead frio — já adequada ou só quer entender a regra (score >= 85)'
    : 'Lead sem classificação';
  var sufixos = { U: 'auto de infração/interdição (urgente)', N: 'sem licença sanitária', R: 'rede/franquia ou vários dentistas' };
  var extras = String(ref || '').split('-').slice(1).map(function (x) { return sufixos[x.toUpperCase()] || ''; }).filter(Boolean);
  return rotulo + (extras.length ? ' · ' + extras.join(' · ') : '') + ' (Ref ' + (ref || '-') + ')';
}

// ============================================================
// E-MAILS
// ============================================================

function notificarEquipe(dados, resultado, protocolo, relatorio, ref, planilhaUrl) {
  if (!CONFIG.EMAIL_NOTIFICACAO) return false;

  var top = resultado.falhas.slice(0, 6).map(function (f) {
    return '<li><strong>' + escapeHtml(f.titulo) + '</strong> — ' + escapeHtml(f.prioridade) + ' (' + escapeHtml(f.artigo) + ')</li>';
  }).join('');

  var whatsLink = dados.whatsapp ? 'https://wa.me/' + dados.whatsapp + '?text=' + encodeURIComponent('Olá! Vi que você fez o diagnóstico da RDC 1.002/2025 (protocolo ' + protocolo + '). Podemos falar sobre as pendências?') : '';

  var html = ''
    + '<div style="font-family:Arial,sans-serif;color:#213547;line-height:1.6;max-width:640px">'
    + '<h2 style="color:#0F2637;margin:0 0 4px">Novo diagnóstico RDC 1.002/2025</h2>'
    + '<p style="color:#7b8a96;font-size:12px;margin:0 0 16px">Protocolo ' + escapeHtml(protocolo) + '</p>'
    + '<table style="border-collapse:collapse;width:100%;font-size:13px">'
    + linhaEmail('Serviço', dados.nome_servico)
    + linhaEmail('Responsável', dados.nome_responsavel || 'não informado')
    + linhaEmail('Cargo', dados.cargo_label || 'não informado')
    + linhaEmail('Cidade', dados.cidade)
    + linhaEmail('Tipo', dados.tipo_label)
    + linhaEmail('Consultórios', String(dados.num_consultorios))
    + linhaEmail('Sedação', dados.sedacao_label)
    + linhaEmail('Licença em 16/12/2025', dados.licenciado_label)
    + linhaEmail('Visita da VISA', dados.visita_label)
    + linhaEmail('WhatsApp', '<a href="' + whatsLink + '">' + escapeHtml(dados.whatsapp_original) + '</a>', true)
    + linhaEmail('E-mail', dados.email || 'não informado')
    + linhaEmail('Classificação interna', interpretarRef(ref))
    + linhaEmail('Código', protocolo)
    + linhaEmail('Prazo de envio ao lead', CONFIG.PRAZO_ENVIO)
    + linhaEmail('Score', resultado.score + '/100 · ' + resultado.nivel)
    + linhaEmail('Críticas', String(resultado.criticas))
    + linhaEmail('Origem', dados.origem)
    + '</table>'
    + (top ? '<h3 style="color:#0F2637;font-size:14px;margin:18px 0 6px">Principais pendências</h3><ul style="font-size:13px;margin:0;padding-left:18px">' + top + '</ul>' : '')
    + (relatorio ? '<p style="margin:18px 0;font-size:13px">Anexos: PDF + DOCX editável. Links: <a href="' + relatorio.pdfUrl + '">PDF</a>' + (relatorio.docxUrl ? ' · <a href="' + relatorio.docxUrl + '">DOCX editável</a>' : '') + '</p>' : '<p style="color:#B93A2B;font-size:12px">O PDF não foi gerado. Verifique o log do Apps Script.</p>')
    + '<p style="color:#7b8a96;font-size:11px;margin-top:18px">Mensagem automática do formulário de diagnóstico.</p>'
    + '</div>';

  var opcoes = {
    to: CONFIG.EMAIL_NOTIFICACAO,
    subject: '[' + interpretarRef(ref).split(' —')[0] + '] Novo diagnóstico odonto ' + protocolo + ' — ' + dados.nome_servico + ' (' + dados.cidade + ') · ' + resultado.score + '/100',
    htmlBody: html
  };
  // Anexos internos: somente PDF + DOCX (sem Doc, sem planilha, sem duplicar).
  var anexos = [], vistos = {};
  [relatorio && relatorio.pdfId, relatorio && relatorio.docxId].forEach(function (id) {
    if (id && !vistos[id]) { vistos[id] = true; try { anexos.push(DriveApp.getFileById(id).getBlob()); } catch (e) {} }
  });
  if (anexos.length) opcoes.attachments = anexos;
  MailApp.sendEmail(opcoes);
  return true;
}

function enviarEmailLead(dados, resultado, protocolo, relatorio) {
  if (!dados.email || !validarEmail(dados.email)) return false;

  var whats = 'https://wa.me/' + CONFIG.WHATSAPP + '?text=' + encodeURIComponent('Olá! Fiz o diagnóstico da RDC 1.002/2025 (protocolo ' + protocolo + ') e meu score foi ' + resultado.score + '/100. Quero ajuda com as não conformidades.');

  var html = ''
    + '<div style="font-family:Arial,sans-serif;color:#213547;line-height:1.6;max-width:620px">'
    + '<h2 style="color:#0F2637;margin:0 0 4px">Seu diagnóstico da RDC 1.002/2025</h2>'
    + '<p style="color:#7b8a96;font-size:12px;margin:0 0 16px">' + escapeHtml(dados.nome_servico) + ' · Protocolo ' + escapeHtml(protocolo) + '</p>'
    + '<p style="font-size:15px;margin:0 0 6px">Score: <strong style="color:' + resultado.cor + '">' + resultado.score + '/100</strong> · Risco <strong style="color:' + resultado.cor + '">' + resultado.nivel + '</strong></p>'
    + '<p style="font-size:13px;margin:0 0 16px">' + (resultado.criticas > 0 ? 'Foram identificadas ' + resultado.criticas + ' não conformidade(s) crítica(s). O relatório completo lista cada item, a base normativa e o que fazer.' : 'Nenhuma não conformidade crítica foi identificada nas respostas. O relatório completo lista os pontos de atenção e o plano de ação.') + '</p>'
    + (relatorio ? '<p style="margin:0 0 16px"><a href="' + relatorio.pdfUrl + '" style="background:#1F7A3D;color:#fff;text-decoration:none;padding:11px 18px;border-radius:6px;font-weight:bold;font-size:13px">Abrir meu relatório em PDF</a></p>' : '')
    + '<p style="margin:0 0 16px"><a href="' + whats + '" style="background:#25D366;color:#073b1f;text-decoration:none;padding:11px 18px;border-radius:6px;font-weight:bold;font-size:13px">Falar com a equipe no WhatsApp</a></p>'
    + '<p style="color:#7b8a96;font-size:11px">Este diagnóstico é orientativo e não substitui a análise da Vigilância Sanitária local. Se você não solicitou este relatório, ignore esta mensagem.</p>'
    + '</div>';

  var opcoes = {
    to: dados.email,
    subject: 'Seu diagnóstico da RDC 1.002/2025 — ' + dados.nome_servico,
    htmlBody: html
  };
  if (relatorio && relatorio.pdfId) {
    try { opcoes.attachments = [DriveApp.getFileById(relatorio.pdfId).getBlob()]; } catch (e) {}
  }
  MailApp.sendEmail(opcoes);
  return true;
}

function linhaEmail(rotulo, valor, permitirHtml) {
  var conteudo = permitirHtml ? valor : escapeHtml(valor);
  return '<tr>'
    + '<td style="padding:5px 10px 5px 0;border-bottom:1px solid #eef2f4;color:#5b6b7a;font-size:12px;white-space:nowrap;vertical-align:top">' + escapeHtml(rotulo) + '</td>'
    + '<td style="padding:5px 0;border-bottom:1px solid #eef2f4;font-size:13px">' + conteudo + '</td>'
    + '</tr>';
}

// ============================================================
// PÁGINAS HTML DE RESPOSTA
// ============================================================

function paginaResultado(dados, resultado, protocolo, relatorio, pdfErro, emailLead) {
  var cor = resultado.cor;
  var top = resultado.falhas.slice(0, 6);
  var listaTop = '';
  if (top.length === 0) {
    listaTop = '<p style="color:#1F7A3D;font-size:13px;margin:0">Nenhuma não conformidade crítica ou alta foi identificada nas respostas.</p>';
  } else {
    listaTop = '<ul style="margin:0;padding-left:18px;font-size:13px;line-height:1.6">';
    for (var i = 0; i < top.length; i++) {
      var f = top[i];
      listaTop += '<li style="margin-bottom:6px"><strong>' + escapeHtml(f.titulo) + '</strong> — '
        + '<span style="color:' + (f.prioridade === 'Crítica' ? '#B93A2B' : '#A66A12') + ';font-weight:700">' + escapeHtml(f.prioridade) + '</span>'
        + ' <span style="color:#7b8a96;font-size:11px">(' + escapeHtml(f.artigo) + ')</span></li>';
    }
    listaTop += '</ul>';
  }

  var whatsTexto = 'Olá, sou ' + dados.nome_servico + ', respondi o diagnóstico gratuito de Odonto (código ' + protocolo + '). Pode me enviar o relatório por aqui?';
  var whatsLink = 'https://wa.me/' + CONFIG.WHATSAPP + '?text=' + encodeURIComponent(whatsTexto);

  var botoes = '';
  if (relatorio && relatorio.pdfUrl) {
    botoes += '<a href="' + relatorio.pdfUrl + '" target="_blank" rel="noopener" style="display:block;background:#1F7A3D;color:#fff;text-decoration:none;padding:14px 18px;border-radius:9px;font-weight:700;font-size:14px;margin:0 0 10px">Abrir meu relatório em PDF</a>';
    botoes += '<a href="' + relatorio.pdfDownload + '" target="_blank" rel="noopener" style="display:block;background:#fff;color:#1F7A3D;text-decoration:none;padding:12px 18px;border-radius:9px;font-weight:700;font-size:13px;border:1.5px solid #1F7A3D;margin:0 0 10px">Baixar o PDF</a>';
  } else {
    botoes += '<div style="background:#FBEDEA;border:1px solid #f0c9c1;border-radius:8px;padding:12px;font-size:12.5px;color:#8a2f22;margin:0 0 10px">O PDF não pôde ser gerado automaticamente nesta tentativa. Sua equipe recebeu o diagnóstico e pode enviar o relatório pelo WhatsApp.</div>';
  }
  botoes += '<a href="' + whatsLink + '" target="_blank" rel="noopener" style="display:block;background:#25D366;color:#073b1f;text-decoration:none;padding:14px 18px;border-radius:9px;font-weight:700;font-size:14px;margin:0 0 10px">Falar com um especialista no WhatsApp</a>';

  var emailMsg = emailLead
    ? '<p style="font-size:11.5px;color:#7b8a96;margin:10px 0 0">Também enviamos uma cópia para ' + escapeHtml(dados.email) + '.</p>'
    : '';

  return '<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
    + '<title>Seu diagnóstico — RDC 1.002/2025</title>'
    + '<style>'
    + 'body{margin:0;background:#F6F8F7;font-family:Arial,-apple-system,Segoe UI,sans-serif;color:#213547;line-height:1.6}'
    + '.wrap{max-width:620px;margin:0 auto;padding:24px 14px 40px}'
    + '.card{background:#fff;border-radius:16px;box-shadow:0 14px 40px rgba(15,38,55,.12);overflow:hidden}'
    + '.hero{background:linear-gradient(135deg,#0F2637,#1a3a52);color:#fff;padding:28px 24px;text-align:center}'
    + '.hero h1{font-size:20px;margin:0 0 4px;line-height:1.25}'
    + '.hero p{font-size:12px;color:rgba(255,255,255,.65);margin:0}'
    + '.body{padding:22px 24px}'
    + '.score{width:98px;height:98px;border-radius:50%;border:7px solid ' + cor + ';display:flex;flex-direction:column;align-items:center;justify-content:center;margin:0 auto 10px;color:' + cor + '}'
    + '.score strong{font-size:30px;line-height:1;font-weight:800}'
    + '.score span{font-size:10px;color:#7b8a96;margin-top:2px}'
    + '.badge{display:inline-block;background:' + cor + ';color:#fff;font-size:11px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;border-radius:99px;padding:5px 12px;margin-bottom:14px}'
    + 'h2{font-size:14px;color:#0F2637;margin:20px 0 7px}'
    + 'p{font-size:13px;margin:0 0 10px}'
    + '.meta{font-size:11px;color:#7b8a96;text-align:center;margin:0 0 14px}'
    + '.footer{padding:16px 24px 22px;font-size:10.5px;color:#8a99a5;border-top:1px solid #eef2f4;line-height:1.5}'
    + '.footer a{color:#8a99a5}'
    + '</style></head><body><div class="wrap"><div class="card">'
    + '<div class="hero"><h1>Diagnóstico concluído</h1><p>' + escapeHtml(dados.nome_servico) + ' · ' + escapeHtml(dados.cidade) + '</p></div>'
    + '<div class="body">'
    + '<div style="text-align:center"><div class="score"><strong>' + resultado.score + '</strong><span>de 100</span></div>'
    + '<div class="badge">Risco ' + escapeHtml(resultado.nivel) + '</div></div>'
    + '<p style="text-align:center;font-size:12px;color:#5b6b7a">' + resultado.criticas + ' não conformidade(s) crítica(s) · ' + resultado.falhas.length + ' ponto(s) de atenção</p>'
    + '<p class="meta">Código do relatório: <strong>' + escapeHtml(protocolo) + '</strong> · ' + formatarData(new Date()) + '</p>'
    + '<p style="text-align:center;font-size:13px">Nossa equipe vai revisar as respostas e enviar o <strong>relatório completo ' + CONFIG.PRAZO_ENVIO + '</strong> pelo WhatsApp informado. Guarde o código acima e cite ao falar com a gente.</p>'
    + '<h2>O que priorizar agora</h2>'
    + listaTop
    + '<h2>Seu relatório completo</h2>'
    + botoes
    + emailMsg
    + '<p style="font-size:11px;color:#7b8a96;margin-top:14px">Guarde o protocolo. Ele identifica este diagnóstico no atendimento.</p>'
    + '</div>'
    + '<div class="footer">' + escapeHtml(CONFIG.NOME_EMPRESA) + ' · Diagnóstico orientativo, baseado na RDC ANVISA nº 1.002/2025. Não substitui a análise da Vigilância Sanitária local. <a href="' + CONFIG.SITE_URL + '">Voltar ao site</a></div>'
    + '</div></div></body></html>';
}

function paginaErro(err) {
  return '<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
    + '<title>Não foi possível gerar o diagnóstico</title>'
    + '<style>body{margin:0;background:#F6F8F7;font-family:Arial,sans-serif;color:#213547;padding:40px 18px;text-align:center}'
    + '.card{max-width:520px;margin:0 auto;background:#fff;border-radius:14px;padding:28px;box-shadow:0 12px 36px rgba(15,38,55,.12)}'
    + 'h1{font-size:20px;color:#0F2637;margin:0 0 8px}p{font-size:13.5px;color:#5b6b7a;line-height:1.6}'
    + 'a{display:inline-block;background:#25D366;color:#073b1f;text-decoration:none;padding:12px 18px;border-radius:8px;font-weight:700;margin-top:10px}'
    + '</style></head><body><div class="card">'
    + '<h1>Não foi possível gerar o diagnóstico agora</h1>'
    + '<p>O formulário chegou, mas o relatório não pôde ser montado nesta tentativa. Fale com a equipe pelo WhatsApp para receber o diagnóstico manualmente.</p>'
    + '<a href="https://wa.me/' + CONFIG.WHATSAPP + '?text=' + encodeURIComponent('Olá! Tentei fazer o diagnóstico da RDC 1.002/2025 e o relatório não foi gerado. Podem me ajudar?') + '">Falar no WhatsApp</a>'
    + '</div></body></html>';
}

// ============================================================
// UTILITÁRIOS
// ============================================================

function limparTexto(v, max) {
  var s = String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  if (max && s.length > max) s = s.slice(0, max);
  return s;
}

function normalizarTelefone(t) {
  var d = String(t || '').replace(/\D/g, '');
  if (d.length === 10 || d.length === 11) d = '55' + d;
  if (d.length > 13) d = d.slice(0, 13);
  return d;
}

function formatarWhatsapp(d) {
  var s = String(d || '');
  if (s.indexOf('55') === 0) s = s.slice(2);
  if (s.length === 11) return '(' + s.slice(0, 2) + ') ' + s.slice(2, 7) + '-' + s.slice(7);
  if (s.length === 10) return '(' + s.slice(0, 2) + ') ' + s.slice(2, 6) + '-' + s.slice(6);
  return d;
}

function formatarData(d) {
  return Utilities.formatDate(d, 'America/Sao_Paulo', "dd/MM/yyyy 'às' HH:mm");
}

function diasAposPrazo() {
  var prazo = new Date(CONFIG.PRAZO_RDC);
  var diff = Math.ceil((new Date().getTime() - prazo.getTime()) / 86400000);
  return diff > 0 ? diff : 0;
}

function validarEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(email || ''));
}

function sanitizarPlanilha(v) {
  var s = String(v == null ? '' : v);
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return s;
}

function escapeHtml(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

// ============================================================
// SETUP E TESTE
// ============================================================

/**
 * Execute uma vez no editor do Apps Script.
 * Cria a pasta no Drive e a planilha de leads, e grava os IDs
 * nas propriedades do script.
 */
function setup() {
  var pasta = obterPasta();
  var ss = obterPlanilha();
  Logger.log('Pasta de relatórios: ' + pasta.getUrl());
  Logger.log('Planilha de leads: ' + ss.getUrl());
  Logger.log('Propriedades: ' + JSON.stringify(PropertiesService.getScriptProperties().getProperties()));
}

/**
 * Teste rápido no editor: gera um relatório de exemplo SEM enviar e-mail.
 * Útil para validar a formatação do PDF antes de conectar o formulário.
 */
function testeRapido() {
  var p = {
    nome_servico: 'Clínica Exemplo Odontologia',
    cidade: 'Ribeirão Preto / SP',
    tipo_servico: 'clinica',
    num_consultorios: '3',
    sedacao: 'nao',
    licenciado_antes: 'sim',
    visita_visa: 'sim_notificacao',
    autoavaliacao: 'muitas_pendencias',
    whatsapp: '(16) 99999-9999',
    email: 'teste@exemplo.com',
    origem: 'teste-editor',
    pagina: 'editor',
    q1: 'sim',
    q2: 'so_rt',
    q3: 'em_analise',
    q4: 'parcial',
    q5: 'parcial',
    q6: 'nao',
    q7: 'parcial',
    q8: 'nao',
    q9: 'parcial',
    q10: 'nao',
    q11: 'um',
    q12: 'parcial',
    q13: 'nao',
    q14: 'parcial',
    q15: 'nao',
    q16: 'parcial',
    q17: 'nao',
    q18: 'parcial',
    q19: 'nao',
    q20: 'parcial',
    q21: 'nao',
    q22: 'nao_possui',
    q23: 'na',
    q24: 'na',
    q25: 'parcial'
  };
  var dados = montarDados(p);
  var brutas = extrairRespostas(p);
  var respostas = avaliarRespostas(brutas);
  var resultado = avaliar(respostas);
  var protocolo = validarCodigo(p.codigo) || gerarProtocolo();
    var ref = calcularRef(resultado);
  var relatorio = gerarRelatorio(dados, respostas, resultado, protocolo);
  Logger.log('Score: ' + resultado.score + ' | Nível: ' + resultado.nivel + ' | Críticas: ' + resultado.criticas);
  Logger.log('PDF: ' + relatorio.pdfUrl);
  Logger.log('Doc: ' + relatorio.docUrl);
}
