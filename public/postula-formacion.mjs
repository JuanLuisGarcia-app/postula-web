const normalize=value=>String(value??'').normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('es-PE');
const types=new Set(['Curso','Carrera técnica','Maestría','Doctorado']);
const institutionTypes=new Set(['Universidad','Instituto','Entidad pública']);
const modes=new Set(['Presencial','Semipresencial','A distancia']);
const language=new Intl.Collator('es-PE');
const PAIS=(globalThis.POSTULA_PAIS||'PE').toUpperCase();
const EUROPA_OTROS=['AT', 'BE', 'BG', 'CY', 'CZ', 'HR', 'DK', 'SK', 'SI', 'EE', 'FI', 'GR', 'HU', 'IE', 'IS', 'IT', 'LV', 'LT', 'LU', 'MT', 'NO', 'NL', 'PL', 'RO', 'SE', 'CH'];
const HOME={CO:'Colombia',ES:'España',FR:'Francia',DE:'Alemania',PT:'Portugal',EU:'Unión Europea'}[PAIS]||(EUROPA_OTROS.includes(PAIS)?'Unión Europea':'Perú');
const CATALOGO={CO:'./formacion-colombia.json',ES:'./formacion-espana.json',FR:'./formacion-europa.json',DE:'./formacion-europa.json',PT:'./formacion-europa.json',EU:'./formacion-europa.json'}[PAIS]||(EUROPA_OTROS.includes(PAIS)?'./formacion-europa.json':'./formacion-peru.json');
const domains=new Map([
 ['Perú',['edu.pe','gob.pe']],['España',['uoc.edu','uned.es','sepe.es','gob.es','todofp.es','eoi.es','gencat.cat','jcyl.es']],['Chile',['uchile.cl']],['Colombia',['edu.co','gov.co']],['Unión Europea',['europa.eu']],['Francia',['francetravail.fr','gouv.fr','campusfrance.org']],['Alemania',['arbeitsagentur.de','make-it-in-germany.com','daad.de']],['Portugal',['iefp.pt']]
]);
function officialUrl(value,country){
 try{
  const url=new URL(value),allowed=domains.get(country)??[];
  if(url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&
     allowed.some(domain=>url.hostname===domain||url.hostname.endsWith('.'+domain)))return url.href;
 }catch{}
 return '';
}

const directoryHosts=new Set(['senaticttc.com','www.camcopiura.org.pe']);
function normalizeSource(source){
 if(!source||!['name','summary','url'].every(key=>typeof source[key]==='string'&&source[key].trim()))return null;
 let url=officialUrl(source.url,HOME)||[...domains.keys()].map(c=>officialUrl(source.url,c)).find(Boolean)||'';
 if(!url){
  try{
   const link=new URL(source.url);
   if(link.protocol==='https:'&&!link.username&&!link.password&&!link.port&&directoryHosts.has(link.hostname))url=link.href;
  }catch{}
 }
 return url?{name:source.name,summary:source.summary,url}:null;
}

function normalizeProgram(program){
 if(!program||!types.has(program.type)||!institutionTypes.has(program.institutionType)||
  !['title','institution','area','summary','url'].every(key=>typeof program[key]==='string'&&program[key].trim()))return null;
 const url=officialUrl(program.url,program.country);
 if(!url)return null;
 return {...program,url,admissionsUrl:officialUrl(program.admissionsUrl,program.country),
  departments:Array.isArray(program.departments)?program.departments.filter(value=>typeof value==='string'&&value.trim()):[],
  modes:Array.isArray(program.modes)?program.modes.filter(mode=>modes.has(mode)):[]};
}

const skillTopics=[
 ['Civil 3D',/\bcivil\s*3d\b/],['AutoCAD',/\bautocad\b/],['BIM',/\bbim\b/],
 ['Power BI',/\bpower\s*bi\b/],['Excel',/\bexcel\b/],['SQL',/\bsql\b/],
 ['Maquinaria pesada',/\b(?:maquinaria|equipo|equipos) pesad[oa]s?\b/],
 ['Mantenimiento mecánico',/\bmantenimiento mecanico\b/],['Electricidad industrial',/\belectricidad industrial\b/],
 ['Ciencia de datos',/\b(?:ciencia de datos|data science)\b/],['Salud pública',/\bsalud publica\b/]
];
const roleAreas=[
 ['Ingeniería y construcción',/\b(?:ingenier(?:o|a|ia) civil|civil engineer(?:ing)?|infraestructura vial|residente de obra|supervisor de obra)\b/],
 ['Datos y tecnología',/\b(?:analista de datos|data analyst|ciencia de datos|data science)\b/],
 ['Educación',/\b(?:docente|profesor(?:a)?|gestion educativa)\b/],
 ['Salud',/\b(?:enfermer(?:o|a|ia)|epidemiolog(?:o|a|ia)|salud publica)\b/],
 ['Medio ambiente',/\b(?:gestion ambiental|ingenier(?:o|a|ia) ambiental|especialista ambiental)\b/],
 ['Industria y mantenimiento',/\b(?:mecanico|mecanica|mantenimiento mecanico|maquinaria pesada|equipo pesado|electricidad industrial)\b/],
 ['Gestión y administración',/\b(?:gestion publica|gerencia publica)\b/]
];
const levels=new Map([['Curso',3],['Carrera técnica',2],['Maestría',1],['Doctorado',0]]);

export function relatedTraining(programs,title,details=''){
 const vacancy=normalize(title+' '+details);
 const role=normalize(title);
 const mentioned=skillTopics.filter(([,pattern])=>pattern.test(vacancy));
 const areas=new Set(roleAreas.filter(([,pattern])=>pattern.test(role)).map(([name])=>name));
 const suggestions=[];
 for(const program of programs){
  const content=normalize(program.title+' '+program.summary);
  const topics=mentioned.filter(([,pattern])=>pattern.test(content)).map(([name])=>name);
  if(!topics.length&&!areas.has(program.area))continue;
  const reason=topics.length?'Tema mencionado en la vacante: '+topics.join(', '):'Área relacionada con el puesto: '+program.area;
  const score=topics.length*20+(areas.has(program.area)?5:0)+(levels.get(program.type)??0)+(program.country===HOME?2:0);
  suggestions.push({program,reason,score});
 }
 suggestions.sort((a,b)=>b.score-a.score||language.compare(a.program.title,b.program.title));
 return suggestions;
}

function trainingData(request){
 let pending;
 return ()=>{
  pending??=(async()=>{
   const url=new URL(CATALOGO,import.meta.url);
   const response=await request(url.href,{credentials:'same-origin',cache:'no-cache'});
   if(!response.ok)throw Error('catalog unavailable');
   const data=await response.json();
   if(!Array.isArray(data?.programs))throw Error('invalid catalog');
   return {programs:data.programs.map(normalizeProgram).filter(Boolean),
    sources:Array.isArray(data.sources)?data.sources.map(normalizeSource).filter(Boolean):[]};
  })().catch(error=>{pending=undefined;throw error});
  return pending;
 };
}

export function trainingCatalog(request){
 const readData=trainingData(request);
 return async()=>(await readData()).programs;
}

export function bindTraining(panel,request=fetch,readCatalog,readSources){
 if(!readCatalog){
  const readData=trainingData(request);
  readCatalog=async()=>(await readData()).programs;
  readSources=async()=>(await readData()).sources;
 }
 const keyword=panel.querySelector('#formacion-query');
 const type=panel.querySelector('#formacion-type');
 const area=panel.querySelector('#formacion-area');
 const department=panel.querySelector('#formacion-department');
 const country=panel.querySelector('#formacion-country');
 const international=panel.querySelector('#formacion-international');
 const institution=panel.querySelector('#formacion-institution');
 const institutionType=panel.querySelector('#formacion-institution-type');
 const mode=panel.querySelector('#formacion-mode');
 const reset=panel.querySelector('#formacion-reset');
 const retry=panel.querySelector('#formacion-retry');
 const status=panel.querySelector('#formacion-status');
 const list=panel.querySelector('#formacion-list');
 const relatedNote=panel.querySelector('#formacion-related-note');
 const relatedTitle=panel.querySelector('#formacion-related-title');
 const clearRelated=panel.querySelector('#formacion-related-clear');
 let programs,related,loading=false;
 const fields=[keyword,type,area,department,mode,institution,institutionType,country];
 const matchesCountry=program=>!country.value||(country.value==='extranjero'
  ?program.country!==HOME:program.country===country.value);
 const element=(tag,text,className)=>{
  const node=document.createElement(tag);
  if(text)node.textContent=text;
  if(className)node.className=className;
  return node;
 };
 function officialLink(href,text,label){
  const link=element('a',text);
  link.href=href;
  link.target='_blank';
  link.rel='noopener noreferrer';
  link.setAttribute('aria-label',label);
  return link;
 }
 function render(){
  if(!programs)return;
  relatedNote.hidden=!related;
  if(related)relatedTitle.textContent='Formación relacionada con: '+related.title;
  panel.querySelector('#formacion-exterior-note').hidden=PAIS!=='PE'||country.value==='Perú';
  const terms=normalize(keyword.value).trim().split(/\s+/).filter(Boolean);
  const candidates=related?related.programs:programs;
  const matches=candidates.filter(program=>{
   const haystack=normalize([program.title,program.type,program.area,program.institution,program.summary,program.country,...program.departments,...program.modes].join(' '));
   return matchesCountry(program)&&(!type.value||program.type===type.value)&&(!area.value||program.area===area.value)&&
    (!department.value||program.departments.includes(department.value))&&(!mode.value||program.modes.includes(mode.value))&&
    (!institution.value||program.institution===institution.value)&&
    (!institutionType.value||program.institutionType===institutionType.value)&&
    terms.every(term=>haystack.includes(term));
  });
  const cards=matches.map(program=>{
   const item=element('li',null,'formacion-card');
   const place=[program.country,program.departments.join(', '),...program.modes].filter(Boolean).join(' · ');
   const links=element('div',null,'formacion-card-links');
   links.append(officialLink(program.url,'Ver programa','Consultar '+program.title+' en '+program.institution));
   if(program.admissionsUrl&&program.admissionsUrl!==program.url)links.append(
    officialLink(program.admissionsUrl,'Consultar admisión','Consultar admisión de '+program.title));
   const facts=[program.starts,program.duration,program.price].filter(value=>typeof value==='string'&&value.trim());
   item.append(element('span',program.type,'pill'),element('h3',program.title),
    element('p',program.institution,'formacion-institution'),element('p',place,'muted'),
    element('p',program.summary));
   if(facts.length)item.append(element('p',facts.join(' · '),'muted'));
   item.append(links);
   return item;
  });
  list.replaceChildren(...cards);
  status.textContent=matches.length===1?'1 programa en el catálogo.':matches.length
   ?matches.length+' programas en el catálogo.':'No hay programas que coincidan con esos filtros.';
 }
 function addOptions(select,values){
  for(const value of [...new Set(values.filter(Boolean))].sort(language.compare))select.add(new Option(value,value));
 }
 function mountDirectory(sources){
  if(!sources.length)return;
  const directory=element('details',null,'formacion-card');
  const entries=element('ul');
  for(const source of sources){
   const entry=element('li');
   entry.append(officialLink(source.url,source.name,'Abrir catálogo de '+source.name),
    element('p',source.summary,'muted'));
   entries.append(entry);
  }
  directory.append(element('summary','Catálogos de cursos en '+HOME+' ('+sources.length+')'),entries);
  list.before(directory);
 }
 function updateInstitutions(){
  if(!programs)return;
  const previous=institution.value;
  const choices=programs.filter(program=>matchesCountry(program)&&(!institutionType.value||program.institutionType===institutionType.value));
  institution.replaceChildren(new Option('Todas las instituciones',''));
  addOptions(institution,choices.map(program=>program.institution));
  if([...institution.options].some(option=>option.value===previous))institution.value=previous;
 }
 async function load(){
  if(programs||loading)return;
  loading=true;
  retry.hidden=true;
  status.textContent='Cargando programas de formación…';
  try{
   const [catalog,sources]=await Promise.all([readCatalog(),readSources?.()??[]]);
   programs=catalog;
   const institutionTypesInMenu=new Set([...institutionType.options].map(option=>option.value));
   addOptions(institutionType,programs.map(program=>program.institutionType).filter(value=>!institutionTypesInMenu.has(value)));
   if(programs.some(program=>program.institutionType==='Entidad pública'))institutionType.options[0].textContent='Todos los tipos';
   mountDirectory(sources);
   addOptions(country,programs.map(program=>program.country));
   addOptions(area,programs.map(program=>program.area));
   addOptions(department,programs.flatMap(program=>program.departments));
   addOptions(mode,programs.flatMap(program=>program.modes));
   updateInstitutions();
   render();
  }catch{
   status.textContent='No se pudo cargar el catálogo de formación.';
   retry.hidden=false;
  }finally{loading=false}
 }
 keyword.addEventListener('input',render);
 function syncCountry(){
  department.disabled=Boolean(country.value&&country.value!==HOME);
  if(department.disabled)department.value='';
  updateInstitutions();
 }
 institutionType.addEventListener('change',updateInstitutions);
 country.addEventListener('change',syncCountry);
 international.addEventListener('click',()=>{
  related=undefined;
  for(const field of fields)field.value='';
  country.value='extranjero';
  syncCountry();
  render();
 });
 for(const select of fields.slice(1))select.addEventListener('change',render);
 reset.addEventListener('click',()=>{
  related=undefined;
  for(const field of fields)field.value='';
  syncCountry();
  render();
  keyword.focus();
 });
 clearRelated.addEventListener('click',()=>{related=undefined;render()});
 panel.addEventListener('postula:formacion-vacante',event=>{
  related=event.detail;
  for(const field of fields)field.value='';
  syncCountry();
  render();
  load();
 });
 retry.addEventListener('click',load);
 return load;
}

export function bindVacancyTraining(container,panel,readCatalog,openTraining){
 container.addEventListener('toggle',async event=>{
  const disclosure=event.target;
  if(!disclosure.matches?.('.vacancy-training')||!disclosure.open||disclosure.dataset.loaded)return;
  disclosure.dataset.loaded='true';
  const content=disclosure.querySelector('.vacancy-training-content');
  const status=disclosure.querySelector('.vacancy-training-status');
  status.textContent='Consultando Formación…';
  try{
   const matches=relatedTraining(await readCatalog(),disclosure.dataset.title,disclosure.dataset.requirements);
   if(!disclosure.isConnected)return;
   if(!matches.length){
    status.textContent='Aún no hay programas relacionados con esta vacante en el catálogo.';
    return;
   }
   const list=document.createElement('ul');
   for(const {program,reason} of matches.slice(0,3)){
    const row=document.createElement('li'),link=document.createElement('a'),note=document.createElement('p');
    link.textContent=program.title+' · '+program.institution;
    link.href=program.url;
    link.target='_blank';
    link.rel='noopener noreferrer';
    note.className='muted';
    note.textContent=reason+'.';
    row.append(link,note);
    list.append(row);
   }
   status.textContent='';
   const button=document.createElement('button');
   button.type='button';
   button.className='secondary';
   button.textContent='Ver en Formación ('+matches.length+')';
   button.addEventListener('click',()=>{
    openTraining();
    panel.dispatchEvent(new CustomEvent('postula:formacion-vacante',{
     detail:{title:disclosure.dataset.title,programs:matches.map(match=>match.program)}
    }));
    panel.querySelector('#formacion-title').focus();
   });
   content.append(list,button);
  }catch{
   delete disclosure.dataset.loaded;
   status.textContent='No se pudo abrir Formación. Cierra esta sección y vuelve a abrirla para reintentar.';
  }
 },true);
}

const trainingPanel=typeof document==='undefined'?null:document.getElementById('formacion');
if(trainingPanel){
 const readData=trainingData(fetch);
 const readCatalog=async()=>(await readData()).programs;
 const loadTraining=bindTraining(trainingPanel,fetch,readCatalog,async()=>(await readData()).sources);
 const vacancyResults=document.getElementById('postula-results-cards');
 if(vacancyResults)bindVacancyTraining(vacancyResults,trainingPanel,readCatalog,()=>document.querySelector('#nav [data-tab="formacion"]').click());
 document.querySelectorAll('[data-tab="formacion"]').forEach(button=>button.addEventListener('click',loadTraining));
 if(!trainingPanel.classList.contains('hidden'))loadTraining();
}
