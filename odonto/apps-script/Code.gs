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
  MAX_TENTATIVAS_PDF: 2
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
  'pagina'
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
// GERAÇÃO DO RELATÓRIO
// ============================================================

function gerarRelatorio(dados, respostas, resultado, protocolo) {
  var titulo = 'Diagnóstico RDC 1.002/2025 — ' + dados.nome_servico.slice(0, 60) + ' — ' + protocolo;
  var doc = DocumentApp.create(titulo);
  var body = doc.getBody();

  body.setMarginTop(36);
  body.setMarginBottom(36);
  body.setMarginLeft(42);
  body.setMarginRight(42);

  var estilo = {};
  estilo[DocumentApp.Attribute.FONT_FAMILY] = 'Arial';
  estilo[DocumentApp.Attribute.FONT_SIZE] = 10;
  body.setAttributes(estilo);

  // Cabeçalho
  addParagrafo(body, CONFIG.NOME_EMPRESA.toUpperCase(), {
    tamanho: 8,
    negrito: true,
    cor: '#B98526',
    espacoDepois: 2
  });
  addParagrafo(body, 'Diagnóstico de adequação à RDC ANVISA nº 1.002/2025', {
    tamanho: 20,
    negrito: true,
    cor: '#0F2637',
    espacoDepois: 2
  });
  addParagrafo(body, 'Serviços de assistência odontológica e laboratórios de prótese dentária', {
    tamanho: 10,
    cor: '#5b6b7a',
    espacoDepois: 6
  });
  body.appendHorizontalRule();

  addParagrafo(body, 'Relatório confidencial · Protocolo ' + protocolo + ' · ' + formatarData(new Date()), {
    tamanho: 8,
    cor: '#7b8a96',
    espacoAntes: 4,
    espacoDepois: 10
  });

  // Dados do serviço
  addTituloSecao(body, 'DADOS DO SERVIÇO');
  addTabelaDados(body, [
    ['Serviço', dados.nome_servico],
    ['Cidade / UF', dados.cidade],
    ['Tipo', dados.tipo_label],
    ['Consultórios', String(dados.num_consultorios)],
    ['Sedação', dados.sedacao_label],
    ['Licença em 16/12/2025', dados.licenciado_label],
    ['Última visita da VISA', dados.visita_label],
    ['Autoavaliação', dados.auto_label]
  ]);

  // Prazo
  var dias = diasAposPrazo();
  if (dias > 0) {
    addCallout(
      body,
      'O PRAZO DE ADEQUAÇÃO VENCEU',
      'O prazo de 360 dias do art. 182 terminou em 11/12/2026. Já se passaram ' + dias + ' dia(s). ' +
      'Quem não estava regularizado em 16/12/2025 é tratado como estabelecimento novo e precisa cumprir a norma na íntegra. ' +
      'A fiscalização pode cobrar os itens a qualquer momento.',
      '#FBF3E4'
    );
  } else {
    addCallout(
      body,
      'PRAZO DE ADEQUAÇÃO',
      'O prazo de 360 dias do art. 182 termina em 11/12/2026. Use este relatório para priorizar o que falta.',
      '#FBF3E4'
    );
  }

  // Score
  addTituloSecao(body, 'RESULTADO DO DIAGNÓSTICO');
  addTabelaScore(body, resultado);
  addParagrafo(body, resumoExecutivo(dados, resultado), {
    tamanho: 10,
    cor: '#213547',
    espacoAntes: 8,
    espacoDepois: 4
  });
  addParagrafo(body, 'Este resultado reflete as respostas fornecidas e não substitui uma inspeção sanitária presencial.', {
    tamanho: 8,
    italico: true,
    cor: '#7b8a96',
    espacoDepois: 6
  });

  // Resumo executivo
  addTituloSecao(body, 'RESUMO EXECUTIVO');
  var prioridades = resultado.falhas.filter(function (f) {
    return f.prioridade === 'Crítica' || f.prioridade === 'Alta';
  }).slice(0, 6);

  if (prioridades.length === 0) {
    addParagrafo(body, 'Nenhuma não conformidade crítica ou alta foi identificada nas respostas. Mantenha os registros e reavalie a cada 6 meses.', {
      tamanho: 10,
      cor: '#1F7A3D'
    });
  } else {
    addParagrafo(body, 'Priorize estes pontos. Eles concentram o maior risco de autuação, interdição ou comprometimento da segurança do paciente:', {
      tamanho: 10,
      espacoDepois: 4
    });
    for (var i = 0; i < prioridades.length; i++) {
      addBullet(body, prioridades[i].titulo + ' — ' + prioridades[i].prioridade + ' (' + prioridades[i].artigo + ')');
    }
  }

  // O que mudou
  addTituloSecao(body, 'O QUE MUDOU NA RDC 1.002/2025');
  addParagrafo(body, 'A norma não é uma atualização pontual. Ela reorganiza o funcionamento do serviço em torno de gestão de risco, processamento de dispositivos médicos e segurança do paciente.', {
    tamanho: 9.5,
    espacoDepois: 4
  });
  for (var m = 0; m < MUDANCAS.length; m++) {
    addBullet(body, MUDANCAS[m], { tamanho: 9.5 });
  }

  // Não conformidades
  addTituloSecao(body, 'NÃO CONFORMIDADES IDENTIFICADAS');
  if (resultado.falhas.length === 0) {
    addParagrafo(body, 'Nenhuma não conformidade foi identificada nas respostas. Isso não significa dispensa de inspeção: mantenha a SDBPF, os registros e as evidências atualizadas.', {
      tamanho: 10,
      cor: '#1F7A3D'
    });
  } else {
    addParagrafo(body, 'Foram identificados ' + resultado.falhas.length + ' ponto(s) de atenção, organizados por bloco da norma. A prioridade considera criticidade, peso do item e resposta fornecida.', {
      tamanho: 9.5,
      espacoDepois: 6
    });

    for (var s = 0; s < SECOES.length; s++) {
      var secao = SECOES[s];
      var itens = resultado.falhas.filter(function (f) { return f.secao === secao; });
      if (itens.length === 0) continue;

      addSubtitulo(body, secao);
      for (var j = 0; j < itens.length; j++) {
        addItemNaoConformidade(body, itens[j], j + 1);
      }
    }
  }

  // Conformidades
  if (resultado.conformes.length > 0) {
    addTituloSecao(body, 'PONTOS EM CONFORMIDADE');
    addParagrafo(body, 'Itens que, pelas respostas, atendem à exigência. Mantenha as evidências disponíveis para a fiscalização.', {
      tamanho: 9.5,
      espacoDepois: 4
    });
    for (var c = 0; c < resultado.conformes.length; c++) {
      addBullet(body, resultado.conformes[c].titulo + ' (' + resultado.conformes[c].artigo + ')', { tamanho: 9.5 });
    }
  }

  // Plano de ação
  addTituloSecao(body, 'PLANO DE AÇÃO — 30, 60 E 90 DIAS');
  addPlanoAcao(body, resultado);

  // Checklist
  addTituloSecao(body, 'CHECKLIST PARA A PRÓXIMA VISTORIA');
  var checklist = [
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
  ];
  for (var k = 0; k < checklist.length; k++) {
    addBullet(body, checklist[k], { tamanho: 9.5 });
  }

  // Próximos passos
  addTituloSecao(body, 'PRÓXIMOS PASSOS');
  addParagrafo(body, 'Se você quer transformar este diagnóstico em um plano de adequação executável, a Legal Sanity Brasil pode ajudar com a documentação, a SDBPF, os POPs e a preparação para a vistoria.', {
    tamanho: 10,
    espacoDepois: 4
  });
  addParagrafo(body, 'WhatsApp: ' + formatarWhatsapp(CONFIG.WHATSAPP) + ' · Site: ' + CONFIG.SITE_URL, {
    tamanho: 10,
    negrito: true,
    cor: '#1F7A3D',
    espacoDepois: 4
  });
  addParagrafo(body, 'Ao falar com a equipe, informe o protocolo ' + protocolo + '. Ele identifica este diagnóstico.', {
    tamanho: 9,
    cor: '#5b6b7a'
  });

  // Rodapé
  var footer = doc.getFooter() || doc.addFooter();
  footer.appendParagraph(CONFIG.NOME_EMPRESA + ' · Diagnóstico orientativo · ' + protocolo)
    .setFontFamily('Arial')
    .setFontSize(7.5)
    .setForegroundColor('#8a99a5');

  // Nota metodológica
  addTituloSecao(body, 'NOTA METODOLÓGICA E LIMITES');
  addParagrafo(body, 'Este relatório foi gerado automaticamente a partir das respostas do formulário. O score pondera os itens por criticidade e peso, mas não substitui a análise documental nem a inspeção presencial. A classificação de risco é orientativa. A palavra final sobre a adequação é da Vigilância Sanitária do município ou do estado e do responsável técnico do serviço.', {
    tamanho: 8.5,
    cor: '#5b6b7a',
    espacoDepois: 4
  });
  addParagrafo(body, 'Base normativa principal: RDC ANVISA nº 1.002, de 15 de dezembro de 2025, publicada no DOU de 16/12/2025. Normas complementares citadas: RDC 63/2011, RDC 222/2018, RDC 611/2022, RDC 50/2002, NR 32 e NBR 7256. Consulte sempre o texto oficial e as orientações da Anvisa.', {
    tamanho: 8,
    cor: '#7b8a96'
  });

  var docId = doc.getId();
  var docUrl = doc.getUrl();
  doc.saveAndClose();

  var pasta = obterPasta();
  var arquivoDoc = DriveApp.getFileById(docId);
  try { arquivoDoc.moveTo(pasta); } catch (e) {}

  var blob = arquivoDoc.getAs('application/pdf');
  blob.setName('Diagnostico-RDC-1002-' + protocolo + '.pdf');
  var pdf = pasta.createFile(blob);
  try {
    pdf.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (e) {
    console.error('Não foi possível tornar o PDF público: ' + (e && e.message ? e.message : e));
  }

  var docxUrl = '';
  try {
    var docxBlob = arquivoDoc.getAs('application/vnd.openxmlformats-officedocument.wordprocessingml.document')
      .setName('Diagnostico-RDC-1002-' + protocolo + '.docx');
    docxUrl = pasta.createFile(docxBlob).getUrl();
  } catch (e) { console.error('DOCX não gerado: ' + e); }
  return {
    docId: docId,
    docUrl: docUrl,
    docxUrl: docxUrl,
    pdfId: pdf.getId(),
    pdfUrl: pdf.getUrl(),
    pdfDownload: 'https://drive.google.com/uc?export=download&id=' + pdf.getId()
  };
}

function addTabelaDados(body, pares) {
  var dados = [];
  for (var i = 0; i < pares.length; i++) dados.push([pares[i][0], pares[i][1]]);
  var table = body.appendTable(dados);
  table.setBorderWidth(1);
  table.setBorderColor('#dfe5e8');
  for (var r = 0; r < dados.length; r++) {
    var c0 = table.getCell(r, 0);
    var c1 = table.getCell(r, 1);
    c0.setBackgroundColor('#F2F6F8').setFontSize(9).setBold(true).setForegroundColor('#0F2637');
    c1.setFontSize(9.5).setForegroundColor('#213547');
    c0.setPaddingTop(3).setPaddingBottom(3).setPaddingLeft(6).setPaddingRight(6);
    c1.setPaddingTop(3).setPaddingBottom(3).setPaddingLeft(6).setPaddingRight(6);
  }
}

function addTabelaScore(body, resultado) {
  var dados = [
    ['Score de conformidade', resultado.score + '/100'],
    ['Nível de risco sanitário', resultado.nivel],
    ['Não conformidades críticas', String(resultado.criticas)],
    ['Itens avaliados', String(resultado.avaliados)]
  ];
  var table = body.appendTable(dados);
  table.setBorderWidth(1);
  table.setBorderColor('#dfe5e8');
  for (var i = 0; i < dados.length; i++) {
    var c0 = table.getCell(i, 0);
    var c1 = table.getCell(i, 1);
    c0.setBackgroundColor('#F2F6F8').setFontSize(9.5).setBold(true).setForegroundColor('#0F2637');
    c1.setFontSize(12).setBold(true).setForegroundColor(i === 1 ? resultado.cor : '#0F2637');
    c0.setPaddingTop(5).setPaddingBottom(5).setPaddingLeft(7).setPaddingRight(7);
    c1.setPaddingTop(5).setPaddingBottom(5).setPaddingLeft(7).setPaddingRight(7);
  }
}

function addItemNaoConformidade(body, item, numero) {
  var titulo = numero + '. ' + item.titulo + ' — ' + item.prioridade;
  var p = body.appendParagraph(titulo);
  p.setFontFamily('Arial').setFontSize(10.5).setBold(true).setForegroundColor('#0F2637');
  p.setSpacingBefore(8).setSpacingAfter(2);

  addParagrafo(body, 'Sua resposta: ' + item.resposta, {
    tamanho: 9,
    italico: true,
    cor: '#5b6b7a',
    espacoDepois: 2
  });
  if (item.incerto) {
    addParagrafo(body, 'Atenção: a resposta "não sei" foi tratada como pendência. Confirme a informação antes de considerar o item resolvido.', {
      tamanho: 8.5,
      cor: '#A66A12',
      espacoDepois: 2
    });
  }
  addParagrafo(body, 'Por que importa: ' + item.porque, {
    tamanho: 9.2,
    espacoDepois: 2
  });
  addParagrafo(body, 'O que fazer: ' + item.recomendacao, {
    tamanho: 9.2,
    espacoDepois: 1
  });
  addParagrafo(body, 'Base: ' + item.artigo, {
    tamanho: 8,
    cor: '#7b8a96',
    espacoDepois: 4
  });
}

function addPlanoAcao(body, resultado) {
  var criticos = resultado.falhas.filter(function (f) { return f.prioridade === 'Crítica'; });
  var altos = resultado.falhas.filter(function (f) { return f.prioridade === 'Alta'; });
  var medios = resultado.falhas.filter(function (f) { return f.prioridade === 'Média' || f.prioridade === 'Baixa'; });

  var horizontes = [
    { titulo: '0 a 30 dias — conter o risco', itens: criticos },
    { titulo: '31 a 60 dias — organizar a operação', itens: altos },
    { titulo: '61 a 90 dias — consolidar e documentar', itens: medios }
  ];

  for (var h = 0; h < horizontes.length; h++) {
    addSubtitulo(body, horizontes[h].titulo);
    if (horizontes[h].itens.length === 0) {
      addParagrafo(body, 'Nenhuma pendência identificada neste horizonte pelas respostas.', {
        tamanho: 9,
        cor: '#5b6b7a',
        espacoDepois: 2
      });
    } else {
      for (var i = 0; i < horizontes[h].itens.length; i++) {
        addBullet(body, horizontes[h].itens[i].titulo + ' — ' + horizontes[h].itens[i].recomendacao, { tamanho: 9 });
      }
    }
  }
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
// AJUDANTES DE DOCUMENTO
// ============================================================

function addParagrafo(body, texto, opts) {
  opts = opts || {};
  var p = body.appendParagraph(texto);
  p.setFontFamily('Arial');
  p.setFontSize(opts.tamanho || 10);
  if (opts.cor) p.setForegroundColor(opts.cor);
  if (opts.negrito) p.setBold(true);
  if (opts.italico) p.setItalic(true);
  if (opts.fundo) p.setBackgroundColor(opts.fundo);
  if (opts.espacoAntes != null) p.setSpacingBefore(opts.espacoAntes);
  if (opts.espacoDepois != null) p.setSpacingAfter(opts.espacoDepois);
  if (opts.alinhamento) p.setAlignment(opts.alinhamento);
  return p;
}

function addTituloSecao(body, texto) {
  var p = body.appendParagraph(texto);
  p.setFontFamily('Arial');
  p.setFontSize(11.5);
  p.setBold(true);
  p.setForegroundColor('#FFFFFF');
  p.setBackgroundColor('#0F2637');
  p.setSpacingBefore(14);
  p.setSpacingAfter(7);
  return p;
}

function addSubtitulo(body, texto) {
  var p = body.appendParagraph(texto);
  p.setFontFamily('Arial');
  p.setFontSize(10.5);
  p.setBold(true);
  p.setForegroundColor('#B98526');
  p.setSpacingBefore(8);
  p.setSpacingAfter(2);
  return p;
}

function addBullet(body, texto, opts) {
  opts = opts || {};
  var li = body.appendListItem(texto);
  li.setGlyphType(DocumentApp.GlyphType.BULLET);
  li.setFontFamily('Arial');
  li.setFontSize(opts.tamanho || 9.5);
  li.setForegroundColor(opts.cor || '#213547');
  li.setSpacingAfter(1.5);
  return li;
}

function addCallout(body, titulo, texto, fundo) {
  var table = body.appendTable([['']]);
  table.setBorderWidth(0);
  var cell = table.getCell(0, 0);
  cell.setBackgroundColor(fundo || '#FBF3E4');
  cell.setPaddingTop(8).setPaddingBottom(8).setPaddingLeft(10).setPaddingRight(10);

  var p1 = cell.getChild(0).asParagraph();
  p1.setText(titulo);
  p1.setFontFamily('Arial').setFontSize(9.5).setBold(true).setForegroundColor('#7a5a1e');
  p1.setSpacingAfter(2);

  var p2 = cell.appendParagraph(texto);
  p2.setFontFamily('Arial').setFontSize(9).setForegroundColor('#5d4a28');
  p2.setSpacingAfter(0);

  var spacer = body.appendParagraph('');
  spacer.setFontSize(2);
  spacer.setSpacingAfter(2);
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
  }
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
    relatorio ? relatorio.pdfUrl : ('ERRO: ' + pdfErro),
    relatorio ? relatorio.docUrl : '',
    relatorio ? (relatorio.docxUrl || '') : '',
    dados.origem,
    dados.pagina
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
    + linhaEmail('Cidade', dados.cidade)
    + linhaEmail('Tipo', dados.tipo_label)
    + linhaEmail('Consultórios', String(dados.num_consultorios))
    + linhaEmail('Sedação', dados.sedacao_label)
    + linhaEmail('Licença em 16/12/2025', dados.licenciado_label)
    + linhaEmail('Visita da VISA', dados.visita_label)
    + linhaEmail('WhatsApp', '<a href="' + whatsLink + '">' + escapeHtml(dados.whatsapp_original) + '</a>', true)
    + linhaEmail('E-mail', dados.email || 'não informado')
    + linhaEmail('Ref', ref || '-')
    + linhaEmail('Código', protocolo)
    + linhaEmail('Prazo de envio ao lead', CONFIG.PRAZO_ENVIO)
    + linhaEmail('Score', resultado.score + '/100 · ' + resultado.nivel)
    + linhaEmail('Críticas', String(resultado.criticas))
    + linhaEmail('Origem', dados.origem)
    + '</table>'
    + (top ? '<h3 style="color:#0F2637;font-size:14px;margin:18px 0 6px">Principais pendências</h3><ul style="font-size:13px;margin:0;padding-left:18px">' + top + '</ul>' : '')
    + (relatorio ? '<p style="margin:18px 0;font-size:13px"><a href="' + relatorio.pdfUrl + '">PDF</a> · <a href="' + relatorio.docUrl + '">Doc</a>' + (relatorio.docxUrl ? ' · <a href="' + relatorio.docxUrl + '">DOCX editável</a>' : '') + (planilhaUrl ? ' · <a href="' + planilhaUrl + '">Planilha de leads</a>' : '') + '</p>' : '<p style="color:#B93A2B;font-size:12px">O PDF não foi gerado. Verifique o log do Apps Script.</p>')
    + '<p style="color:#7b8a96;font-size:11px;margin-top:18px">Mensagem automática do formulário de diagnóstico.</p>'
    + '</div>';

  var opcoes = {
    to: CONFIG.EMAIL_NOTIFICACAO,
    subject: '[Ref ' + (ref || '-') + '] Novo diagnóstico odonto ' + protocolo + ' — ' + dados.nome_servico + ' (' + dados.cidade + ') · ' + resultado.score + '/100',
    htmlBody: html
  };
  if (relatorio && relatorio.pdfId) {
    try { opcoes.attachments = [DriveApp.getFileById(relatorio.pdfId).getBlob()]; } catch (e) {}
  }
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
