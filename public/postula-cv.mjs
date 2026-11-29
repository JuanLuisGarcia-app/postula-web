const sectionNames=new Map([
 ['perfil','Perfil profesional'],['perfil profesional','Perfil profesional'],['resumen','Perfil profesional'],['sobre mi','Perfil profesional'],
 ['experiencia','Experiencia laboral'],['experiencia laboral','Experiencia laboral'],['experiencia profesional','Experiencia laboral'],
 ['educacion','Formación académica'],['formacion','Formación académica'],['formacion academica','Formación académica'],['estudios','Formación académica'],
 ['habilidades','Habilidades'],['competencias','Habilidades'],['cursos','Cursos y certificaciones'],
 ['certificaciones','Cursos y certificaciones'],['idiomas','Idiomas'],['contacto','Contacto']
]);
const fold=text=>text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const heading=text=>sectionNames.get(fold(text.replace(/:$/,'').trim()));
const actionWords=/\b(lidere|gestione|implemente|desarrolle|reduje|aumente|coordine|ejecute|mejore|supervise|construi|disene)\b/i;
export const maxCharacters=60000;
export const maxFileBytes=10*1024*1024;

export function reviewCv(input){
 const lines=input.trim().split(/\r?\n/).map(line=>line.trim().replace(/[ \t]+/g,' '));
 const formatted=[];
 const sections=new Set();
 for(const line of lines){
  const title=heading(line);
  if(title){
   sections.add(title);
   if(formatted.length&&formatted.at(-1)!=='')formatted.push('');
   formatted.push(title,'');
  }else if(line){
   formatted.push(line.replace(/^(?:[-*•●▪◦]|\u2013|\u2014)\s+/u,'• '));
  }else if(formatted.at(-1)){
   formatted.push('');
  }
 }
 const text=formatted.join('\n').trim();
 const suggestions=[];
 if(!/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i.test(input))suggestions.push('Incluye un correo profesional para que puedan contactarte.');
 if(!sections.has('Perfil profesional'))suggestions.push('Añade un perfil breve con tu especialidad, experiencia y tipo de puesto que buscas.');
 if(!sections.has('Experiencia laboral'))suggestions.push('Incluye una sección de experiencia. Si estás empezando, puedes mencionar prácticas, proyectos o voluntariado.');
 if(!sections.has('Formación académica'))suggestions.push('Identifica tu formación académica e indica el programa y la institución.');
 if(!sections.has('Habilidades'))suggestions.push('Agrupa las herramientas y habilidades relevantes para la vacante en una sección breve.');
 if(!actionWords.test(fold(input)))suggestions.push('Describe tus aportes con verbos de acción y añade resultados medibles cuando puedas sustentarlos.');
 if(!suggestions.length)suggestions.push('Revisa que el primer tercio del CV muestre lo más relevante para el puesto y confirma las fechas antes de enviarlo.');
 return {text,suggestions};
}

export async function readPdfText(bytes,pdf,standardFontDataUrl){
 const task=pdf.getDocument({data:new Uint8Array(bytes),isEvalSupported:false,useWasm:false,disableFontFace:true,standardFontDataUrl});
 try{
  const document=await task.promise;
  if(document.numPages>30)throw Error('El PDF supera las 30 páginas. Carga una versión más corta o pega el texto.');
  const pages=[];
  for(let number=1;number<=document.numPages;number++){
   const page=await document.getPage(number);
   const {items}=await page.getTextContent();
   const lines=[];
   let line='',lastY;
   for(const item of items){
    if(typeof item.str!=='string')continue;
    const y=item.transform[5];
    if(line&&lastY!==undefined&&Math.abs(y-lastY)>3){
     lines.push(line.trim());
     line='';
    }
    if(item.str)line+=(line&&!line.endsWith(' ')&&!item.str.startsWith(' ')?' ':'')+item.str;
    if(item.hasEOL){
     if(line)lines.push(line.trim());
     line='';
    }
    lastY=y;
   }
   if(line)lines.push(line.trim());
   pages.push(lines.join('\n'));
  }
  return pages.join('\n\n');
 }finally{await task.destroy()}
}

export function cvRtf(text){
 const escape=value=>value.replace(/[\\{}]|[^\x20-\x7E]/g,character=>{
  if(/[\\{}]/.test(character))return '\\'+character;
  const code=character.charCodeAt(0);
  return '\\u'+(code>32767?code-65536:code)+'?';
 });
 const paragraphs=text.split(/\r?\n/).map((line,index)=>{
  const style=index===0?'\\b\\fs34 ':heading(line)?'\\b\\fs25 ':'\\fs22 ';
  return '\\pard\\sa120 '+style+escape(line)+'\\b0\\par';
 });
 return '{\\rtf1\\ansi\\ansicpg1252\\uc1\\deff0{\\fonttbl{\\f0 Arial;}}\\f0\n'+paragraphs.join('\n')+'}';
}

let wordReader;
async function readCv(file){
 const extension=file.name.toLowerCase().split('.').at(-1);
 if(!['txt','pdf','docx'].includes(extension))throw Error('Elige un archivo PDF, DOCX o TXT.');
 if(!file.size||file.size>maxFileBytes)throw Error('El archivo debe tener contenido y pesar hasta 10 MB.');
 if(extension==='txt')return file.text();
 if(extension==='pdf'){
  const pdf=await import('./cv-vendor/pdf.min.mjs');
  pdf.GlobalWorkerOptions.workerSrc=new URL('./cv-vendor/pdf.worker.min.mjs',import.meta.url).href;
  const fonts=new URL('./cv-vendor/standard_fonts/',import.meta.url).href;
  return readPdfText(await file.arrayBuffer(),pdf,fonts);
 }
 wordReader??=new Promise((resolve,reject)=>{
  const script=document.createElement('script');
  script.src=new URL('./cv-vendor/mammoth.browser.min.js',import.meta.url).href;
  script.onload=()=>globalThis.mammoth?resolve(globalThis.mammoth):reject(Error('El lector de Word no está disponible.'));
  script.onerror=()=>reject(Error('No se pudo cargar el lector de Word.'));
  document.head.append(script);
 }).catch(error=>{wordReader=null;throw error});
 const mammoth=await wordReader;
 const result=await mammoth.extractRawText({arrayBuffer:await file.arrayBuffer()},{externalFileAccess:false});
 return result.value;
}

export function bindCv(panel){
 const file=panel.querySelector('#cv-file');
 const editor=panel.querySelector('#cv-editor');
 const status=panel.querySelector('#cv-status');
 const review=panel.querySelector('#cv-review');
 const suggestions=panel.querySelector('#cv-suggestions');
 const download=panel.querySelector('#cv-download');
 const print=panel.querySelector('#cv-print-action');
 let readSequence=0;
 const updateActions=()=>{
  const empty=!editor.value.trim();
  review.disabled=download.disabled=print.disabled=empty;
 };
 editor.addEventListener('input',()=>{
  readSequence++;
  file.value='';
  status.textContent='';
  suggestions.replaceChildren();
  updateActions();
 });
 file.addEventListener('change',async()=>{
  const selected=file.files[0];
  if(!selected)return;
  const sequence=++readSequence;
  status.textContent='Leyendo el archivo…';
  try{
   const text=(await readCv(selected)).trim();
   if(sequence!==readSequence)return;
   if(!text)throw Error('El archivo no contiene texto seleccionable. Si es un PDF escaneado, pega el texto en el editor.');
   if(text.length>maxCharacters)throw Error('El texto supera los 60 000 caracteres. Prueba con un CV más corto.');
   editor.value=text;
   suggestions.replaceChildren();
   status.textContent='Texto cargado. Puedes editarlo o mejorar su formato.';
   updateActions();
  }catch(error){
   if(sequence!==readSequence)return;
   status.textContent=error?.message&&/^(?:Elige|El archivo|El PDF|El texto|El lector|No se pudo cargar el lector)/.test(error.message)
    ?error.message:'No se pudo leer el archivo. Verifica que se abra correctamente o pega el texto.';
  }finally{if(sequence===readSequence)file.value=''}
 });
 review.addEventListener('click',()=>{
  const result=reviewCv(editor.value);
  editor.value=result.text;
  suggestions.replaceChildren(...result.suggestions.map(tip=>{
   const item=document.createElement('li');
   item.textContent=tip;
   return item;
  }));
  status.textContent='Formato revisado. Verifica tus datos y aplica las sugerencias antes de exportar.';
 });
 download.addEventListener('click',()=>{
  const url=URL.createObjectURL(new Blob([cvRtf(editor.value.trim())],{type:'application/rtf'}));
  const link=document.createElement('a');
  link.href=url;
  link.download='CV-POSTULA.rtf';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
  status.textContent='CV preparado para descargar en formato editable.';
 });
 print.addEventListener('click',()=>{
  panel.querySelector('#cv-print').textContent=editor.value.trim();
  window.print();
 });
 updateActions();
}

const cvPanel=typeof document==='undefined'?null:document.getElementById('cv');
if(cvPanel)bindCv(cvPanel);
