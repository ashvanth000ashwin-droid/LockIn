import { coachMarkdown,prepareCoachMarkdown } from './coach-markdown.mjs';

const text=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const control=(label,action,disabled=false)=>'<button type="button" class="btn" data-coach="'+action+'"'+(disabled?' disabled':'')+'>'+label+'</button>';

export function createCoach({render,preview,isActive}) {
  const state={threads:[],thread:null,messages:[],draft:'',personalize:false,busy:false,streaming:false,answer:'',notice:'',older:false,rename:false};
  async function request(action,payload={},stream=false) {
    const response=await fetch('/api/ai',{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...payload})
    });
    if(!response.ok) {
      const data=await response.json().catch(()=>({}));
      const retry=response.headers.get('Retry-After');
      throw Error((data.error??'AI Coach is unavailable.')+(response.status===429 && retry?' Try again in about '+retry+' seconds.':''));
    }
    return stream?response:response.json();
  }
  function update(){if(isActive()) render();}
  function scroll(){const list=document.querySelector('.coach-messages');if(list) list.scrollTop=list.scrollHeight;}
  async function loadThreads(){state.threads=(await request('list')).conversations;}
  async function loadMessages(before) {
    const data=await request('messages',{conversation:state.thread,before});
    state.messages=before?[...data.messages,...state.messages]:data.messages;
    state.older=data.messages.length===50;
  }
  async function run(fn) {
    if(preview || state.busy) return;
    state.busy=true;state.notice='';update();
    try {await fn();}
    catch(error){state.notice=error.message;}
    finally{state.busy=false;update();}
  }
  async function enter() {
    if(preview) return;
    await run(async()=>{
      await prepareCoachMarkdown();
      await loadThreads();
      if(!state.threads.some(row=>row.id===state.thread)) state.thread=state.threads[0]?.id??null;
      if(state.thread) await loadMessages();
    });
    scroll();
  }
  async function newThread() {
    state.thread=(await request('create')).id;
    state.messages=[];state.older=false;state.rename=false;
    await loadThreads();
  }
  async function send(prompt) {
    if(!state.thread) await newThread();
    const lastPosition=state.messages.at(-1)?.position??0;
    state.streaming=true;
    state.answer='';
    state.draft='';
    state.messages.push({role:'user',content:prompt,status:'complete'});
    update();scroll();
    let reader;
    let frame;
    function paintStream() {
      frame=undefined;
      const output=document.querySelector('[data-coach-stream]');
      if(output) {
        output.innerHTML=coachMarkdown(state.answer);
        scroll();
      }
    }
    try {
      const response=await request('send',{conversation:state.thread,content:prompt,personalize:state.personalize},true);
      reader=response.body.getReader();
      const decoder=new TextDecoder();
      let buffer='',completed=false;
      for (;;) {
        const {value,done}=await reader.read();
        if(done) break;
        buffer+=decoder.decode(value,{stream:true});
        let index;
        while((index=buffer.indexOf('\n'))>=0) {
          const event=JSON.parse(buffer.slice(0,index));
          buffer=buffer.slice(index+1);
          if(event.type==='error') throw Error(event.error);
          if(event.type==='done') completed=true;
          if(event.type==='delta') {
            state.answer+=event.content;
            frame??=requestAnimationFrame(paintStream);
          }
        }
      }
      if(!completed) throw Error('The stream closed before the reply completed.');
      await loadMessages();
      await loadThreads();
    } catch(error) {
      try {
        await loadMessages();
        if(!state.messages.some(row=>row.position>lastPosition && row.role==='user' && row.content===prompt)) state.draft=prompt;
      } catch {state.draft=prompt;}
      throw error;
    } finally {
      if(frame!==undefined) cancelAnimationFrame(frame);
      await reader?.cancel().catch(()=>{});
      reader?.releaseLock();
      state.streaming=false;state.answer='';
    }
  }
  function view(){
    const head='<header class="section-heading"><div><h1>AI Coach</h1><p>Study planning, explanations and mock interviews.</p></div></header>';
    if(preview) return head+'<section class="panel learning-panel"><p>Sign in to the authenticated app to use AI Coach.</p></section>';
    const disabled=state.busy?' disabled':'';
    const current=state.threads.find(row=>row.id===state.thread);
    const rows=state.messages.map(row=>'<article class="coach-message '+(row.role==='user'?'coach-user':'')+'"><strong>'+
      (row.role==='user'?'You':'Coach')+'</strong>'+
      (row.role==='user'?'<p class="coach-text">'+text(row.content)+'</p>':'<div class="coach-markdown">'+coachMarkdown(row.content)+'</div>')+
      (row.status==='failed'?'<p class="muted">Reply interrupted.</p>':row.status==='pending'?'<p class="muted">Reply pending. Refresh this chat to check its status.</p>':'')+'</article>').join('');
    return head+'<div class="coach-layout"><section class="panel learning-panel"><h2>Conversations</h2>'+
      '<div class="learning-actions">'+control('New chat','new',state.busy)+control('Refresh chats','refresh',state.busy)+'</div>'+
      '<label class="field"><span>Saved chat</span><select aria-label="Saved chat" data-coach-select'+disabled+'>'+
      '<option value="">Choose a chat</option>'+state.threads.map(row=>'<option value="'+text(row.id)+'"'+(row.id===state.thread?' selected':'')+'>'+text(row.title)+'</option>').join('')+'</select></label>'+
      (current?'<div class="learning-actions">'+control('Rename','rename',state.busy)+control('Delete','delete',state.busy)+'</div>':'')+
      (state.rename?'<form data-coach-form="rename"><label class="field"><span>Chat name</span><input name="title" maxlength="100" required value="'+text(current?.title)+'"></label><button class="btn"'+disabled+'>Save name</button></form>':'')+
      '</section><section class="panel learning-panel coach-chat" aria-label="Chat with AI Coach"><h2>'+text(current?.title??'New chat')+'</h2>'+
      '<p role="status">'+text(state.notice || (state.streaming?'Coach is replying…':state.busy?'Loading AI Coach…':''))+'</p>'+
      '<div class="coach-messages" tabindex="0" aria-label="Chat messages">'+
      (state.older?control('Load older messages','older',state.busy):'')+
      (rows || '<p class="muted">Try “Help me plan today” or “Interview me on database indexes.”</p>')+
      (state.streaming?'<article class="coach-message"><strong>Coach</strong><div class="coach-markdown" data-coach-stream>'+coachMarkdown(state.answer)+'</div></article>':'')+'</div>'+
      '<form data-coach-form="send"><label class="field"><span>Message</span><textarea name="message" aria-label="Message" rows="3" maxlength="2000" required'+disabled+'>'+text(state.draft)+'</textarea></label>'+
      '<label class="check-label"><input type="checkbox" name="personalize"'+(state.personalize?' checked':'')+disabled+'> Include my study summary with replies</label>'+
      '<p class="muted">Messages and recent chat history are sent to Groq. Study context is optional. Avoid including passwords or private notes.</p>'+
      '<button class="btn primary"'+disabled+'>Send message</button></form></section></div>';
  }
  function install(){
    document.addEventListener('click',event=>{
      const action=event.target.closest('[data-coach]')?.dataset.coach;
      if(!action || state.busy) return;
      if(action==='refresh') void enter();
      if(action==='new') void run(newThread);
      if(action==='rename'){state.rename=!state.rename;update();}
      if(action==='delete' && state.thread && confirm('Delete this chat and all its messages?')) void run(async()=>{
        await request('delete',{conversation:state.thread});
        state.thread=null;state.messages=[];state.older=false;state.rename=false;
        await loadThreads();
      });
      if(action==='older') void run(()=>loadMessages(state.messages[0]?.position));
    });
    document.addEventListener('change',event=>{
      if(event.target.matches('[data-coach-select]')) void run(async()=>{
        state.thread=event.target.value||null;state.rename=false;state.messages=[];state.older=false;
        if(state.thread) await loadMessages();
      }).then(scroll);
      if(event.target.matches('[data-coach-form="send"] [name="personalize"]')) state.personalize=event.target.checked;
    });
    document.addEventListener('input',event=>{
      if(event.target.matches('[data-coach-form="send"] textarea')) state.draft=event.target.value;
    });
    document.addEventListener('submit',event=>{
      const action=event.target.dataset.coachForm;
      if(!action) return;
      event.preventDefault();
      const values=new FormData(event.target);
      if(action==='send') {
        const prompt=String(values.get('message')??'').trim();
        if(prompt) void run(()=>send(prompt)).then(scroll);
      }
      if(action==='rename') void run(async()=>{
        await request('rename',{conversation:state.thread,title:values.get('title')});
        state.rename=false;await loadThreads();
      });
    });
  }
  return {view,enter,install};
}
