// La selección de sector limita el selector de empresas sin borrar las fuentes.
(() => {
 const sector=document.getElementById('postula-sector');
 const company=document.getElementById('official-company');
 const original=[...company.options].map(o=>({value:o.value,label:o.textContent}));
 const groups={ingenieria:['AECOM2','AFRY'],industria:['SGS','Statkraft1','BoschGroup','VeoliaEnvironnementSA'],comercio:['HMGroup','RedBull','grupomariposa1','DeliveryHero'],servicios:['Inetum2','NielsenIQ','Expeditors'],hoteleria:['AccorHotel']};
 sector.addEventListener('change',()=>{
  const previous=company.value;
  company.replaceChildren();
  for(const item of original){
   if(item.value && sector.value && !groups[sector.value]?.includes(item.value))continue;
   const option=document.createElement('option');option.value=item.value;option.textContent=item.label;company.append(option);
  }
  company.value=[...company.options].some(x=>x.value===previous)?previous:'';
 });
})();
