// Enlaces de búsqueda externos: NO son vacantes verificadas ni integraciones API.
export const PORTALS = Object.freeze([
  {id:'linkedin',name:'LinkedIn Empleos',origin:'https://www.linkedin.com',path:'/jobs/search/',mode:'query',params:{keyword:'keywords',location:'location'}},
  {id:'indeed',name:'Indeed Perú',origin:'https://pe.indeed.com',path:'/jobs',mode:'query',params:{keyword:'q',location:'l'}},
  {id:'computrabajo',name:'Computrabajo Perú',origin:'https://pe.computrabajo.com',path:'/',mode:'home'},
  {id:'bumeran',name:'Bumeran Perú',origin:'https://www.bumeran.com.pe',path:'/',mode:'home'},
  {id:'getonboard',name:'Get on Board',origin:'https://www.getonbrd.com',path:'/',mode:'home'},
  {id:'empleosperu',name:'Empleos Perú (MTPE)',origin:'https://www.empleosperu.gob.pe',path:'/',mode:'home'}
]);
export function portalLinks(keyword='',department='') {
 const q=String(keyword).trim().slice(0,80);
 const region=String(department).trim().slice(0,60);
 return PORTALS.map(portal=>{
   const url=new URL(portal.path,portal.origin);
   if(portal.mode==='query') {
     if(q) url.searchParams.set(portal.params.keyword,q);
     url.searchParams.set(portal.params.location,region&&region!=='Todos'?region+', Perú':'Perú');
   }
   return {id:portal.id,name:portal.name,url:url.toString(),filtered:portal.mode==='query'};
 });
}
