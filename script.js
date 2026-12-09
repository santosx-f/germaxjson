
// GERMAX - site com banco de dados próprio (Node + SQLite). Veja banco.js e LEIA-ME-BANCO.txt
const SEGUROS=[
 ["Auto","Roubo, colisão e terceiros","Para quem tem carro, moto ou caminhonete"],
 ["Vida","Proteção para sua família","Para quem quer deixar quem ama amparado"],
 ["Residencial","Incêndio, roubo e danos","Para casa ou apartamento"],
 ["Empresarial","Estoque, prédio e responsabilidade","Para empresa, loja e escritório"],
 ["Saúde","Consultas, exames e hospital","Para você, família ou empresa"],
 ["Viagem","Médico, bagagem e cancelamento","Para viajar tranquilo"],
 ["Rural / Agro","Safra, máquinas e animais","Para produtor rural"],
 ["Fiança Locatícia","Aluguel sem fiador","Para quem vai alugar"],
 ["Bike","Roubo e danos","Para quem pedala"],
 ["Pet","Vet e emergências","Para seu cachorro ou gato"],
 ["Celular / Equipamentos","Roubo, quebra e oxidação","Para celular, notebook e câmera"],
 ["Consórcio","Carro, moto, casa e serviços","Para planejar sem juros"],
];
const ICONES={"Auto":"🚗","Vida":"❤️","Residencial":"🏠","Empresarial":"🏢","Saúde":"🩺","Viagem":"✈️","Rural / Agro":"🌾","Fiança Locatícia":"🔑","Bike":"🚲","Pet":"🐾","Celular / Equipamentos":"📱","Consórcio":"🎯"};
const $=s=>document.querySelector(s);
// ===== BANCO (servidor Node + SQLite: banco.js) =====
const API_BASE=String(window.GERMAX_API||'').replace(/\/+$/,'');
const MSG_SEM_SERVIDOR='O servidor do site não está ativo neste endereço. Inicie com "npm start" e abra http://localhost:3000 (ou configure a URL do servidor em config.js).';
async function api(rota, metodo='GET', corpo=null){
  if(location.protocol==='file:' && !API_BASE) throw new Error(MSG_SEM_SERVIDOR);
  let r;
  try{
    r = await fetch(API_BASE+'/api/'+rota, { method:metodo, credentials:'include',
      headers: corpo ? {'Content-Type':'application/json'} : {}, body: corpo ? JSON.stringify(corpo) : null });
  }catch(e){ throw new Error('Não consegui falar com o servidor. Confira sua internet e se o servidor está ligado.'); }
  let dados=null; try{ dados=await r.json(); }catch(e){}
  // 404/405/501 sem JSON = o endereço é de hospedagem só de arquivos (não roda o banco.js)
  if(dados===null && [404,405,501].includes(r.status)) throw new Error(MSG_SEM_SERVIDOR);
  if(!r.ok) throw new Error((dados&&dados.erro)||('Erro '+r.status+' no servidor. Tente novamente.'));
  if(dados===null && metodo!=='GET') throw new Error(MSG_SEM_SERVIDOR);
  return dados;
}
const dataBR=c=>{ const d=c.criado_em; return new Date(/Z|[+-]\d\d:?\d\d$/.test(d)?d:String(d).replace(' ','T')+'Z').toLocaleString('pt-BR'); };
let USUARIO=null; // quem está logado (vem do servidor; a sessão fica em cookie HttpOnly)
function usuarioAtual(){ return USUARIO; }
function ehAdmin(){ return !!(USUARIO && USUARIO.admin); }

// ===== UI: seguros =====
const grid=$('#gridSeguros'), tipo=$('#tipoSeguro');
function renderSeguros(filtro=''){
  grid.innerHTML=''; tipo.innerHTML='';
  SEGUROS.filter(([n])=>n.toLowerCase().includes(filtro.toLowerCase())).forEach(([n,c,p])=>{
    const d=document.createElement('div'); d.className='card';
    d.innerHTML=`<h3><span class="ico">${ICONES[n]||"🛡️"}</span> ${n}</h3><p><b>Cobre:</b> ${c}</p><p>${p}</p><button class="btn btn-preto" data-seguro="${n}">Cotar este</button>`;
    d.querySelector('button').onclick=()=>{tipo.value=n; document.querySelector('#cotacao').scrollIntoView({behavior:'smooth'});};
    grid.appendChild(d);
  });
  SEGUROS.forEach(([n])=>{const o=document.createElement('option');o.textContent=n;tipo.appendChild(o)});
}
renderSeguros();
$('#buscaSeguro').oninput=e=>renderSeguros(e.target.value);
$('#btnMenu').onclick=()=>$('#menu').classList.toggle('aberto');

// ===== Sessão (cookie HttpOnly no servidor) =====
function atualizarTopo(){
  const u=usuarioAtual(); const logado=!!u;
  $('#btnEntrar').classList.toggle('hidden',logado);
  $('#btnMinhaArea').classList.toggle('hidden',!logado);
  $('#btnSair').classList.toggle('hidden',!logado);
  $('#saudacao').classList.toggle('hidden',!logado);
  $('#btnAdmin').classList.toggle('hidden',!ehAdmin());
  if(logado) $('#saudacao').textContent='Olá, '+u.nome.split(' ')[0];
}
atualizarTopo();
api('eu').then(u=>{ USUARIO=u; atualizarTopo(); }).catch(()=>{});
const modal=$('#modalLogin');
$('#btnEntrar').onclick=()=>modal.classList.remove('hidden');
$('#fecharLogin').onclick=()=>modal.classList.add('hidden');
$('#abaEntrar').onclick=()=>mostrarAba('entrar'); $('#abaCriar').onclick=()=>mostrarAba('criar');
function mostrarAba(q){$('#formEntrar').classList.toggle('hidden',q!=='entrar');$('#formCriar').classList.toggle('hidden',q!=='criar');$('#abaEntrar').classList.toggle('ativa',q==='entrar');$('#abaCriar').classList.toggle('ativa',q==='criar')}
// Esqueci a senha: sem e-mail automático, a redefinição é feita pela GERMAX (admin) via WhatsApp
$('#btnEsqueci').onclick=()=>window.open('https://wa.me/5566984261760?text='+encodeURIComponent('Olá! Esqueci a senha da minha conta no site da GERMAX. Meu e-mail de cadastro é: '),'_blank');

// Criar conta -> SALVA NO BANCO
$('#formCriar').onsubmit=async e=>{
  e.preventDefault(); const f=new FormData(e.target);
  try{
    USUARIO=await api('cadastro','POST',{nome:f.get('nome'),email:f.get('email'),whatsapp:f.get('whatsapp'),senha:f.get('senha'),lembrar:$('#lembrarCriar').checked});
    $('#msgCriar').textContent='Conta criada! Você já está logado.'; atualizarTopo(); setTimeout(()=>modal.classList.add('hidden'),900);
  }catch(err){ $('#msgCriar').textContent=err.message; }
};
// Entrar -> CONFERE NO BANCO (admin incluso: a senha é verificada só no servidor)
$('#formEntrar').onsubmit=async e=>{
  e.preventDefault(); const f=new FormData(e.target);
  try{
    USUARIO=await api('login','POST',{email:f.get('email'),senha:f.get('senha'),lembrar:$('#lembrarEntrar').checked});
    $('#msgEntrar').textContent=USUARIO.admin?'Bem-vindo, administrador!':'Bem-vindo, '+USUARIO.nome.split(' ')[0]+'!'; atualizarTopo(); setTimeout(()=>modal.classList.add('hidden'),700);
  }catch(err){ $('#msgEntrar').textContent=err.message; }
};
$('#btnSair').onclick=async()=>{ try{await api('logout','POST',{});}catch(e){} USUARIO=null; atualizarTopo(); alert('Você saiu. Até logo!'); };

// Minha área -> LÊ COTAÇÕES DO BANCO
$('#btnMinhaArea').onclick=async ()=>{
  const u=usuarioAtual(); if(!u) return;
  $('#tituloArea').textContent='Minha área — '+u.nome; $('#dadosArea').textContent='E-mail: '+u.email;
  try{
    const cot=await api('cotacoes/minhas');
    $('#listaCotacoes').innerHTML=cot.length?cot.map(c=>`<div class="cotacao-item"><b>${esc(c.tipo)}</b> — ${dataBR(c)}<br>${esc(c.nome)} • ${esc(c.cidade)} • Status: <b>${esc(c.status)}</b><br>${esc(c.mensagem)}</div>`).join(''):'<p>Você ainda não tem cotações. Peça a primeira abaixo.</p>';
  }catch(err){ $('#listaCotacoes').innerHTML='<p>'+esc(err.message)+'</p>'; }
  $('#modalArea').classList.remove('hidden');
};
const esc=t=>String(t??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const STATUS=['Recebida','Em atendimento','Cotação enviada','Fechada','Cancelada'];
let ADM_DADOS=[];
$('#admStatus').innerHTML='<option value="">Todos os status</option>'+STATUS.map(x=>`<option>${x}</option>`).join('');
function admFiltrado(){
  const q=$('#admBusca').value.toLowerCase().trim(), st=$('#admStatus').value;
  return ADM_DADOS.filter(c=>(!st||(c.status||'Recebida')===st)&&(!q||[c.nome,c.whatsapp,c.tipo,c.cidade,c.usuario_email,c.email,c.mensagem].join(' ').toLowerCase().includes(q)));
}
function renderAdmin(){
  const lista=admFiltrado();
  $('#resumoAdmin').textContent=lista.length+' de '+ADM_DADOS.length+' cotação(ões) • Banco: '+'banco do servidor';
  $('#listaAdmin').innerHTML=lista.length?lista.map(c=>`<div class="cotacao-item"><b>${esc(ICONES[c.tipo]||'')} ${esc(c.tipo)}</b> — ${dataBR(c)}<br>${esc(c.nome)} • <a target="_blank" rel="noopener" href="https://wa.me/55${esc(String(c.whatsapp).replace(/\D/g,''))}">${esc(c.whatsapp)}</a> • ${esc(c.cidade)}<br>Conta: ${esc(c.usuario_email||c.email||'sem login')}<br>${esc(c.mensagem)}<div class="adm-status">Status: <select class="admSt" data-id="${esc(c.id)}">${STATUS.map(x=>`<option ${x===(c.status||'Recebida')?'selected':''}>${x}</option>`).join('')}</select></div></div>`).join(''):'<p>Nenhuma cotação encontrada.</p>';
  document.querySelectorAll('.admSt').forEach(sel=>sel.onchange=async()=>{
    try{ await api('admin/cotacoes/'+encodeURIComponent(sel.dataset.id),'PATCH',{status:sel.value}); const c=ADM_DADOS.find(x=>String(x.id)===sel.dataset.id); if(c)c.status=sel.value; sel.classList.add('salvo'); setTimeout(()=>sel.classList.remove('salvo'),900); }
    catch(err){ console.error(err); alert(err.message); }
  });
}
$('#btnAdmin').onclick=async ()=>{
  if(!ehAdmin()) return;
  $('#modalAdmin').classList.remove('hidden');
  $('#listaAdmin').innerHTML='<p>Carregando...</p>';
  try{ ADM_DADOS=await api('admin/cotacoes'); renderAdmin(); }
  catch(err){ console.error(err); $('#listaAdmin').innerHTML='<p>'+esc(err.message)+'</p>'; }
};
$('#admBusca').oninput=renderAdmin; $('#admStatus').onchange=renderAdmin;
$('#admCsv').onclick=()=>{
  const q=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
  const linhas=[['Data','Nome','WhatsApp','Seguro','Cidade','Conta','Status','Mensagem']].concat(admFiltrado().map(c=>[dataBR(c),c.nome,c.whatsapp,c.tipo,c.cidade,c.usuario_email||c.email||'',c.status||'Recebida',c.mensagem||'']));
  const blob=new Blob(['﻿'+linhas.map(l=>l.map(q).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'});
  const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download='cotacoes-germax.csv'; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),1500);
};
$('#fecharAdmin').onclick=()=>$('#modalAdmin').classList.add('hidden');
$('#fecharArea').onclick=()=>$('#modalArea').classList.add('hidden');
$('#btnNovaCotacao').onclick=()=>{$('#modalArea').classList.add('hidden')};

// Cotação -> SALVA NO BANCO
$('#formCotacao').onsubmit=async e=>{
  e.preventDefault(); const f=new FormData(e.target); const u=usuarioAtual();
  const cot={nome:f.get('nome'),whatsapp:f.get('whatsapp'),tipo:f.get('tipo'),cidade:f.get('cidade'),mensagem:f.get('mensagem'),email:u?u.email:''};
  try{
    await api('cotacoes','POST',{nome:cot.nome,whatsapp:cot.whatsapp,tipo:cot.tipo,cidade:cot.cidade,mensagem:cot.mensagem});
    $('#msgCotacao').textContent='Cotação salva no banco! A GERMAX vai te chamar no WhatsApp.';
    const txt=`Olá! Quero uma cotação da GERMAX.%0A%0ANome: ${cot.nome}%0AWhatsApp: ${cot.whatsapp}%0ASeguro: ${cot.tipo}%0ACidade: ${cot.cidade}%0AMensagem: ${cot.mensagem}`;
    const btn=$('#btnWhatsCotacao'); btn.classList.remove('hidden'); btn.onclick=()=>window.open('https://wa.me/5566984261760?text='+txt,'_blank');
    if(!u) $('#msgCotacao').textContent+=' Crie uma conta para acompanhar em Minha área.';
    e.target.reset();
  }catch(err){ console.error(err); $('#msgCotacao').textContent=err.message+' Se preferir, chame a GERMAX no WhatsApp.'; }
};
if(!localStorage.getItem('germax_cookies')) $('#cookies').classList.remove('hidden');
$('#aceitarCookies').onclick=()=>{localStorage.setItem('germax_cookies','aceito');$('#cookies').classList.add('hidden')};
$('#rejeitarCookies').onclick=()=>{localStorage.setItem('germax_cookies','rejeitado');$('#cookies').classList.add('hidden')};

// ===== Tema claro / escuro =====
function aplicarTema(t){ document.documentElement.setAttribute('data-tema',t); $('#btnTema').textContent=t==='escuro'?'☀️':'🌙'; $('#btnTema').title=t==='escuro'?'Mudar para tema claro':'Mudar para tema escuro'; }
aplicarTema(document.documentElement.getAttribute('data-tema')||'claro');
$('#btnTema').onclick=()=>{ const t=document.documentElement.getAttribute('data-tema')==='escuro'?'claro':'escuro'; try{localStorage.setItem('germax_tema',t)}catch(e){} aplicarTema(t); };

// ===== Aberto agora (horário de Mato Grosso) =====
const HORARIO={abre:8*60+30,fecha:17*60+30,dias:[1,2,3,4,5]};
function agoraCuiaba(){
  const p=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/Cuiaba',weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date()).map(x=>[x.type,x.value]));
  const dia={Sun:0,Mon:1,Tue:2,Wed:3,Thu:4,Fri:5,Sat:6}[p.weekday];
  return {dia,min:(+p.hour)*60+(+p.minute)};
}
function atualizarStatusAberto(){
  const {dia,min}=agoraCuiaba(), util=HORARIO.dias.includes(dia);
  const aberto=util&&min>=HORARIO.abre&&min<HORARIO.fecha;
  let txt;
  if(aberto) txt='Aberto agora • atendemos até 17h30';
  else if(util&&min<HORARIO.abre) txt='Fechado agora • abrimos hoje às 8h30';
  else { const amanha=(dia+1)%7; txt='Fechado agora • abrimos '+(HORARIO.dias.includes(amanha)?'amanhã':'segunda')+' às 8h30'; }
  const el=$('#statusAberto'); el.textContent=txt; el.classList.toggle('on',aberto); el.classList.toggle('off',!aberto);
  document.querySelectorAll('#listaHorarios li').forEach(li=>li.classList.toggle('hoje',+li.dataset.dia===dia));
}
atualizarStatusAberto(); setInterval(atualizarStatusAberto,60000);
$('#btnCopiarEnd').onclick=async e=>{
  const b=e.currentTarget, t='GERMAX Corretora de Seguros — Av. Canaã, Confresa-MT (anexo ao Banco Santander)';
  try{ await navigator.clipboard.writeText(t); b.textContent='Endereço copiado ✓'; }catch(err){ b.textContent='Copie: Av. Canaã, Confresa-MT'; }
  setTimeout(()=>b.textContent='Copiar endereço',2200);
};

// ===== Guia: qual seguro é pra mim? =====
const GUIA=[["🚗 Meu carro, moto ou caminhonete","Auto"],["❤️ Minha família","Vida"],["🏠 Minha casa","Residencial"],["🏢 Meu negócio","Empresarial"],["🌾 Lavoura, máquinas ou gado","Rural / Agro"],["📱 Meu celular ou notebook","Celular / Equipamentos"],["🩺 Minha saúde","Saúde"],["🐾 Meu pet","Pet"],["✈️ Uma viagem","Viagem"],["🔑 Alugar um imóvel","Fiança Locatícia"],["🚲 Minha bike","Bike"],["🎯 Planejar uma compra","Consórcio"]];
$('#chipsGuia').innerHTML=GUIA.map(([t,n])=>`<button type="button" class="chip" data-s="${n}">${t}</button>`).join('');
document.querySelectorAll('.chip').forEach(ch=>ch.onclick=()=>{
  document.querySelectorAll('.chip').forEach(x=>x.classList.remove('ativa')); ch.classList.add('ativa');
  const n=ch.dataset.s, info=SEGUROS.find(x=>x[0]===n), r=$('#resultadoGuia');
  r.innerHTML=`<h3>${ICONES[n]} Seguro ${n}</h3><p><b>Cobre:</b> ${info[1]}.<br>${info[2]}.</p><button type="button" class="btn btn-preto" id="guiaCotar">Cotar seguro ${n}</button>`;
  r.classList.remove('hidden');
  $('#guiaCotar').onclick=()=>{ tipo.value=n; $('#cotacao').scrollIntoView({behavior:'smooth'}); };
});

// ===== Máscara do WhatsApp =====
document.querySelectorAll('input[name="whatsapp"]').forEach(inp=>inp.addEventListener('input',()=>{
  const d=inp.value.replace(/\D/g,'').slice(0,11);
  inp.value=d.length>7?`(${d.slice(0,2)}) ${d.slice(2,7)}-${d.slice(7)}`:d.length>2?`(${d.slice(0,2)}) ${d.slice(2)}`:d;
}));

// ===== Galeria de fotos (pasta fotos/) =====
const FOTOS=[["fotos/fachada.jpg","Fachada da GERMAX"],["fotos/escritorio.jpg","Nosso escritório"],["fotos/atendimento.jpg","Atendimento"],["fotos/equipe.jpg","Equipe GERMAX"],["fotos/germano.jpg","Germano Max"],["fotos/cliente.jpg","Cliente atendido"]];
(function(){
  const g=$('#galeria-grid'); let ok=0;
  FOTOS.forEach(([src,alt])=>{
    const im=new Image(); im.loading='lazy'; im.alt=alt; im.src=src;
    im.onload=()=>{ ok++; const f=document.createElement('figure'); f.className='foto'; f.appendChild(im); const c=document.createElement('figcaption'); c.textContent=alt; f.appendChild(c); f.onclick=()=>{ $('#lightboxImg').src=src; $('#lightboxImg').alt=alt; $('#lightbox').classList.remove('hidden'); }; g.appendChild(f); $('#galeria').classList.remove('hidden'); };
  });
  $('#fecharLightbox').onclick=()=>$('#lightbox').classList.add('hidden');
  $('#lightbox').onclick=e=>{ if(e.target.id==='lightbox') $('#lightbox').classList.add('hidden'); };
  document.addEventListener('keydown',e=>{ if(e.key==='Escape') document.querySelectorAll('.modal').forEach(m=>m.classList.add('hidden')); });
})();

// ===== Voltar ao topo + animações ao rolar =====
window.addEventListener('scroll',()=>$('#btnTopo').classList.toggle('hidden',window.scrollY<600),{passive:true});
$('#btnTopo').onclick=()=>window.scrollTo({top:0,behavior:'smooth'});
if('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches){
  const io=new IntersectionObserver(es=>es.forEach(e=>{ if(e.isIntersecting){ e.target.classList.add('visivel'); io.unobserve(e.target);} }),{threshold:.08});
  document.querySelectorAll('.secao,.card,blockquote').forEach(el=>{ el.classList.add('revelar'); io.observe(el); });
}
