#!/usr/bin/env node
/* Suíte de regressão do Finanças Casa e Negócio (auditoria v34 → v35).
   Uso: node testes/testar.mjs   (a partir de financas-app/)
   Sem dependências. Falha = código de saída 1. */
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const aqui = dirname(fileURLToPath(import.meta.url));
const comPublico = join(aqui, "..", "publico");
const base = existsSync(join(comPublico, "index.html")) ? comPublico : join(aqui, "..");
const ler = f => readFileSync(join(base, f), "utf8");
let ok = 0, falhas = [];
const check = (nome, cond) => { if (cond) ok++; else falhas.push(nome); };

const index = ler("index.html"), sw = ler("sw.js");

// 1. Sintaxe de todos os scripts inline + service worker
const scripts = [...index.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
check("há scripts inline", scripts.length >= 3);
scripts.forEach((s, i) => {
  try { new vm.Script(s); ok++; } catch (e) { falhas.push(`sintaxe script ${i}: ${e.message}`); }
});
try { new vm.Script(sw); ok++; } catch (e) { falhas.push("sintaxe sw.js: " + e.message); }

// 2. Versão do app == cache do service worker (anti versão presa)
const versao = (index.match(/APP_VERSAO="([^"]+)"/) || [])[1];
const cache = (sw.match(/CACHE = "([^"]+)"/) || [])[1];
check("versão presente", !!versao);
check("versão == cache sw", versao === cache);
check("sw network-first em páginas", sw.includes("Network-first"));

// 3. Invariantes de segurança/confiabilidade que já quebraram antes
const invariantes = [
  ["quarentena de fila órfã", "syncQuarentenaAutomatica"],
  ["contador servidor x aparelho", "syncConferirContagem"],
  ["reparo pull completo", "syncReparoManual"],
  ["isolamento por conta", "contaDonaLocal"],
  ["convite por e-mail", "aceitar_convite"],
  ["aparelhos conectados", "aparelhosHTML"],
  ["biometria/PIN", "bloqueioOferecer"],
  ["limpar aparelho com backup", "syncBackupLimpezaBaixado"],
  ["cofre IndexedDB", "cofreGravar"],
  ["restaurar cópia com hash", "cofreRestaurar"],
  ["integridade local", "verificarIntegridadeLocal"],
  ["diagnóstico de suporte", "diagnosticoSuporte"],
  ["registro de erros", "registrarErroLocal"],
  ["arquivar perfil 30 dias", "processarExclusoesPerfilPendentes"],
  ["resolver duplicado", "Resolver duplicado"],
];
invariantes.forEach(([nome, trecho]) => check("invariante: " + nome, index.includes(trecho)));

// 4. Diagnóstico de suporte não pode vazar identidade/valores
const diag = index.slice(index.indexOf("function diagnosticoSuporte"), index.indexOf("async function copiarDiagnosticoSuporte"));
check("diagnóstico sem e-mail do usuário", !diag.includes("usuario.email"));
check("diagnóstico sem descrições", !diag.includes("descricao"));
check("diagnóstico sem tokens", !/access_token|refresh_token/.test(diag));

// 5. Limpar aparelho também limpa o cofre (cópia não ressuscita)
const limpar = index.slice(index.indexOf("async function executarLimparAparelho"), index.indexOf("function formExcluirDados"));
check("limpar aparelho limpa cofre", limpar.includes('loja.delete("atual")'));

// 6. Páginas de divulgação: links internos existem, imagem sempre com link
const paginas = readdirSync(base).filter(f => f.endsWith(".html"));
for (const pag of paginas) {
  const html = ler(pag);
  for (const m of html.matchAll(/href="([^"#]+)"/g)) {
    const href = m[1];
    if (/^(https?:|mailto:|tel:|javascript:)/.test(href)) continue;
    const alvo = href.split("?")[0];
    if (alvo) check(`${pag}: link ${alvo} existe`, existsSync(join(base, alvo)));
  }
  const semLink = [...html.matchAll(/<img[^>]*>/g)].filter(m => {
    const antes = html.slice(Math.max(0, m.index - 300), m.index);
    return !/<a [^>]*>\s*$/.test(antes) && !antes.includes("<a ");
  });
  // regra estrita só nas páginas de divulgação (app tem ícones internos)
  if (pag !== "index.html") check(`${pag}: nenhuma imagem fora de link`, semLink.length === 0);
  check(`${pag}: sem nome provisório`, !html.includes("Finanças Claras"));
}

// 7. Sem segredo óbvio no código publicado
check("sem chave service_role (só menção em comentário)", !/service_role["']?\s*[:=]\s*["'][A-Za-z0-9._-]{20,}/.test(index));
check("sem chave privada", !/-----BEGIN (RSA |EC )?PRIVATE KEY-----/.test(index));

// 8. Ferramentas v37: performance, acessibilidade, segurança, SEO/social
check("busca com debounce (sem render por tecla)", index.includes("buscaDebounce()") && !index.includes('oninput="busca=this.value;render(true)"'));
check("relatórios busca/valor com debounce", index.includes("relSetDebounce('busca'") && index.includes("relSetDebounce('valor'"));
check("datas com rótulo acessível", (index.match(/aria-label="Data (inicial|final)/g) || []).length >= 4);
check("h1 acessível presente", index.includes('<h1 class="sr-only">'));
check("contraste botão tema escuro (--on-accent)", index.includes("--on-accent:#06231f") && index.includes("color:var(--on-accent,#fff)"));
check("sem transbordo datas 360px (minmax)", index.includes("grid-template-columns:minmax(0,1fr) minmax(0,1fr)"));
check("alvos do mês >= 44px", index.includes(".mesnav button{min-width:44px"));
check("referrer policy", index.includes('name="referrer" content="strict-origin-when-cross-origin"'));
check("preconnect Supabase", index.includes('rel="preconnect" href="https://udypjodxprkhfqdfmedm.supabase.co"'));
check("og/twitter no app", index.includes('property="og:image"') && index.includes('name="twitter:card"'));
for (const pag of ["divulgacao.html","funcoes.html","demonstracao.html","duvidas.html","acesso.html"]) {
  const html = ler(pag);
  check(`${pag}: canonical absoluto`, html.includes('rel="canonical" href="https://giltonvasconcelos.github.io/app-financas/'));
  check(`${pag}: og:image PNG absoluto`, html.includes('property="og:image" content="https://giltonvasconcelos.github.io/app-financas/icons/icon-512.png"'));
}
check("landing com dados estruturados", ler("divulgacao.html").includes("application/ld+json"));
check("robots.txt presente", existsSync(join(base, "robots.txt")));
check("sitemap.xml presente", existsSync(join(base, "sitemap.xml")));
check("sem rastreador de terceiros", !/gtag|google-analytics|plausible|umami|sentry/i.test(index));

// 9. Painel do administrador + suporte (v38): só dono, sem finanças de cliente
check("painel admin presente", index.includes("function adminHTML()") && index.includes("Painel do administrador"));
check("painel só para conta dona", index.includes('function adminHTML(){\n  if(!contaDono())return "";'));
const admin = index.slice(index.indexOf("function adminHTML()"), index.indexOf("/* Suporte do cliente"));
check("painel sem saldo/lançamento de cliente", !/\.saldo|transacoes|\.descricao|orcamentos|cartaoNome|contaNome/i.test(admin));
check("admin usa RPCs auditadas", ["admin_resumo","admin_conta_detalhe","admin_definir_plano",
  "admin_definir_limite_aparelhos","admin_revogar_aparelho","admin_suporte_listar",
  "admin_suporte_atualizar","admin_auditoria_listar"].every(r => index.includes(r)));
check("ações admin exigem motivo", index.includes("function adminMotivo(") &&
  (index.match(/adminMotivo\(/g) || []).length >= 5);
check("suporte do cliente com diagnóstico sanitizado", index.includes("function enviarSuporte()") &&
  index.includes("p_diagnostico:incluir?diagnosticoSuporte():null"));
check("diagnóstico usa versão atual", index.includes('versao:"' + versao + '"'));
// 10. Layout admin v39: header opaco e sem FAB sobre a busca
check("header fixo sem respiro transparente", index.includes(".profile-bar{position:sticky;top:0;") && index.includes("box-shadow:0 0 0 16px var(--bg)"));
check("painel admin com respiro do header", index.includes('class="card admin-card"') && index.includes(".admin-card{scroll-margin-top:92px}"));
check("FAB escondido no painel admin", index.includes('view==="entrada"&&contaDono()') && index.includes("if(esconderFab)fecharFabMenu()"));

// 11. Resumo PC v40: fluxo sem sobrepor, eixo com margem, menu sem quebra, largura PC
check("fluxo altura automática", index.includes(".barras{display:flex;align-items:stretch;gap:18px;padding-top:14px}") && !index.includes("height:190px"));
check("barra com teto no PC", index.includes("max-width:132px"));
check("gráfico saldo margem do eixo e card", index.includes("PADX=32") && index.includes("📈 Saldo dia a dia"));
check("menu rótulos curtos sem quebra", index.includes('["orcamentos","🎯","Orçamentos"]') && index.includes("white-space:nowrap"));
check("conteúdo PC largo e centrado", index.includes("max-width:960px") && index.includes("100vw - 1236px"));

// 12. Contador por perfil v41: local/sem acesso fora dos totais comparáveis
check("contador classifica perfis", index.includes("function syncClassificarPerfilContagem") &&
  ["compartilhado","sincronizado","local","sem-acesso"].every(k=>index.includes('classe="'+k+'"')||index.includes('classe:"'+k+'"')));
check("contador busca perfis acessíveis no servidor", index.includes("perfis_financeiros?select=id,nome,dono_id,extra"));
check("contador conta por perfil_id", index.includes("&perfil_id=eq."));
check("totais só comparáveis", index.includes("const comparaveis=perfis.filter(p=>p.comparavel)"));
check("explica convidada vê só compartilhado", index.includes("somente o perfil compartilhado com ela"));
check("divergência comparável tem ação", index.includes("Recolocar este perfil na fila"));
check("categorias fora nomeadas", index.includes("foraCategorias") && index.includes("explicam o aparelho ter mais categorias"));


// 13. Limpeza segura de categorias sem uso (v42)
check("limpeza categorias presente", index.includes("function formLimpezaCategorias()") && index.includes("Limpar categorias sem uso (todos os perfis)"));
check("limpeza lista por perfil com classe do contador", index.includes("function limpezaCategoriasAnalise()") && index.includes("fora da comparação do contador"));
check("limpeza só zero uso (lançamento/orçamento/subcategoria)", index.includes("if(i.uso.tx||i.uso.orc)return;") && index.includes("subs.every(x=>x.elegivel)"));
check("limpeza bloqueia leitor", index.includes('papel==="leitor"') && index.includes("limpeza bloqueada aqui"));
check("limpeza arquivar ou excluir", index.includes("aplicarLimpezaCategorias('arquivar')") && index.includes("aplicarLimpezaCategorias('excluir')"));
check("limpeza backup automático + desfazer", index.includes("state.limpezaCategoriasBackup=") && index.includes("function desfazerLimpezaCategorias()"));
check("limpeza revalida uso ao aplicar", index.includes("Revalida na hora de aplicar"));
check("limpeza sem acesso só neste aparelho", index.includes("servidor de outra pessoa não é tocado") && index.includes('idsSo.has(f.perfilId+"|"+f.id)'));
check("contador oferece limpeza das fora", index.includes("inclui as ${foraCategorias.toLocaleString"));


// 14. Concluir principais de despesas (v42): receitas intocadas, nenhuma despesa fora
check("principais 4 despesas + 4 receitas", index.includes("Salário, Cashback, Serviços Extras, Outras Receitas") && index.includes("sem alterar valores"));
check("principal reaproveitada desarquiva (v43)", index.includes("delete atual.arquivada") && index.includes("sub com uso nunca fica escondida"));
check("mapa despesas definição Gilton 23h05", index.includes('"cartoes > fatura":["Outras Despesas",1]') && index.includes('"saude":["Saúde e Educação",0]') && index.includes('"educacao":["Saúde e Educação",0]') && index.includes('"projetos":["Outras Despesas",0]') && index.includes("Casa e Moradia, Saúde e Educação, Pessoal e Lazer e Outras Despesas"));
check("prévia árvore despesas + fora nomeadas", index.includes("arvoreDespesas") && index.includes("despesasFora") && index.includes("Nenhuma despesa ativa fora das 4 principais"));
check("categorias agrupadas principal/sub", index.includes("Despesas — principal e subcategorias") && index.includes("principal arquivada não some da tela"));
check("limpeza arquivado enfileira à mão", index.includes("arquivadosFila") && index.includes("bloqueado até restaurar"));

check("limpeza nunca pré-seleciona tudo (v43)", index.includes("NUNCA pré-selecionar tudo") && index.includes("limpezaCatsSelecao=new Set();"));
check("limpeza protege principais + trava >50", index.includes("categoria principal protegida") && index.includes('digite LIMPAR'));
check("limpeza chave perfil+id", index.includes('chave:perfilId+"|"+c.id') && index.includes("c.perfilId===snap.perfilId"));
check("principal errada reparenta pela folha (v44)", index.includes("sob principal errada = reparentar") && index.includes("CAT_REPARENT[folha]"));
check("prévia mostra principal zerada + reconcilia (v44)", index.includes("mesmo zeradas") && index.includes("classificado(s) na prévia"));
check("árvore mostra arquivada com uso (v44)", index.includes("arquivada com uso aparece (v44)"));

// 15. Conta organizada em seções recolhíveis (v45): nada removido
check("seções recolhíveis da Conta", index.includes("function contaSecao(") &&
  ["status","conta","aparelhos","admin","suporte","saude","perigo","como"].every(id=>index.includes('contaSecao("'+id+'"')));
check("resumo de estado no título da seção", index.includes("fila vazia") && index.includes("function aparelhosResumo()") && index.includes("function saudeResumo()"));
check("atenção abre seção sozinha", index.includes("atencao:atencaoSync") && index.includes('data-atencao='));
check("estado aberto salvo no aparelho", index.includes("financasContaSecoes") && index.includes("function contaSecaoToggle("));
check("suporte virou seção própria", index.includes("saudeAppHTML(false)") && index.includes('contaSecao("suporte"'));
check("zona de perigo com limpar aparelho", index.includes('classe:"perigo"') && index.includes("formLimparAparelho()"));
check("nenhuma função da Conta removida", ["syncAgora({manual:true})","syncConferirContagem()","syncReparoManual()",
  "entradaSair()","bloqueioHTML()","aparelhosHTML()","adminHTML()","suporteClienteHTML()",
  "entradaTrocaManter()","entradaConfirmarMigracao()"].every(f=>index.includes(f)));
check("PC em duas colunas, status/admin largos", index.includes(".conta-secoes{grid-template-columns:1fr 1fr") && index.includes('classe:"larga"'));
check("menu Backup próprio, sem duplicar", index.includes("function viewBackup()") &&
  index.includes('["backup","💾","Backup"]') && !index.includes("Backup e mais") &&
  (index.match(/id="backup-file"/g)||[]).length===1);
check("backup não confunde com sincronização", index.includes("Backup não é sincronização") &&
  index.includes("Cópia automática deste aparelho"));
check("cópia local só no menu Backup", (index.match(/Atualizar cópia local agora/g)||[]).length===1 &&
  index.includes("menu Backup</strong> — aqui é só o estado de saúde"));
check("ajustes em Configurações, Conta enxuta", index.includes("Ajustes deste aparelho") &&
  (index.match(/bloqueioHTML\(\)/g)||[]).length===2 &&
  (index.match(/aparenciaHTML\(\)/g)||[]).length===2 &&
  !index.includes("Conta e segurança"));
console.log(`Testes: ${ok} ok, ${falhas.length} falha(s)`);
falhas.forEach(f => console.log("  ✗ " + f));
process.exit(falhas.length ? 1 : 0);
