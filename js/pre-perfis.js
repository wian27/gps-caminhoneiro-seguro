/* Pré-perfil gratuito de contato. Não autentica propriedade nem libera navegação. */
(function (root) {
  'use strict';
  const rotulos = {telefone:'Telefone', whatsapp:'WhatsApp', email:'E-mail'};
  let catalogo;
  function carregar() {
    return catalogo ??= fetch('./dados/pre-perfis-locais.json')
      .then(r => { if (!r.ok) throw Error('HTTP '+r.status); return r.json(); })
      .then(d => { if (d.versao!==1 || !d.perfis || Array.isArray(d.perfis)) throw Error('Catálogo inválido'); return d.perfis; })
      .catch(e => { catalogo=undefined; throw e; });
  }
  /** Vincula por identidade estável; jamais por proximidade, nome ou centro da cidade. */
  function idDoLocal(local) {
    const id = local?.company_id || local?.id;
    return typeof id==='string' && id.length<=180 && !['__proto__','constructor','prototype'].includes(id) ? id : '';
  }
  function fonteSegura(valor) {
    try { const url=new URL(valor); return url.protocol==='https:' && !url.username && !url.password ? url.href : ''; }
    catch { return ''; }
  }
  /** Só canais comerciais documentados. WhatsApp exige tipo explícito, não é inferido do telefone. */
  function validarContato(c) {
    if (!c || !Object.hasOwn(rotulos,c.tipo) || typeof c.valor!=='string' || !fonteSegura(c.fonte)
      || !/^\d{4}-\d{2}-\d{2}$/.test(c.consultado_em || '') || !Number.isFinite(Date.parse(c.consultado_em))
      || typeof c.rotulo!=='string' || !c.rotulo.trim() || c.rotulo.length>120) return null;
    const v=c.valor.trim();
    if (c.tipo==='email') {
      if (v.length>160 || !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(v) || /[?&#%]/.test(v)) return null;
      return {texto:v,href:'mailto:'+v};
    }
    if (!/^\+55\d{10,11}$/.test(v)) return null;
    const d=v.slice(3), texto='('+d.slice(0,2)+') '+d.slice(2,-4)+'-'+d.slice(-4);
    return {texto,href:c.tipo==='telefone'?'tel:'+v:'https://wa.me/'+v.slice(1)};
  }
  function elemento(p,tag,txt,cls) {
    const e=document.createElement(tag); if(txt) e.textContent=txt; if(cls) e.className=cls; p.append(e); return e;
  }
  /**
   * Adiciona contatos ao popup ou ficha, sem tocar nas coordenadas ou na avaliação.
   * Sem contato confirmado, mantém o campo disponível, com o status explícito.
   */
  function montar(p,local,{expandido=false}={}) {
    if(!p || !local) return;
    const section=elemento(p,'details','','gps-contact-profile'); section.open=expandido;
    elemento(section,'summary','Pré-perfil de contato');
    const body=elemento(section,'div','','gps-contact-fields');
    elemento(body,'p','Dados documentais de contato; não confirmam operação nem acesso. Consulte antes de se deslocar.','gps-contact-note');
    const list=elemento(body,'div','Carregando contatos…');
    function render(perfil,erro=false) {
      list.replaceChildren();
      if(perfil?.nome) elemento(list,'strong',perfil.nome);
      const contatos=Array.isArray(perfil?.contatos)?perfil.contatos:[];
      for (const [tipo,label] of Object.entries(rotulos)) {
        const row=elemento(list,'div','','gps-contact-row');
        elemento(row,'strong',label);
        const validos=contatos.filter(c=>c?.tipo===tipo).map(c=>[c,validarContato(c)]).filter(([,v])=>v);
        if(!validos.length) { elemento(row,'span',erro?'Indisponível no momento':'Não confirmado','gps-contact-note'); continue; }
        for(const [c,v] of validos) {
          const item=elemento(row,'div','','gps-contact-item');
          elemento(item,'span',c.rotulo);
          const a=elemento(item,'a',v.texto); a.href=v.href;
          if(tipo==='whatsapp') { a.target='_blank'; a.rel='noopener noreferrer'; }
          const provenance=elemento(item,'span','Consultado em '+c.consultado_em.split('-').reverse().join('/')+' · ','gps-contact-note');
          const src=elemento(provenance,'a','Fonte'); src.href=fonteSegura(c.fonte); src.target='_blank'; src.rel='noopener noreferrer';
        }
      }
      if(local.osm_phone && !contatos.some(c=>c?.tipo==='telefone' && validarContato(c))) {
        const osm=elemento(list,'p','Telefone importado do OpenStreetMap, não confirmado: '+String(local.osm_phone).slice(0,100),'gps-contact-note');
        osm.setAttribute('aria-label','Telefone de fonte não confirmada');
      }
      if(erro) elemento(list,'p','Reconecte para consultar os contatos.','gps-contact-note');
    }
    const id=idDoLocal(local);
    // A busca usa o mesmo JSON offline, carregado uma vez sem uma consulta por marcador.
    let iniciou=false;
    function consultar() {
      if(iniciou) return; iniciou=true;
      carregar().then(perfis=>render(id && Object.hasOwn(perfis,id)?perfis[id]:null)).catch(()=>{ iniciou=false; render(null,true); });
    }
    if(expandido) consultar();
    else section.addEventListener('toggle',()=>{ if(section.open) consultar(); });
    return section;
  }
  const api={montar,idDoLocal,validarContato};
  root.prePerfisGPS=api;
  if(typeof module==='object' && module.exports) module.exports=api;
})(globalThis);
