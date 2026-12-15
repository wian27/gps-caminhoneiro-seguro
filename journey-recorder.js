(()=>{'use strict';
const bridge=()=>window.AndroidNavigation;
const supported=()=>typeof bridge()?.journeySummary==='function';
const by=id=>document.getElementById(id);
const fmt=ms=>{const s=Math.floor(Math.max(0,ms||0)/1000);return [Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(x=>String(x).padStart(2,'0')).join(':')};
const date=t=>new Date(t).toLocaleString('pt-BR');
function summary(){try{return JSON.parse(bridge().journeySummary())}catch{return null}}
function render(){
 const s=supported()?summary():null, status=by('wsJourneyStatus');
 if(!s){status.textContent='Disponível no APK Android atualizado. O navegador não garante gravação em segundo plano.';return}
 const active=s.state==='work'||s.state==='pause';
 by('wsJourneyStart').disabled=active; by('wsJourneyPause').disabled=s.state!=='work';by('wsJourneyResume').disabled=s.state!=='pause';by('wsJourneyFinish').disabled=!active;by('wsJourneyClear').disabled=active;
 status.textContent=active?(Date.now()-s.lastFix<20000?'GNSS ativo · registro local':'Aguardando sinal GNSS preciso'):(s.state==='interrupted'?'Registro interrompido pelo sistema. Inicie uma nova jornada.':'Registro desligado');
 by('wsJourneyWork').textContent=fmt(s.workMs);by('wsJourneyRest').textContent=fmt(s.pauseMs);by('wsJourneyDistance').textContent=(s.distanceM/1000).toFixed(1)+' km';by('wsJourneySamples').textContent=String(s.samples);
 const chip=by('wsJourneyChip');if(chip){chip.hidden=!active;chip.textContent='Jornada '+fmt(s.workMs)+(s.state==='pause'?' · pausa':'')}
}
function history(){const out=by('wsJourneyHistory');out.replaceChildren();if(!supported())return;try{const rows=JSON.parse(bridge().journeyHistory());if(!rows.length)out.textContent='Nenhum registro encerrado.';for(const r of rows){const p=document.createElement('p');p.textContent=date(r.startedAt)+' · jornada '+fmt(r.workMs)+' · pausa '+fmt(r.pauseMs)+' · '+(r.distanceM/1000).toFixed(1)+' km';out.append(p)}}catch{out.textContent='Histórico indisponível.'}}
function cmd(action){if(!supported())return;if(action==='start'&&!confirm('Gravar sua localização precisa neste aparelho, inclusive com a tela apagada? O registro é local e pode ser apagado neste menu.'))return;try{const ok=bridge().journeyCommand(action);if(!ok)by('wsJourneyFeedback').textContent='Ative a localização precisa nas permissões do aplicativo e tente novamente.';else by('wsJourneyFeedback').textContent='Comando enviado ao serviço Android.'}catch{by('wsJourneyFeedback').textContent='Não foi possível enviar o comando.'}setTimeout(()=>{render();history()},700)}
const menu=by('menu');if(!menu)return;
const button=document.createElement('button');button.type='button';button.textContent='⏱ Jornada na Estrada';button.onclick=()=>{menu.classList.remove('open');window.abrirPainel('wsJourneyPanel');render();history()};menu.append(button);
const panel=document.createElement('section');panel.className='panel';panel.id='wsJourneyPanel';panel.style.display='none';
panel.innerHTML='<div class="panel-header"><h2>Jornada na Estrada</h2><button type="button" class="btn close-btn" aria-label="Fechar" id="wsJourneyClose">×</button></div><p id="wsJourneyStatus" role="status"></p><p class="small">Controle auxiliar manual. Não comprova tempo de direção nem substitui o registro oficial. As coordenadas ficam somente neste aparelho, inclusive em contas compartilhadas; apague os dados antes de transferir o equipamento.</p><p>Jornada (sem pausas): <strong id="wsJourneyWork">00:00:00</strong></p><p>Pausa informada: <strong id="wsJourneyRest">00:00:00</strong></p><p>Distância estimada: <strong id="wsJourneyDistance">0 km</strong> · Leituras: <strong id="wsJourneySamples">0</strong></p><button class="btn full" id="wsJourneyStart" type="button" disabled>Iniciar jornada</button><button class="btn secondary full" id="wsJourneyPause" type="button" disabled>Registrar pausa</button><button class="btn secondary full" id="wsJourneyResume" type="button" disabled>Reiniciar trabalho</button><button class="btn secondary full" id="wsJourneyFinish" type="button" disabled>Encerrar jornada</button><p class="small" id="wsJourneyFeedback" role="status"></p><h3>Últimas jornadas neste aparelho</h3><div id="wsJourneyHistory"></div><button class="btn secondary full" type="button" id="wsJourneyClear" disabled>Apagar todos os registros locais</button>';
by('panelBackdrop').append(panel);
by('wsJourneyClose').onclick=()=>window.fecharPaineis();
for(const [id,a] of [['wsJourneyStart','start'],['wsJourneyPause','pause'],['wsJourneyResume','resume'],['wsJourneyFinish','finish']])by(id).onclick=()=>cmd(a);
by('wsJourneyClear').onclick=()=>{if(confirm('Apagar permanentemente todas as jornadas e coordenadas locais deste aparelho?')){try{bridge().journeyClear();render();history()}catch{by('wsJourneyFeedback').textContent='Não foi possível apagar.'}}};
const hud=document.querySelector('.navigation-hud');if(hud){const chip=document.createElement('button');chip.id='wsJourneyChip';chip.type='button';chip.hidden=true;chip.className='btn secondary';chip.style.fontSize='11px';chip.onclick=button.onclick;hud.append(chip)}
render();setInterval(render,1000);
})();
