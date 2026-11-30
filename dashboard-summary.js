/* All-time summary strip, period-scoped source cards and weekly trends. */
(() => {
  let lastGood=null,loading=false,timer;
  const number=value=>new Intl.NumberFormat('en-IN').format(value);
  const count=value=>Number.isSafeInteger(value)&&value>=0;
  const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const one=selector=>document.querySelector('.overview '+selector);
  const write=(root,selector,value,unit='')=>root.querySelectorAll(selector).forEach(el=>{
    el.innerHTML=value==null?'—':number(value)+(unit?`<span style="font-size:24px">${unit}</span>`:'');
  });
  const weekLabel=day=>new Date(day+'T00:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',timeZone:'UTC'});
  window.DashboardSummary={header:'All time · Connecting live sources',status:'loading'};
  function selectedSummary(data){
    const selected=window.DashboardOrgs?.getSelected();
    if(!selected || data.sources.every(source=>selected.includes(source.key)))return data;
    const sources=data.sources.filter(source=>selected.includes(source.key));
    const metrics=Object.fromEntries(Object.entries(data.metrics).map(([key,metric])=>{
      if(key==='agents'){
        const live=sources.filter(source=>source.status==='live');
        return [key,{...metric,value:live.length,chat:live.filter(source=>source.kind!=='voice').length,
          voice:live.filter(source=>source.kind==='voice').length,configured:sources.length}];
      }
      const contributors=Object.fromEntries(Object.entries(metric.contributors||{}).filter(([key])=>selected.includes(key)));
      const parts=Object.values(contributors);
      return [key,{...metric,contributors,value:parts.every(count)?parts.reduce((sum,n)=>sum+n,0):null}];
    }));
    const weekly=selected.length?data.weekly.map(row=>{
      const parts=selected.map(key=>row.by_source?.[key]);
      return {...row,value:parts.every(count)?parts.reduce((sum,n)=>sum+n,0):null};
    }):[];
    return {...data,sources,metrics,weekly,
      overview:Object.fromEntries(Object.entries(data.overview).filter(([key])=>selected.includes(key))),
      stale:sources.some(source=>source.status==='stale'),complete:sources.every(source=>source.status!=='unavailable')};
  }
  function rows(card,selector,stages){
    const base=stages[0]?.count;
    card.querySelectorAll(selector).forEach((el,i)=>{
      const value=stages[i]?.count;
      el.querySelector('.val b').textContent=value==null?'—':number(value);
      el.querySelector('.val em').textContent=base&&value!=null?(value/base*100).toFixed(1)+'%':'—';
      el.querySelector('.fill').style.width=base&&value!=null?(value/base*100)+'%':'0%';
    });
  }
  function trend(el,records,field,accent,title,type='line',height=160,source='pi'){
    if(!el)return;
    if(!Array.isArray(records)){window.DashboardUI.empty(el,'Weekly chat counts unavailable');return;}
    if(!records.length){window.DashboardUI.empty(el,'No recorded activity');return;}
    const values=records.map(row=>row[field]);
    el.style.height=height+'px';
    const width=window.DashboardUI.chartWidth(el,556);
    el.innerHTML=svgTrend({w:width,h:height,min:0,max:Math.max(1,...values.filter(v=>v!=null))*(type==='bar'?1.12:1.25),
      weeks:records.map(row=>weekLabel(row.start)),periodLabel:window.DashboardUI.weeklyScope(records,{source}),title,type,shadeCount:4,dateLabelStep:3,dateLabelSize:12,labelSize:12,labelAll:true,
      fmt:value=>field==='median_seconds'?Number(value.toFixed(1))+'s':number(value),series:[{values}]},accent);
    el.title='12 calendar weeks · '+title+'. Last 4 reporting weeks highlighted; missing durations leave gaps.';
  }
  function renderTrends(card,data,source){
    const kpis=window.DashboardUI.allTimeKpis(data);
    card.querySelectorAll('[data-overview-kpi]').forEach(kpi=>{
      const row=kpi.querySelector('[data-overview-trend]');
      if(!row)return;
      row.dataset.direction='unknown';
      row.querySelector('b').textContent=!kpis?'Unavailable':source.status==='stale'?'Stale':'';
      row.querySelector('.comparison-label').hidden=true;
      row.title='All available source history. Period comparisons are not applied to all-time totals.';
    });
  }
  function renderCards(data){
    for(const source of data.sources){
      const card=one(`[data-source="${source.key}"]`),d=data.overview[source.key];
      if(!card)continue;
      card.dataset.status=source.status==='live'?'ready':source.status==='unavailable'?'error':'stale';
      const alert=card.querySelector('[data-source-alert]');
      if(alert){alert.hidden=source.status==='live';alert.textContent=source.status==='unavailable'?'Unavailable':source.status==='stale'?'Stale':'';}
      const scope=window.DashboardUI.periodLabel(source.key,d);
      card.title=`${scope} · ${source.label}. Updated ${source.last_updated||'not available'}. ${source.error||''}`;
      if(!d){
        card.querySelectorAll('.kpi .v,.val b,.val em').forEach(el=>el.textContent='—');
        card.querySelectorAll('.fill').forEach(el=>el.style.width='0%');
        card.querySelectorAll('.chart').forEach(el=>window.DashboardUI.empty(el,'Source unavailable'));
        card.querySelectorAll('[data-overview-change]').forEach(el=>{el.textContent='Unavailable';});
        card.querySelectorAll('[data-overview-trend] .comparison-label').forEach(el=>{el.hidden=true;});
        const p=card.querySelector('.insight p');if(p)p.textContent='Source unavailable. No totals inferred.';
        continue;
      }
      const kpis=window.DashboardUI.allTimeKpis(d), metrics=kpis?.metrics;
      if(source.key==='pi'){
        write(card,'[data-pi-orders-value]',metrics?.orders?.value);write(card,'[data-pi-interactions-value]',metrics?.interactions?.value);
        trend(card.querySelector('[data-pi-orders-mini]'),d.weekly_orders,'count','#2DBD7F','Orders per week','bar',160);
        rows(card,'[data-pi-funnel-row]',d.funnel.stages);
        write(card,'[data-pi-funnel-note]',null);
        const note=card.querySelector('[data-pi-funnel-note]');if(note)note.textContent=d.funnel.available?number(d.funnel.stages[0].count)+' journeys':'Unavailable';
        const p=card.querySelector('[data-pi-product-insight]');
        if(p)p.textContent=d.funnel.available?`${number(d.funnel.product_enquiries)} product-enquiry journeys.`:'Journey data unavailable.';
      }else if(source.key==='agricon'){
        for(const name of ['conversations','active_fas','processing_runs'])write(card,`[data-agricon-value="${name}"]`,metrics?.[name]?.value);
        trend(card.querySelector('[data-agricon-chats]'),d.weekly_conversations,'count','#695DEC','Chats per week','line',160,'agricon');
        rows(card,'[data-agricon-pipeline]',d.pipeline.map(count=>({count})));
        const note=card.querySelector('[data-agricon-pipeline-note]');if(note)note.textContent=number(d.pipeline[0])+' reviewed';
        const p=card.querySelector('[data-agricon-overview-insight]');if(p)p.textContent=`Awaiting HQ: ${number(d.hq_pending)} · Posted to ERP: ${number(d.pipeline[3])}`;
      }else{
        write(card,'[data-canon-value="avg_user_turns"]',metrics?.avg_user_turns?.value);write(card,'[data-canon-value="unique_products"]',metrics?.unique_products?.value);
        trend(card.querySelector('[data-canon-weekly]'),d.weekly,'started','#EF4444','Chats per week','line',160,'canon');
        rows(card,'[data-canon-funnel-row]',d.funnel.stages);
        const note=card.querySelector('[data-canon-funnel-note]');if(note)note.textContent=number(d.total)+' chats';
        const p=card.querySelector('[data-canon-overview-insight]');if(p)p.textContent=`${number(d.funnel.stages[2].count)} chats received product cards.`;
      }
      renderTrends(card,d,source);
      card.querySelectorAll('.kpi .v').forEach(el=>{el.title=kpis?'All available source history · '+source.label:'All-time KPI unavailable';});
      card.querySelectorAll('.rows,.insight p,[data-pi-funnel-note],[data-agricon-pipeline-note],[data-canon-funnel-note]').forEach(el=>{el.title=card.title;});
    }
  }
  function renderWeekly(data){
    const el=one('[data-total-weekly]'),latest=one('[data-total-latest]');
    const records=data.weekly.slice(-12);
    const periodNote=one('[data-total-period]');
    if(!data.sources.length){
      latest.textContent='—';el.innerHTML='<span class="summary-unavailable">No organizations selected</span>';el.title='';
      if(periodNote){periodNote.textContent='Select organizations to see weekly activity';periodNote.title='';}
      return;
    }
    if(periodNote){
      const scope=window.DashboardUI.weeklyScope(records,{timezone:'IST',through:data.last_updated?.slice(0,10)});
      periodNote.textContent=scope.split(' · ')[0]+' · 12-week trend';
      periodNote.title=scope;
    }
    latest.textContent=records.length&&records.at(-1).value!=null?number(records.at(-1).value):'—';
    if(!records.length&&data.metrics.conversations.value===0){latest.textContent='0';el.innerHTML='<span class="summary-unavailable">No conversations recorded</span>';return;}
    if(!records.length||records.some(row=>row.value==null)){
      el.innerHTML='<svg width="548" height="62" viewBox="0 0 548 62"><text x="274" y="36" text-anchor="middle" font-size="13" class="tp">Weekly totals unavailable</text></svg>';return;
    }
    const w=548,h=62,band=w/records.length,base=60,top=20,max=Math.max(1,...records.map(row=>row.value));
    let svg=`<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="Chats and PI journeys in each of the last 12 weeks; last 4 weeks highlighted">`;
    svg+=`<rect x="${band*Math.max(0,records.length-4)}" y="0" width="${band*Math.min(4,records.length)}" height="${h}" rx="6" fill="#FFFFFF" opacity="0.045"/>`;
    records.forEach((row,i)=>{
      const y=base-row.value/max*(base-top),x=band*(i+.5),bw=Math.min(28,band*.65);
      svg+=`<path d="${barPath(x-bw/2,y,base,bw)}" fill="#019EFF" opacity="${i>=records.length-4?1:.4}"><title>${row.start} to ${row.end}: ${number(row.value)} chats / journeys</title></path>`;
      svg+=`<text x="${x}" y="${y-6}" font-size="11" text-anchor="middle" class="${i>=records.length-4?'tw':'tp'}">${number(row.value)}</text>`;
    });
    el.innerHTML=svg+'</svg>';
    el.title='Chats / journeys started in each of the latest 12 calendar weeks in IST. Last 4 weeks highlighted. Undated starts are excluded.';
  }
  function render(data){
    data=selectedSummary(data);
    Object.assign(window.DashboardSummary,{last_updated:data.last_updated,status:data.stale?'stale':data.complete?'ready':'error'});
    window.DashboardSummary.header='All time · '+data.sources.filter(s=>s.status!=='unavailable').length+'/'+data.sources.length+' connected sources'+(data.stale?' · Stale snapshot':'');
    window.dispatchEvent(new CustomEvent('dashboard:summary'));
    const strip=one('.live-summary');strip.dataset.summaryStatus=data.stale?'stale':data.complete?'ready':'incomplete';
    for(const [key,metric] of Object.entries(data.metrics)){
      const el=one(`[data-total="${key}"]`),note=one(`[data-total-note="${key}"]`);
      el.textContent=metric.value==null?'—':number(metric.value);
      const contributors=Object.keys(metric.contributors||{});
      const stale=data.sources.some(source=>contributors.includes(source.key)&&source.status==='stale');
      note.textContent=key==='agents'?`Now · ${metric.chat} chat · ${metric.voice} voice`:metric.value==null?'Unavailable':stale?'Stale':'';
      el.closest('.tile').title=metric.definition+(metric.contributors?' Contributions: '+JSON.stringify(metric.contributors):'');
    }
    renderCards(data);renderWeekly(data);
  }
  function validate(data){
    if(data.scope!=='all_available_data'||data.report_timezone!=='Asia/Kolkata'||!Array.isArray(data.sources)||data.sources.length!==3||!data.overview||!Array.isArray(data.weekly))throw Error('Invalid landing-page summary.');
    for(const key of ['agents','conversations','orders','invoices_reviewed'])if(!data.metrics?.[key]||(data.metrics[key].value!==null&&!count(data.metrics[key].value)))throw Error('Invalid live summary metric.');
    if(data.weekly.some(row=>!/^\d{4}-\d{2}-\d{2}$/.test(row.start)||(row.value!==null&&!count(row.value))))throw Error('Invalid weekly live summary.');
    for(const [key,card] of Object.entries(data.overview)) {
      if(!['pi','agricon','canon'].includes(key)||!card.period||!/^\d{4}-\d{2}-\d{2}$/.test(card.period.start)||!/^\d{4}-\d{2}-\d{2}$/.test(card.period.end))throw Error('Invalid source card period.');
      const weeks=key==='pi'?card.weekly_orders:key==='agricon'?(card.weekly_conversations??card.weekly_processing):card.weekly;
      if(!Array.isArray(weeks)||weeks.length!==12||weeks.some(row=>!/^\d{4}-\d{2}-\d{2}$/.test(row.start)))throw Error('Invalid source card weekly series.');
    }
    const parts=Object.values(data.metrics.conversations.contributors);
    if(parts.every(count)&&parts.reduce((sum,n)=>sum+n,0)!==data.metrics.conversations.value)throw Error('Live conversation totals do not reconcile.');
  }
  async function load(){
    if(loading)return;loading=true;clearTimeout(timer);
    const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),210000);
    try{
      const response=await window.DashboardAPI.fetch('/api/dashboard/summary',{cache:'no-store',signal:controller.signal});
      const data=await response.json();if(!response.ok)throw Error(data.error||'Live totals unavailable');validate(data);render(data);lastGood=data;
    }catch(error){
      if(lastGood){lastGood={...lastGood,stale:true,sources:lastGood.sources.map(source=>({...source,status:source.status==='unavailable'?'unavailable':'stale'}))};render(lastGood);}
      else{
        window.DashboardSummary.status='error';window.DashboardSummary.header='All time · Live summary unavailable';window.dispatchEvent(new CustomEvent('dashboard:summary'));
        document.querySelectorAll('[data-total-note]').forEach(el=>el.textContent='Unavailable');
        const el=one('[data-total-weekly]');el.innerHTML='<span class="xl">Live summary unavailable</span>';el.title=error.message;
      }
    }finally{loading=false;clearTimeout(timeout);timer=setTimeout(load,lastGood?.complete?5*60*1000:15000);}
  }
  window.addEventListener('dashboard:pagechange',()=>{if(lastGood)renderCards(lastGood);});
  window.addEventListener('dashboard:resize',()=>{if(lastGood)renderCards(lastGood);});
  window.addEventListener('dashboard:orgchange',()=>{if(lastGood)render(lastGood);});
  window.addEventListener('dashboard:refresh',()=>setTimeout(load,1000));
  load();
})();
