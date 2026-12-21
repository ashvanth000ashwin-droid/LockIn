const escape = text => String(text).replace(/[&<>"']/g,char=>({
  '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
})[char]);

function inline(text) {
  return text.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*|\*[^*\n]+\*|\[[^\]\n]+\]\([^)\n]+\))/g).map((part,index)=>{
    if(index%2===0) return escape(part);
    if(part.startsWith('`')) return '<code>'+escape(part.slice(1,-1))+'</code>';
    if(part.startsWith('**')) return '<strong>'+escape(part.slice(2,-2))+'</strong>';
    if(part.startsWith('*')) return '<em>'+escape(part.slice(1,-1))+'</em>';
    const match=part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    try {
      const url=new URL(match[2]);
      if(!['https:','http:'].includes(url.protocol) || url.username || url.password) return escape(part);
      return '<a href="'+escape(url.href)+'" target="_blank" rel="noopener noreferrer">'+escape(match[1])+'</a>';
    } catch { return escape(part); }
  }).join('');
}

export function coachMarkdown(content) {
  const output=[];
  let code=null, list=null;
  function closeList(){ if(list){output.push('</'+list+'>');list=null;} }
  for(const line of String(content).replace(/\r\n/g,'\n').split('\n')) {
    if(/^\s*```/.test(line)) {
      closeList();
      if(code) {output.push('<pre><code>'+escape(code.join('\n'))+'</code></pre>');code=null;}
      else code=[];
      continue;
    }
    if(code) {code.push(line);continue;}
    const item=line.match(/^\s*(?:(\d+)\.|[-*])\s+(.+)$/);
    if(item) {
      const kind=item[1]?'ol':'ul';
      if(list!==kind) {closeList();list=kind;output.push('<'+kind+'>');}
      output.push('<li>'+inline(item[2])+'</li>');
      continue;
    }
    closeList();
    const heading=line.match(/^#{1,6}\s+(.+)$/);
    if(heading) output.push('<h3>'+inline(heading[1])+'</h3>');
    else if(line.trim()) output.push('<p>'+inline(line)+'</p>');
  }
  closeList();
  if(code) output.push('<pre><code>'+escape(code.join('\n'))+'</code></pre>');
  return output.join('');
}
