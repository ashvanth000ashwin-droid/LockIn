let renderMarkdown;
let loading;

export function prepareCoachMarkdown() {
  loading ??= import('./coach-markdown.bundle.mjs').then(module=>{
    renderMarkdown=module.renderCoachMarkdown;
  }).catch(()=>{
    // Keep the coach readable if the browser cannot load its formatting bundle.
    loading=undefined;
  });
  return loading;
}

export function coachMarkdown(content) {
  if (renderMarkdown) return renderMarkdown(content);
  const escaped=String(content??'').replace(/[&<>"']/g,char=>({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
  })[char]);
  return '<p class="coach-text">'+escaped+'</p>';
}
