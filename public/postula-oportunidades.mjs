const text=value=>typeof value==='string'?value.trim():'';
const fold=value=>text(value).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const statuses=['Guardada','Postulada','Entrevista','Cerrada'];
const limaClock=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Lima',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'});
function limaTime(now){
 const parts=Object.fromEntries(limaClock.formatToParts(now).map(part=>[part.type,part.value]));
 return {day:parts.year+'-'+parts.month+'-'+parts.day,hour:Number(parts.hour)};
}
function cleanLink(value){
 try{
  const url=new URL(value);
  if(url.protocol!=='https:'||url.username||url.password)return '';
  url.hash='';
  return url.href;
 }catch{return ''}
}
function element(tag,value,className){
 const node=document.createElement(tag);
 if(value)node.textContent=value;
 if(className)node.className=className;
 return node;
}
function linkTo(label,href){
 const link=element('a',label);
 link.href=href;
 link.target='_blank';
 link.rel='noopener noreferrer';
 return link;
}
export function interviewPractice(title,details){
 const subject=text(title)||'el puesto';
 const technical=text(details).split(/[\n.]+/).find(line=>/\b(?:herramientas|civil 3d|autocad|excel|power bi|sql|bim|sap|revit)\b/i.test(line));
 return [
  '¿Qué experiencia de tu trayectoria te prepara para '+subject+'?',
  technical&&technical.length<180
   ?'La vacante menciona «'+technical.trim()+'». ¿Puedes contar un ejemplo de cómo aplicaste ese conocimiento?'
   :'Cuéntame sobre un proyecto o tarea que has realizado y que se parezca a lo que pide este puesto.',
  'Describe un reto: ¿qué responsabilidad asumiste, qué hiciste y qué resultado pudiste comprobar?',
  '¿Qué pregunta harías para entender mejor las responsabilidades o las prioridades del equipo?'
 ];
}

function indexedJobs(index,discovery,now){
 const jobs=[];
 for(const source of Array.isArray(index?.sources)?index.sources:[]){
  const indexedAt=Date.parse(index.checkedAt);
  if(!Number.isFinite(indexedAt)||indexedAt>now+300000||now-indexedAt>=36*3600000||source?.unavailable!==false||!Array.isArray(source.jobs))continue;
  for(const job of source.jobs)if(job&&Date.parse(job.validUntil)>now)jobs.push({...job,company:source.company});
 }
 for(const job of Array.isArray(discovery?.jobs)?discovery.jobs:[]){
  const checked=Date.parse(job?.verifiedAt);
  if(Number.isFinite(checked)&&checked<=now+300000&&now-checked<36*3600000)jobs.push(job);
 }
 return jobs;
}
export function dailyMatches(index,discovery,prefs,previous,now){
 const current=limaTime(now).day;
 const yesterday=limaTime(now-86400000).day;
 const classified=[];
 const unique=new Set();
 const aliases=globalThis.postulaSearchTerms?.(prefs.role)||[prefs.role];
 const terms=(aliases.length?aliases:[prefs.role]).map(value=>fold(value).split(/\s+/).filter(Boolean));
 for(const job of indexedJobs(index,discovery,now)){
  const url=cleanLink(job.url),title=text(job.title),company=text(job.company);
  if(!url||!title||!company||unique.has(url))continue;
  if(!terms.some(words=>words.every(word=>fold(title).includes(word))))continue;
  const places=(Array.isArray(job.locations)?job.locations:[]).filter(place=>text(place?.department)&&text(place?.label));
  if(!places.length)continue;
  if(prefs.department&&!places.some(place=>fold(place?.department)===fold(prefs.department)))continue;
  const mentioned=fold(job.modality||job.modalidad||job.requirements);
  if(prefs.mode&&!(prefs.mode==='Presencial'
   ?/\bpresencial\b/.test(mentioned)&&!/\bno presencial\b/.test(mentioned)
   :prefs.mode==='Híbrido'?/\b(?:hibrid[oa]|mixt[oa])\b/.test(mentioned)
   :/\b(?:remot[oa]|teletrabajo)\b/.test(mentioned)))continue;
  unique.add(url);
  const published=text(job.published).slice(0,10);
  classified.push({title,company,url,published,location:places.map(place=>text(place?.label)).filter(Boolean).join(' / ')});
 }
 const seen=new Set(Array.isArray(previous?.seen)?previous.seen:[]);
 const entries=classified.filter(job=>!seen.has(job.url)&&(previous||
  (job.published>=yesterday&&job.published<=current)));
 entries.sort((a,b)=>b.published.localeCompare(a.published));
 return {day:current,seen:[...new Set([...unique,...seen])].slice(0,600),entries:entries.slice(0,40),total:entries.length};
}

export function bindOpportunities(doc,request=fetch){
 const get=id=>doc.getElementById(id);
 const savedList=get('seguimiento-list');
 const outcomes=get('seguimiento-status');
 const cards=get('postula-results-cards');
 const alertForm=get('daily-alert-form');
 const alertStatus=get('daily-alert-status');
 const alertList=get('daily-alert-list');
 const trialRole=alertForm.elements.role;
 const trialDept=alertForm.elements.department;
 const trialMode=alertForm.elements.mode;
 const empty=()=>({saved:[],prefs:null,digest:null});
 let identity='invitado',state=empty(),running,revision=0,lastAttempt=0;
 const key=()=> 'postula.oportunidades.v1:'+identity;
 function readState(){
  try{
   const saved=JSON.parse(localStorage.getItem(key())||'null');
   return saved&&Array.isArray(saved.saved)?saved:empty();
  }catch{return empty()}
 }
 function store(next,feedback){
  try{
   localStorage.setItem(key(),JSON.stringify(next));
   state=next;
   return true;
  }catch{
   feedback.textContent='No se pudo guardar en este navegador. Comprueba si el almacenamiento local está disponible.';
   return false;
  }
 }
 function updateButtons(){
  if(globalThis.postulaGuardadas)return;
  for(const button of cards.querySelectorAll('[data-save-vacancy]')){
   const id=button.closest('[data-tracked-id]')?.dataset.trackedId;
   const isSaved=state.saved.some(job=>job.id===id);
   button.textContent=isSaved?'Guardada · ver seguimiento':'Guardar vacante';
  }
 }
 function showSaved(){
  const entries=[...state.saved].sort((a,b)=>(a.when||'9999').localeCompare(b.when||'9999'));
  if(!entries.length){savedList.replaceChildren(element('p','Aún no has guardado vacantes.','muted'));return}
  savedList.replaceChildren(...entries.map(job=>{
   const card=element('article',null,'job');
   const title=element('h4',job.title);
   const meta=element('p',[job.company,job.location].filter(Boolean).join(' · '),'muted');
   const form=element('form');
   const status=element('select');
   for(const label of statuses)status.add(new Option(label,label));
   status.value=job.status;
   const date=element('input');
   date.type='datetime-local';
   date.value=job.when;
   const notes=element('textarea');
   notes.maxLength=500;notes.rows=2;notes.value=job.notes;
   const field=(name,control)=>{
    const label=element('label',name);
    label.append(control);
    return label;
   };
   const save=element('button','Actualizar seguimiento');
   const remove=element('button','Quitar de mi lista','secondary');
   remove.type='button';
   const actions=element('div',null,'row');
   actions.append(save,remove);
   form.append(field('Estado',status),field('Entrevista (hora local)',date),field('Notas o próximos pasos',notes),actions);
   form.addEventListener('submit',event=>{
    event.preventDefault();
    const updated={...job,status:status.value,when:date.value,notes:notes.value.trim()};
    if(store({...state,saved:state.saved.map(item=>item.id===job.id?updated:item)},outcomes)){
     outcomes.textContent='Seguimiento actualizado.';
     showSaved();updateButtons();
    }
   });
   remove.addEventListener('click',()=>{
    if(store({...state,saved:state.saved.filter(item=>item.id!==job.id)},outcomes)){
     outcomes.textContent='Vacante retirada del seguimiento.';
     showSaved();updateButtons();
    }
   });
   card.append(title,meta);
   if(job.url)card.append(linkTo('Abrir vacante original',job.url));
   card.append(form);
   return card;
  }));
 }
 function cardRecord(card){
  return {id:card.dataset.trackedId,title:card.dataset.trackedTitle,company:card.dataset.trackedCompany,
   location:card.dataset.trackedLocation,url:cleanLink(card.dataset.trackedUrl),status:'Guardada',when:'',notes:''};
 }
 cards.addEventListener('click',event=>{
  const button=event.target.closest('button[data-save-vacancy]');
  if(!button)return;
  const card=button.closest('[data-tracked-id]');
  if(!card)return;
  if(typeof globalThis.postulaGuardar==='function'){globalThis.postulaGuardar(card,button);return}
  const job=cardRecord(card);
  if(state.saved.some(item=>item.id===job.id)){
   get('nav').querySelector('[data-tab="postulaciones"]').click();
   get('seguimiento-title').focus();
   return;
  }
  if(state.saved.length>=150){
   get('postula-results-action-status').textContent='La lista llegó a 150 vacantes. Quita una para guardar otra.';
   return;
  }
  const feedback=get('postula-results-action-status');
  if(store({...state,saved:[...state.saved,job]},feedback)){
   updateButtons();showSaved();
   feedback.textContent='Vacante guardada en Mis postulaciones.';
  }
 });
 cards.addEventListener('toggle',event=>{
  const details=event.target;
  if(!details.matches?.('.vacancy-interview')||!details.open||details.dataset.ready)return;
  const prompts=interviewPractice(details.dataset.title,details.dataset.requirements);
  const list=element('ol');
  for(const prompt of prompts)list.append(element('li',prompt));
  details.append(list,element('p','Para practicar, explica la situación, tu tarea, la acción que tomaste y el resultado. Usa ejemplos de tu experiencia.','muted'));
  details.dataset.ready='true';
 },true);
 new MutationObserver(updateButtons).observe(cards,{childList:true});
 function showAlert(){
  trialRole.value=state.prefs?.role??'';
  trialDept.value=state.prefs?.department??'';
  trialMode.value=state.prefs?.mode??'';
  alertList.replaceChildren();
  if(!state.prefs){
   alertStatus.textContent='Guarda tus preferencias para activar el resumen.';
   return;
  }
  if(!state.digest){
   alertStatus.textContent='Preferencias guardadas. El resumen se prepara desde las 8:00 a. m., hora de Perú, al abrir POSTULA.';
   return;
  }
  alertStatus.textContent=state.digest.total+' vacante(s) nueva(s) · '+state.digest.day+
   (state.digest.total>state.digest.entries.length?' · Se muestran las '+state.digest.entries.length+' más recientes.':'');
  for(const job of state.digest.entries){
   const item=element('li');
   item.append(linkTo(job.title,job.url),element('p',[job.company,job.location].filter(Boolean).join(' · '),'muted'));
   alertList.append(item);
  }
 }
 async function refreshDigest(now=Date.now()){
  const prefs=state.prefs,time=limaTime(now);
  if(!prefs||time.hour<8||state.digest?.day===time.day)return;
  if(running===revision||(lastAttempt&&now-lastAttempt<300000))return;
  lastAttempt=now;
  const stamp=revision;
  running=stamp;
  try{
   const results=await Promise.all(['company-jobs-index.json','verified-discovery-jobs.json'].map(async name=>{
    const response=await request(new URL('./'+name,import.meta.url).href,{credentials:'same-origin',cache:'no-cache'});
    if(!response.ok)throw Error('catalog unavailable');
    return response.json();
   }));
   if(stamp!==revision)return;
   if(!Array.isArray(results[0]?.sources)||!Array.isArray(results[1]?.jobs)||
     !Number.isFinite(Date.parse(results[0].checkedAt))||limaTime(Date.parse(results[0].checkedAt)).day!==time.day){
    alertStatus.textContent='El índice de hoy aún no está publicado. Se volverá a comprobar.';
    return;
   }
   const digest=dailyMatches(results[0],results[1],prefs,state.digest,now);
   if(store({...state,digest},alertStatus))showAlert();
  }catch{
   if(stamp===revision)alertStatus.textContent='No se pudo cargar el catálogo de hoy. POSTULA volverá a comprobarlo.';
  }finally{if(running===stamp)running=undefined}
 }
 alertForm.addEventListener('submit',event=>{
  event.preventDefault();
  const prefs={role:trialRole.value.trim().slice(0,80),department:trialDept.value,mode:trialMode.value};
  if(!prefs.role&&!prefs.department&&!prefs.mode){
   alertStatus.textContent='Elige al menos un puesto, departamento o modalidad.';
   return;
  }
  const same=JSON.stringify(state.prefs)===JSON.stringify(prefs);
  if(store({...state,prefs,digest:same?state.digest:null},alertStatus)){
   if(!same){revision++;lastAttempt=0;}
   showAlert();refreshDigest();
  }
 });
 get('daily-alert-disable').addEventListener('click',()=>{
  if(store({...state,prefs:null,digest:null},alertStatus)){revision++;lastAttempt=0;showAlert()}
 });
 const sync=userId=>{
  revision++;lastAttempt=0;
  identity=/^[a-zA-Z0-9-]{1,80}$/.test(userId||'')?userId:'invitado';
  state=readState();
  showSaved();showAlert();updateButtons();refreshDigest();
 };
 for(const option of get('fdepto').options)trialDept.add(new Option(option.value==='Todos'?'Todo el Perú':option.text,option.value==='Todos'?'':option.value));
 doc.addEventListener('postula:session',event=>sync(event.detail?.id));
 doc.addEventListener('visibilitychange',()=>{if(!doc.hidden)refreshDigest()});
 doc.defaultView.setInterval(()=>{if(!doc.hidden)refreshDigest()},60000);
 sync(doc.documentElement.dataset.postulaAccount);
}
export function bindFunding(panel){
 const PERU=[
  ['Beca','Beca 18','Perú','Integral','Consultar cronograma','Para iniciar estudios superiores. Consulta los requisitos de rendimiento académico y demás criterios de tu modalidad.','https://www.pronabec.gob.pe/Beca-18/'],
  ['Beca','Beca Generación del Bicentenario','Extranjero','Según bases','Edición 2026 · consultar estado oficial','Maestría o doctorado en el extranjero. Verifica en las bases el grado previo exigido y los requisitos de admisión.','https://www.pronabec.gob.pe/beca-generacion-bicentenario-2026/'],
  ['Beca','Erasmus Mundus Joint Masters','Extranjero','Beca según programa','Fecha según cada máster','Para egresados de un grado universitario o estudiantes de último año, según el programa. Las becas pueden cubrir participación, viaje, visado y manutención.','https://erasmus-plus.ec.europa.eu/opportunities/individuals/students/erasmus-mundus-joint-masters'],
  ['Beca','Fundación Carolina','Extranjero','Según programa','Edición 2026–2027 cerrada','Consulta las próximas convocatorias de posgrado y doctorado en España.','https://www.fundacioncarolina.es/convocatoria-de-becas-2026-2027/'],
  ['Curso gratuito','CAPACÍTA-T','En línea','Gratuito','Acceso a la plataforma','Cursos del MTPE en habilidades digitales, empleabilidad y oficios.','https://www.gob.pe/23794-obtener-capacitacion-y-certificacion-en-empleos-peru'],
  ['Curso gratuito','IBM SkillsBuild','En línea','Gratuito','Acceso a la plataforma','Formación digital sobre datos, tecnología y habilidades profesionales.','https://skillsbuild.org/es/about']
 ];
 const COLOMBIA=[
  ['Beca','Becas y créditos del ICETEX','Colombia','Según convocatoria','Consultar cronograma','Créditos educativos y becas para pregrado, posgrado, educación para el trabajo e idiomas, en Colombia y en el exterior.','https://web.icetex.gov.co/becas'],
  ['Prácticas','Estado Joven: prácticas en el sector público','Colombia','Según convocatoria','Consultar cronograma','Prácticas laborales pagadas en entidades públicas para estudiantes técnicos, tecnólogos, universitarios y del SENA. Busca las plazas con las palabras «Estado Joven» en el Servicio Público de Empleo.','https://www1.funcionpublica.gov.co/web/estado-joven'],
  ['Beca','Colfuturo','Extranjero','Según programa','Consultar cronograma','Financiación para maestrías y doctorados en universidades del exterior.','https://www.colfuturo.org/'],
  ['Beca','Becas de la OEA','Extranjero','Según programa','Consultar cronograma','Maestrías y doctorados para ciudadanos de los países miembros de la OEA.','https://www.oas.org/es/becas/'],
  ['Beca','Erasmus Mundus Joint Masters','Extranjero','Beca según programa','Fecha según cada máster','Para egresados de un grado universitario o estudiantes de último año, según el programa. Las becas pueden cubrir participación, viaje, visado y manutención.','https://erasmus-plus.ec.europa.eu/opportunities/individuals/students/erasmus-mundus-joint-masters'],
  ['Beca','Fundación Carolina','Extranjero','Según programa','Edición 2026–2027 cerrada','Consulta las próximas convocatorias de posgrado y doctorado en España.','https://www.fundacioncarolina.es/convocatoria-de-becas-2026-2027/'],
  ['Curso gratuito','SENA: cursos cortos virtuales','En línea','Gratuito','Acceso a la plataforma','Más de 400 cursos gratuitos con certificado en la plataforma Zajuna.','https://zajuna.sena.edu.co/'],
  ['Curso gratuito','AvanzaTEC (MinTIC)','En línea','Gratuito','Acceso a la plataforma','Cursos de inteligencia artificial, ciberseguridad, datos y nube con certificación.','https://www.avanzatec.gov.co/'],
  ['Curso gratuito','IBM SkillsBuild','En línea','Gratuito','Acceso a la plataforma','Formación digital sobre datos, tecnología y habilidades profesionales.','https://skillsbuild.org/es/about']
 ];
 const ESPANA=[
  ['Beca','Becas de carácter general del Ministerio de Educación','España','Según bases','Edición 2026–2027 cerrada','Para bachillerato, FP y universidad. La convocatoria 2026–2027 se pudo solicitar del 7 de abril al 18 de mayo de 2026.','https://www.becaseducacion.gob.es/becas-y-ayudas.html'],
  ['Prácticas','Garantía Juvenil','España','Según programa','Consultar cronograma','Para jóvenes de 16 a 29 años que no estudian ni trabajan: ofertas de empleo, formación y prácticas. Inscripción en el SEPE.','https://www.sepe.es/HomeSepe/encontrar-trabajo/Garantia-Juvenil.html'],
  ['Beca','Erasmus Mundus Joint Masters','Extranjero','Beca según programa','Fecha según cada máster','Para egresados de un grado universitario o estudiantes de último año, según el programa. Las becas pueden cubrir participación, viaje, visado y manutención.','https://erasmus-plus.ec.europa.eu/opportunities/individuals/students/erasmus-mundus-joint-masters'],
  ['Curso gratuito','Formación para el empleo (SEPE y Fundae)','En línea','Gratuito','Acceso a la plataforma','Cursos online gratuitos para personas desempleadas, ocupadas y autónomas, con muchos cursos de digitalización.','https://www.sepe.es/HomeSepe/formacion-trabajo'],
  ['Curso gratuito','Formación Profesional a distancia','En línea','Gratuito','Consultar cronograma','Ciclos de FP a distancia en centros públicos. Plazos según cada comunidad autónoma.','https://www.todofp.es/inicio.html'],
  ['Curso gratuito','IBM SkillsBuild','En línea','Gratuito','Acceso a la plataforma','Formación digital sobre datos, tecnología y habilidades profesionales.','https://skillsbuild.org/es/about']
 ];
 const EUROPA=[
  ['Beca','Erasmus Mundus Joint Masters','Extranjero','Beca según programa','Fecha según cada máster','Másteres en varios países europeos. Las becas pueden cubrir participación, viaje, visado y manutención.','https://erasmus-plus.ec.europa.eu/opportunities/individuals/students/erasmus-mundus-joint-masters'],
  ['Beca','Erasmus+','Extranjero','Según programa','Consultar cronograma','Estudios, prácticas y formación profesional en otros países europeos.','https://erasmus-plus.ec.europa.eu/es'],
  ['Beca','Becas del DAAD (Alemania)','Extranjero','Según programa','Consultar cronograma','Becas para másteres, doctorados e investigación en Alemania.','https://www.daad.de/en/'],
  ['Beca','Campus France','Extranjero','Según programa','Consultar cronograma','Becas y orientación oficial para estudiar en Francia.','https://www.campusfrance.org/es'],
  ['Curso gratuito','Europass: CV europeo','En línea','Gratuito','Acceso a la plataforma','Crea tu CV en formato europeo y guarda tus títulos para postular en la UE.','https://europass.europa.eu/es'],
  ['Curso gratuito','Make it in Germany','En línea','Gratuito','Acceso a la plataforma','Guía oficial en español para trabajar en Alemania: visados, títulos e idioma.','https://www.make-it-in-germany.com/es/'],
  ['Curso gratuito','IBM SkillsBuild','En línea','Gratuito','Acceso a la plataforma','Formación digital sobre datos, tecnología y habilidades profesionales.','https://skillsbuild.org/es/about']
 ];
 const PAIS=(globalThis.POSTULA_PAIS||'PE').toUpperCase();
 const programs=PAIS==='CO'?COLOMBIA:PAIS==='ES'?ESPANA:(globalThis.POSTULA_EUROPA||['FR','DE','PT']).filter(c=>c!=='ES').includes(PAIS)?EUROPA:PERU;
 const tipoSelect=panel.querySelector('#becas-tipo');
 if(tipoSelect&&programs.some(item=>item[0]==='Prácticas')&&![...tipoSelect.options].some(o=>o.value==='Prácticas'))tipoSelect.add(new Option('Prácticas','Prácticas'));
 const filters=[...panel.querySelectorAll('select')];
 const list=panel.querySelector('#becas-list'),status=panel.querySelector('#becas-status');
 const requirements=panel.querySelector('#becas-requisitos');
 function render(){
  const [kind,place,coverage,deadline]=filters.map(filter=>filter.value);
  const terms=fold(requirements.value).split(/\s+/).filter(Boolean);
  const matches=programs.filter(([type,title,location,benefit,closing,summary])=>{
   const schedule=closing.includes('cerrada')?'cerrada':closing.startsWith('Acceso')?'plataforma':'consultar';
   const cost=benefit.startsWith('Según')||benefit.includes('según')?'segun':benefit;
   return (!kind||type===kind)&&(!place||location===place)&&(!coverage||cost===coverage)&&
    (!deadline||schedule===deadline)&&terms.every(term=>fold(title+' '+summary).includes(term));
  });
  list.replaceChildren(...matches.map(([type,title,location,benefit,deadline,summary,url])=>{
   const card=element('li',null,'formacion-card');
   card.append(element('span',type,'pill'),element('h3',title),
    element('p',location+' · '+benefit,'formacion-institution'),element('p',deadline,'muted'),
    element('p',summary),linkTo('Consultar en el sitio oficial',url));
   return card;
  }));
  status.textContent=matches.length?matches.length+' opciones en el catálogo.':'No hay opciones para esos filtros.';
 }
 for(const select of filters)select.addEventListener('change',render);
 requirements.addEventListener('input',render);
 render();
}

if(typeof document!=='undefined'){
 const scholarship=document.getElementById('becas');
 if(scholarship)bindFunding(scholarship);
 if(document.getElementById('alertas'))bindOpportunities(document);
}
