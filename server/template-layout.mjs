const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Values are escaped before interpolation so a name or form answer cannot add
// table cells, approval rows, headings or page-break directives to a template.
export const escapeTemplateValue=value=>String(value??'').replace(/\\/g,'\\\\').replace(/[|*_[\]#]/g,char=>'\\'+char).replace(/\r\n?|\n/g,'[[br]]');
const inline=s=>{
  const present=new Set(s);let markerCode=0xE000;while(present.has(String.fromCodePoint(markerCode)))markerCode++;const marker=String.fromCodePoint(markerCode),literals=[];
  const protectedText=s.replace(/\\([\\|*_[\]#])/g,(_,literal)=>{const index=literals.push(literal)-1;return marker+index+marker;});
  let output=escape(protectedText).replace(/\[\[br\]\]/g,'<br>').replace(/\*\*([^*\n]+)\*\*/g,'<strong>$1</strong>').replace(/__([^_\n]+)__/g,'<u>$1</u>');
  for(let index=0;index<literals.length;index++)output=output.replaceAll(marker+index+marker,escape(literals[index]));return output;
};
function tableCells(line){const cells=[];let cell='';for(let index=0;index<line.length;index++){const char=line[index];if(char==='\\'&&index+1<line.length){cell+=char+line[++index];continue;}if(char==='|'){cells.push(cell);cell='';}else cell+=char;}cells.push(cell);return cells;}
// A deliberately small, escaped layout vocabulary; raw HTML and executable content are never interpreted.
export function renderSafeContent(content,{layoutProfile='default'}={}){
  const paragraphs=String(content||'').replaceAll('\r','').split(/\n\s*\n/);return paragraphs.map(paragraph=>{
    if(paragraph.trim()==='[[pagebreak]]')return '<div class="page-break"></div>';
    if(paragraph.trim()==='[[signature]]')return '<div class="manual-signature">التوقيع / Signature: __________________________</div>';
    const lines=paragraph.split('\n');
    if(lines.length>=2&&lines.every(line=>line.trim().startsWith('|')&&line.trim().endsWith('|'))){
      const rows=lines.map(line=>tableCells(line.trim().slice(1,-1))),columns=Math.min(20,Math.max(...rows.map(row=>row.length))),company=layoutProfile==='company_form_v1';
      if(company&&(rows.length>500||rows.some(row=>row.length>20)))return '<div class="paragraph">'+lines.map(inline).join('<br>')+'</div>';
      const rendered=rows.map((row,index)=>'<tr>'+row.map(cell=>`<${index===0?'th':'td'}${company&&index===0&&row.length===1&&columns>1?` colspan="${columns}"`:''}>${inline(cell.trim())}</${index===0?'th':'td'}>`).join('')+'</tr>');
      return company?'<table class="form-table"><thead>'+rendered[0]+'</thead><tbody>'+rendered.slice(1).join('')+'</tbody></table>':'<table class="form-table"><tbody>'+rendered.join('')+'</tbody></table>';
    }
    if(paragraph.startsWith('## '))return '<h2>'+inline(paragraph.slice(3))+'</h2>';
    return '<div class="paragraph">'+lines.map(inline).join('<br>')+'</div>';
  }).join('');
}
