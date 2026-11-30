/* Shared presentation and source state. Adapters remain responsible for data. */
(() => {
  const states = Object.fromEntries(['pi','agricon','canon'].map(key=>[key,{status:'loading'}]));
  const labels = {pi:'PI Industries',agricon:'Agricon',canon:'Canon'};
  const escape = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const number = value => new Intl.NumberFormat('en-IN').format(value);
  const date = value => value ? new Date(value+'T00:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}) : '—';
  // Format source dates as calendar days, independent of the viewer's timezone.
  function periodRange(period) {
    if(!period?.start || !period?.end)return 'Reporting period unavailable';
    const sameYear=period.start.slice(0,4)===period.end.slice(0,4);
    const first=new Date(period.start+'T00:00:00Z').toLocaleDateString('en-GB',{
      day:'numeric',month:'short',...(sameYear?{}:{year:'numeric'}),timeZone:'UTC'});
    return `${first} – ${date(period.end)}`;
  }
  const timezone = source => source==='agricon'?'WIB':'IST';
  function periodLabel(source,data) {
    if(!data?.period)return 'Reporting period unavailable';
    return periodRange(data.period);
  }
  function periodBasis(source) {
    return `${source==='agricon'?'WIB · ':''}4 completed weeks · vs prior 4 weeks`;
  }
  function weeklyScope(records,{through}={}) {
    if(!records?.length)return 'Weekly period unavailable';
    const last=records.at(-1),start=last.start||last.date;
    const calendarEnd=new Date(Date.parse(start+'T00:00:00Z')+6*86400000).toISOString().slice(0,10);
    const end=[last.end||calendarEnd,through||calendarEnd].sort()[0];
    const partial=last.partial || end<calendarEnd;
    return `${periodRange({start:records[0].start||records[0].date,end})} · ${records.length}-week trend · Weekly bins · Mon starts · last 4 shaded${partial?' · partial week':''}`;
  }
  function allTimeKpis(data) {
    const kpis=data?.all_time_kpis;
    if(kpis?.scope!=='all_available_data' || !kpis.metrics)return null;
    if(Object.values(kpis.metrics).some(metric=>!metric || (metric.value!==null &&
      (typeof metric.value!=='number' || !Number.isFinite(metric.value) || metric.value<0))))return null;
    const aov=kpis.aov;
    if(aov && (!Number.isSafeInteger(aov.priced_orders) || !Number.isSafeInteger(aov.total_orders) ||
      aov.priced_orders<0 || aov.priced_orders>aov.total_orders ||
      (aov.value_inr!==null && !/^\d+\.\d{2}$/.test(aov.value_inr))))return null;
    return kpis;
  }
  function reportingContext(source,state,summary) {
    const data=source?state?.data:summary;
    const status=source?state?.status:summary?.status;
    const updated=data?.last_updated;
    const stamp=updated?new Date(updated):null;
    const updatedLabel=stamp&&!Number.isNaN(stamp.getTime())
      ?'Updated '+stamp.toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Kolkata'})
      :'Awaiting source data';
    const statusLabel={loading:'Refreshing',stale:'Stale snapshot',error:'Unavailable'}[status];
    return {
      range:'All time',
      scope:source?`${source==='agricon'?timezone(source)+' · ':''}KPIs · Charts keep their labelled periods`
        :'Summary & KPIs · Charts keep their labelled periods',
      updated:updatedLabel+(statusLabel?' · '+statusLabel:''),
    };
  }
  const scope = (source,data) => data?.period?`${periodLabel(source,data)} · 4 completed weeks`:'Reporting period unavailable';
  const sourceStatus = state => ({ready:'Live',loading:state.data?'Refreshing':'Connecting',stale:'Stale',error:'Unavailable'})[state.status];
  const stateMarkup = (source,state) => `<span class="source-state" data-status="${state.status}">${escape(labels[source])} · ${sourceStatus(state)}</span>`;
  function report(source, data) {
    const previous=states[source];
    if (data.state) states[source]={...previous,status:data.state,error:data.error};
    else states[source]={data,status:data.stale?'stale':'ready',error:data.refresh_error};
    queueMicrotask(paint);
  }
  function paint() {
    const current = document.querySelector('.page.on');
    const source=current?.dataset.source;
    const selected=window.DashboardOrgs?.getSelected()||Object.keys(states);
    const visibleStates=Object.entries(states).filter(([key])=>selected.includes(key));
    Object.entries(states).forEach(([key,state])=>{
      document.querySelectorAll(`[data-source="${key}"]`).forEach(el=>{
        el.dataset.status=state.status;
        const badge=el.querySelector('.live');
        if(badge) {badge.textContent=sourceStatus(state);badge.setAttribute('aria-label',`${labels[key]} data: ${sourceStatus(state)}`);}
        const alert=el.querySelector('[data-source-alert]');
        if(alert){alert.textContent=sourceStatus(state);alert.hidden=!['stale','error'].includes(state.status);}
        const chartPeriod=el.querySelector('[data-detail-chart-period]');
        if(chartPeriod)chartPeriod.textContent=state.data?.period
          ?'4-week charts: '+periodRange(state.data.period)
          :'Waiting for chart period';
      });

    });
    const ready=visibleStates.filter(([,state])=>state.status==='ready').length;
    const liveCount=document.querySelector('[data-live-source-count]');
    if(liveCount)liveCount.textContent=`${ready}/${selected.length}`;
    const reporting=reportingContext(source,states[source],window.DashboardSummary);
    for(const [selector,value] of [['header .sub',reporting.updated],['[data-header-period]',reporting.range],['[data-header-scope]',reporting.scope]]){
      const el=document.querySelector(selector);if(el)el.textContent=value;
    }
    const health=document.getElementById('sourceHealth');
    if(health)health.innerHTML=visibleStates.map(([key,state])=>stateMarkup(key,state)).join('');
    const badge=document.getElementById('connectionSummary');
    if(badge)badge.textContent=source?`${labels[source]} · ${sourceStatus(states[source])}`:`${ready}/${selected.length} sources live`;
    const context=document.getElementById('dataContext');
    const open=context.querySelector('details')?.open;
      const state=states[source];
      const data=state?.data;
      const main=source?`${labels[source]} · All-time KPIs · Chart period: ${scope(source,data)}`:selected.length?'All available data · selected organizations':'No organizations selected';
      const updated=data?.last_updated?`Updated ${new Date(data.last_updated).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Kolkata'})} IST · `:'';
      const meta=source ? updated+(state.status==='loading'?'Fetching the latest snapshot. Canon can take a few minutes.':state.status==='stale'?'Refresh failed. Showing the last successful snapshot.':state.status==='error'?'Source unavailable. Try refreshing.':'Refreshes every 5 minutes.') : 'All-time totals across connected sources. Selected: '+(selected.map(key=>labels[key]).join(', ')||'none')+'.';
      const explanation=source==='canon'?'Headline KPIs use all available source history. Activity, depth and product breakdowns retain the four-week chart period; the overview weekly trend retains twelve weeks. Product cards measure displayed recommendations, not sales.':source==='agricon'?'Headline KPIs use all available source history. Review and rejection charts retain four completed weeks in Jakarta time; approval and processing trends retain twelve weeks. Processing time measures automated function execution, not human review.':'Headline KPIs use all available source history. Repeat/New customers retains its four-week definition. The order funnel and state breakdown retain four weeks; orders and cart-view-to-order timing retain twelve weekly bins.';
      const busy=source?state.status==='loading':visibleStates.some(([,state])=>state.status==='loading');
      context.innerHTML=`<div class="context-copy"><strong>${escape(main)}</strong><div class="context-meta" role="status">${escape(meta)}</div></div><div class="context-actions"><details ${open?'open':''}><summary>About the data</summary><p>${escape(source?explanation:'Landing-page totals use all available source data. PI contributes journeys rather than verified chat sessions. Source KPIs use all available history; chart periods remain four or twelve weeks as labelled.')}${state?.error?'<br>'+escape(state.error):''}</p></details><button class="refresh-button" type="button" ${busy?'disabled':''}>${busy?'Refreshing…':'Refresh data'}</button></div>`;
      context.querySelector('button').addEventListener('click',()=>window.dispatchEvent(new CustomEvent('dashboard:refresh',{detail:{source:source||'all'}})));
    document.querySelectorAll('.ht .d,.kpi .d').forEach(el=>{
      const b=el.querySelector('b'), suffix=el.querySelector('.comparison-label');
      if(!b || !suffix) return;
      if(!suffix.dataset.original) suffix.dataset.original=suffix.textContent;
      const text=b.textContent.trim();
      if(text==='—') b.textContent=el.parentElement.querySelector('.v')?.textContent.trim()==='—'?'Not available':'No comparison';
      suffix.hidden=['','—','No comparison','Not available','Unavailable','Stale','All time','Stale · all time','All-time unavailable'].includes(text);
    });
  }

  function chartWidth(el,fallback=600) {
    if(!el || !el.closest('.page.on')) return fallback;
    const parent=el.parentElement, style=getComputedStyle(parent);
    return Math.max(240,Math.round(parent.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight)));
  }
  function cartTimeChart(days, width=526, {weekly=false}={}) {
    const w=Math.max(240,width),h=226,left=44,right=w-18,top=42,bottom=174;
    const values=days.filter(day=>day.median_minutes!==null);
    if(!values.length)return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="No matched completions"><text x="${w/2}" y="${h/2}" text-anchor="middle" class="tp" font-size="13">No matched completions</text></svg>`;
    const peak=Math.max(.1,...values.map(day=>day.median_minutes));
    const raw=peak/3,power=10**Math.floor(Math.log10(raw));
    const step=([1,2,5,10].find(value=>value>=raw/power)||10)*power;
    const maximum=Math.ceil(peak/step)*step;
    const band=(right-left)/Math.max(1,days.length-1),x=i=>left+band*i;
    const y=value=>bottom-value/maximum*(bottom-top);
    const tick=value=>Number(value.toPrecision(3)).toString();
    const date=value=>new Date(`${value}T00:00:00Z`);
    const shade=x(Math.max(0,days.length-(weekly?4:7)))-band/2;
    let svg=`<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${weekly?'Weekly':'Daily'} median cart-view-to-order time in minutes; ${weekly?escape(weeklyScope(days,{source:'pi'}))+'; ':''}missing ${weekly?'weeks':'days'} have no data point"><rect x="${Math.max(left,shade).toFixed(1)}" y="${top-12}" width="${(right-Math.max(left,shade)+8).toFixed(1)}" height="${bottom-top+12}" rx="8" fill="#fff" opacity="0.045"/>`;
    if(weekly) {
      const range=weeklyScope(days).split(' · ')[0];
      svg+=`<text x="0" y="22" font-size="18" class="period-text">${escape(range)}</text><text x="${w-8}" y="22" text-anchor="end" font-size="18" class="period-heading-svg">${days.length}-week trend</text>`;
    }
    for(let i=0;i<=Math.round(maximum/step);i++) {
      const value=i*step,cy=y(value).toFixed(1);
      svg+=`<line x1="${left}" x2="${right}" y1="${cy}" y2="${cy}" stroke="#2a2d36" opacity="${i===0?.9:.5}"/><text x="${left-10}" y="${(+cy+4).toFixed(1)}" text-anchor="end" font-size="13" class="tx">${tick(value)}</text>`;
    }
    const points=days.map((day,i)=>day.median_minutes===null?null:[x(i),y(day.median_minutes)]);
    svg+=`<path d="${points.map((p,i)=>p?`${i&&points[i-1]?'L':'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`:'').join(' ')}" fill="none" stroke="#2dbd7f" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`;
    days.forEach((day,i)=>{
      const cx=x(i).toFixed(1),p=points[i];
      svg+=`<line x1="${cx}" x2="${cx}" y1="${bottom}" y2="${bottom+4}" stroke="#404651"/>`;
      if(p) {
        svg+=`<circle data-day-index="${i}" cx="${cx}" cy="${p[1].toFixed(1)}" r="3.5" fill="#2dbd7f" stroke="#111216" stroke-width="2"><title>${escape(day.date)}${weekly?' to '+escape(day.end):''}: ${day.median_minutes} min median · ${day.count} completions${day.partial?' · partial week':''}</title></circle>`;
        svg+=`<text data-value-index="${i}" x="${cx}" y="${(p[1]-11).toFixed(1)}" text-anchor="middle" class="tp" font-size="14">${day.median_minutes.toFixed(1)}</text>`;
      } else svg+=`<text data-no-observations="${i}" x="${cx}" y="${(top+bottom)/2}" text-anchor="middle" class="tx" font-size="15">—<title>${escape(day.date)}: no matched completions; no median available</title></text>`;
      const stamp=date(day.date);
      // Every point gets the same compact two-line date block. Never skip a
      // label near the final point: that creates an uneven last interval.
      svg+=`<text data-day-index="${i}" data-date-row="day" x="${cx}" y="200" text-anchor="middle" class="tx" font-size="13">${stamp.getUTCDate()}</text><text data-day-index="${i}" data-date-row="month" x="${cx}" y="217" text-anchor="middle" class="tx" font-size="13">${stamp.toLocaleDateString('en-GB',{month:'short',timeZone:'UTC'})}</text>`;
    });
    return svg+'</svg>';
  }
  function funnel(el,stages,{base=stages[0]?.count||0,color='var(--a)',footer=''}={}) {
    el.innerHTML=`<ol class="funnel-list">${stages.map((stage,i)=>{
      const width=base?stage.count/base*100:0;
      const next=base?stages[Math.min(i+1,stages.length-1)].count/base*100:0;
      return `<li class="funnel-step"><span>${escape(stage.label)}</span><div class="funnel-shape" aria-hidden="true" style="--a:${color};--width:${width}%;--next:${width?next/width*100:0}%;opacity:${1-i*.13}"></div><span class="funnel-count">${number(stage.count)}<small>${base?(stage.count/base*100).toFixed(1)+'%':'—'}</small></span></li>`;
    }).join('')}</ol>${footer?`<p class="funnel-footer">${escape(footer)}</p>`:''}`;
  }
  function topCanonRows(rows,label='label') {
    return rows.filter(row=>Number.isSafeInteger(row.sessions)&&row.sessions>0)
      .slice().sort((a,b)=>b.sessions-a.sessions||String(a[label]).toLowerCase().localeCompare(String(b[label]).toLowerCase())).slice(0,5);
  }
  function categories(el,rows,color,format=number) {
    const max=Math.max(1,...rows.map(r=>r.sessions));
    el.innerHTML=rows.length?`<div class="category-list">${rows.map(row=>`<div><div class="category-label"><span>${escape(row.label)}</span><b>${format(row.sessions)}</b></div><div class="track"><div class="fill" style="width:${row.sessions/max*100}%;background:${color}"></div></div></div>`).join('')}</div>`:'<div class="empty-state">No printer cards recorded</div>';
  }
  function empty(el,message='Data unavailable. Use Refresh data to retry.') {
    if(el.tagName.toLowerCase()==='svg') {
      const w=chartWidth(el,600),h=170;
      el.setAttribute('viewBox',`0 0 ${w} ${h}`);
      el.innerHTML=`<text x="${w/2}" y="${h/2}" text-anchor="middle" font-size="13" class="tp">${escape(message)}</text>`;
    } else el.innerHTML=`<div class="empty-state">${escape(message)}</div>`;
  }
  function activityHeatmap(el,activity,accent='#EF4444') {
    if(!activity.total){empty(el,'No chat starts with valid timestamps recorded.');return;}
    const days=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
    const w=chartWidth(el,984),h=282,left=58,top=30,step=(w-left-8)/24,rowStep=28;
    const max=Math.max(...activity.counts.flat());
    let peakDay=0,peakHour=0;
    let svg=`<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="Canon chat starts by weekday and hour, ${escape(activity.scope_label||'All available data')}, Indian Standard Time"><title>${escape(activity.definition)}</title>`;
    for(let hour=0;hour<24;hour+=3)svg+=`<text x="${left+(hour+.5)*step}" y="16" text-anchor="middle" font-size="13" class="tp">${String(hour).padStart(2,'0')}:00</text>`;
    activity.counts.forEach((row,day)=>{
      svg+=`<text x="0" y="${top+day*rowStep+16}" font-size="14" class="tp">${days[day]}</text>`;
      row.forEach((value,hour)=>{
        if(value>activity.counts[peakDay][peakHour]){peakDay=day;peakHour=hour;}
        const label=`${days[day]}, ${String(hour).padStart(2,'0')}:00–${String(hour+1).padStart(2,'0')}:00 IST: ${number(value)} chats started`;
        svg+=`<rect x="${left+hour*step}" y="${top+day*rowStep}" width="${Math.max(1,step-4)}" height="23" rx="4" fill="${value?accent:'#1C1E25'}" fill-opacity="${value ? .18+.82*Math.sqrt(value/max) : 1}" role="img" aria-label="${escape(label)}"><title>${escape(label)}</title></rect>`;
      });
    });
    svg+=`<text x="${left}" y="250" font-size="13" class="tp">Fewer</text>`;
    for(let i=0;i<5;i++)svg+=`<rect x="${left+46+i*20}" y="237" width="15" height="15" rx="3" fill="${i?accent:'#1C1E25'}" fill-opacity="${i?(.18+.82*i/4):1}"/>`;
    svg+=`<text x="${left+152}" y="250" font-size="13" class="tp">More · peak ${number(max)}</text>`;
    svg+=`<text x="${w-8}" y="250" text-anchor="end" font-size="13" class="tp">${number(activity.total)} dated chats · ${activity.start} – ${activity.end}</text>`;
    svg+=`<text x="${left}" y="277" font-size="14" class="tw">Busiest recorded slot: ${days[peakDay]} · ${String(peakHour).padStart(2,'0')}:00–${String(peakHour+1).padStart(2,'0')}:00 · ${number(max)} chats</text></svg>`;
    el.innerHTML=svg;
  }
  function conversationDepth(el,depth,accent='#EF4444') {
    if(!depth.total){empty(el,'No customer conversations recorded.');return;}
    const w=684,h=282,cx=134,cy=132,r=94,around=2*Math.PI*r;
    const colors=['#3A3E4A',accent,'#A92335','#FCA5A5'];
    const percent=depth.multiple_message_chats/depth.total*100;
    let offset=0;
    let svg=`<svg width="100%" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="Conversation depth by customer messages per chat, ${escape(depth.scope_label||'All available data')}"><title>${escape(depth.definition)}</title><circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#1C1E25" stroke-width="27"/>`;
    depth.buckets.forEach((bucket,i)=>{
      const length=bucket.chats/depth.total*around;
      const share=bucket.chats/depth.total*100;
      const label=`${bucket.label}: ${number(bucket.chats)} chats (${share.toFixed(1)}%)`;
      if(bucket.chats)svg+=`<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${colors[i]}" stroke-width="27" stroke-dasharray="${length} ${around-length}" stroke-dashoffset="${-offset}" transform="rotate(-90 ${cx} ${cy})" role="img" aria-label="${escape(label)}"><title>${escape(label)}</title></circle>`;
      offset+=length;
      const y=65+i*48;
      svg+=`<rect x="279" y="${y-13}" width="12" height="12" rx="3" fill="${colors[i]}"/><text x="304" y="${y}" font-size="16" class="tp">${escape(bucket.label)}</text><text x="590" y="${y}" text-anchor="end" font-size="16" class="tw">${number(bucket.chats)}</text><text x="684" y="${y}" text-anchor="end" font-size="14" class="tp">${share.toFixed(1)}%</text>`;
    });
    svg+=`<text x="${cx}" y="${cy+1}" text-anchor="middle" font-size="42" class="tw">${percent.toFixed(1)}%</text><text x="${cx}" y="${cy+29}" text-anchor="middle" font-size="14" class="tp">sent 2+ messages</text><text x="279" y="26" font-size="14" class="tp">Customer messages per chat</text><text x="342" y="277" text-anchor="middle" font-size="15" class="tp">Each chat appears once · ${escape((depth.scope_label||'All available data').replace(' · IST',''))}</text></svg>`;
    el.innerHTML=svg;
  }
  window.DashboardUI={periodRange,periodLabel,periodBasis,weeklyScope,allTimeKpis,reportingContext,report,chartWidth,cartTimeChart,funnel,categories,empty,activityHeatmap,conversationDepth,topCanonRows};
  window.addEventListener('dashboard:pagechange',paint);
  window.addEventListener('dashboard:summary',paint);
  window.addEventListener('dashboard:orgchange',paint);
  let resizeTimer;
  window.addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>window.dispatchEvent(new CustomEvent('dashboard:resize')),150);});
  document.querySelectorAll('[data-canon-weekly],[data-canon-activity],[data-canon-depth],[data-agricon-processing],[data-agricon-approval-chart],[data-canon-funnel],[data-agricon-funnel],[data-canon-printers],[data-canon-types],[data-agricon-rejections]').forEach(el=>{if(!el.children.length)el.innerHTML='<div class="empty-state">Connecting to live data…</div>';});
  // Keep metric definitions accessible without giant native hover overlays.
  const shortenTitles = () => document.querySelectorAll('#pages [title]').forEach(el=>{
    if(el.title.length>180){el.dataset.definition=el.title;el.title=el.title.slice(0,177)+'…';}
  });
  const observer=new MutationObserver(shortenTitles);
  observer.observe(document.getElementById('pages'),{subtree:true,attributes:true,attributeFilter:['title']});
  paint();
})();
