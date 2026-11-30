/* Server-owned selection shared by all dashboard viewers. */
(() => {
  const keys=['pi','agricon','canon'];
  const base=document.querySelector('meta[name="dashboard-api-base"]')?.content;
  const endpoint=base?new URL('/api/dashboard/organizations',base).href:'/api/dashboard/organizations';
  let revision=-1,loaded=false,saving=false,refreshing=false,serial=0,timer;
  function status(state,message){
    window.dispatchEvent(new CustomEvent('dashboard:orgsync',{detail:{state,message,canEdit:loaded&&!saving}}));
  }
  function accept(data,force=false){
    if(!Array.isArray(data.selected)||data.selected.length>keys.length||
       data.selected.some(key=>!keys.includes(key))||new Set(data.selected).size!==data.selected.length||
       !Number.isSafeInteger(data.revision)||data.revision<0)throw Error('Invalid shared settings.');
    if(data.revision<revision)return;
    revision=data.revision;loaded=true;
    const selected=keys.filter(key=>data.selected.includes(key));
    if(force||JSON.stringify(selected)!==JSON.stringify(window.DashboardOrgs.getSelected())){
      window.dispatchEvent(new CustomEvent('dashboard:organizations',{detail:{selected}}));
    }
  }
  async function request(method,payload){
    const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),loaded?10000:90000);
    try{
      const send=window.DashboardAPI?.fetch||fetch;
      const response=await send(endpoint,{method,cache:'no-store',signal:controller.signal,
        ...(payload?{headers:{'Content-Type':'application/json','X-Dashboard-Settings':'1'},body:JSON.stringify(payload)}:{})});
      const data=await response.json();
      if(!response.ok&&response.status!==409)throw Error('Shared settings request failed.');
      return {data,conflict:response.status===409};
    }finally{clearTimeout(timeout);}
  }
  const schedule=()=>{clearTimeout(timer);timer=setTimeout(refresh,5000);};
  async function refresh(){
    if(saving||refreshing)return;
    clearTimeout(timer);refreshing=true;
    const started=serial;
    if(!loaded)status('loading','Loading shared settings…');
    try{
      const {data}=await request('GET');
      if(started!==serial)return;
      accept(data);status('ready','Synced for everyone');
    }catch(_){
      if(started===serial)status('error','Shared settings unavailable. Please retry.');
    }finally{refreshing=false;schedule();}
  }
  async function save(selected){
    if(!loaded||saving||!Array.isArray(selected)||selected.length>keys.length||
       selected.some(key=>!keys.includes(key))||new Set(selected).size!==selected.length)return false;
    saving=true;serial++;clearTimeout(timer);status('saving','Saving for everyone…');
    try{
      const {data,conflict}=await request('PUT',{selected,revision});
      accept(data,true);saving=false;
      status(conflict?'error':'ready',conflict?'Changed by another viewer. Please try again.':'Saved for everyone');
      return !conflict;
    }catch(_){
      saving=false;
      // Restore checkbox state too; a failed write must never become a local preference.
      window.dispatchEvent(new CustomEvent('dashboard:organizations',{detail:{selected:window.DashboardOrgs.getSelected()}}));
      status('error','Couldn’t save for everyone. Please retry.');return false;
    }finally{saving=false;schedule();}
  }
  window.DashboardOrgSettings={refresh,save};
  window.addEventListener('focus',refresh);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
  refresh();
})();
