const $ = id => document.getElementById(id);
const esc = value => String(value || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function safeUrl(value) { try { const u = new URL(value); return ['https:', 'http:'].includes(u.protocol) ? u.href : ''; } catch { return ''; } }
const csrf = document.querySelector('meta[name=csrf-token]').content;
let meta, page = 1, view = 'all', countries = new Set(), total = 0, alertFilters, searchVersion = 0, pageSize = 6, debounce, toastTimer;
let archivePromise;
async function archive() {
  if(!archivePromise) archivePromise=fetch('data/papers.json').then(async response=>{
    if(!response.ok) throw new Error('The paper archive could not be loaded. Please try again.');
    return response.json();
  });
  return archivePromise;
}
function matching(rows, f, latest) {
  const selected=new Set(f.countries || []);
  const tokens=(f.query || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  let from=f.from || '';
  if(f.rolling_days) {
    const cutoff=new Date(); cutoff.setUTCDate(cutoff.getUTCDate()-Number(f.rolling_days));
    from=[from,cutoff.toISOString().slice(0,10)].sort().pop();
  }
  const result=rows.filter(row=>{
    if(f.view==='latest' && !latest.has(row.doi.toLowerCase())) return false;
    if(selected.size && !row.countries.some(code=>selected.has(code))) return false;
    if(f.topic && !row.fields.includes(f.topic)) return false;
    if(f.account && !row.universities.includes(f.account)) return false;
    if((from && row.publication_date<from) || (f.to && row.publication_date>f.to)) return false;
    const roleCountries=selected.size?selected:new Set(row.countries);
    if(f.first && !row.first_author_countries.some(code=>roleCountries.has(code))) return false;
    if(f.corresponding && !row.corresponding_author_countries.some(code=>roleCountries.has(code))) return false;
    const text=[row.title,row.journal,row.doi,row.quotes,row.affiliations,...row.authors,...row.universities,...row.fields].join(' ').toLowerCase();
    return tokens.every(token=>text.includes(token));
  });
  const compare=(a,b)=>a<b?-1:a>b?1:0;
  return result.sort((a,b)=>{
    if(f.sort==='title') return compare(a.title.toLowerCase(),b.title.toLowerCase());
    const key=f.sort==='seen_desc'?'discovered_at':'publication_date';
    const order=compare(a[key] || '',b[key] || '') || compare(a.doi,b.doi);
    return f.sort==='date_asc'?order:-order;
  });
}
async function api(path, body) {
  const data=await archive();
  if(path==='api/metadata') return data.metadata;
  const rows=matching(data.papers,body?.filters || {},new Set(data.latest_dois.map(doi=>doi.toLowerCase())));
  if(path==='api/papers') {
    const page=body.page || 1;
    return {total:rows.length,page,page_size:6,papers:rows.slice((page-1)*6,page*6)};
  }
  if(path==='api/alerts/preview') return {total:rows.length,papers:rows.slice(0,5)};
  throw new Error('Email alerts are planned for a later release.');
}
function exportCsv(rows) {
  const columns=['doi','title','publication_date','journal','countries','universities','authors','fields','products','corresponding_contacts','quotes','evidence_urls','checked_date'];
  const cell=value=>{
    let text=Array.isArray(value)?value.join('; '):String(value || '');
    if(/^[\s]*[=+@-]/.test(text)) text="'"+text;
    return '"'+text.replace(/"/g,'""')+'"';
  };
  const lines=[columns.map(cell).join(',')];
  for(const row of rows) {
    const values={...row,corresponding_contacts:row.corresponding_authors.map(contact=>`${contact.name} <${contact.email}>`).join('; ')};
    lines.push(columns.map(key=>cell(values[key])).join(','));
  }
  return '\ufeff'+lines.join('\r\n')+'\r\n';
}

function toast(message) { $('toast').textContent = message; $('toast').classList.add('show'); clearTimeout(toastTimer); toastTimer=setTimeout(()=>$('toast').classList.remove('show'),5000); }
function dateToIso(id) {
  const input=$(id), value=input.value.trim();
  input.setCustomValidity('');
  if(!value) return '';
  const match=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  if(match) {
    const [,month,day,year]=match;
    const iso=`${year}-${month}-${day}`;
    const date=new Date(iso+'T00:00:00Z');
    if(Number(year)>=1000 && !Number.isNaN(date.getTime()) && date.toISOString().slice(0,10)===iso) return iso;
  }
  input.setCustomValidity('Enter a valid date as MM/DD/YYYY.');
  throw new Error('Enter a valid publication date as MM/DD/YYYY.');
}
function dateToInput(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value || '')?`${value.slice(5,7)}/${value.slice(8,10)}/${value.slice(0,4)}`:'';
}
function formatDate(value) {
  if(!value) return '';
  return new Intl.DateTimeFormat('en-US',{dateStyle:'long',timeZone:'UTC'}).format(new Date(value+'T00:00:00Z'));
}

function filters() { return {query:$('query').value, countries:[...countries].sort(), account:$('account').value, topic:$('topic').value, from:dateToIso('from'), to:dateToIso('to'), rolling_days:Number($('rolling-days').value), first:$('first').checked, corresponding:$('corresponding').checked, sort:$('sort').value, view}; }
function countryName(code) { return meta.countries.find(c=>c.code===code)?.name || code; }
function summary(f) {
  const values = [f.countries.length ? f.countries.map(countryName).join(', ') : 'All four countries', f.topic || 'All application areas'];
  if(f.account) values.push(f.account);
  if(f.query) values.push(`Search: ${f.query}`);
  if(f.from || f.to) values.push(`Publication dates: ${f.from || 'any'} to ${f.to || 'any'}`);
  if(f.rolling_days) values.push(`Rolling publication window: last ${f.rolling_days} days`);
  if(f.first) values.push('First author in selected countries');
  if(f.corresponding) values.push('Corresponding author in selected countries');
  values.push(f.view==='latest' ? 'New in last collection (email: new discoveries since the last digest)' : 'All verified papers (email: new discoveries since the last digest)');
  return values.join(' · ');
}
function updateCountries() {
  $('country-summary').innerHTML = `${esc(countries.size ? `${countries.size} ${countries.size===1?'country':'countries'} selected` : 'All four countries')} <span>⌄</span>`;
  $('selected-country-chips').innerHTML = [...countries].sort().map(code=>`<button type="button" data-code="${code}" aria-label="Remove ${esc(countryName(code))}">${esc(countryName(code))} ×</button>`).join('');
  $('selected-country-chips').querySelectorAll('button').forEach(button=>button.addEventListener('click',()=>{countries.delete(button.dataset.code); const input=$('country-options').querySelector(`[value=${button.dataset.code}]`); if(input) input.checked=false; updateCountries(); changed();}));
}
function renderHero(rows) {
  $('hero-papers').innerHTML=rows.slice(0,4).map(row=>{
    const url=safeUrl(row.doi);
    return `<article class="preview-paper"><span class="preview-type">RESEARCH ARTICLE</span><h2>${url?`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(row.title)}</a>`:esc(row.title)}</h2><p>${esc(row.publication_date.slice(0,4))} · <span>${esc((row.universities || []).slice(0,1).join(''))}</span> · ${esc(row.journal)}</p></article>`;
  }).join('') || '<p class="preview-empty">No papers match this view. Try another search below.</p>';
}
function contactBlock(row) {
  const contacts=row.corresponding_authors || [];
  const names=[...new Set([...(row.corresponding_names || []),...contacts.map(c=>c.name).filter(Boolean)])];
  if(!names.length) return '<div class="correspondence"><h3>Corresponding author</h3><div class="contact"><span class="unavailable">Name and email have not been verified in accessible sources.</span></div></div>';
  const lines=names.map(name=>{
    const owned=contacts.filter(c=>c.name===name && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(c.email));
    if(!owned.length) return `<div class="contact"><strong>${esc(name)}</strong><span class="unavailable">Email not verified in accessible sources</span></div>`;
    return owned.map(c=>{const source=safeUrl(c.source_url); return `<div class="contact"><strong>${esc(name)}</strong><a href="mailto:${encodeURIComponent(c.email)}">${esc(c.email)}</a>${source?`<a class="contact-source" href="${esc(source)}" target="_blank" rel="noopener noreferrer">Email source ↗</a>`:''}</div>`;}).join('');
  }).join('');
  return `<div class="correspondence"><h3>Corresponding ${names.length>1?'authors':'author'}</h3>${lines}</div>`;
}
function card(row, index) {
  const doi=safeUrl(row.doi);
  const evidence=(row.evidence_urls || []).map(safeUrl).filter(Boolean);
  const correspondence=contactBlock(row);
  return `<article class="paper"><div class="paper-top"><div><h2 class="paper-title">${doi?`<a href="${esc(doi)}" target="_blank" rel="noopener noreferrer">${esc(row.title)}</a>`:esc(row.title)}</h2><div class="paper-meta">${esc(formatDate(row.publication_date))} · ${esc(row.journal)}</div></div><span class="paper-number">${String(index).padStart(2,'0')}</span></div><div class="paper-chips">${(row.products || []).map(p=>`<span class="chip product">${esc(p)}</span>`).join('')}${(row.fields || []).map(p=>`<span class="chip">${esc(p)}</span>`).join('')}${(row.countries || []).map(p=>`<span class="chip">${esc(countryName(p))}</span>`).join('')}</div><div class="universities">${esc((row.universities || []).join(' · '))}</div><p class="authors">${esc((row.authors || []).join(', '))}</p>${correspondence}<blockquote class="quote"><span class="quote-label">VERIFIED USAGE CONTEXT</span>${esc(row.quotes)}</blockquote><div class="paper-links">${doi?`<a href="${esc(doi)}" target="_blank" rel="noopener noreferrer">Read paper ↗</a>`:''}${evidence.length?`<a href="${esc(evidence[0])}" target="_blank" rel="noopener noreferrer">View evidence ↗</a>`:''}<span class="verified">✓ Full-text usage verified</span></div><details><summary>Affiliations & verification details</summary><p>${esc(row.affiliations)}<br><br>Checked: ${esc(row.checked_date)} · ${esc(row.source)}<br>First-author university countries: ${esc((row.first_author_countries || []).map(countryName).join(', ') || 'Not established')}<br>Corresponding-author university countries: ${esc((row.corresponding_author_countries || []).map(countryName).join(', ') || 'Not established')}</p></details></article>`;
}
async function search() {
  const version=++searchVersion;
  $('search-error').hidden=true;
  $('result-count').textContent='Finding papers…';
  try {
    const f=filters();
    if(f.from && f.to && f.from>f.to) throw new Error('Publication date from must be on or before publication date to.');
    const result=await api('api/papers',{filters:f,page});
    if(version!==searchVersion) return;
    total=result.total; pageSize=result.page_size;
    renderHero(result.papers);
    $('hero-query').value=f.query;
    $('papers').innerHTML=result.papers.map((row,i)=>card(row,(page-1)*pageSize+i+1)).join('');
    $('empty').hidden=total>0;
    $('result-count').textContent=`${total.toLocaleString()} ${total===1?'paper':'papers'} in this view`;
    $('view-description').textContent=view==='latest'?'Newly verified in the last collection':'Verified use in accessible full text';
    $('page-info').textContent=`Page ${page} of ${Math.max(1,Math.ceil(total/pageSize))}`;
    $('previous').disabled=page<=1;
    $('next').disabled=page*pageSize>=total;
    history.replaceState(null,'','?'+new URLSearchParams({filters:JSON.stringify(f)}));
  } catch(error) {
    if(version!==searchVersion) return;
    $('search-error').textContent=error.message;
    $('search-error').hidden=false;
    $('result-count').textContent='Search could not be completed';
    $('papers').innerHTML=''; $('empty').hidden=true;
  }
}
function changed() { page=1; clearTimeout(debounce); debounce=setTimeout(search,200); }
function setView(value) {
  view=value;
  document.querySelectorAll('.tab').forEach(button=>{button.classList.toggle('active',button.dataset.view===view); button.setAttribute('aria-selected',String(button.dataset.view===view));});
}
function restore(f) {
  for(const id of ['query','account','topic','sort']) $(id).value=typeof f[id]==='string'?f[id]:(id==='sort'?'date_desc':'');
  for(const id of ['from','to']) {$(id).value=dateToInput(f[id]); $(id).setCustomValidity('');}
  for(const id of ['first','corresponding']) $(id).checked=f[id]===true;
  $('rolling-days').value=String(f.rolling_days || 0);
  if(!$('rolling-days').value) $('rolling-days').value='0';
  countries=new Set((f.countries || []).filter(code=>meta.countries.some(c=>c.code===code)));
  setView(f.view==='latest'?'latest':'all');
}
async function init() {
  meta=await api('api/metadata');
  $('total-stat').textContent=meta.total.toLocaleString();
  $('country-stat').textContent=meta.coverage.filter(c=>meta.countries.some(item=>item.code===c)).length;
  const completed=meta.collection.completed_at;
  $('collection-status').textContent=completed?'Last literature search':'Archive verification date';
  if(completed) {
    const date=new Date(completed);
    $('updated').textContent=new Intl.DateTimeFormat('en-US',{dateStyle:'long',timeStyle:'short',timeZone:'UTC'}).format(date)+' UTC';
    $('updated').dateTime=date.toISOString();
    $('search-time-note').textContent='Requested publication window: '+formatDate(meta.collection.publication_start)+' to '+formatDate(meta.collection.publication_end)+'. Older papers are being added; coverage is partial.';
  } else {
    $('updated').textContent='December 14, 2026';
    $('updated').dateTime='2026-12-14';
    $('search-time-note').textContent='Initial archive. A scheduled literature search has not completed yet.';
  }
  $('archive-date-coverage').textContent=meta.archive_publication_start?'Verified archive dates: '+formatDate(meta.archive_publication_start)+' to '+formatDate(meta.archive_publication_end):'';
  $('coverage-note').textContent='Search countries: United States, China, Japan and South Korea. Verified archive coverage: '+(meta.coverage.map(countryName).join(', ') || 'awaiting collection')+'.';
  $('topic').innerHTML += meta.fields.map(v=>`<option>${esc(v)}</option>`).join('');
  $('account').innerHTML += meta.universities.map(v=>`<option>${esc(v)}</option>`).join('');
  let restored={}; try {restored=JSON.parse(new URLSearchParams(location.search).get('filters') || '{}'); if(!restored || typeof restored!=='object' || Array.isArray(restored)) restored={};} catch {}
  restore(restored);
  $('country-options').innerHTML=meta.countries.map(c=>`<label class="country-option"><input type="checkbox" value="${c.code}" ${countries.has(c.code)?'checked':''}><span>${esc(c.name)}</span>${meta.coverage.includes(c.code)?'<small>In archive</small>':''}</label>`).join('');
  $('country-options').querySelectorAll('input').forEach(input=>input.addEventListener('change',()=>{input.checked?countries.add(input.value):countries.delete(input.value); updateCountries(); changed();}));
  updateCountries();
  $('country-search').addEventListener('input',()=>{const text=$('country-search').value.toLowerCase(); $('country-options').querySelectorAll('label').forEach(label=>label.hidden=!label.textContent.toLowerCase().includes(text) && !label.querySelector('input').value.toLowerCase().includes(text));});
  $('clear-countries').addEventListener('click',()=>{countries.clear(); $('country-options').querySelectorAll('input').forEach(input=>input.checked=false); updateCountries(); changed();});
  document.querySelectorAll('.tab').forEach(button=>{button.addEventListener('click',()=>{setView(button.dataset.view); changed();}); button.addEventListener('keydown',event=>{if(['ArrowLeft','ArrowRight'].includes(event.key)){event.preventDefault(); setView(view==='all'?'latest':'all'); document.querySelector(`.tab[data-view=${view}]`).focus(); changed();}});});
  for(const id of ['query','account','topic','from','to','sort','rolling-days','first','corresponding']) $(id).addEventListener(id==='query'?'input':'change',changed);
  $('reset').addEventListener('click',()=>{restore({sort:'date_desc'}); $('country-options').querySelectorAll('input').forEach(input=>input.checked=false); updateCountries(); changed();});
  $('previous').addEventListener('click',()=>{page--; search();});
  $('next').addEventListener('click',()=>{page++; search();});
  $('export').addEventListener('click',async()=>{
    $('export').disabled=true;
    try {
      const data=await archive();
      const rows=matching(data.papers,filters(),new Set(data.latest_dois.map(doi=>doi.toLowerCase())));
      const url=URL.createObjectURL(new Blob([exportCsv(rows)],{type:'text/csv;charset=utf-8'}));
      const a=document.createElement('a'); a.href=url; a.download='pfinder-papers.csv'; document.body.append(a); a.click(); a.remove();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    } catch(error) {toast(error.message);} finally {$('export').disabled=false;}

  });
  $('open-alerts').addEventListener('click',()=>{
    if(!meta.alerts_available) return;
    alertFilters=filters(); $('saved-filter-summary').textContent=summary(alertFilters); $('preview-results').textContent='See which papers currently match your saved filters.';
    $('alert-status').textContent=meta.alerts_available?'':'Email alerts are not available yet. You can preview this view while delivery is being connected.';
    $('subscribe').disabled=!meta.alerts_available; $('alert-dialog').showModal();
  });
  for(const id of ['close-alerts','cancel-alerts']) $(id).addEventListener('click',()=>$('alert-dialog').close());
  $('cadence').addEventListener('change',()=>$('custom-days-label').hidden=$('cadence').value!=='custom');
  $('preview-alert').addEventListener('click',async()=>{
    $('preview-alert').disabled=true;
    try {const result=await api('api/alerts/preview',{filters:alertFilters}); $('preview-results').innerHTML=`${result.total} papers currently match. Digests include only newly verified matches.<ul>${result.papers.map(p=>`<li>${esc(p.title)}</li>`).join('')}</ul>`;} catch(error){$('preview-results').textContent=error.message;} finally {$('preview-alert').disabled=false;}
  });
  $('alert-form').addEventListener('submit',async event=>{
    event.preventDefault(); $('subscribe').disabled=true;
    try {const result=await api('api/alerts',{email:$('email').value,consent:$('consent').checked,filters:alertFilters,schedule:{cadence:$('cadence').value,days:Number($('custom-days').value),timezone:$('timezone').value,time:$('delivery-time').value}}); $('alert-status').textContent=result.message; $('alert-form').reset();} catch(error){$('alert-status').textContent=error.message;} finally {$('subscribe').disabled=!meta.alerts_available;}
  });
  $('hero-search').addEventListener('submit', event=>{
    event.preventDefault();
    $('query').value=$('hero-query').value;
    page=1; clearTimeout(debounce); search();
    $('research').scrollIntoView({behavior:'smooth',block:'start'});
  });
  document.querySelectorAll('[data-action]').forEach(button=>button.addEventListener('click',()=>$(button.dataset.action==='export'?'export':'open-alerts').click()));
  await search();
}
init().catch(error=>{$('result-count').textContent='Research is temporarily unavailable'; $('search-error').textContent=error.message; $('search-error').hidden=false;});
