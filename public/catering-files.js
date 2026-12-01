import {reportMetadata} from './catering.js';
import {zipSync,strToU8} from '/vendor/fflate.js';

const xlsxType='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const ns='http://schemas.openxmlformats.org/';
const main=ns+'spreadsheetml/2006/main';
const rel=ns+'officeDocument/2006/relationships';
const rootRel=ns+'package/2006/relationships';
const header='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const xml=value=>String(value??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'})[c]);

function workbook(report){
  const sheets=[{title:'Datos del informe',columns:['Dato','Valor'],rows:reportMetadata(report)},...report.sections];
  const data={};
  const put=(name,value)=>{data[name]=strToU8(header+value);};
  const overrides=[
    ['/xl/workbook.xml','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml'],
    ['/xl/styles.xml','application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml'],
    ...sheets.map((_,i)=>['/xl/worksheets/sheet'+(i+1)+'.xml','application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml'])
  ];
  put('[Content_Types].xml','<Types xmlns="'+ns+'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'+overrides.map(([part,type])=>'<Override PartName="'+part+'" ContentType="'+type+'"/>').join('')+'</Types>');
  put('_rels/.rels','<Relationships xmlns="'+rootRel+'"><Relationship Id="id1" Type="'+rel+'/officeDocument" Target="xl/workbook.xml"/></Relationships>');
  put('xl/workbook.xml','<workbook xmlns="'+main+'" xmlns:r="'+rel+'"><sheets>'+sheets.map((sheet,i)=>'<sheet name="'+xml(sheet.title)+'" sheetId="'+(i+1)+'" r:id="id'+(i+1)+'"/>').join('')+'</sheets></workbook>');
  put('xl/_rels/workbook.xml.rels','<Relationships xmlns="'+rootRel+'">'+sheets.map((_,i)=>'<Relationship Id="id'+(i+1)+'" Type="'+rel+'/worksheet" Target="worksheets/sheet'+(i+1)+'.xml"/>').join('')+'<Relationship Id="styles" Type="'+rel+'/styles" Target="styles.xml"/></Relationships>');
  put('xl/styles.xml','<styleSheet xmlns="'+main+'"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF823F32"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf xfId="0"/><xf xfId="0" fontId="1" fillId="2" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>');
  for(const [i,sheet] of sheets.entries()){
    const rows=[sheet.columns,...sheet.rows];
    const cells=rows.map((row,j)=>'<row r="'+(j+1)+'">'+row.map((value,k)=>{
      const position=String.fromCharCode(65+k)+(j+1),style=j===0?' s="1"':'';
      return typeof value==='number'?'<c r="'+position+'"'+style+'><v>'+value+'</v></c>':
        '<c r="'+position+'"'+style+' t="inlineStr"><is><t xml:space="preserve">'+xml(value)+'</t></is></c>';
    }).join('')+'</row>').join('');
    const widths=sheet.columns.map((label,k)=>{
      const width=Math.min(46,Math.max(12,label.length+2,...sheet.rows.map(row=>String(row[k]??'').length+1)));
      return '<col min="'+(k+1)+'" max="'+(k+1)+'" width="'+width+'" customWidth="1"/>';
    }).join('');
    put('xl/worksheets/sheet'+(i+1)+'.xml','<worksheet xmlns="'+main+'"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>'+widths+'</cols><sheetData>'+cells+'</sheetData></worksheet>');
  }
  return zipSync(data);
}

function pdf(report){
  if(!globalThis.jspdf?.jsPDF) throw Error('El generador de PDF no está disponible.');
  const doc=new globalThis.jspdf.jsPDF({unit:'mm',format:'a4',compress:true});
  const margin=17,right=193,end=276;
  let y=0;
  const page=()=>{
    doc.setFillColor('#823f32');doc.rect(0,0,210,4,'F');
    doc.setFont('helvetica','bold');doc.setFontSize(19);doc.setTextColor('#492c25');doc.text('Informe de catering',margin,19);
    y=29;doc.setFont('helvetica','normal');doc.setFontSize(9);
    for(const [key,value] of reportMetadata(report)){
      for(const line of doc.splitTextToSize(key+' · '+value,right-margin)){doc.text(line,margin,y);y+=4.6;}
    }
    y+=5;
  };
  page();
  for(const section of report.sections){
    const count=section.columns.length,width=(right-margin)/count;
    const row=(cells,heading=false)=>{
      doc.setFont('helvetica',heading?'bold':'normal');doc.setFontSize(count>4?8:9);
      const lines=cells.map(cell=>doc.splitTextToSize(String(cell??''),width-4));
      const maxLines=Math.max(1,...lines.map(column=>column.length));
      let next=0;
      do{
        if(!heading&&y+7>end){doc.addPage();page();caption(true);row(section.columns,true);}
        const take=Math.min(maxLines-next,Math.max(1,Math.floor((end-y-3)/3.9)));
        const height=take*3.9+3;
        doc.setFillColor(heading?'#eee0d8':'#faf6f1');doc.rect(margin,y,right-margin,height,'F');
        doc.setTextColor('#392822');doc.setFont('helvetica',heading?'bold':'normal');doc.setFontSize(count>4?8:9);
        lines.forEach((column,i)=>doc.text(column.slice(next,next+take),margin+i*width+2,y+4.2));
        y+=height+.55;next+=take;
      }while(next<maxLines);
    };
    function caption(continuation=false){
      doc.setFont('helvetica','bold');doc.setFontSize(11);doc.text(section.title+(continuation?' (continuación)':''),margin,y);y+=4;
    }
    if(y+16>end){doc.addPage();page();}
    caption();row(section.columns,true);
    for(const entry of section.rows) row(entry);
    if(!section.rows.length){doc.setFont('helvetica','normal');doc.setFontSize(9);doc.text('Sin registros en esta sección.',margin,y+4);y+=7;}
    y+=7;
  }
  for(let number=1;number<=doc.getNumberOfPages();number++){
    doc.setPage(number);doc.setFontSize(8);doc.setTextColor('#69534d');doc.text(number+' / '+doc.getNumberOfPages(),right,287,{align:'right'});
  }
  return doc.output('blob');
}

function csv(report){
  const quote=value=>{
    let content=String(value??'');
    if(/^\s*[=+@-]|^[\t\r\n]/.test(content)) content="'"+content;
    return '"'+content.replaceAll('"','""')+'"';
  };
  const tables=report.sections.flatMap(section=>[[section.title],section.columns,...section.rows,[]]);
  return '\uFEFF'+[...reportMetadata(report),[],...tables].map(row=>row.map(quote).join(',')).join('\r\n');
}

export function reportFile(report,format){
  if(format==='pdf') return new File([pdf(report)],'informe-catering.pdf',{type:'application/pdf'});
  if(format==='xlsx') return new File([workbook(report)],'informe-catering.xlsx',{type:xlsxType});
  return new File([csv(report)],'informe-catering.csv',{type:'text/csv;charset=utf-8'});
}
