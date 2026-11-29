import {portalLinks} from './src/external-portals-v06.mjs';
const parent=document.getElementById('empleos');
const section=document.createElement('div');
section.className='note';section.id='postula-external-portals';section.style.marginTop='16px';
const title=document.createElement('h3');title.textContent='Buscar también en otros portales';
const explanation=document.createElement('p');explanation.className='muted';
explanation.textContent='Estos enlaces abren sitios externos. No son vacantes importadas ni verificadas por POSTULA. Algunos portales requieren ajustar los filtros dentro de su página.';
const links=document.createElement('div');links.id='postula-external-links';links.className='grid';
section.append(title,explanation,links);
parent.append(section);
function update() {
 const keyword=document.getElementById('ftexto').value;
 const department=document.getElementById('fdepto').value;
 links.replaceChildren();
 for(const portal of portalLinks(keyword,department)){
   const card=document.createElement('div');card.className='job';
   const link=document.createElement('a');link.href=portal.url;
   link.target='_blank';link.rel='noopener noreferrer';
   link.textContent='Buscar en '+portal.name;
   const hint=document.createElement('p');hint.className='fine';
   hint.textContent=portal.filtered?'Búsqueda externa con filtros sugeridos':'Abrir portal oficial y aplicar filtros allí';
   card.append(link,hint);links.append(card);
 }
}
document.getElementById('buscar').addEventListener('click',update);
document.getElementById('ftexto').addEventListener('change',update);
document.getElementById('fdepto').addEventListener('change',update);
update();
