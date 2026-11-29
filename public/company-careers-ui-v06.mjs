import {COMPANY_CAREERS,COMPANY_CAREERS_DIRECTORY} from './src/company-careers-v06.mjs';
const root=document.getElementById('empleos');
const box=document.createElement('div');box.className='note';box.id='postula-company-careers';box.style.marginTop='16px';
const heading=document.createElement('h3');heading.textContent='Portales de contratación de empresas';
const explanation=document.createElement('p');explanation.className='muted';explanation.textContent='Accesos oficiales adicionales. Estos enlaces no representan vacantes importadas ni verificadas por POSTULA.';
const integrated=document.getElementById('postula-company-links');
const links=integrated ?? document.createElement('div');
if(!integrated){links.className='grid';links.id='postula-company-links';}
function renderCompanies(target,companies,tag){
 for(const company of companies){
  const card=document.createElement(tag);card.className='job';
  card.dataset.company=company.name;
  const a=document.createElement('a');a.href=company.url;a.target='_blank';a.rel='noopener noreferrer';a.textContent=(company.action??'Buscar en')+' '+company.name+' ↗';
  const hint=document.createElement('p');hint.className='fine';hint.textContent=company.hint??'Portal de la empresa · aplica allí los filtros';
  card.append(a,hint);target.append(card);
 }
}
renderCompanies(links,COMPANY_CAREERS,integrated?'li':'div');
const directory=document.getElementById('postula-company-directory');
if(directory){
 renderCompanies(directory,COMPANY_CAREERS_DIRECTORY,'li');
 const filter=document.getElementById('postula-company-directory-filter');
 const empty=document.getElementById('postula-company-directory-empty');
 const normalize=value=>value.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('es').trim();
 filter.addEventListener('input',()=>{
  const query=normalize(filter.value);
  let matches=0;
  for(const item of directory.children){
   item.hidden=!normalize(item.dataset.company).includes(query);
   if(!item.hidden)matches++;
  }
  empty.hidden=matches>0;
 });
}
if(!integrated){box.append(heading,explanation,links);root.append(box);}
