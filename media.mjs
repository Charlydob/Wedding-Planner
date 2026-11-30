const MiB=1024*1024;
const formats=new Map([
  ['image/jpeg',{limit:2*MiB,valid:b=>b.subarray(0,3).equals(Buffer.from('ffd8ff','hex'))}],
  ['image/png',{limit:2*MiB,valid:b=>b.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))}],
  ['image/webp',{limit:2*MiB,valid:b=>b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP'}],
  ['video/mp4',{limit:15*MiB,valid:b=>b.toString('ascii',4,8)==='ftyp'}],
  ['video/webm',{limit:15*MiB,valid:b=>b.subarray(0,4).equals(Buffer.from('1a45dfa3','hex'))}]
]);
export async function readMedia(req,pro,fail){
  const mime=req.headers['content-type'];
  if(!formats.has(mime)) fail(415,'Usa JPEG, PNG, WebP, MP4 o WebM.');
  if(mime.startsWith('video/')&&!pro) fail(403,'Subir vídeo requiere Pro.');
  const {limit,valid}=formats.get(mime);
  if(Number(req.headers['content-length'])>limit) fail(413,'Archivo demasiado grande.');
  const chunks=[];
  let size=0;
  for await(const chunk of req){
    size+=chunk.length;
    if(size>limit) fail(413,'Archivo demasiado grande.');
    chunks.push(chunk);
  }
  const bytes=Buffer.concat(chunks);
  if(!valid(bytes)) fail(415,'El contenido no coincide con el formato.');
  return {mime,bytes};
}
export function sendMedia(req,res,row,fail){
  const total=row.bytes.length;
  const range=req.headers.range;
  let start=0,end=total-1;
  if(range){
    const match=/^bytes=(\d*)-(\d*)$/.exec(range);
    if(!match||!match[1]&&!match[2]) fail(416,'Intervalo de reproducción inválido.');
    if(match[1]){
      start=Number(match[1]);
      if(match[2]) end=Math.min(end,Number(match[2]));
    }else start=Math.max(0,total-Number(match[2]));
    if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>end||start>=total) fail(416,'Intervalo de reproducción inválido.');
  }
  res.writeHead(range?206:200,{'Content-Type':row.mime,'Content-Length':end-start+1,'Accept-Ranges':'bytes',
    ...(range?{'Content-Range':'bytes '+start+'-'+end+'/'+total}:{})});
  res.end(row.bytes.subarray(start,end+1));
}
