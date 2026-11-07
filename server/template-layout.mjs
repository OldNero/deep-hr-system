const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const inline=s=>escape(s).replace(/\*\*([^*\n]+)\*\*/g,'<strong>$1</strong>').replace(/__([^_\n]+)__/g,'<u>$1</u>');
// A deliberately small, escaped layout vocabulary; raw HTML and executable content are never interpreted.
export function renderSafeContent(content){
  const paragraphs=String(content||'').replaceAll('\r','').split(/\n\s*\n/);return paragraphs.map(paragraph=>{
    if(paragraph.trim()==='[[pagebreak]]')return '<div class="page-break"></div>';
    if(paragraph.trim()==='[[signature]]')return '<div class="manual-signature">التوقيع / Signature: __________________________</div>';
    const lines=paragraph.split('\n');
    if(lines.length>=2&&lines.every(line=>line.trim().startsWith('|')&&line.trim().endsWith('|'))){return '<table class="form-table"><tbody>'+lines.map((line,i)=>'<tr>'+line.trim().slice(1,-1).split('|').map(cell=>`<${i===0?'th':'td'}>${inline(cell.trim())}</${i===0?'th':'td'}>`).join('')+'</tr>').join('')+'</tbody></table>';}
    if(paragraph.startsWith('## '))return '<h2>'+inline(paragraph.slice(3))+'</h2>';
    return '<div class="paragraph">'+lines.map(inline).join('<br>')+'</div>';
  }).join('');
}
